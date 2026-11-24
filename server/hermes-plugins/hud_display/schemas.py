"""Tool schemas for the Assimilis hologram panels (ported from wearecyberrock/jarvis_ai, MIT).

The description is what makes the agent USE the tool - keep it forceful. jarvis_ai learned that prose in SOUL.md
cannot out-compete an attractive tool schema; a real tool with an explicit description wins.
"""

HUD_DISPLAY = {
    "name": "hud_display",
    "description": (
        "Display something ON THE USER'S SCREEN as a holographic panel in the Assimilis Core. ALWAYS use this when "
        "the user asks to show, display, pull up, open, or put anything 'on screen': a video, audio, webpage, image, "
        "chart, live interactive HTML/SVG/Canvas/3D hologram animation (e.g. Iron Man exploded car parts, CAD, charts), "
        "or piece of text/code. This is the ONLY way to show visual content - browser tools open pages invisibly. "
        "For interactive 3D or live visual code in Iron Man hologram style, pass media='3d' or media='html' with "
        "self-contained HTML/CSS/JS/Canvas/WebGL code in body (or preset name like 'car-parts' or 'arc-reactor'). "
        "For a chart pass media='chart' and body as JSON {\"kind\": \"line\"|\"bar\", \"labels\": [...], "
        "\"series\": [{\"name\": ..., \"values\": [...]}]}. For video pass media='video' with a YouTube or direct URL; "
        "for audio pass media='audio' with a direct audio URL."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "media": {
                "type": "string",
                "enum": ["video", "audio", "iframe", "image", "chart", "text", "code", "3d", "html"],
                "description": "video/audio/iframe/image use src URL; chart/text/code/3d/html render content from body",
            },
            "src": {"type": "string", "description": "Full URL for video, audio, iframe or image"},
            "body": {"type": "string", "description": "Content for chart (JSON), text (Markdown), code, or live 3d/html hologram"},
            "title": {"type": "string", "description": "Short panel title, e.g. 'MARK VII CAR CHASSIS'"},
            "position": {
                "type": "string",
                "enum": ["center", "left", "right"],
                "description": "center for one large panel; left/right for smaller side panels when showing several",
            },
        },
        "required": ["media", "title"],
    },
}

HUD_DISMISS = {
    "name": "hud_dismiss",
    "description": "Dismiss all holographic panels from the user's Assimilis Core screen. Use when they say to "
                   "close, clear, or dismiss what's on screen.",
    "parameters": {"type": "object", "properties": {}},
}
