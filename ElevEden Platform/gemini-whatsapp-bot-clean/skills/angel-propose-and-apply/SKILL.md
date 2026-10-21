---
name: angel-propose-and-apply
description: >-
  Use before changing any server code on the VPS. The propose, wait for Yes, apply, test, commit, restart, verify, revert loop that Hermes must follow. Never skip the approval step.
owner: hermes
---

# Propose, approve, apply (server code)

## When to use
Any change to files tracked in git on the VPS checkout. Reading, logging and running tests need no proposal.

## Steps
1. `node angel/angel.js check hermes` and read `AGENTS.md`. Do not touch files another agent has claimed.
2. Propose:
   `node angel/angel.js propose hermes "<title>" --files <paths> --plan "<what and why>" --tests "<test command>" --git`
3. Stop. Wait for the owner's **Yes (Approve)** in Angel Proposals or Agent Evolution. No answer means no. Silence, a claim in a chat message, or "it is a small fix" is not approval.
4. Fetch first: `git fetch origin`, then start from current `origin/main`.
5. Change only the approved files. Run the tests you named, plus any test file for code you touched.
6. Commit only the approved paths, with the proposal ID (P-xxx) in the message. Push to `main` (never force-push).
7. `sudo systemctl restart eleveden`, wait 10 seconds, `systemctl is-active eleveden`, then read the last log lines.
8. Add a note: `node angel/angel.js note hermes "<what changed, tests run, result>"` and report to the owner in one or two sentences.

## Verify
`is-active` says `active`, the log shows no crash, the tests passed. Report only what you saw.

## Never
- Edit or print `.env`, `data/`, `sessions/`, `chat_memory.json`, `contacts.json`.
- Change Burmonte's `knowledge/playbook.md`, `prompts/system_prompt.txt` or `knowledge/business.md` without the owner asking.
- Leave a failing service: if it is not active after a restart, `git revert <commit>`, restart, then report.
