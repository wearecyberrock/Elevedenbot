# Shared mobile UX and WhatsApp media repairs

## Delivered scope

- Mobile header places menu/product/new/reload on its first row and Face,
  Initiative and Help on the second. Redundant creator/submark badges are hidden
  in the narrow header; creator identity remains available through Account.
- Help docks in the native toolbar instead of covering Settings/tool descriptions.
  Sign-in and non-native pages keep their existing draggable help launcher.
- MCP connections has a persistent navigation entry for both owner and client
  workspaces. Opening it respects native panel guards, closes the phone drawer,
  opens Settings → System, and brings the MCP search into reach.
- MCP inventories default to 20 tools per page. Each server has View tools;
  endpoint and authentication-field names are separate and no credential values
  are rendered. Enable/disable state and live runtime status remain distinct.
- The raw Shared key button is replaced by Model access in the model controls.
  On phones it is in the existing configuration popover, not beside Send.
  Password/grant/quotas are unchanged; this is not an API-key input.
- Creator badges use explicit creator/account session selectors rather than the
  other tab's default account cookie. No UI badge grants server authority.
- Voice notes can use the new local speech service without a saved API key.
  Existing account-owned provider fallback paths remain available.
- The creator's own bound, recent, non-forwarded self-chat image can use the
  existing signed-in model through the private, tool-free owner bridge. Other
  client/contact images continue to require that account's own configured
  vision-capable provider; no automatic creator-credential fallback was added.
- WhatsApp cached media is account + message bound. A different account cannot
  export or consume it. Duplicate Assimilis reply prefixes are stripped.

## Shared deployment, private state

The native owner and client frontends use the same `webui/static` source, mounted
read-only into contained client workers. No per-client UI fork, memory merge,
credential copy, playbook reset or account-state migration was introduced.
The live active client worker's CSS/JS/HTML bytes were compared with the serving
checkout and matched. Owner HTTP static assets and public help/shared-model assets
were read back and matched. UI revision `ux-media-v2` and cache-busted references
identify this frontend. Existing tabs need a refresh; active chats/drafts are not
force-reloaded. This does not implement arbitrary future backend hot-swaps.

## Real verification

203 selected checks passed:

- 105 Python control-plane checks: speech (3), owner media (2), owner bridge (7),
  linked messaging and neighbors (93).
- 80 browser/link tests: composed header, owner/client navigation, model sharing,
  help, account identity, Wha Gwan roles/drafts/layout, transport and media scope.
- 18 native MCP pytest checks through `webui/scripts/test.sh`.

After the last MCP drawer correction, 10 affected browser checks passed again.
Earlier test-fixture problems were repaired: deployment tests no longer point at
production owner/agent sockets, and a replacement fixture uses a new socket path
instead of colliding with its stopped predecessor's live-process PID guard.

Offline tests used private networking, fake profile homes, hidden live account
stores and temporary sockets. Evidence:
- `/root/.hermes/cache/scratch/ux-media-verify-b8d9df40`
- `/root/.hermes/cache/scratch/ux-media-final-ui-c79b2ba4`

The actual native owner page was also exercised at phone width via the trusted
loopback route, with non-read HTTP methods blocked: a real menu click → MCP click
opened native Settings/System, closed the drawer and exposed MCP search. This is
operator loopback verification, not a public password/passkey login test.

Real media checks, separate from fixtures:
- Pinned public JFK speech audio was transcribed by the actual installed local
  engine under DynamicUser/private networking.
- The real Node IPC client returned the expected transcript from the running
  speech service as root AND as the actual `assimilis-link` OS user.
- The native signed-in `openai-codex` route correctly described the owner's MCP
  screenshot. This used subscription quota. No paid API model was selected.
- This task did not send a verification message to WhatsApp or replay old media.
  A fresh phone image/voice note is still required to verify capture → processing
  → reply receipt on the physical device. Two linked lines reported connected
  after restart; that is not proof of media delivery.

Selected runtime Ruff checks, Python/JS parsing, diff/secret-signature checks
passed. No independent model review or exhaustive binary audit was performed;
these are scoped regression results, not a security certification.

## Runtime, costs and rollback

Speech dependency/model pins, hashes, licenses, advisory results and limits are
in `components/local-stt/`. Runtime payloads are excluded from Git. Local speech
runs without an inference API fee but uses VPS CPU/RAM; English/accent accuracy
is not guaranteed. Initial bounds: two minutes and 1,400,000 base64 characters.
Creator image analysis has the same payload bound and consumes the configured
subscription's quota. Client image capability still depends on the client's own
media-capable provider; creator-shared image inference was not enabled.

`assimilis-speech` was enabled and started. The owner bridge had no child turn
running before restart. Only owner-agent, accounts and the linked-phone service
were restarted; WebUI and isolated native-client workers were left running.
All changed services were read back active. The speech unit and link override
match source. Existing WhatsApp sessions, bot settings and customer histories
were preserved.

Rollback source base: `dc31e0b9cc369df6a4db0d5ac02aa07b4b11e3cd`.
Remove the link's `local-speech.conf` override and stop/disable speech to withdraw
local STT while retaining account-owned API paths. Revert the scoped source
commits and restart only affected messaging services to withdraw owner image
routing; preserve all databases/session directories. Runtime rollback was not
forced in production. No data migration is required.
