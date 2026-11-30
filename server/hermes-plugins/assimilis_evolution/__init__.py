"""Assimilis Evolution (the Assimilation Engine) - registration."""
from . import schemas, tools


def register(ctx):
    ctx.register_tool(name="assimilate", toolset="assimilation",
                      schema=schemas.ASSIMILATE, handler=tools.assimilate)
    ctx.register_tool(name="evolution_log", toolset="assimilation",
                      schema=schemas.EVOLUTION_LOG, handler=tools.evolution_log)
    ctx.register_tool(name="evolution_recent", toolset="assimilation",
                      schema=schemas.EVOLUTION_RECENT, handler=tools.evolution_recent)
    ctx.register_tool(name="evolution_report", toolset="assimilation",
                      schema=schemas.EVOLUTION_REPORT, handler=tools.evolution_report)
    # Each new chat starts with the owner's standing corrections, so the same mistake is not made twice.
    ctx.register_hook("pre_llm_call", tools.standing_corrections_hook)
