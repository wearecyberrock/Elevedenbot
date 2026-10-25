---
name: anansi
description: Find and load the right skill for any task cheaply, and learn from every task. Use first, before any other skill.
version: 1.0.0
author: owner
platforms: [linux, macos, windows]
prerequisites:
  commands: [node]
metadata:
  hermes:
    tags: [memory, skills, routing, anansi]
---

# ANANSI

Skills are found by code, not by reading a long list. Keep every step short.

`C` below means `node <path to the Consumer>/consumer.mjs`.

1. **Recall.** Run `C recall "<the task in one line>"`. It prints the layer (surface, past case, group, reference),
   the loadout to use, and 1 to 5 candidate skills, one line each. Pick one.
2. **Read only what you need.** Run `C read <skill> "<the task>"`. A long skill comes back as its header plus the 2
   best-matching sections; ask for another section by name if you need it.
3. **Do the task.**
4. **Record.** Run `C record "<the task>" --used <skill>[,<skill>]`, and add `--fail` if it didn't work. This is how
   the memory learns which skills work and should come first.
5. **Missing capability.** If recall says `need: …`, or nothing fits:
   - `reuse` / `wake`: use that skill.
   - `extend`: improve that skill instead of making a new one.
   - `consume`: run `C consume <source>`. This only writes a proposal; the owner approves installs.
   - `create`: write a new skill. It starts untrusted.

Never run `approve`, never edit `.env`, and never put secrets in a skill, a record or a recall.
