# Eden RBAC and bot architecture review

Reviewed repository HEAD `4e76816a589d0f7b94c852c365fe63cda3b67b05` (October 10, 2026), together with its preceding role, duplication, and manual-start commits. The subsequent learning-data commit `a280486` was incorporated without changing its counters or assignments. The completed local release is documented in `RELEASE-2.1.0.md`.

## Audit findings and improved proposal

The latest commit improves Chromium lock recovery, explains the Burmonte cards, and extends the task interface. It does not resolve the security or bot-identity boundaries in the proposed blueprint.

| Area | Before this refactor | Implemented behavior |
| --- | --- | --- |
| Registry visibility | Hub hides specialist bots from ordinary users; platform returns assigned bot records with instructions | All authenticated users see bot and tool metadata, with permission status. Non-admin catalogue responses exclude instructions and provider bindings. |
| System administration | Global HTTP APIs and Socket.IO already require admin; Burmonte master HTML is available to assigned staff/owners | System console stays admin-only. Legacy Burmonte URL redirects ordinary members into the appropriate guarded bot view. |
| Logic editing | Owners can PUT playbooks/stored prompts, approve lessons, invoke `cmd: learn`, and duplicate instances | Those actions require admin. Owner dashboard exposes operational allowances, enable/disable, phone controls and scoped staff management. |
| Authentication | Configured administrator passwords still accept `123` and `admin`; WhatsApp checks trust creator-like names | Configured admin password is authoritative. Creator alias is reserved. WhatsApp command authorization uses verified phone numbers, never display names. |
| Burmonte identity | One primary runtime plus two hub entries: engineering console and business desk | One canonical `business:primary` bot card, with owner/staff views. Admin can enter the engineering console from its bot dashboard. |
| Specialists | Chappa and Quantgent already have separate bot IDs but share tenant `system` | Top-level records have tenants `chappa` and `quantgent`; access can be assigned independently. |
| Tool execution | Platform tools depend on bot assignment; no per-user narrowing | Bot scope and tool assignment remain mandatory. Optional per-user tool lists further restrict explicit and implicit execution. Shell tools remain admin-only. |
| Team management | Only global administrator user editing exists | Owners add or remove staff only for their bot. They cannot promote roles, alter other bots, reset existing staff passwords, or grant themselves system access. |

The design separates the **shared hub** (`/hub`) from the **system dashboard** (`/`). Both can be called a main dashboard in conversation, but their permissions differ. Registry discovery does not grant execution or access to job records.

The standard scaffold uses role-specific routes for every registered bot:

- `owner_view`: `/bots/<encoded-bot-id>/owner`
- `staff_view`: `/bots/<encoded-bot-id>/staff`
- Business conversation operations remain at `/business?business=<business-id>`.
- `/platform` is the task console. Non-admin bot options, jobs and artifacts are scoped to assigned tenants. System settings, provider definitions, revisions and cross-bot grants remain admin-only.

Chappa's existing terminal and Quantgent's legacy paper desk contain process-global state. Their direct routes stay admin-only. Assigned owners/staff use their independent bot dashboards and scoped runtime tasks. Extending the legacy terminal or paper account to non-admin users should first introduce separate execution histories, storage, paper balances and socket rooms for each scope.

## Migration and data preservation

This application uses JSON file stores and sql.js databases rather than an ORM migration/seeder chain. Startup normalizes all bot records with owner/staff view routes. An idempotent upgrade changes legacy specialist tenant values from `system` to their own IDs while preserving custom instructions and settings.

The one-time `specialist-scopes-v1` upgrade gives the extracted specialists the shared-provider credential scopes they previously held through `system`. It preserves credential account IDs, quota handling and budgets. Custom credentials without a `system` scope are not expanded. Credential values are never returned in registry metadata.

Operational overrides live in the `bot-operations` collection and are applied at startup and after business synchronization. This prevents subsequent phone/business configuration synchronization from erasing owner settings.

The duplicate Burmonte surfaces found in source are navigation views of the primary bot, not two demonstrated customer databases. No live phone sessions, customer records, additional business instances or databases were merged or deleted. Newly seeded local users receive only `primary`, rather than an unrelated optional first-client ID. Existing user assignments remain intact.

If a deployment has additional redundant Burmonte records, a separate data migration needs an explicit source-to-canonical mapping plus conflict rules for phone identity, histories, profiles, deliveries and handoffs. Label equality alone is insufficient evidence that two businesses should be merged.

## Access administration

Administrators assign `primary`, business IDs, `chappa` or `quantgent` through Manage access. `system` cannot be assigned to owner/staff accounts. Tool access can inherit assigned-bot tools or be narrowed to selected IDs; an empty selected list denies every tool. Selected tools still require bot access.

Owner invitations create a local staff account with an initial password and only that bot's scope. No email invitations are sent. Updating or removing membership revokes that user's existing sessions. Removing the last membership disables the account.

WhatsApp creator authority uses `CREATOR_PHONES`, a comma/semicolon/newline-separated list of verified phone numbers; the default preserves the existing creator phone identity. Configured business command numbers can request status/help and reset their own primary test chat, but cannot change playbooks, providers or security switches. Verified creators retain the maintenance commands.

The pre-existing local `123` defaults remain for fresh local test accounts. Configuring an administrator password now removes the hard-coded fallback aliases.

## Verification

- Full offline master suite: **20/20 passed**, including new RBAC/entity-upgrade integration coverage and application cold start.
- Browser checks: platform task flows, registry discovery, owner operational settings, staff account creation, staff control visibility and forbidden owner access; login/voice navigation, theme persistence and mobile layout.
- Migration checks: legacy persisted specialist records, custom-instruction preservation, provider eligibility, repeated startup, operational-setting persistence and one primary Burmonte registry record.
- Direct attack checks: owner playbook/stored-prompt/lesson/duplication denial, cross-bot jobs and dashboards, raw system APIs, shell-tool gates, per-user calculator denial including implicit selection, scoped team changes, creator alias collisions and name-spoofed WhatsApp contacts.
- `git diff --check` passes.

Tests use temporary state, local protocol fixtures and the existing environment dependency installation. No paid model calls, real WhatsApp sends or deployment were performed. Offline checks establish access and lifecycle behavior; real-phone reconnect behavior and remote provider delivery still require deployment-specific verification.

Browser verification also found and fixed a pre-existing master-help handler installed before its close button existed, plus creator/staff voice-role selection inconsistencies introduced by the recent login UI.
