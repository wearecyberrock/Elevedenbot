# Assimilis website installation

## Integration

Load `static/assimilis-install.css` after the main styles, and
`static/assimilis-install.js` after `static/pwa-startup.js` (deferred scripts in
that order are supported). Keep the existing root-relative-to-mount manifest
link, e.g. `manifest.json` at `/assimilis/manifest.json`, rather than linking
`static/manifest.json`: the manifest's relative URLs intentionally resolve from
the app mount. The existing manifest handler serves the file from `static/`.
The parent integration owns index inclusion; this module does not change index,
backend routing, service workers, authentication, or deployment configuration.

All `[data-dashboard-link]` controls become icon-only **Install Assimilis**
controls with accessible labels and tooltips. A download/install SVG replaces
the old dashboard icon. A window capture listener suppresses old inline and
bubbling click handlers, including clicks on SVG children. Native dashboard
status polling may still run, but cannot keep these controls hidden or renamed:
an idempotent, disconnect-during-repair observer restores them without a
self-triggered mutation loop. Dynamically inserted controls are covered too.
No chat draft, session state, storage, or URL is changed.

## User-visible behavior

The native modal dialog supports keyboard focus containment, Escape, explicit
Close, outside/backdrop click, and focus restoration to its opener. It inherits
light/dark brand tokens and scrolls on narrow screens.

The browser owns install eligibility. `HermesPWA` remains the single owner of
the deferred `beforeinstallprompt` event. Opening the popup never prompts:
only clicking the popup's **Install Assimilis** button invokes
`HermesPWA.promptInstall()`, and only when that event is available.

- **Available:** offer the browser's install prompt.
- **Accepted:** report acceptance and wait for the browser; do not equate an
  accepted prompt with installation completion.
- **Installed / standalone:** report installation or app mode based on browser
  signals; do not offer another installation.
- **Dismissed:** report dismissal; a new browser install event enables retry.
- **Unavailable / failed:** give honest menu instructions, without pretending
  an installer was downloaded or an OS icon was created.

Instructions cover iOS Safari Share → Add to Home Screen, desktop Chrome/Edge
installation, Android Chrome/Edge, and manual Windows taskbar/macOS Dock
pinning. Menu wording varies by browser/OS. Installation generally requires
HTTPS and browser eligibility; a bookmark is the fallback. A website cannot
silently pin itself to the taskbar. Installation does not install a local AI
engine, grant offline inference, create a new identity, or bypass existing
sign-in requirements.

## Manifest and artwork

`static/manifest.json` uses the Assimilis name, relative `id`, `scope`, and
`start_url`, preserving a deployment such as `/assimilis/`. Its new-chat
shortcut also remains within that mount. The service worker and authenticated
app route are unchanged.

`assimilis-app-192.png` and `assimilis-app-512.png` are rasterized from the real
`static/favicon.svg`: black background, red A, existing cyan offset. The source
SVG is drawn at 80% on an opaque black square to provide maskable safe padding.
No old Hermes raster logo is used. For Apple-specific icon metadata, integration
may point the existing apple-touch-icon link at the 192px Assimilis PNG.
Existing upstream Hermes MIT license and attribution files are unchanged.

## Verification

Run from the WebUI root:

```sh
node --test tests/test_assimilis_install.cjs
```

The suite uses existing Puppeteer and Chrome, with every browser request
intercepted against an isolated `https://assimilis.test/assimilis/` fixture. It
reads real index buttons, the actual install module/styles, actual
`pwa-startup.js`, and the actual dashboard status sync function from `ui.js`.
Install events are explicitly stubbed; no live session, account, backend,
credentials, or local dashboard is accessed. Tests cover desktop/mobile popup,
Escape/backdrop/Close and focus restore, no navigation or draft loss, prompt
acceptance/dismissal/retry, installed/standalone state, unavailable guidance,
prefix-safe manifest/PNG dimensions, compact icon labels, light/dark surfaces,
dynamic controls, and observer quiescence after native status mutation.

TDD evidence: the first test failed on the existing `Hermes Dashboard` label;
subsequent red slices failed on native-status relabeling, missing prompt action
and instructions, old `Hermes` manifest name, overflowing compact labels, and
incorrect light-theme surface. Each was executed before its corresponding fix.
These fixtures prove integration behavior, not actual OS installation or real
Safari UI. Manual checks on a supported HTTPS deployment and physical devices
remain necessary to validate browser eligibility and final OS placement.

## Owner rollout verification

The live index now includes the install module and styles, versioned manifest,
and new Assimilis Apple touch artwork. Parent testing found the native global
reset placed the modal at the top-left; a failing real-stylesheet regression
was added and `margin:auto` restores centered layout. The install suite now has
10 passing tests; install/account/dashboard/gate suites together have 16 passes.

Eight checks also passed against the running loopback WebUI: real install
controls/modal, no localhost navigation, desktop/mobile instructions, draft
preservation, 320px bounds, branded manifest content type, Chrome manifest parse
with no errors and no page JavaScript errors. External CDN requests were blocked
in that diagnostic harness; two earlier live attempts timed out, so this is not
a blanket claim that all network timing is reliable. Public forged identity
headers still redirect to login (302). No service was restarted.

The real-device browser/OS must still confirm final installation and pinning.

