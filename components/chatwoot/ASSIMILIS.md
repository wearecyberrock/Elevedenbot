# Chatwoot in Assimilis

This folder holds part of Chatwoot (https://github.com/chatwoot/chatwoot; MIT outside `enterprise/`, `LICENSE`), copied
in on 2026-11-17 at commit `d4433cfe1beebcfe8d5e044ac972f760122714cb`. `SOURCE.json` lists the files. Nothing here was
changed. Nothing from `enterprise/` is here; it has its own licence and stays out.

Only Chatwoot's website SDK came in, with what it imports, its specs and its embed code. js-cookie 3.0.5 and color2k
2.0.3 (MIT, the versions Chatwoot's `pnpm-lock.yaml` pins) are copied whole into `components/js-cookie/` and
`components/color2k/`.

## What runs, and where

| Original | Runs as | Used by |
|---|---|---|
| `app/javascript/entrypoints/sdk.js`, `app/javascript/sdk/*.js`, and the `shared/` and `widget/` files they import | browser modules in `controlplane/webchat_sdk/chatwoot/**/*.mjs`, made by `webui/scripts/gen_chatwoot.mjs` (imports pointed at the files there; `sdk.css?inline` becomes a module that exports the CSS as a string, as Vite does). Don't edit them: change this folder or the script and run it again | any website, through the World's **Website code**; served by `controlplane/api.py` (`webchat_sdk_file`) at `/v1/wahgwan/webchat/sdk/<path>` |
| js-cookie 3.0.5 `src/*.mjs`, color2k 2.0.3 `src/*.ts` | `controlplane/webchat_sdk/vendor/js-cookie/*.mjs` (a header added) and `vendor/color2k/*.mjs` (types erased, file endings added; `used.mjs` exports only the four functions `colorHelper.js` imports, which is what Vite keeps too) | the SDK |
| `app/javascript/widget/i18n/locale/en.json`, `public/audio/widget/ding.mp3` | copied unchanged into `controlplane/webchat_sdk/` | the words of our chat page (`controlplane/api.py`, `WEBCHAT_WORDS`) and the SDK's notification sound (`/audio/widget/ding.mp3`, where the SDK asks for it) |
| `app/models/channel/web_widget.rb` (the embed code) | the World's **Website code** (`commWidgetCode` in `webui/static/assimilis-notes.js`): the same code with this server's address, the SDK's path here and `type="module"` | the owner, who pastes it into their site |
| the specs for those files (`sdk/specs`, `shared/helpers/specs`, `widget/helpers/specs`: 67 tests) | run with `node --test` after `gen_chatwoot.mjs --tests DIR`; `webui/scripts/chatwoot_vitest.mjs` stands in for vitest | `controlplane/tests/test_webchat_chatwoot.py` |

## What takes Chatwoot's place

The SDK opens `<baseUrl>/widget?website_token=<account>` in its iframe. In Chatwoot that is the widget, a Vue app
(`app/javascript/widget/`) that needs a Vite build, which isn't approved on this Mac. Here it is our own page,
`controlplane/webchat_frame.js` and `.css`, served by `controlplane/api.py` (`webchat_frame_page`). It speaks the
messages the SDK expects (`sdk/IFrameHelper.js`): it sends `loaded`, `setBubbleLabel`, `handleNotificationDot`,
`playAudio` and `closeWindow`, and takes `config-set`, `toggle-open`, `toggle-close-button`, `set-user` and
`set-color-scheme` from the window that framed it only. The messages themselves go to the same visitor routes as
before (`organelle/channels/wahgwan/hub/webchat.py`).

## What doesn't run

* Chatwoot's widget itself (the Vue app): pre-chat forms, campaigns, the help center, articles, file uploads,
  emoji, the "we're online" header and business hours. Our page has the conversation, sending, replies and the
  unread dot.
* `popoutChatWindow`: Chatwoot builds the popout address from the site root (`widget/helpers/popoutHelper.js`), which
  is not where this server lives behind `/assimilis-api/`.
* `setLabel`, `setCustomAttributes`, `setConversationCustomAttributes`, `setLocale` and `reset`'s server side: the
  SDK sends them, our page doesn't act on them yet.
* Chatwoot's server (Rails): the help desk is our own code (`organelle/channels/wahgwan/hub/helpdesk.py`).

## Updating

1. Copy the new upstream files over this folder (keep `SOURCE.json` and this file; update `SOURCE.json`). If Chatwoot
   pins other js-cookie or color2k versions, copy those into their folders.
2. `node webui/scripts/gen_chatwoot.mjs` writes the generated files again. `--check` says whether they are current.
3. `TMPDIR=$(cd "$TMPDIR" && pwd -P) webui/.venv/bin/python -m pytest controlplane/tests/test_webchat_chatwoot.py -q`
   runs the server tests and Chatwoot's own SDK tests. If the SDK starts sending or expecting a new message, the
   protocol test there fails until `webchat_frame.js` handles it.
