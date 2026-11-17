"""Pages and sitemaps for OpenSEO's crawler, read with Python's own parsers (copy-first, 2026-11-17).

OpenSEO's crawler (components/openseo/packages/crawler, MIT) runs unchanged in Node. It reads pages with cheerio and
sitemaps with fast-xml-parser, two npm packages with about twenty more beneath them, and installing npm packages on this
Mac isn't approved. So shims/cheerio.mjs and shims/fast-xml-parser.mjs stand in for the parts the crawler calls, and both
get their tree from this script, once per page or sitemap:

  python3 -I -S dom.py html < page.html     -> {"type": "root", "children": [...]}, the shape cheerio's DOM has
  python3 -I -S dom.py xml  < sitemap.xml   -> what fast-xml-parser returns with ignoreAttributes, removeNSPrefix and
                                               parseTagValue: the root tag, child tags by name, a list where one repeats

HTML: html.parser does the reading (entities, attributes, raw text in script, style, title and textarea). This file
builds the tree the way an HTML5 parser does in the cases the crawler's checks can see: html, head and body are always
there; head elements before any content go in head; <p>, <li>, <dt>, <dd>, <option>, table rows and cells close the
open one before them; <noscript> is raw text, as it is for cheerio with scripting on. It is not a full HTML5 tree
builder (no foster parenting or adoption agency), and nesting deeper than MAX_DEPTH is flattened.
"""

from __future__ import annotations

import json
import re
import sys
from html.parser import HTMLParser

VOID = {"area", "base", "basefont", "bgsound", "br", "col", "embed", "frame", "hr", "img", "input", "keygen", "link",
        "meta", "param", "source", "track", "wbr"}
HEAD = {"base", "basefont", "bgsound", "link", "meta", "noframes", "noscript", "script", "style", "template", "title"}
CLOSES_P = {"address", "article", "aside", "blockquote", "center", "details", "dialog", "dir", "div", "dl", "fieldset",
            "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "hr",
            "listing", "main", "menu", "nav", "ol", "p", "plaintext", "pre", "section", "summary", "table", "ul", "xmp"}
SCOPE = {"applet", "body", "button", "caption", "html", "marquee", "object", "table", "td", "template", "th"}
CLOSED_BY = {   # a start tag -> the open elements it closes, and the elements that stop the search
    "li": ({"li"}, SCOPE | {"ol", "ul"}),
    "dt": ({"dd", "dt"}, SCOPE | {"dl"}),
    "dd": ({"dd", "dt"}, SCOPE | {"dl"}),
    "option": ({"option"}, SCOPE | {"select", "datalist"}),
    "optgroup": ({"option", "optgroup"}, SCOPE | {"select"}),
    "tr": ({"td", "th", "tr"}, {"table", "tbody", "thead", "tfoot", "html", "template"}),
    "td": ({"td", "th"}, {"tr", "table", "html", "template"}),
    "th": ({"td", "th"}, {"tr", "table", "html", "template"}),
    "a": ({"a"}, {"html", "template"}),
}
HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
FOREIGN = {"svg", "math"}
MAX_DEPTH = 200


def _el(name: str, attrs) -> dict:
    attribs: dict = {}
    for key, value in attrs:
        if key not in attribs:   # the first of a repeated attribute wins
            attribs[key] = "" if value is None else value
    return {"type": "tag", "name": name, "attribs": attribs, "children": []}


class Tree(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.html = _el("html", [])
        self.head = _el("head", [])
        self.html["children"].append(self.head)
        self.body = None
        self.stack = [self.html, self.head]

    # where things go
    def _open_body(self) -> None:
        if self.body is None:
            self.body = _el("body", [])
            self.html["children"].append(self.body)
        self.stack = [self.html, self.body]

    def _in_head(self) -> bool:
        return self.body is None

    def _merge(self, el: dict, attrs) -> None:
        for key, value in attrs:
            el["attribs"].setdefault(key, "" if value is None else value)

    def _close(self, names: set, stop: set) -> None:
        for i in range(len(self.stack) - 1, 1, -1):
            name = self.stack[i]["name"]
            if name in names:
                del self.stack[i:]
                return
            if name in stop:
                return

    def _foreign(self) -> bool:
        return any(el["name"] in FOREIGN for el in self.stack)

    def _append(self, el: dict, push: bool) -> None:
        self.stack[-1]["children"].append(el)
        if push and len(self.stack) < MAX_DEPTH:
            self.stack.append(el)

    def _start(self, tag: str, attrs, self_closed: bool) -> None:
        if tag == "html":
            self._merge(self.html, attrs)
            return
        if tag == "head":
            if self._in_head():
                self._merge(self.head, attrs)
            return
        if tag == "body":
            self._open_body()
            self._merge(self.body, attrs)
            return
        if self._in_head():
            # Inside a head element with content (a <template>), everything goes in it. Otherwise head elements go
            # in head, and anything else starts the body.
            if len(self.stack) > 2 or tag in HEAD:
                self._append(_el(tag, attrs), tag not in VOID and not self_closed)
                if tag == "noscript":
                    self.set_cdata_mode("noscript")
                return
            self._open_body()
        if not self._foreign():
            if tag == "p" or tag in CLOSES_P:
                self._close({"p"}, SCOPE)
            if tag in CLOSED_BY:
                names, stop = CLOSED_BY[tag]
                self._close(names, stop)
            if tag in HEADINGS and self.stack[-1]["name"] in HEADINGS:
                self.stack.pop()
        el = _el(tag, attrs)
        foreign_close = self_closed and (self._foreign() or tag in FOREIGN)
        self._append(el, tag not in VOID and not foreign_close)
        if tag == "noscript":
            self.set_cdata_mode("noscript")
        elif tag == "plaintext":
            self.set_cdata_mode("plaintext")

    def handle_starttag(self, tag, attrs):
        self._start(tag, attrs, False)

    def handle_startendtag(self, tag, attrs):
        self._start(tag, attrs, True)

    def handle_endtag(self, tag):
        if tag in VOID or tag in ("html", "body"):
            return
        if tag == "head":
            if self._in_head():
                self.stack = [self.html, self.head]
            return
        for i in range(len(self.stack) - 1, 1, -1):
            if self.stack[i]["name"] == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        if not data:
            return
        if self._in_head() and len(self.stack) == 2:
            if not data.strip():
                return
            self._open_body()
        kids = self.stack[-1]["children"]
        if kids and kids[-1]["type"] == "text":
            kids[-1]["data"] += data
        else:
            kids.append({"type": "text", "data": data})

    def finish(self) -> dict:
        try:
            self.close()
        except Exception:   # html.parser rarely raises; a page is read as far as it goes
            pass
        if self.body is None:
            self.body = _el("body", [])
            self.html["children"].append(self.body)
        return {"type": "root", "children": [self.html]}


def html_tree(text: str) -> dict:
    tree = Tree()
    try:
        tree.feed(text)
    except Exception:
        pass
    return tree.finish()


# --- Sitemaps ----------------------------------------------------------------------------------------------------

def _local(tag: str) -> str:
    tag = tag.rsplit("}", 1)[-1]   # {namespace}name -> name
    return tag.split(":", 1)[-1]


def _value(el):
    kids = list(el)
    text = (el.text or "").strip()
    if not kids:
        return text
    grouped: dict = {}
    for kid in kids:
        grouped.setdefault(_local(kid.tag), []).append(_value(kid))
    out = {name: values[0] if len(values) == 1 else values for name, values in grouped.items()}
    if text:
        out["#text"] = text
    return out


def xml_doc(text: str) -> dict:
    import xml.etree.ElementTree as ET
    if re.search(r"<!ENTITY", text, re.I):   # a sitemap never needs one; entity expansion is how XML bombs work
        raise ValueError("XML with entity declarations is not read")
    root = ET.fromstring(text)
    return {_local(root.tag): _value(root)}


def main(argv) -> int:
    mode = argv[1] if len(argv) > 1 else "html"
    text = sys.stdin.buffer.read().decode("utf-8", "replace")
    try:
        doc = html_tree(text) if mode == "html" else xml_doc(text)
    except Exception as exc:
        sys.stderr.write(f"{type(exc).__name__}: {exc}\n")
        return 1
    sys.stdout.buffer.write(json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    return 0


if __name__ == "__main__":
    sys.setrecursionlimit(5000)
    sys.exit(main(sys.argv))
