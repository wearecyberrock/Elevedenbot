---
title: Dembrandt
level: 2
kind: tool
status: fused
health: ok
active: true
last_seen: 2026-11-08T07:52:00Z
path: "/opt/assimilis/components/dembrandt"
uses: []
parts: []
see: ["[[Skills Library]]", "[[Assimilis Tools Menu]]"]
tags: [assimilis/system, level/2/tool, status/fused, health/ok]
---

# Dembrandt

Design system and token extractor. Converts any live website into W3C Design Tokens (DTCG), Tailwind v4 `@theme` CSS, Shadcn theme variables, and `DESIGN.md` token specifications, with built-in WCAG contrast audits and drift detection.

- **Source:** `https://github.com/wearecyberrock/dembrandt.git` (commit `90e2691`)
- **License:** MIT
- **Executable:** `/usr/local/bin/dembrandt`, `/usr/local/bin/dembrandt-mcp`
- **MCP Server:** Registered in `~/.hermes/config.yaml` (`21` tools enabled)
- **Skills:** `~/.hermes/skills/creative/dembrandt` and `~/.gemini/config/skills/dembrandt`
- **Engine:** Google Chrome headless integration (`/usr/bin/google-chrome`)
