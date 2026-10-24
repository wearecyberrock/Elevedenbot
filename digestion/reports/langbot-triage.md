# LangBot triage — candidate ChannelOrganelle for Wha Gwan Bot

- Date: 2026-10-23 (UTC)
- Method: static reading only. No LangBot code was run or installed. The JS/TS frontend was additionally parsed by REA 6.5.0 via `assimilis assimilate`. The target was not executed.
- Source: `/root/.hermes/cache/scratch/anansi-orchestration-review-kqattr7w/LangBot`
- crewAI (sibling directory) was not reviewed. It is an agent-orchestration framework, not a messaging layer, so it isn't relevant here.

## Plain-language summary

**LangBot has no WhatsApp adapter.** The README's only WhatsApp mention says it is reachable "via Matrix bridges" (`README.md:116`). That means running a Matrix homeserver plus a third-party bridge such as mautrix-whatsapp. That bridge uses an **unofficial** WhatsApp Web protocol client, is licensed outside this repo, and is not covered by this review. `grep -ri whatsapp` over `src/`, `web/src/` and `docs/` returns nothing.

So LangBot can't serve as Wha Gwan Bot's WhatsApp layer as it stands. Beyond that, it's a large all-in-one product: a Python 3.11+ server with web UI, RAG, a plugin runtime, a sandbox, multi-workspace tenancy and cloud hooks, with about 80 direct dependencies. Telemetry to `space.langbot.app` is on by default.

LangBot is useful as a **reference design**: normalised message model, adapter contract, pipeline stage chain, per-session concurrency, signed HTTP-bot webhook adapter, and bounded session retention. **Recommendation: reference only. Don't adopt or embed it.** If anyone wants it for non-WhatsApp channels (Telegram, Discord, Slack, LINE), run it as an isolated container with telemetry off, behind our own adapter. Never run it in-process with Hermes.

## 1. Pin and licence

| Item | Value |
|---|---|
| Remote | `https://github.com/wearecyberrock/LangBot.git` (owner's fork; upstream `langbot-app/LangBot`) |
| Commit | `b8f7b295ba9efbfcbd4557161cd53ab9231be72b` |
| Commit date / subject | 2026-10-23 12:23:50 +0800, "fix(deps): patch Dependabot vulnerability alerts (Python + web) (#2762)" |
| Clone depth | **Shallow, 1 commit.** History, authorship and fork divergence from upstream could not be checked. |
| Version | `langbot` 4.11.2 (`pyproject.toml`); pins `langbot-plugin==0.7.16` (SDK in a separate repo, **not reviewed**) |
| Root licence | `LICENSE` = Apache License 2.0 (standard text, copyright appendix not filled in). `pyproject.toml` has `license-files = ["LICENSE"]`. |
| **Non-Apache component** | `src/langbot/libs/LICENSE` = **GNU GPL v3**. `src/langbot/libs/README.md` says (in Chinese) that everything under `libs/` is governed by that licence. `libs/` holds vendored platform SDKs: `coze_server_api, deerflow_api, dify_service_api, dingtalk_api, official_account_api, openclaw_weixin_api, qq_official_api, slack_api, wechatpad_api, wecom_ai_bot_api, wecom_api, wecom_customer_service_api, weknora_api`. Copying from `libs/` brings GPL-3.0 copyleft obligations. Distributing the full LangBot package arguably does too. |
| CLA | `CLA.md`: Individual CLA to Beijing Langbo Intelligent Technology Co., Ltd. It lets them relicense contributions "under the terms of any license, including … commercial or proprietary licenses" (§2). It only affects us if we contribute upstream. |
| NOTICE / third-party notices | No `NOTICE` or `THIRD_PARTY` file found (outside node_modules). |
| Frontend | `web/package.json`: 65 deps + 24 devDeps (React/Radix/shadcn/Vite). Per-package licences were not audited. |

Licence verdict: Apache-2.0 core is fine to read and borrow patterns from, with attribution. **Don't copy anything from `src/langbot/libs/` (GPL-3.0).**

## 2. Architecture (from `ARCHITECTURE.md` plus code spot-checks)

**Process model.** One Python process (Quart/Hypercorn on `:5300`) runs:
- the built web UI;
- all platform adapters;
- the pipeline engine;
- persistence;
- telemetry;
- an MCP server at `/mcp`.

Separate optional processes:
- Plugin Runtime (`lbp rt`, stdio or WS);
- Box sandbox runtime (`lbp box`, `:5410`, nsjail/docker/E2B), from the `langbot-plugin` SDK.

The central object is a service-locator `Application` (`pkg/core/app.py`).

**Runtime graph:**
```
Platform adapter → RuntimeBot (pkg/platform/botmgr.py) → MessageAggregator → QueryPool
 → Controller (per-session + global concurrency) → RuntimePipeline (stage chain)
 → Runner/Tools/Plugins → reply via same adapter
```

**Platform adapters**
- Location: `pkg/platform/sources/*.py` (+ yaml manifests) and newer `pkg/platform/adapters/<name>/` packages.
- Adapters subclass `AbstractMessagePlatformAdapter` from the external SDK, so the contract isn't in this repo.
- Observed methods (e.g. `sources/telegram.py:512-880`, `sources/http_bot.py:119-176`):
  - `send_message(target_type, target_id, chain)`
  - `reply_message(...)`
  - `reply_message_chunk` (streaming)
  - `register_listener` / `unregister_listener`
  - `run_async`, `kill`
  - `is_muted`
  - `get_launcher_id`
  - `is_stream_output_supported`
  - `get_supported_apis`
- Supported platforms: Discord, Telegram, Slack, LINE, Matrix, QQ (official + OneBot), WeChat (personal via wechatpad/gewechat; Official Account), WeCom (3 variants), Lark, DingTalk, KOOK, Satori, Mattermost, HTTP bot, WebSocket bot, web-page bot.
- **WhatsApp: none, neither official Cloud API nor unofficial web client.** Only indirectly through Matrix bridging (`README.md:116`).
- Some Chinese-platform adapters (wechatpad, gewechat, aiocqhttp/OneBot) depend on unofficial personal-account protocols.

**Generic bridge adapters (the most relevant part for us)**
- `sources/http_bot.py`: inbound signed webhooks on `POST /bots/<bot_uuid>` with HMAC signature verification (`signature_required` default true, `:269`), idempotency keys (`:198`), and per-session ordered outbound callbacks (`:474-510`). It also has a session reset endpoint (`:365`).
- `sources/websocket_adapter.py`: two-way WS.
- With these, an *external* WhatsApp gateway we own could feed LangBot.

**Message model.** `MessageChain` with components (`Plain`, `Image`, `At`, `Voice`, …) and `MessageEvent` types come from `langbot_plugin.api.entities.builtin.platform.*` (SDK, not reviewed). Sessions are keyed by launcher type (person/group) plus launcher id.

**Pipeline** (`pkg/pipeline/`)
- Config-driven stage families:
  - `resprule` (when to respond)
  - `bansess` (banned sessions)
  - `cntfilter`
  - `preproc`
  - `ratelimit`
  - `longtext`
  - `respback`
  - `wrapper`
  - `process` (chat handler `process/handlers/chat.py`)
- Stages are registered by decorators plus import side effects (`pkg/utils/importutil.py:36`, `pkg/discover/engine.py:189`).

**Plugin system**
- `pkg/plugin/connector.py` talks to the Plugin Runtime.
- Plugins install from a marketplace or from GitHub release zipballs (`pkg/plugin/connector.py:1628-1770`, `groups/plugins.py:764-829`).
- Plugin `requirements.txt` files get pip-installed at startup (`pkg/core/bootutils/deps.py:70-83`). That is a supply-chain and code-execution surface.

**Session and conversation storage**
- The in-memory `SessionManager` (`pkg/provider/session/sessionmgr.py:53`) is explicitly "a cache, not durable history". Limits are in `templates/config.yaml:151-157`: 2000 sessions, 200 per workspace, 20 conversations per session, 100 messages, 24h idle TTL.
- Durable data goes through SQLAlchemy/SQLModel with Alembic migrations (`pkg/persistence/`, models in `pkg/entity/persistence/`): `transcript.py`, `monitoring.py` (session summaries), `agent_run.py`, etc.
- SQLite by default, PostgreSQL optional.

**Multi-tenant and bot model**
- `Workspace` (personal/team, status lifecycle, memberships: `pkg/entity/persistence/workspace.py:11-178`).
- Every `Bot` row is scoped to a workspace: `uuid, adapter, adapter_config JSON, enable, event_bindings, plugin_processors` (`pkg/entity/persistence/bot.py:39-58`). Each bot routes to a pipeline or agent through `event_bindings`.
- There is a separate "cloud" edition (`pkg/cloud/*`) with control-plane projection from Space.

**Web admin UI**
- `web/`: Vite + React Router 7 + shadcn/Tailwind SPA, served by the backend.
- Auth: JWT (secret auto-generated with `secrets.token_hex(16)`, `pkg/core/stages/genkeys.py`), argon2 passwords (`groups/user.py:4,154`), TOTP (Fernet-encrypted secret, `service/totp.py:17`), WebAuthn passkeys, and an 8-character recovery key.
- A global API key gives API/MCP access.

**LLM provider abstraction**
- `pkg/provider/modelmgr/`; requesters in `modelmgr/requesters/`: `litellmchat.py` (generic via **litellm**), `codex.py`, `qiniuchatcmpl.py`, plus embedding requesters.
- Model rows store `requester, base_url, api_keys JSON` (`pkg/entity/persistence/model.py:17-20`).
- A "Space" MaaS gateway is configured by default (`space.models_gateway_api_url: https://api.langbot.cloud/v1`, `templates/config.yaml:479`; `pkg/persistence/mgr.py:1625`).
- Agent runners are plugins (`pkg/agent/runner/`), with Dify/Coze/DeerFlow/WeKnora clients vendored in GPL `libs/`.

## 3. Dependency weight and runtime conflicts

- **Weight:**
  - About 80 direct Python deps (`pyproject.toml`); `uv.lock` resolves 287 packages.
  - Heavy or native pieces: chromadb (pulls in onnxruntime), qdrant-client, pymilvus, pgvector, asyncpg, pandas, tiktoken, litellm, langchain + langsmith, boto3/botocore, valkey-glide (Rust), cryptography, pynacl, discord.py, python-telegram-bot, slack-sdk, line-bot-sdk, matrix-nio, lark-oapi, dingtalk-stream, dashscope, mcp.
  - Dev tools are listed as **runtime** deps: `pip, ruff, pre-commit, uv, mypy` (`pyproject.toml`).
  - Size: `src/` 13 MB, `web/` 7.7 MB (without node_modules).
- **Python 3.14:**
  - `requires-python = ">=3.11,<4.0"` and `uv.lock` has resolution markers for `>=3.14`. The official image uses **Python 3.12.7** (`Dockerfile:28`).
  - In `uv.lock`, **onnxruntime 1.23.2 has no cp314 wheels** (only cp311/312/313), so a 3.14 install would likely fail or need a source build.
  - chromadb uses abi3 wheels (OK). valkey-glide, tiktoken, numpy, pydantic-core and grpcio have cp314 wheels.
  - Upstream doesn't test on 3.14 (Docker pins 3.12). **Unverified, since nothing was installed.**
- **Conflict risk with the Hermes venv:** very high. The broad `>=` floors on openai/anthropic/pydantic/mcp/litellm/langchain/httpx/aiohttp would fight Hermes's own pins. LangBot also auto-installs missing deps with `pip.main(['install', …])` at boot (`pkg/core/bootutils/deps.py:63-67`; triggered from `src/langbot/__main__.py:76-88`), which would mutate a shared venv. **In-process co-installation is not acceptable.**
- **Node service:** LangBot's backend has no Node component; the SPA is only built with node 22 (`Dockerfile:1-7`). There's no conflict with our Node service if LangBot runs as a separate container.

## 4. Security static scan (grep-based, not exhaustive)

| Area | Finding | Citation |
|---|---|---|
| eval/exec | No bare `eval(`/`exec(` in `src/` Python. | grep, 0 hits |
| Unsafe YAML | `yaml.load(..., Loader=yaml.FullLoader)` on local config/template files. FullLoader is not `safe_load`, but the input is operator config. | `pkg/core/stages/load_config.py:343`; `pkg/config/impls/yaml.py:50,54` |
| Dynamic import | `importlib.import_module` for config modules and component discovery. | `pkg/config/impls/pymodule.py:30,48`; `pkg/discover/engine.py:189`; `pkg/utils/importutil.py:36` |
| Runtime pip install | Boot auto-installs missing deps; plugin `requirements.txt` installed at startup. | `pkg/core/bootutils/deps.py:63-67,70-83` |
| Remote code | Plugins and skills downloaded from GitHub releases/marketplace and run in the Plugin Runtime (separate process; isolation depends on SDK, not reviewed). | `pkg/plugin/connector.py:91,1628-1770` |
| **Telemetry (default ON)** | `space.disable_telemetry: false` and `execution_trace: all`, flushed every 180 s. Posts to `{space.url}/api/v1/telemetry`, default `https://space.langbot.app`. Records include instance_id, workspace_uuid, model_name, adapter, runner, plugins, bounded error strings and resource bindings. Error strings could carry message fragments (not verified). It may attach a Space OAuth bearer token for the workspace owner. | `templates/config.yaml:475-500`; `pkg/telemetry/telemetry.py:67-153`; `pkg/telemetry/execution.py:415-440` |
| Heartbeat | Daily instance heartbeat (every 300 s in cloud mode): version, instance_id, deploy platform, DB/VDB type, counts of bots/pipelines/plugins and adapter names. Gated by the same `disable_telemetry`. | `pkg/telemetry/heartbeat.py:28,203-214,291-294,339-356` |
| Survey poll | POSTs to `{space}/api/v1/survey/pending`; gated by `disable_telemetry`. | `pkg/survey/manager.py:98-102,176-185` |
| Cloud ops telemetry | `runtime_ops.enabled: true` (cloud edition only, per comment). | `templates/config.yaml:330-338` |
| Default MaaS gateway | `models_gateway_api_url: https://api.langbot.cloud/v1`, `disable_models_service: false`. | `templates/config.yaml:479-482` |
| Network at import | No module-level `requests/httpx/urlopen` calls found (grep of top-level statements). Outbound calls start from `Application.run()` loops. Not exhaustive. | grep |
| **Credential storage** | Platform tokens live in `Bot.adapter_config` (plain JSON column) and LLM keys in `Model.api_keys` (plain JSON column). No at-rest encryption found for these. API responses mask with `***` (`service/secrets.py:8`). The JWT secret and recovery key are written in plaintext to `data/config.yaml`. TOTP secrets are Fernet-encrypted. | `pkg/entity/persistence/bot.py:53`; `pkg/entity/persistence/model.py:20`; `pkg/core/stages/genkeys.py` |
| CORS | `quart_cors.cors(app, allow_origin='*')` | `pkg/api/http/controller/main.py:79` |
| Frontend fingerprinting | `@fingerprintjs/fingerprintjs` (monitoring off) builds a browser visitorId and sends it to the LangBot cloud marketplace "likes" API. | `web/src/app/home/plugins/components/plugin-market/marketplace-likes.ts:1-45` |
| Frontend HTML | `rehype-raw` is paired with `rehype-sanitize` in the plugin README and debug dialog. Not checked for NewVersionDialog/MCPReadme. | `PluginReadme.tsx:7-8,129-130`; `DebugDialog.tsx:28-29,810-811` |

### REA evidence (frontend JS/TS only)

- **Input:** 187 `.js`/`.ts` files from `web/` (excluding node_modules, dist, dotfiles, `.env*`, symlinks). `tests/` was then removed because it contains dummy credential-looking fixtures. That leaves **129 files** in `/root/.hermes/cache/scratch/rea-langbot-web`.
- **Not analysed:** the 224 `.tsx` UI component files and 49 `.mjs` files, per the instruction to copy only .js/.ts.
- **Command:** `assimilis assimilate /root/.hermes/cache/scratch/rea-langbot-web --name langbot-web-v1`. Show with `assimilis engine show langbot-web-v1`.
- **Run facts:**
  - `rea.executed=true`, `targetExecuted=false`
  - 129/129 parsed, `parse_failures=0`, 131,433 AST nodes visited, 1,221 findings (REA fact records, not vulnerabilities)
  - evidenceId `ev_7bb8d458ac0142a0a2f157f509cbd1d6707fa10a1208c727a19fba213843be3e`, evidenceSha256 `c2941494afc1a3c0ccefe71481d82c2ec7f72956282c8dc7ffc2930a844dc89f`
  - sourceDigest `4d51a41b3ae81a60000eacd9b4bf6d8cf47515bee9800ba6259f42b8640e3a9c`
- **Consumer security scan:** `risk.score=0, findings=[], complete=true`. Env vars seen: `LANGBOT_RUNNER_API_URL`, `LANGBOT_RUNNER_BROWSER_OUTPUT`, `LANGBOT_RUNNER_WEB_PORT` (Playwright configs).
- **Electron summary:** all zero (no browser windows, preload, IPC or native addons). Expected, since this is a plain SPA.
- **Limits:**
  - Coverage is `partial, truncated=true`. The semantic graph hit its 5,000-node cap, covering only **25 of 129 modules**, with 1,647 unknowns.
  - Six i18n locale files exceeded the result budget.
  - REA says unavailable facts "must not be read as absence".
- **State:** `blocked`, verdict `red`, `license: NONE`. This happened because I deliberately didn't copy the LICENSE file into the subset. It is an artefact of the subset, not a property of LangBot (root licence is Apache-2.0).
- **Bottom line:** REA ran cleanly and found nothing alarming in what it covered, but coverage is too thin to support any safety claim about the frontend.

## 5. Recommendation

**Overall: REFERENCE ONLY. Don't assimilate code, embed or vendor it.**

Why:
1. It doesn't solve the actual problem (no WhatsApp).
2. Its scale, tenancy model, web UI and cloud coupling duplicate what Assimilis and Hermes already own.
3. Running it in-process would mutate the venv (runtime pip), clash on dependencies, and add telemetry plus remote plugin code execution.
4. `libs/` is GPL-3.0.

**Patterns worth re-implementing in our own code** (Apache-2.0 allows borrowing with attribution; these are ideas, not copied code):
- Adapter contract shape: listener registration, `send_message(target_type, target_id, chain)`, `reply_message`, `reply_message_chunk` for streaming, `is_muted`, `get_launcher_id`, `get_supported_apis`/capabilities, `run_async`/`kill`.
- Normalised `MessageChain` of typed components, and session ids built as `{launcher_type}_{launcher_id}`.
- Aggregator → QueryPool → Controller with **per-session serialisation plus global concurrency caps**. Debounce-merging bursts of user messages is good for WhatsApp.
- Config-driven pipeline stages: response rules, banned sessions (useful as our pause/handoff primitive), content filter, rate limit, long-text splitting.
- `http_bot` design: HMAC-signed inbound webhook, idempotency-key reservation with pruning, per-session ordered outbound worker, explicit session reset endpoint.
- Bounded process-local session cache with per-tenant caps and idle TTL. Durable transcripts are kept separate.

**If LangBot is ever run (non-WhatsApp channels only):**
- Separate container: official image, Python 3.12, its own DB volume.
- Set `space.disable_telemetry: true`, `execution_trace: off`, `disable_models_service: true`, and blank `space.url`.
- Egress allow-list. No plugin marketplace. Box disabled.
- Talk to it only through its HTTP Service API (`POST /api/v1/platform/bots/<uuid>/send_message`, `groups/platform/bots.py:149`) or through its `http_bot`/`websocket` adapters.
- Never mount Hermes credential homes or WhatsApp session stores into it.

**WhatsApp path (outside LangBot):** decide between the official WhatsApp Business Cloud API (Meta webhooks plus Graph `/{phone_id}/messages`; ToS-compliant, needs a business number and templates for messages outside the 24h window) and the existing unofficial web-client session (Baileys/whatsmeow-class; ban risk). Matrix + mautrix-whatsapp would just be the unofficial path with two extra moving parts.

### Proposed ChannelOrganelle interface (LangBot concept mapping)

```ts
interface ChannelOrganelle {
  // LangBot: Bot row {adapter, adapter_config} + adapter.run_async(); workspace_uuid = tenant
  connect(account: { tenantId: string; channel: 'whatsapp'|'telegram'|...; credentialRef: string }): Promise<ConnectionHandle>;
  disconnect(handle): Promise<void>;                       // adapter.kill()

  // LangBot: adapter.register_listener(MessageEvent) → RuntimeBot; normalised MessageChain
  onMessage(handler: (evt: { tenantId; conversationId /* launcher_type+launcher_id */;
                            sender; parts: Part[] /* Plain|Image|Voice|File|Mention */;
                            platformMessageId; idempotencyKey; receivedAt }) => Promise<void>): Unsubscribe;

  // LangBot: send_message(target_type,target_id,chain) / reply_message(source,chain,quote) / reply_message_chunk
  send(conversationId, parts: Part[], opts?: { replyTo?: string; stream?: boolean }): Promise<{ platformMessageId }>;

  // LangBot equivalent: bansess stage / resprule (stop responding per session) + http_bot session reset.
  // LangBot has no first-class human-handoff; implement in Assimilis as conversation state, not in the adapter.
  pause(conversationId, reason: 'human_handoff'|'opt_out'|'admin'): Promise<void>;
  resume(conversationId): Promise<void>;
  handoff(conversationId, toOperator: string): Promise<void>;

  // LangBot: no broadcast primitive; only per-target send_message via HTTP API (groups/platform/bots.py:149).
  // Implement as rate-limited fan-out of send() with WhatsApp template/24h-window policy enforcement.
  broadcast(tenantId, audience: ConversationId[] | SegmentRef, parts | templateRef, policy): Promise<BroadcastReport>;

  // LangBot: SessionSummaryReader over monitoring_sessions (pkg/persistence/session_summary_reader.py)
  listConversations(tenantId, filter?: { since?; status?: 'active'|'paused' }, page?): Promise<ConversationSummary[]>;

  capabilities(): { streaming: boolean; media: string[]; templates: boolean; groups: boolean }; // get_supported_apis
}
```

## What I could not verify

- `langbot-plugin` SDK 0.7.16: adapter base class, message entities, Plugin Runtime isolation and Box sandbox. Not present locally, not reviewed.
- Fork divergence from upstream and commit history (shallow clone, 1 commit).
- Whether telemetry error strings can include end-user message text.
- Actual Python 3.14 installability: inferred from `uv.lock` wheel tags only.
- Full outbound-network inventory. The grep is not exhaustive and dynamic URLs (configured endpoints, plugin code) aren't covered.
- Licences of the ~287 transitive Python packages and ~89 npm packages.
- The `.tsx` frontend files (not given to REA) and the ~80% of .js/.ts modules REA's truncated graph didn't cover.
- Matrix/mautrix-whatsapp licence and behaviour (external, not in repo).
