"""DAOP phase 1, data scopes: a role's memory scope is enforced on the server, end to end.

The real pieces, joined as they are on the server: the business service stores the role on a position, the
shared-model ledger reads it, the broker answers a worker's GET /v1/role on that worker's own socket, and the
member's World server (webui/api/role_scopes.py and world_memory.py) lets the call through or refuses it.
Only the socket's owner check (SO_PEERCRED, Linux) is left out: this runs on any Unix.

The control plane's own half (the rule, the ledger, the broker's answer) is also tested without the World server in
controlplane/tests/test_role_data_scopes.py.
"""
import os
import socketserver
import sys
import tempfile
import threading
import unittest
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'server'))
from api import role_scopes, world_memory  # noqa: E402
# The control plane's modules, after the World's own: its api.py must never stand in for the World's api package.
sys.path.append(str(ROOT / 'controlplane'))
import role_policy  # noqa: E402
from business import BusinessService  # noqa: E402
from shared_ledger import Ledger  # noqa: E402
from shared_models_service import Handler  # noqa: E402
from storage import Store  # noqa: E402

PASSWORD = 'Disposable-business-password-123'


class Broker(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    """The broker's worker socket for one account, without the Linux-only owner check."""
    daemon_threads = True


class ScopeRuleTests(unittest.TestCase):
    def test_what_the_world_server_makes_of_the_brokers_answer(self):
        read = role_scopes._read
        ok = b'{"role": {"tier": "staff", "closed": false, "scopes": {"memory": ["own"], "files": [], "connections": []}}}'
        self.assertEqual(read(200, ok)[0]['scopes']['memory'], ['own'])
        self.assertEqual(read(200, b'{"role": null}'), (None, True))               # no role policy binds this account
        for status in (403, 404):                                                  # a broker from before data scopes
            self.assertEqual(read(status, b'{"error": "not_found"}'), (None, True))
        for status, raw in ((500, b''), (503, b'{}'), (200, b'not json'), (200, b'[]'),
                            (200, b'{"role": {"tier": "staff"}}'), (200, b'{"role": {"scopes": {"memory": "*"}}}'),
                            (200, b'{"role": {"closed": true, "scopes": {"memory": ["*"], "files": [], "connections": []}}}')):
            pol = read(status, raw)[0]
            self.assertTrue(pol['closed'], (status, raw))                          # anything unreadable: closed
            self.assertFalse(role_scopes.scope_allows(pol, 'memory', 'assimilis', own=True))

    def test_the_world_server_uses_the_same_rule(self):
        policies = [None, role_policy.CLOSED, role_policy.normalize('guest'), role_policy.normalize('admin'),
                    role_policy.normalize('staff'), role_policy.normalize('manager'),
                    role_policy.normalize('staff', {'scopes': {'memory': ['a', 'b/*'], 'files': ['own'], 'connections': ['*']}})]
        for pol in policies:
            for kind in ('memory', 'files', 'connections', 'email'):
                for name in ('a', 'b/c', 'bc', 'own', '', 'z'):
                    for own in (False, True):
                        self.assertEqual(role_scopes.scope_allows(pol, kind, name, own),
                                         role_policy.scope_allows(pol, kind, name, own), (pol, kind, name, own))


@pytest.mark.usefixtures('allow_outbound_network')      # a local Unix socket, which the suite's network guard blocks
class RoleDataScopeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.s = Store(root / 'accounts', 'SHAKIRCREATOR')
        self.creator = self.s.developer()
        self.b = BusinessService(self.s, self.s.root / 'business')
        inv = self.s.issue_invite(self.creator, 'client', 'shop-a')
        self.alice = self.s.redeem_invite(inv['token'], 'alice', PASSWORD)
        self.call(self.alice, 'POST', 'positions/Seller', {'access': {}, 'tier': 'staff'})          # memory: own
        self.call(self.alice, 'POST', 'positions/Sales desk', {'access': {}, 'tier': 'staff', 'role': {
            'scopes': {'memory': ['mpu-sales']}}})
        self.call(self.alice, 'POST', 'positions/Visitor', {'access': {}, 'tier': 'guest'})
        self.call(self.alice, 'POST', 'positions/Cashier', {'access': {'sales': 'add'}})           # made before roles
        self.bob, self.dee, self.gus, self.lee = (self.staff(n, p) for n, p in (
            ('bob', 'Seller'), ('dee', 'Sales desk'), ('gus', 'Visitor'), ('lee', 'Cashier')))
        self.l = Ledger(root / 'ledger.db', self.s.db_path)
        # The member's own World server: its memory folder, and the env the accounts service gives a worker.
        self.sock = str(root / 'm.sock')
        self.mem = root / 'world_memory'
        self._root = world_memory._root
        world_memory._root = lambda: self.mem
        self._env = {k: os.environ.get(k) for k in ('HERMES_WEBUI_TRUSTED_AUTH_HEADER', role_scopes.SOCKET_ENV)}
        os.environ['HERMES_WEBUI_TRUSTED_AUTH_HEADER'] = 'X-Assimilis-Client'
        os.environ[role_scopes.SOCKET_ENV] = self.sock
        role_scopes.forget()
        self._wait, role_scopes.START_WAIT = role_scopes.START_WAIT, 0.05
        self.server = None
        self.addCleanup(self.restore)

    def restore(self):
        self.stop()
        world_memory._root = self._root
        role_scopes.START_WAIT = self._wait
        for k, v in self._env.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        role_scopes.forget()

    def staff(self, username, position):
        inv = self.call(self.alice, 'POST', 'invite', {'position': position})[1]['invite']
        return self.s.redeem_invite(inv['token'], username, PASSWORD)

    def call(self, actor, method, resource, body=None):
        return self.b.response(actor, method, resource, {}, body or {})

    def signed_in(self, who):
        """`who`'s own World server: the broker's socket for that account, as serve_workers makes it."""
        self.stop()
        self.server = Broker(self.sock, Handler)
        self.server.ledger, self.server.principal = self.l, who['id']
        self.server.engine = self.server.subscriptions = None                     # no model call is made here
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        role_scopes.forget()

    def stop(self):
        if self.server:
            self.server.shutdown()
            self.server.server_close()
            self.server = None
        Path(self.sock).unlink(missing_ok=True)

    def memory(self, **body):
        return world_memory.handle(body)

    # ---- the broker, asked by the World server
    def test_the_broker_answers_a_worker_that_never_unlocked_models(self):
        self.signed_in(self.dee)
        self.assertFalse(self.l.status(self.dee['id'])['granted'])
        status, raw = role_scopes._ask(self.sock)
        self.assertEqual(status, 200)
        self.assertIn(b'"mpu-sales"', raw)
        self.assertEqual(role_scopes.policy()['scopes']['memory'], ['mpu-sales'])

    # ---- the member's own World server
    def test_a_member_reaches_only_the_memory_stores_their_role_names(self):
        self.signed_in(self.alice)                                                # the owner fills two stores
        for store in ('mpu-sales', 'mpu-hr'):
            self.assertEqual(self.memory(op='add', store=store, text=f'A sample fact kept in {store}')[1], 200)
        self.signed_in(self.dee)                                                  # Sales desk: mpu-sales only
        self.assertEqual(self.memory(op='search', store='mpu-sales', query='sample')[1], 200)
        self.assertEqual(self.memory(op='add', store='mpu-sales', text='Sample: a customer asked for a quote')[1], 200)
        for body in ({'op': 'search', 'store': 'mpu-hr', 'query': 'sample'}, {'op': 'add', 'store': 'mpu-hr', 'text': 'x'},
                     {'op': 'forget', 'store': 'mpu-hr', 'id': 'mem-x'}, {'op': 'pin', 'store': 'mpu-hr', 'id': 'mem-x'},
                     {'op': 'stats', 'store': 'mpu-hr'}, {'op': 'describe', 'store': 'mpu-hr', 'name': 'Mine now'},
                     {'op': 'add', 'store': 'assimilis', 'text': 'x'}):
            out, status = self.memory(**body)
            self.assertEqual(status, 403, body)
            self.assertIn("role doesn't allow", out['error'])
        self.assertEqual([s['store'] for s in self.memory(op='list')[0]['stores']], ['mpu-sales'])
        hits = self.memory(op='recall', query='sample fact', stores=['mpu-sales', 'mpu-hr'])[0]['entries']
        self.assertEqual({e['store'] for e in hits}, {'mpu-sales'})               # recall never reads past the scope
        self.assertEqual(self.memory(op='stats', store='mpu-sales')[0]['stats']['count'], 2)
        self.signed_in(self.alice)
        self.assertEqual(len(self.memory(op='search', store='mpu-hr', query='')[0]['entries']), 1)   # untouched

    def test_own_reaches_every_store_on_the_members_own_server_and_a_guest_reaches_none(self):
        self.signed_in(self.bob)                                                  # staff: memory "own"
        self.assertEqual(self.memory(op='add', store='assimilis', text='Sample: the shop opens at nine')[1], 200)
        self.assertEqual(self.memory(op='add', store='mpu-notes', text='Sample: order more paper')[1], 200)
        self.assertEqual(len(self.memory(op='list')[0]['stores']), 2)
        self.signed_in(self.gus)                                                  # guest: nothing
        self.assertEqual(self.memory(op='search', store='assimilis', query='shop')[1], 403)
        self.assertEqual(self.memory(op='add', store='assimilis', text='Sample')[1], 403)
        self.assertEqual(self.memory(op='list')[0]['stores'], [])
        self.assertEqual(self.memory(op='recall', query='shop opens')[0]['entries'], [])
        self.signed_in(self.lee)                                                  # no tier: as before roles
        self.assertEqual(self.memory(op='search', store='assimilis', query='shop')[1], 200)

    def test_the_owners_change_reaches_a_running_world(self):
        self.signed_in(self.dee)
        self.assertEqual(self.memory(op='add', store='mpu-hr', text='Sample')[1], 403)
        self.call(self.alice, 'POST', 'positions/Sales desk', {'access': {}, 'tier': 'staff', 'role': {
            'scopes': {'memory': ['mpu-sales', 'mpu-hr']}}})
        self.assertEqual(self.memory(op='add', store='mpu-hr', text='Sample')[1], 403)     # remembered for TTL seconds
        pol = role_scopes.policy(now=role_scopes.time.monotonic() + role_scopes.TTL + 1)   # ... then asked again
        self.assertEqual(pol['scopes']['memory'], ['mpu-sales', 'mpu-hr'])

    def test_a_managed_server_that_cannot_ask_is_closed_not_open(self):
        self.stop()                                                               # no broker socket at all
        role_scopes.forget()
        self.assertEqual(self.memory(op='search', store='assimilis', query='x')[1], 403)
        self.assertEqual(self.memory(op='list')[0]['stores'], [])
        self.signed_in(self.bob)                                                  # the broker is back
        self.assertEqual(self.memory(op='search', store='assimilis', query='x')[1], 200)

    def test_a_world_that_just_started_waits_for_the_brokers_socket(self):
        self.stop()
        role_scopes.forget()
        role_scopes.START_WAIT = 0.4
        timer = threading.Timer(0.5, lambda: self.signed_in_keep_cache(self.bob))  # the broker makes the socket late
        timer.start()
        self.addCleanup(timer.cancel)
        self.assertEqual(self.memory(op='search', store='assimilis', query='x')[1], 200)

    def signed_in_keep_cache(self, who):
        self.server = Broker(self.sock, Handler)
        self.server.ledger, self.server.principal = self.l, who['id']
        self.server.engine = self.server.subscriptions = None
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def test_a_server_nobody_manages_is_not_bound_and_never_asks(self):
        self.stop()
        os.environ['HERMES_WEBUI_TRUSTED_AUTH_HEADER'] = 'X-Assimilis-Owner'      # the owner's own World
        role_scopes.forget()
        self.assertIsNone(role_scopes.policy(ask=lambda path: self.fail('asked the broker')))
        self.assertEqual(self.memory(op='add', store='assimilis', text='Sample: an owner note')[1], 200)


if __name__ == '__main__':
    unittest.main()
