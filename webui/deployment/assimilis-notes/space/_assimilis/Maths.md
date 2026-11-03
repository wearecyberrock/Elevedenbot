---
tags: meta/library
---
# Maths in Assimilis Notes
Write maths the Obsidian way and it is drawn as you type:

* inline: `$x^2 + 1$`, which shows as $x^2 + 1$
* a block: `$$` on its own line, the maths, then `$$` on its own line

Money stays money: in "$20 and $30" the second `$` has a space before it, so it is not maths (the same rule Obsidian uses). Links inside maths (`\href`) are shown as text, never followed.

Drawn by [KaTeX](https://katex.org/) 0.19.0 (MIT), kept in `_assimilis/katex` so it works offline. Based on the MIT-licensed Silverbullet Math library by MrMugame.

```space-lua
-- priority: 40
assimilisMaths = {
  katex = js.import(system.getURLPrefix() .. ".fs/_assimilis/katex/katex.mjs")
}

function assimilisMaths.draw(expression, display)
  local html = assimilisMaths.katex.renderToString(expression, {
    trust = false,
    throwOnError = false,
    strict = "ignore",
    displayMode = display
  })
  return widget.new {
    display = display and "block" or "inline",
    html = html,
    cssClasses = { "as-maths" }
  }
end

syntax.define {
  name = "AssimilisMathsInline",
  startMarker = "\\$(?=[^\\s$])",
  endMarker = "(?<=[^\\s\\\\])\\$(?!\\d)",
  mode = "inline",
  startMarkerClass = "as-maths-mark",
  bodyClass = "as-maths-body",
  endMarkerClass = "as-maths-mark",
  renderWidget = function(body)
    return assimilisMaths.draw(body, false)
  end,
  renderHtml = function(body)
    return assimilisMaths.katex.renderToString(body, { trust = false, throwOnError = false, strict = "ignore", displayMode = false })
  end
}

syntax.define {
  name = "AssimilisMathsBlock",
  startMarker = "^\\$\\$\\s*$",
  endMarker = "^\\$\\$\\s*$",
  mode = "block",
  renderWidget = function(body)
    return assimilisMaths.draw(body, true)
  end,
  renderHtml = function(body)
    return assimilisMaths.katex.renderToString(body, { trust = false, throwOnError = false, strict = "ignore", displayMode = true })
  end
}
```

```space-style
@import url(".fs/_assimilis/katex/katex.min.css");

.sb-lua-directive-inline:has(.katex-html) {
  border: none !important;
}
.as-maths .katex-display {
  margin: 0.4em 0;
}
```
