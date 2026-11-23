# Vault: software

Outside code we may absorb, stored at an exact version so it cannot change under
us. Empty folders are not kept, so this README is the only file until the first
entry arrives.

## Adding an entry

1. Make a folder named `<name>@<commit or release>`, for example
   `langbot@b8f7b295`.
2. Copy the source in (a `git archive` of the pinned commit, never a live clone).
3. Add `SOURCE.md` with:
   - **Origin:** the repository URL and the exact commit or release
   - **Licence:** name, plus the licence file kept in the folder. Unknown means `blocked`.
   - **Why:** which queue item or idea it would serve
   - **Size and dependencies:** anything heavy, GPL or with telemetry
   - **Status:** `vaulted`, `queued`, `in digestion`, `fused`, `blocked` or `retired`
4. Add a row to the table in `../README.md`.

Nothing here is run outside the quarantine stage of `../../digestion/PIPELINE.md`.
