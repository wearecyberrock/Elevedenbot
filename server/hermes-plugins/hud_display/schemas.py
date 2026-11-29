"""Tool schemas for the Assimilis hologram panels (ported from wearecyberrock/jarvis_ai, MIT).

The description is what makes the agent USE the tool - keep it forceful. jarvis_ai learned that prose in SOUL.md
cannot out-compete an attractive tool schema; a real tool with an explicit description wins.
"""

HUD_DISPLAY = {
    "name": "hud_display",
    "description": (
        "Display something ON THE USER'S SCREEN as a holographic panel in the Assimilis Core. ALWAYS use this when "
        "the user asks to show, display, pull up, open, or put anything 'on screen': a video, audio, webpage, image, "
        "chart, live interactive HTML/SVG/Canvas animation, or piece of text/code. "
        "This is the ONLY way to show visual content - browser tools open pages invisibly. "
        "For a 3D OBJECT (a body, a vehicle, a suit, a device, a building) do NOT write it here: use holo_model, "
        "which builds a realistic hologram from a spec. Use media='html' only for live visual code that is not an object. "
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

HOLO_MODEL = {
    "name": "holo_model",
    "description": (
        "Show a REALISTIC 3D hologram on the Assimilis canvas (Iron Man / JARVIS style: bloom, scan light, callout "
        "labels, orbit, true-colour mode). Use it for ANY physical thing: a human body, a car, a suit of armour, a "
        "device, a building. Built-ins: model='human' | 'armor' | 'batsignal' | 'sportscar'. For anything else, "
        "BUILD FROM A REAL REFERENCE first (the assimilis-holo-lab skill): look up the real dimensions and photos, "
        "then write a spec in metres - {title, palette, reference:{source, dimensions:{length,width,height}}, "
        "parts:[...], labels:[{text, at:[x,y,z]}], animate:{spin, scan}, camera, target}. Parts: 'body' (a vehicle "
        "lofted from side/plan profiles, wheels, grille, lights), blended solids (ellipsoid, sphere, capsule, cone, "
        "box, cylinder, torus with blend / mirror / cut / glow), 'beam', 'emblem', 'shape2d'. The viewer checks the "
        "built size against reference.dimensions and shows REF ✓ or ✗. Never draw logos or badges."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "model": {"type": "string", "description": "A built-in: human, armor, batsignal, sportscar (a spec may extend it)"},
            "spec": {"type": "object", "description": "The hologram spec (see the description and the assimilis-holo-lab skill)"},
            "title": {"type": "string", "description": "Short title, e.g. 'SPORTS COUPÉ (M4-CLASS)'"},
            "replace": {"type": "boolean", "description": "Update the last agent hologram instead of opening a new one"},
        },
    },
}

CORE_REACT = {
    "name": "core_react",
    "description": (
        "Give the particle orb at the centre of the Assimilis Core a quick expressive reaction: a question mark, "
        "exclamation, tick, arrow, thinking, wave, spark, a short word of particle text, or a tiny line / bar chart "
        "(data=[...]). It is a mood signal, not a display: to SHOW an object use holo_model, for media use hud_display."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "reaction": {
                "type": "string",
                "enum": [
                    "sphere", "question", "exclaim", "arrow", "arrow-track",
                    "arrow-right", "arrow-left", "arrow-up", "arrow-down",
                    "check", "thinking", "wave", "spark", "text",
                    "line-chart", "bar-chart",
                ],
                "description": "Particle reaction, short text, or a tiny chart",
            },
            "text": {
                "type": "string",
                "description": "Short word or phrase (up to 16 chars, e.g. 'HI', 'READY', 'SYNC') when reaction='text'",
            },
            "data": {
                "type": "array",
                "items": {"type": "number"},
                "description": "Number array for live line-chart or bar-chart morphs (e.g. [22, 48, 34, 72, 88])",
            },
            "angle": {
                "type": "number",
                "description": "Optional arrow direction in radians (0=right, 1.57=down, 3.14=left, -1.57=up)",
            },
            "target": {
                "type": "string",
                "description": "Optional Core node ID to point the particle arrow toward",
            },
            "duration_ms": {
                "type": "integer",
                "description": "How long to hold before dissolving back to the orb (ms, default 7000/14000; 0 = hold until changed)",
            },
        },
        "required": ["reaction"],
    },
}
