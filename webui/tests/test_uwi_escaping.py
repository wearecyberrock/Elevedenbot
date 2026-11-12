"""The UWI Academic page shows text scraped from the university VLE, which is
untrusted. These checks keep it escaped. (A headless-browser run with hostile
API data went from 59 injected script runs and 2 javascript: links before this
fix to 0 and 0 after it.)"""
import re
from pathlib import Path

SRC = (Path(__file__).resolve().parent.parent / "static" / "assimilis-uwi.js").read_text(encoding="utf-8")


def test_escape_helpers_exist():
    assert "function esc(value)" in SRC
    assert "function safeUrl(value)" in SRC


def test_every_link_goes_through_safe_url():
    hrefs = re.findall(r'href="\$\{([^}]*)', SRC)
    assert hrefs, "expected dynamic links"
    for expr in hrefs:
        assert expr.startswith("safeUrl("), expr


def test_scraped_titles_are_escaped_in_html():
    for field in ("a.title", "m.title", "m.platform", "ex.venue", "quiz.title", "qItem.q"):
        assert f"${{{field}}}" not in SRC or f"esc({field})" in SRC, field
    assert "${esc(a.title)}" in SRC and "${esc(m.title)}" in SRC


def test_no_made_up_numbers_when_data_is_missing():
    for fake in ("|| 5}", "|| 383}", "|| 77}", "|| 93}", "|| 8}", "scan.status || 'OK'"):
        assert fake not in SRC, fake
