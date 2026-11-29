"""
Hermes Web UI -- state.db sync bridge.

Mirrors WebUI session metadata (token usage, title, model) into the
hermes-agent state.db so that /insights, session lists, and cost
tracking include WebUI activity.

Usage/title mirroring is opt-in via the 'sync_to_insights' setting
(default: off). ``sync_session_cwd`` is not: it only fills the workspace
into the row the Agent already created, so clients that group sessions by
``cwd`` (Hermes Desktop) place WebUI sessions under their workspace.
All operations are wrapped in try/except -- if state.db is unavailable,
locked, or the schema doesn't match, the WebUI continues normally.

The bridge uses absolute token counts (not deltas) because the WebUI
Session object already accumulates totals across turns. This avoids
any double-counting risk.
"""
import logging
import ntpath
import os
import threading
from pathlib import Path
from typing import Optional

logger = logging.getLogger(__name__)


class StateStore:
    """The WebUI's handle on one profile's Hermes store (``persistence_assembly``).

    Hermes replaced ``hermes_state.SessionDB``'s methods with repositories on a ``Persistence`` handle; the old
    ``ensure_session`` / ``update_token_counts`` / ``update_session_cwd`` / ``set_auto_title`` / ``_execute_write``
    calls raised ``AttributeError`` and every sync here failed silently. This keeps the WebUI's few verbs, each mapped
    onto the repository that owns it.
    """

    TITLE_SOURCE_LLM = "llm"
    TITLE_SOURCE_USER = "user"

    def __init__(self, persistence) -> None:
        self._p = persistence

    @classmethod
    def open(cls, hermes_home) -> "StateStore":
        from persistence_assembly import open_persistence, profile_scope
        return cls(open_persistence(profile_scope(home=Path(hermes_home)), eager=True))

    def ensure_session(self, session_id: str, source: str = "webui", model=None) -> None:
        """Upsert the row: an existing row keeps its source, model and every other column already set."""
        from persistence.conversation.sessions import NewSession
        self._p.sessions.create(NewSession(session_id=session_id, source=source, model=model))

    def get_session(self, session_id: str):
        record = self._p.sessions.get(session_id)
        return None if record is None else record.as_session_row()

    def update_session_cwd(self, session_id: str, cwd: str, git_branch=None, git_repo_root=None):
        """Set the cwd (a new cwd clears the stale git branch and repo root); None for a missing row."""
        return self._p.sessions.update_cwd(session_id, cwd, git_branch, git_repo_root)

    def set_session_title(self, session_id: str, title: str) -> bool:
        return self._p.sessions.set_title(session_id, title)

    def set_auto_title(self, session_id: str, title: str, *, source=TITLE_SOURCE_LLM) -> bool:
        """Title an untitled row or one with a lower provenance; never a user rename. A held title raises
        ``TitleConflict`` (a ``ValueError``)."""
        from persistence.conversation.sessions import TitleSource
        return self._p.sessions.set_auto_title(session_id, title, source=TitleSource(getattr(source, "value", source)))

    def get_next_title_in_lineage(self, title: str) -> str:
        return self._p.sessions.next_title_in_lineage(title)

    def get_session_title(self, session_id: str):
        return self._p.sessions.get_title(session_id)

    def get_session_title_source(self, session_id: str):
        source = self._p.sessions.get_title_source(session_id)
        return None if source is None else source.value

    def top_up_usage(self, session_id: str, *, source: str = "webui", model=None, input_tokens: int = 0,
                     output_tokens: int = 0, cache_read_tokens: int = 0, cache_write_tokens: int = 0,
                     api_call_count=None, estimated_cost=None) -> bool:
        """Bring the row's totals up to the WebUI's absolute totals.

        The store only adds per-call deltas, and the agent queues its own usage every call (agent/turn_usage.py).
        So this adds only the part the store does not have yet: nothing when the agent already recorded it (no double
        count), the missing remainder when it did not. Returns True when something was added.
        """
        from persistence.conversation.usage import BillingRoute, TokenCounts, UsageDelta
        row = self.get_session(session_id) or {}

        def gap(want, column):
            try:
                return max(0, int(want or 0) - int(row.get(column) or 0))
            except (TypeError, ValueError):
                return 0

        tokens = TokenCounts(input_tokens=gap(input_tokens, "input_tokens"),
                             output_tokens=gap(output_tokens, "output_tokens"),
                             cache_read_tokens=gap(cache_read_tokens, "cache_read_tokens"),
                             cache_write_tokens=gap(cache_write_tokens, "cache_write_tokens"))
        calls = gap(api_call_count, "api_call_count") if api_call_count is not None else 0
        cost = None
        if estimated_cost is not None:
            try:
                extra = float(estimated_cost) - float(row.get("estimated_cost_usd") or 0.0)
                cost = extra if extra > 0 else None
            except (TypeError, ValueError):
                cost = None
        if not (any((tokens.input_tokens, tokens.output_tokens, tokens.cache_read_tokens, tokens.cache_write_tokens))
                or calls or cost):
            return False
        self._p.usage.queue_usage(session_id, UsageDelta(
            tokens=tokens, api_call_count=calls, estimated_cost_usd=cost, source=source,
            route=BillingRoute(model=model) if model else None))
        self._p.usage.flush_usage()
        return True

    def close(self) -> None:
        try:
            self._p.usage.flush_usage()
        except Exception:
            logger.debug("state_sync: could not flush queued usage", exc_info=True)
        self._p.close()


def _get_state_db(profile: Optional[str] = None):
    """Get a SessionDB instance for a profile's state.db.

    When ``profile`` is provided the function resolves *that* profile's
    home directory directly (via ``_resolve_profile_home_for_name``).
    If resolution fails (unknown profile name, IO error, etc.) the
    function returns ``None`` rather than silently falling back to
    ``HERMES_HOME`` — silently routing the write to the wrong DB
    would defeat the point of the explicit-profile path (#2762).

    When ``profile`` is None it falls back to the TLS-based
    ``get_active_hermes_home()`` lookup for backward compatibility,
    with a final ``HERMES_HOME`` fallback only on that path. TLS may be
    unset in background/worker threads, in which case the lookup falls
    through to the process-global active profile and can write to the
    wrong DB. Callers that know the session's profile (e.g.
    ``sync_session_usage`` after a stream completes on a background
    thread) should pass it explicitly to avoid that race.

    Returns a :class:`StateStore`, or None if Hermes's storage interface is
    not importable, the explicit profile cannot be resolved, or the DB is
    unavailable. Each caller is responsible for calling db.close() when done.
    """
    try:
        import persistence_assembly  # noqa: F401  (Hermes's storage interface)
    except ImportError:
        return None

    if profile is not None:
        # Explicit-profile path — a resolution failure here MUST NOT
        # silently fall back to HERMES_HOME or the caller's "write to
        # the named profile" contract is broken (the original #2762
        # symptom: writes leaking into the wrong profile's state.db).
        #
        # Defense-in-depth (per #2827 maintainer review): validate the
        # name shape BEFORE handing it to ``_resolve_profile_home_for_name``.
        # The resolver itself rarely raises — for an invalid-but-non-
        # malicious name (e.g. one that fails ``_PROFILE_ID_RE``) it
        # quietly returns ``_DEFAULT_HERMES_HOME``, which is the exact
        # leak we're trying to prevent on the explicit-profile path.
        # Validating up-front turns that quiet leak into an explicit
        # "refuse + log + return None" so the contract is "write to
        # the EXACT named profile, or write nowhere."
        try:
            from api.profiles import (
                _resolve_profile_home_for_name,
                _PROFILE_ID_RE,
                _is_root_profile,
            )
            if not (_is_root_profile(profile) or _PROFILE_ID_RE.fullmatch(profile)):
                logger.warning(
                    "state_sync: refusing invalid profile name %r — skipping "
                    "write rather than leaking to the default state.db (#2762).",
                    profile,
                )
                return None
            hermes_home = Path(_resolve_profile_home_for_name(profile)).expanduser().resolve()
        except Exception:
            logger.warning(
                "state_sync: could not resolve profile %r — skipping write rather "
                "than leaking to the active profile (#2762).", profile,
            )
            return None
    else:
        # Implicit / TLS-fallback path — preserves pre-#2762 behavior
        # for any caller that doesn't pass profile= explicitly.
        try:
            from api.profiles import get_active_hermes_home
            hermes_home = Path(get_active_hermes_home()).expanduser().resolve()
        except Exception:
            logger.debug("Failed to resolve hermes home, using default")
            hermes_home = Path(os.getenv('HERMES_HOME', str(Path.home() / '.hermes')))

    db_path = hermes_home / 'state.db'
    if not db_path.exists():
        return None

    try:
        return StateStore.open(hermes_home)
    except Exception:
        logger.debug("Failed to open state.db", exc_info=True)
        return None


def sync_session_start(session_id: str, model=None, profile: Optional[str] = None) -> None:
    """Register a WebUI session in state.db (idempotent).
    Called when a session's first message is sent.

    ``profile`` lets the caller name the target state.db explicitly,
    avoiding the TLS-vs-background-thread mismatch in #2762. When
    omitted, the active profile is resolved from TLS (then process
    globals) as before.
    """
    db = _get_state_db(profile=profile)
    if not db:
        return
    try:
        db.ensure_session(
            session_id=session_id,
            source='webui',
            model=model,
        )
    except Exception:
        logger.debug("Failed to sync session start to state.db")
    finally:
        try:
            db.close()
        except Exception:
            logger.debug("Failed to close state.db")


def _normalize_session_cwd(workspace) -> str:
    """Canonical text form of a WebUI workspace for ``sessions.cwd``.

    Trailing ``/`` and ``\\`` separators are stripped (``/a/b/`` and ``/a/b``
    are one workspace) so equality checks and prefix grouping stay stable.
    Whitespace is never trimmed: it can be part of a real name. A path
    that is only an anchor is returned untouched: ``/``, a drive root such
    as ``C:\\`` (``C:`` would be drive-relative, a different path) and a UNC
    share root such as ``\\\\host\\share\\``.
    """
    text = str(workspace or "")
    # ``strip()`` only detects blank input: surrounding whitespace is part of a
    # valid directory name (``/x/acme `` is not ``/x/acme``) and is kept.
    if not text.strip():
        return ""
    _drive, rest = ntpath.splitdrive(text)
    if not rest.strip("/\\"):
        return text
    return text.rstrip("/\\")


def sync_session_cwd(session_id: str, workspace, profile: Optional[str] = None, db=None) -> bool:
    """Mirror a WebUI session's workspace into ``sessions.cwd`` in state.db.

    The agent creates the state.db row lazily on the first turn but only
    stamps ``cwd`` for CLI-family sources, so WebUI rows were left with an
    empty ``cwd`` and clients that group sessions by working directory
    (Hermes Desktop) filed them under "Home" instead of their workspace.

    Only an EXISTING row whose ``source`` is ``webui`` is updated; this never
    creates one, so sessions that
    never sent a message stay out of state.db exactly as before. A row that
    already records the same ``cwd`` is left untouched, so the per-row Git
    metadata generation is only bumped on a real workspace change (where the
    stale ``git_branch``/``git_repo_root`` are cleared by
    ``update_session_cwd``). Not gated by ``sync_to_insights``: the row is
    written by the agent regardless of that setting.

    ``db`` lets the streaming path reuse the agent's own SessionDB (already
    bound to the session's profile); it is not closed here. Otherwise the
    profile's state.db is opened via ``_get_state_db(profile=...)`` (#2762).
    Returns True when a row was updated.
    """
    cwd = _normalize_session_cwd(workspace)
    if not session_id or not cwd:
        return False
    owns_db = db is None
    if not owns_db and not hasattr(db, "update_session_cwd"):
        # The agent's own hermes_state.SessionDB facade has no cwd verb any more: open this module's handle on the
        # same profile's store (the same shared backend) for this write, and release it after.
        scope = getattr(db, "_target", None)
        profile_dir = getattr(scope, "profile_dir", None)
        if profile_dir is None:
            return False
        try:
            db = StateStore.open(profile_dir)
        except Exception:
            logger.debug("state_sync: could not open the store behind the given SessionDB", exc_info=True)
            return False
        owns_db = True
    if db is None:
        # A legacy ``profile=None`` session lives in the root home. Without an
        # explicit name ``_get_state_db`` would fall back to the process-active
        # profile, which this background write must never read.
        db = _get_state_db(profile=profile or "default")
    if not db:
        return False
    try:
        if not hasattr(db, "update_session_cwd"):
            return False
        row = db.get_session(session_id)
        if not row:
            return False
        # Only rows the WebUI owns: an imported or foreign session (CLI, TUI,
        # Desktop, gateway) keeps its own working directory and git metadata.
        if row.get("source") != "webui":
            return False
        if _normalize_session_cwd(row.get("cwd")) == cwd:
            return False
        return db.update_session_cwd(session_id, cwd) is not None
    except Exception:
        logger.debug("Failed to sync session cwd to state.db for %s", session_id)
        return False
    finally:
        if owns_db:
            try:
                db.close()
            except Exception:
                logger.debug("Failed to close state.db")


_CWD_SYNC_LOCK = threading.Lock()
_CWD_SYNC_THREADS: set = set()
_CWD_SYNC_THREADS_LOCK = threading.Lock()


def sync_session_cwd_background(resolve) -> threading.Thread:
    """Run :func:`sync_session_cwd` off the caller's thread.

    The cwd mirror is optional metadata, but ``SessionDB`` writes retry for up
    to ~20 s under contention. Stream cleanup and the workspace-update response
    must not wait for that, so the write runs on a daemon thread.

    ``resolve`` returns ``(session_id, workspace, profile)`` or ``None`` and is
    called *when the write runs*, under a module lock that serialises these
    writes. It must look the session up by id at that moment rather than close
    over a ``Session`` object: that object can be replaced (LRU eviction, disk
    reload) between scheduling and running, and a stale one would write an
    older workspace. Resolved that way, overlapping syncs converge on the
    latest value whatever order they run in. Failures are
    logged at debug level and never reach the caller.
    """
    def _worker():
        try:
            with _CWD_SYNC_LOCK:
                target = resolve()
                if target:
                    session_id, workspace, profile = target
                    sync_session_cwd(session_id, workspace, profile=profile)
        except Exception:
            logger.debug("Background session cwd sync failed", exc_info=True)
        finally:
            with _CWD_SYNC_THREADS_LOCK:
                _CWD_SYNC_THREADS.discard(threading.current_thread())

    thread = threading.Thread(target=_worker, name="webui-cwd-sync", daemon=True)
    with _CWD_SYNC_THREADS_LOCK:
        _CWD_SYNC_THREADS.add(thread)
    thread.start()
    return thread


def drain_cwd_syncs(timeout: float = 5.0) -> bool:
    """Wait for in-flight background cwd syncs (tests, orderly shutdown)."""
    with _CWD_SYNC_THREADS_LOCK:
        pending = list(_CWD_SYNC_THREADS)
    for thread in pending:
        thread.join(timeout)
    return not any(thread.is_alive() for thread in pending)


def sync_session_usage(session_id: str, input_tokens: int=0, output_tokens: int=0,
                       estimated_cost=None, model=None, title: Optional[str] = None,
                       message_count: Optional[int] = None, profile: Optional[str] = None,
                       cache_read_tokens: int = 0, cache_write_tokens: int = 0,
                       api_call_count: Optional[int] = None) -> None:
    """Update token usage and title for a WebUI session in state.db.
    Called after each turn completes. Uses absolute=True to set totals
    (the WebUI Session already accumulates across turns).

    ``profile`` lets the caller name the target state.db explicitly,
    which is what fixes #2762: this function is invoked from the
    agent streaming worker thread, where the request-thread's TLS
    profile context has not been propagated. Without an explicit
    profile, the TLS lookup falls back to the process-global active
    profile and writes the session's usage to the wrong state.db
    (e.g. ``hiyuki``'s instead of the cookie-switched ``maiko``'s).
    """
    db = _get_state_db(profile=profile)
    if not db:
        return
    try:
        # Ensure session exists first (idempotent)
        db.ensure_session(session_id=session_id, source='webui', model=model)
        # WebUI's sidecar accumulates absolute input/output/cache totals across
        # turns; the store adds only per-call deltas and the agent already
        # queues its own, so top the row up to the WebUI's totals (no double
        # count). Cache counters matter: without them insights show false 0%
        # hit rates.
        db.top_up_usage(
            session_id,
            source='webui',
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            cache_read_tokens=cache_read_tokens,
            cache_write_tokens=cache_write_tokens,
            api_call_count=api_call_count,
            estimated_cost=estimated_cost,
        )
        # Update title if we have one, using the public API
        if title:
            try:
                db.set_session_title(session_id, title)
            except Exception:
                logger.debug("Failed to sync session title to state.db")
        # ``message_count`` is kept by the store itself as the agent appends
        # each message; the store has no verb to overwrite it, and the WebUI
        # count (which includes local-only notices) must not replace it.
    except Exception:
        logger.debug("Failed to sync session usage to state.db")
    finally:
        try:
            db.close()
        except Exception:
            logger.debug("Failed to close state.db")


def sync_session_title(session_id: str, title: str, profile: Optional[str] = None) -> None:
    """Sync an auto-generated title to state.db (not gated by sync_to_insights).

    Background title generation writes the title to the WebUI sidecar JSON but
    not to hermes-agent's state.db, so ``hermes sessions list`` shows blank
    titles for WebUI sessions.  This function bridges that gap and is called
    from the background title update/refresh paths after a title is persisted.

    Uses ``set_auto_title`` (LLM provenance) so it will only populate a row that
    is NULL or holds a lower-authority auto-title, and never overwrites a manual
    rename made via CLI/Gateway/TUI (``set_auto_title`` returns ``False``,
    untouched, when a higher-authority title holds the row).  This means title
    refreshes (where state.db already holds the initial auto-title) are
    effectively no-ops at the state.db layer -- acceptable because the primary
    goal is ensuring ``hermes sessions list`` is not blank.

    On a title collision (two sessions with the same auto-title), the title is
    de-duplicated via ``get_next_title_in_lineage`` (e.g. "My Session" ->
    "My Session #2") and retried, so the second session is never left blank.
    """
    if not title:
        return
    db = _get_state_db(profile=profile)
    if not db:
        return
    try:
        # Ensure the session row exists (idempotent) so the UPDATE has a target.
        db.ensure_session(session_id=session_id, source='webui')
        # hermes-agent's SessionDB.set_auto_title_if_empty was renamed to
        # set_auto_title(session_id, title, *, source) in the state-module
        # split (agent commit 53db597201, released v2026.9.7). set_auto_title
        # preserves the same "only populate NULL / never clobber a manual
        # rename" semantics (returns False, untouched, when a higher-authority
        # title holds the row) and requires an explicit auto source.
        _llm_source = getattr(db, "TITLE_SOURCE_LLM", "llm")
        try:
            db.set_auto_title(session_id, title, source=_llm_source)
        except ValueError:
            # state.db enforces uniqueness on sessions.title, so a byte-identical
            # auto-title generated for two sessions raises ValueError here. Derive
            # a de-duplicated variant (e.g. "My Session" -> "My Session #2") and
            # retry instead of leaving the second row blank (#6964).
            alt = db.get_next_title_in_lineage(title)
            if alt and alt != title:
                db.set_auto_title(session_id, alt, source=_llm_source)
    except Exception:
        logger.debug("Failed to sync session title to state.db for %s", session_id)
    finally:
        try:
            db.close()
        except Exception:
            logger.debug("Failed to close state.db")
