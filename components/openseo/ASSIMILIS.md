# OpenSEO in Assimilis

This folder is OpenSEO (https://github.com/duckduckdeploy/openseo, MIT, `LICENSE`), copied in on 2026-11-17 at commit
`12b525400539f980668d088ff7154236a2376e88` (`SOURCE.json` says what was left out and why). Nothing here was changed.
Nothing in it is built, installed or run on the server as it is: no `pnpm install`, no Docker.

## What runs, and where

| Original | Runs as | Called from |
|---|---|---|
| `packages/crawler/src/*.ts` (crawl, fetch, ssrf, robots, extract, analyse, catalog, graph, ai, url, pace, site) | `webui/api/openseo/crawler/*.mjs`, made by `webui/scripts/gen_openseo.mjs` (types erased, two constructors' parameter properties written out, imports pointed at the files there). Don't edit them: change this folder or the script and run it again | `webui/api/openseo/run.mjs` → `webui/api/openseo/__init__.py` (`crawl`) → `webui/api/world_seo.py` (`run_audit`, `run_page`) |
| `packages/shared/src/lighthouse.ts` | `webui/api/openseo/shared/lighthouse.mjs` (generated), and ported line for line to Python (`lighthouse_severity`, `sort_lighthouse_audits` in `webui/api/openseo/__init__.py`) | `world_seo.py` (`run_speed`) |
| `robots-parser` (npm, 3.0.1, MIT) | the original files, unchanged, in `webui/api/openseo/vendor/robots-parser/` | the crawler's `robots.mjs` |
| `cheerio`, `fast-xml-parser` (npm) | stand-ins of our own, `webui/api/openseo/shims/`, over Python's own HTML and XML parsers (`webui/api/openseo/dom.py`). They cover what the crawler calls and refuse anything else out loud | the crawler's `extract.mjs`, `robots.mjs` |
| `packages/*/src/*.test.ts` | run with `node --test` after `gen_openseo.mjs --tests DIR`; `webui/scripts/openseo_vitest.mjs` stands in for vitest. All 115 pass | `webui/tests/test_world_seo.py` |

Installing npm packages isn't approved on this Mac, so the two parsing packages have stand-ins instead of the real
ones; with the real ones the generated files would need only their two import lines changed.

## What doesn't run

* `apps/api`, `apps/app`, `apps/web`: OpenSEO's own server, app and site (Next.js, Fastify, Postgres).
* `packages/yepapi` and the keyword, rank, backlink, SERP and local routes: they need a paid YepAPI key.
* `plugins/openseo` (seven skills and `.mcp.json`): they talk to an OpenSEO server (`api.openseo.gg` or your own),
  which needs its key.

## Updating

1. Copy the new upstream over this folder (keep `SOURCE.json` and this file; update `SOURCE.json`).
2. `node webui/scripts/gen_openseo.mjs` writes the crawler again. `--check` says whether it is current.
3. `cd webui && .venv/bin/python -m pytest tests/test_world_seo.py -q` runs the World's checks and OpenSEO's own tests.
