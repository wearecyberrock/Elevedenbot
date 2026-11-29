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
    ctx.register_tool(
        name="check_agent_run",
        toolset="delegation",
        schema=schemas.CHECK_AGENT_RUN,
        handler=tools.check_agent_run,
    )
    ctx.register_tool(
        name="post_run_note",
        toolset="delegation",
        schema=schemas.POST_RUN_NOTE,
        handler=tools.post_run_note,
    )
    ctx.register_tool(
        name="read_run_notes",
        toolset="delegation",
        schema=schemas.READ_RUN_NOTES,
        handler=tools.read_run_notes,
    )
    ctx.register_tool(
        name="memory_recall",
        toolset="delegation",
        schema=schemas.MEMORY_RECALL,
        handler=tools.memory_recall,
    )
    ctx.register_tool(
        name="memory_remember",
        toolset="delegation",
        schema=schemas.MEMORY_REMEMBER,
        handler=tools.memory_remember,
    )
