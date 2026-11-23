---
tags: meta/library
---
# The note language
Small calls you write straight into a note or a chat message to tell Assimilis what to do with it. In Assimilis Notes they show as coloured chips; put the cursor on one to edit it. Obsidian shows them as plain text.

| Call | What happens |
| --- | --- |
| `remember(my exam is on Dec 3)` | Kept in Assimilis memory (from a note: within 5 minutes) |
| `private(my PIN hint)` | Never goes into memory or recall |
| `compact(2d, key formulas only)` | After 2 days, Assimilis only recalls the short version (the note itself never changes) |
| `plan(…)` · `reason(…)` · `quiz(5)` | In chat: plan first, think it through, or add practice questions |
| `explain(simply)` · `present(8)` · `generate(flashcards)` | Ask Assimilis to explain this part from the ground up, turn it into slides, or make something new from it using only what the notes say |
| `due(Nov 20 3pm, COMP2140 assignment)` | A reminder on your HES calendar |

With other text on the line, a call covers that line. Alone on its line it covers everything below it until the next heading or `end()`. `remember(…)`, `private(…)` and `due(…)` carry their own content, so alone they cover just themselves. Calls inside code are ignored.

```space-lua
-- priority: 30
local chips = {
  { "remember", "🧠", "keep" }, { "private", "🔒", "private" }, { "compact", "🗜", "compact" },
  { "plan", "🗺", "plan" }, { "reason", "🧩", "reason" }, { "quiz", "❓", "quiz" },
  { "explain", "💡", "explain" }, { "present", "🖼", "present" }, { "generate", "✦", "generate" },
  { "assimilate", "⧉", "assimilate" },
  { "due", "📅", "due" }
}

for _, chip in ipairs(chips) do
  local verb, icon, tone = chip[1], chip[2], chip[3]
  local function draw(body)
    local label = body ~= "" and (verb .. " · " .. body) or verb
    return dom.span { class = "as-dir as-dir-" .. tone, title = verb .. "(" .. body .. ")", icon .. " " .. label }
  end
  syntax.define {
    name = "AssimilisDirective" .. verb,
    startMarker = "(?<![\\w.])" .. verb .. "\\(",
    endMarker = "\\)",
    mode = "inline",
    renderWidget = function(body) return widget.html(draw(body)) end,
    renderHtml = function(body) return draw(body) end
  }
end
```

```space-style
.as-dir {
  display: inline-block;
  padding: 0 0.5em;
  border-radius: 999px;
  font-size: 0.88em;
  line-height: 1.6;
  border: 1px solid;
  white-space: normal;
}
.as-dir-keep { color: #7ee787; border-color: rgba(126, 231, 135, 0.45); background: rgba(126, 231, 135, 0.08); }
.as-dir-private { color: #ffb3be; border-color: rgba(255, 31, 61, 0.5); background: rgba(255, 31, 61, 0.1); }
.as-dir-compact { color: #a39aa6; border-color: rgba(163, 154, 166, 0.45); background: rgba(163, 154, 166, 0.08); }
.as-dir-plan, .as-dir-reason { color: #19d3f2; border-color: rgba(25, 211, 242, 0.45); background: rgba(25, 211, 242, 0.08); }
.as-dir-assimilate { color: #19d3f2; border-color: rgba(25, 211, 242, 0.5); background: rgba(25, 211, 242, 0.1); }
.as-dir-quiz, .as-dir-explain, .as-dir-present, .as-dir-generate { color: #c792ea; border-color: rgba(199, 146, 234, 0.45); background: rgba(199, 146, 234, 0.08); }
.as-dir-due { color: #ffb020; border-color: rgba(255, 176, 32, 0.5); background: rgba(255, 176, 32, 0.08); }
.sb-lua-directive-inline:has(.as-dir) { border: none !important; }
```
