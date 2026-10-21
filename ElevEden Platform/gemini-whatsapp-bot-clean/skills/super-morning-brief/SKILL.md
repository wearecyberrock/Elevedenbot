---
name: super-morning-brief
description: >-
  Superskill for the owner's morning brief: server health, the Angel board, proposals waiting for a decision, and the three most useful things to do today.
type: superskill
owner: hermes
chain: [vps-health-check]
---

# Superskill: morning brief

Short enough to read in one minute. Evidence for every line.

1. `vps-health-check`: one line (healthy or what is wrong, with the proof).
2. Angel: `node angel/angel.js status` then `node angel/angel.js proposals`. List proposals waiting for Yes or No (title, ID) and tasks in review.
3. Git: how far the server is behind or ahead of `origin/main`.
4. Pick the three highest-value next actions from the board and the proposals. Say why in a clause each.
5. Send it to the owner on the channel he uses (WhatsApp "Message Yourself" with the `[Eden]` prefix, or the dashboard). Never send it to anyone else.

## Never
- Send the brief to a group chat or a client.
- Include customer messages, numbers or credentials.
- Claim something is fixed because a command was sent; report what the output showed.
