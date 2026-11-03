---
tags: meta/library
---
# Maths, graphs and code
These blocks come alive in Assimilis Notes. In Obsidian they stay ordinary code blocks, so nothing breaks there.

| Write | You get |
| --- | --- |
| ` ```math ` with one line of maths per line, e.g. `(x+1)^2` or `2x+3=7` | Each line simplified, expanded and factored, with its roots, derivative and integral, a graph, and the steps with the rule used at each one |
| ` ```graph ` with one curve per line, e.g. `y = sin(x)`; add `x: -5..5` to set the range | A graph you can drag and zoom |
| ` ```python ` | A Run button. Prints, errors and matplotlib plots show under the code. numpy, matplotlib and sympy work offline |
| ` ```js ` | A Run button. The code runs walled off from your notes and your account |
| ` ```mermaid ` | A diagram |
| `/equation` | A maths keyboard that writes the LaTeX for you |

Plain maths (`x^2`, `sqrt(x)`, `2x`) and LaTeX (`\frac{x}{2}`) both work. Lines starting with `%` are notes to yourself. Code only runs when you press Run, and run output is never saved into the note.

Built on Algebrite, mathsteps, Compute Engine, function-plot, highlight.js, MathLive, Mermaid (MIT, Apache-2.0, BSD) and Pyodide (MPL-2.0); licences are in `_assimilis/lib/LICENSES`.

```space-lua
-- priority: 30
assimilisLab = assimilisLab or {}

function assimilisLab.module()
  if not assimilisLab.loaded then
    assimilisLab.loaded = js.import(system.getURLPrefix() .. ".fs/_assimilis/lib/assimilis-lab.mjs")
  end
  return assimilisLab.loaded
end

local function block(node)
  return widget.new { html = node, display = "block" }
end

codeWidget.define {
  language = "math",
  render = function(body) return block(assimilisLab.module().lens(body)) end
}

codeWidget.define {
  language = "graph",
  render = function(body) return block(assimilisLab.module().graph(body)) end
}

for _, lang in ipairs({ "python", "py", "js", "javascript" }) do
  codeWidget.define {
    language = lang,
    render = function(body, pageName) return block(assimilisLab.module().code(lang, body, pageName)) end
  }
end

codeWidget.define {
  language = "mermaid",
  render = function(body) return block(assimilisLab.module().diagram(body)) end
}

slashCommand.define {
  name = "equation",
  description = "Write maths with a maths keyboard",
  run = function()
    local text = assimilisLab.module().equation("")
    if text then
      editor.insertAtCursor(text)
    end
  end
}

slashCommand.define {
  name = "maths-lens",
  description = "A block that shows every form of your maths, its graph and the steps",
  run = function()
    editor.insertAtCursor("```math\n|^|\n```\n", false, true)
  end
}

slashCommand.define {
  name = "graph",
  description = "A graph you can drag and zoom",
  run = function()
    editor.insertAtCursor("```graph\ny = |^|\n```\n", false, true)
  end
}

slashCommand.define {
  name = "python",
  description = "Python you can run",
  run = function()
    editor.insertAtCursor("```python\n|^|\n```\n", false, true)
  end
}
```
