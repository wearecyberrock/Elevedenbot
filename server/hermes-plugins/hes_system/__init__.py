"""HES V2 Hermes plugin registration."""
from . import schemas, tools


def register(ctx):
    ctx.register_tool(name="hes_read_telemetry", toolset="hes", schema=schemas.READ_TELEMETRY, handler=tools.hes_read_telemetry)
    ctx.register_tool(name="hes_read_journal", toolset="hes", schema=schemas.READ_JOURNAL, handler=tools.hes_read_journal)
    ctx.register_tool(name="hes_write_journal", toolset="hes", schema=schemas.WRITE_JOURNAL, handler=tools.hes_write_journal)
    ctx.register_tool(name="hes_get_mirror", toolset="hes", schema=schemas.GET_MIRROR, handler=tools.hes_get_mirror)
    ctx.register_tool(name="hes_set_class", toolset="hes", schema=schemas.SET_CLASS, handler=tools.hes_set_class)
    ctx.register_tool(name="hes_manage_rules", toolset="hes", schema=schemas.MANAGE_RULES, handler=tools.hes_manage_rules)
    ctx.register_tool(name="hes_create_quest_or_trial", toolset="hes", schema=schemas.CREATE_QUEST, handler=tools.hes_create_quest_or_trial)
    ctx.register_tool(name="hes_evolve_domain", toolset="hes", schema=schemas.EVOLVE_DOMAIN, handler=tools.hes_evolve_domain)
    ctx.register_tool(name="hes_log_domain_record", toolset="hes", schema=schemas.LOG_DOMAIN_RECORD, handler=tools.hes_log_domain_record)
    ctx.register_tool(name="hes_push_popup", toolset="hes", schema=schemas.PUSH_POPUP, handler=tools.hes_push_popup)
    ctx.register_hook("pre_llm_call", tools.hes_context_hook)
