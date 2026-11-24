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

CORE_REACT = {
    "name": "core_react",
    "description": (
        "Morph the reactive 1,200-particle murmuration ball at the center of the Assimilis Core into expressive "
        "holographic reactions, crisp particle text, 3D rotating objects (car, gear, craft, helix, globe, cube, "
        "pyramid, rocket, drone, atom, heart, torus, robot, sword, house, tree, diamond), live data charts "
        "(line-chart, bar-chart with data=[...]), custom AI-invented 3D wireframes (reaction='custom' with compact "
        "spec JSON — 10x-50x cheaper in tokens than full HTML/WebGL), image-to-3D-hologram (reaction='image', src=URL), "
        "and 3D-pinned callout annotations (text, number badges, leader lines, CAD shapes)."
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
                    "car", "gear", "craft", "helix", "globe", "cube", "pyramid",
                    "rocket", "drone", "atom", "heart", "torus", "robot", "sword",
                    "house", "tree", "diamond",
                    "line-chart", "bar-chart", "custom", "image",
                ],
                "description": "Particle formation, 3D model, live chart, custom 3D wireframe, or image hologram",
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
            "spec": {
                "type": "object",
                "description": (
                    "Compact 3D wireframe spec when reaction='custom': "
                    "{segments: [[x0,y0,z0,x1,y1,z1,w?,accent?]], polylines: [{pts:[[x,y,z]], closed?, w?, accent?}], "
                    "circles: [[cx,cy,cz,r,'xy'|'xz'|'yz',steps?,w?,accent?]], boxes: [[x0,y0,z0,x1,y1,z1,w?,accent?]], "
                    "spheres: [[cx,cy,cz,r,count?,accent?]]}"
                ),
            },
            "src": {
                "type": "string",
                "description": "Image URL or data:image/... URI when reaction='image' to convert into a 3D particle hologram",
            },
            "annotations": {
                "type": "array",
                "items": {"type": "object"},
                "description": (
                    "Optional 3D-pinned holographic callouts: "
                    "{kind:'text'|'number'|'line'|'shape', num?, text?, pos:[x,y,z], from?, to?, shape?:'reticle'|'rect'|'bracket'|'circle'|'arrow', r?, arrow?, pin3d?:true}"
                ),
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
