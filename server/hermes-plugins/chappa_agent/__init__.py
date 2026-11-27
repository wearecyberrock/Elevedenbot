"""Assimilis ↔ Chappa V2 native Hermes plugin registration."""
from . import schemas, tools


def register(ctx):
    ctx.register_tool(name="chappa_status", toolset="security", schema=schemas.CHAPPA_STATUS, handler=tools.chappa_status)
    ctx.register_tool(name="chappa_triage", toolset="security", schema=schemas.CHAPPA_TRIAGE, handler=tools.chappa_triage)
    ctx.register_tool(name="chappa_globe_focus", toolset="security", schema=schemas.CHAPPA_GLOBE_FOCUS, handler=tools.chappa_globe_focus)
    ctx.register_tool(name="chappa_defensive_check", toolset="security", schema=schemas.CHAPPA_DEFENSIVE_CHECK, handler=tools.chappa_defensive_check)
    ctx.register_tool(name="chappa_vigil_workflows", toolset="security", schema=schemas.CHAPPA_VIGIL_WORKFLOWS, handler=tools.chappa_vigil_workflows)
    ctx.register_tool(name="chappa_vigil_findings", toolset="security", schema=schemas.CHAPPA_VIGIL_FINDINGS, handler=tools.chappa_vigil_findings)
