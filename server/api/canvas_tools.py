"""Which agent tools a Notes canvas MCP node may call directly.

The canvas "MCP Tool Runner" node calls tools without going through the
agent's turn, so the agent's own approval rules do not run. That is acceptable
for tools from MCP servers the owner configured, which is what the node is for.
It is not acceptable for the agent's built-in tools (terminal, code execution,
file writes, messaging, browser), which must stay behind the agent's approvals.

An operator can still allow named built-in tools with
``ASSIMILIS_CANVAS_AGENT_TOOLS=tool_a,tool_b``.
"""
from __future__ import annotations

import os
from typing import Optional

ALLOW_ENV = "ASSIMILIS_CANVAS_AGENT_TOOLS"


def _allowed_extra() -> set[str]:
    return {t.strip() for t in os.environ.get(ALLOW_ENV, "").split(",") if t.strip()}


def refusal(tool_name: str, toolset: Optional[str]) -> str:
    """"" when the canvas may call this registered tool, else the reason it may not."""
    if (toolset or "").startswith("mcp-"):
        return ""
    if tool_name in _allowed_extra():
        return ""
    return (
        f"The canvas MCP node only runs tools from MCP servers. '{tool_name}' is a built-in "
        f"agent tool (toolset '{toolset or 'unknown'}'), so it must go through the agent in chat, "
        f"where its approval rules apply. An operator can allow it with {ALLOW_ENV}."
    )
