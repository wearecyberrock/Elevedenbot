---
title: AssimilisParallel
level: 1
kind: service
status: live
health: unknown
active: false
last_seen: null
path: "controlplane/assimilis_parallel.py"
uses: ["[[Hermes Agent]]"]
parts: []
see: ["[[Account Service]]"]
tags: [assimilis/system, level/1/service, status/live, health/unknown]
---

# AssimilisParallel

Runs each client workspace's own Assimilis agent in a jail, with that workspace's keys only.

**Uses:** [[Hermes Agent]]  
**See also:** [[Account Service]]  

Where: `controlplane/assimilis_parallel.py`. Health and activity are written by the system mirror (see [[Assimilis Memory]]).
