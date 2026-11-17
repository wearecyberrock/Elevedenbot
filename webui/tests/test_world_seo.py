"""SEO checks (Open SEO · assimilated): the site audit, one-page checks and Lighthouse (2026-11-17).

The audit runs for real against a small site served on this machine. The public-address guard is switched off for
that site only (ASSIMILIS_SEO_ALLOW_PRIVATE), and tested on its own below. Lighthouse uses a stand-in report: no call
reaches Google here.
"""
import json
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))

HEAD = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">{extra}</head><body>{body}</body></html>')
WORDS = " ".join(["Lighthouse keepers watched the coast every night and wrote the weather into the log."] * 20)


def page(title=None, desc=None, body="", extra=""):
    t = f"<title>{title}</title>" if title is not None else ""
    d = f'<meta name="description" content="{desc}">' if desc is not None else ""
    return HEAD.format(extra=t + d + extra, body=body)


def site(port):
    home = page("Home of the sample lighthouse site", "A sample site about lighthouses, used to check that the audit finds what it should.",
                f"<h1>Lighthouses</h1><p>{WORDS}</p><img src='/a.png'>"
                "<a href='/about'>About</a> <a href='/contact'>Contact</a> <a href='/blog/post_One'>Post</a>"
                "<a href='/missing'>Missing</a> <a href='/moved'>Moved</a> <a href='/boom'>Boom</a>"
                "<a href='/private/x'>Private</a> <a href='mailto:a@b.example'>Mail</a> <a href='/about' rel='nofollow'></a>",
                f'<link rel="canonical" href="http://127.0.0.1:{port}/"><link rel="icon" href="/favicon.ico">'
                '<meta property="og:title" content="Home"><meta property="og:image" content="/a.png">'
                '<script type="application/ld+json">{"@type": "WebSite"}</script>')
    return {
        "/": (200, "text/html; charset=utf-8", home),
        "/about": (200, "text/html", page("About the lighthouse site", None, f"<h1>About</h1><h1>Us</h1><p>{WORDS}</p>")),
        "/contact": (200, "text/html", page("About the lighthouse site", "Short one", f"<h1>Contact</h1><p>{WORDS}</p><a href='/'>Home</a>")),
        "/blog/post_One": (200, "text/html", page(None, None, "<h1>Post</h1><p>Too short.</p>")),
        "/orphan": (200, "text/html", page("A page no one links to", "This page is in the sitemap but no page on the site links to it at all.", f"<h1>Alone</h1><p>{WORDS}</p>")),
        "/boom": (500, "text/html", "<h1>Server error</h1>"),
        "/moved": (301, "/about", ""),
        "/hop": (302, "http://inside.test/", ""),
        "/robots.txt": (200, "text/plain", f"User-agent: *\nDisallow: /private\nSitemap: http://127.0.0.1:{port}/sitemap.xml\n"),
        "/sitemap.xml": (200, "application/xml", "<?xml version='1.0'?><urlset>" + "".join(
            f"<url><loc>http://127.0.0.1:{port}{p}</loc></url>" for p in ("/", "/about", "/orphan", "/gone")) + "</urlset>"),
    }


@pytest.fixture()
def served(tmp_path, monkeypatch):
    holder = {}

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            status, ctype, body = holder["site"].get(self.path, (404, "text/html", "<h1>Not found</h1>"))
            self.send_response(status)
            if 300 <= status < 400:
                self.send_header("Location", ctype)
            else:
                self.send_header("Content-Type", ctype)
            data = body.encode("utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    port = srv.server_address[1]
    holder["site"] = site(port)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    monkeypatch.setenv("ASSIMILIS_SEO_ALLOW_PRIVATE", "1")
    monkeypatch.setenv("ASSIMILIS_SEO_DIR", str(tmp_path))
    from api import world_seo
    yield world_seo, f"http://127.0.0.1:{port}"
    srv.shutdown()


def by_id(run):
    return {f["id"]: f for f in run["findings"]}


def test_the_audit_crawls_the_site_and_finds_what_is_wrong(served):
    ws, base = served
    out, code = ws.handle({"op": "audit", "url": base + "/", "max_pages": 50})
    assert code == 200, out
    run = out["run"]
    f = by_id(run)
    assert run["robots"] is True and run["sitemap"] == 4
    assert f["status_4xx"]["pages"] == [base + "/missing"] or set(f["status_4xx"]["pages"]) == {base + "/missing", base + "/gone"}
    assert f["status_5xx"]["pages"] == [base + "/boom"]
    assert f["redirect"]["pages"] == [base + "/moved"]
    assert f["broken_internal"]["pages"] == [base + "/"]                       # it links to /missing and /boom
    assert set(f["dup_title"]["pages"]) == {base + "/about", base + "/contact"}
    assert f["no_title"]["pages"] == [base + "/blog/post_One"]
    assert base + "/blog/post_One" in f["url_unfriendly"]["pages"]
    assert f["orphan"]["pages"] == [base + "/orphan"]                          # in the sitemap, linked from nowhere
    assert f["sitemap_errors"]["pages"] == [base + "/gone"]
    assert f["blocked_robots"]["pages"] == [base + "/private/x"]               # robots.txt followed: never fetched
    assert f["img_no_alt"]["pages"] == [base + "/"]
    assert f["many_h1"]["pages"] == [base + "/about"]
    assert set(f["no_description"]["pages"]) == {base + "/about", base + "/blog/post_One"}
    assert f["description_short"]["pages"] == [base + "/contact"]
    assert base + "/" in f["empty_anchor"]["pages"] and base + "/" in f["nofollow_internal"]["pages"]
    assert f["not_https"]["level"] == "warning" and base + "/" in f["not_https"]["pages"]
    assert "no_robots" not in f and "no_sitemap" not in f and "no_favicon" not in f
    assert "no_canonical" not in f or base + "/" not in f["no_canonical"]["pages"]
    levels = [ws.LEVELS[x["level"]] for x in run["findings"]]
    assert levels == sorted(levels)                                            # errors first, then warnings, then notices
    assert 0 < run["health"] < 100 and run["errors"] >= 4 and run["stopped"] == ""
    hist, _ = ws.handle({"op": "history"})
    assert hist["runs"][0]["id"] == run["id"]


def test_the_audit_stops_at_the_page_limit_and_one_runs_at_a_time(served):
    ws, base = served
    run = ws.handle({"op": "audit", "url": base, "max_pages": 3})[0]["run"]
    assert run["pages"] == 3 and run["stopped"] == "pages"
    ws._audit.acquire()
    try:
        assert ws.handle({"op": "audit", "url": base}) == ({"error": "An audit is running already. Wait for it to finish."}, 400)
    finally:
        ws._audit.release()


def test_one_page_gives_its_checks_headings_and_words(served):
    ws, base = served
    run = ws.handle({"op": "page", "url": base + "/moved"})[0]["run"]
    assert run["url"] == base + "/about" and run["redirects"][0]["status"] == 301
    ids = [i["id"] for i in run["issues"]]
    assert "redirect" in ids and "no_description" in ids and "many_h1" in ids
    assert run["h1"] == ["About", "Us"] and run["words"] > 200
    assert run["top_words"][0]["word"] in ("lighthouse", "keepers", "watched", "coast", "night", "weather", "log", "wrote")
    assert any(p["phrase"] == "lighthouse keepers" for p in run["top_phrases"])
    home = ws.handle({"op": "page", "url": base})[0]["run"]
    assert home["links"]["internal"] >= 7 and home["images_no_alt"] == 1 and home["canonical"]


def test_only_public_addresses_are_fetched(served, monkeypatch):
    ws, base = served
    monkeypatch.delenv("ASSIMILIS_SEO_ALLOW_PRIVATE")
    assert ws.handle({"op": "page", "url": base})[1] == 400
    assert "isn't a public address" in ws.handle({"op": "audit", "url": base})[0]["error"]

    def fake(addr):
        return lambda *a, **k: [(socket.AF_INET6 if ":" in addr else socket.AF_INET, socket.SOCK_STREAM, 6, "", (addr, 80))]
    for inside in ("10.0.0.5", "192.168.1.9", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::ffff:127.0.0.1", "fe80::1"):
        monkeypatch.setattr(ws.socket, "getaddrinfo", fake(inside))
        with pytest.raises(ws.SeoError):
            ws.public_addresses("sneaky.example", 80)
    monkeypatch.setattr(ws.socket, "getaddrinfo", fake("93.184.215.14"))
    assert ws.public_addresses("public.example", 80)
    for bad in ("file:///etc/passwd", "ftp://example.com/", "http://user:pw@example.com/", "javascript:alert(1)", "", "example.com:99999"):
        out, code = ws.handle({"op": "page", "url": bad})
        assert code == 400, bad


def test_every_redirect_is_checked_and_the_connection_goes_to_the_checked_address(served, monkeypatch):
    ws, base = served
    real = ws.public_addresses
    asked = []

    def guard(host, port):
        asked.append(host)
        if host == "inside.test":
            raise ws.SeoError("inside.test isn't a public address, so it isn't checked")
        return real(host, port)
    monkeypatch.setattr(ws, "public_addresses", guard)
    with pytest.raises(ws.SeoError):
        ws.fetch(base + "/hop", follow=3)
    assert asked == ["127.0.0.1", "inside.test"]
    port = int(base.rsplit(":", 1)[1])
    monkeypatch.setattr(ws, "public_addresses", lambda h, p: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", port))])
    res = ws.fetch(f"http://pinned.test:{port}/about")                         # no DNS for pinned.test: the pin is used
    assert res["status"] == 200 and b"About the lighthouse site" in res["body"]


def test_lighthouse_failed_audits_come_by_severity(served, monkeypatch):
    ws, _ = served
    seen = []
    report = {"lighthouseResult": {"lighthouseVersion": "12.0.0", "finalDisplayedUrl": "https://example.com/",
              "categories": {"performance": {"score": 0.42, "auditRefs": [{"id": "largest-contentful-paint", "weight": 25}, {"id": "render-blocking-resources", "weight": 0}]},
                             "seo": {"score": 0.91, "auditRefs": [{"id": "meta-description", "weight": 1}]}},
              "audits": {"largest-contentful-paint": {"title": "Largest Contentful Paint", "score": 0.2, "scoreDisplayMode": "numeric", "displayValue": "6.1 s", "description": "See [LCP](https://web.dev/lcp)."},
                         "meta-description": {"title": "Document has a meta description", "score": 0, "scoreDisplayMode": "binary"},
                         "render-blocking-resources": {"title": "Eliminate render-blocking resources", "score": 0.5, "scoreDisplayMode": "metricSavings"},
                         "first-contentful-paint": {"title": "First Contentful Paint", "score": 0.95, "scoreDisplayMode": "numeric", "displayValue": "1.0 s"},
                         "uses-https": {"title": "Uses HTTPS", "score": 1, "scoreDisplayMode": "binary"},
                         "diagnostics": {"title": "Diagnostics", "score": None, "scoreDisplayMode": "informative"}}},
              "loadingExperience": {"overall_category": "SLOW"}}
    monkeypatch.setattr(ws, "_psi_get", lambda q: seen.append(q) or report)
    monkeypatch.setattr(ws, "public_addresses", lambda h, p: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.215.14", 443))])
    monkeypatch.setenv("PAGESPEED_API_KEY", "owner-key")
    run = ws.handle({"op": "speed", "url": "example.com", "strategy": "desktop"})[0]["run"]
    assert run["scores"] == {"performance": 42, "seo": 91} and run["field"] == "SLOW" and run["strategy"] == "desktop"
    assert [(a["id"], a["severity"]) for a in run["failed"]] == [
        ("largest-contentful-paint", "high"), ("meta-description", "high"), ("render-blocking-resources", "low")]
    assert run["failed"][0]["how"] == "See LCP." and run["metrics"][0]["value"] == "1.0 s"
    assert "url=https%3A%2F%2Fexample.com%2F" in seen[0] and "strategy=desktop" in seen[0] and "key=owner-key" in seen[0]
    assert "owner-key" not in json.dumps(ws.handle({"op": "history"})[0])     # the key is never kept
    monkeypatch.setattr(ws, "public_addresses", lambda h, p: (_ for _ in ()).throw(ws.SeoError("inside")))
    assert ws.handle({"op": "speed", "url": "http://intranet/"})[1] == 400    # an inside name never goes to Google


def test_a_used_up_quota_says_how_to_get_one_of_its_own(served, monkeypatch):
    ws, _ = served

    def answer(status, body):
        return lambda *a, **k: {"url": "x", "status": status, "headers": {}, "body": json.dumps(body).encode(), "ms": 1, "redirects": []}
    monkeypatch.setattr(ws, "fetch", answer(429, {"error": {"message": "Quota exceeded for quota metric 'Queries'"}}))
    with pytest.raises(ws.SeoError, match="PAGESPEED_API_KEY"):
        ws._psi_get("https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=x")
    monkeypatch.setattr(ws, "fetch", answer(400, {"error": {"message": "Bad url"}}))
    with pytest.raises(ws.SeoError, match="PageSpeed Insights: Bad url"):
        ws._psi_get("https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=x")


def test_history_and_forget(served):
    ws, base = served
    a = ws.handle({"op": "page", "url": base + "/about"})[0]["run"]
    b = ws.handle({"op": "page", "url": base + "/contact"})[0]["run"]
    assert [r["id"] for r in ws.handle({"op": "history"})[0]["runs"]] == [b["id"], a["id"]]
    assert ws.handle({"op": "forget", "id": a["id"]}) == ({"ok": True}, 200)
    assert ws.handle({"op": "forget", "id": a["id"]})[1] == 400
    assert ws.handle({"op": "nope"})[1] == 400 and ws.handle([1])[1] == 400


def test_the_checks_list_is_whole():
    from api import world_seo as ws
    assert len(ws.CHECKS) == 53
    assert all(lv in ws.LEVELS and label and fix for lv, label, fix in ws.CHECKS.values())
    assert set(ws.SITE_CHECKS) <= set(ws.CHECKS)


def test_the_route_the_catalog_and_the_card():
    routes = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/world/seo":' in routes and "world_seo.handle(body, llm=_llm_update_summary)" in routes
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "open-seo")
    assert spec["native"] == "seo" and spec["licence"] == "MIT"
    notice = (ROOT.parent / "NOTICE.md").read_text(encoding="utf-8")
    assert "Open SEO and OpenSEO (the idea of the World's SEO checks" in notice
    assert "PLUG_NATIVE.seo = {" in JS and "const seoBusy = new Set();" in JS
    card = (JS[JS.index("  function seoLink(u) {"):JS.index("  function seoText(r) {")]           # the HTML, not the
            + JS[JS.index("  function seoHtml(obj, spec, full) {"):JS.index("  async function seoRun(objId) {")])  # port's plain text
    assert "escHtml(" in card and "${f.label}" not in card and "${p}" not in card     # every value from a page is escaped
    assert "rel=\"noopener noreferrer\"" in card
    block = CSS[CSS.index("/* The SEO checks"):CSS.index("/* end of the SEO checks */")]
    assert "#" not in block and "animation" not in block and "transition" not in block


# --- AI visibility (AI answers) ---

def test_answers_are_scored_for_names_position_and_citations():
    from api import world_seo as ws
    s = ws.score_answer("Globex is popular. Try Acme (https://www.acme.com/pricing) too; Acme is cheaper. https://globex.io",
                        "Acme", "acme.com", ["Globex", "Initech"])
    assert s["counts"] == {"Acme": 2, "Globex": 1, "Initech": 0}, "a name inside an address is a citation, not a mention"
    assert s["position"] == 2 and s["names_found"] == 2
    assert s["cites"] == ["acme.com", "globex.io"] and s["brand_cited"] is True
    assert ws.score_answer("acmeware and Acme-ish", "Acme", "", [])["counts"]["Acme"] == 1, "whole words only"
    assert ws.score_answer("See https://shop.acme.com/x", "Acme", "acme.com", [])["brand_cited"] is True
    assert ws.score_answer("See https://notacme.com", "Acme", "acme.com", [])["brand_cited"] is False


def test_one_question_per_request_then_the_run_is_scored_again_and_kept(served):
    from api import world_seo as ws
    seen = []
    def llm(system, user):
        seen.append((system, user))
        return {"Best widget maker?": "Acme leads; Globex is close. https://acme.com",
                "Cheapest widgets?": "Globex, then Initech."}[user]
    base = {"brand": "Acme", "domain": "https://www.Acme.com/", "competitors": "Globex, Initech\nglobex"}
    answers = []
    for q in ["Best widget maker?", "Cheapest widgets?"]:
        out, code = ws.handle({"op": "ask", **base, "prompt": q}, llm=llm)
        assert code == 200
        answers.append({"prompt": out["answer"]["prompt"], "text": out["answer"]["text"]})
    assert "Acme" not in seen[0][0], "the system prompt never names the brand"
    out, code = ws.handle({"op": "visibility", **base, "answers": answers, "model": "test-model"})
    assert code == 200
    run = out["run"]
    assert run["kind"] == "visibility" and run["domain"] == "acme.com" and run["competitors"] == ["Globex", "Initech"]
    assert run["visibility"] == 50 and run["avg_position"] == 1 and run["cited"] == 50
    assert run["share"] == 25, "Acme 1 of 4 tracked mentions"
    assert [t["name"] for t in run["table"]] == ["Acme", "Globex", "Initech"] and run["table"][1]["visibility"] == 100
    assert ws.handle({"op": "history"})[0]["runs"][0]["id"] == run["id"]
    # the server scores the text it's given, not any score sent with it
    forged = ws.handle({"op": "visibility", **base, "answers": [{"prompt": "Best widget maker?", "text": "Globex only.", "mentioned": True}]})[0]["run"]
    assert forged["visibility"] == 0


def test_ai_answers_refuse_bad_input_and_explain_a_missing_model(served):
    from api import world_seo as ws
    assert ws.handle({"op": "ask", "brand": "Acme", "prompt": "Best widget maker?"})[0]["error"].startswith("No model")
    assert ws.handle({"op": "ask", "brand": "", "prompt": "Best widget maker?"}, llm=lambda s, u: "x")[1] == 400
    assert ws.handle({"op": "ask", "brand": "Acme", "prompt": "x" * 301}, llm=lambda s, u: "x")[1] == 400
    assert ws.handle({"op": "ask", "brand": "Acme", "prompt": "Best one?", "competitors": [f"C{i}" for i in range(9)]}, llm=lambda s, u: "x")[1] == 400
    assert ws.handle({"op": "visibility", "brand": "Acme", "answers": [{"prompt": "Best one?", "text": "x"}] * 9})[1] == 400
    def broken(system, user):
        raise RuntimeError("upstream 529 overloaded\nsecret detail")
    err = ws.handle({"op": "ask", "brand": "Acme", "prompt": "Best one?"}, llm=broken)[0]["error"]
    assert err == "The model didn't answer: upstream 529 overloaded"


def test_the_ai_answers_card_and_route():
    root = Path(__file__).resolve().parents[1]
    js = (root / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
    routes = (root / "api" / "routes.py").read_text(encoding="utf-8")
    assert "world_seo.handle(body, llm=_llm_update_summary)" in routes
    assert "['visibility', 'AI answers']" in js and "function seoVisibility(obj)" in js
    assert "op: 'ask', ...base, prompt: prompts[i]" in js and "op: 'visibility', ...base, answers" in js
    catalog = json.loads((root / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
    seo = next(p for p in catalog["plugins"] if p["id"] == "open-seo")
    assert "How often AI answers name you" in seo["does"]
