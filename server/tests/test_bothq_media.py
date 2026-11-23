"""Bot HQ's transcript draws the picture or video a studio model returns (webui/static/bothq-app.js).

A bot whose model is a studio model (ComfyUI, Higgsfield, Open Generative AI) gets the address of the file the server
kept, "api/media?path=<file>": a picture as "![prompt](address)", a video as "[Open generated video](address)". The
transcript drew both as plain text. The rules are the World chat's (commit 4f79c7ece): the address is used as it is,
never wrapped in api/media a second time; its kind is read from the file's own name; nothing from another site is
loaded.

This runs the page's own functions (cut out of the script, nothing rewritten) and the page's own markdown reader in
Node. The run in a real browser is tests/browser_comfyui_studio_e2e.mjs.
"""

import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

STATIC = Path(__file__).resolve().parents[1] / "static"
SCRIPT = STATIC / "bothq-app.js"
MARKDOWN = STATIC / "vendor" / "roamies" / "markdown.js"
ROOT = "http://hq.test/"
PIC = "api/media?path=%2Ftmp%2Fstudio%2Ffox%2001.png"
VID = "api/media?path=%2Ftmp%2Fstudio%2Fpan.mp4"


def _source() -> str:
    return SCRIPT.read_text(encoding="utf-8")


def _render(texts, markdown=True) -> list:
    node = shutil.which("node")
    if not node:
        pytest.skip("Node is not on this machine")
    src = _source()
    esc = src[src.index("  function escHtml(s) {"):src.index("  function jsStr(s) {")]
    block = src[src.index("  const MEDIA_IMAGE_EXT = "):src.index("  function getCanvasStorageKey(id) {")]
    js = "\n".join([
        "const window = globalThis;",
        MARKDOWN.read_text(encoding="utf-8") if markdown else "",
        f"const apiRoot = () => {json.dumps(ROOT)};",
        esc,
        block,
        f"console.log(JSON.stringify({json.dumps(texts)}.map((t) => renderMarkdownSafe(t))));",
    ])
    out = subprocess.run([node, "-e", js], capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stderr
    return json.loads(out.stdout)


def _one(text, **kw) -> str:
    return _render([text], **kw)[0]


def test_a_picture_kept_on_this_server_is_drawn_from_the_address_as_it_is():
    html = _one(f"Generated image with **Flux.1 schnell**:\n\n![a red fox in snow]({PIC})\n\nURL: `{PIC}`")
    assert f'<img src="{ROOT}{PIC}" alt="a red fox in snow" loading="lazy">' in html
    assert html.count("<img ") == 1 and "api%2Fmedia" not in html            # never wrapped a second time
    assert f'href="{ROOT}{PIC}" target="_blank" rel="noopener">Open</a>' in html
    assert f'href="{ROOT}{PIC}" download="fox 01.png">Download</a>' in html
    assert "<strong>Flux.1 schnell</strong>" in html and f"<code>{PIC}</code>" in html      # the rest of the reply is as it was
    assert "![" not in html.replace(f"<code>{PIC}</code>", "")


def test_a_link_to_a_video_kept_on_this_server_is_a_player():
    html = _one(f"Generated video with **Wan 2.1**:\n\n[Open generated video]({VID})\n\nURL: `{VID}`")
    play = f"{ROOT}{VID}&amp;inline=1"
    assert f'<video src="{play}" controls playsinline preload="metadata" aria-label="pan.mp4"></video>' in html
    assert f'href="{play}" target="_blank" rel="noopener">Open</a>' in html
    assert f'href="{ROOT}{VID}" download="pan.mp4">Download</a>' in html
    assert "<img" not in html


def test_the_kind_is_read_from_the_files_own_name():
    sound, other, video_as_picture = _render([
        "[the take](/api/media?path=%2Ftmp%2Ftake.wav)",
        "[the notes](api/media?path=%2Ftmp%2Fnotes.pdf)",
        "![a clip](api/media?path=%2Ftmp%2Fclip.webm)",
    ])
    assert f'<audio src="{ROOT}api/media?path=%2Ftmp%2Ftake.wav&amp;inline=1" controls' in sound
    assert 'class="hq-media hq-media--file"' in other and 'download="notes.pdf">Download</a>' in other
    assert "<img" not in other and "<video" not in other and "<audio" not in other
    assert "<video " in video_as_picture and "<img" not in video_as_picture


def test_nothing_from_another_site_is_loaded():
    remote, script, data, relative, more = _render([
        "![a chart](https://example.com/chart.png)",
        "![x](javascript:alert(1))",
        "![x](data:image/png;base64,AAAA)",
        "![x](/tmp/elsewhere.png)",
        f"![x]({PIC}&session_id=abc)",
    ])
    assert '<a href="https://example.com/chart.png" target="_blank" rel="noopener noreferrer"' in remote
    assert "Open image · example.com</a>" in remote and "Not loaded automatically" in remote
    for html in (remote, script, data, relative, more):
        assert not re.search(r"<(img|video|audio|iframe|source)\b", html), html
    assert "javascript:" not in re.sub(r">[^<]*<", "><", script)             # only ever as text, never in an attribute


def test_what_a_reply_writes_cannot_break_out_of_the_markup():
    html = _one('![" onerror="alert(1)](api/media?path=%2Ftmp%2Fa.png)\n\n[<b>x</b>](api/media?path=%2Ftmp%2F%22%3E%3Cscript%3E.mp4)')
    assert 'alt="&quot; onerror=&quot;alert(1)"' in html
    assert "<script" not in html and "<b>" not in html
    assert 'download="&quot;&gt;&lt;script&gt;.mp4"' in html


def test_inside_code_the_reply_is_shown_as_it_was_written():
    html = _one(f"Write `![alt]({PIC})` or:\n\n```\n![alt]({PIC})\n[clip]({VID})\n```")
    assert "<img" not in html and "<video" not in html
    assert f"<code>![alt]({PIC})</code>" in html
    assert f"<pre><code>![alt]({PIC})\n[clip]({VID})</code></pre>" in html


def test_without_the_markdown_reader_the_picture_still_shows():
    html = _one(f"Here:\n\n![a fox]({PIC})", markdown=False)
    assert f'<img src="{ROOT}{PIC}" alt="a fox" loading="lazy">' in html and html.startswith("<p>Here:</p>")


def test_no_handler_is_written_into_the_media_markup():
    src = _source()
    block = src[src.index("  function mediaHtml(src, alt) {"):src.index("  const HELD = ")]
    assert not re.search(r"\bon[a-z]+\s*=", block)                           # so no quoted handler value needs jsStr(
    assert "'unsafe" not in block and "innerHTML" not in block


def test_a_drawn_picture_or_player_is_kept_when_the_page_is_drawn_again():
    src = _source()
    render = src[src.index("  function render() {"):src.index("  const API = {")]
    assert "rootEl.querySelectorAll('.hq-media')" in render and "el.replaceWith(old)" in render
    assert render.index("kept.get(k).push(el)") < render.index("rootEl.innerHTML = ") < render.index("el.replaceWith(old)")
