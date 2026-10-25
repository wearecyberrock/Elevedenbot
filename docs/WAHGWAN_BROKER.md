# Wha Gwan egress broker: Cloud send, media and Gmail routes

Status: built and tested offline. Not wired into production. Full test logs from
the Hermes run are kept outside the repo in
`/root/.local/state/assimilis-build/handoff-recovery/`.

## What the broker does

`runtime/egress_broker.py` runs five exact operations, each from a one-time grant
bound to one canonical user, account and credential revision:
`cloud_send`, `cloud_media_meta`, `cloud_media_download`, `gmail_send`, `gmail_refresh`.
The route code started from `876de7b4` on `feat/wahgwan-connect-prep` and was then hardened.

- **Send outcomes.** A send is only `provider_accepted` when the provider returns a
  real message id. A 4xx other than 408 is a definite rejection. Everything else after
  dispatch is `delivery_unknown` and is never retried automatically: 5xx, 408, redirects,
  timeouts, malformed success, cancellation, expiry, revocation and lost IPC. (The
  original proposal treated 5xx as a rejection. That was unsafe and is gone.)
- **Grants.** Body, recipient and credential are frozen at issue. Replay, a changed
  payload, an expired grant or a changed revision is denied. There is no owner-key fallback.
- **URLs.** Strict parsing. Userinfo, ports, host and path tricks, bad escapes and control
  characters are denied. The media download URL and bearer token cannot be swapped by the worker.
- **IPC.** A response waits up to 24 s (20 s provider turn plus framing). Short socket
  timeouts while waiting no longer abort the request.
- **Limits.** Text 1 to 4096 chars. Media up to 5 MiB, from an allowlist of image, audio,
  video and PDF types. Grant TTL at most 30 s. The child process has CPU, memory and fd caps.

## Server-side bridge

`controlplane/wahgwan_broker_transport.py` (`TrustedBrokerBoundary`) connects the real
`SendCoordinator` and `MediaFetcher` to the broker over a Unix socket:

- A provider id becomes `provider_accepted`. Ambiguous outcomes become a durable
  `delivery_unknown`, which blocks that conversation (FIFO) but not others.
- Media: each attachment is claimed durably (`media_claims`), so two consumers cannot
  handle the same item. Before bytes are stored, identity, vault and hub are locked in
  that order, and actor, scope and the exact credential snapshot are checked again.
  Revocation during a download stores nothing. Malformed media URLs fail once and are
  not retried.

## Still open before production

1. Worker deployment adapter (`controlplane/worker-deployment/broker_adapter.py`) and
   authenticated grant issuance for an isolated worker. Today the bridge is trusted
   server-side code.
2. Settlement and recovery after the actor is revoked. Today the row stays `sending`
   until lease recovery marks it `delivery_unknown`.
3. Recovery for a media claim whose worker died (no auto-expiry yet).
4. Gmail through the bridge. The broker has the routes, but the bridge blocks them.
5. Live provider acceptance on Shakir's own test account.
