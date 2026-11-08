---
title: Agent Reach
level: 2
kind: tool
status: fused
health: ok
active: true
last_seen: 2026-11-08T07:51:00Z
path: "/opt/assimilis/components/agent-reach"
uses: []
parts: []
see: ["[[Skills Library]]", "[[Wha Gwan Link Engine]]"]
tags: [assimilis/system, level/2/tool, status/fused, health/ok]
---

# Agent Reach

Multi-platform read-only web and social reader tool organelle. Allows Assimilis to search and read content from GitHub, YouTube (transcripts/metadata), Reddit, Twitter/X, Bilibili, Xiaohongshu, LinkedIn, and RSS/podcasts.

- **Source:** `https://github.com/wearecyberrock/Agent-Reach.git` (commit `c70ae6d`)
- **License:** MIT
- **Isolation:** Dedicated virtual environment `/opt/assimilis/components/agent-reach/.venv`
- **CLI Wrapper:** `/usr/local/bin/agent-reach`
- **Skills:** `~/.hermes/skills/web/agent-reach` and `~/.gemini/config/skills/agent-reach`
- **Safety Boundary:** Read-only operations only. Never executes automated logins, never asks for passwords, never bypasses CAPTCHAs.
