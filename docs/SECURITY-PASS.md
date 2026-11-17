# Security pass (2026-11-16)

Darnell's task asked for "solve any security problems". This pass ran the `threat-model` skill (Grim Prompter, quick
mode, web architecture) read-only on the repository at `2389b03d`, then fixed what is in Assimilis's own code. What
is a design decision is listed for Shakir.

**How it was run:**
* Grim Prompter at `2a94457`, `runbook.md` and `quick/web.md`. STRIDE was used as a set of lenses; the separate
  stride-per-element method was not run. No risk rubric was given, so nothing is rated.
* The run's own files (`threat-model/2026-11-16-quick-web/`: the evidence bundle, `quick-report.json` and
  `report.md`) stay out of git, as the task file asks. They're on Darnell's Mac; Shakir can ask for them.
* Nothing was run against the live server. Nothing in `hackingtools/` was opened or run, and Strix was not used.
* No key or token file was opened.

## Fixed

### 1. A quote could break out of a World button's handler (high)
The World writes buttons like `onclick="AssimilisWorld.spawnPlugin('${...}')"`. The browser decodes the attribute's
HTML before it runs the JavaScript. So `escHtml()`, which didn't escape `'` anyway, couldn't stop a quote in the value
from ending the string. `encodeURIComponent()` leaves the quote alone too.
* **The risk:** a file named `x')-alert(1)-('.png` in the image preview, or a crafted conversation, plugin, agent or
  job id. Its code would run in the owner's World with the owner's authority: sending device-link commands, using the
  phone link.
* **Checked:** a node test runs the old form with that file name, and the injected code runs.
* **The fix:**
  * Every quoted value in a handler (about 410 of them) now goes through a new `jsStr()`. It escapes for JavaScript
    first and then for HTML, so the function gets the value back unchanged.
  * `escHtml()` also escapes `'`.
* **Tests:** `webui/tests/test_world_handler_strings.py`.
  * A round trip with break-outs, backslashes, new lines, U+2028 and markup.
  * A source guard that fails if a quoted handler value skips `jsStr()`.
* **Not covered:** a handler built some other way (string concatenation, `setAttribute`) isn't caught by the guard.
  Other `innerHTML` templates weren't all audited (see "Not covered" below).
* **Naming:** the classic shell's `jsArg()` in `ui.js` adds its own quotes. `jsStr()` goes inside quotes that are
  already there, so the two have different names.

### 2. In Auto, the desktop opened files and apps without asking (high)
In Auto, only `shell` asked. But `open_path` hands the path to the system, and opening an `.app`, a `.command` or an
`.exe` runs it.
* **The fix:** `open_path` is now in `RISKY` (`components/assimilis-desktop/lib/link.js`), so it asks, even in Auto.
  The wording in the dialog and in the World's Devices settings changed to match.
* **Since 2026-11-17:** FULL AUTO runs it without asking, as it always did for commands. Darnell's final answers say
  no prompt may break Full Auto. The rule now lives in `link.needsApproval` itself (mode `full`).
* **Test:** `test/link.test.js`.

### 3. Older device tokens could act as any device (high)
A device token made before binding existed (no `bind` field) could:
* register as any device;
* read any device's queue, and mark its messages delivered;
* post results for any message;
* send to any device as any sender, `world` included, which gives a convincing approval prompt.

**The fix:** every device-token call now goes through `_bound_handle` (`webui/api/device_link.py`). An older token is
tied to the first device that registers with it, the same as a new one. The desktop and the episode bridge already
register again when they're told to.
* **Test:** `test_older_unbound_tokens_are_bound_on_their_next_register`.
* **One thing to do:** a second computer that shared an older token needs a token of its own (VPS step 38).

### 4. Desktop keys were saved in plain text without a keyring (medium)
On a computer with no system keyring (some Linux desktops), `saveKeys` wrote the API keys and the device token as
plain JSON.
* **The fix:** they're kept for that session only and never written. An older plain file is removed when keys are next
  saved, or encrypted the first time it's read on a computer with a keyring.
* **On screen:** the setup page says "for this session only".
* **Test:** a source check in `test/link.test.js`. It wasn't run on a Linux desktop.

### 5. A World group's colour went unescaped into the brain view (low)
`smColor()` now accepts only `#hex`, `rgb()` and `hsl()` colours, and the style attribute escapes the value. A crafted
World file can't add markup there any more.

## Your call, Shakir
1. **Full Auto from the World runs everything on every linked computer.**
   * **How it works now:** the server's poll reply carries `full_auto`. When it's on, the desktop runs every link
     message, `shell` included, with no dialog (`main.js`, `fullAuto()`). A server compromise, or a World XSS that
     turns Full Auto on, then runs commands on the owner's computers.
   * **Proposed:** `shell` and opening files ask unless Full Auto was turned on on that computer itself. The World's
     switch would still cover links and messages.
   * Not changed, because Full Auto is your feature.
2. **The CSP allows inline scripts** (`script-src 'self' 'unsafe-inline'` in `api/helpers.py`). Any escaping slip
   runs with the owner's authority instead of being blocked.
   * **Proposed:** move the World's roughly 530 inline handlers to delegated listeners (`data-action` attributes),
     then drop `unsafe-inline` for a nonce.
   * It's a large mechanical change, so it waits for your yes.
3. **`/assimilis/static/` has no sign-in.** Anyone can read the World's scripts and styles. That's code, not data.
   * **Proposed:** put it behind the owner check, and keep the public brand files under `/assimilis-brand/`. The
     sign-in page and the service worker may need a few static files without a session.

## Not covered
Each item would need a deeper run.
* The rest of `api/phone_link.py`, `api/auth.py` and the memory API. They were read only where they touch the device
  link.
* `innerHTML` templates in the World other than inline handlers.
* Whether an email or WhatsApp sender can put a quote into a conversation id. It no longer matters for the handlers,
  but other sinks weren't traced.

## Already in place (seen in the code)
* The backend listens on localhost, and trusts the owner header only from `127.0.0.1`.
* nginx checks the owner's sign-in for the World.
* The device-link and phone-link routes blank the owner header, cookies and `Remote-User`.
* CSRF needs the same origin and a token.
* The CSP blocks remote images and connections, and `frame-ancestors` is `'none'`.
* Device tokens are stored hashed and compared in constant time.
* The desktop's windows use `contextIsolation` and the sandbox, with no Node.js in pages.
* Links from the device link open only for `http`, `https` and `mailto`.
* The phone link has its own guardrails (`docs/PHONE-LINK.md`).

## Tests run (MacBook Air, 2026-11-16)
* `test_world_handler_strings.py`: 5 passed.
* In the desktop app's browser pane, on the World at `0.48.24`: a rendered **Add object** button still works, there
  are no script errors, and real buttons built with `jsStr()` hand back five attack values unchanged and run
  nothing. The old form ran the injected code.
* Device link, episode pilot, episode bridge, Full Auto and phone link: 48 passed.
* Desktop `node --test` (core, talk, link): 29 passed.
* The 37 World test files that read `assimilis-notes.js`: 295 passed, 2 skipped, 5 failed. The 5 fail without these
  changes too:
  * four read `/opt/assimilis/webui` (the VPS path);
  * one reads Linux's `/proc/meminfo`.

  The VPS can run them (step 38).
