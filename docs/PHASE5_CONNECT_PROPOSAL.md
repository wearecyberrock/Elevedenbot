# Phase 5: connecting Shakir's WhatsApp and Gmail. Proposal awaiting "yes"

Nothing in this document is applied. Branch: `feat/wahgwan-connect-prep`. The live site, the live broker and nginx are unchanged.

## 1. Egress broker changes (`runtime/egress_broker.py`, commit `876de7b4`)

New grant operations. Each one binds its destination **and** its body when the grant is issued. The worker spending the grant can't change the recipient, the text, the media URL or the mailbox.

| Operation | Exact request | Bound at issue | Credential used |
|---|---|---|---|
| `cloud_send` | `POST graph.facebook.com/{version}/{phone_number_id}/messages` | recipient digits (E.164 without `+`), text (1–4,096 characters); the broker builds the JSON body itself (text only, link previews off) | the account's Cloud access token |
| `cloud_media_meta` | `GET graph.facebook.com/{version}/{media_id}` | numeric media id | Cloud access token |
| `cloud_media_download` | `GET lookaside.fbsbx.com/whatsapp_business/attachments/?…` | the exact URL from the metadata response (https, that host, that path, no userinfo, port or fragment) | Cloud access token |
| `gmail_send` | `POST gmail.googleapis.com/gmail/v1/users/me/messages/send` | the exact base64url RFC 822 message (≤100,000 characters) | the mailbox access token |
| `gmail_refresh` | `POST oauth2.googleapis.com/token` (`grant_type=refresh_token`) | nothing the worker can choose | the mailbox refresh token plus the operator OAuth app |

Existing operations are unchanged: inference (OpenAI or OpenRouter), the Cloud profile probe, the Gmail profile probe and the OAuth code exchange.

Other broker rules:
- **One allowlist** (`route_policy`) is used by the network child process. Anything else is denied before DNS.
- **Provider rejections on sends are reported, not hidden.** A 4xx or 5xx from Graph or Gmail send comes back as `{status, error:{code,type|status}}`, so a rejected send is never mistaken for an uncertain one. Provider messages, trace ids and tokens are never passed through. Non-send routes still turn any error into a generic denial.
- **Media** accepts only images (jpeg, png, webp), audio (ogg, mpeg, mp4, aac, amr), video (mp4, 3gpp) and PDF, up to 5 MiB. JSON routes stay at 1 MiB.
- Tests: `runtime/test_egress_broker.py` has 12 tests (5 new), and every runtime suite passes.

## 2. nginx change (one line in `/etc/nginx/sites-enabled/eleveden`, HTTPS server block)

```
include /opt/assimilis/webui/deployment/wahgwan-webhook-locations.conf;   # Meta webhook
include /opt/assimilis/webui/deployment/wahgwan-oauth-locations.conf;     # Gmail OAuth landing page
```

- **Webhook URL for Meta:** `https://elevedenbot.tech/assimilis-api/v1/wahgwan/webhooks/whatsapp/<account id>`. Only GET and POST, 1 MiB. Cookies and `Authorization` are dropped. The verify-token query is never logged. Path tricks can't leave the webhook prefix. Tested with a real nginx in `controlplane/tests/test_wahgwan_webhook_nginx.py`.
- **Gmail redirect URI:** `https://elevedenbot.tech/wahgwan-oauth-callback`. It's a static landing page and never an anonymous code exchange. The query is never logged. Tested in `controlplane/tests/test_wahgwan_callback_nginx.py`.
- Applying: `nginx -t`, then `systemctl reload nginx`. To roll back, remove the two lines and reload.

## 3. What "yes" also switches on (still to be built and tested, then deployed with `deploy_live.sh`)

1. **`assimilis-egress.service`** (new user `assimilis-egress`): the only process allowed to reach the internet. It connects into the accounts service's private socket. Both ends check each other's user id (`authority_ipc.py`), and every grant is re-checked against the canonical session at issue and while it runs.
2. **Accounts service** (`deployment_app.py`, behind `ASSIMILIS_WAHGWAN_CONNECT=1`):
   - builds the connector vault, the private setup routes and the webhook ingress;
   - adds the webhook path and the setup routes to the public allowlist;
   - keeps its own network denial (`IPAddressDeny=any`, no `connect()`) unchanged.
3. **Send worker:** the existing `SendCoordinator` and `MediaFetcher`, run in bounded passes through the broker. `delivery_unknown` is never retried, and the kill switch, tenant pause, 24-hour window and handoff are rechecked at the last mile.
4. **Test-mode allowlist on first:** only your own number and your own address can receive anything until you switch it off.

## 4. Then the private setup, with you at the keyboard
1. In the Wha Gwan page, under **Phones & mailboxes**, add "My WhatsApp (Cloud)", then **Private setup**. Type the phone number ID, the access token and the app secret into the form yourself.
2. In Meta App Dashboard → WhatsApp → Configuration, set the callback URL (above) and the verify token shown in setup.
3. Add "My Gmail", then **Connect Gmail**, and sign in at Google.
4. Test: one WhatsApp text to your own number and one email to yourself. The result reported is the provider's actual answer.

Secrets are never typed into chat, never logged and never returned to the browser.
