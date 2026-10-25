# Canonical login / Prime status rollout

## Released scope

The public login and account portal now use the configured immutable `SHAKIRCREATOR` account. Creator ID, username, password salt/hash and vault key were copied from the user-initialized staging store and compared without printing their values. Password verification was exercised with disposable users; automation did not read or type the creator's password.

- Login/registration: https://elevedenbot.tech/assimilis-login
- Account/invitations: https://elevedenbot.tech/assimilis-account
- Creator workspace: https://elevedenbot.tech/assimilis/

The owner workspace gate checks the canonical account service, not legacy role=admin/empty-business heuristics. Administrator/client/staff accounts are denied. Prime status comes from the validated creator binding. The Prime badge opens account controls in a separate tab, preserving the current draft.

## Verified evidence

- 44 backend unittest cases passed.
- 28 sign-in/registration/account frontend fixture cases passed.
- 14 combined creator-gate, Prime badge and existing account/navigation browser cases passed.
- A real Waitress HTTP fixture ran as service UID 997 in a private-network non-root sandbox and passed seven checks before deployment.
- Seven real public HTTPS browser checks passed: creator Prime portal; real invitation issuance and display clearing; anonymous login redirect; disposable client registration/password login with secure account cookie; customer denial from owner runtime and invitation API; logout revocation; Prime badge visibility/bounds at 1280 and 320 pixels.
- Disposable client/business/invitation rows were removed in the test finalizer. The ephemeral creator session was revoked. Audit entries remain; no unrelated customer records were deleted.
- Real creator gate returned 204 and public owner HTML returned 200 with integrated Prime assets. Public `/v1/me` returned the verified canonical creator; subsequent logout/readback returned unauthorized.
- `nginx -t` passes; `assimilis-accounts`, `assimilis-webui-gate`, `assimilis-webui` and `eleveden` are active. The account service is enabled across boot.

The real-browser check receipt is `/root/.hermes/cache/scratch/canonical-login-live-checks.json`. It contains case names/outcomes only, not secrets. The live checker is owner-local scratch tooling, not a public endpoint.

## Integration defects caught before final verification

Separate fixture passes did not establish compatibility. Integration exposed and repaired:

1. Different account cookie names. Production now consistently uses `__Host-assimilis_account`, separate from the WebUI's internal cookie.
2. SQL enabled flags serialized as integers while the gate required Boolean true. Public account serialization now returns an actual Boolean.
3. Invitation UI expecting a top-level token instead of backend `invite.token`. The fixture was corrected to the real contract before repairing the UI.
4. Node fetch replaced a supplied canonical Host with the loopback URL host, causing identity lookup rejection. The gate now uses native HTTP, with real transport tests for Host preservation, bounded bodies, no redirect following and deadlines.
5. The optional blank display-name field was sent as an empty string, rejected by the server. The browser now omits blank optional display names and constrains supplied names to the server's limit.

A shell command initially continued after a failed preflight because it was not fail-fast. Subsequent cutover/verification commands use fail-fast handling; a failed gate preflight must never authorize a rollout.

## Service and provenance

`assimilis-accounts.service` runs as `assimilis-account`, with canonical private state `/var/lib/assimilis-controlplane`, read-only system files, protected homes, empty capabilities, no-new-privileges, resource bounds and denied outbound connect syscall. It exposes only account/enrollment/invitation routes; staged context/credential/execution routes are 404 through the deployed wrapper.

Waitress is exactly 3.0.2, under ZPL-2.1, with wheel hash/registry receipt and source-matching evidence in `/opt/assimilis/runtime/wsgi-quarantine/review.json`. All 16 Python files matched upstream commit `b11ae729cc51ca2998a1ad9b4992b34f34ac95e7`; the OSV query returned no matching advisories. Those checks are not a guarantee of harmlessness. Its original license and distribution metadata are preserved under `vendor/`. No install hook ran in the owner environment.

## Backup and fallback

Owner-private verified originals and a consistent account SQLite/key copy are preserved under:

`/opt/assimilis/rollbacks/canonical-login-20261024T132902Z`

The backup SQLite integrity check passed, creator binding/password presence were verified, and the copied vault key matched. The old `/root/.local/state/assimilis-controlplane` store remains unchanged; the CLI now targets the service-owned canonical store via the owner launcher.

For a deliberate rollback, preserve the current canonical store first. Restore the saved nginx site, owner gate, login assets, launcher and index from the `files/` subtree, validate nginx before reload, restart only the gate, and disable the new account service only after routing no longer targets it. Do not delete `/var/lib/assimilis-controlplane`: any subsequently registered accounts belong to the new state. Restoring the legacy gate also restores its legacy login policy; it does not make the new password valid in the legacy auth database.

A live switchback has **not** been performed. Original configuration and SQLite backup checks are not a full transactional rollback exercise. The terminal Prime workspace and root-shell fallback were not restarted or replaced.

## Not released / not verified

- Customer Hermes inference, selected-BYOK provider calls, tool execution, persistent tenant runtime, active-stream/job revocation and full lifecycle security acceptance.
- Password recovery/customer password rotation UI.
- Exact live Prime CLI conversation ingress from WebUI text/images.
- Owner WhatsApp phone verification, routing and image delivery into Prime.
- VM-grade containment or an exhaustive penetration/security audit.

The account portal explicitly states that customer runtime is unavailable. It must not imply that login success completes those gates. No owner history or credential home is shared with customers.
