---
name: chappa-defensive-triage
description: >-
  Use when running Chappa Super OSINT or defense scans (God's Red Eye, defense guard, nmap, exiftool). Scope first, scan second, report with evidence.
owner: antigravity
---

# Chappa defensive triage

1. **Scope:** write down the target and who authorised the scan (own systems, a client with written permission, or public data in a lawful investigation). No authorisation, no scan.
2. Start with the least intrusive tool: `scan_auto`, then `scan_domain`, `scan_ip`, `scan_email` or `scan_person` as the target needs. Use `nmap` and `defense_guard` only on systems in scope.
3. Record each finding with source, time and confidence. Mark unverified matches as unverified.
4. Report: findings by severity, evidence, recommended fix, and what was not checked.
5. Keep results in the case record. Do not copy personal data into chat, git or logs.

## Never
Scan third-party systems you are not authorised to test, or present a guess as a fact.
