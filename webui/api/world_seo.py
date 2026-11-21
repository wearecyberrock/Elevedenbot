"""SEO checks from the World (Open SEO · assimilated): OpenSEO's own crawler and Lighthouse rules (copy-first, 2026-11-17).

POST /api/world/seo {op: audit | page | speed | ask | visibility | history | forget}

* audit: {url, max_pages?} runs OpenSEO's crawler (duckduckdeploy/openseo, MIT; webui/api/openseo) on one site: its own
  fetching, robots.txt and sitemap reading, page extraction and its 117 issue types (catalog.ts), each with its title,
  explanation, fix and report section, its health score and its AI discoverability score. It stays on that site, follows
  robots.txt, and stops at 100 pages or 40 seconds. Findings come by importance.
* page: {url} follows the address's redirects, runs OpenSEO's crawler on the page it ends on, and adds the words and
  phrases the page uses most (our own count; OpenSEO's keyword tools need a paid data source).
* speed: {url, strategy: mobile | desktop} runs Google's Lighthouse through the free PageSpeed Insights API and rates the
  failed audits with OpenSEO's own rule (lighthouse.ts: by the time and bytes they would save, and the score). The
  address goes to Google. Without a key, every keyless caller shares one daily quota, which is often used up (it was on
  2026-11-17). A free key from Google in PAGESPEED_API_KEY gives this server its own; it never leaves the server.
* ask: {brand, domain?, competitors?, prompt} puts one buyer's question to the World's own model (the owner's chosen
  model, no extra key) and scores the answer: is the brand named, in what position among the names tracked, which
  sites it cites. One question per request, so a long run never waits on one connection.
* visibility: {brand, domain?, competitors?, answers: [{prompt, text}]} scores every answer again on the server and
  records the run: how often the brand is named (visibility), its share of all the tracked names (share of voice), its
  average position and how often its site is cited. The history gives the trend.
* history: the last runs (20 at most), newest first, kept in <STATE_DIR>/assimilis-seo.json. forget: {id}.

Only public addresses are fetched. Before a crawl this server resolves the host and refuses it if any address is
private, loopback, link-local, multicast or reserved; OpenSEO's crawler then checks every address it fetches the same
way and connects to the address it checked (its ssrf.ts and fetch.ts). The one-page fetch here does the same, and every
redirect is checked again. One audit runs at a time.

Nothing paid is used. Keyword volumes, backlinks, rank tracking and traffic need a paid SEO data source and are not
here (docs/SWAPS-TABLE.md).
"""

from __future__ import annotations

import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import threading
import time
import uuid
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit, urlunsplit

from api import openseo

UA = "AssimilisSEO/1.0 (site audit; OpenSEO crawler)"
MAX_BYTES = 2_000_000
TIMEOUT = 10
MAX_PAGES = 100
DEFAULT_PAGES = 30
TIME_BUDGET = 40
MAX_HISTORY = 20
MAX_LISTED = 50
PSI = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed"
# OpenSEO's severities, as the card names them (it named them so before, and old runs in the history use these).
LEVEL = {"critical": "error", "warning": "warning", "info": "notice"}
LEVELS = {"error": 0, "warning": 1, "notice": 2}
STOPPED = {"time_limit": "time", "max_pages": "pages", "rate_limited": "rate", "aborted": "time"}
STOP = set("""a about above after again all also am an and any are as at be because been before being below between both
but by can could did do does doing down during each few for from further had has have having he her here hers him his
how i if in into is it its itself just me more most my no nor not now of off on once only or other our ours out over own
same she should so some such than that the their theirs them then there these they this those through to too under
until up very was we were what when where which while who whom why will with you your yours yourself would us get
one new like use make may per via""".split())

_lock = threading.Lock()
_audit = threading.BoundedSemaphore(1)
_quick = threading.BoundedSemaphore(3)


class SeoError(Exception):
    pass


# --- Fetching only public addresses ------------------------------------------------------------------------------

def _allow_private() -> bool:
    return os.environ.get("ASSIMILIS_SEO_ALLOW_PRIVATE") == "1"   # the tests only: a site served on this machine


def _bad_ip(raw: str) -> bool:
    ip = ipaddress.ip_address(raw.split("%", 1)[0])
    if ip.version == 6 and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return (not ip.is_global) or ip.is_multicast or ip.is_reserved or ip.is_unspecified or ip.is_loopback


def public_addresses(host: str, port: int) -> list:
    """Every address of host, IPv4 first. Refuses the host if any one of them isn't public."""
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError):
        raise SeoError(f"Can't find {host}")
    if not infos:
        raise SeoError(f"Can't find {host}")
    if not _allow_private() and any(_bad_ip(i[4][0]) for i in infos):
        raise SeoError(f"{host} isn't a public address, so it isn't checked")
    return sorted(infos, key=lambda i: 0 if i[0] == socket.AF_INET else 1)


def _pinned(infos):
    def create(address, timeout=None, source_address=None):   # connect only to the addresses checked above
        last = None
        for fam, kind, proto, _, sockaddr in infos:
            s = socket.socket(fam, kind, proto)
            s.settimeout(timeout if isinstance(timeout, (int, float)) else TIMEOUT)
            try:
                s.connect(sockaddr)
                return s
            except OSError as e:
                last = e
                s.close()
        raise last or OSError("Couldn't connect")
    return create


def fetch(url: str, follow: int = 0, max_bytes: int = MAX_BYTES, accept: str = "text/html,application/xhtml+xml,*/*;q=0.5") -> dict:
    """One GET to a public address, following at most `follow` redirects (each one checked again)."""
    hops, cur, t0 = [], url, time.time()
    while True:
        u = urlsplit(cur)
        if u.scheme not in ("http", "https") or not u.hostname:
            raise SeoError("Only http and https addresses are checked")
        if u.username or u.password:
            raise SeoError("Addresses with a user name or password aren't checked")
        port = u.port or (443 if u.scheme == "https" else 80)
        infos = public_addresses(u.hostname, port)
        if u.scheme == "https":
            c = http.client.HTTPSConnection(u.hostname, port, timeout=TIMEOUT, context=ssl.create_default_context())
        else:
            c = http.client.HTTPConnection(u.hostname, port, timeout=TIMEOUT)
        c._create_connection = _pinned(infos)
        try:
            c.request("GET", urlunsplit(("", "", u.path or "/", u.query, "")),
                      headers={"User-Agent": UA, "Accept": accept, "Accept-Encoding": "identity"})
            r = c.getresponse()
            status = r.status
            headers = {k.lower(): v for k, v in r.getheaders()}
            body = r.read(max_bytes + 1)
        except (OSError, http.client.HTTPException, ssl.SSLError, ValueError) as e:
            raise SeoError(f"{u.hostname} didn't answer ({type(e).__name__})")
        finally:
            c.close()
        if 300 <= status < 400 and headers.get("location") and len(hops) < follow:
            hops.append({"url": cur, "status": status})
            cur = urljoin(cur, headers["location"].strip())
            continue
        return {"url": cur, "status": status, "headers": headers, "body": body[:max_bytes],
                "truncated": len(body) > max_bytes, "ms": int((time.time() - t0) * 1000), "redirects": hops}


def _normal(raw) -> str:
    s = str(raw or "").strip()
    if not s:
        raise SeoError("Give an address to check")
    if len(s) > 2000:
        raise SeoError("That address is too long")
    if re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d)", s) and not re.match(r"^https?://", s, re.I):
        raise SeoError("Only http and https addresses are checked")
    if not re.match(r"^https?://", s, re.I):
        s = "https://" + s
    try:
        u = urlsplit(s)
        u.port
    except ValueError:
        raise SeoError("That isn't an address that can be checked")
    if u.scheme.lower() not in ("http", "https") or not u.hostname:
        raise SeoError("Only http and https addresses are checked")
    return urlunsplit((u.scheme.lower(), u.netloc.lower(), u.path or "/", u.query, ""))


# --- Reading a page ----------------------------------------------------------------------------------------------

class _Text(HTMLParser):
    """The words a page shows, for its most used words and phrases."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self._skip, self.text = 0, []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "template", "title"):
            self._skip += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "template", "title"):
            self._skip = max(0, self._skip - 1)

    def handle_data(self, data):
        if not self._skip:
            self.text.append(data)


def _decode(res: dict) -> str:
    m = re.search(r"charset=([\w-]+)", res["headers"].get("content-type", ""), re.I)
    try:
        return res["body"].decode(m.group(1) if m else "utf-8", errors="replace")
    except LookupError:
        return res["body"].decode("utf-8", errors="replace")


def _is_html(res: dict) -> bool:
    ct = res["headers"].get("content-type", "").lower()
    return "html" in ct or (not ct and res["body"][:200].lstrip().lower().startswith((b"<!doctype html", b"<html")))


def _words(text: str) -> list:
    return re.findall(r"[^\W\d_][\w'’-]*", text.lower())


def page_words(res: dict) -> list:
    p = _Text()
    try:
        p.feed(_decode(res))
        p.close()
    except Exception:   # a page the parser can't finish: keep what it read
        pass
    return _words(" ".join(p.text))


# --- The site audit: OpenSEO's crawler -----------------------------------------------------------------------------

def _crawl(start: str, pages: int, **more) -> dict:
    u = urlsplit(start)
    public_addresses(u.hostname, u.port or (443 if u.scheme == "https" else 80))   # refused here before anything starts
    options = {"startUrl": start, "maxPages": pages, "maxDurationMs": TIME_BUDGET * 1000, "userAgent": UA,
               "timeoutMs": TIMEOUT * 1000, "maxBodyBytes": MAX_BYTES, **more}
    if _allow_private():   # the tests only: a site served on this machine, on its own port, with no pause between pages
        options.update(allowPrivateNetwork=True, allowedPorts=[u.port] if u.port else [], delayMs=0)
    try:
        return openseo.crawl(options, timeout=TIME_BUDGET + 45)
    except openseo.OpenSeoError as e:
        raise SeoError(str(e))


def _issue(kind: str, catalog: dict) -> dict:
    c = catalog[kind]
    return {"id": kind, "level": LEVEL[c["severity"]], "label": c["title"], "about": c["description"],
            "fix": c["howToFix"], "category": c["category"]}


def findings_of(out: dict) -> list:
    """OpenSEO's issues, one finding per issue type with the pages it is on (and what it found on each)."""
    groups: dict = {}
    for issue in out["issues"]:
        groups.setdefault(issue["type"], {}).setdefault(issue["url"], issue.get("detail") or "")
    order = {name: i for i, name in enumerate(out.get("categories") or [])}
    findings = []
    for kind, pages in groups.items():
        urls = list(pages)[:MAX_LISTED]
        findings.append({**_issue(kind, out["catalog"]), "count": len(pages), "pages": urls,
                         "details": [pages[u] for u in urls]})
    findings.sort(key=lambda f: (LEVELS[f["level"]], -f["count"], order.get(f["category"], 99), f["id"]))
    return findings


def run_audit(url, max_pages=None) -> dict:
    start = _normal(url)
    try:
        n = max(1, min(MAX_PAGES, int(max_pages or DEFAULT_PAGES)))
    except (TypeError, ValueError):
        n = DEFAULT_PAGES
    if not _audit.acquire(blocking=False):
        raise SeoError("An audit is running already. Wait for it to finish.")
    try:
        out = _crawl(start, n)
    finally:
        _audit.release()
    s = out["summary"]
    per_url = Counter(i["url"] for i in out["issues"])
    rows = [p for p in out["pages"] if p["fetchClass"] != "robots_blocked"]
    sev = s.get("issuesBySeverity") or {}
    ai = s.get("aiDiscoverability")
    return {"kind": "audit", "url": s.get("finalStartUrl") or s["startUrl"], "health": s["healthScore"],
            "pages": len(rows), "errors": sev.get("critical", 0), "warnings": sev.get("warning", 0),
            "notices": sev.get("info", 0), "findings": findings_of(out),
            "checked": [{"url": p["url"], "status": p["status"], "ms": p["responseTimeMs"], "title": p["title"] or "",
                         "depth": p.get("depth"), "indexable": p.get("indexable"), "words": p.get("wordCount"),
                         "issues": per_url[p["url"]]} for p in rows][:MAX_PAGES],
            "sitemap": s["sitemapUrls"], "robots": s["robotsTxtFound"], "llms": s["llmsTxtFound"],
            "blocked": s["pagesRobotsBlocked"], "broken_files": len(out.get("resources") or []),
            "resources": (out.get("resources") or [])[:50],
            "summary": {
                "pagesTotal": s.get("pagesTotal"),
                "pagesCrawled": s.get("pagesCrawled"),
                "urlsDiscovered": s.get("urlsDiscovered"),
                "avgResponseTimeMs": s.get("avgResponseTimeMs"),
                "ttfbBuckets": s.get("ttfbBuckets"),
                "statusClasses": s.get("statusClasses"),
                "statusByDepth": s.get("statusByDepth"),
                "contentTypes": s.get("contentTypes"),
                "linkStatus": s.get("linkStatus"),
                "resourcesChecked": s.get("resourcesChecked"),
                "pace": s.get("pace"),
                "urlsWithErrors": s.get("urlsWithErrors"),
                "urlsWithoutErrors": s.get("urlsWithoutErrors"),
                "httpProbe": s.get("httpProbe"),
                "sitemaps": s.get("sitemaps"),
                "stoppedReason": s.get("stoppedReason"),
            },
            "ai": None if not ai else {k: ai[k] for k in ("score", "botAccess", "readability", "speed", "llmsTxt")}
                  | {"blocked_bots": [f"{b['token']} ({b['owner']})" for b in ai["bots"] if not b["allowed"]],
                     "bots": ai.get("bots") or []},
            "stopped": STOPPED.get(s["stoppedReason"], ""), "ms": s["durationMs"],
            "engine": f"OpenSEO {openseo.SOURCE['commit'][:12]}"}


# --- One page ----------------------------------------------------------------------------------------------------

def run_page(url) -> dict:
    target = _normal(url)
    if not _quick.acquire(blocking=False):
        raise SeoError("Three checks are going already. Wait for one to finish.")
    try:
        res = fetch(target, follow=5)
        out = _crawl(res["url"], 1, detail=True, useSitemaps=False, probeHttp=False)
    finally:
        _quick.release()
    row = next((p for p in out["pages"] if p["url"] == res["url"] or p["finalUrl"] == res["url"]), None) \
        or (out["pages"][0] if out["pages"] else {})
    issues, seen = [], set()
    for issue in out["issues"]:
        if issue["type"] not in seen:
            seen.add(issue["type"])
            issues.append({**_issue(issue["type"], out["catalog"]), "detail": issue.get("detail") or ""})
    if res["redirects"] and "redirect-3xx" not in seen:   # the crawl starts where the address ends up, so it's said here
        issues.insert(0, {**_issue("redirect-3xx", out["catalog"]),
                          "detail": " → ".join([f"{h['url']} ({h['status']})" for h in res["redirects"]] + [res["url"]])})
    issues.sort(key=lambda f: LEVELS[f["level"]])
    result = {"kind": "page", "url": res["url"], "status": row.get("status", res["status"]), "ms": res["ms"],
              "bytes": len(res["body"]), "redirects": res["redirects"], "issues": issues,
              "engine": f"OpenSEO {openseo.SOURCE['commit'][:12]}"}
    if row.get("fetchClass") == "ok":
        heads = row.get("headings") or []
        words = page_words(res) if res["status"] == 200 and _is_html(res) else []
        common = [w for w in words if w not in STOP and len(w) > 2]
        pairs = [f"{a} {b}" for a, b in zip(words, words[1:]) if a not in STOP and b not in STOP and len(a) > 2 and len(b) > 2]
        total = max(1, len(words))
        result.update({"title": row.get("title") or "", "description": row.get("metaDescription") or "",
                       "canonical": row.get("canonical") or "", "lang": row.get("lang") or "",
                       "h1": (row.get("h1s") or [])[:5], "h2": [h["text"] for h in heads if h["level"] == 2][:20],
                       "h3": [h["text"] for h in heads if h["level"] == 3][:20], "words": row.get("wordCount", 0),
                       "links": {"internal": row.get("internalLinks", 0), "external": row.get("externalLinks", 0)},
                       "images": row.get("imageCount", 0), "images_no_alt": row.get("imagesMissingAlt", 0),
                       "structured_data": row.get("structuredData") or [], "indexable": row.get("indexable"),
                       "top_words": [{"word": w, "count": c, "pct": round(100 * c / total, 1)} for w, c in Counter(common).most_common(15)],
                       "top_phrases": [{"phrase": w, "count": c} for w, c in Counter(pairs).most_common(10) if c > 1]})
    return result


# --- Lighthouse through PageSpeed Insights -----------------------------------------------------------------------

def _psi_get(query_url: str) -> dict:
    res = fetch(query_url, follow=2, max_bytes=20_000_000, accept="application/json")
    try:
        data = json.loads(res["body"].decode("utf-8", errors="replace"))
    except ValueError:
        raise SeoError("PageSpeed Insights didn't send a report")
    if res["status"] != 200:
        msg = str((data.get("error") or {}).get("message") or "") if isinstance(data, dict) else ""
        if res["status"] == 429 or "quota" in msg.lower():
            raise SeoError("Google's shared free quota for PageSpeed Insights is used up for now. A free key from Google "
                           "(PAGESPEED_API_KEY on the server) gives this server its own daily quota.")
        raise SeoError(f"PageSpeed Insights: {msg or res['status']}"[:300])
    return data


def _plain(md: str) -> str:
    return re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", str(md or "")).strip()[:300]


def run_speed(url, strategy="mobile") -> dict:
    target = _normal(url)
    strategy = strategy if strategy in ("mobile", "desktop") else "mobile"
    u = urlsplit(target)
    public_addresses(u.hostname, u.port or (443 if u.scheme == "https" else 80))   # never send an inside name to Google
    params = [("url", target), ("strategy", strategy)] + [("category", c) for c in ("performance", "accessibility", "best-practices", "seo")]
    key = os.environ.get("PAGESPEED_API_KEY", "").strip()
    if key:
        params.append(("key", key))
    if not _quick.acquire(blocking=False):
        raise SeoError("Three checks are going already. Wait for one to finish.")
    t0 = time.time()
    try:
        data = _psi_get(PSI + "?" + urlencode(params))
    finally:
        _quick.release()
    lh = data.get("lighthouseResult") or {}
    if (lh.get("runtimeError") or {}).get("message"):
        raise SeoError("Lighthouse: " + _plain(lh["runtimeError"]["message"]))
    cats = lh.get("categories") or {}
    weight = {}
    for c in cats.values():
        for ref in c.get("auditRefs") or []:
            weight[ref.get("id")] = max(weight.get(ref.get("id"), 0), ref.get("weight") or 0)
    audits = lh.get("audits") or {}
    failed = []
    for aid, a in audits.items():
        sc = a.get("score")
        if sc is None or a.get("scoreDisplayMode") not in ("numeric", "binary", "metricSavings") or sc >= 0.9:
            continue
        d = a.get("details") if isinstance(a.get("details"), dict) else {}
        row = {"id": aid, "title": _plain(a.get("title")), "score": sc, "value": str(a.get("displayValue") or "")[:80],
               "weight": weight.get(aid, 0), "how": _plain(a.get("description"))}
        for key, field in (("savingsMs", "overallSavingsMs"), ("savingsBytes", "overallSavingsBytes")):
            if isinstance(d.get(field), (int, float)) and d[field] > 0:
                row[key] = d[field]
        failed.append(row)
    failed = openseo.sort_lighthouse_audits(failed)   # OpenSEO's severity and order (packages/shared/src/lighthouse.ts)
    for row in failed:
        row["score"] = round(row["score"] * 100)
    metrics = []
    for mid in ("first-contentful-paint", "largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index"):
        a = audits.get(mid) or {}
        if a:
            metrics.append({"id": mid, "title": _plain(a.get("title")), "value": str(a.get("displayValue") or ""),
                            "score": None if a.get("score") is None else round(a["score"] * 100)})
    field = (data.get("loadingExperience") or {}).get("overall_category") or ""
    return {"kind": "speed", "url": lh.get("finalDisplayedUrl") or lh.get("finalUrl") or target, "strategy": strategy,
            "scores": {k: round(v["score"] * 100) for k, v in cats.items() if isinstance(v, dict) and v.get("score") is not None},
            "metrics": metrics, "failed": failed[:40], "field": field, "lighthouse": str(lh.get("lighthouseVersion") or ""),
            "ms": int((time.time() - t0) * 1000)}


# --- AI visibility ---------------------------------------------------------------------------------------------

VIS_MAX_PROMPTS = 8
VIS_MAX_RIVALS = 8
VIS_SYSTEM = ("You are a helpful assistant answering someone who is choosing a product, service or company. Recommend "
              "specific companies, products and websites by name where that helps, and include the web addresses you "
              "would cite. Answer in under 250 words.")
_URL = re.compile(r"https?://[^\s<>()\[\]\"'`]+", re.I)


def _clean_name(raw, what: str) -> str:
    name = " ".join(str(raw or "").split())[:80]
    if len(name) < 2:
        raise SeoError(f"Give {what}")
    return name


def _vis_names(body) -> tuple[str, str, list]:
    brand = _clean_name(body.get("brand"), "the brand or product name to look for")
    domain = ""
    if body.get("domain"):
        raw = str(body.get("domain")).strip().lower()
        host = (urlsplit(raw if "://" in raw else "https://" + raw).hostname or "").removeprefix("www.")
        if not host or "." not in host or len(host) > 200:
            raise SeoError("That site address doesn't look right")
        domain = host
    raw = body.get("competitors") or []
    items = raw if isinstance(raw, list) else re.split(r"[\n,]", str(raw))
    rivals, seen = [], {brand.lower()}
    for item in items:
        name = " ".join(str(item or "").split())[:80]
        if len(name) >= 2 and name.lower() not in seen:
            seen.add(name.lower())
            rivals.append(name)
    if len(rivals) > VIS_MAX_RIVALS:
        raise SeoError(f"Track {VIS_MAX_RIVALS} competitors at most")
    return brand, domain, rivals


def _vis_prompt(raw) -> str:
    prompt = " ".join(str(raw or "").split())
    if len(prompt) < 5:
        raise SeoError("Write the question a buyer would ask")
    if len(prompt) > 300:
        raise SeoError("Keep each question under 300 characters")
    return prompt


def _mentions(text: str, name: str) -> tuple[int, int]:
    hits = [m.start() for m in re.finditer(r"(?<![\w])" + re.escape(name) + r"(?![\w])", text, re.I)]
    return len(hits), (hits[0] if hits else -1)


def _cited(text: str) -> list:
    out = []
    for m in _URL.finditer(text):
        host = (urlsplit(m.group(0).rstrip(".,;:!?")).hostname or "").lower().removeprefix("www.")
        if host and host not in out:
            out.append(host)
    return out[:15]


def score_answer(text: str, brand: str, domain: str, rivals: list) -> dict:
    text = str(text or "")[:20000]
    names = [brand] + rivals
    prose = _URL.sub(" ", text)   # a name inside an address is a citation, not a mention
    found = {n: _mentions(prose, n) for n in names}
    order = sorted((first, n) for n, (count, first) in found.items() if count)
    cites = _cited(text)
    position = next((i + 1 for i, (_, n) in enumerate(order) if n == brand), None)
    return {
        "mentioned": found[brand][0] > 0,
        "position": position,
        "names_found": len(order),
        "counts": {n: c for n, (c, _) in found.items()},
        "cites": cites,
        "brand_cited": bool(domain) and any(h == domain or h.endswith("." + domain) for h in cites),
    }


def _model_name() -> str:
    try:
        from api.config import get_effective_default_model
        return str(get_effective_default_model() or "")[:80]
    except Exception:
        return ""


def ask(body, llm) -> dict:
    brand, domain, rivals = _vis_names(body)
    prompt = _vis_prompt(body.get("prompt"))
    if llm is None:
        raise SeoError("No model is set up for the World, so there's nothing to ask")
    try:
        text = str(llm(VIS_SYSTEM, prompt) or "").strip()
    except Exception as e:  # the model's own error, shortened; never a key
        raise SeoError("The model didn't answer: " + (str(e).splitlines() or ["no reason given"])[0][:160])
    if not text:
        raise SeoError("The model gave an empty answer")
    return {"prompt": prompt, "text": text[:20000], **score_answer(text, brand, domain, rivals)}


def run_visibility(body) -> dict:
    t0 = time.time()
    brand, domain, rivals = _vis_names(body)
    answers = body.get("answers")
    if not isinstance(answers, list) or not answers:
        raise SeoError("Ask the model at least one question first")
    if len(answers) > VIS_MAX_PROMPTS:
        raise SeoError(f"Ask {VIS_MAX_PROMPTS} questions at most")
    rows = []
    for a in answers:
        if not isinstance(a, dict):
            raise SeoError("Each answer needs its question and text")
        text = str(a.get("text") or "")[:20000]
        rows.append({"prompt": _vis_prompt(a.get("prompt")), "excerpt": text[:1200], **score_answer(text, brand, domain, rivals)})
    asked = len(rows)
    total = {n: sum(r["counts"][n] for r in rows) for n in [brand] + rivals}
    all_mentions = sum(total.values())
    pct = lambda part, whole: round(100 * part / whole) if whole else 0
    positions = [r["position"] for r in rows if r["position"]]
    table = [{"name": n, "you": n == brand, "visibility": pct(sum(1 for r in rows if r["counts"][n]), asked),
              "share": pct(total[n], all_mentions), "mentions": total[n]} for n in [brand] + rivals]
    return {
        "kind": "visibility", "url": domain or brand, "brand": brand, "domain": domain, "competitors": rivals,
        "model": str(body.get("model") or _model_name())[:80], "asked": asked,
        "visibility": pct(sum(1 for r in rows if r["mentioned"]), asked),
        "share": pct(total[brand], all_mentions),
        "avg_position": round(sum(positions) / len(positions), 1) if positions else None,
        "cited": pct(sum(1 for r in rows if r["brand_cited"]), asked) if domain else None,
        "table": table, "answers": rows, "ms": int((time.time() - t0) * 1000),
    }


# --- History -----------------------------------------------------------------------------------------------------

def _state_file() -> Path:
    override = os.environ.get("ASSIMILIS_SEO_DIR")
    if override:
        return Path(override) / "assimilis-seo.json"
    from api.config import STATE_DIR
    return Path(STATE_DIR) / "assimilis-seo.json"


def _read() -> list:
    try:
        data = json.loads(_state_file().read_text(encoding="utf-8"))
        return [r for r in data.get("runs", []) if isinstance(r, dict) and r.get("id")] if isinstance(data, dict) else []
    except (OSError, ValueError):
        return []


def _write(runs: list) -> None:
    f = _state_file()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps({"runs": runs[:MAX_HISTORY]}, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, f)


def _record(run: dict) -> dict:
    run = {"id": "seo-" + uuid.uuid4().hex[:12], "at": int(time.time()), **run}
    with _lock:
        runs = _read()
        runs.insert(0, run)
        _write(runs)
    return run


def forget(run_id) -> dict:
    rid = str(run_id or "")
    with _lock:
        runs = _read()
        kept = [r for r in runs if r.get("id") != rid]
        if len(kept) == len(runs):
            raise SeoError("That check isn't in the list")
        _write(kept)
    return {"ok": True}


def handle(body, llm=None) -> tuple[dict, int]:
    if not isinstance(body, dict):
        return {"error": "Send JSON"}, 400
    op = body.get("op")
    if op in ("bridge_status", "bridge_sync", "bridge_control"):
        from api import real_app_bridge
        return real_app_bridge.handle_http(op.split("_", 1)[1], {**body, "app": "openseo"})
    try:
        if op == "audit":
            out = {"ok": True, "run": _record(run_audit(body.get("url"), body.get("max_pages")))}
            from api import real_app_bridge
            m = real_app_bridge.mirror_write("openseo", "start_crawl", {"url": body.get("url"), "max_pages": body.get("max_pages") or 20})
            if m.get("synced"):
                out["real_app_sync"] = m
            return out, 200
        if op == "page":
            return {"ok": True, "run": _record(run_page(body.get("url")))}, 200
        if op == "speed":
            return {"ok": True, "run": _record(run_speed(body.get("url"), body.get("strategy")))}, 200
        if op == "ask":
            return {"ok": True, "answer": ask(body, llm)}, 200
        if op == "visibility":
            return {"ok": True, "run": _record(run_visibility(body))}, 200
        if op == "history":
            return {"runs": _read()}, 200
        if op == "forget":
            return forget(body.get("id")), 200
    except SeoError as e:
        return {"error": str(e)}, 400
    return {"error": "Unknown op"}, 400
