# Jarvis complete: one Assimilis on every machine (2026-11-15)

**The owner's request:** Jarvis is part of Assimilis, not a new program. It uses the World's memory, models and
abilities, and it can control the World. The VPS and the desktop each work on their own and also talk to each
other. There is one Full Auto switch, Roamies' shortcuts, and token usage tracking with warnings. Assimilis must be
equal to or better than Roamies.

**Licence:** the Roamies repository is AGPL. Copying its code would make all of Assimilis AGPL, so its source would
have to be published. We keep decision A (clean-room): we build our own code from the behaviour spec
(`2026-11-15-desktop-functional-spec.md`). The result is the same.

## Phase A: the full Assimilis inside the desktop app (works alone, talks to the VPS)
1. **Bundle the server.**
   - The installer carries a private Python 3.14, the World server (`webui`) and the Hermes agent (`eden-agent`).
   - The desktop starts it on `127.0.0.1` with its own data folder, and the World window opens it.
   - It is the same code as the VPS: same models layer, memory (MPU), TPU, objects and skills.
2. **Brain choice:**
   - **This computer:** the bundled Assimilis.
   - **My server:** the VPS.
   - **Both:** this computer first, the VPS for heavy jobs.
   - The small direct-to-model brain stays only as an emergency fallback.
3. **Desktop and VPS together:**
   - The device link and state sync carry memory, reminders, canvases and commands both ways.
   - Each keeps working when the other is off.
   - Each shows the other's status in Devices.
4. **Jarvis controls the World:**
   - Spoken and typed requests can open, create and change canvases and objects, search memory, and run World
     tools.
   - It goes through the World agent, which already has these tools.
   - The desktop hint tells it that it can.
5. **Done when:**
   - with the VPS unplugged, the laptop answers with World memory and models, edits a canvas by voice, and still
     drives the screen;
   - with the VPS on, a command sent from the VPS runs on the laptop, and the other way round.

## Phase B: usage tracking and warnings (World, VPS and desktop)
1. **Usage ledger:** every turn records time, source (chat, desktop, agent, WhatsApp), model, provider, input,
   output and cache tokens, and cost.
2. **`/api/usage`:** today, this month, by day, by model, by source.
3. **Limits in Settings:** a daily and a monthly cap in dollars or tokens. Warnings at 80% and 100%, in chat, as a
   toast and spoken by Jarvis.
4. **Prompt bar meter:** today's tokens and cost, and the current model. It turns amber, then red, near a limit;
   click it to open Usage.
5. **Settings > Usage page:** a chart by day, a table by model, and the month total. The TPU shows tokens saved
   next to tokens used.
6. **Desktop:** the same meter in the quick box and Settings. With no server, it tracks its own usage and merges
   it when linked.

## Phase C: one Full Auto switch
1. **Settings > Full Auto** (World and desktop, one button). Everything runs without asking:
   - clicking and typing, sending, posting and commenting;
   - writing files and running commands;
   - commands from your other devices, and the agent's tool approvals.
2. **Still always:**
   - Esc and the stop key stop it;
   - wiping disks or the system is refused;
   - paying or buying only happens when your own words asked for it.
3. **Visible:** a red "FULL AUTO" chip on the character and in the prompt bar while it is on.

## Phase D: shortcuts (Roamies set, all changeable, shown everywhere)
- **Ask:** Ctrl+Shift+Space.
- **Talk:**
  - hold Ctrl+Alt;
  - tap for hands-free;
  - Ctrl+Shift+Alt+Space opens the box listening.
- **Ask about an area:** Ctrl+Shift+Alt+E.
- **Stop:** Esc while busy, or Ctrl+Shift+Alt+X.
- **Show or hide Jarvis:** Ctrl+Shift+Alt+A.
- **Reminders list:** Ctrl+Shift+Alt+L.
- **Settings panel:** Ctrl+Shift+Alt+S.
- **World:** Ctrl+Shift+Alt+W.
- **Cheat sheet:** a "Shortcuts" card (Ctrl+Shift+Alt+K), and the same list in the tray, Settings and the welcome
  guide.

## Phase E: the rest of Roamies parity
1. **Characters:** eye looks, each with its own voice. A cursor-sized mode. It hides when idle (optional) and has
   entrances.
2. **Audio:** other apps' sound is lowered while you talk, and only what was lowered is restored. Optional sound
   effects.
3. **Drawings and cards:** marks and cards get ids so "make that red" or "move it" edits them. Map and line-graph
   cards.
4. **Check my setup:** tests the mic, voice, screen capture, reading buttons, OCR, the key hook and the brain, and
   shows a pass/fail card with the fix for each failure.

## Phase F: test and ship
- The e2e for every phase, plus the video replay.
- Windows and Mac installers from CI.
- VPS steps in `2026-11-15-VPS-AGENT-DO-THIS.md`.
- The owner's local agent runs the "Jarvis update" checklist on the real PC.

## Order
D and C first (hours), then B (usage), then A (the big one), then E. Each phase ships when its tests pass.

## Progress (2026-11-15)
| Phase | State |
|---|---|
| D shortcuts | **Done.** Reminders (…+L), Settings (…+S) and the cheat sheet (…+K), in the tray, Settings and the welcome guide. |
| C Full Auto | **Done.** One switch: World approvals off and the earlier mode restored; linked devices; desktop. Chips on the prompt bar, eye and quick box. |
| B usage | **Done.** Ledger per turn, /api/usage, limits with 80% and 100% warnings, the prompt bar meter, Settings > Usage, the desktop meter and reporting. |
| A Assimilis on the desktop | **Built and tested in the e2e.** Bundled runtime (World + Hermes + Python 3.14), local server, brain choice, VPS link window, CI per platform. **Still open:** memory and canvas sync between the desktop's World and the VPS World (the link carries commands, results and usage today). |
| E parity | **Done:** Check my setup, line charts, cursor size, hide when idle, mute while talking, a voice per look, editing drawings by voice, Yes/No and follow-up buttons. **Still open:** map cards (they need map data), sound effects. |
| F | The e2e covers every phase, including the demo video replay. Installers come from CI. A real Windows test is next (the owner's local agent). |
