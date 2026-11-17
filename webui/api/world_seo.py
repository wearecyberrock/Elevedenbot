"""SEO checks from the World (Open SEO · assimilated, coded in as our own code).

POST /api/world/seo {op: audit | page | speed | history | forget}

* audit: {url, max_pages?} crawls one site from that address and runs every check (CHECKS) on every page, plus the
  site checks (robots.txt, sitemap, broken links, duplicate titles and descriptions, orphan pages). It stays on that
  host, follows robots.txt, and stops at 100 pages or 40 seconds. Findings come by importance, with a health score.
* page: {url} runs the page checks on one page, with its headings, links and the words and phrases it uses most.
* speed: {url, strategy: mobile | desktop} runs Google's Lighthouse through the free PageSpeed Insights API. The
  address goes to Google. Without a key, every keyless caller shares one daily quota, which is often used up (it was on
  2026-11-17). A free key from Google in PAGESPEED_API_KEY gives this server its own; it never leaves the server.
* ask: {brand, domain?, competitors?, prompt} puts one buyer's question to the World's own model (the owner's chosen
  model, no extra key) and scores the answer: is the brand named, in what position among the names tracked, which
  sites it cites. One question per request, so a long run never waits on one connection.
* visibility: {brand, domain?, competitors?, answers: [{prompt, text}]} scores every answer again on the server and
  records the run: how often the brand is named (visibility), its share of all the tracked names (share of voice), its
  average position and how often its site is cited. The history gives the trend.
* history: the last runs (20 at most), newest first, kept in <STATE_DIR>/assimilis-seo.json. forget: {id}.

Only public addresses are fetched. The server resolves each host, refuses it if any address is private, loopback,
link-local, multicast or reserved, and connects to the address it checked, so DNS can't swap it afterwards. Every
redirect is checked the same way. One audit runs at a time.

Nothing paid is used. Keyword volumes, backlinks, rank tracking and traffic need a paid SEO data source and are not
here (docs/SWAPS-TABLE.md).

Open SEO (every-app/open-seo, MIT) and OpenSEO (duckduckdeploy/openseo, MIT) gave the idea: an audit with findings by
importance and a health score. None of their code is copied (NOTICE.md).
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
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit, urlunsplit, parse_qsl
from urllib.robotparser import RobotFileParser

UA = "AssimilisSEO/1.0 (site audit)"
MAX_BYTES = 2_000_000
TIMEOUT = 10
MAX_PAGES = 100
DEFAULT_PAGES = 30
TIME_BUDGET = 40
MAX_HISTORY = 20
MAX_LISTED = 50
PSI = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed"
ASSET = re.compile(r"\.(?:jpe?g|png|gif|webp|avif|svg|ico|bmp|pdf|zip|gz|tgz|rar|7z|mp4|m4v|mov|webm|mp3|wav|ogg|"
                   r"css|js|mjs|json|xml|rss|txt|csv|woff2?|ttf|otf|eot|exe|dmg|apk)$", re.I)

# id -> (level, what it means, how to fix). Page checks first, then the site checks.
CHECKS = {
    "unreachable": ("error", "The page couldn't be fetched", "Check that the address works and the server answers."),
    "status_4xx": ("error", "The page returns an error (4xx)", "Fix or remove the links to it, or redirect it."),
    "status_5xx": ("error", "The server fails on the page (5xx)", "Look at the server's log for this address."),
    "no_title": ("error", "No title", "Give the page a <title> that says what it is."),
    "broken_internal": ("error", "Links to pages on this site that don't work", "Fix or remove those links."),
    "canonical_broken": ("error", "Canonical address doesn't work", "Point the canonical at a page that loads."),
    "title_long": ("warning", "Title longer than 60 characters", "Search results cut it off. Shorten it."),
    "title_short": ("warning", "Title shorter than 10 characters", "Say more about the page in the title."),
    "many_titles": ("warning", "More than one title", "Keep one <title> in the page's head."),
    "dup_title": ("warning", "Same title as another page", "Give each page its own title."),
    "no_description": ("warning", "No meta description", "Add a one or two sentence summary for search results."),
    "dup_description": ("warning", "Same meta description as another page", "Write one for each page."),
    "no_h1": ("warning", "No H1 heading", "Give the page one main heading."),
    "empty_h1": ("warning", "Empty H1 heading", "Put words in the main heading."),
    "no_viewport": ("warning", "No viewport tag, so it isn't set up for phones", "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">."),
    "img_no_alt": ("warning", "Images without alt text", "Describe each image in its alt text (alt=\"\" for decoration)."),
    "mixed_content": ("warning", "Loads http:// files on an https page", "Load them over https."),
    "not_https": ("warning", "Served over http, not https", "Serve the page over https."),
    "slow": ("warning", "Took longer than 2 seconds to answer", "Cache the page or speed up the server."),
    "large": ("warning", "HTML larger than 2 MB", "Cut what the page loads inline."),
    "noindex": ("warning", "Tells search engines not to list it (noindex)", "Remove noindex if the page should be found."),
    "description_long": ("notice", "Meta description longer than 160 characters", "Search results cut it off."),
    "description_short": ("notice", "Meta description shorter than 50 characters", "Say a little more."),
    "many_h1": ("notice", "More than one H1 heading", "Keep one main heading; use H2 for the rest."),
    "no_lang": ("notice", "No language set on the page", "Add lang to <html>, for example lang=\"en\"."),
    "no_charset": ("notice", "No character set given", "Add <meta charset=\"utf-8\">."),
    "no_doctype": ("notice", "No doctype", "Start the page with <!doctype html>."),
    "no_canonical": ("notice", "No canonical address", "Add <link rel=\"canonical\"> with the page's main address."),
    "canonical_elsewhere": ("notice", "Canonical points at another site", "Check that this is meant."),
    "thin": ("notice", "Fewer than 200 words", "Say more on the page, or merge it with another."),
    "low_text_ratio": ("notice", "Less than a tenth of the HTML is text", "Cut markup and inline code."),
    "no_og": ("notice", "No Open Graph title or image, so shared links show no picture or summary", "Add og:title and og:image."),
    "no_structured_data": ("notice", "No structured data (JSON-LD)", "Describe the page with schema.org JSON-LD."),
    "meta_refresh": ("notice", "Redirects with a meta refresh", "Use a server redirect (301) instead."),
    "nofollow_page": ("notice", "Tells search engines not to follow its links (nofollow)", "Remove nofollow if they should."),
    "redirect": ("notice", "Address redirects", "Link straight to where it ends up."),
    "many_links": ("notice", "More than 300 links on the page", "Keep the links that matter."),
    "empty_anchor": ("notice", "Links with no text", "Give each link words, or an image with alt text."),
    "nofollow_internal": ("notice", "Links to this site marked nofollow", "Let search engines follow your own links."),
    "links_to_http": ("notice", "Links to http:// pages of this site", "Link to the https addresses."),
    "url_unfriendly": ("notice", "Address has capitals, underscores, many parameters or over 115 characters", "Use short lower-case addresses with hyphens."),
    "deep": ("notice", "More than 3 clicks from the start page", "Link to it from higher up."),
    "iframes": ("notice", "Uses iframes", "Search engines may not count what's inside them."),
    "blocked_robots": ("notice", "Blocked by robots.txt, so it wasn't checked", "Allow it in robots.txt if it should be found."),
    "orphan": ("notice", "In the sitemap, but no page links to it", "Link to it from a page."),
    "not_in_sitemap": ("notice", "Not in the sitemap", "Add the page to sitemap.xml."),
    "no_robots": ("notice", "No robots.txt", "Add one, with a Sitemap: line."),
    "robots_no_sitemap": ("notice", "robots.txt doesn't name the sitemap", "Add a Sitemap: line."),
    "no_sitemap": ("warning", "No sitemap.xml", "Add a sitemap listing the pages to find."),
    "sitemap_errors": ("error", "Sitemap lists addresses that don't work", "Take them out or fix them."),
    "http_open": ("warning", "The http:// address doesn't redirect to https", "Redirect http to https with a 301."),
    "no_hsts": ("notice", "No HSTS header", "Send Strict-Transport-Security on https."),
    "no_favicon": ("notice", "No favicon on the start page", "Add <link rel=\"icon\">."),
}
SITE_CHECKS = ("no_robots", "robots_no_sitemap", "no_sitemap", "sitemap_errors", "http_open", "no_hsts", "no_favicon")
LEVELS = {"error": 0, "warning": 1, "notice": 2}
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

class _Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self.titles, self._in_title = "", 0, False
        self.meta, self.canonical, self.lang = {}, None, None
        self.charset = self.doctype = self.refresh = self.favicon = False
        self.heads = {1: [], 2: [], 3: []}
        self._h, self._htext = None, []
        self.links, self._a, self._atext = [], None, []
        self.imgs = self.imgs_no_alt = self.jsonld = self.iframes = self.http_files = 0
        self._skip, self.text = 0, []

    def handle_decl(self, decl):
        if decl.lower().startswith("doctype"):
            self.doctype = True

    def handle_starttag(self, tag, attrs):
        raw = dict(attrs)
        a = {k.lower(): (v or "") for k, v in attrs}
        src = a.get("src", "")
        if tag == "html":
            self.lang = a.get("lang") or a.get("xml:lang") or None
        elif tag == "title":
            self._in_title, self.titles = True, self.titles + 1
        elif tag == "meta":
            if "charset" in a or ("charset=" in a.get("content", "").lower() and a.get("http-equiv", "").lower() == "content-type"):
                self.charset = True
            if a.get("http-equiv", "").lower() == "refresh":
                self.refresh = True
            name = (a.get("name") or a.get("property") or "").lower()
            if name:
                self.meta[name] = a.get("content", "")
        elif tag == "link":
            rel = a.get("rel", "").lower().split()
            if "canonical" in rel:
                self.canonical = a.get("href", "").strip() or None
            if "icon" in rel:
                self.favicon = True
            if "stylesheet" in rel and a.get("href", "").startswith("http://"):
                self.http_files += 1
        elif tag in ("h1", "h2", "h3"):
            self._h, self._htext = int(tag[1]), []
        elif tag == "a":
            self._a, self._atext = (a.get("href", "").strip(), a.get("rel", "").lower()), []
        elif tag == "img":
            self.imgs += 1
            if "alt" not in raw:
                self.imgs_no_alt += 1
            elif self._a is not None:
                self._atext.append(a.get("alt", ""))
        elif tag == "iframe":
            self.iframes += 1
        elif tag in ("script", "style", "noscript", "template"):
            self._skip += 1
            if tag == "script" and a.get("type", "").lower() == "application/ld+json":
                self.jsonld += 1
        if src.startswith("http://") and tag in ("img", "script", "iframe", "source", "video", "audio", "embed"):
            self.http_files += 1

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        elif tag in ("h1", "h2", "h3") and self._h:
            self.heads[self._h].append(re.sub(r"\s+", " ", "".join(self._htext)).strip())
            self._h = None
        elif tag == "a" and self._a is not None:
            self.links.append((self._a[0], self._a[1], re.sub(r"\s+", " ", "".join(self._atext)).strip()))
            self._a = None
        elif tag in ("script", "style", "noscript", "template"):
            self._skip = max(0, self._skip - 1)

    def handle_data(self, data):
        if self._skip:
            return
        if self._in_title:
            self.title += data
            return
        self.text.append(data)
        if self._h:
            self._htext.append(data)
        if self._a is not None:
            self._atext.append(data)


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


def read_page(res: dict) -> dict:
    """The facts the checks need from one fetched HTML page."""
    html = _decode(res)
    p = _Page()
    try:
        p.feed(html)
        p.close()
    except Exception:   # a page the parser can't finish: keep what it read
        pass
    words = _words(" ".join(p.text))
    text_chars = len(re.sub(r"\s+", " ", " ".join(p.text)).strip())
    robots = (p.meta.get("robots", "") + "," + res["headers"].get("x-robots-tag", "")).lower()
    return {"title": re.sub(r"\s+", " ", p.title).strip(), "titles": p.titles, "description": p.meta.get("description"),
            "canonical": p.canonical, "lang": p.lang, "charset": p.charset or "charset=" in res["headers"].get("content-type", "").lower(),
            "doctype": p.doctype, "refresh": p.refresh, "favicon": p.favicon, "viewport": "viewport" in p.meta,
            "og": bool(p.meta.get("og:title") and p.meta.get("og:image")), "noindex": "noindex" in robots,
            "nofollow": "nofollow" in robots, "h1": p.heads[1], "h2": p.heads[2], "h3": p.heads[3], "links": p.links,
            "imgs": p.imgs, "imgs_no_alt": p.imgs_no_alt, "jsonld": p.jsonld, "iframes": p.iframes,
            "http_files": p.http_files, "words": words, "text_ratio": text_chars / max(1, len(html))}


def _unfriendly(url: str) -> bool:
    u = urlsplit(url)
    return (len(url) > 115 or "_" in u.path or u.path != u.path.lower() or len(parse_qsl(u.query)) > 2)


def page_checks(url: str, res: dict, info: dict | None) -> list:
    """The check ids one page fails. info is None for a page that isn't HTML."""
    out = []
    s = res["status"]
    if 300 <= s < 400:
        return ["redirect"]
    if 400 <= s < 500:
        return ["status_4xx"]
    if s >= 500:
        return ["status_5xx"]
    if urlsplit(url).scheme == "http":
        out.append("not_https")
    if res["ms"] > 2000:
        out.append("slow")
    if res.get("truncated"):
        out.append("large")
    if _unfriendly(url):
        out.append("url_unfriendly")
    if info is None:
        return out
    t, d = info["title"], info["description"]
    if not t:
        out.append("no_title")
    elif len(t) > 60:
        out.append("title_long")
    elif len(t) < 10:
        out.append("title_short")
    if info["titles"] > 1:
        out.append("many_titles")
    if d is None or not d.strip():
        out.append("no_description")
    elif len(d.strip()) > 160:
        out.append("description_long")
    elif len(d.strip()) < 50:
        out.append("description_short")
    if not info["h1"]:
        out.append("no_h1")
    else:
        if not any(info["h1"]):
            out.append("empty_h1")
        if len(info["h1"]) > 1:
            out.append("many_h1")
    for cond, cid in ((not info["viewport"], "no_viewport"), (info["imgs_no_alt"] > 0, "img_no_alt"),
                      (info["http_files"] > 0 and urlsplit(url).scheme == "https", "mixed_content"),
                      (info["noindex"], "noindex"), (info["nofollow"], "nofollow_page"), (not info["lang"], "no_lang"),
                      (not info["charset"], "no_charset"), (not info["doctype"], "no_doctype"),
                      (not info["canonical"], "no_canonical"), (len(info["words"]) < 200, "thin"),
                      (info["text_ratio"] < 0.1, "low_text_ratio"), (not info["og"], "no_og"),
                      (not info["jsonld"], "no_structured_data"), (info["refresh"], "meta_refresh"),
                      (len(info["links"]) > 300, "many_links"), (info["iframes"] > 0, "iframes"),
                      (any(not txt for href, _, txt in info["links"] if href and not href.startswith("#")), "empty_anchor")):
        if cond:
            out.append(cid)
    if info["canonical"]:
        ch = urlsplit(urljoin(url, info["canonical"])).hostname
        if ch and ch != urlsplit(url).hostname:
            out.append("canonical_elsewhere")
    return out


def _internal(base: str, href: str, host: str):
    if not href or href.startswith(("#", "mailto:", "tel:", "javascript:", "data:", "sms:")):
        return None
    try:
        u = urlsplit(urljoin(base, href))
    except ValueError:
        return None
    if u.scheme not in ("http", "https") or u.hostname != host:
        return None
    return urlunsplit((u.scheme, u.netloc.lower(), u.path or "/", u.query, ""))


def _same_page(url: str) -> str:   # http and https of one address count as one page for links and the sitemap
    u = urlsplit(url)
    return urlunsplit(("", u.netloc, u.path or "/", u.query, ""))


# --- The site audit ----------------------------------------------------------------------------------------------

def _sitemap_urls(text: str) -> tuple[list, list]:
    locs = [m.strip() for m in re.findall(r"<loc>\s*([^<]+?)\s*</loc>", text, re.I)]
    return (locs, []) if "<sitemapindex" not in text.lower() else ([], locs)


def run_audit(url, max_pages=None) -> dict:
    start = _normal(url)
    try:
        n = max(1, min(MAX_PAGES, int(max_pages or DEFAULT_PAGES)))
    except (TypeError, ValueError):
        n = DEFAULT_PAGES
    if not _audit.acquire(blocking=False):
        raise SeoError("An audit is running already. Wait for it to finish.")
    try:
        return _audit_site(start, n)
    finally:
        _audit.release()


def _audit_site(start: str, n: int) -> dict:
    t0 = time.time()
    first = fetch(start, follow=5)
    base = first["url"]
    bu = urlsplit(base)
    host, root = bu.hostname, f"{bu.scheme}://{bu.netloc}"
    site, notes = [], []

    rp, robots_sitemaps = None, []
    try:
        rr = fetch(root + "/robots.txt", follow=3, accept="text/plain,*/*")
        if rr["status"] == 200 and not _is_html(rr):
            rp = RobotFileParser()
            rp.parse(_decode(rr).splitlines())
            robots_sitemaps = list(rp.site_maps() or [])
    except SeoError:
        pass
    if rp is None:
        site.append("no_robots")
    elif not robots_sitemaps:
        site.append("robots_no_sitemap")

    sitemap = []
    for sm in (robots_sitemaps or [root + "/sitemap.xml"])[:3]:
        try:
            r = fetch(urljoin(root, sm), follow=3, max_bytes=5_000_000, accept="application/xml,text/xml,*/*")
        except SeoError:
            continue
        if r["status"] != 200:
            continue
        locs, children = _sitemap_urls(_decode(r))
        for child in children[:3]:
            try:
                cr = fetch(child, follow=3, max_bytes=5_000_000, accept="application/xml,text/xml,*/*")
                if cr["status"] == 200:
                    locs += _sitemap_urls(_decode(cr))[0]
            except SeoError:
                continue
        sitemap += locs
    sitemap = [u for u in dict.fromkeys(_internal(base, s, host) for s in sitemap[:2000]) if u]
    if not sitemap:
        site.append("no_sitemap")

    if bu.scheme == "https":
        if "strict-transport-security" not in first["headers"]:
            site.append("no_hsts")
        try:
            plain = fetch(f"http://{bu.netloc}{bu.path or '/'}", follow=0)
            if plain["status"] < 300:
                site.append("http_open")
        except SeoError:
            pass

    pages, depth, inlinks, blocked = {}, {base: 0}, Counter(), []
    queue, later, seen = [base], list(sitemap), {base}

    def allowed(u):
        return rp is None or rp.can_fetch(UA, u)

    def take():
        batch = []
        while (queue or later) and len(batch) < 4 and len(pages) + len(batch) < n:
            u = queue.pop(0) if queue else later.pop(0)
            if u in pages or u in batch:
                continue
            if not allowed(u):
                blocked.append(u)
                continue
            batch.append(u)
        return batch

    def one(u):
        if u == base:
            return u, first
        try:
            return u, fetch(u, follow=0)
        except (SeoError, ValueError) as e:
            return u, {"url": u, "status": 0, "headers": {}, "body": b"", "ms": 0, "redirects": [], "error": str(e)}

    with ThreadPoolExecutor(max_workers=4) as pool:
        while time.time() - t0 < TIME_BUDGET and len(pages) < n:
            batch = take()
            if not batch:
                break
            for u, res in pool.map(one, batch):
                info = read_page(res) if res["status"] == 200 and _is_html(res) else None
                pages[u] = {"res": res, "info": info}
                d = depth.get(u)
                targets = []
                if info:
                    targets = [t for t in (_internal(u, h, host) for h, _, _ in info["links"]) if t]
                elif 300 <= res["status"] < 400 and res["headers"].get("location"):
                    t = _internal(u, res["headers"]["location"], host)
                    targets = [t] if t else []
                for t in targets:
                    inlinks[_same_page(t)] += 1
                    if d is not None and (t not in depth or depth[t] > d + 1):
                        depth[t] = d + 1
                    if t not in seen and not ASSET.search(urlsplit(t).path):
                        seen.add(t)
                        queue.append(t)
    left = [u for u in queue + later if u not in pages and allowed(u)]
    stopped = "time" if time.time() - t0 >= TIME_BUDGET and left else ("pages" if left else "")
    if not pages:
        raise SeoError("robots.txt blocks the start page, so nothing was checked")
    sm_set = {_same_page(s) for s in sitemap}

    found = {cid: [] for cid in CHECKS}
    for u, p in pages.items():
        res, info = p["res"], p["info"]
        if res["status"] == 0:
            ids = ["unreachable"]
        else:
            ids = page_checks(u, res, info)
        if (depth.get(u) or 0) > 3:
            ids.append("deep")
        if info:
            for h, rel, _ in info["links"]:
                t = _internal(u, h, host)
                if not t:
                    continue
                tp = pages.get(t)
                if tp and (tp["res"]["status"] >= 400 or tp["res"]["status"] == 0):
                    ids.append("broken_internal")
                if "nofollow" in rel:
                    ids.append("nofollow_internal")
                if urlsplit(u).scheme == "https" and urlsplit(t).scheme == "http":
                    ids.append("links_to_http")
            if info["canonical"]:
                c = _internal(u, info["canonical"], host)
                cp = pages.get(c) if c else None
                if cp and (cp["res"]["status"] >= 400 or cp["res"]["status"] == 0):
                    ids.append("canonical_broken")
        if res["status"] == 200 and info and sitemap:
            if _same_page(u) not in sm_set:
                ids.append("not_in_sitemap")
            elif u != base and not inlinks[_same_page(u)]:
                ids.append("orphan")
        p["ids"] = list(dict.fromkeys(ids))
        for cid in p["ids"]:
            found[cid].append(u)

    for field, cid in (("title", "dup_title"), ("description", "dup_description")):
        groups = {}
        for u, p in pages.items():
            info = p.get("info")
            v = (info or {}).get(field)
            if v and v.strip():
                groups.setdefault(v.strip().lower(), []).append(u)
        for urls in groups.values():
            if len(urls) > 1:
                for u in urls:
                    found[cid].append(u)
                    pages[u]["ids"].append(cid)
    bad_sitemap = [s for s in sitemap if s in pages and (pages[s]["res"]["status"] >= 400 or pages[s]["res"]["status"] == 0)]
    if bad_sitemap:
        site.append("sitemap_errors")
        found["sitemap_errors"] = bad_sitemap
    first_info = pages.get(base, {}).get("info")
    if first_info is not None and not first_info["favicon"]:
        site.append("no_favicon")
    found["blocked_robots"] = list(dict.fromkeys(blocked))
    for cid in site:
        if not found[cid]:
            found[cid] = [root + "/"]

    checked = list(pages)
    scores = []
    for u in checked:
        lv = Counter(CHECKS[c][0] for c in pages[u]["ids"])
        scores.append(max(0, 100 - 15 * lv["error"] - 5 * lv["warning"] - lv["notice"]))
    site_lv = Counter(CHECKS[c][0] for c in set(site))
    health = max(0, min(100, round(sum(scores) / max(1, len(scores))) - 10 * site_lv["error"] - 3 * site_lv["warning"]))
    findings = [{"id": cid, "level": CHECKS[cid][0], "label": CHECKS[cid][1], "fix": CHECKS[cid][2],
                 "count": len(dict.fromkeys(urls)), "pages": list(dict.fromkeys(urls))[:MAX_LISTED]}
                for cid, urls in found.items() if urls]
    findings.sort(key=lambda f: (LEVELS[f["level"]], -f["count"], f["id"]))
    totals = Counter()
    for f in findings:
        totals[f["level"]] += f["count"]
    listed = [{"url": u, "status": pages[u]["res"]["status"], "ms": pages[u]["res"]["ms"],
               "title": (pages[u].get("info") or {}).get("title", ""), "issues": len(pages[u]["ids"])} for u in checked]
    return {"kind": "audit", "url": base, "health": health, "pages": len(checked), "errors": totals["error"],
            "warnings": totals["warning"], "notices": totals["notice"], "findings": findings,
            "checked": listed[:MAX_PAGES], "sitemap": len(sitemap), "robots": rp is not None, "stopped": stopped,
            "ms": int((time.time() - t0) * 1000)}


# --- One page ----------------------------------------------------------------------------------------------------

def run_page(url) -> dict:
    target = _normal(url)
    if not _quick.acquire(blocking=False):
        raise SeoError("Three checks are going already. Wait for one to finish.")
    try:
        res = fetch(target, follow=5)
    finally:
        _quick.release()
    info = read_page(res) if res["status"] == 200 and _is_html(res) else None
    ids = page_checks(res["url"], res, info)
    if res["redirects"]:
        ids.insert(0, "redirect")
    issues = [{"id": c, "level": CHECKS[c][0], "label": CHECKS[c][1], "fix": CHECKS[c][2]} for c in dict.fromkeys(ids)]
    issues.sort(key=lambda f: LEVELS[f["level"]])
    out = {"kind": "page", "url": res["url"], "status": res["status"], "ms": res["ms"], "bytes": len(res["body"]),
           "redirects": res["redirects"], "issues": issues}
    if info:
        host = urlsplit(res["url"]).hostname
        inside = [h for h, _, _ in info["links"] if _internal(res["url"], h, host)]
        words = [w for w in info["words"] if w not in STOP and len(w) > 2]
        pairs = [f"{a} {b}" for a, b in zip(info["words"], info["words"][1:]) if a not in STOP and b not in STOP and len(a) > 2 and len(b) > 2]
        total = max(1, len(info["words"]))
        out.update({"title": info["title"], "description": info["description"] or "", "canonical": info["canonical"] or "",
                    "lang": info["lang"] or "", "h1": info["h1"][:5], "h2": info["h2"][:20], "h3": info["h3"][:20],
                    "words": len(info["words"]), "links": {"internal": len(inside), "external": len(info["links"]) - len(inside)},
                    "images": info["imgs"], "images_no_alt": info["imgs_no_alt"],
                    "top_words": [{"word": w, "count": c, "pct": round(100 * c / total, 1)} for w, c in Counter(words).most_common(15)],
                    "top_phrases": [{"phrase": w, "count": c} for w, c in Counter(pairs).most_common(10) if c > 1]})
    return out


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
        w = weight.get(aid, 0)
        sev = "high" if sc < 0.5 and w > 0 else ("medium" if w > 0 or sc < 0.5 else "low")
        failed.append({"id": aid, "title": _plain(a.get("title")), "severity": sev, "score": round(sc * 100),
                       "value": str(a.get("displayValue") or "")[:80], "weight": w, "how": _plain(a.get("description"))})
    failed.sort(key=lambda f: ({"high": 0, "medium": 1, "low": 2}[f["severity"]], -f["weight"], f["score"]))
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
    try:
        if op == "audit":
            return {"ok": True, "run": _record(run_audit(body.get("url"), body.get("max_pages")))}, 200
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
