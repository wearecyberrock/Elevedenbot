---
title: Account Service
level: 1
kind: service
status: live
health: unknown
active: false
last_seen: null
path: "controlplane/ (port 8793)"
uses: ["[[Wha Gwan]]", "[[HES]]"]
parts: ["[[Wha Gwan Link Engine]]", "[[Owner Agent Bridge]]", "[[AssimilisParallel]]"]
see: ["[[nginx]]"]
tags: [assimilis/system, level/1/service, status/live, health/unknown]
---

# Account Service

assimilis-accounts.service: logins, roles, invitations and every /assimilis-api route. Sandboxed: it can never call out to the internet.

**Uses:** [[Wha Gwan]], [[HES]]  
**Parts:** [[Wha Gwan Link Engine]], [[Owner Agent Bridge]], [[AssimilisParallel]]  
**See also:** [[nginx]]  

Where: `controlplane/ (port 8793)`. Health and activity are written by the system mirror (see [[Assimilis Memory]]).
