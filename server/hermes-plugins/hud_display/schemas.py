"""Tool schemas for the Assimilis hologram panels (ported from wearecyberrock/jarvis_ai, MIT).

The description is what makes the agent USE the tool - keep it forceful. jarvis_ai learned that prose in SOUL.md
cannot out-compete an attractive tool schema; a real tool with an explicit description wins.
"""

HUD_DISPLAY = {
    "name": "hud_display",
    "description": (
        "Display something ON THE USER'S SCREEN as a holographic panel in the Assimilis Core. ALWAYS use this when "
        "the user asks to show, display, pull up, open, or put anything 'on screen': a video, a webpage, an image, "
        "a chart, a piece of text or code. This is the ONLY way to show them visual content - browser tools open "
        "pages invisibly and do NOT show the user anything. To show a video about a topic, first search the web "
        "for a YouTube URL, then call this with media=video. YouTube watch/short URLs embed automatically. "
        "For a chart pass media=chart and body as JSON {\"kind\": \"line\"|\"bar\", \"labels\": [...], "
        "\"series\": [{\"name\": ..., \"values\": [...]}]}. For text pass media=text and body as Markdown; for code "
        "pass media=code and body as the code."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "media": {
                "type": "string",
                "enum": ["video", "iframe", "image", "chart", "text", "code"],
                "description": "video = YouTube or direct video URL; iframe = any webpage; image = image URL; "
                               "chart / text / code = content passed in body",
            },
            "src": {"type": "string", "description": "Full URL for video, iframe or image"},
            "body": {"type": "string", "description": "Content for chart (JSON), text (Markdown) or code"},
            "title": {"type": "string", "description": "Short panel title, e.g. 'ARC REACTOR EXPLAINED'"},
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
