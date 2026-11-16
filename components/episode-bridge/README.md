# Episode bridge (Phase J pilot)

This is the Mac side of the one-episode pilot in [`docs/PILOT-ONE-EPISODE.md`](../../docs/PILOT-ONE-EPISODE.md).
- **What it does.** It links Darnell's Mac to Assimilis over the device link, runs the Daily Critic pipeline's eight
  named jobs with Claude Code on the Mac, and is where Darnell makes his four decisions.
- **What it needs.** It uses the standard library only, on Python 3.9 or newer (macOS's own `python3` works), so
  nothing has to be installed.

## Set up (once)
1. **Get a new device token from Shakir.** In World > Settings > Devices, he creates one named "Darnell Mac
   (episode bridge)" and gives it to you privately. New tokens bind to the first device that uses them.
2. **Save it in your Keychain.** Run this; macOS asks for the token:

   ```bash
   security add-generic-password -a "$USER" -s assimilis-device-token -w
   ```
3. **Check everything is in place.** This checks the server, the token, the `claude` command, the pipeline folder
   and disk space:

   ```bash
   python3 components/episode-bridge/episode_bridge.py selftest
   ```

## Run an episode
Keep `run` going in one terminal. Use a second terminal for the rest.

| When | Command |
|---|---|
| Always on | `episode_bridge.py run` (add `--dry-run` for fake job results that use no usage) |
| Start | `episode_bridge.py start` |
| ★ 1 Topic | `episode_bridge.py picks`, then `decide topic 2 --minutes 5` |
| ★ 2 Recorded | `decide recorded --minutes 35` |
| ★ 3 The cut | `review`, then `decide cut approve` or write `review_notes_v<N>.md` and `decide cut notes` |
| ★ 4 Publish | `titles`, then `decide publish --title 3 --thumbnail ~/Desktop/thumb.png [--when 2026-11-20T18:00]` |
| Anytime | `status`, `decide retry`, `decide stop`, `meter`, `report` |
| Baseline | `baseline --since 2026-11-07T09:00 --until 2026-11-09T23:00` (a past episode made with Claude Code alone) |
| Quality | `quality --pilot 4.1 --claude-code 3.9 --raters 2` (blind 1–5 scores against an episode made with Claude Code alone) |

`--minutes` is the hands-on time a decision took, counted with the recording and the review. Uploads are private
unless `--when` schedules them, and nothing is ever made public.

## What stays on the Mac
- **The episode's own files.** Everything about the episode is kept in `~/.assimilis/episodes/<id>/`: the picks
  and titles (with their text), the job logs, the Claude session ids and the publish decision (`publish.json`).
- **What the server gets.** Job names, episode ids, pick, title and version numbers, and the result numbers listed in
  `webui/api/episode_pilot.py` (`RESULT_NUMBERS`).
- **What never leaves the Mac.** Footage, drafts and unpublished episodes never leave it.

## Safety
These rules hold for every episode:
- **Only its own jobs.** It runs only the jobs in `jobs.json`, sent by `server`, for episodes it started itself.
- **Limited permissions.** Claude runs with `--permission-mode acceptEdits`, the per-job allowed and denied tools,
  and a `--max-budget-usd` cap per job; the bridge refuses `bypassPermissions`.
- **Publishing needs two locks.** The server sends `publish` only after the Mac's decision. The bridge also checks
  `publish.json`, which is written only by `decide publish` on this Mac.

## Tests
They run in the World server's test suite and use fake jobs, so they cost nothing:

```bash
cd webui && ./scripts/test.sh tests/test_episode_bridge.py tests/test_episode_pilot.py tests/test_device_link.py -q
```
