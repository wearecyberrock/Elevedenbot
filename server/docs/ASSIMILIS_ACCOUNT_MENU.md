# Assimilis profile and settings menu

## Contract routing and scope

UI-only brand-layer change governed by `AGENTS.md`, `docs/CONTRACTS.md`,
`docs/UIUX-GUIDE.md`, `DESIGN.md`, and `docs/GUIDELINES.md`. No backend,
index, service, tenancy, auth configuration, or native theme-engine changes.
Assimilis is Shakir's product; Hermes attribution remains Nous Research.

## Clipping fix

The original 44px navigation targets exceeded the available vertical space:
at 1024×640 the settings control occupied y=635–679. The taskbar in the
reported image exposed the symptom; shrinking the buttons is not the fix.
An inner `.as-nav-scroll` now contains the navigation stack, with nonshrinking
buttons. The original settings gear stays outside that stack at the bottom.
The same structure is used inside the native mobile sidebar. Nodes are moved,
not cloned, preserving native handlers. A child-list observer collects nodes
that native tab-order reconciliation moves back to the outer container.
Native visibility classes, native settings destination, and mobile sidebar
open/close behavior remain owned by Hermes.

## Identity and destinations

Opening either native settings gear displays a modal profile/settings dialog.
The account and selected agent profile are explicitly separate:

- Request: `GET api/auth/status` resolved against `document.baseURI` (keeps
  `/assimilis/` mount prefix), same-origin credentials, `cache: no-store`.
- Existing endpoint response consumed: `{logged_in: boolean, user?: string,
  auth_type?: string}`. Only a nonempty `user` string with `logged_in === true`
  is displayed. The `username` key is deliberately not consumed.
- `auth_type === 'trusted'` on a logged-in response displays “Trusted proxy”.
  No developer/admin/owner role is inferred.
- Missing identity or failed fetch displays “Account unavailable”; a response
  without `logged_in === true` displays “Not signed in”. No names are guessed.
- Selected profile comes from `S.activeProfile`, falling back to
  `S.session.profile`, otherwise “Unavailable”. This is not an account identity.
- Each open fetches fresh identity; a response from a closed dialog is ignored.
- Settings replays the original settings control's native click handlers.
- Agent profiles clicks the original profile control in the same navigation.
- Appearance / theme routes to native Settings and its appearance section via
  `switchSettingsSection('appearance')`; it does not implement theme controls.
  If `#settingsTheme` is absent, the entry is disabled and marked “Coming soon”.
- Unimplemented account preferences are disabled, labelled “Coming soon”.

**Backend contract needed from parent: none beyond the existing endpoint above.**
No new endpoint or backend modification is needed.

## Accessibility and state

Native modal dialog semantics provide background inertness. The dialog has an
accessible heading, focus enters the first action, Tab/Shift+Tab wrap between
enabled controls, Escape and backdrop clicks dismiss, and closing restores
focus to the originating gear. Identity values use `textContent`, not HTML.
The dialog is viewport-bounded and internally scrollable. Composer/session
state is never written by this layer; drafts survive opening and dismissing.

## Verification

Run `node --test tests/test_assimilis_account.cjs`.

The dependency-free test file uses the already installed Puppeteer/Chrome.
Every request is intercepted: HTML and styles come from local static files,
native scripts are stripped, the actual brand JavaScript is injected, and
identity APIs are fixtures. Native panel dispatch is observed with a shell
stub. No live server, real auth, session state, or mutating endpoint is touched.
This proves local UI behavior, not end-to-end backend/native panel loading.

Strict TDD evidence:

1. Rail regression failed before implementation: settings bottom 679 > 640.
2. Rail implementation passed that regression.
3. Account behavior test failed before implementation because the account
   dialog did not exist; after implementation it passed.

Coverage includes native navigation listeners, tab reorder rewrapping,
Tools/GO neighbors, trusted username rules, signed-out/missing-user cases,
profile fallback, focus trap in both directions, Escape/backdrop focus return,
native Settings/Profiles/Appearance routing, draft retention, and dialog bounds
at desktop 1440px and narrow 320px/280px widths, all at 640px height.

Local screenshots are emitted under `$ASSIMILIS_EVIDENCE` (default scratch):
`assimilis-account-before-desktop.png`, `assimilis-account-before-320.png`,
`assimilis-account-after-desktop.png`, and `assimilis-account-after-{1440,320,280}.png`.
The desktop before screenshot is captured during the failing baseline run with
`EVIDENCE_PHASE=before`; narrow baseline evidence was captured using the original
backed-up assets in the same intercepted harness.

Parent owns cache busting, deployment/restart decisions, and authenticated
post-rollout review. This change makes no broader tenancy-readiness claim.
