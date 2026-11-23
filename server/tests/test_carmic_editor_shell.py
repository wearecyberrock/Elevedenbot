"""Carmic's redesigned interface (2026-11-23): the editor's shell and the Clips screen.

The owner's order was that Carmic should look professional, not only be recoloured. These pin what the redesign
promises and what it must not break: every element the editor's script looks up is still there, icons are one drawn
set with its licence beside it (no emoji), there is one header and one toolbar, the stage has zoom and fit, the
inspector is grouped with units, the timeline has a ruler, track headers and zoom, and the Clips screen has a drop
zone, one options row, a quiet list of what the machine can do and a real empty state.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
BUILD = REPO / "components" / "carmic" / "build"
HTML = (BUILD / "index.html").read_text(encoding="utf-8")
MAIN = (BUILD / "src" / "main.ts").read_text(encoding="utf-8")
ICONS = (BUILD / "src" / "icons.ts").read_text(encoding="utf-8")
CSS = (BUILD / "src" / "style.css").read_text(encoding="utf-8")
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
LOOK = (ROOT / "static" / "brand" / "assimilis-graphite.css").read_text(encoding="utf-8")
COMMAND = (ROOT / "static" / "assimilis-command.js").read_text(encoding="utf-8")


def test_every_element_the_script_looks_up_exists():
    looked_up = set(re.findall(r"[$][(]'([a-zA-Z]+)'[)]", MAIN))
    made = set(re.findall(r"id: '([a-zA-Z]+)'", MAIN)) | set(re.findall(r'id="([a-zA-Z]+)"', MAIN))
    missing = sorted(i for i in looked_up if f'id="{i}"' not in HTML and i not in made)
    assert not missing, missing
    # V1's ids are all still there, so nothing that drove the editor by id stops working.
    for old in ("search", "proj", "newProj", "fmt", "quality", "fps", "play", "time", "undo", "file", "addText", "varSel",
                "descSel", "aiSel", "proof", "export", "layers", "view", "stagebox", "notice", "status", "inspector", "timeline"):
        assert f'id="{old}"' in HTML, old
    assert "window.CarmicEditor={" in MAIN
    for api in ("proofSheet", "exportMp4", "save", "load", "prepareClose", "updateScene", "importImage"):
        assert api in MAIN[MAIN.index("window.CarmicEditor={"):], api


def test_icons_are_one_drawn_set_with_its_licence_and_no_emoji():
    have = set(re.findall(r"^  '([a-z0-9-]+)': '", ICONS, re.M))
    used = set(re.findall(r"icon\('([a-z0-9-]+)'", MAIN)) | set(re.findall(r'data-ic="([a-z0-9-]+)"', HTML))
    used |= set(re.findall(r": '([a-z0-9-]+)'", re.search(r"const TYPE_ICON[^\n]*", MAIN).group(0)))
    for pair in re.findall(r"icon\([^()'?]*\? '([a-z0-9-]+)' : '([a-z0-9-]+)'", MAIN):
        used |= set(pair)
    assert used <= have, sorted(used - have)
    assert "lucide-static v" in ICONS and 'stroke-width="1.75"' in ICONS and 'aria-hidden="true"' in ICONS
    licence = (BUILD / "src" / "icons-lucide-LICENSE.txt").read_text(encoding="utf-8")
    assert licence.startswith("ISC License") and "Lucide" in licence
    assert "icons-lucide-LICENSE.txt" in (REPO / "components" / "carmic" / "build.sh").read_text(encoding="utf-8")
    assert "lucide" in (REPO / "docs" / "SOURCES.md").read_text(encoding="utf-8").lower()
    # No emoji, dingbats, arrows or box glyphs standing in for icons. One tick is allowed in the script: it is a
    # marker at the start of a menu label ("this is on") that is drawn as the check icon, never shown itself.
    glyph = re.compile("[←-⇿⌀-⏿■-➿⬀-⯿\U0001f000-\U0001faff]")
    assert not glyph.search(HTML)
    assert set(glyph.findall(MAIN)) <= {"✓"}
    assert "const on = l.startsWith('✓ ')" in MAIN


def test_one_toolbar_with_grouped_actions_and_menus():
    assert HTML.count("<header") == 1 and '<header id="bar" role="toolbar"' in HTML
    assert 'class="logo"' not in HTML, "the name is in the header the World draws, once"
    assert 'role="group" aria-label="Box part of the picture"' in HTML
    for menu, inside in (("formatMenu", ("fmt", "quality", "fps")), ("moreMenu", ("proof",))):
        block = HTML[HTML.index(f'id="{menu}"'):]
        block = block[:block.index("</details>")]
        for i in inside:
            assert f'id="{i}"' in block, (menu, i)
    assert 'id="export" class="btn primary"' in HTML, "the main action has the weight"
    assert 'id="importBtn"' in HTML and "$('importBtn').onclick = () => $('file').click();" in MAIN
    # Narrower windows keep every control: names fold into tooltips, nothing is clipped or scrolled away.
    assert "@media (max-width: 1240px) { .seg .lb" in CSS
    bar_rule = re.search(r"#bar \{[^}]*\}", CSS).group(0)
    assert "overflow" not in bar_rule
    assert "aria-pressed" in MAIN[MAIN.index("function setBoxMode"):MAIN.index("function setBoxMode") + 900]


def test_the_stage_has_room_zoom_and_fit():
    for i in ("zoomOut", "zoomPct", "zoomIn", "zoomFit", "stageInfo"):
        assert f'id="{i}"' in HTML, i
    assert "function zoomTo(nd: number)" in MAIN and "$('zoomFit').onclick = () => fit();" in MAIN
    assert "$('stageInfo').textContent" in MAIN and "$('zoomPct').textContent = Math.round(disp * 100) + '%';" in MAIN
    assert "color: UI.edge" in MAIN, "the frame has a clear edge"


def test_the_inspector_is_grouped_with_aligned_labels_and_units():
    body = MAIN[MAIN.index("function renderInspector() {"):MAIN.index("// ---------- timeline ----------")]
    assert "grp = mk('section', { className: 'grp' })" in body
    assert "el.append(" not in body.replace("el.append(grp)", ""), "every field goes into the open group"
    for heading in ("h(isCam ? 'Framing' : 'Transform');", "h('Text');", "h('Links');", "h('For the AI');"):
        assert heading in body, heading
    assert "className: 'unit'" in body and r"(s|px|px\/s|deg\/s|°|0-1|chars\/s)" in body
    assert ".f { display: grid; grid-template-columns: 96px minmax(0, 1fr);" in CSS


def test_the_timeline_has_a_ruler_track_headers_a_playhead_and_zoom():
    body = MAIN[MAIN.index("function renderTimeline() {"):MAIN.index("// The web: a curved wire")]
    assert '<div class="ruler"' in body and 'class="tick"' in body and 'class="tk"' in body
    assert 'const head = (id: string, ic: string, name: string, extra = \'\') => `<span class="tl"' in body
    assert "let tlZoom = 1;" in MAIN and "tl.scrollLeft" in MAIN
    for i in ("tlZoomOut", "tlZoomPct", "tlZoomIn", "clean", "play", "time", "dur"):
        assert f'id="{i}"' in HTML, i
    assert ".tl { position: sticky; left: 0;" in CSS and "#ph::before" in CSS and ".ruler { position: sticky; top: 0;" in CSS
    # A press is resolved to the thing under it even when an icon or a name inside it was hit.
    assert "raw.closest('#addFx, #addNote') || raw.closest('.noteend, .fxend')" in MAIN


def test_focus_keyboard_and_reduced_motion():
    assert ":focus-visible { outline: 2px solid var(--gr-accent);" in CSS
    assert "prefers-reduced-motion: reduce" in CSS
    assert "tabIndex: 0" in MAIN[MAIN.index("function renderLayers() {"):MAIN.index("async function layerAction(")]
    assert "onControl && (e.code === 'Space' || e.key === 'Enter')" in MAIN, "a focused button takes Space and Enter itself"
    assert "--gr-control: 28px;" in CSS and "--gr-text-md: 13px;" in CSS and "--gr-space-2: 8px;" in CSS
    rules = re.sub(r"/\*.*?\*/", "", CSS, flags=re.S)
    assert "gradient" not in rules.replace("repeating-conic-gradient", ""), "no gradients (the checker behind a cut-out is a pattern)"
    assert "backdrop-filter" not in CSS and "text-shadow" not in CSS


def test_carmic_has_one_header_in_the_world():
    build = JS[JS.index("  function buildCarmicHtml(obj) {"):JS.index("  // ---- Carmic clips: one long video in")]
    assert '<header class="carmic-head"><span class="carmic-name">Carmic</span><div class="carmic-tabs" role="tablist"' in build
    editor = JS[JS.index("  function carmicEditorHtml(obj) {"):JS.index("  const CARMIC_TABS = ")]
    assert 'class="carmic-bar" role="group" aria-label="Design Library"' in editor and "Add to scene" in editor
    assert ".carmic-shell .carmic-pane { display: contents; }" in LOOK
    assert ".carmic-shell .carmic-pane > .carmic-bar {\n  grid-row: 1; grid-column: 2;" in LOOK
    assert ':root[data-solo="carmic"] .obj.maximized > .obj-head { display: none; }' in LOOK
    assert ":root[data-framed] .carmic-name { display: none; }" in LOOK and "document.documentElement.dataset.framed = '1'" in JS
    assert "title: a.tool ? a.label : a.label + ' // dashboard'" in COMMAND


def test_the_clips_screen_has_a_drop_zone_one_options_row_and_an_empty_state():
    new = JS[JS.index("  function clipsNewHtml(obj, rt) {"):JS.index("  const CLIP_STATE_WORDS = {")]
    assert 'class="cc-drop' in new and "ondrop=\"AssimilisWorld.clipsDrop(event," in new and "Choose a file" in new
    assert new.count("nothing is posted anywhere") == 1, "the limits are said once"
    assert '<input type="file" id="cc-file-${obj.id}" aria-label="Long video"' in new, "still a real file input"
    opts = new[new.index('<div class="cc-opts">'):]
    for control in ("cc-count-", "cc-length-", "cc-style-", "cc-shape-", "cc-focus-", "cc-follow-", 'type="submit"'):
        assert control in opts, control
    assert re.search(r"\n    clipsPicked\(", JS) and re.search(r"\n    clipsDrop\(", JS)
    tools = JS[JS.index("  function clipsToolsHtml(rt) {"):JS.index("  function clipsNewHtml(obj, rt) {")]
    assert "<h3>On this machine</h3><ul>" in tools and "svgIcon(l.ok ? 'check' : 'minus', 13)" in tools
    assert "Your clips will appear here." in JS and 'class="cc-empty"' in JS
    assert ".carmic-shell .cc-drop {" in LOOK and ".carmic-shell .cc-empty {" in LOOK and ".carmic-shell .cc-steps { display: block;" in LOOK
