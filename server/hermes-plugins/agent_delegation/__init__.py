"""Assimilis Universal Multi-Agent Delegation plugin — registration."""
from . import schemas, tools


def register(ctx):
    ctx.register_tool(
        name="list_assimilis_agents",
        toolset="delegation",
        schema=schemas.LIST_ASSIMILIS_AGENTS,
        handler=tools.list_assimilis_agents,
    )
    ctx.register_tool(
        name="delegate_to_agent",
        toolset="delegation",
        schema=schemas.DELEGATE_TO_AGENT,
        handler=tools.delegate_to_agent,
    )
