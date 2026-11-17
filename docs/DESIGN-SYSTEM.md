# The Assimilis design system

DAOP phase 8. One token file feeds every screen and every platform. This is deliverable 3 of Darnell's task
(2026-11-16); it grows with each slice. The brand rules in AGENTS.md section 6 win over anything here.

## One source of truth
| File | What it is |
|---|---|
| `design/tokens.json` | **The only file you edit:** colour, type, spacing, radius, shadow, motion, breakpoints, layers |
| `design/build_tokens.mjs` | Writes the files below. `node design/build_tokens.mjs`; `--check` fails if any is out of date |
| `webui/static/brand/assimilis-tokens.css` | CSS variables (`--as-*`) for the World and the web pages. The desktop gets a copy through `npm run sync-brand` |
| `design/generated/android/res/values{,-night}/assimilis_tokens.xml` | Android colours (day and night), sizes, spacing, radii and durations |
| `design/generated/ios/AssimilisTokens.swift` | The same values for the iPhone app, with no UIKit or SwiftUI import |

Change a value: edit `tokens.json`, run the build, commit the token file and what it wrote. `tests/test_design_tokens.py`
fails if the generated files don't match.

## What uses it today
* **The World** (`notes.html`) loads the tokens before `assimilis-notes.css`. Every colour, shadow, radius and font
  at the top of the World's CSS is now `var(--as-…)`, for both the dark and the light theme. All 28 values are the
  same as before the move, checked in a browser in both themes. The Settings skins still override them.
* **8.2, first slice (2026-11-16):**
  * The World's buttons, green text, status colours and brand one-offs read the tokens (below).
  * The desktop's quick bar, welcome and setup pages load `brand/assimilis-tokens.css` (copied in by
    `npm run sync-brand`) and read every colour from it. The fallbacks in `var(--as-…, #…)` are the same values.
  * The devices page (`/devices`) moves from its old red-and-black palette to the tokens.
* **Not yet:** the Settings skins, the classic stylesheet, the chat-share page, the UWI page and Chappa (see
  "Hard-coded colours left").

## Tokens
**Brand** (AGENTS.md section 6): green `#3d8c6e` (and `#5fb08f`, `#2f7357`), navy `#171b26`, the World's `#121820`,
magenta `#e61478` for the eye (with its highlight `#ff6fb3`). Magenta belongs to the eye, not to buttons or text.

**Proposed, waiting for Shakir:** violet `#9051e1` (oklch 0.58 0.21 300) and its glow `#bb94f4`, for the helper and
the brain view only. AGENTS.md has no purple yet, so nothing uses them; a test makes sure of that.

**Colour roles**, with dark and light values: `bg`, `panel`, `panel2`, `hover`, `line`, `line2`, `text`, `muted`,
`dim`, `accent`, `accent2`, `accent-text`, `accent-fill`, `on-accent`, `ok`, `warn`, `danger`, `wire`, `grid`,
`glass`, `hairline-color`, `glow`.

**Type:** Inter (sans), JetBrains Mono, Charter (serif); sizes 11, 12, 13, 15, 18, 22, 28 and 36 px; weights 400–700.

**Space:** 2, 4, 8, 12, 16, 24, 32, 48, 64 px. **Radius:** 4, 6, 10, 14, 20 px and a pill. **Hairline:** 1 px.
**Blur** for glass: 14 px.

**Motion:** 150, 240 and 400 ms. The curves never overshoot, so nothing bounces. With reduced motion turned on,
every duration is 0.

**Breakpoints:** phone 768, tablet 1024, laptop 1600, ultrawide 2200 px. **Layers:** header 1000, drawer 2000,
modal 5000, toast 8000, dropdown 99999 (AGENTS.md section 2).

## Contrast (WCAG AA)
The token file lists the text pairs that must reach 4.5:1, and the test checks them in both themes. These pass:
text, muted, `accent-text` and danger on the page and on panels, and `on-accent` on `accent-fill`.

**The four AA failures, fixed in 8.2** (checked in a browser: the World's send button is 5.66:1 in both themes):
| Pair | Was | Fix | Now |
|---|---|---|---|
| White on the brand green (buttons) | 4.06 | Buttons fill with `accent-fill` (`#2f7357`); hover darkens it instead of lightening it | 5.66 |
| Brand green as text | 4.40 | Text uses `accent-text` (`#5fb08f` dark, `#2f7357` light). Borders and dots keep the brand green | 6.87 |
| `dim` text | 3.63 dark, 2.80 light | `dim` raised to `#808a9c` dark and `#676f7d` light | 4.57+ on every panel |
| `warn` text in the light theme | 3.86 | `#8f5f0b` | 5.05 |

The token file now also checks `dim` on `bg`, `panel` and `panel2`, `warn` on `bg` and `panel`, and `accent-text` on
`panel2`, in both themes. In the World, `--accent-text` and `--accent-fill` follow the skin's own accent when a skin
is chosen, so the skins look as before.

**Still open:** magenta is used for the FULL AUTO chip and the outgoing ports. As a border or stroke it passes
(3.88, above the 3:1 for shapes), and it's never text. But magenta belongs to the eye (AGENTS.md section 6), so
whether FULL AUTO and the ports keep it is Shakir's call.

## Hard-coded colours left (2026-11-16)
`python3 design/colour_report.py` counts the six-digit hex colours still typed into each surface (`--list` names
each one). Fallbacks inside `var(--as-…, #…)` don't count. `tests/test_hardcoded_colours.py` keeps every count from
growing; lower its ceiling when a slice moves more.

| Surface | Files | Distinct colours before 8.2 | After this slice |
|---|---:|---:|---:|
| World styles (`assimilis-notes.css`) | 1 | 149 | 128 |
| World script (`assimilis-notes.js`) | 1 | 85 | 85 |
| Classic stylesheet (`style.css`) | 1 | 419 | 419 |
| Desktop pages (`app/*.html`, `app/*.css`) | 8 | 33 | 9 |
| Other web pages (Chappa, devices, share, UWI) | 5 | 82 | 80 |

**What's left, and why:**
* **World styles (128):**
  * 89 are the Settings skins (Charcoal, Poseidon, Catppuccin, Graphite, Codex, Terracotta, Neon). Each is a
    palette of its own, which is the point of a skin. They could move into `tokens.json` as named skins.
  * About 22 are the code editor's syntax colours (two palettes, dark and light).
  * The mascot's pixels and their glow (brand art, AGENTS.md section 6).
  * Dark stages behind media and the brain view (`#0c1118`, `#08090c` and similar). They stay dark in the light
    theme on purpose.
  * The paper and whiteboard colours of the note editor.
  * FULL AUTO's deep magenta (`#b3124f`), for white text at AA. Shakir's call.
* **World script (85):** colours drawn on canvases, which can't read CSS variables directly: the brain view's state
  and group colours, graph-plot curves, the default ink colour, the skin swatches, and the colours of SVGs it
  writes. A later slice can read them from the tokens at start-up with `getComputedStyle`.
* **Classic stylesheet (419):** only the chat-share page (`share.html`) loads it now. The classic shell
  (`static/index.html`) is retired and the World is the only shell (`api/routes.py`, the home choice). Most of the
  419 are the classic skins. **Shakir's call:** move `share.html` onto the tokens and retire `style.css`, or keep
  the classic look for shared chats.
* **Desktop pages (9):** the buddy's mood glows and the overlay's own glass palette (it draws over the user's
  screen), and FULL AUTO's magenta.
* **Other web pages (80):** Chappa (42) and the UWI page (its own course palette) aren't moved yet. The share page
  uses the classic stylesheet. The devices page has only its `theme-color` left, which a meta tag can't take from
  CSS.

## Components
**The voice orb** (built): `webui/static/brand/assimilis-eye.js`, one file for the desktop's character and the
World's prompt bar (`mount(host, { look: 'orb', hud: true, idleStill: true })`). Its states are idle, listening,
thinking and speaking. Idle, it draws once and schedules no frames. It respects reduced motion and stops while hidden.
The button around it keeps its label ("Voice input"), and the plain mic icon stays if the script can't load.

To be built once in 8.2 and used everywhere: buttons, inputs, cards, navigation, modals, toasts, tables, charts,
empty states and loading states (the eye indicators).

## Screenshots
Checked in the desktop app's browser pane on 2026-11-16 (not saved in the repo):
* the World's prompt bar, **Add object** and the brain view in the light theme, with the deep-green fills;
* the desktop quick bar (a static preview of `app/quick.html`) with a user message, a reply, a VPS message and an
  error, all from the tokens.

A saved screenshot of every screen on every platform is still to do (8.8).
