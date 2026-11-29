"""Assimilis canvas tools for every Hermes agent - registration."""
from . import schemas, tools


def register(ctx):
    ctx.register_tool(name="canvas_browser", toolset="assimilis_canvas",
                      schema=schemas.CANVAS_BROWSER, handler=tools.canvas_browser)
