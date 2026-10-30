# Model access dialog refresh

The shared model-access adapter now provides the same responsive dialog styling
for owner, client and account-page entry points. The design uses the installed
Linear-style guidance for spacing, hierarchy and restrained surfaces, while
inheriting Assimilis/native theme tokens rather than copying another brand.
No new dependencies, remote fonts, services or writable memory stores were added.

## Changes

- Fixed header with a labelled 44px close control; scrollable content and a fixed
  primary-action footer keep Save, Unlock and Use reachable on short screens.
- Separate paid API and subscription usage summaries replace the long opening
  paragraph. Limits/privacy details remain available through disclosure.
- Searchable touch-friendly model checkboxes replace the ten-row native multi-
  select. A hidden native select remains the authoritative form selection;
  filtering preserves selected options and the existing configure payload.
- Explicit creator/recipient guidance; unlocked recipients see their shared-model
  chooser first and can reveal the password form through Enter password.
- Scoped styling travels in the shared adapter, so the account portal receives
  the same design without depending on chat-only CSS. Both native chat and the
  account page reference cache revision `shared-access-design-v5`.

## Verification

17 selected browser checks pass: shared dialog (3), existing sharing flows (4),
composed mobile chrome (3), account/navigation (6) and creator badge (1).
Tests use synthetic data and cover 320/390/1440px widths, short mobile height,
native light/dark themes, checkbox/filter selection persistence, external-footer
form submission through the existing configure/unlock assertions, recipient form
reveal/focus, Escape, close-focus restoration and unsent draft preservation.
JavaScript parsing and Git whitespace checks also pass.

A separate signed-in OpenAI Codex review of the diff returned passed=true, with
empty security_concerns and logic_errors. The initially selected reviewer failed
before inspection because its provider had exhausted its workspace budget; that
failed call is not counted as review evidence. Nonblocking suggestions included
additional error/retry coverage and configurable browser dependency paths.

The supplied screenshot and generated fixture previews were inspected through
the existing signed-in image route after the normal vision tool was unavailable.
An initial screenshot pass exposed hidden primary actions; the fixed footer was
added and tested before release. Fixture screenshots are not live grant tests.
Evidence: `/root/.hermes/cache/scratch/model-access-evidence/`.

No passwords, account grants, provider credentials, quota configuration, client
personalities or active conversations were changed. No real configure/unlock
request was submitted. The deployed asset must be read back byte-for-byte after
promotion; active browser tabs need a refresh rather than a forced reload.

## Rollback

Revert the scoped UI commit or restore the previous shared adapter plus the two
HTML cache references. No data migration or service restart is required. Preserve
unrelated working-tree changes and all current account/session stores.
