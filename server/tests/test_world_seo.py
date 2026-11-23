"""SEO checks (Open SEO · assimilated): the site audit, one-page checks and Lighthouse (2026-11-17).

The audit and page checks run OpenSEO's own crawler (webui/api/openseo, copied from duckduckdeploy/openseo, MIT) for
real against a small site served on this machine. The public-address guard is switched off for that site only
(ASSIMILIS_SEO_ALLOW_PRIVATE), and tested on its own below, ours and OpenSEO's. OpenSEO's own 115 tests run here too,
and the Python port of its Lighthouse rule is run next to the original. Lighthouse uses a stand-in report: no call
reaches Google here. The Node checks are skipped when Node isn't installed.
"""
import re
import json
import shutil
import socket
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
OPENSEO = ROOT / "api" / "openseo"
NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node isn't installed: OpenSEO's crawler runs in Node")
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
        def answer(self, with_body):
            holder["asked"].append(self.path)
            status, ctype, body = holder["site"].get(self.path, (404, "text/html", "<h1>Not found</h1>"))
            self.send_response(status)
            if 300 <= status < 400:
                self.send_header("Location", ctype)
            else:
                self.send_header("Content-Type", ctype)
            data = body.encode("utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if with_body:
                self.wfile.write(data)

        def do_GET(self):
            self.answer(True)

        def do_HEAD(self):   # OpenSEO checks images, scripts and styles with HEAD
            self.answer(False)

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    port = srv.server_address[1]
    holder["site"], holder["asked"] = site(port), []
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    monkeypatch.setenv("ASSIMILIS_SEO_ALLOW_PRIVATE", "1")
    monkeypatch.setenv("ASSIMILIS_SEO_DIR", str(tmp_path))
    from api import world_seo
    world_seo.asked = holder["asked"]
    yield world_seo, f"http://127.0.0.1:{port}"
    srv.shutdown()


def by_id(run):
    return {f["id"]: f for f in run["findings"]}


@needs_node
def test_the_audit_crawls_the_site_and_finds_what_is_wrong(served):
    ws, base = served
    out, code = ws.handle({"op": "audit", "url": base + "/", "max_pages": 50})
    assert code == 200, out
    run = out["run"]
    f = by_id(run)
    assert run["robots"] is True and run["sitemap"] == 4 and run["llms"] is False
    assert run["engine"].startswith("OpenSEO ")
    assert set(f["page-404"]["pages"]) == {base + "/missing", base + "/gone"}
    assert f["server-error"]["pages"] == [base + "/boom"] and f["server-error"]["details"] == ["HTTP 500"]
    assert f["redirect-3xx"]["pages"] == [base + "/moved"] and f["redirect-3xx"]["details"][0].startswith("301")
    assert f["broken-internal-link"]["pages"] == [base + "/"]                  # it links to /missing and /boom
    assert set(f["duplicate-title"]["pages"]) == {base + "/about", base + "/contact"}
    assert f["missing-title"]["pages"] == [base + "/blog/post_One"]
    assert f["url-uppercase"]["pages"] == [base + "/blog/post_One"]
    assert f["orphan-page"]["pages"] == [base + "/orphan"]                     # in the sitemap, linked from nowhere
    assert f["broken-in-sitemap"]["pages"] == [base + "/gone"]
    assert f["blocked-by-robots"]["pages"] == [base + "/private/x"]
    assert "/private/x" not in ws.asked                                        # robots.txt followed: never fetched
    assert f["images-missing-alt"]["pages"] == [base + "/"] and f["broken-image"]["pages"] == [base + "/"]
    assert "/a.png" in ws.asked                                                # the image was checked, and is missing
    assert f["multiple-h1"]["pages"] == [base + "/about"]
    assert set(f["missing-meta-description"]["pages"]) == {base + "/about", base + "/blog/post_One"}
    assert f["meta-description-too-short"]["pages"] == [base + "/contact"]
    assert f["insecure-http"]["level"] == "warning" and f["insecure-http"]["pages"] == [base + "/"]
    assert f["llms-txt-missing"]["level"] == "notice"
    assert "robots-txt-missing" not in f and "sitemap-missing" not in f
    for x in run["findings"]:                                                  # OpenSEO's own words for each one
        assert x["label"] and x["about"] and x["fix"] and x["category"] and len(x["details"]) == len(x["pages"])
    assert f["orphan-page"]["label"].startswith("Orphan page") and f["orphan-page"]["category"] == "Links"
    levels = [ws.LEVELS[x["level"]] for x in run["findings"]]
    assert levels == sorted(levels)                                            # errors first, then warnings, then notices
    assert 0 < run["health"] < 100 and run["errors"] >= 4 and run["stopped"] == ""
    assert run["pages"] == 9 and run["blocked"] == 1 and run["broken_files"] == 1
    assert 0 < run["ai"]["score"] <= 100 and run["ai"]["llmsTxt"] is False
    hist, _ = ws.handle({"op": "history"})
    assert hist["runs"][0]["id"] == run["id"]


@needs_node
def test_the_audit_stops_at_the_page_limit_and_one_runs_at_a_time(served):
    ws, base = served
    run = ws.handle({"op": "audit", "url": base, "max_pages": 3})[0]["run"]
    assert run["pages"] == 3 and run["stopped"] == "pages"
    ws._audit.acquire()
    try:
        assert ws.handle({"op": "audit", "url": base}) == ({"error": "An audit is running already. Wait for it to finish."}, 400)
    finally:
        ws._audit.release()


@needs_node
def test_one_page_gives_its_checks_headings_and_words(served):
    ws, base = served
    run = ws.handle({"op": "page", "url": base + "/moved"})[0]["run"]
    assert run["url"] == base + "/about" and run["redirects"][0]["status"] == 301 and run["status"] == 200
    ids = [i["id"] for i in run["issues"]]
    assert ids[0] == "redirect-3xx" and "missing-meta-description" in ids and "multiple-h1" in ids
    assert run["issues"][0]["detail"] == f"{base}/moved (301) → {base}/about"
    assert run["h1"] == ["About", "Us"] and run["words"] > 200 and run["indexable"] is True
    assert run["top_words"][0]["word"] in ("lighthouse", "keepers", "watched", "coast", "night", "weather", "log", "wrote")
    assert any(p["phrase"] == "lighthouse keepers" for p in run["top_phrases"])
    home = ws.handle({"op": "page", "url": base})[0]["run"]
    assert home["links"]["internal"] >= 7 and home["images_no_alt"] == 1 and home["canonical"] == base + "/"
    assert home["structured_data"] == ["WebSite"] and "structured-data-invalid" in [i["id"] for i in home["issues"]]


def test_only_public_addresses_are_fetched(served, monkeypatch):
    ws, base = served
    monkeypatch.delenv("ASSIMILIS_SEO_ALLOW_PRIVATE")
    assert ws.handle({"op": "page", "url": base})[1] == 400
    assert "isn't a public address" in ws.handle({"op": "audit", "url": base})[0]["error"]
    assert ws.asked == []                                                      # refused before anything was fetched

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


@needs_node
def test_openseo_refuses_inside_addresses_itself(served):
    """Past our own check, OpenSEO's crawler checks every address it fetches (its ssrf.ts)."""
    from api import openseo
    ws, base = served
    with pytest.raises(openseo.OpenSeoError, match="(?i)private|loopback|not allowed|public"):
        openseo.crawl({"startUrl": base + "/", "maxPages": 1}, timeout=30)
    with pytest.raises(openseo.OpenSeoError):
        openseo.crawl({"startUrl": base + "/", "maxPages": 1, "allowPrivateNetwork": True}, timeout=30)   # port not allowed
    assert ws.asked == []


def test_lighthouse_failed_audits_come_by_severity(served, monkeypatch):
    ws, _ = served
    seen = []
    report = {"lighthouseResult": {"lighthouseVersion": "12.0.0", "finalDisplayedUrl": "https://example.com/",
              "categories": {"performance": {"score": 0.42, "auditRefs": [{"id": "largest-contentful-paint", "weight": 25}, {"id": "render-blocking-resources", "weight": 0}]},
                             "seo": {"score": 0.91, "auditRefs": [{"id": "meta-description", "weight": 1}]}},
              "audits": {"largest-contentful-paint": {"title": "Largest Contentful Paint", "score": 0.2, "scoreDisplayMode": "numeric", "displayValue": "6.1 s", "description": "See [LCP](https://web.dev/lcp)."},
                         "meta-description": {"title": "Document has a meta description", "score": 0, "scoreDisplayMode": "binary"},
                         "render-blocking-resources": {"title": "Eliminate render-blocking resources", "score": 0.5, "scoreDisplayMode": "metricSavings", "details": {"overallSavingsMs": 450}},
                         "unused-css-rules": {"title": "Reduce unused CSS", "score": 0.6, "scoreDisplayMode": "metricSavings", "details": {"overallSavingsBytes": 61440}},
                         "first-contentful-paint": {"title": "First Contentful Paint", "score": 0.95, "scoreDisplayMode": "numeric", "displayValue": "1.0 s"},
                         "uses-https": {"title": "Uses HTTPS", "score": 1, "scoreDisplayMode": "binary"},
                         "diagnostics": {"title": "Diagnostics", "score": None, "scoreDisplayMode": "informative"}}},
              "loadingExperience": {"overall_category": "SLOW"}}
    monkeypatch.setattr(ws, "_psi_get", lambda q: seen.append(q) or report)
    monkeypatch.setattr(ws, "public_addresses", lambda h, p: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.215.14", 443))])
    monkeypatch.setenv("PAGESPEED_API_KEY", "owner-key")
    run = ws.handle({"op": "speed", "url": "example.com", "strategy": "desktop"})[0]["run"]
    assert run["scores"] == {"performance": 42, "seo": 91} and run["field"] == "SLOW" and run["strategy"] == "desktop"
    assert [(a["id"], a["severity"]) for a in run["failed"]] == [               # OpenSEO's rule (lighthouse.ts)
        ("render-blocking-resources", "critical"),   # saves 450 ms
        ("meta-description", "critical"),            # scores 0
        ("largest-contentful-paint", "critical"),    # scores 0.2
        ("unused-css-rules", "warning")]             # saves 60 KB
    assert run["failed"][0]["savingsMs"] == 450 and run["failed"][0]["score"] == 50
    assert run["failed"][2]["how"] == "See LCP." and run["metrics"][0]["value"] == "1.0 s"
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


def _node(script, **kw):
    return subprocess.run([NODE, "--input-type=module", "-e", script], capture_output=True, text=True, timeout=60,
                          cwd=str(OPENSEO), **kw)


@needs_node
def test_the_checks_list_is_openseos_whole_catalog():
    from api import world_seo as ws
    done = _node("import { ISSUE_CATALOG, ISSUE_CATEGORY, ISSUE_CATEGORIES } from './crawler/catalog.mjs';"
                 "console.log(JSON.stringify({ c: ISSUE_CATALOG, k: ISSUE_CATEGORY, s: ISSUE_CATEGORIES }));")
    assert done.returncode == 0, done.stderr
    got = json.loads(done.stdout)
    assert len(got["c"]) == 117
    for kind, c in got["c"].items():
        assert c["severity"] in ws.LEVEL and c["title"] and c["description"] and c["howToFix"], kind
        assert got["k"][kind] in got["s"], kind


@needs_node
def test_openseos_own_tests_pass(tmp_path):
    """OpenSEO's 115 tests (crawl, pace, the SSRF guard and the Lighthouse rule), against the copy here."""
    gen = subprocess.run([NODE, str(ROOT / "scripts" / "gen_openseo.mjs"), "--tests", str(tmp_path)],
                         capture_output=True, text=True, timeout=60)
    if gen.returncode and "stripTypeScriptTypes" in gen.stderr:
        pytest.skip("This Node can't erase TypeScript types (it needs 22.13 or later)")
    assert gen.returncode == 0, gen.stderr
    done = subprocess.run([NODE, "--test", *sorted(str(t) for t in tmp_path.rglob("*.test.*"))], capture_output=True, text=True, timeout=240,
                          env={"PATH": "", "OPENSEO_PYTHON": sys.executable})
    assert done.returncode == 0, done.stdout[-3000:]
    assert re.search(r"^(?:ℹ|#) pass 115$", done.stdout, re.M) and re.search(r"^(?:ℹ|#) fail 0$", done.stdout, re.M)


@needs_node
def test_the_crawler_is_what_the_original_gives():
    made = json.loads((OPENSEO / "GENERATED.json").read_text(encoding="utf-8"))
    major = subprocess.run([NODE, "-p", "process.versions.node.split('.')[0]"], capture_output=True, text=True).stdout.strip()
    if major != made["node"] or not (ROOT.parent / "components" / "openseo" / "packages").is_dir():
        pytest.skip(f"Made with Node {made['node']} from components/openseo; this is Node {major}")
    done = subprocess.run([NODE, str(ROOT / "scripts" / "gen_openseo.mjs"), "--check"], capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stdout
    source = json.loads((ROOT.parent / "components" / "openseo" / "SOURCE.json").read_text(encoding="utf-8"))
    assert made["source"]["commit"] == source["commit"] and source["licence"] == "MIT"


@needs_node
def test_the_lighthouse_rule_matches_the_original():
    from api import openseo
    audits = [{"id": "a", "score": 0.95, "savingsMs": 299}, {"id": "b", "score": 0.95, "savingsMs": 300},
              {"id": "c", "score": 0.95, "savingsBytes": 150 * 1024}, {"id": "d", "score": 0.95, "savingsBytes": 50 * 1024 - 1},
              {"id": "e", "score": 0.49}, {"id": "f", "score": 0.5}, {"id": "g", "score": 0.89}, {"id": "h", "score": 0.9},
              {"id": "i", "score": 45}, {"id": "j", "score": 95, "savingsMs": 100}, {"id": "k", "score": 0, "savingsMs": 120},
              {"id": "l", "score": 0.2, "savingsMs": 120, "savingsBytes": 9}, {"id": "m", "score": 1}]
    done = _node("import { sortLighthouseAudits } from './shared/lighthouse.mjs';"
                 "let raw = ''; process.stdin.on('data', (d) => raw += d).on('end', () =>"
                 "console.log(JSON.stringify(sortLighthouseAudits(JSON.parse(raw)))));", input=json.dumps(audits))
    assert done.returncode == 0, done.stderr
    original = json.loads(done.stdout)
    assert [(a["id"], a["severity"]) for a in openseo.sort_lighthouse_audits(audits)] == [(a["id"], a["severity"]) for a in original]
    assert {a["severity"] for a in original} == {"critical", "warning", "info"}


def test_the_html_and_xml_readers_behind_the_stand_ins():
    sys.path.insert(0, str(OPENSEO))
    try:
        import dom
    finally:
        sys.path.remove(str(OPENSEO))
    tree = dom.html_tree("<title>A &amp; B</title><p>One<p>Two &eacute;<noscript><img src=x></noscript>")
    html = tree["children"][0]
    head, body = html["children"]
    assert head["children"][0] == {"type": "tag", "name": "title", "attribs": {}, "children": [{"type": "text", "data": "A & B"}]}
    assert [c["name"] for c in body["children"]] == ["p", "p"]                 # an open <p> is closed by the next one
    assert body["children"][1]["children"][0]["data"] == "Two é"
    assert body["children"][1]["children"][1]["children"] == [{"type": "text", "data": "<img src=x>"}]   # noscript stays text
    doc = dom.xml_doc("<?xml version='1.0'?><urlset xmlns='http://www.sitemaps.org/schemas/sitemap/0.9'>"
                      "<url><loc>https://e.example/a</loc></url><url><loc>https://e.example/b</loc></url></urlset>")
    assert doc == {"urlset": {"url": [{"loc": "https://e.example/a"}, {"loc": "https://e.example/b"}]}}
    with pytest.raises(ValueError):                                            # no entities: that's how XML bombs work
        dom.xml_doc("<?xml version='1.0'?><!DOCTYPE x [<!ENTITY a 'aaaa'>]><x>&a;</x>")
    done = subprocess.run([sys.executable, "-I", "-S", str(OPENSEO / "dom.py"), "xml"], input="<x><y>1</y></x>",
                          capture_output=True, text=True, timeout=30)
    assert done.returncode == 0 and json.loads(done.stdout) == {"x": {"y": "1"}}


@needs_node
def test_the_cheerio_stand_in_says_when_a_selector_is_not_covered():
    done = _node("import { load } from './shims/cheerio.mjs';"
                 "const $ = load('<div id=a class=\"x y\"><a href=\"/p\" rel=\"NoFollow\">P</a></div>');"
                 "const out = [$('#a .y').length, $('div.x a[rel~=nofollow i]').attr('href'), $('a').text()];"
                 "try { $('a:first-child'); out.push('no error'); } catch (e) { out.push(e.message); }"
                 "console.log(JSON.stringify(out));")
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout) == [0, "/p", "P", 'cheerio stand-in: unsupported selector "a:first-child"']


def test_the_route_the_catalog_and_the_card():
    routes = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/world/seo":' in routes and "world_seo.handle(body, llm=_llm_update_summary)" in routes
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "open-seo")
    assert spec["native"] == "seo" and spec["licence"] == "MIT"
    notice = (ROOT.parent / "NOTICE.md").read_text(encoding="utf-8")
    assert "OpenSEO (duckduckdeploy/openseo" in notice and "robots-parser" in notice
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


@needs_node
def test_openseo_ui_bundle_is_up_to_date_and_authentic():
    done = subprocess.run([NODE, str(ROOT / "scripts" / "gen_openseo_ui.mjs"), "--check"],
                          capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stdout + done.stderr

    vdir = ROOT / "static" / "vendor" / "openseo"
    raw_css = (vdir / "openseo.css").read_text(encoding="utf-8")
    scoped_css = (vdir / "openseo-scoped.css").read_text(encoding="utf-8")
    bundle_js = (vdir / "openseo.js").read_text(encoding="utf-8")

    for tok in ("#f5f2ec", "#2350e6", ".oseo-shell", "@keyframes ob-rise"):
        assert tok in raw_css, f"missing {tok} in openseo.css"
    for tok in (".oseo-app", "#f5f2ec", "#2350e6", "@keyframes ob-rise"):
        assert tok in scoped_css, f"missing {tok} in openseo-scoped.css"

    for icon_name in ("chatgpt", "claude", "deepseek", "gemini", "grok", "metaai", "perplexity"):
        assert (vdir / "ai-icons" / f"{icon_name}.svg").is_file(), f"missing {icon_name}.svg"
    assert (ROOT / "static" / "third_party" / "OPENSEO-LICENSE").is_file()

    for sym in ("ISSUE_CATALOG", "ISSUE_CATEGORIES", "TOOLS", "CURATED_MODELS", "LOGO_SVG", "scoreGaugeHtml", "trendStripHtml", "buildFixBriefMd"):
        assert sym in bundle_js, f"missing {sym} in openseo.js"


def test_canvas_and_standalone_openseo_gui_and_sync():
    routes = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path in ("/openseo", "/openseo/", "/openseo.html"):' in routes
    route_slice = routes[routes.index('if parsed.path in ("/openseo"'):routes.index('if parsed.path in ("/uwi"')]
    assert "_frame_same_origin_preset = True" in route_slice
    assert "csrfToken" in route_slice

    for needle in (
        "oseo-app",
        "scoreGaugeHtml",
        "Full GUI ↗",
        "openseo?obj=",
        "seoToggleEmbed",
        "seoDownloadExport",
        "seoSendBrief",
        "getSeoState",
        "seoApplySync",
        "BroadcastChannel('assimilis-openseo')",
    ):
        assert needle in JS, f"missing {needle} in assimilis-notes.js"

    app_js = (ROOT / "static" / "openseo-app.js").read_text(encoding="utf-8")
    for needle in (
        "oseo-shell",
        "BroadcastChannel('assimilis-openseo')",
        "/api/world/seo",
        "/api/session/new",
        "/api/chat/start",
        "sendFixBriefToHermes",
    ):
        assert needle in app_js, f"missing {needle} in openseo-app.js"

