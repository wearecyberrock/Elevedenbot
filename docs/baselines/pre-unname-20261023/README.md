# Current-system baseline before the unname agent WebUI rebuild

This branch preserves the deployed application source and existing GUI, including unpublished live fixes, as a comparison checkpoint. It is not the new Hermes WebUI redesign and is not a claim that the whole system is production-certified.

## Identity

- Branch: `baseline/pre-unname-20261023`
- Intended tag: `pre-unname-gui-20261023`
- Starting deployed Git revision: `7b08f6621799b2111763a29ffe47c1f5931eda74`
- Source capture timestamp and SHA-256 inventory: `SOURCE_MANIFEST.json`
- The live checkout was not switched, reset, stashed, fast-forwarded or restarted to create this baseline.
- This is deliberately based on the deployed revision, not a rebase onto newer remote-only ANANSI commits. Rebase would change the historical comparison target.

The branch preserves the existing tracked repository tree plus55 explicitly selected live source changes/additions. It excludes the new `/opt/unname-webui` and `/opt/unname-agent-production` work. The terminal theme had already been changed before this request; its non-secret skin is preserved separately as `terminal-skin.yaml` and must not be mistaken for the old web GUI.

## Verification

All seven selected regression scripts passed against this captured tree:

- `test_access_and_staff_handoff.js`
- `test_burmonte_response_policy.js`
- `test_whatsapp_test_mode_gate.js`
- `test_hermes_dashboard_proxy.js`
- `test_hermes_dashboard_ui.js`
- `test_vigil_hardening.js`
- `test_deploy_safety.js`

These checks cover important permissions, client reply policy, rehearsal gates, embedded dashboard access/layout, Vigil contracts and deployment safety. They are not the full suite, live administrator browser verification, provider inference or a WhatsApp delivery test. Per-suite exits/times are in `TEST_RECEIPTS.json`.

Newly captured content was checked for high-confidence credential signatures with no matches. This is not a full historical secret audit. Exact source bytes are checked against the manifest before publication.

## Privacy and restore boundary

Credentials, `.env`, customer data, conversation histories, WhatsApp/browser sessions, QR images, local task-board state and dependency trees are deliberately not uploaded. No real customer or authentication store was copied into the baseline workspace. This is a source-code checkpoint, not a full VPS backup or an authenticated WhatsApp-session backup. Existing private operational backups remain separate.

## Comparing with future work

Fetch the branch/tag without changing a running production tree:

    git fetch origin
    git diff origin/baseline/pre-unname-20261023..YOUR_NEW_COMMIT -- "ElevEden Platform/gemini-whatsapp-bot-clean"

For a local new-system worktree, compare its tracked working files to this baseline:

    git diff origin/baseline/pre-unname-20261023 -- "ElevEden Platform/gemini-whatsapp-bot-clean"

Untracked new files need their own inventory or a commit before a Git diff can include them. Never use a hard reset or whole-tree checkout on production just to view the baseline. Inspect it in a separate worktree and restore only reviewed source with the normal backup/test/rollout process.
