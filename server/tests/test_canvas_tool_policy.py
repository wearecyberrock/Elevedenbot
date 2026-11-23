"""The Notes canvas MCP node may run MCP-server tools, but not the agent's
built-in tools (terminal, code, files, messaging), which must stay behind the
agent's approval rules."""
import sys
import types
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from api import canvas_tools  # noqa: E402


class FakeRegistry:
    def __init__(self):
        self.calls = []
        self.toolsets = {"terminal": "terminal", "mcp-github.search": "mcp-github"}

    def get_all_tool_names(self):
        return sorted(self.toolsets)

    def get_toolset_for_tool(self, name):
        return self.toolsets.get(name)

    def dispatch(self, name, args):
        self.calls.append(name)
        return {"ran": name}


def _route_with(monkeypatch, fake):
    import api.routes as routes
    tools_pkg = types.ModuleType("tools")
    reg_mod = types.ModuleType("tools.registry")
    reg_mod.registry = fake
    monkeypatch.setitem(sys.modules, "tools", tools_pkg)
    monkeypatch.setitem(sys.modules, "tools.registry", reg_mod)
    monkeypatch.setattr(routes, "j", lambda h, payload, status=200: payload)
    return routes._handle_mcp_execute


def test_builtin_agent_tool_is_refused(monkeypatch):
    monkeypatch.delenv(canvas_tools.ALLOW_ENV, raising=False)
    fake = FakeRegistry()
    res = _route_with(monkeypatch, fake)(None, {"tool": "terminal", "arguments": {"command": "id"}})
    assert res["status"] == "error" and res["dispatched_by"] == "refused"
    assert "built-in agent tool" in res["error"]
    assert fake.calls == []


def test_mcp_server_tool_runs(monkeypatch):
    monkeypatch.delenv(canvas_tools.ALLOW_ENV, raising=False)
    fake = FakeRegistry()
    res = _route_with(monkeypatch, fake)(None, {"server": "github", "tool": "search", "arguments": {}})
    assert res["status"] == "ok" and res["tool"] == "mcp-github.search"
    assert fake.calls == ["mcp-github.search"]


def test_operator_can_allow_a_named_builtin_tool(monkeypatch):
    monkeypatch.setenv(canvas_tools.ALLOW_ENV, "terminal")
    fake = FakeRegistry()
    res = _route_with(monkeypatch, fake)(None, {"tool": "terminal", "arguments": {}})
    assert res["status"] == "ok" and fake.calls == ["terminal"]


def test_policy_unit():
    assert canvas_tools.refusal("x", "mcp-files") == ""
    assert canvas_tools.refusal("write_file", "file")
    assert canvas_tools.refusal("mystery", None)
