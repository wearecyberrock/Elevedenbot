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
