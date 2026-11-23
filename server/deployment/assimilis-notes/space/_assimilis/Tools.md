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
  description = "Quick tools: maths, equation, graph, code, diagram, table, attach, draw, quiz",
  run = pickTool
}

-- A drawing is plain JSON in a ```drawing block, so the note stays text and still syncs offline.
codeWidget.define {
  language = "drawing",
  render = function(body)
    return widget.new { html = labModule().drawing(body), display = "block" }
  end
}

slashCommand.define {
  name = "drawing",
  description = "Draw with a pen, finger or tablet; it saves into the note",
  run = function()
    local text = labModule().draw("")
    if text then editor.insertAtCursor(text) end
  end
}

-- Relationship map. Either "A -> B" lines, or the single word `links` to map this note's [[links]].
local function jsonString(s)
  s = string.gsub(s, "\\", "\\\\")
  s = string.gsub(s, '"', '\\"')
  s = string.gsub(s, "\n", " ")
  return '"' .. s .. '"'
end

codeWidget.define {
  language = "relations",
  render = function(body, pageName)
    local edges, focus = {}, nil
    local trimmed = string.match(body or "", "^%s*(.-)%s*$")
    if trimmed == "" or trimmed == "links" then
      -- Map this note: every [[link]] on the page becomes a connection from the page itself.
      focus = pageName
      local ok, text = pcall(function() return space.readPage(pageName) end)
      if ok and text then
        local seen = {}
        for target in string.gmatch(text, "%[%[([^%]|#]+)") do
          target = string.match(target, "^%s*(.-)%s*$")
          if target ~= "" and not seen[target] then
            seen[target] = true
            table.insert(edges, "[" .. jsonString(pageName) .. "," .. jsonString(target) .. "]")
          end
        end
      end
    else
      for line in string.gmatch(body, "[^\n]+") do
        local a, b = string.match(line, "^%s*(.-)%s*%->%s*(.-)%s*$")
        if a and b and a ~= "" and b ~= "" then
          table.insert(edges, "[" .. jsonString(a) .. "," .. jsonString(b) .. "]")
        end
      end
    end
    local spec = '{"edges":[' .. table.concat(edges, ",") .. ']'
      .. (focus and (',"focus":' .. jsonString(focus)) or "") .. '}'
    return widget.new { html = labModule().relations(spec), display = "block" }
  end
}

slashCommand.define {
  name = "relations",
  description = "A node map of how notes or ideas connect (or `links` to map this note)",
  run = function()
    editor.insertAtCursor("```relations\nlinks\n```\n", false, true)
  end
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
  { name = "explain", description = "Ask Assimilis to explain this part from the ground up", text = "\nexplain(|^|)\n" },
  { name = "present", description = "Ask Assimilis to turn this part into slides", text = "\npresent(|^|)\n" },
  { name = "generate", description = "Ask Assimilis to make something from this part (flashcards, summary, outline)", text = "\ngenerate(|^|)\n" },
  { name = "assimilate", description = "Fold a repo or tool into Assimilis through the assimilation engine", text = "\nassimilate(|^|)\n" },
}) do
  slashCommand.define {
    name = tool.name,
    description = tool.description,
    run = function() editor.insertAtCursor(tool.text, false, true) end
  }
end
```
