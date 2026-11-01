# Recipient-scoped subscription allowances

`subscription_policy` remains the default daily allowance for every account. The
creator-only local operator method
`Ledger.set_subscription_limit(creator_id, recipient_id, daily_limit)` adds an
account-specific override. `None` means no Assimilis daily request cap; integers
1–1000 are finite overrides. The canonical creator binding is required; developer
role alone is not enough. Overrides record the authorising actor and timestamp.
This method does not grant or extend model access, rotate the sharing password,
change the allowlist, or change the paid-API USD budget.

Status reports `subscription_daily_limit: null` and
`subscription_unlimited: true` for an uncapped recipient. Requests remain metered.
Provider quotas, concurrency, grant expiry, revocation, account enablement and
model validation still apply. Unlimited local allowance cannot create unlimited
provider entitlement. No new public policy-mutation API is introduced.

## Migration and rollback

The ledger initialiser creates an additive `subscription_overrides` table.
Existing policies, grants and request records are preserved. Back up the SQLite
database with SQLite's backup API before initialising production schema. Preserve
pre-edit source and unrelated working-tree changes. Test against disposable state,
then reload only the broker at an idle boundary to adopt the policy code.

To restore a recipient's finite allowance, call the same creator-authorised method
with the intended integer. To restore inheritance, an authorised maintenance
migration can delete only the targeted override row; no public reset API exists.
Old broker code ignores the additive table and resumes the global default.
Do not restore an entire old database over new request accounting merely to undo
one policy change. Preserve the table as inert rollback-compatible state.

## Verification

Run with a configured scratch TMPDIR and the broker interpreter:

```
python -B -m unittest discover -s tests -p 'test_shared*.py' -q
```

The override regressions exercise admission beyond the default cap, independent
recipient limits, usage metering, creator-only authority, invalid values, finite
restoration, replay rejection, allowlists, disabled actors, expired/revoked grants
and unchanged API-dollar caps. The shared UI browser suite covers truthful
unlimited labelling, provider-quota disclosure and draft preservation.

After deployment, read the exact recipient policy from the live broker and perform
one bounded completion through that recipient's peer-bound socket. Read back the
completed usage row. A model-list response alone does not prove inference.
