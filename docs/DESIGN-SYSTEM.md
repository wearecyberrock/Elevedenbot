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
| `webui/static/brand/assimilis-skins.css` | The World's skins (Settings > Theme) and their menu swatches. Only the World loads it, after the tokens |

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
* **8.2, second slice (2026-11-17):**
  * The World's seven skins (Charcoal, Graphite, Poseidon, Catppuccin, Codex, Terracotta, Neon) moved from
    `assimilis-notes.css` into `tokens.json` (`skins`). The build writes them to `brand/assimilis-skins.css`. The
    menu's swatches come from the same file, so the script keeps only the skins' names.
  * The code editor's syntax colours moved into `tokens.json` (`code`, dark and light) and reach every platform as
    `--as-code-*`, `as_code_*` and `codeKw`.
  * Checked in a browser: every colour variable and syntax colour, for every skin in both themes (496 values), is
    the same as before, except one fix:
    * Graphite and Codex had `--cyan: var(--cyan)`, which names itself. CSS treats that as invalid, so the two
      skins had no cyan at all.
    * They now keep the default cyan, as the rule meant. A test stops a skin naming itself again.
* **8.2, the shared components (2026-11-17):** `brand/assimilis-components.css`, the gallery page and the devices
  page on them (see Components).
* **Not yet:** the classic stylesheet, the chat-share page, the UWI page, Chappa, and the sign-in and account pages'
  own copy of the skins (`webui/deployment/login.css`, `account.css`) (see "Hard-coded colours left").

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

**The skins (measured 2026-11-17):** most skins fall below AA somewhere. A skin uses its own accent as text and as
the fill behind white text. Their dim text is also low on panels.

| Skin | Dark theme below 4.5:1 | Light theme below 4.5:1 |
|---|---|---|
| Charcoal | dim on panels (3.89–4.27) | accent as text (4.28–4.47) |
| Graphite | dim (3.14–3.99), accent as text (3.40–4.32), white on accent (4.47) | accent as text (4.09–4.47), white on accent (4.47) |
| Poseidon | dim on panels (3.87–4.34), white on accent (2.77) | accent as text (2.54–2.77), white on accent (2.77) |
| Catppuccin | dim (3.03–3.84), white on accent (2.03) | accent as text (1.86–2.03), white on accent (2.03) |
| Codex | dim on panels (3.70–4.31), white on accent (2.59) | all pass |
| Terracotta | dim (3.55–4.27), accent on panel2 (4.45), white on accent (3.63) | accent as text (3.33–3.63), white on accent (3.63) |
| Neon | dim (3.28–3.66), white on accent (3.67) | accent as text (3.37–3.67), white on accent (3.67) |

`tests/test_design_skins.py` lists these and fails if a new one appears, or if one is fixed and still listed. The
fix follows the default theme's: each skin gets its own `accent-text`, `accent-fill` and `on-accent`, and a
raised `dim`, keeping its accent for borders and dots. That's the accessibility pass (8.4).

**Still open:** magenta is used for the FULL AUTO chip and the outgoing ports. As a border or stroke it passes
(3.88, above the 3:1 for shapes), and it's never text. But magenta belongs to the eye (AGENTS.md section 6), so
whether FULL AUTO and the ports keep it is Shakir's call.

## Hard-coded colours left (2026-11-17)
`python3 design/colour_report.py` counts the six-digit hex colours still typed into each surface (`--list` names
each one). Fallbacks inside `var(--as-…, #…)` don't count. `tests/test_hardcoded_colours.py` keeps every count from
growing; lower its ceiling when a slice moves more.

| Surface | Files | Distinct colours before 8.2 | After the first slice | After the second |
|---|---:|---:|---:|---:|
| World styles (`assimilis-notes.css`) | 1 | 149 | 128 | 21 |
| World script (`assimilis-notes.js`) | 1 | 85 | 85 | 71 |
| Classic stylesheet (`style.css`) | 1 | 419 | 419 | 419 |
| Desktop pages (`app/*.html`, `app/*.css`) | 8 | 33 | 9 | 9 |
| Other web pages (Chappa, devices, share, UWI) | 5 | 82 | 80 | 80 |

**What's left, and why:**
* **World styles (21):**
  * The mascot's pixels and their glow (brand art, AGENTS.md section 6).
  * Dark stages behind media and the brain view (`#0c1118`, `#08090c` and similar). They stay dark in the light
    theme on purpose.
  * The paper and whiteboard colours of the note editor.
  * FULL AUTO's deep magenta (`#b3124f`), for white text at AA. Shakir's call.
* **World script (71):** colours drawn on canvases, which can't read CSS variables directly. They are:
  * the brain view's state and group colours;
  * graph-plot curves and the default ink colour;
  * the colours of SVGs it writes, such as the mascot.

  About a dozen mid-tone colours repeat across groups, apps, frames and the brain view. They could become a
  categorical palette in `tokens.json`, read at start-up with `getComputedStyle`. Many are also saved with objects
  (a frame's colour, a curve's colour), so the saved values would stay hex.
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

**The shared components** (8.2, 2026-11-17): `webui/static/brand/assimilis-components.css`, loaded after the
tokens. Every value in it is a token; the only colour written is black, which darkens a filled button on hover.
| Component | Classes |
|---|---|
| Buttons | `.as-btn`, with `.primary`, `.danger`, `.ghost` and `.sm`; on `<button>` or `<a>` |
| Fields | `.as-input` on `<input>`, `<select>` and `<textarea>`; `.as-field` wraps a label and its field; `aria-invalid="true"` turns the border red |
| Options | `.as-option`: a card around a radio or checkbox, outlined when chosen |
| Surfaces | `.as-card`, `.as-list` (rows as cards), `.as-header` (a page's top bar) |
| Messages | `.as-note` and `.as-chip`, each plain or `.ok`, `.warn`, `.danger`; `.as-toast` |
| States | `.as-empty`; `.as-loading` is the eye assembling (`brand/assimilis-eye-loading.svg`, AGENTS.md section 6) |
| Data | `.as-table` (`.num` cells line up figures), `.as-code`, `.as-kbd` |
| Dialogs | `.as-modal` inside `.as-backdrop` |
| Text | `.as-page` (the body), `.as-muted` |

* **Keyboard:** every control gets one focus ring, in `accent-text`, and only for the keyboard (`:focus-visible`).
* **Touch:** on a touch screen, buttons and fields are at least 44 px tall (small buttons 40 px).
* **Contrast:** white text sits only on `accent-fill`, and red text only on `panel`. Both pairs are checked in the
  token file. On `panel2`, the red would be 4.29:1.
* **The gallery:** `webui/static/design-system.html` shows every component; `?theme=light` shows the light theme.
  * Checked in a browser on 2026-11-17: all 69 pieces of text pass AA in both themes.
  * At 375 px it has no sideways scroll, and its buttons are 44 px.
  * The screenshot set will be taken from it.
* **Who uses them:** the devices page (`/devices`) is made only from them now. Its own style block is layout,
  with no colours.
* **Not yet:**
  * The World keeps its own `.o-btn` and `.aw-btn`, which match these.
  * The desktop's setup and welcome pages keep their styles in `quick.css`, which reads the same tokens. Moving them
    onto the shared file needs `scripts/sync-brand.js` to copy it, and a check in the desktop app.
  * Navigation and charts aren't components yet.

## Screenshots
Checked in the desktop app's browser pane on 2026-11-16 (not saved in the repo):
* the World's prompt bar, **Add object** and the brain view in the light theme, with the deep-green fills;
* the desktop quick bar (a static preview of `app/quick.html`) with a user message, a reply, a VPS message and an
  error, all from the tokens.

A saved screenshot of every screen on every platform is still to do (8.8).
