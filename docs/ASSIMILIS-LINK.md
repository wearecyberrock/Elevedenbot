# The Assimilis Link

One way for HES (phone), Assimilis Desktop and the Assimilis VPS to connect, and to share AI models. Desktop and VPS
stay separate installs (AGENTS.md rule 8): the link lets one use what the other lends, nothing is synced.

## One code

The code is the HES pairing JSON. On the install you want to reach, open **HES > Connect**, pair a device and copy
the pairing JSON:

```json
{"server_url": "http://192.168.1.20:8787", "fallback_url": "https://elevedenbot.tech", "device_id": "dev-…",
 "token": "hes_…", "hmac_secret": "…"}
```

* **HES Mobile**: System > Brain > Assimilis Link > Pair with code. The brain ("My Assimilis") then thinks on that
  install's models, with the HES brief and the chat history.
* **Another Assimilis** (pair it as "Another Assimilis"): Settings > Assimilis Link > "Use another Assimilis's models",
  give it a name (e.g. VPS) and paste. Its lent models appear in every model picker as `Assimilis Link: VPS`.
* The home-network address is tried first, then the internet one.
* Revoking the device in HES > Connect ends the link at once.

## What is lent

Every install answers linked devices only, with an OpenAI-compatible API (`server/api/assimilis_link.py`):

| Call | What |
|---|---|
| `GET /assimilis-api/v1/link/info` | the link version and the lent models |
| `GET /assimilis-api/v1/link/v1/models` | the lent models (`assimilis` = this install's default model) |
| `POST /assimilis-api/v1/link/v1/chat/completions` | one turn on this install's Hermes engine; `stream` true or false |

* Only `Authorization: Bearer hes_…` from a paired device works. A browser session never borrows a model.
* The owner decides in Settings > Assimilis Link: lending on or off, and which models are lent besides the default.
  It is stored in `config.yaml` as `assimilis_link: {lend, models}`.
* A model that is not lent is refused.
* At most four borrowed turns run at once.
* Failures are reported as errors (502, or 429 for limits), never as an answer.

## A phone lends its Core

HES: System > Brain > **Lend this phone's Core**. The phone serves its loaded model on Wi-Fi or Tailscale at the same
`/assimilis-api/v1/link/v1` path, behind a token only its lend code carries. "New code" retires the old one. Paste the
lend code in an Assimilis the same way as an install's code.

## Desktop on the network

The Desktop listens on the network only when Setup's "Allow HES Mobile to connect over Wi-Fi / LAN / Tailscale" is on.
Other machines then reach only what checks its own caller: the Link, HES and sign-in pages. The rest of the app answers
`401 lan_needs_password` unless the owner sets an app password in Settings. The Desktop's own window is unaffected.

## Limits today

* A borrowed model answers text: no tool calls and no images through the link.
* So an agent on the borrowing install can chat with a borrowed model, but cannot use tools through it.
* Signed messages between installs, and moving the Agent Bus onto this link, are still to do (docs/PLAN.md).
