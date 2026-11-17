"""OpenSEO's own crawler and Lighthouse rules, for the World's SEO card (copy-first, 2026-11-17).

The original is copied into components/openseo/ (duckduckdeploy/openseo, MIT, commit 12b525400539; NOTICE.md).

* crawl(options) runs OpenSEO's crawler itself: webui/scripts/gen_openseo.mjs makes crawler/*.mjs from its TypeScript
  (types erased, nothing else changed but one constructor form) and run.mjs calls its crawlSite in Node. Its fetching,
  SSRF guard, robots.txt and sitemap reading, page extraction, the 117 issue types with their words, the health score,
  the link graph and the AI discoverability score are all OpenSEO's code. Two of its npm packages have stand-ins
  (shims/cheerio.mjs, shims/fast-xml-parser.mjs over dom.py, Python's own parsers); robots-parser is the original
  (vendor/robots-parser, MIT). OpenSEO's own 115 tests pass against this build (tests/test_world_seo.py runs them).
* lighthouse_severity and sort_lighthouse_audits are a line-for-line port of packages/shared/src/lighthouse.ts; the
  tests run the original next to the port.

Node is needed on the server for the crawl (world_engine needs it too). OpenSEO asks for Node 26 or later; it was run
here on Node 26, and older versions are untested. Without Node the audit and page checks say so; Lighthouse doesn't need
it. The child gets only PATH, HOME, the locale and the time zone from this process's environment, so no key reaches it.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUN = HERE / "run.mjs"
GENERATED = json.loads((HERE / "GENERATED.json").read_text(encoding="utf-8"))
SOURCE = GENERATED["source"]
KEEP_ENV = ("PATH", "HOME", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "TMPDIR", "SYSTEMROOT")


class OpenSeoError(Exception):
    pass


def node_path() -> str | None:
    return os.environ.get("OPENSEO_NODE") or shutil.which("node")


def crawl(options: dict, timeout: float) -> dict:
    """crawlSite(options) in Node: {summary, issues, pages, resources, catalog, categories}. Raises OpenSeoError."""
    node = node_path()
    if not node:
        raise OpenSeoError("The site audit runs OpenSEO's crawler in Node, and Node isn't installed on this server.")
    env = {k: os.environ[k] for k in KEEP_ENV if k in os.environ}
    env["OPENSEO_PYTHON"] = sys.executable
    try:
        done = subprocess.run([node, str(RUN)], input=json.dumps(options), capture_output=True, text=True,
                              timeout=timeout, env=env, cwd=str(HERE))
    except subprocess.TimeoutExpired:
        raise OpenSeoError("The crawler took too long and was stopped.") from None
    try:
        out = json.loads(done.stdout or "")
    except ValueError:
        last = (done.stderr or "").strip().splitlines()[-1:] or ["no output"]
        raise OpenSeoError("The crawler stopped with an error: " + last[0][:300]) from None
    if not out.get("ok"):
        raise OpenSeoError(out.get("error") or "The crawler refused that address.")
    return out


# --- packages/shared/src/lighthouse.ts ---------------------------------------------------------------------------

KB = 1024
RANK = {"critical": 0, "warning": 1, "info": 2}


def _unit_score(score: float) -> float:
    """Lighthouse scores come as 0–1; accept 0–100 too so a change of scale does not flip every grade."""
    return score / 100 if score > 1 else score


def lighthouse_severity(audit: dict) -> str:
    """How serious a failed Lighthouse audit is:
    - critical: saves 300 ms or more, or 150 KB or more, or scores under 0.5
    - warning: saves 100 ms or more, or 50 KB or more, or scores under 0.9
    - info: anything else
    """
    ms = audit.get("savingsMs")
    ms = 0 if ms is None else ms
    size = audit.get("savingsBytes")
    size = 0 if size is None else size
    score = _unit_score(audit["score"])
    if ms >= 300 or size >= 150 * KB or score < 0.5:
        return "critical"
    if ms >= 100 or size >= 50 * KB or score < 0.9:
        return "warning"
    return "info"


def sort_lighthouse_audits(audits: list) -> list:
    """Most serious first; within a severity, the biggest saving, then the lowest score."""
    rows = [dict(a, severity=lighthouse_severity(a)) for a in audits]
    rows.sort(key=lambda a: (RANK[a["severity"]], -(a.get("savingsMs") or 0), -(a.get("savingsBytes") or 0),
                             _unit_score(a["score"])))
    return rows
