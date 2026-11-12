# Cloud agent updates (for Codex in ChatGPT)

Codex cannot reach the local board, so it reports progress by editing `angel/cloud/codex.json` in its branch or pull request.
The file is a JSON list. Add one entry per update, with a new unique `id`:

```json
[
  { "id": "c1", "task": "T-002", "action": "claim", "text": "Starting" },
  { "id": "c2", "task": "T-002", "action": "review", "text": "Done: gear menu in shell.js. PR ready." }
]
```

`action` is `claim`, `note`, `review` or `block`. Angel fetches GitHub (every branch) about once a minute and applies new entries to the board as the `codex` agent.
Never put secrets in this file.
