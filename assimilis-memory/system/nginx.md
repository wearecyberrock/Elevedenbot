---
title: nginx
level: 1
kind: service
status: live
health: unknown
active: false
last_seen: null
path: "webui/deployment/assimilis-nginx-site.conf"
uses: ["[[Assimilis WebUI service]]", "[[Owner Gate]]", "[[Account Service]]", "[[ElevEden Legacy]]"]
parts: []
see: []
tags: [assimilis/system, level/1/service, status/live, health/unknown]
---

# nginx

The front door at elevedenbot.tech: TLS, strict security headers, and routing to each service.

**Uses:** [[Assimilis WebUI service]], [[Owner Gate]], [[Account Service]], [[ElevEden Legacy]]  

Where: `webui/deployment/assimilis-nginx-site.conf`. Health and activity are written by the system mirror (see [[Assimilis Memory]]).
