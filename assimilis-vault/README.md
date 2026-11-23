# Assimilis vault

Everything waiting to be assimilated: software we found and ideas we had, before
any of it becomes part of Assimilis. Nothing in the vault runs and nothing in it is
trusted yet.

## Where the vault sits in the assimilation flow

```
assimilis-vault/        ideas and pinned software wait here
      │  owner picks one
      ▼
ASSIMILATION_QUEUE.md   ordered list, one item active at a time
      │
      ▼
digestion/              1 triage → 2 deconstruct → 3 adapter →
                        4 quarantine → 5 shadow run → 6 fusion (owner approves)
      │
      ▼
organelle/ controlplane/ webui/   fused: now part of Assimilis (old version kept for rollback)
```

1. **Vault** (here): an idea card or a pinned copy of outside software is stored.
2. **Queue** (`../ASSIMILATION_QUEUE.md`): the owner moves it into the ordered queue.
3. **Digestion** (`../digestion/PIPELINE.md`): it goes through the six stages, one item at a time.
4. **Fused**: it lives in the code folders as an organelle, and its vault entry is marked `fused`.

## Folders

| Folder | Holds | One entry is |
|---|---|---|
| `ideas/` | Features and tools we want, in plain words | a Markdown card, copied from `ideas/_TEMPLATE.md` |
| `software/` | Outside code we may absorb, pinned to an exact version | a folder `software/<name>@<commit>/` with a `SOURCE.md` |

## Rules

- **Pin before keeping.** Software is stored at an exact commit or release, with its
  licence. Unknown licence means `blocked`.
- **Never run vault code on the live server.** It runs only in the quarantine stage of
  digestion.
- **Status must match evidence:** `idea`, `vaulted`, `queued`, `in digestion`, `fused`,
  `blocked` or `retired`. Link the evidence (a report, a test, a branch).
- **Owner decides.** Only Shakir moves an entry into the queue or fuses it.

## Current entries

| Entry | Kind | Status |
|---|---|---|
| [HES, Human Efficiency System](ideas/hes.md) | idea | fused (in `organelle/hes/`, deploy pending) |
| [Assimilis Memory, the live system map](ideas/assimilis-memory.md) | idea | queued (plan ready) |
| [Carmic, motion-comic tool for agents](ideas/carmic.md) | idea | vaulted |

Outside repositories already under review are listed in the queue's
"Source repos given by the owner" table; copy each into `software/` when it is pinned.
