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

**The helper's violet** (decided 2026-11-17, `docs/COMMAND-DECK.md`): violet `#9051e1` (oklch 0.58 0.21 300) and
`#bb94f4` mark the three places Assimilis itself acts: the helper, the command deck and the brain. Screens use it
through the `helper` roles below, never the brand value. Green stays the brand and "working"; magenta stays the eye
and "needs you". Shakir can reverse it in `tokens.json` ("helper").

**Colour roles**, with dark and light values: `bg`, `panel`, `panel2`, `hover`, `line`, `line2`, `text`, `muted`,
`dim`, `accent`, `accent2`, `accent-text`, `accent-fill`, `on-accent`, `ok`, `warn`, `danger`, `wire`, `grid`,
`glass`, `hairline-color`, `glow`, and the helper's `helper` (violet text and lines), `helper-fill` (under white
text), `helper-line` and `helper-glow`.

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

**The skins, fixed in the accessibility pass (8.5, 2026-11-17):** every skin now passes AA in both themes. Before,
most fell below it somewhere: a skin used its own accent as text and as the fill behind white text, and its `dim`
text was low on panels. Each skin now sets its own values in `design/tokens.json` (`skins.<id>.dark` and `.light`),
the way the default theme does:
* a raised `dim`;
* its own `accent-text` where the accent is too light or too dark to read;
* an `on-accent` label in the skin's background colour (or the dark text colour) where white on the fill was low,
  keeping the fill. The fill is deepened only where neither label passes (Graphite, Neon's light theme);
* in five dark themes its own red (`danger`), and in four light themes its own `cyan`.

The accent stays as it was for borders, dots and wires, so the skins look the same.

| Skin | Lowest pair before | Lowest pair now (dark, light) |
|---|---|---|
| Charcoal | 3.89 (dim on panels) | 4.61, 4.60 |
| Graphite | 3.14 (dim) | 4.61, 4.62 |
| Poseidon | 2.54 (accent as text, light) | 4.63, 4.62 |
| Catppuccin | 1.86 (accent as text, light) | 4.62, 4.61 |
| Codex | 2.59 (white on accent) | 4.61, 4.64 |
| Terracotta | 3.33 (accent as text, light) | 4.62, 4.55 |
| Neon | 3.28 (dim) | 4.70, 4.60 |

`tests/test_design_skins.py` checks 23 pairs per skin and theme: text, muted, dim and `accent-text` on the page and
panels, `on-accent` on `accent-fill`, and cyan, ok, warn and danger on the page and panels.

**The default red** went from `#e5534b` to `#e55f58` in the dark theme, so red text passes on `panel2` too (4.29 before,
4.61 now). The token file checks red on `bg`, `panel` and `panel2`.

**The dark stage:** the brain view stays dark in the light theme. It now takes its colours from the `stage` tokens
(`--as-stage-bg`, `--as-stage-glass`, and `--as-stage-<role>`, the dark theme's text, muted, dim, line, accent-text,
ok, warn, danger and cyan), which the light theme never overrides. Before, the light theme's dark text landed on the
dark stage. Now its stats and legend read at 7.3–8.5:1 in both themes.

**Still open:** magenta is used for the FULL AUTO chip and the outgoing ports. As a border or stroke it passes
(3.88, above the 3:1 for shapes), and it's never text. But magenta belongs to the eye (AGENTS.md section 6), so
whether FULL AUTO and the ports keep it is Shakir's call.

## Accessibility (8.5, 2026-11-17)
**What was checked,** in the desktop app's browser pane, with transitions turned off so nothing was measured
mid-fade:
* **Contrast:** 2,624 pieces of text in the World, across the 8 skins in both themes, each against the background it
  actually sits on. The failures were the skins (above), the memory panel's red error text, the code object's error,
  the graph object's readout, and the brain view in the light theme. All are fixed, and a re-run found none.
* **Names:** every button, field and control the World draws was checked for a name a screen reader can say.
* **Keyboard:** which controls Tab can reach, and whether Enter or Space works them.

**What changed:**
* The sidebar's canvas and object rows were click-only. They are now buttons (`role="button"`, `tabindex="0"`), and
  the open canvas is marked `aria-current`.
* A group's caret is a real button that says "Collapse <group>" or "Expand <group>" and reports `aria-expanded`.
* A group's rename and delete buttons show when the keyboard is on the group, not only on hover.
* The zoom readout ("100%") resets the view. It is now a button named "Zoom level; reset to 100%".
* The graph object's two fields are named "Function f(x)" and "Value of x".
* One handler makes Enter and Space click anything marked `role="button"` that isn't already a real button, link or
  field.
* These rows, the caret and the zoom readout get the same focus ring as the shared components, in `accent-text`.

`tests/test_accessibility.py` checks the stage's contrast, the roles, names and focus rings, and runs the key handler
in Node.

**Not done:**
* A screen-reader pass with VoiceOver or NVDA. The names were read from the page, not heard.
* The canvas itself: objects on it are moved with a mouse or a finger, and there is no keyboard way to move or wire
  them yet.
* The classic stylesheet, Chappa and the UWI page were not checked (see "Hard-coded colours left").
* The desktop app's own windows were checked only through their static pages.

## Hard-coded colours left (2026-11-17)
`python3 design/colour_report.py` counts the six-digit hex colours still typed into each surface (`--list` names
each one). Fallbacks inside `var(--as-…, #…)` don't count. `tests/test_hardcoded_colours.py` keeps every count from
growing; lower its ceiling when a slice moves more.

| Surface | Files | Distinct colours before 8.2 | After the first slice | After the second | After the third |
|---|---:|---:|---:|---:|---:|
| World styles (`assimilis-notes.css`) | 1 | 149 | 128 | 21, then 20 (8.5) | 15 |
| World script (`assimilis-notes.js`) | 1 | 85 | 85 | 71 | 71 |
| Classic stylesheet (`style.css`) | 1 | 419 | 419 | 419 | 419 |
| Desktop pages (`app/*.html`, `app/*.css`) | 8 | 33 | 9 | 9 | 0 |
| Other web pages (Chappa, devices, share, UWI) | 5 | 82 | 80 | 80 | 80 |

**The third slice (2026-11-17)** moved three things onto `tokens.json`, each with the value it had by hand:
* **The desktop's overlay and character** (`overlay.css`, `buddy.html`): a new `overlay` block, written as
  `--as-overlay-*` (glass, edge, text, dim, link, button text, chart axis). The overlay draws over the user's own
  screen, so it has one palette in both themes. Both pages now load the desktop's copy of the token file.
* **The World's media stages** (the media preview, the audio waveform, the video stage and the image preview):
  `stage.media`, written as `--as-stage-media-*`. Dark in both themes, like the brain's stage.
* **FULL AUTO's fill** (`#b3124f`): the role `full-auto` (`--as-full-auto`), used by the World's chip, the quick
  bar and the character's AUTO badge. Whether FULL AUTO keeps the magenta is still Shakir's call; it is now one
  line to change.

Checked in a browser on a scratch server: every colour that moved reads back as the same value, in the dark and
the light theme. Not checked: the desktop app's own windows (Electron wasn't run), only their pages.

**What's left, and why:**
* **World styles (15):**
  * The mascot's pixels and their glow (brand art, AGENTS.md section 6).
  * The paper and whiteboard colours of the note editor.
  * FULL AUTO's lighter pink text (`#ff8fb8`) and black on a cyan badge.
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
* **Desktop pages (0):** nothing left by hand.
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
The saved set (8.8), taken on 2026-11-17 from this checkout by `python3 design/screenshots.py`:

| File | What it shows | Size (px) |
|---|---|---|
| `docs/screenshots/components-dark.png` | The component gallery (`static/design-system.html`), dark | 1280 × 2000 |
| `docs/screenshots/components-light.png` | The same, light | 1280 × 2000 |
| `docs/screenshots/components-phone.png` | The same at phone width | 375 × 1600 |
| `docs/screenshots/world-dark.png` | The World, empty, dark | 1440 × 900 |
| `docs/screenshots/world-light.png` | The same, light | 1440 × 900 |
| `docs/screenshots/world-phone.png` | The World at phone width | 375 × 812 |
| `docs/screenshots/devices-dark.png` | The devices page (`/devices`), signed out | 1280 × 900 |
| `docs/screenshots/devices-phone.png` | The same at phone width | 375 × 812 |
| `docs/screenshots/signin-dark.png` | The sign-in page (`/assimilis-login`) | 1280 × 900 |
| `docs/screenshots/signin-phone.png` | The same at phone width | 375 × 812 |
| `docs/screenshots/desktop-quick.png` | The desktop app's quick bar (`app/quick.html`), as a plain page | 760 × 560 |
| `docs/screenshots/core-idle.png` | The Core (the World's brain depth), idle, on invented sample data | 1440 × 900 |
| `docs/screenshots/core-thinking.png` | The same, thinking: branching filaments out to the tool, memory and record nodes it is reading, and on into a store's memories | 1440 × 900 |
| `docs/screenshots/core-amber.png` | The same, idle, in the amber theme | 1440 × 900 |
| `docs/screenshots/core-phone.png` | The Core at phone width | 375 × 812 |

* **What's in them:** each screen's empty or signed-out state. The script serves the files itself and has no API
  behind it, so no one's data appears. The devices page alone gets an invented list ("Sample phone", "Sample
  laptop", "Sample tablet"), so its list shows rather than an error. The Core's four shots get invented answers
  too (`SAMPLE_*` in the script: a server of "Example" parts, three example memory stores, a day's spend of $1.84,
  and three promises such as "Call Sam"), switched on for those shots only. The promise times are set from the
  moment the shot is taken, so "next: Call Sam" shows a different hour on each retake.
* **To retake them:** `python3 design/screenshots.py` (or name the shots to retake). It takes about five minutes. The
  script:
  * serves `webui/` on a free port on 127.0.0.1, with the VPS's own paths for `/devices`, the sign-in page and the
    desktop's pages;
  * runs the Chrome already on the Mac, headless, with a new throwaway profile for each shot;
  * shows each page in a frame of the shot's size and holds the shot back for a set wait (15 s for the World, so its
    start-up finishes; 17 s for the Core), then crops with `sips`. Headless Chrome won't go narrower than about
    500 px, so this is also how the phone shots get a true 375 px width;
  * for the Core's shots, runs set steps on the frame's own `AssimilisWorld` at set times: `depth('brain')` at 9 s,
    then the theme (`coreTheme('amber')`) or the thinking state with up to eight nodes marked as being read.
* **Seen while taking them:** at phone width the zoom controls sit just above the prompt bar, where the mascot walks,
  and one take caught the mascot on top of them (the saved `world-phone.png` has it at the left). Left as it is, for
  Shakir to decide.
* **Checked by** `webui/tests/test_design_screenshots.py`: every file listed here exists at its size, and the table
  and the script list the same shots.
* **Not in the set:**
  * the phone apps (none yet);
  * the desktop app's own windows in Electron, since they need `npm install`. The quick bar here is the same page
    without the app around it;
  * the World with objects on it, and the brain view. Those need a signed-in World with data. They were checked by
    hand in the browser pane on 2026-11-16 (the prompt bar, **Add object** and the brain view in the light theme), but
    not saved.
