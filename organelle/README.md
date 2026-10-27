# organelle/

Parts that went through the assimilation pipeline and now live inside Assimilis.
The name comes from biology: an organelle is a part inside a cell that does one job.
Each one sits behind a fixed interface (a "socket"), so it can be replaced or rolled
back without touching the rest.

| Folder | Socket | What it is | Start with |
|---|---|---|---|
| `channels/wahgwan/` | Channel (messaging) | Wha Gwan: WhatsApp inbox, bots, linked phones, outbox, handoffs | `README.md` |
| `hes/` | Tool | HES: life stats, quests, abilities and self-adding trackers | `PLAN.md`, then `README.md` |

Both are pure Python (standard library) and run inside the account service
(`controlplane/`), which imports them. Their tests run in the deploy gate
(`controlplane/deploy_live.sh`).

A new organelle arrives here only at the fusion stage of `../digestion/PIPELINE.md`.
Before that it waits in `../assimilis-vault/`.
