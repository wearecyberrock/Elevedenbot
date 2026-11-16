---
name: dc-episode-pilot
description: Report where Darnell's pilot episode stands.
version: 0.1.0
author: Darnell Dallas (darnelldallas), Hermes Agent
license: Proprietary (Darnell Dallas; see agent-os plans/OWNERSHIP.md)
metadata:
  hermes:
    tags: [video, daily-critic, pilot, status]
    category: media
    related_skills: [assimilis-world]
---
# Daily Critic Episode Pilot Skill

Phase J runs one real Daily Critic episode through Assimilis (`docs/PILOT-ONE-EPISODE.md`). All the work runs on
Darnell's Mac through the episode bridge; this server keeps the episode record and the measurements. This skill
only reads: it never makes Darnell's decisions and never sends jobs.

## When to Use
- Someone asks where the episode is, what it is waiting for, or how the pilot did.
- The owner asks for the pilot's numbers (hands-on minutes, revisions, cost, the comparisons).

## Prerequisites
- The World server is running on this machine (`/api/episode-pilot`).
- `controlplane/episode_pilot_cli.py` (talks to it with the owner header, like `device_link_cli.py`).

## How to Run
Use `terminal` to run:
```bash
python3 /opt/assimilis/controlplane/episode_pilot_cli.py list
```
```bash
python3 /opt/assimilis/controlplane/episode_pilot_cli.py status <episode id>
```
```bash
python3 /opt/assimilis/controlplane/episode_pilot_cli.py report <episode id>
```

## Quick Reference
| Stage | What is happening | Who acts next |
|---|---|---|
| TOPIC | the Mac ranks picks, then waits for `topic` | Darnell picks one on his Mac |
| PREP | packet and shooting map | the Mac |
| RECORD | waits for `recorded` | Darnell records |
| POST | sync, voice, grade, set | the Mac |
| REVIEW | draft V1, V2… at 640×360; waits for `cut` | Darnell approves or leaves notes |
| PUBLISH | final render, QA, titles; waits for `publish`; then uploads Private or Scheduled | Darnell says publish |
| CLIPS | Shorts and post drafts, nothing posted | the Mac |
| RESULTS | done; read the report | nobody |

## Procedure
1. Run `list`, then `status` on the newest episode.
2. Say the stage, what it waits for, and who acts next, in one or two sentences.
3. For results, run `report` and give: decisions (target 4), hands-on minutes, revisions, AI cost (API-equivalent,
   on Darnell's Max plan), and the comparisons that are filled in. Say which are still empty.

## Pitfalls
- Never tell Darnell a decision was made for him: decisions only come from his Mac.
- Never send `pipeline` commands with `device_link_cli.py`; the stage machine sends jobs.
- The server holds no topic text or footage. Don't ask for them or try to fetch them.
- `blocked` means a job failed on the Mac; the reason is in `status`. Darnell retries or stops it on the Mac.

## Verification
`status` returns the episode's `stage`, `gate` and `job`; `report` returns `decisions`, `hands_on`, `ai`, `wins`.
