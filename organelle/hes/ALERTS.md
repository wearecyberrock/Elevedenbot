# HES Alerts & reminders

## Delivered
- `/hes#alerts`: scheduled reminder form (140-character text, explicit date/time in HES timezone), cancellation, recent alert inbox, opt-in device notifications, optional user-gesture sound test and disable control.
- Authenticated `GET /v1/hes/alerts` returns only canonical caller data: generated notifications from last seven days (max 50), pending reminders (max 64; the existing scheduler permits 20 pending), HES timezone/quiet state, enablement, four-alert daily budget and server time. `principal_id` allows stale-account responses to be fenced in the client.
- Authenticated `POST /v1/hes/reminders/<id>/cancel` accepts an empty object only and cancels only that caller's pending reminder. Foreign IDs have no effect. Reminder creation reuses the existing `hes/ops` checkin operation, not a second scheduler or database.
- Existing service-backed HES tick and private WhatsApp routing are retained. Generated alerts stay in the inbox even when WhatsApp is disconnected. No transport receipt is invented.
- Account verification on each browser poll, post-response principal fencing, stale-request epoch cancellation on logout/pagehide and generic lock-screen text. Local storage holds per-account opt-in flags and bounded seen keys, never cookies, bearer tokens or notification bodies.

## Escalation (alarm chain)
- Delivery belongs to Wahgwan (`wahgwan_link.notify`): HES only produces pings and escalations, and Wahgwan picks the popup (Web Push), WhatsApp or Gmail.
- Alarms are check-ins, planned activity starts (10 minutes before) and plan deadlines (10 minutes before the end). Each one goes to the open page popup and WhatsApp at once, and appears under Alerts with an Acknowledge button until someone acknowledges it.
- Acknowledge from the page (Acknowledge button or clicking the popup), or reply `ack` in the HES WhatsApp self-chat (acknowledges the newest open alarm).
- An alarm still unacknowledged after 5 minutes is emailed once to `ASSIMILIS_HES_ALERT_EMAIL` through the creator's Google Bridge (`gmail.send`). It is only sent for the creator's account, and quiet hours hold it. The env var must be set on the accounts service; without it the Gmail step is skipped.
- Not built: voice calls, SMS and backup contacts. Web Push (alarms while the page is closed) is still not built, so the popup needs the page open.

## User path
Open https://elevedenbot.tech/hes#alerts. Choose Allow device notifications and grant browser permission. Choose Enable sound & test if desired. Enter reminder text/date/time using the HES timezone shown above, then Schedule reminder. Cancel individual scheduled reminders from the same page. HES Settings controls pings and quiet hours; scheduling a reminder does not silently enable them.

## Important limitations
- Browser page must remain open; this release is not service-worker/Web Push or a native mobile alarm. Permission is granted on the user's device and cannot be preapproved by the server. Some mobile browsers do not support the Notification constructor; the in-page inbox/toast still works and constructor errors do not establish delivery.
- On page reload, audio requires a fresh user gesture. OS sound/notification policies can suppress output. No physical-device permission, audibility or lock-screen delivery was tested.
- Existing scheduler scans approximately every 60 seconds; open-page notification polling is every 30 seconds and browsers can throttle background tabs. This is not an exact-second wake-up alarm.
- Existing quiet hours, pings opt-out, four-alert daily budget and reserved morning/nightly slots remain. Pending checkins more than two hours late expire. A reminder may be deferred/suppressed by those policies; the UI states that plainly.
- First poll seeds history without replaying old alerts; only unseen generated alerts no more than two minutes old can trigger a device alert on subsequent polls. Already-generated rows are history, NOT a WhatsApp/device delivery receipt.
- No new external messages, recurring jobs, other-account opt-ins or phone destinations were created as verification.

## Verification
- RED observed before store/API/browser implementation.
- HES complete unit suite: 250 tests passed, including scoped inbox, cancellation, persistence, quiet hours and opt-out.
- Browser UI suite: 14 tests passed, including actual page handlers against fixture APIs for scheduling/cancelling, opt-in, private device-notification payload, duplicate suppression, quiet handling, account-change shutdown and phone viewport.
- Changed-file static contracts: 5 tests passed. Full static suite still has two preexisting stale assertions against untouched tools-menu/legacy-client-navigation code; not claimed green.
- Link/API suite: 12 of 13 passed, including new authenticated routes, rejected foreign selectors and bad write Origin, and socket-backed HES tick-to-private-line fixture. The remaining test expects an old approval reply phrase in untouched link/pipeline behaviour. No approval controls were changed to satisfy it.
- Stabilized quick-log fixture's dynamic event-node click by dispatching the current DOM node after its asynchronous refresh. This is handler coverage, not a new physical-pointer guarantee.
- Production accounts service restarted and verified active with zero restart loops; WhatsApp and owner bridge units remained active.
- Public JS/CSS served HTTP 200, byte-equal to edited assets, Cache-Control no-store.
- Public authenticated alerts API returned 200 and the canonical principal, using a temporary operator-issued creator verification session that was revoked in finally. Anonymous read returned 401; forged account selector returned 400. This is not a user password-login or real recipient device-notification test.

## Rollback
Original production source files are preserved under `/root/workspace/hes-alerts-backup-20261030T003125Z/`. Restore only this feature's listed store/API/HES asset changes, preserving unrelated dirty work; restart `assimilis-accounts.service` after restoring backend Python. No database schema migration was added. Cancelled reminders remain cancelled if source is rolled back; do not restore another user's database to undo a UI feature.
