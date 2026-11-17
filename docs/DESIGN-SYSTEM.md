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
* **Not yet:** the World's object styles, Settings (`style.css`), the desktop pages, the account pages and the
  other static pages. They move in 8.2.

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

**Pairs in use today that fail AA**, to fix in 8.2:
| Pair | Dark | Light | Fix |
|---|---|---|---|
| White on the brand green (`on-accent` on `accent`: buttons) | 4.06 | — | Fill buttons with `accent-fill` (`#2f7357`, 5.66) |
| Brand green as text (`accent` on `bg`) | 4.40 | — | Use `accent-text` (`#5fb08f`, 6.87) for text |
| `dim` text on `bg` | 3.63 | 2.80 | Use `dim` only for disabled items, or raise it |
| `warn` text on `bg` | — | 3.86 | A darker light-theme amber |
| Magenta on navy | 3.88 | — | Magenta is the eye, never text |

## Hard-coded colours left (2026-11-16)
Distinct six-digit hex colours still written by hand: `assimilis-notes.css` 149, `assimilis-notes.js` 85,
`style.css` 419 (mostly the Settings skins), the desktop pages 39, and the other static pages 82. 8.2 replaces them
with tokens and lists any that must stay (the brand art, for example).

## Components
**The voice orb** (built): `webui/static/brand/assimilis-eye.js`, one file for the desktop's character and the
World's prompt bar (`mount(host, { look: 'orb', hud: true, idleStill: true })`). Its states are idle, listening,
thinking and speaking. Idle, it draws once and schedules no frames. It respects reduced motion and stops while hidden.
The button around it keeps its label ("Voice input"), and the plain mic icon stays if the script can't load.

To be built once in 8.2 and used everywhere: buttons, inputs, cards, navigation, modals, toasts, tables, charts,
empty states and loading states (the eye indicators).

## Screenshots
None yet. They come with 8.2, a screenshot of each screen before and after.
