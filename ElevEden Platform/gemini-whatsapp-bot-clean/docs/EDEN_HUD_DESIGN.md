# Eden HUD design (Jarvis-style, but usable)

**Answer to the question:** yes. The Eden face dims and becomes a persistent *core*; glass panels carry the work.

## Principles
1. **One core, always present.** The face never disappears or reloads when you switch apps. It dims to ~25% brightness behind the panels and reacts (pulse, ring speed) to activity, sound and typing.
2. **Panels do the work.** Content lives on frosted-glass panels (blur 18px, 1px cyan edge, 8-14% white fill). Text sits on the panel, never directly on the animation, so it stays readable.
3. **Surroundings change, the core stays.** Each app sets an accent colour and a ring/particle style around the core: Eden = cyan/violet, WhatsApp = green, Chappa = red/green matrix, Quantgent = gold, Angel = blue.
4. **Usable first.** Motion never blocks input: transitions are at most 450 ms, panels are interactive immediately, and `prefers-reduced-motion` replaces motion with fades.

## Layout states
| State | Core | Panels |
|---|---|---|
| Home / prompt | Centre, bright, large | Prompt bar below, 3-4 quick-action panels around it |
| App open | Slides to the top-left (or a small corner orb on mobile), dim | One main panel + a side rail of context panels |
| Sign-in (e.g. Quantgent) | Stays centre, dimmed | Sign-in is a single centred glass card; after login it slides into the app layout |
| Thinking / result | Brightens briefly, then dims | Output appears as a new panel; the core pulses while working |

## Morph model
- App switch = (1) core dims and moves to its slot, (2) old panels fade/slide out, (3) new panels slide in from the side the app was launched from, (4) accent colour cross-fades. One timeline, ≤450 ms.
- Sign-in and app are the **same view** in two states, not two pages, so there is no flash or reload.
- Browser back, Esc, and clicking the core all return to Home.

## Top bar
Left: core orb (click = Home) and breadcrumb. Right: search/command (Ctrl+K), notifications, and a **gear menu** (admin only) with System, Settings, Users & access, Angel. System and Settings do not appear in the main nav.

## Rules for implementers
- Keep a single `<canvas>` for the core in the shell; apps never create their own.
- Panels use shared tokens (`--glass`, `--edge`, `--accent`) in `public/eden/app.css`.
- Heavy effects (particles) pause when the tab is hidden or the user is typing in a form.
- Every panel must work with the core disabled (low-power mode) and by keyboard.
- Test: existing dashboard entry tests plus a puppeteer check that the core element persists across navigation.

## Update (2026-10-15): Claude-style layout (built)
- **Top bar:** Home · **Toolkit ▾** (WhatsApp Studio, Chappa, Quantgent; each with a one-line description) · **Skills ▾** (one-click jobs sent to Eden, e.g. "Make a new WhatsApp bot"). Admin pages stay in the gear menu.
- **Home:** the core is big and centred with the prompt under it. When Eden answers, the core moves aside and the answer opens next to it. Answers render tables, lists, headings and code (`public/eden/render.js`, DOM only, never innerHTML).
- **Tool open:** Eden moves into a left column (dimmed core, status, Ask Eden, Low power). The tool fills the panel on the right. **Focus** shrinks Eden to a slim rail so the tool gets the full width. On phones Eden becomes a strip under the top bar.
- **Loading:** progress line on the panel header plus a spinner with elapsed seconds. After 10 s it says the server is slow and offers Try again / New tab. A page that fails shows a clear message instead of a blank or broken frame.
- **Sign-in:** the core stays big in the centre and the sign-in is a glass card with a lock that sits over it.
- **Colours:** graphite surfaces (easy on the eyes, like most AI tools), Jarvis glow kept for the core, accents and live states.
- **Apps inside the panel** (Chappa, Quantgent) must not show their own Eden core when embedded, and should use tabs/dropdowns instead of rows of big cards. Tasks T-007 (Chappa) and T-008 (Quantgent).
