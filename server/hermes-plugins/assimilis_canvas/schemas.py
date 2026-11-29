"""Tool schema: the Live Browser on the Assimilis canvas (server/api/holo_browser.py)."""

CANVAS_BROWSER = {
    "name": "canvas_browser",
    "description": (
        "Use a real web browser that the owner WATCHES LIVE on the Assimilis canvas (a Live Browser object set to "
        "'Agent tab'). Prefer this over invisible browsing when the owner asked you to look something up, fill a form "
        "or show them a page: they see every step and can take over. Steps: op='open' with a url (or a search phrase), "
        "then op='read' to get the page text, op='click' at x,y page pixels (from read's layout or the page width), "
        "op='type' text into the focused field, op='key' (Enter, Tab, Backspace, Escape, arrows), op='scroll' with dy, "
        "op='back'/'forward'/'reload', op='state' for the url and title. Only http(s) pages open."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "op": {"type": "string", "enum": ["open", "navigate", "read", "click", "type", "key", "scroll", "back",
                                              "forward", "reload", "state", "close"]},
            "url": {"type": "string", "description": "Page URL or search words (open, navigate)"},
            "x": {"type": "number", "description": "Page x in CSS pixels (click, scroll)"},
            "y": {"type": "number", "description": "Page y in CSS pixels (click, scroll)"},
            "text": {"type": "string", "description": "Text to type into the focused field (type)"},
            "key": {"type": "string", "description": "Enter, Tab, Backspace, Escape, Delete, ArrowUp/Down/Left/Right, Home, End, PageUp, PageDown"},
            "dy": {"type": "number", "description": "Scroll amount in pixels; positive scrolls down (scroll)"},
            "tab": {"type": "string", "description": "Tab id; default 'agent', the tab the owner's 'Agent tab' Live Browser shows"},
        },
        "required": ["op"],
    },
}
