# Hermes account rotation and automatic fallback

The owner authorized using the existing OpenAI/Gemini API credentials for Eden
to continue when one account/provider cannot serve a request. This setup uses
Hermes's native credential pools and fallback chain. Hermes remains the agent:
the bridge does not substitute a separate SDK chatbot or change customer bot
configuration, trading rules, tools or approval gates.

## Run on the VPS

Install the repair branch and configure the existing server credentials:

```bash
cd "/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean" && git fetch origin codex/production-service-readiness && git merge --ff-only FETCH_HEAD && node scripts/setup_hermes_fallbacks.js --apply && systemctl restart hermes-gateway eleveden
```

For a read-only inventory first, omit `--apply`. Inventory does not contact a
provider. Reports show variable names, source labels, distinct key counts, model
routes and catalog status codes. They never print keys or key fingerprints.
No credentials need to be posted in chat.

By default, the selected profile is `HERMES_HOME`, or `~/.hermes`. If the gateway
uses another profile, specify `--home /path/to/profile`. Additional authorized
environment files can be included with repeated `--env-file /path/to/file`.
The profile must already have its Hermes `config.yaml` and runtime installed.

## Sources and account rotation

The scanner reads only relevant OpenAI/Gemini/Google API-key variables in:

- The selected Hermes profile `.env`.
- This application's `.env` and `config/*.env` files.
- The current runtime environment and explicitly selected extra env files.

It recognizes numbered/named API-key variables, including `BOT_OPENAI_API_KEY`,
`GEMINI_API_KEY_1`, `GEMINI_API_KEY_3` and JSON/comma-separated key lists. It
deduplicates actual key values internally. Placeholders and secret-manager
references are excluded. Logs, chat histories, browser profiles, Git history,
backups, unrelated files and OAuth stores are not scraped. Existing OAuth pools
continue to be managed by Hermes itself.

Distinct keys are registered as contiguous `GOOGLE_API_KEY`, `_2`, `_3`, ...
and `OPENAI_API_KEY`, `_2`, ... aliases in the selected profile `.env`. Native
Hermes recognizes these families and manages credential selection, exhausted
credential cooldowns and subsequent retries. Original provider variables and
unrelated configuration are retained. Canonical pool aliases are normalized;
the primary model/provider selection is unchanged.

Key count is not account or project count. A Google project may share quotas
across multiple keys, and aliases cannot create extra quota. Exhausted accounts
remain subject to their provider limits. The setup cannot infer funding or
account ownership from opaque key strings.

## Backup models

Apply mode reads model catalogs with the discovered credentials. Keys are sent
only in authorization headers to the official Google or OpenAI API host;
redirects are refused. An existing custom endpoint causes automatic key import
to stop rather than mix credentials across endpoints.

The installer appends up to two currently listed stable Gemini Flash models
and, when available, one small OpenAI API model (`gpt-5-mini`, `gpt-4.1-mini` or
`gpt-4o-mini`). Existing fallback routes keep their order. Preview/Pro/embedding
models are not selected automatically. Models are selected from actual catalogs,
not assumed to exist. Catalog access does not establish available inference
credits; reports explicitly keep `inferenceVerified: false`.

Hermes rotates credentials and invokes these backup routes through its native
billing/quota/rate-limit/transport recovery. Exhausted billing on one OpenAI
account cannot be fixed by renaming its model; independent usable accounts or
providers are required. If every configured route fails, the request returns
the runtime's error rather than claiming a successful reply.

Configured fallbacks also apply to isolated participant conversations. Their
empty toolset, disabled private memory/context, per-chat history and execution
bounds remain enforced before and after fallback.

## Persistence and safety

The profile environment and `config.yaml` receive private, one-time
`.eden-fallback.backup` copies. Environment replacement is atomic and checks
for concurrent edits. A setup lock prevents simultaneous imports. Existing
service-group access is preserved without granting world access. The native
`hermes config` command owns the fallback setting write and readback; primary
model/settings are not rewritten. Existing inline-secret fallback entries or
credential-bearing URLs require their protected configuration workflow instead
of being copied into process arguments.

Failed verification restores the old environment when the config state can be
established and safely rolled back. When concurrent/config-command failures
prevent that determination, the installer keeps the keys available, returns a
failure and retains backups; it does not claim successful activation.

The cloud workspace has no Gemini credentials and no VPS connection. Its tests
use disposable keys, provider catalogs and CLI fixtures. They verify distinct
key discovery, native numbered-pool enumeration, endpoint restrictions,
credential-safe output/arguments, preserved primary settings, idempotent route
updates, failure recovery and isolated fallback with no tools. A real VPS
request must still verify provider funding, quota and end-to-end inference.
