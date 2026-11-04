---
tags: meta/library
---
# Assimilis look
The Assimilis colours (near-black, Assimilis red, cyan links) and a readable font for long notes. Code and maths keep a fixed-width font. Always dark, whatever the device's own setting.

```space-lua
-- priority: 40
-- Runs whenever the scripts load, which on a first visit is after the editor has started.
function assimilisDark()
  if editor.getUiOption("darkMode") ~= true then
    editor.setUiOption("darkMode", true)
  end
end
assimilisDark()
event.listen { name = "editor:init", run = assimilisDark }
```

```space-style
html, html[data-theme="dark"], html[data-theme="light"] {
  color-scheme: dark;
  --ui-font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --editor-font: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --ui-accent-color: #ff1f3d;
  --ui-accent-contrast-color: #ffffff;
  --link-color: #19d3f2;
  --link-missing-color: #ffb020;
  --meta-color: #ff4a62;
  --subtle-color: #a39aa6;
  --subtle-background-color: rgba(255, 255, 255, 0.05);
  --ui-surface-border-color: #3a1a22;
  --root-background-color: #07040a;
  --root-color: #ece4e6;
  --top-color: #ffffff;
  --top-background-color: #0c0609;
  --top-border-color: #3a1a22;
  --top-saved-color: #ffffff;
  --top-unsaved-color: #ffb3be;
  --panel-background-color: #12070b;
  --panel-border-color: #3a1a22;
  --bhs-background-color: #07040a;
  --bhs-border-color: #3a1a22;
  --modal-background-color: #12070b;
  --modal-color: #ece4e6;
  --modal-border-color: #3a1a22;
  --button-background-color: #170a0f;
  --button-hover-background-color: #22101a;
  --button-color: #ece4e6;
  --button-border-color: #3a1a22;
  --editor-caret-color: #ff4a62;
  --editor-selection-background-color: rgba(255, 31, 61, 0.22);
  --editor-heading-color: #ffffff;
  --editor-hashtag-background-color: rgba(255, 31, 61, 0.14);
  --editor-hashtag-color: #ffb3be;
  --editor-hashtag-border-color: rgba(255, 31, 61, 0.4);
  --editor-blockquote-background-color: rgba(25, 211, 242, 0.06);
  --editor-blockquote-border-color: #19d3f2;
  --editor-blockquote-color: #d8d0d3;
  --editor-code-background-color: #0b0508;
  --editor-frontmatter-background-color: rgba(255, 255, 255, 0.03);
  --editor-frontmatter-color: #a39aa6;
  --editor-wiki-link-page-color: #19d3f2;
  --editor-wiki-link-page-background-color: rgba(25, 211, 242, 0.08);
  --editor-wiki-link-color: #8fdcec;
  --editor-list-bullet-color: #ff4a62;
  --editor-table-head-background-color: #22101a;
  --editor-table-head-color: #ffffff;
  --editor-table-even-background-color: rgba(255, 255, 255, 0.04);
}
.cm-content code, .sb-code, .sb-code-info, .sb-fenced-code {
  font-family: "iA-Mono", "JetBrains Mono", Menlo, monospace;
}
.cm-editor .cm-content {
  line-height: 1.6;
}
```

## Premium craft layer
Depth, type and motion on top of the colours above: the same house signature as the rest of Assimilis (offset shadow plus a cyan channel-split edge, a 1px edge light, one easing curve). No webfonts, so it still works offline on every device.

```space-style
html, html[data-theme="dark"], html[data-theme="light"] {
  /* House depth signature: real offset+blur, tinted to the canvas, plus the cyan channel split. */
  --as-ease: cubic-bezier(.23, 1, .32, 1);
  --as-depth-1: 0 2px 8px rgba(0,0,0,.45);
  --as-depth-2: 0 12px 40px rgba(0,0,0,.55), -3px 0 0 rgba(25,211,242,.20);
  --as-depth-3: 0 26px 80px rgba(0,0,0,.62), -4px 0 0 rgba(25,211,242,.30);
  --as-edge: inset 0 1px 0 rgba(255,255,255,.055);
}
/* A lit room rather than a flat sheet: a faint crimson rise and cyan floor behind everything. */
#sb-root::before {
  content: ""; position: fixed; inset: 0; pointer-events: none; z-index: 0;
  background:
    radial-gradient(120% 70% at 50% -10%, rgba(255,31,61,.07), transparent 58%),
    radial-gradient(100% 60% at 50% 115%, rgba(25,211,242,.045), transparent 62%);
}
#sb-root > * { position: relative; z-index: 1; }

/* Chrome: top bar and panels become raised surfaces, not outlined boxes. */
#sb-top { box-shadow: var(--as-depth-1), var(--as-edge); }
.sb-panel, #sb-modal-box, .sb-filter-box, .sb-mini-editor, .cm-tooltip, .cm-tooltip-autocomplete {
  border-radius: 12px; box-shadow: var(--as-depth-2), var(--as-edge);
}
#sb-modal-box { border-radius: 16px; box-shadow: var(--as-depth-3), var(--as-edge); }

/* Buttons: real states, press feedback, one easing. */
#sb-top button, .sb-button, .sb-actions button {
  border-radius: 9px;
  transition: background-color .15s var(--as-ease), color .15s var(--as-ease),
              border-color .15s var(--as-ease), transform .12s var(--as-ease);
}
@media (hover: hover) and (pointer: fine) {
  #sb-top button:hover, .sb-button:hover, .sb-actions button:hover { border-color: #56323d; }
}
#sb-top button:active, .sb-button:active, .sb-actions button:active { transform: translateY(1px); }
#sb-root :focus-visible { outline: 2px solid var(--ui-accent-color); outline-offset: 2px; border-radius: 6px; }

/* Typography: tracking tightens as size grows; body gets a readable measure and leading. */
.cm-editor .cm-content { font-size: 16px; line-height: 1.65; }
.cm-editor .sb-line-h1 { font-weight: 750; letter-spacing: -.022em; }
.cm-editor .sb-line-h2 { font-weight: 700; letter-spacing: -.015em; }
.cm-editor .sb-line-h3 { font-weight: 650; letter-spacing: -.01em; }
.cm-editor .sb-line-h1, .cm-editor .sb-line-h2 { margin-top: 1.5em; }
.cm-editor .sb-line-h3 { margin-top: 1.2em; }

/* Code, tables and callouts as raised surfaces with an edge light. */
.cm-editor .sb-fenced-code, .cm-editor pre {
  border-radius: 10px; box-shadow: var(--as-depth-1), var(--as-edge);
  border: 1px solid var(--ui-surface-border-color);
}
.cm-editor table { border-radius: 10px; overflow: hidden; box-shadow: var(--as-depth-1); }
.cm-editor table td, .cm-editor table th { padding: 9px 12px; }
.cm-editor .sb-line-blockquote { border-radius: 0 8px 8px 0; }

/* Browser surfaces carry the design too. */
#sb-root ::selection { background: rgba(255,31,61,.28); }
#sb-root * { scrollbar-width: thin; scrollbar-color: #3a1a22 transparent; }
#sb-root *::-webkit-scrollbar { width: 10px; height: 10px; }
#sb-root *::-webkit-scrollbar-thumb { background: #3a1a22; border-radius: 999px; }
#sb-root *::-webkit-scrollbar-thumb:hover { background: #56323d; }
#sb-root *::-webkit-scrollbar-track { background: transparent; }
.cm-editor table, .sb-stat, .as-num { font-variant-numeric: tabular-nums; }

/* Phone: tighter gutters, bigger touch targets, no desktop air. */
@media (max-width: 760px) {
  .cm-editor .cm-content { font-size: 16.5px; }
  #sb-top button, .sb-button { min-height: 44px; min-width: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  #sb-top button, .sb-button, .sb-actions button { transition: none; }
}
```
