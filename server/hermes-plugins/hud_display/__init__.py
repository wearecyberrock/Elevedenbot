"""Jarvis HUD display plugin - registration."""
from . import schemas, tools


def register(ctx):
    ctx.register_tool(name="hud_display", toolset="hud",
                      schema=schemas.HUD_DISPLAY, handler=tools.hud_display)
    ctx.register_tool(name="hud_dismiss", toolset="hud",
                      schema=schemas.HUD_DISMISS, handler=tools.hud_dismiss)
    ctx.register_tool(name="holo_model", toolset="hud",
                      schema=schemas.HOLO_MODEL, handler=tools.holo_model)
    ctx.register_tool(name="core_react", toolset="hud",
                      schema=schemas.CORE_REACT, handler=tools.core_react)
    ctx.register_tool(name="ui_control", toolset="hud",
                      schema=schemas.UI_CONTROL, handler=tools.ui_control)
