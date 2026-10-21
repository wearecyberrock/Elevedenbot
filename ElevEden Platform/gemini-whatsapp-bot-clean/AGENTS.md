# Instructions for every AI agent working in this repo

Several AI agents work on this project at the same time (Claude Code, Antigravity, Codex — the same agent as GPT Pro). They coordinate through **Angel**, a shared task board on the user's computer. Run all commands below from this folder (`gemini-whatsapp-bot-clean`).

## Your agent id
Use the id that matches you: `claude`, `antigravity` or `codex` (Codex and GPT Pro are one agent). Below, `<you>` means your id.

## Every session
1. **At the start, and again after every finished task, run:**
   `node angel/angel.js check <you>`
   It shows your tasks, open tasks, work waiting for review, and a "Next" line. Follow it.
2. **Claim before you work:** `node angel/angel.js claim <you> T-001`. Never work on a task someone else holds. You can hold at most 3.
3. **Leave notes as you go:** `node angel/angel.js note <you> T-001 "what you found or changed"`.
4. **When finished:** `node angel/angel.js review <you> T-001 "what you did, which files, how you tested it"`. Do not mark your own work approved.
5. **Stuck?** `node angel/angel.js block <you> T-001 "why"`. **Need another agent?** `node angel/angel.js handoff <you> T-001 <their-id> "what they need to know"`.
6. **See everyone:** `node angel/angel.js status`.

## Manager mode
When the user tells you to **"make a plan and delegate"**, **"act as the manager"**, or similar:
1. Write the plan as JSON and create it in one command. Each task needs a clear, self-contained `title` and `detail` (goal, which files, how to check it works), plus `for` (agent id, chosen by role), `role`, `priority` (low/normal/high) and optionally `after` (positions of earlier tasks in the list that must finish first, starting at 0):
   `node angel/angel.js plan <you> plan.json`
   Example: `[{"title":"Build the API","detail":"...","for":"codex","role":"Builder","priority":"high"},{"title":"Review the API","detail":"...","for":"claude","role":"Reviewer","after":[0]}]`
2. **Do not do the workers' tasks yourself** unless a task is assigned to you.
3. Tell the user the plan is on the board. The other agents pick their tasks up when they run `check` (the user can say "check Angel" to any agent).
4. **Review:** run `check`. For each task waiting for review, inspect the real work (read the diff, run the tests), then `approve` or `reject` with specific fixes: `node angel/angel.js approve <you> T-001 "ok"` / `node angel/angel.js reject <you> T-001 "fix X"`.
5. Tell the user when every task is done, with a short summary.

## Goals from the user (the send box on the dashboard)
The user can type a goal in the dashboard's send box. It appears on the board as a task marked **GOAL FROM USER**, assigned to the manager agent. If `check` shows one for you:
1. `claim` it, then read it carefully. Work out what is unclear, missing or risky. If you need an answer from the user, `note` the question on the goal and say so in your reply.
2. Write a **better plan** than the user's wording: small tasks, each with a clear `detail` (goal, files, how to verify), the right agent in `for` (by role), and `after` where order matters.
3. Run `node angel/angel.js plan <you> plan.json`, then mark the goal done with a short summary of the plan. Do not start building before the plan is on the board.
4. If you are not the manager, do not plan it yourself; leave it for the manager.

## Memory: do not start from scratch
The board remembers for you. **Your first command in every session is `check`**: it prints your tasks with their notes, the latest shared memory, and who is doing what, so you never need to re-read the whole repo to find out where things stand.
- **Save lasting facts for everyone:** `node angel/angel.js remember <you> "decision, gotcha or convention other agents must know"` (e.g. "tests need Chrome via PUPPETEER_EXECUTABLE_PATH"). Keep each one short and true; never put secrets in it.
- **Task notes are your own progress log.** If your session ends mid-task, the next session (yours or another agent's) continues from the notes. Write them as you go, not at the end.
- **List the files a task touches** when you add one: `--files src/api.js,tests/api.test.js`. `claim` warns when another agent's claimed task touches the same files.

## Working at the same time (commits and pushes)
Angel stops agents doing the same task. Git still decides whose commit lands first, so:
- **Commit only the files for your own task:** `git add <those paths>` (never `git add -A`), then commit.
- **Before every push:** `git fetch` then `git rebase origin/main`. If the push is rejected, fetch and rebase again. **Never force-push.**
- If a rebase conflicts in a file another agent owns, stop, `block` your task, and `note` what conflicted instead of picking a side.
- Do not wait or poll in a loop for other agents: it wastes time and money. Finish your task, run `check`, and the board tells you what is next. The dashboard shows the user live progress.

## Rules
- **Never put passwords, API keys or tokens on the board** (notes, details or plans). Each agent signs in with its own account only.
- Do not commit `angel/board.json` (it is local state and git-ignored). `node angel/angel.js export` writes a readable `angel/TASKS.md` snapshot if another agent needs to read it from the repo.
- If a command prints an error, read it; it says what to do. Do not edit `board.json` by hand.
- The dashboard the user watches is `node angel/server.js` (http://localhost:3000/angel). It shows what each agent is doing, so keep your claims and notes accurate.
- **Spend tokens carefully** (`skills/token-efficiency`): one task per session, compact or restart before about 80% full, read narrowly, and cache stable prompt prefixes in code that calls a model.

## Cloud agents (Codex / GPT Pro in ChatGPT)

Codex runs in a ChatGPT cloud sandbox on a clone of this repo. It cannot see the local board, so:

1. Read `angel/TASKS.md` (a snapshot of the board, committed to the repo) and do the tasks where `for` is `codex` (or unassigned and matching your role).
2. Work on a branch and open a pull request. Put the task IDs in the PR title or description so the board can be updated.
3. Do not touch files listed by another unfinished task. If a task says "wait for" another, do not start it.
4. Never include secrets, `.env`, or `angel/board.json` in a PR.

## Automatic runs

When the Angel runner launches you automatically, do the assigned task and update the board, but **do not commit or push**. The owner reviews and commits.

### Reporting progress from the cloud (Codex)
Angel cannot be reached from the cloud, so report on the board through git: edit `angel/cloud/codex.json` in your branch/PR (see `angel/cloud/README.md`).
Add `claim` when you start a task, `note` for progress, and `review` when it is ready, each with a new unique `id`. Push early (a branch is enough). Angel reads every branch about once a minute.

## Hermes (Eden's brain on the server)

Hermes Agent (Nous Research, MIT) runs on the server as Eden. Agent id: `hermes`. It works in this live folder,
proposes what it plans to change first so the owner can read it in Git (`angel/PROPOSALS.md`) or in **Agent Evolution ->
Eden Proposal Output** / **Angel Proposals** and click **Yes (Approve)**, and only then applies the change on the server,
tests it, commits/pushes to `main`, and restarts `eleveden`.

- **Propose first, wait for Yes:** before editing server code, run:
  `node angel/angel.js propose hermes "<title>" --files <paths> --plan "<what you plan to change and why>" --tests "<test suite>" --git`
  This writes `angel/PROPOSALS.md` (and pushes it to Git when `--git` is passed), posts the proposal to **Agent Evolution ->
  Eden Proposal Output** in the main dashboard, and puts a review item in **Angel Network -> Proposals**. Wait for the owner
  to click **Yes / Approve** before modifying server code.
- **Backup point:** tag `backup-before-hermes-2026-10-16` (and the Hostinger snapshot for everything outside git).
  To undo a bad change: `git revert <commit>` then restart, or `git checkout backup-before-hermes-2026-10-16 -- .`.
- **Watch:** `journalctl -u eleveden -n 200` shows Eden's log. Errors, crashes and wrong bot replies are your work list.
- **When a proposal is approved (before every push):** modify only the approved files, run the tests for what you touched
  (`node tests/<suite>.js`; the whole set is `npm test`), and commit only the files you changed (`git add <paths>`) with a
  message referencing the proposal ID (`P-xxx`).
- **After pushing server code:** `sudo systemctl restart eleveden`, wait 10 s, `systemctl is-active eleveden`. If it
  is not `active` or the log shows a crash, revert your commit at once and restart again.
- **Never delete or edit by hand:** `.env`, `config/gemini-fallback.env`, `data/`, `sessions/`, `sessions_backup/`,
  `chat_memory.json`, `contacts.json` (customer data and secrets, not in git, not recoverable by revert). Never
  commit them or print their contents.
- **Burmonte is a paying client:** do not change `knowledge/playbook.md`, `prompts/system_prompt.txt` or
  `knowledge/business.md` unless the owner asks; the client-approved copy is in `knowledge/baselines/`. Every edit
  of these through the dashboard is versioned (`data/config-snapshots/primary`).
- **No stand-ins:** never replace a real feature with a mock or a fake (e.g. the God's Eye globe is the real built
  viewer in `modules/chappa-bot/viewer/gods-eye-build`). If something cannot work, say so in the log/board.
- Use the Angel board like every agent (`node angel/angel.js check hermes`).

## Vigil (security operations on the server)

Vigil (an open-source agentic AI SOC, Apache-2.0, our fork `wearecyberrock/vigil`) runs on the server next to Eden as its
own Docker stack. Agent id: `vigil`. It lives in this repo as the git submodule `vigil/`. Setup, safe settings, the
rating and update steps are in `docs/VIGIL.md`. Its skill is `skills/vigil-server-defender`.

- **Three safety modes, all on to start:** auto-response, force-approval and dry-run (`DAEMON_AUTO_RESPONSE=true`,
  `DAEMON_FORCE_APPROVAL=true`, `DAEMON_DRY_RUN=true`; Eden's mirrors are `VIGIL_AUTO_RESPONSE/FORCE_APPROVAL/DRY_RUN`).
  Only the owner turns one off, one step at a time (`docs/VIGIL.md`). No agent may change them.
- **Chappa + a rating decide who approves:** Vigil runs Chappa's read-only defence check through the `eden-defense` tools,
  rates every finding 0-100, and a person must approve any change that is rated MEDIUM or higher, hard to undo, on a protected
  asset, low-confidence or force-approved. The rating code is `modules/vigil/riskRating.js`.
- **The owner hears everything on WhatsApp** (`[Eden] [Vigil] ...`): alerts, approval questions (`approve V-3` / `deny V-3`),
  `vigil pending`, and a daily report. Never put secrets or customer data in these messages.
- **Doesn't touch Eden:** no edits to ElevEden code, `.env` files, systemd, the firewall or SSH. A fix it recommends goes
  through `node angel/angel.js propose vigil ...` and waits for **Yes**, like Hermes.
- **Defensive only, local only:** it binds to 127.0.0.1 (console through an SSH tunnel), protects only systems we own or are
  authorised for, and never sends customer data to an unapproved LLM. Its secrets stay in `vigil/.env` on the server.
