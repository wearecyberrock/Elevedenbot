---
name: release-review
description: >-
  Use before any push to main. Final checklist for tests, secrets, file overlap and what exactly will be published.
owner: claude
---

# Release review

1. `git status --short` and `git diff --stat`: only the intended paths. The Desktop is the git root, so stage explicit paths; never `git add -A`.
2. Secrets scan of the staged diff: `git diff --staged | grep -i -E "password|secret|api[_-]?key|token|BEGIN .*PRIVATE"`. Confirm `.env`, `data/`, `sessions/`, `angel/board.json`, `angel/runners.json` and key files are not staged.
3. Run the tests that cover the changed files, then the full suite when core code changed (`node tests/run_all_tests.js`). Report failures with their output and note which pre-exist.
4. Angel: `node angel/angel.js check <you>` for file-overlap warnings with other agents' open tasks.
5. `git fetch origin`, then rebase onto `origin/main`. Never force-push.
6. After pushing, read back the remote SHA and report it. A rejected push is not published.
7. Do not regenerate `angel/TASKS.md` from a board that is missing other agents' tasks; it overwrites the shared snapshot.
