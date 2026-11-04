---
tags: meta/library
---
# Quick tools
A circle of the tools you reach for while writing: maths, an equation keyboard, a graph, runnable code, a diagram, a table, an attachment, and a quiz Assimilis builds from the note.

Open it with the **circle button** in the top bar, or type `/tools`. Hover or tab a spoke to read what it does; press `1`–`8` to pick one, arrows to move, `Escape` to close. On a phone the circle becomes a grid, so it stays thumb-sized.

Each spoke just writes ordinary Markdown, so notes opened in Obsidian are unaffected.

| Spoke | Writes |
| --- | --- |
| Maths lens | ` ```math ` — every form, roots, graph and the steps |
| Equation | the maths keyboard, which writes the LaTeX for you |
| Graph | ` ```graph ` — a curve you can drag and zoom |
| Code | ` ```python ` — runnable offline, with numpy and sympy |
| Diagram | ` ```mermaid ` — a flow or sequence |
| Table | a Markdown table |
| Attach | an image or file link into the vault |
| Quiz me | `quiz(...)`, the note language, so Assimilis builds questions from this note |

```space-lua
-- priority: 29
-- Loads the same lab bundle as Maths, graphs and code, whatever order the scripts load in.
local function labModule()
  if assimilisLab and assimilisLab.module then return assimilisLab.module() end
  assimilisLab = assimilisLab or {}
  if not assimilisLab.loaded then
    assimilisLab.loaded = js.import(system.getURLPrefix() .. ".fs/_assimilis/lib/assimilis-lab.mjs")
  end
  return assimilisLab.loaded
end

local function pickTool()
  local text = labModule().tools()
  if text then
    -- "|^|" is where the cursor lands.
    editor.insertAtCursor(text, false, true)
  end
end

slashCommand.define {
  name = "tools",
  description = "Quick tools: maths, equation, graph, code, diagram, table, attach, quiz",
  run = pickTool
}

actionButton.define {
  icon = "aperture",
  description = "Quick tools: maths, equation, graph, code, diagram, table, attach, quiz",
  priority = 3.2,
  run = pickTool
}

-- The spokes are also plain slash commands, so you can skip the circle once you know them.
for _, tool in ipairs({
  { name = "js", description = "JavaScript you can run", text = "```js\n|^|\n```\n" },
  { name = "diagram", description = "A mermaid flow or sequence diagram", text = "```mermaid\nflowchart LR\n  |^|\n```\n" },
  { name = "table", description = "A Markdown table", text = "\n| |  |\n| --- | --- |\n| |^| |  |\n" },
  { name = "attach", description = "Link an image or file from the vault", text = "![](|^|)" },
  { name = "quiz", description = "Ask Assimilis to build questions from this note", text = "\nquiz(|^|)\n" },
}) do
  slashCommand.define {
    name = tool.name,
    description = tool.description,
    run = function() editor.insertAtCursor(tool.text, false, true) end
  }
end
```
