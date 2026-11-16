# Phase J pilot: one Daily Critic episode through Assimilis

**Status:** designed and built on `darnell/phase-j-pilot` (2026-11-15). It runs on Darnell's next recording.
**Shared work:** Darnell and Shakir share it, as they share Assimilis, the Hermes work and ElevEden (Darnell,
2026-11-15). It was written on Darnell's Claude Max plan, which is how `agent-os/plans/OWNERSHIP.md` counts
contributions. **Shakir has full control** and his recommendations win.
**Scope:** `agent-os/plans/JOBS_FIRST.md` Phase J. Phases 0–8 of the DAOP plan are out of scope here.

## The goal in one line
Run one real episode from "what should I react to?" to an uploaded video plus Shorts drafts. Darnell makes four
decisions and nothing else:
1. **the topic**;
2. **"I've recorded"**;
3. **approving the cut**;
4. **saying publish**.

Then measure the run against Claude Code on its own, which is how he makes episodes now. Darnell no longer uses an
editor (his word, 2026-11-15), so there's no editor benchmark.

## What runs where

| Runs on the **VPS** (Assimilis, Shakir's server) | Runs on **Darnell's Mac** (the episode bridge) |
|---|---|
| The episode record and its stage machine (`webui/api/episode_pilot.py`) | Every job that touches footage, the pipeline or his accounts |
| The four decision gates. It records who decided, when, and how many minutes it took. | Raw footage, proxies, drafts, finals, review notes, the packet and shooting map. **None of it leaves the Mac.** |
| Sending the next job to the Mac over the device link | DaVinci Resolve Studio (its MCP is local only), Remotion renders, ffmpeg, faster-whisper |
| The measurements and the final report (`op: report`) | Claude Code on his Max plan, running his existing skills and agents (`dc-episode`, `production-manager`, `video-editor`, `edit-arena`, `studio-packaging`, `shorts-editor`) |
| A read-only Hermes skill (`controlplane/hermes_skills/dc-episode-pilot`), so the World chat can say where the episode stands | The local publish lock: only a decision typed on the Mac can upload |

The VPS is deliberately thin for this pilot. It holds **no footage and no topic text**. It gets only job names,
stage, timings, counts and costs. Even the topic picks stay on the Mac: the VPS learns "3 picks are ready" and
"Darnell chose #2".

## How the two talk: the existing device link
The device link (`webui/api/device_link.py`, the same channel the desktop app uses) fits as it is.
- **The bridge is the Mac's side of it.** It's a standalone, stdlib-only Python script,
  `components/episode-bridge/episode_bridge.py`. Nothing gets installed for it.
- **It registers once.** It registers as a `mac` device with the single ability `pipeline`, polls every 10 seconds
  over HTTPS with a device token, and runs a job only when it's one of its eight named jobs.
- **It refuses everything else.** That covers `shell`, `open_url`, `open_path` and any job name it doesn't know.
  Results go back as numbers only.
- **It uses its own narrow path through nginx: `https://elevedenbot.tech/assimilis-link`.**
  - The main `/assimilis/` path needs the owner's sign-in and removes bearer tokens (map weakness #14).
  - The new location passes only `POST`s that carry an `adlk_` device token, and only to `/api/device-link` and
    `/api/episode-pilot`. It is rate-limited and clears any owner header or cookie.

What changed in the device link for this:
1. **A new message kind, `pipeline`.** Its payload holds a job name, an episode id, and at most a pick number, a
   title number or a version number. **No free text from the server ever reaches a Claude prompt on the Mac.** The
   topic is a pick index into the list the Mac made itself, and review notes stay in the Mac's
   `review_notes_v<N>.md`.
2. **Device tokens made from now on are bound to one device.** Bound on first use, such a token can register and
   poll only as that device, post results only for messages sent to it, and send only to the server. That closes
   the map's weakness #1 for the pilot. Older tokens keep working as before, so Shakir's desktop isn't affected.
3. **Episode decisions come only from the episode's own device.** That means Darnell's Mac. The owner session on
   the VPS can read the status and the report, or stop the episode, but it can't decide for him. The bridge adds a
   second lock for publishing: the upload job runs only if `decide publish` was typed on that Mac.

## The run, step by step

| # | Packet stage | Who | What happens |
|---|---|---|---|
| 1 | TOPIC | Mac job `scout` | Claude Code runs `dc-episode` stage 1 (the trend-scout agent and the `daily-critic-scout` skill) and saves 3 ranked picks on the Mac. |
| ★1 | TOPIC | **Darnell** | `episode_bridge.py picks`, then `decide topic 2` |
| 2 | PREP | Mac job `prep` | Makes the packet and the shooting map (`studio-script`: a react flashcard by default) and runs the storage check. |
| ★2 | RECORD | **Darnell** | Records in OBS (plus the phone if it's a NORMAL video), then `decide recorded --minutes 35` |
| 3 | POST | Mac job `post` | Runs the `production-manager` stage: file, sync, voice (`--preset broadcast`), grade (`--look dc`), set and relight, proxies. |
| 4 | REVIEW | Mac job `edit` | Runs `video-editor` and `edit-arena` to make V1 at 640×360, then `qa_render.py` and `map_check.py`. |
| ★3 | REVIEW | **Darnell** | `episode_bridge.py review` opens `draft_review.py` (N drops a note). Then `decide cut approve`, or `decide cut notes`, which runs `revise` and makes V2 and so on. |
| 5 | PUBLISH | Mac job `final` | Renders the full-resolution final from the originals, runs QA again, then rights-compliance, then 5 titles from `studio-packaging`. |
| ★4 | PUBLISH | **Darnell** | Drops his thumbnail (he makes it in ChatGPT, his rule), then `decide publish --title 3 --thumbnail ~/Desktop/thumb.png` |
| 6 | PUBLISH | Mac job `publish` | Uploads as **Private** (or Scheduled with `--when`), with title, description, chapters and sources. It never goes public on its own. |
| 7 | CLIPS | Mac job `clips` | Makes 3–5 Shorts and drafts the posts. **Nothing gets posted.** |
| 8 | RESULTS | VPS | `report` gives the numbers below. The 48-hour retention review stays with `studio-retention`, as now. |

A failed job puts the episode in **blocked**, and Darnell sees why. `decide retry` re-runs that one job and
`decide stop` ends the episode. After 5 cut revisions the bridge stops and asks him what to change.

## Which model, and what it costs

| Part | Model | What it costs |
|---|---|---|
| The VPS orchestrator | **No model.** It's a plain state machine. | $0 |
| The Mac jobs | **Claude Opus 5.5 in Claude Code** (`jobs.json`, changeable per job) | **$0 new money.** It runs on his Max plan, inside the ~$250/month he already pays. Each job reports its API-equivalent cost (`total_cost_usd`). At Opus 5.5 rates ($4 per million input tokens, $20 per million output, $0.20 per million cache reads), **I estimate $10–30 of equivalent usage per episode. The pilot measures the real figure.** |
| The World chat on the VPS (optional) | Whatever Shakir configured, billed to Shakir | The pilot doesn't need it. |

Why Opus 5.5 for every job:
- It's the model Darnell picked for long runs over Fable, to save usage.
- It's the model his Claude Code-alone episodes use, so the comparison measures the orchestration, not a model swap.
- Sonnet 5.5 ($2/$10) is one line per job in `jobs.json` if he wants to save Max usage on mechanical jobs (`post`,
  `final`, `publish`) after the pilot.

**Accounts:**
- **Assimilis is never signed in to Darnell's Claude or ChatGPT.** The bridge calls the `claude` command that's
  already logged in on his Mac, so the credential never leaves the Mac and the VPS never sees it.
- **The device token lives in his macOS Keychain.** It's read with the built-in `security` command and is never
  written to a file in a repo.

## What gets measured

| Measure | How | Where it shows |
|---|---|---|
| **Hands-on minutes** | (a) Each decision carries the minutes Darnell gives it (`--minutes`: reading the picks, recording, reviewing, making the thumbnail). (b) Any time he had to step into Claude Code himself during the pilot window, counted by the same meter used for the baseline (`baseline`, below), which leaves out the bridge's own sessions. | `report.hands_on` |
| **Touches** | Decisions (the target is 4, plus retries) plus Claude Code messages he typed during the window | `report.touches` |
| **Revisions** | The number of `decide cut notes` | `report.revisions` |
| **AI cost** | The sum of each job's `total_cost_usd` (API-equivalent), plus any VPS model use (none expected) | `report.ai` |
| **Machine time** | Each job's seconds, plus wall-clock time from start to upload | `report.jobs`, `report.wall_clock_hours` |
| **Server cost** | Marginal cost is about $0 (a few KB of JSON and one poll every 10 seconds). If Shakir sets `ASSIMILIS_VPS_MONTHLY_USD`, the report adds a share of the VPS bill for the episode's days. | `report.server` |
| **Against Claude Code alone** | `episode_bridge.py baseline --since … --until …` meters his last episode made by hand in Claude Code: the messages he typed, attention minutes (for each message, the time since the reply before it, capped at 10 minutes) and API-equivalent cost. Only the numbers go up. The same meter covers both runs. | `report.vs_claude_code` |
| **Quality** | A blind rating on the Mac, using the A/B harness from the VoiceStudio test (`~/HQ/tools/free-vs-paid/voicestudio_2026-11-15/scripts/`). Two-minute segments of the pilot final and of his last Claude Code-alone episode are shuffled, and each is scored 1–5 on pacing, dead air, B-roll fit, audio and mistakes. `episode_bridge.py quality --pilot 4.1 --claude-code 3.9` posts the averages. | `report.quality` |
| **All-in cost** | The AI cost plus the server share | `report.all_in_usd` |

**The pilot wins if** (Darnell makes the call):
- his hands-on minutes are no more than 60% of the Claude Code-alone baseline;
- there are no more than 2 revisions;
- the AI cost is no more than the baseline plus 10%;
- blind quality is at least as good as the Claude Code-alone episode;
- **zero rule breaks:** the map never shows on screen, `qa_render` passes on the final, nothing is published
  without his word, and nothing is posted.

## Safety rules the bridge enforces
- **It runs only its eight jobs** (`scout`, `prep`, `post`, `edit`, `revise`, `final`, `publish`, `clips`), and only
  from the sender `server`, for episodes it started itself.
- **The Claude jobs run in `acceptEdits` mode** with the tools allowed per job in `jobs.json`, never
  `bypassPermissions`.
  - Every job denies `rm`, `git push`, `curl` and `yt-dlp`.
  - Only the `publish` job may upload.
  - Each job has a timeout and a `--max-budget-usd` cap in API-equivalent dollars: scout and prep $5, edit $25,
    publish $3, the rest $10. With one revision that caps an episode at $78, and each further revision adds up to
    $10. The estimate is $10–30.
- **Every prompt starts with the project's hard rules**:
  - the map is never on screen;
  - drafts are 640×360;
  - protected spans are never cut;
  - nothing is published or posted without Darnell;
  - footage that hasn't been published is never sent to a cloud engine.
- **What goes back to the VPS is a fixed set of numeric fields.** The full job output stays in
  `~/.assimilis/episodes/<id>/` on the Mac.

## Before the pilot can run
1. **Shakir** reviews the draft PR, changes what he wants, merges it, then does the server side ("Suggested server
   steps" below, or his own way). The last of them is making a
   **new** device token named "Darnell Mac (episode bridge)" in World > Settings > Devices and giving it to Darnell
   privately.
2. **Darnell** saves it in his Keychain: `security add-generic-password -a "$USER" -s assimilis-device-token -w`
   (macOS asks for it; nothing is installed).
3. **Darnell** runs `python3 components/episode-bridge/episode_bridge.py selftest`. It checks the server, the token
   binding, the `claude` command, the pipeline folder and free disk space.
4. **A dry run** (`run --dry-run` plus `start`): the whole chain runs with fake job results, spending no usage, to
   prove the plumbing and the four decisions.
5. **Optional rehearsal** on an old recording (it uses Max usage): this is where any missing tool permission in
   `jobs.json` shows up (for example the exact name of the vidIQ upload tool). Then he records the real episode.

## Suggested server steps (Shakir's call)
Shakir has full control of Assimilis and the server (Darnell, 2026-11-15). Everything in this PR is a suggestion,
and he can change, replace or drop any of it, including the token binding, the nginx path, the owner-can't-decide
rule and the job caps, and do it his own way. The server never runs a model for the pilot. These steps only open the
path and make the token.
1. **nginx.**
   - From `webui/deployment/nginx-site.conf`, merge the `assimilis_device_link` `limit_req_zone` line and the
     `location ~ ^/assimilis-link/api/(device-link|episode-pilot)$` block into the live site.
   - Then run `nginx -t` and reload.
2. **Restart the World server.** Run `systemctl restart assimilis-webui.service`.
3. **Tests.** Run `cd webui && ./scripts/test.sh tests/test_device_link.py tests/test_episode_pilot.py tests/test_episode_bridge.py -q`.
   The bridge tests skip if `components/episode-bridge` isn't in the sparse checkout. The bridge itself only runs on
   the Mac.
4. **Check.** A `POST` to `https://elevedenbot.tech/assimilis-link/api/episode-pilot` without a token returns `401`.
5. **The token.**
   - In World > Settings > Devices, create a new token named "Darnell Mac (episode bridge)".
   - Give it to Darnell privately. Don't put it in a file, a commit or the plan logs.
   - Older tokens stay unbound, so the desktop app is unaffected.
6. **Optional.**
   - Link `controlplane/hermes_skills/dc-episode-pilot` into the agent's skills, as was done for `assimilis-world`.
     The agent can then answer "where's Darnell's episode?" (read-only, through `controlplane/episode_pilot_cli.py`).
   - Set `ASSIMILIS_VPS_MONTHLY_USD` in the service's environment so the report adds the server's share of the bill.
