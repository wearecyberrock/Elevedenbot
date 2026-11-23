---
title: Owner Agent Bridge
level: 1
kind: service
status: live
health: unknown
active: false
last_seen: null
path: "controlplane/owner_agent.py"
uses: ["[[Hermes Agent]]"]
parts: []
see: ["[[Account Service]]"]
tags: [assimilis/system, level/1/service, status/live, health/unknown]
---

# Owner Agent Bridge

Runs the owner's own agents (Hermes, then agy, then Claude Code) for the owner's WhatsApp self-chat and approved requests.

**Uses:** [[Hermes Agent]]  
**See also:** [[Account Service]]  

Where: `controlplane/owner_agent.py`. Health and activity are written by the system mirror (see [[Assimilis Memory]]).
