# HES Phase 2: alert channel fan-out

## Contract

Daily pings, reminders and alarms use the person's enabled Device popup,
WhatsApp and Email channels. All three default on, as approved in the HES v2
plan. The setting is stored per person as `alert_channels` booleans, supports
partial updates, rejects unknown keys/non-booleans, and is included as `channels`
in the scoped alerts feed. Disabled/staff identities have no eligible channels.
The existing `alarm_email` key/form IDs are retained; visible UI says Alert email.

The device switch also suppresses foreground Notification and sound fallback.
Browser notification permission is still explicit; existing subscriptions do not
bypass the server switch. Durable history remains visible when channels are off.
Quiet hours, daily budget, deduplication, phone routing and acknowledgements
remain native. Unacknowledged alarms retain the five-minute email follow-up.
Email off disables that follow-up as well. Empty address is not an email opt-out
when the creator has a configured server fallback; the UI states this plainly.
No calls, SMS, emergency/DND override, backup-person contact or paid provider
was added. Phone/browser settings and transport readiness still affect delivery.

## Repairs beyond the saved WIP

- Updated the old fake-push signature to match optional payload routing.
- Definite rejected WhatsApp sends are not counted as accepted.
- An exception in push/WhatsApp does not prevent remaining channels attempting
  the same notice. No retries were added for uncertain sends.
- Generic lockscreen text does not expose task details. Creator email fallback
  cannot be reused for clients.
- New UI saves routing choices only, keeps a draft on failed save, rechecks
  account identity and ignores detached/invalidated form responses.

## Evidence and release

Candidate recovered from `cbc53fb1` onto the live-source snapshot `fbc08b2f`, not
a whole-branch merge. The branch contains unrelated differences and is not a
safe replacement for deploy.

Parent checks: all 269 HES tests; 8 new routing tests; existing HES link/API tests;
33 HES UI/static checks. A real disposable HesStore generated a daily ping and
scheduled reminder, which traversed the real link fan-out to fixture push,
WhatsApp and email, once each. This is not evidence of delivery to physical
phones/mailboxes. Independent signed-in-provider diff review found no blockers;
it did not run parent tests. The delegated UI helper failed at its fixed provider
budget before writing code; the parent completed that work without changing
provider settings or spending limits.

Release must use `controlplane/deploy_live.sh`, including its exact-target test
gate, consistent SQLite backup, health checks and code rollback. Code rollback
does not undo settings writes. Existing user data, XP and channel choices are
not rewritten during this release. Keep the old source fallback and verify
served assets and service state after promotion. Evidence is private under
`/root/.hermes/cache/scratch/hes-alerts-evidence/`.
