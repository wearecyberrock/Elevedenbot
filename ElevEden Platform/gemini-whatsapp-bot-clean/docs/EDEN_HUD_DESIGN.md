# Eden GUI design: work first, Eden within reach

This revision replaces the earlier fixed glass-panel layout and Focus/Exit focus modes. It follows the user's review of the GUI: the whole page scrolls, Eden rests in the top-right corner, and expands into a central conversation when asked.

## One page, one vertical scroll

The browser document owns vertical scrolling. App surfaces, navigation, answers, lists, histories and transcripts grow to their content. No work area is locked to a viewport height. Same-origin app frames and nested legacy frames measure their content and pass that height to their parent; loading, mutations, tab changes and resizing all update the height. Measurements must shrink as well as grow and observers must disconnect on navigation.

Tables and long code may scroll horizontally. Actual terminal emulators keep their operational viewport; ordinary terminal results and logs remain in document flow. Dialogs can contain their content to keep their close control reachable. These exceptions do not turn the app itself into another vertically scrolling window.

## Three clear states

| State | Eden | Content |
| --- | --- | --- |
| Home | Centered reactor with a short introduction | Recent conversation above the composer; compact app launchers below |
| App | One small, accessible reactor button at top-right; Chappa Conversation keeps it centred | Full-width workspace in normal document flow, with a compact app header and app-local navigation |
| Conversation | The same reactor morphs from its corner to the center | One readable conversation column: questions and rich answers above a composer; return control restores the current app |

Clicking Eden or Ctrl/Cmd K opens conversation mode from any app. Escape or “Back to workspace” closes the conversation and restores the same app, form values, focus and scroll position. Closing Eden does not navigate Home. Home remains an explicit global destination. Browser Back/Forward follows destinations and conversation state without reloading the shared core.

The user's Chappa follow-up keeps the red **E.D.E.N. / CHAPPA MODE** face centred in the Conversation view even after messages, command output or Nose results arrive. Other Chappa tabs use the compact core; returning to Conversation restores the same central canvas. A viewport-sized red binary backdrop carries flickering 0/1 streams behind Chappa, including its embedded shell. Embedded documents never create a duplicate effect. Reduced motion shows a static backdrop; low power hides it; hidden pages pause animation. Typing keeps both the face and binary streams alive. The effect never captures pointer input.

Keep the workspace header visible with a labelled Back button. It returns to the previous workspace (or Home) and skips assistant open/close history entries at the same destination. Chappa's own Back button returns through its visited tabs without recreating views, clearing drafts, stopping jobs or starting actions.

## Conversation, not a floating chat widget

Use one conversation history for the Home prompt, Skills and the corner core. Keep questions, answers, progress, failures and actionable links in that history. Output occupies the page above the composer and renders through EdenRender's safe DOM renderer. Long answers expand the page. The composer stays below the conversation, with a clear Send action and Enter/Shift Enter behavior. Focus moves into the prompt on opening and returns to the previous app control on closing. Loading and errors remain visible without covering a completed form.

## App identity and navigation

The shared top bar owns Home, Toolkit, Skills, theme, account and admin System access. Apps own their local navigation. Preserve authorization: clients and staff see their assigned workspace and actions; administrators see system controls. Simplify presentation without changing trade execution, customer replies, tool permissions or server authorization.

- **Wahgwan Bot / WhatsApp:** deep green/teal, familiar message bubbles and doodle background. Bot identity stays visible. Compact grouped navigation replaces a viewport-height scrolling sidebar. Customers, handoffs, bot settings and phone setup use the same hierarchy.
- **Chappa:** dark hacker console, restrained red/green accents, searchable tools and a compact navigation group. Commands, findings and history have room to grow. The map and terminal remain functional.
- **Quantgent:** dark trading surfaces, gold/teal accents, compact Desk / Research / Journal / Connections navigation, full-width data and a stable chart area. Sign-in occupies a simple page card; successful sign-in reveals the desk in the same app document.
- **System / Angel / Catalog:** quiet graphite/blue surfaces and consistent headings, forms and tables. Long activity lists use the page scroll.

Use shared spacing, legible type, restrained borders and one primary action per context. Keep page chrome small; avoid frames around frames and duplicate Home/theme/sign-out controls. On phones, wrap or collapse navigation and stack content without horizontal page overflow. Horizontal data tables retain their own width where necessary.

## Motion and performance

Keep one reactor canvas in the shell. Physically move the same host between the corner and central slot using a 320–400 ms transform/fade; never recreate it on an app switch or conversation toggle. App accents follow the current workspace, including conversation mode. Reduced motion uses a short fade; low-power and missing-canvas modes keep all work and navigation usable. Pause effects when hidden or explicitly disabled. Form focus never pauses Eden: input adds a brief energy pulse without reading field values, including nested same-origin app forms. Do not delay input for an animation.

## Workspace loading

Ignore an iframe's initial blank document and stale load events while its new destination is pending. Interrupted document connections retry the current GET navigation at most twice; a manual Retry remains available. Cancel pending timers and observers when navigating elsewhere or going Home. Healthy app documents stay visible if optional shell presentation fails. Never replay form submissions, commands or orders as part of loading recovery.

## Acceptance checks

1. Tall content scrolls the outer document on desktop, mobile and short-height screens; iframe viewport height follows content and can shrink after a tab change.
2. No active work panel/sidebar/transcript owns an accidental vertical scrollbar.
3. The same core canvas survives navigation and app/conversation toggles; Chappa Conversation remains centred before and after results, while other app views use the top-right position.
4. A long answer grows the page, stays above the composer, and does not scroll inside an answer card.
5. Conversation close restores the same iframe, typed values, focus and page scroll.
6. WhatsApp, Chappa and Quantgent retain their themes; admin/client/staff visibility, browser history, sign-in, low-power and reduced motion continue to work.
7. Back works in the shell and Chappa tabs, drafts and ongoing jobs survive tab changes, and the red binary effect remains decorative and respects power/motion preferences.
