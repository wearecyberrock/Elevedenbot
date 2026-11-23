"""Disabled-by-default Wha Gwan worker; no provider transport fallback.

Assimilis integration on Hermes Agent by Nous Research. No queue migration,
proposal creation, uncertain-send retry, or credential discovery is performed.
"""
from contextlib import contextmanager
from dataclasses import dataclass

import argparse
import importlib.util
import json
import math
import os
from pathlib import Path
import signal
import stat
import sys
import time
import threading

from wahgwan_sender import SendCoordinator
from wahgwan_media import MediaFetcher


@dataclass(frozen=True)
class ScopeBinding:
    actor_id: str
    scope: str


class AccountAdmission:
    """Narrow the existing atomic claim algorithm to one account.

    This delegates every lease, lane, scope, pause and capacity check to the
    existing DispatchMethods; only its read-only pause predicate is narrowed.
    No persisted pause state is changed, and no private queue is kept.
    """
    def __init__(self, hub, account_id):
        self.hub, self.account_id = hub, account_id

    def __getattr__(self, name):
        return getattr(self.hub, name)

    def _paused(self, db, scope, account_id):
        return account_id != self.account_id or self.hub._paused(db, scope, account_id)

    def claim_send(self, actor, worker_id, lease_seconds=30):
        from hub.dispatch import DispatchMethods
        return DispatchMethods.claim_send(self, actor, worker_id, lease_seconds)


class StopRequested(Exception):
    """Cooperative cancellation at a boundary, never an operation retry."""


class AuthorizedHTTP:
    """Recheck pinned canonical scope at each external request boundary."""
    def __init__(self, http, authorize):
        self.http, self.authorize = http, authorize

    def request(self, *args, **kwargs):
        self.authorize()
        return self.http.request(*args, **kwargs)


class ScopedHub:
    """Rebind existing APIs so pinned authorization runs inside their lock."""
    def __init__(self, hub, authorize):
        self.hub, self.authorize = hub, authorize

    def __getattr__(self, name):
        method = getattr(self.hub, name)
        if name in ('recover_expired', 'purge_retention', 'accounts', 'mark_sending',
                    'settle_send', 'pending_media', 'store_media', 'fail_media'):
            if getattr(method, '__self__', None) is self.hub:
                return method.__func__.__get__(self)
        return method

    @contextmanager
    def _tx(self):
        with self.hub._tx() as db:
            self.authorize()
            yield db


class Scheduler:
    """One scope, at most one send and one media item per pass."""
    def __init__(self, hub, vault, bindings, *, http_client, offline_fixture=False,
                 clock=time.monotonic, retention_interval=3600, backoff_initial=1, backoff_max=60):
        self.hub, self.vault = hub, vault
        self.bindings = tuple(bindings)
        if not 1 <= len(self.bindings) <= 128 or any(
                not isinstance(b, ScopeBinding) or not isinstance(b.actor_id, str) or not b.actor_id
                or not isinstance(b.scope, str) or not b.scope for b in self.bindings):
            raise ValueError('Explicit bounded scope bindings required')
        if len({b.scope for b in self.bindings}) != len(self.bindings):
            raise ValueError('One canonical actor per scope required')
        for value in (retention_interval, backoff_initial, backoff_max):
            if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
                raise ValueError('Positive finite scheduler intervals required')
        if retention_interval > 86400 or not backoff_initial <= backoff_max <= 300:
            raise ValueError('Scheduler interval outside bounds')
        if http_client is None or not callable(getattr(http_client, 'request', None)):
            raise ValueError('Explicit transport required; no direct HTTP fallback')
        if offline_fixture is not True:
            if (getattr(http_client, 'broker_only', None) is not True or
                    type(getattr(http_client, 'deadline_seconds', None)) not in (int, float) or
                    not 0 < http_client.deadline_seconds <= 30):
                raise ValueError('Server-owned broker-only deadline-bounded adapter required')
        self.offline_fixture = offline_fixture is True
        self.http = http_client
        self.scope_cursor = 0
        self.account_cursors = {}
        self.clock, self.retention_interval = clock, retention_interval
        self.retention_due = {}
        self.stop_event = threading.Event()
        self.retry_at, self.error_delays = {}, {}
        self.backoff_initial, self.backoff_max = backoff_initial, backoff_max

    def stop(self):
        """Stop new admission; let the single deadline-bounded operation settle."""
        self.stop_event.set()

    def run(self, *, max_passes=None):
        if max_passes is not None and (type(max_passes) is not int or not 1 <= max_passes <= 1000000):
            raise ValueError('Positive bounded pass count required')
        count, idle_delay = 0, 0.1
        while not self.stop_event.is_set() and (max_passes is None or count < max_passes):
            result = self.pass_once()
            count += 1
            if result.get('send') is not None or result.get('media') is not None:
                idle_delay = 0.1
            if max_passes is None or count < max_passes:
                # Polling is bounded even when every scope is idle or denied.
                self.stop_event.wait(idle_delay)
            idle_delay = min(5.0, idle_delay * 2)
        return count

    def _authorize(self, binding):
        actor = {'id': binding.actor_id}
        if self.hub._scope(actor) != binding.scope:
            raise PermissionError('Scope changed')
        return actor

    def pass_once(self):
        if self.stop_event.is_set():
            return dict(status='stopped', send=None, media=None)
        binding = self.bindings[self.scope_cursor % len(self.bindings)]
        self.scope_cursor += 1
        if self.clock() < self.retry_at.get(binding.scope, float('-inf')):
            return dict(status='backoff', send=None, media=None)
        try:
            result = self._pass(binding)
        except StopRequested:
            result = dict(status='stopped', send=None, media=None)
        except (PermissionError, LookupError):
            result = dict(status='denied', send=None, media=None)
        except Exception:
            # Never log exception text: adapters may include sensitive data.
            # An in-flight send stays leased/sending for authoritative recovery.
            result = dict(status='error', send=None, media=None)
        if result.get('status') in ('error', 'denied'):
            delay = min(self.backoff_max, self.error_delays.get(binding.scope, self.backoff_initial / 2) * 2)
            self.error_delays[binding.scope] = delay
            self.retry_at[binding.scope] = self.clock() + delay
        else:
            self.error_delays.pop(binding.scope, None)
            self.retry_at.pop(binding.scope, None)
        return result

    def _pass(self, binding):
        actor = self._authorize(binding)
        authorize = lambda: self._authorize(binding)
        hub = ScopedHub(self.hub, authorize)
        recovered = hub.recover_expired(actor)
        retention = None
        if self.clock() >= self.retention_due.get(binding.scope, float('-inf')):
            retention = hub.purge_retention(authorize())
            self.retention_due[binding.scope] = self.clock() + self.retention_interval
        accounts = hub.accounts(actor)
        if not accounts:
            return dict(send=None, media=None, recovered=recovered, retention=retention)
        cursor = self.account_cursors.get(binding.scope, 0)
        account = accounts[cursor % len(accounts)]
        self.account_cursors[binding.scope] = cursor + 1
        admission = AccountAdmission(hub, account['id'])
        if self.stop_event.is_set():
            return dict(status='stopped', send=None, media=None, recovered=recovered, retention=retention)
        def authorize_request():
            if self.stop_event.is_set():
                raise StopRequested()
            authorize()
        http = AuthorizedHTTP(self.http, authorize_request)
        result = dict(send=SendCoordinator(admission, self.vault, worker_id='wahgwan-worker',
                            http_client=http).run_once(actor), media=None, recovered=recovered, retention=retention)
        if not self.stop_event.is_set() and account['channel'] == 'whatsapp' and account['connection_mode'] == 'cloud':
            authorize()
            result['media'] = MediaFetcher(hub, self.vault, http_client=http).run_once(actor, account['id'])
        return result


@dataclass(frozen=True)
class ProductionConfig:
    bindings: tuple


def _server_owned(path):
    path = Path(os.path.abspath(path))
    for entry in (*reversed(path.parents), path):
        info = entry.lstat()
        expected = stat.S_ISREG if entry == path else stat.S_ISDIR
        if (not expected(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022
                or (entry == path and info.st_nlink != 1)):
            raise ValueError('Configuration and adapter must be server-owned, without writable ancestors or links')
    return path


def load_config(path):
    """Root-owned, bounded JSON only; no environment credentials or plugins."""
    path = _server_owned(path)
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        if info.st_uid != 0 or info.st_mode & 0o022 or not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise ValueError('Configuration must be server-owned')
        data = stream.read(65537)
    if len(data) > 65536:
        raise ValueError('Configuration too large')
    config = json.loads(data)
    if not isinstance(config, dict) or set(config) != {'enabled', 'adapter', 'scopes'}:
        raise ValueError('Unknown or missing worker configuration fields')
    if config['enabled'] is not True:
        raise ValueError('Worker disabled; separate activation approval required')
    if config['adapter'] != 'broker-ipc-v1':
        raise ValueError('Explicit broker-ipc-v1 adapter required')
    scopes = config['scopes']
    if not isinstance(scopes, list) or not 1 <= len(scopes) <= 128:
        raise ValueError('Explicit bounded scope bindings required')
    bindings = []
    for scope in scopes:
        if not isinstance(scope, dict) or set(scope) != {'actor_id', 'scope'}:
            raise ValueError('Canonical actor/scope binding required')
        if any(not isinstance(scope[k], str) or not 1 <= len(scope[k]) <= 256 for k in scope):
            raise ValueError('Invalid actor/scope binding')
        bindings.append(ScopeBinding(**scope))
    if len({b.scope for b in bindings}) != len(bindings):
        raise ValueError('One actor per scope required')
    return ProductionConfig(tuple(bindings))


def build_from_config(config):
    """Load ONLY the separately reviewed, fixed server-owned broker adapter.

    Not shipped: implementing/authorizing broker send/media routes is a separate
    integration gate. There is deliberately no default adapter or owner Store.
    """
    if not isinstance(config, ProductionConfig):
        raise ValueError('Validated server configuration required')
    path = Path(__file__).absolute().parent / 'worker-deployment' / 'broker_adapter.py'
    if not path.exists():
        raise ValueError('Server-owned broker adapter not supplied; production remains unconfigured')
    _server_owned(path)
    spec = importlib.util.spec_from_file_location('wahgwan_server_broker_adapter', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    worker = module.build(config)
    if (not isinstance(worker, Scheduler) or worker.offline_fixture or worker.bindings != config.bindings
            or getattr(worker.http, 'broker_only', None) is not True
            or not 0 < getattr(worker.http, 'deadline_seconds', float('inf')) <= 30):
        raise ValueError('Adapter did not supply the configured broker-only scheduler')
    return worker


def run_supervised(worker, *, max_passes=None):
    """SIGTERM/SIGINT stop admission; restore the embedding process handlers."""
    previous = {sig: signal.getsignal(sig) for sig in (signal.SIGTERM, signal.SIGINT)}
    try:
        for sig in previous:
            signal.signal(sig, lambda signum, frame: worker.stop())
        return worker.run(max_passes=max_passes)
    finally:
        for sig, handler in previous.items():
            signal.signal(sig, handler)


def main(argv=None):
    parser = argparse.ArgumentParser(description='Disabled-by-default broker-only Wha Gwan worker')
    parser.add_argument('--config', type=Path, default=Path('/etc/assimilis/wahgwan-worker.json'))
    args = parser.parse_args(argv)
    try:
        if os.geteuid() == 0:
            raise ValueError('Dedicated non-root worker identity required')
        worker = build_from_config(load_config(args.config))
    except (OSError, ValueError, ImportError, AttributeError, TypeError):
        print('Wha Gwan worker disabled/unconfigured; approved server-owned broker configuration required', file=sys.stderr)
        return 78
    run_supervised(worker)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

