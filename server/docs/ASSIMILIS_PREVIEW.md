# Assimilis WebUI — public preview

Public workspace: https://elevedenbot.tech/assimilis/
Public branded sign-in: https://elevedenbot.tech/assimilis-login

This is the actual Hermes WebUI fork at `/opt/assimilis/webui`, not the old Eden
chat page. Hermes WebUI's MIT licence and notices are retained in this tree.

## What is available

- Assimilis red/cyan branding, native chat composer and native session navigation.
- GO / Alt+G: searchable index of the native workspace panels (Skills, Memory,
  Settings, Tasks, profiles, etc.). No capability removed for visual simplicity.
- TL: searchable tool queue. Wahqwan is a queued tool, not the main app.
- Keyboard focus return, Escape dismissal, bounded mobile menus, draft retention.
- Branded public login, using the existing owner credentials and AccessService.

## Access boundary

Nginx checks every `/assimilis/` request with the loopback `assimilis-webui-gate`
service. The gate resolves the existing session against port 3000 `/api/auth/me`
and admits only enabled admin identities with zero tenant assignments (the
built-in owner representation). Managed admins, staff and tenants are denied.
It ignores any client-supplied identity header; nginx replaces it with the
verified result. Unsafe requests require matching HTTPS Origin; cross-site
requests fail closed, except top-level GET/HEAD document navigation, which may reach login and still requires an authenticated owner before workspace access. The upstream port 8790 is loopback-only and uses native
trusted-header authentication plus its own `assimilis_session` cookie. Host
application session cookies are not forwarded to the WebUI.

Root, /hub and /hermes-ui now redirect to /assimilis/. The old hub remains at /legacy-hub as a fallback. The existing backend was not restarted or replaced; the gate still depends on its login service.

## Verification

    node --test tests/test_owner_gate.mjs tests/test_assimilis_shell.cjs

Both suites passed. Browser regression connects directly to the loopback WebUI
with a synthetic trusted-proxy identity; it does NOT prove the owner's real
login, nor new model inference. It exercises native branding, tools keyboard
focus/Escape, mobile bounds, draft retention, navigation search.

Public read-back verified: workspace/API/assets redirect anonymous users to
sign-in; branded sign-in HTTP 200; internal auth location 404 from outside;
forged cross-origin POST HTTP 403. Public login visually inspected in Chrome.

Still needs owner acceptance: actual owner sign-in and public model reply,
streaming, profile switching, WebSocket/terminal lifecycle and revocation checks.
The login vault had no saved credentials; no password was guessed or printed.
This is a usable preview deployment, NOT a completed whole-system migration.

## Services and rollback

- `assimilis-webui.service`: 127.0.0.1:8790, enabled on boot.
- `assimilis-webui-gate.service`: 127.0.0.1:8792, enabled on boot.
- nginx route config: `/etc/nginx/sites-available/eleveden`.
- Pre-deployment backups: `/root/.local/state/assimilis-webui/deploy-backup-1792805367/`.

To roll back, restore that nginx site file and the WebUI unit from the backup,
run `nginx -t` before reloading, then stop/disable the two preview services.
The existing root website and WhatsApp runtime are untouched.

Wahqwan service work is paused. Its partial, undeployed code under
`organelle/channels/wahgwan` is not registered as an active tool or service.
