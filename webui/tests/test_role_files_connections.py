"""DAOP phase 1, data scopes: a role's files and connections scopes, enforced by the member's own World server.

The policy comes from the broker (tests/test_role_data_scopes.py covers that path end to end); here it is given
directly, and the gates are the real ones: the route gate in every dispatcher, the two path resolvers, the MCP
list filter and the MCP run.
"""
import sys
from pathlib import Path
from types import SimpleNamespace

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

import pytest  # noqa: E402

from api import helpers, role_scopes, routes, workspace  # noqa: E402

SRC = (REPO / 'api' / 'routes.py').read_text(encoding='utf-8')


def role(**scopes):
    full = {'memory': [], 'files': [], 'connections': []}
    full.update(scopes)
    return {'tier': 'staff', 'closed': False, 'scopes': full}


@pytest.fixture
def bind(monkeypatch):
    def _bind(pol):
        monkeypatch.setattr(role_scopes, 'policy', lambda *a, **k: pol)
    return _bind


@pytest.fixture
def refused(monkeypatch):
    """What the route gate answered: [(message, status)]."""
    out = []
    monkeypatch.setattr(routes, 'bad', lambda handler, msg, status=400: out.append((msg, status)) or True)
    return out


def gate(path):
    handler = SimpleNamespace(path=path)
    return routes._role_scope_refused(handler, SimpleNamespace(path=path, query=''))


def test_which_routes_reach_files_and_which_reach_connections():
    kind = role_scopes.route_kind
    for p in ('/api/list', '/api/file', '/api/file/raw', '/api/file/save', '/api/file/delete', '/api/upload',
              '/api/upload/extract', '/api/workspace/upload', '/api/workspaces', '/api/workspaces/add'):
        assert kind(p) == 'files', p
    for p in ('/api/mcp/servers', '/api/mcp/tools', '/api/mcp/execute', '/api/mcp/servers/Gmail'):
        assert kind(p) == 'connections', p
    for p in ('/api/world/memory', '/api/world/canvas', '/api/files-not', '/api/mcpx', '/api/sessions', '/'):
        assert kind(p) is None, p


def test_no_role_policy_binds_nothing(bind, refused, tmp_path):
    bind(None)                                            # the owner, an unmanaged server, a position without a tier
    assert not gate('/api/list') and not gate('/api/mcp/servers/gmail') and refused == []
    assert workspace.safe_resolve_ws(tmp_path, 'a/b.txt') == (tmp_path / 'a/b.txt').resolve()
    assert role_scopes.connection_allowed('anything') and role_scopes.file_allowed('anything')


def test_an_empty_scope_refuses_every_route_of_that_kind(bind, refused):
    bind(role(memory=['own']))                            # no files, no connections
    for p in ('/api/list', '/api/file/save', '/api/upload', '/api/workspaces', '/api/mcp/servers', '/api/mcp/execute'):
        assert gate(p), p
    assert {s for _, s in refused} == {403} and len(refused) == 6
    assert "doesn't allow files" in refused[0][0] and "doesn't allow connections" in refused[-1][0]
    assert not gate('/api/world/memory') and not gate('/api/sessions')      # other routes aren't this gate's


def test_own_and_star_reach_the_whole_workspace_and_every_connection(bind, refused, tmp_path):
    for names in (['own'], ['*']):
        bind(role(files=names, connections=names))
        assert not gate('/api/list') and not gate('/api/mcp/servers/gmail')
        assert workspace.safe_resolve_ws(tmp_path, 'anywhere/x.md')
        assert helpers.safe_resolve(tmp_path, 'anywhere/x.md')
        assert role_scopes.connection_allowed('gmail')
    assert refused == []


def test_named_folders_and_files_are_all_a_role_can_open(bind, tmp_path):
    bind(role(files=['docs/*', 'notes.md']))
    for ok in ('docs', 'docs/a.md', 'docs/sub/b.md', 'notes.md', './docs/a.md', 'docs/../docs/a.md'):
        assert workspace.safe_resolve_ws(tmp_path, ok), ok
        assert helpers.safe_resolve(tmp_path, ok), ok
    for no in ('', '.', 'docs2/a.md', 'documents', 'notes.md.bak', 'other/notes.md', 'docs/../secret.md'):
        with pytest.raises(ValueError, match="role doesn't allow"):
            workspace.safe_resolve_ws(tmp_path, no)
        with pytest.raises(ValueError, match="role doesn't allow"):
            helpers.safe_resolve(tmp_path, no)
    with pytest.raises(ValueError, match='traversal'):                       # leaving the workspace is still refused first
        workspace.safe_resolve_ws(tmp_path, '../outside.md')


def test_a_link_inside_an_allowed_folder_cannot_reach_a_file_outside_the_scope(bind, tmp_path):
    (tmp_path / 'docs').mkdir()
    (tmp_path / 'private.md').write_text('Sample: not for this role', encoding='utf-8')
    (tmp_path / 'docs' / 'link.md').symlink_to(tmp_path / 'private.md')
    bind(role(files=['docs/*']))
    with pytest.raises(ValueError, match="role doesn't allow"):
        workspace.safe_resolve_ws(tmp_path, 'docs/link.md')


def test_named_connections_are_all_a_role_can_see_change_or_run(bind, refused):
    bind(role(connections=['notion', 'Gmail']))
    assert not gate('/api/mcp/servers') and not gate('/api/mcp/tools')       # the lists are filtered instead
    assert not gate('/api/mcp/servers/notion')
    assert gate('/api/mcp/servers/stripe') and refused[-1] == (
        "Your role doesn't allow this connection. The business owner can change that in People.", 403)
    assert role_scopes.connection_allowed('Gmail') and not role_scopes.connection_allowed('gmail')   # names keep their case
    assert routes._handle_mcp_execute(SimpleNamespace(), {'server': 'stripe', 'tool': 'charge'}) is True
    assert refused[-1][1] == 403                                             # refused before anything runs


def test_a_closed_policy_reaches_nothing(bind, refused, tmp_path):
    bind(dict(role_scopes.CLOSED))
    assert gate('/api/list') and gate('/api/mcp/servers')
    with pytest.raises(ValueError):
        workspace.safe_resolve_ws(tmp_path, 'a.txt')


def test_every_dispatcher_starts_with_the_gate_and_the_mcp_lists_are_filtered():
    for method in ('get', 'post', 'patch', 'delete', 'put'):
        start = SRC.index(f'def handle_{method}(handler, parsed) -> bool:')
        assert 'if _role_scope_refused(handler, parsed):' in SRC[start:start + 260], method
    assert SRC.count('if role_scopes.connection_allowed(k)}') == 3          # the servers, tools and note-source lists
