"""The Graphite look (static/brand/assimilis-graphite.css, 2026-11-23).

Graphite is one of the Core's colour choices and switches the whole app; Carmic's screens wear it always. These check
what the look promises: it is built from tokens, text is readable (WCAG AA) on every Graphite surface, nothing glows,
reduced motion is respected, the editor's copy of the tokens is the same block, and the app's default is unchanged.
"""

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
CSS = (ROOT / "static" / "brand" / "assimilis-graphite.css").read_text(encoding="utf-8")
EDITOR_CSS = (REPO / "components" / "carmic" / "build" / "src" / "style.css").read_text(encoding="utf-8")
NOTES_JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CORE_JS = (ROOT / "static" / "assimilis-core.js").read_text(encoding="utf-8")
JARVIS_JS = (ROOT / "static" / "assimilis-jarvis.js").read_text(encoding="utf-8")
HTML = (ROOT / "static" / "notes.html").read_text(encoding="utf-8")

BLOCK = re.compile(r"/\*GRAPHITE-TOKENS\*/(.*?)/\*END-GRAPHITE-TOKENS\*/", re.S)
SURFACES = ["--gr-0", "--gr-1", "--gr-2", "--gr-3"]
TEXT = ["--gr-6", "--gr-7", "--gr-8", "--gr-9", "--gr-accent", "--gr-accent-strong", "--gr-ok", "--gr-warn", "--gr-danger"]


def tokens(text):
    return {m.group(1): m.group(2).strip() for m in re.finditer(r"(--gr-[a-z0-9-]+):\s*([^;]+);", text)}


def luminance(hex_colour):
    h = hex_colour.lstrip("#")
    parts = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in parts]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


DARK = tokens(BLOCK.search(CSS).group(1))
LIGHT = dict(DARK, **tokens(re.search(r':root\[data-core-theme="graphite"\]\[data-theme="light"\] \{(.*?)\}', CSS, re.S).group(1)))


def test_the_editor_carries_the_same_token_block():
    assert BLOCK.search(EDITOR_CSS), "components/carmic/build/src/style.css has the GRAPHITE-TOKENS block"
    assert tokens(BLOCK.search(EDITOR_CSS).group(1)) == DARK


@pytest.mark.parametrize("ramp", [DARK, LIGHT], ids=["dark", "light"])
def test_text_is_readable_on_every_graphite_surface(ramp):
    for fg in TEXT:
        for bg in SURFACES:
            ratio = contrast(ramp[fg], ramp[bg])
            assert ratio >= 4.5, f"{fg} on {bg}: {ratio:.2f}:1 is under WCAG AA (4.5:1)"
    assert contrast(ramp["--gr-on-accent"], ramp["--gr-accent-fill"]) >= 4.5, "text on the accent button"


def test_the_look_is_tokens_not_one_off_colours():
    # Outside the token blocks, the Core's three plain colours and the dark the page starts on, no colour is written out.
    rest = BLOCK.sub("", CSS)
    rest = re.sub(r':root\[data-core-theme="graphite"\]\[data-theme="light"\] \{.*?\}', "", rest, flags=re.S)
    allowed = {"#8d9199", "#7aa7ee", "#f6f6f7", "#111214", "#17181b", "#ffffff"}
    assert set(re.findall(r"#[0-9a-fA-F]{6}\b", rest)) <= allowed
    editor_rest = BLOCK.sub("", EDITOR_CSS)
    assert set(re.findall(r"#[0-9a-fA-F]{3,8}\b", editor_rest)) <= {"#121212", "#ffffff"}
    for name in ("--bg", "--panel", "--line", "--text", "--accent", "--as-bg", "--as-text", "--core-glow", "--holo"):
        assert re.search(re.escape(name) + r": var\(--gr-", CSS), name + " is pointed at a Graphite token"


def test_nothing_glows_and_reduced_motion_is_respected():
    assert "drop-shadow(" not in CSS and "drop-shadow(" not in EDITOR_CSS
    assert "text-shadow: none !important" in CSS
    for shadow in re.findall(r"box-shadow:\s*([^;]+);", CSS):
        value = shadow.replace("!important", "").strip()
        assert value == "none" or value.startswith("var(--gr-shadow") or value.startswith("0 0 0 1px") , value
    assert ".core-layer::after { content: none; }" in CSS, "the scanlines are off"
    assert "prefers-reduced-motion: reduce" in CSS and "prefers-reduced-motion: reduce" in EDITOR_CSS
    assert "text-shadow" not in EDITOR_CSS


def test_graphite_is_a_core_colour_choice_and_the_default_is_unchanged():
    assert "['graphite', 'Graphite']" in NOTES_JS and "['violet', 'Violet'], ['amber', 'Amber'], ['cyan', 'Cyan']" in NOTES_JS
    assert re.search(r"graphite: \['--as-core-graphite', '--as-core-graphite-glow', '--as-core-graphite-hot', \[[^\]]+\], true\]", CORE_JS)
    assert "flat: !!t[4]" in CORE_JS and "C.flat ? null : bloomBegin()" in CORE_JS
    assert "graphite: { line:" in JARVIS_JS
    assert 'href="brand/assimilis-graphite.css' in HTML
    assert HTML.index("assimilis-command.css") < HTML.index("brand/assimilis-graphite.css"), "loaded after the hologram's sheets"
    # The one setting: the look a new browser starts with. Changing it is the owner's call (docs/PLAN.md).
    assert 'data-default-look="violet"' in HTML
    assert "getAttribute('data-default-look')" in NOTES_JS and "getAttribute('data-default-look')" in HTML


def top_level_selectors(css):
    """The selector of every rule that is not nested inside another rule."""
    text, out, depth, start = re.sub(r"/\*.*?\*/", "", css, flags=re.S), [], 0, 0
    for i, ch in enumerate(text):
        if ch == "{":
            if depth == 0:
                out.append(" ".join(text[start:i].split()))
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                start = i + 1
    return out


def split_selectors(selector):
    """A selector list split at its commas, leaving the commas inside :is( ... ) and :not( ... ) alone."""
    parts, depth, start = [], 0, 0
    for i, ch in enumerate(selector):
        depth += ch == "("
        depth -= ch == ")"
        if ch == "," and depth == 0:
            parts.append(selector[start:i].strip())
            start = i + 1
    return parts + [selector[start:].strip()]


def test_nothing_applies_until_graphite_is_chosen():
    # Without the choice the sheet only defines tokens, draws the fourth dot and dresses Carmic's own screen.
    for selector in top_level_selectors(CSS):
        if selector.startswith(("@keyframes gr", "@media (prefers-reduced-motion")):
            continue
        if selector.startswith("@media (max-width"):          # Carmic on a narrow screen: only Carmic's rules inside
            block = CSS[CSS.index(selector.split("(")[0] + "(" + selector.split("(", 1)[1]):]
            inner = block[block.index("{") + 1:block.index("\n}\n")]
            assert all(line.strip().startswith(".carmic-shell") for line in inner.strip().splitlines()), selector
            continue
        for part in split_selectors(selector):
            # ... and Carmic's own screen: its shell, its header and Library control, and its own tab (a solo World).
            assert (part == ":root" or part.startswith((':root[data-core-theme="graphite"]', ':root:root:root[data-core-theme="graphite"]',
                                                         ".carmic-", ':root[data-framed] .carmic-', ':root[data-solo="carmic"] ',
                                                         '.core-themes button[data-theme="graphite"]'))), part
    always = re.findall(r"^:root \{(.*?)\}", CSS, re.S | re.M)
    for body in always:
        assert set(re.findall(r"(--[a-z0-9-]+):", body)) <= {"--as-core-graphite", "--as-core-graphite-glow", "--as-core-graphite-hot"}


def test_carmic_wears_graphite_whatever_the_app_wears():
    assert "if (SOLO === 'carmic') return 'graphite';" in NOTES_JS
    assert "solo=carmic" in HTML
    assert re.search(r"\.carmic-shell \{[^}]*--gr-0:", CSS, re.S) or ".carmic-shell {" in CSS
    mapping = re.search(r":root:root:root\[data-core-theme=\"graphite\"\],\n[^{]*\.carmic-shell \{", CSS)
    assert mapping, "Carmic's wrapper takes the same token mapping as the whole-app choice"
