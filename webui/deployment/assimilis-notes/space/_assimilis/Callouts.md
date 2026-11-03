---
tags: meta/library
---
# Obsidian callouts in Assimilis Notes
Obsidian's callout boxes keep working:

    > [!NOTE] Title
    > The text of the note.

The `[!NOTE]` marker becomes a coloured label. Kinds: note, info, tip, success, important, question, warning, caution, danger, error, bug, example, quote, abstract, todo. Any other word shows as a grey label. SilverBullet's own `> **note**` admonitions work too.

```space-lua
-- priority: 40
assimilisCallouts = {
  kinds = {
    note = "info", info = "info", todo = "info", abstract = "info", summary = "info", tldr = "info",
    tip = "good", hint = "good", success = "good", check = "good", done = "good",
    important = "key", question = "key", help = "key", faq = "key", example = "key",
    warning = "warn", caution = "warn", attention = "warn",
    danger = "bad", error = "bad", bug = "bad", failure = "bad", fail = "bad", missing = "bad",
    quote = "plain", cite = "plain"
  }
}

function assimilisCallouts.label(body)
  local word = string.lower(body)
  local tone = assimilisCallouts.kinds[word] or "plain"
  local text = string.upper(string.sub(word, 1, 1)) .. string.sub(word, 2)
  return widget.new {
    display = "inline",
    html = dom.span { class = "as-callout as-callout-" .. tone, ["data-kind"] = word, __rawText = text },
  }
end

syntax.define {
  name = "AssimilisCallout",
  startMarker = "\\[!(?=[A-Za-z][\\w-]*\\][+-]?)",
  endMarker = "\\][+-]?",
  mode = "inline",
  renderWidget = function(body)
    return assimilisCallouts.label(body)
  end,
  renderHtml = function(body)
    return '<span class="as-callout">' .. body .. '</span>'
  end
}
```

```space-style
.sb-lua-directive-inline:has(.as-callout) {
  border: none !important;
}
.as-callout {
  display: inline-block;
  padding: 0.05em 0.6em;
  border-radius: 999px;
  font-size: 0.85em;
  font-weight: 700;
  letter-spacing: 0.02em;
  border: 1px solid currentColor;
}
.as-callout-info  { color: #19d3f2; background: rgba(25, 211, 242, 0.12); }
.as-callout-good  { color: #3ddc84; background: rgba(61, 220, 132, 0.12); }
.as-callout-key   { color: #b48cff; background: rgba(180, 140, 255, 0.14); }
.as-callout-warn  { color: #ffb020; background: rgba(255, 176, 32, 0.14); }
.as-callout-bad   { color: #ff4a62; background: rgba(255, 31, 61, 0.14); }
.as-callout-plain { color: #a39aa6; background: rgba(163, 154, 166, 0.12); }
```
