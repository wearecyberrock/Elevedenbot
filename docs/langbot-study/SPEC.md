# LangBot behaviour specification (clean-room study)

This is a plain-language description of what LangBot does and how its parts fit together. It is written for a builder who must not read LangBot's source. It contains no LangBot code, configuration files, schemas, prompts, strings, styles or assets. Where a number is given, it is an observed default behaviour, not a requirement for Wha Gwan.

Studied version: see `PROVENANCE.md`. All statements describe that one commit.

---

## 1. The big picture

LangBot is a single Python server process that connects chat platforms ("messengers") to large language models (LLMs), agents and plugins, and offers a web management panel. It runs one web server that serves both the management API and the built single-page UI.

Inside the process, a message travels along this chain:

1. A **platform adapter** receives a native event from a messenger and converts it into LangBot's shared event and message model.
2. A **RuntimeBot** (one per configured bot, which means one per messenger account) decides where the event goes, using that bot's routing rules. It can discard the event, send it to a pipeline, send it to an agent, or notify plugin subscribers.
3. A **MessageAggregator** can wait briefly and merge several quick messages from the same sender into one turn.
4. The merged turn becomes a **Query** and is placed in a **QueryPool**, which is a bounded waiting queue.
5. A **Controller** takes queries from the pool. It respects a global concurrency limit and a per-session limit (by default one at a time per conversation), so each conversation is handled in order.
6. A **RuntimePipeline** runs the query through a fixed, ordered list of **stages**, such as rules, filters, rate limits, AI processing, output shaping and sending.
7. The AI stage hands the turn to an **agent runner**, which is provided by a plugin. The host keeps control of authorisation, tools, history and telemetry.
8. Output stages send text, cards, streamed chunks or files back through the same adapter that received the message.

A management API and an MCP server (a machine interface for AI agents) sit beside this chain and use the same service layer.

Plugins run in a **separate plugin runtime process**, connected over standard input/output or a WebSocket. An optional **sandbox runtime** ("Box") runs code-execution tools in containers.

Everything is scoped to a **workspace**, which is LangBot's tenant. Each runtime object (bot, pipeline, model, session) carries the workspace it belongs to, a placement generation (a counter that makes stale copies fail) and an instance identity. Each object checks that these match before it acts. Public webhook calls never take the workspace from a request header. The server looks up the bot by its opaque identifier and uses the workspace already bound to that bot.

---

## 2. Platform adapters

### 2.1 What an adapter is

An adapter is a class that every messenger integration implements. Each one has a manifest that lists its name, icon, description and the configuration fields the UI should display. Field types include text, secret, Boolean, select, and read-only system values such as the server's outbound IP addresses. The UI builds the bot form from this manifest, so a new adapter needs no UI code.

Each adapter provides these capabilities:

- **Listener registration.** The core registers handlers for direct-message events, group-message events, and (on newer adapters) a general "event happened" stream. The adapter calls these handlers when something arrives.
- **Two converters.** The first turns a native inbound message into the shared message chain. The second turns a shared message chain into the native outbound format. Each adapter also has an event converter for non-message events.
- **Send.** Sends a message to a target, given a target type (person or group), a target identifier and a message chain. This is used for messages the bot starts itself.
- **Reply.** Replies to a specific inbound event, optionally quoting the original message.
- **Streamed reply.** Some adapters can show a reply as it is generated. These adapters report that they support streaming and accept chunk-by-chunk updates with a "final" flag. Some create a "card" first and then edit it in place.
- **Supported events and supported platform APIs.** These declarations list which event types the adapter emits and which semantic platform actions it can perform, such as editing, reactions, deleting messages, or muting and removing group members.
- **Custom session identity.** An adapter can override which conversation a message belongs to. For example, a forum topic inside a group can count as its own conversation.
- **Processing indicator (optional).** The adapter can show a "typing" or "working" state while the AI runs.
- **Mute check, run, and kill.** The adapter can check whether the bot is muted, start its connection loop, and stop it.
- **Unified webhook handler (optional).** Adapters that receive HTTP callbacks expose one handler that the shared webhook route calls.

### 2.2 How each messenger connects

LangBot uses three connection styles:

- **Inbound HTTP webhooks.** Every bot gets a stable callback address, made from the server's public base URL, a fixed prefix and the bot's identifier. An optional sub-path follows. The shared route finds the bot by identifier, refuses disabled bots, re-checks that the bot's workspace binding is still current, and passes the raw request to the adapter. The adapter then verifies the platform's signature or token. Platforms that use this style include WeCom (internal app, customer service and AI bot), WeChat Official Account, LINE, Lark/Feishu (optional), QQ Official (optional), Slack (when not in socket mode) and the generic HTTP bot.
- **Outbound long-lived connections** started by LangBot. Examples are Telegram (polling through its bot library), Discord (gateway), Slack socket mode, KOOK, Mattermost, Matrix (sync loop), Satori, DingTalk stream mode, a WeChat pad-protocol bridge and a WeChat QR-login long-poll bridge.
- **Inbound WebSocket connections** from a protocol client. The OneBot (QQ) reverse-WebSocket mode works this way. The client connects to the bot's address and presents a bearer token, a role header and a self-identifier.

There is **no WhatsApp adapter** in the studied commit.

Credentials are entered per bot in the UI: tokens, app IDs and secrets, encryption keys, signing secrets and verification tokens. Some platforms have a "one-click create" or "quick setup" helper, or a QR login flow. Matrix supports bridges to other networks and can run a bridge login command.

Ingress safety observed:

- Webhook processing runs inside a bounded worker pool for each workspace. If the pool is full, the caller gets a "too many requests" response.
- Adapters that may replay old events after a restart (sync-style APIs) remove duplicates by checking a durable event journal before processing.
- The generic HTTP bot accepts an idempotency key header and drops repeats within a ten-minute window.

### 2.3 The normalized inbound message (described)

An inbound message event has the following parts:

- The **sender**: platform user identifier, display name and, in groups, the member's role.
- The **group** (for group messages only): group identifier and name. Direct messages have no group.
- The **message chain**: an ordered list of components. The core types are:
  - plain text;
  - a mention of a user, or of everyone;
  - an image, given as a URL, base64 data or a local path;
  - a voice clip, given as a URL or base64 data, with an optional length;
  - a file, with a name and size;
  - a quote of an earlier message, carrying that message's own chain and its sender;
  - a forwarded bundle of several messages;
  - a platform emoji or face;
  - a **source marker**, which holds the platform message identifier and timestamp and is always the first component;
  - an "unknown" placeholder for anything the adapter cannot map.

  Some platforms add extra component types for mini-programs, links, app messages and similar content.
- The **time** and a reference to the raw native event.

Newer event-based adapters also emit typed **events** with stable names, for example: message received, message edited, message deleted, reaction, member joined, member left, member banned, bot invited to a group, bot removed, bot muted, friend request received, group info updated and feedback received. Each event names an actor (who did it), a subject (what it affects) and an input. A non-message event is never turned into fake user text.

To make routing filters easier, the core adds computed fields to each event: the joined plain text, the list of component types, whether the bot was mentioned, and whether the chat is a group or a direct message.

### 2.4 Outbound sending

- The pipeline normally **replies** to the inbound event. The reply can optionally quote the original. In groups it can optionally start with a mention of the sender.
- If the adapter supports streaming and the response is a stream, chunks go out progressively. If a streamed delivery fails, the core logs it, keeps consuming the agent's output and, for the final chunk, **tries once more as a normal (non-streamed) reply**.
- Bot-initiated sends go through the send call, with an explicit target type and target identifier.
- Agents do not get raw access to the adapter. Platform actions are offered to agents as named **semantic tools** of two kinds:
  - **Event-scoped tools.** The host fixes the target (user, group or message) from the current event, and the agent fills in only parameters such as the reply text or a mute duration.
  - **Platform-scoped tools.** The agent may choose the target. These must be explicitly allowed in the agent's configuration.

  The final tool set is the intersection of the agent's allowed tools, the runner's declared permissions, what the adapter supports and what the current event can safely target. The host checks the tool call again when it runs. A raw "call any platform API" pass-through is deliberately not offered to agents.
- The generic HTTP bot posts replies to a callback address set in configuration, never one supplied in a message. Callbacks are signed. A callback that fails with a server error or a transport error is **retried automatically** with exponential backoff, up to a configured count (three by default).

### 2.5 Media

- Inbound images become model input as URLs or inline base64. They are kept only if the agent runner accepts multimodal input and, when the host's own models are used, if the chosen model is marked as having vision. Otherwise, images are also stripped from the stored history before the call.
- Voice clips and files are passed to the model as file attachments. LangBot has no built-in speech-to-text step. Some platforms provide their own transcripts.
- Quoted messages can be merged into the user's turn, including the quote's images and files, when "combine quote" is on.
- Image URLs from platforms that expire (for example OneBot) are renewed before model calls and in history views. Stored payloads keep stable references to a shared URL catalogue rather than raw URLs.
- Inline images in stored records expire after a retention period. A separate media cache and file storage (local or S3) have their own retention and size limits.
- Outbound media (images, files, voice) is supported per adapter through the converters. Agents that produce files in the sandbox must explicitly export them before they can be sent.

### 2.6 Groups versus direct chats

- Each conversation is identified by a **launcher type** (person or group) and a **launcher identifier**. In a direct chat, the identifier is the sender. In a group, it is the group, so the whole group shares one conversation history. An adapter can override this, for example to separate threads.
- Group messages must pass the **group respond rules** (section 3.2) before the bot answers. Direct messages skip those rules and are always answered unless another stage stops them.
- Output options such as mentioning the sender apply only to groups.

---

## 3. The message pipeline

### 3.1 Stage order

A pipeline runs the following stages in this order:

1. Group respond-rule check (groups only).
2. Access control check (block list or allow list).
3. Content filter, before the AI.
4. Pre-processing: load the session and conversation, build the prompt, attach media, choose the model and tools.
5. Rate limit: take a slot.
6. Message processing: either a command or a chat turn with the agent runner.
7. Rate limit: release the slot.
8. Content filter, after the AI.
9. Response wrapper: turns the agent output into message chains and handles tool-call notices and plugin "response" events.
10. Long-text handling.
11. Send the response back.

Each stage returns either **continue** or **interrupt**. A result may also carry a notice for the user, which is sent immediately, plus console, debug and error notes for logs and monitoring. A stage may yield several results in a row, for example one per streamed chunk. Each result then runs through all later stages before the next one is produced. This is how streaming flows through output filtering and sending.

### 3.2 Triggers and wake rules (groups)

A group message continues if **any** of these rules matches:

- **Mention**: the message mentions the bot. The mention is removed before the text reaches the model.
- **Prefix**: the message starts with one of the configured prefixes, which are then removed. The default prefix is a short keyword.
- **Regular expression**: the message matches one of the configured patterns.
- **Random**: a probability between 0 and 1 of answering a message that no other rule matched.

If no rule matches, the pipeline stops silently. Follow-ups to an agent that is waiting for structured input skip these rules.

There are no wake words for direct chats. Every direct message is treated as addressed to the bot.

### 3.3 Ignore rules and access control

- **Ignore rules** apply to both direct and group messages. Messages that start with listed prefixes, or match listed patterns, are dropped.
- **Access control** works in one of two modes, block list or allow list. Entries name a conversation by its type and identifier. There are wildcards for "every group" and "every direct chat", and for one user in both kinds of chat. In block-list mode, matching conversations are ignored. In allow-list mode, only matching conversations are answered.
- **Routing** happens earlier, at bot level (section 4.3). A routing rule can also discard a message before any pipeline runs. A discarded message is still recorded for monitoring.
- **Outbound webhooks** (section 6.5) can tell the core to skip the pipeline for a message.

### 3.4 Message aggregation (debounce)

When aggregation is on, messages that arrive close together are kept briefly. The buffer is keyed by workspace, bot, conversation, sender and pipeline. The default delay is 1.5 seconds and can be set from 1 to 10 seconds. Each new message restarts the timer, and the buffer holds at most ten messages. When the timer fires, the messages are merged into one turn, with their chains joined by line breaks. Messages from different workspaces or scopes are never merged.

### 3.5 Session and conversation memory

- A **session** is a conversation slot: workspace, bot, pipeline, launcher type and launcher identifier. It is kept in memory with a lock that, by default, lets one query run at a time.
- A session holds several **conversations**, up to twenty by default, each with its own message list and prompt. Only the newest is active.
- A conversation **expires** after a configured idle time. The next message then starts a fresh conversation.
- The number of rounds sent to the model can be capped. Older rounds are trimmed.
- Global caps limit total sessions, sessions per workspace, messages per conversation, and idle time before a session is evicted.
- For plugin-provided agent runners, the full history is also kept in a durable **transcript store**, so a runner can reload it.
- **Steering**: if an agent run is still active for the conversation when a new message arrives, the new message can be offered to the running agent as extra input instead of waiting in the queue. Group messages must still pass the respond rules first.

### 3.6 The model call (chat turn)

1. Pre-processing resolves the pipeline's chosen **runner**. It then resolves the primary model and any **fallback models**, skipping missing ones. It also builds the **tool catalogue**: plugin tools, MCP tools, sandbox tools and skills, filtered by the pipeline's bindings and the runner's resource policy.
2. The user's message chain becomes model content: text, images if allowed, files and voice. A plugin event fires at this point, and plugins may rewrite the default prompt and the message list.
3. The chat handler fires a "normal message received" plugin event, which is either "person" or "group". A plugin may **prevent the default** behaviour and supply its own reply, or no reply at all.
4. Otherwise, the agent orchestrator runs the runner. The result streams or arrives whole. Tool calls may happen in between. The host enforces limits on total generated characters and on the number of stream chunks.
5. Afterwards, the response wrapper can optionally show tool-call notices to the user and can remove "thinking" content. A plugin event fires for the produced response.

The **LLM request policy** works as follows:

- The host owns deadlines and retry decisions. The defaults are a five-minute total deadline, two minutes for the first event and for gaps between events, plus connect, read, write and pool timeouts.
- Retries are **zero by default** and can be raised to at most five. Retries stop as soon as any upstream event has arrived. Quota, authentication and invalid-request errors are never retried. Retry-After headers are honoured only within the remaining time budget.
- Settings come from three layers, each overriding the one before: the instance, the model's extra parameters, and the individual call.
- No automatic tool replay, model fallback by retry, or key rotation happens inside this policy.

### 3.7 Rate limits

LangBot uses a fixed-window counter for each conversation. The key includes workspace, bot, pipeline, launcher type and identifier. Settings are the window length, the maximum requests per window and a strategy:

- **drop**: refuse the request and tell the user to try later. The notice text can be changed.
- **wait**: hold the request until the next window.

The default is sixty requests per sixty seconds. Counter memory is capped, and idle counters are evicted.

### 3.8 Content filtering

The filter has a scope: incoming only, outgoing only, or both. It is built from a chain of filters:

- an "ignore content" filter;
- a sensitive-word filter driven by a word list. Its result is pass, mask (replace the words) or block;
- a cloud moderation filter. It exists in the source but is disabled.

Messages that contain anything other than text skip the incoming filter. A block on input stops the turn, and the user may get a notice. On output, masked text replaces the response, and a block stops sending.

### 3.9 Commands and admin commands

- Commands are recognised by a **prefix**, set for the whole instance. By default this is an exclamation mark, in both its ASCII and full-width forms. Commands can be switched off for the whole instance.
- In the studied version, the old built-in conversation commands (list, switch or delete conversations, show the prompt, resend the last message) are **disabled**. Commands now come from **plugins**: the core lists the commands that the pipeline's bound plugins provide and runs the matching one, otherwise it returns "command not found".
- **Privilege** has two levels, normal user and admin. A sender counts as admin if the bot's **bot admins** list contains their launcher type and identifier, which is a platform user or group ID entered in the UI. Commands and their subcommands declare the lowest privilege they need.
- A plugin event ("command sent", for person or group) fires first, and plugins may intercept the command.

### 3.10 Output shaping

- **Long text**: above a character threshold (1,000 by default), the reply can be left unchanged, sent as a merged "forward" bundle, or rendered as an image using a configured font.
- **Forced delay**: an optional random wait between a minimum and maximum before sending.
- **Mention the sender** (groups) and **quote the original**.
- **Remove thinking content** from model output.
- **Track function calls**: show the user a notice of which tools ran. The text can be changed.

---

## 4. Configuration model

### 4.1 Instance configuration

One instance-level YAML file holds server-wide settings. It is generated from a template on first run. Its groups cover:

- **API**: listen address and port, the public webhook base URL used to build bot callback addresses, an extra webhook base, the web UI URL, and an optional global API key.
- **Command**: on/off and the prefixes.
- **Concurrency**: total concurrent pipelines, concurrent queries per session, and pending-queue caps for the instance and for each workspace.
- **System**: instance ID and edition, disabled adapters, outbound IPs shown to admins, limits on bots, pipelines, extensions and knowledge bases, and retention caps for tasks, sessions and WebSocket chats. It also sets response size and chunk limits and the login token lifetime.
- **Storage back-ends**: database (SQLite or PostgreSQL), vector database (several choices) and file storage (local or S3), with retention and cleanup.
- **Plugins**: runtime connection, marketplace on/off, and resource limits for each plugin worker and for all workers together (CPU, memory, processes, files, restarts).
- **Sandbox** limits and admission rules.
- **MCP** limits.
- **Monitoring** query limits and automatic cleanup.
- **LLM request policy** (section 3.6).
- **Telemetry and hosted services**, linked to the vendor's cloud. Some are **on by default**.
- **Workspace invitations** by email.

### 4.2 Pipeline configuration

A pipeline is a stored record with a name, description, emoji, a version marker, a "default" flag, an ordered stage list, a configuration object and extension preferences. The configuration has four sections, and each appears as a tab in the UI:

- **Trigger**: group respond rules (mention, prefixes, patterns, random probability), access control (mode and lists), ignore rules (prefixes and patterns), message aggregation (on/off and delay) and "combine quoted message".
- **Safety**: content filter (scope and sensitive words) and rate limit (window, limit, strategy).
- **AI**: the selected runner, the conversation idle-expiry time, and the runner's own settings. The runner's plugin supplies the form for these settings. For the built-in local agent they include the model, fallback models, the prompt and the maximum rounds.
- **Output**: long-text threshold, strategy and font; forced delay range; error handling mode and custom notice texts for each failure kind; mention sender; quote origin; track function calls; and remove thinking.

**Extension preferences** say which plugins and MCP servers this pipeline may use. The choice is either "all" or an explicit list. They also say whether MCP resources are attached for the agent to read.

### 4.3 Bots, and binding one brain to many platforms

- A **bot** is one messenger account. It has a name, description, adapter type, adapter configuration (credentials), an enabled flag, **event bindings** and **plugin processor subscriptions**.
- A bot does not own its AI behaviour. **Pipelines** and **agents** are separate, reusable processors. Many bots, on any mix of platforms, can point at the same pipeline. That is how one assistant serves Telegram, Slack and WeCom at once.
- **Event bindings** are an ordered list of rules. Each rule has:
  - an **event pattern**, such as "message received" or a wildcard;
  - optional **filters**, each with a field path, an operator (equals, not equals, contains, does not contain, starts with, or regular expression) and a value. The field can be one of the computed fields described in section 2.3;
  - a **target**, which is a pipeline, an agent or "discard";
  - an **enabled** flag, a **priority** and an **order**.

  For each event, the matching rule with the highest priority wins, and earlier order breaks ties. Only one main target runs. Pipelines accept only message events. Agents accept the event types they declare. The binding evaluation can be **diagnosed** step by step, showing why each rule matched or failed. A route trace is also recorded.
- **Plugin processor subscriptions** run plugin listeners alongside the main route. They observe the event and do not replace the main target.
- The bot detail page also manages **bot admins**, which are the platform users who may run admin commands.

### 4.4 Models and providers

- A **model provider** record holds a requester type (which API dialect to use), a base URL and a **list of API keys**. A small token manager can step through the keys.
- Three model kinds exist, and each points at a provider:
  - **LLM models**, with abilities such as vision and function calling, a context length, reasoning or thinking settings (including a token budget), extra arguments and a preferred ranking;
  - **embedding models**;
  - **rerank models**.
- **Requesters** are described by manifests. About forty LLM requesters ship with LangBot. They cover OpenAI-compatible chat, Anthropic messages, Gemini, Ollama, LM Studio, OpenRouter, DeepSeek, Mistral, Groq, xAI, Moonshot, Zhipu, many Chinese cloud and aggregator platforms, a LiteLLM route and a subscription-based Codex route. About thirty embedding and rerank requesters ship too. Most calls go through a LiteLLM-style layer. Each provider gets a pooled HTTP connection.
- A provider can be marked as "manufacturer", "aggregator" or "self-hosted" for display.
- A hosted **models service** from the vendor's cloud can add models to a workspace automatically when the user signs in to the vendor account.
- For OpenRouter, the host adds attribution headers and a pseudonymous conversation header. The header is a hash of workspace, bot, pipeline and session. These can be switched off.

---

## 5. Extension points

### 5.1 Plugins

- Plugins are packages installed from the vendor **marketplace**, from a **GitHub release** or from an uploaded archive. They run in the separate plugin runtime, inside worker processes with resource limits. A "certified plugin" policy exists. Each plugin has its own settings form, README, icon, logs and asset files.
- A plugin can contain these **component kinds**:
  - **Event listener**: receives events, such as a message received, a prompt being prepared, a response produced or a command sent. It can change prompts, prevent default handling or supply replies.
  - **Tool**: a function that agents can call.
  - **Command**: a chat command.
  - **Runner**: a whole agent implementation (section 5.2).
  - **Knowledge engine** and **parser**: retrieval-augmented generation (RAG) back-ends and document parsers.
  - **Page**: a custom page inside the web UI, with its own small API.
  - Message platform adapters and LLM requesters are also component kinds, mostly built in.
- Plugins can keep small binary key-value storage, with a size cap.
- Plugins are bound **per pipeline**, either all or a selected list. Commands, tools and events are filtered to the bound plugins.
- A debug WebSocket lets developers attach a plugin under development.

### 5.2 Agent runners

The AI behaviour of a pipeline or agent is supplied by a **runner plugin**. Official runners include:

- a local agent, which uses the host's models, tools and history;
- connectors to external agent platforms: Dify, Coze, n8n, Langflow, DashScope, DeerFlow, WeKnora and Tbox;
- coding-agent runners: Claude Code, Codex and an ACP agent.

Each runner declares its capabilities, such as multimodal input, tool calling, streaming and steering, along with its permissions and its configuration form.

The host builds a **run context** for each run. It contains the event envelope, the conversation, the resources the run may use (models, tools, knowledge bases, files), a delivery context that describes what the platform can do, and a run ledger. The host records every run's events for monitoring and debugging.

Structured **human input** is also supported. An agent can ask for a form with fields, selects or buttons. The adapter renders it as a card or as buttons. The user's submission resumes the original run without needing another mention.

### 5.3 Tools, MCP, skills and sandbox

- The **tool manager** gathers tools from four sources: native sandbox tools, plugin tools, external **MCP servers** (registered in the UI and connected over HTTP or local standard input/output), and **skills** (packaged instructions and scripts with versioned, read-only publications).
- The **sandbox** ("Box") runs execution tools and local MCP servers in containers, or in other isolation back-ends. It has quotas and admission rules.
- LangBot also runs **its own MCP server**, which exposes part of its management API to outside AI agents. It is authenticated by the global API key or by user tokens.

### 5.4 Knowledge bases

Knowledge bases hold uploaded files. The files are parsed, split into chunks, embedded and stored in a vector database. Optional reranking is available. External engines can be used through plugins. Runners use knowledge bases as resources.

### 5.5 Outbound webhooks

A workspace can register outbound webhooks, sixteen at most by default. Every inbound direct or group message is posted to each webhook with a short timeout, subject to a global limit on deliveries in flight. If any webhook's JSON answer asks to skip the pipeline, the bot does not answer that message.

---

## 6. Errors shown to users, and monitoring

### 6.1 User-facing failure behaviour

- The **error handling mode** has three settings for AI request failures:
  - **show the raw error** text to the user;
  - **show a hint**, which is a short generic failure notice and the default;
  - **hide** the failure completely.
- Specific failures have their own notices: runner not found, runner not authorised for this pipeline, runner temporarily unavailable (when retrying makes sense) and runner execution failed. There are also notices for rate limiting, for the content filter blocking a message, for a content filter error, and for tool-call tracking. Every notice text can be customised. When left empty, it is shown in the workspace's language. LangBot ships about eight UI and notice languages.
- Group notices can start with a mention of the sender. When the adapter streams, notices are sent as a final chunk.
- Internally, every interruption with an error note marks the message as failed in monitoring. It also records an error entry that includes bot, pipeline, session and message identifiers, plus the stack trace when one exists.

### 6.2 Monitoring and logs

- Monitoring records cover:
  - messages, with status;
  - LLM calls, with timing breakdowns, complete provider usage (tokens, cache, reasoning and cost when the provider supplies them) and structured errors;
  - tool calls;
  - embedding calls;
  - sessions, as list summaries;
  - errors;
  - user feedback, such as thumbs up or down from platforms that support it.
- Records are kept for a set number of days, with automatic cleanup and export.
- Each bot has a live **event log** viewer, a **session monitor** and an adapter-event debug view.
- Every agent run has a timeline and a trace.

---

## 7. Web UI: pages and navigation (described)

The UI is a single-page application. It has a left sidebar, a main content area and dialogs for settings. It supports light and dark themes and several languages.

**Before sign-in:** login, registration (first admin), password reset, invitation acceptance, workspace picker, a "backend unavailable" page and a sign-in callback for the vendor's cloud account.

**First-run wizard ("Quick start"):** walks a new user through choosing a messenger, entering its credentials, choosing a runner and model, and creating the first bot and pipeline.

**Sidebar entries:**

1. **Quick start**: the wizard.
2. **Monitoring**: overview charts and tabs for messages, model calls, errors, sessions and feedback. It has time and bot filters, detail drawers and export.
3. **Bots**: a card grid of bots, each showing platform icon, name, status and enabled switch. A bot's detail view has:
   - a configuration form built from the adapter manifest, including the webhook address to copy and setup help;
   - an **event bindings** editor (add rules, choose the event pattern, add filters, pick a pipeline, agent or discard target, set priority, see a routing explanation, and test with a sample event);
   - plugin processor subscriptions;
   - a **bot admins** dialog;
   - a **log** viewer;
   - a **session** monitor.
4. **Agents** (pipelines and agents together): a card list. A pipeline's detail view has:
   - configuration tabs for trigger, safety, AI and output;
   - an **extensions** tab that binds plugins and MCP servers;
   - a **debug chat** dialog for talking to the pipeline in the browser, as a person or as a group, without a messenger;
   - a monitoring tab.

   An agent's detail view has its runner choice, supported event patterns, tool permissions (event-scoped tools, platform-scoped tools and other tools), a debug panel that can send sample events, a run list and an execution trace.
5. **Knowledge**: knowledge bases, their files and their retrieval settings.
6. **Installed plugins** (extensions): installed plugins, each with settings, README, logs and enable or disable controls. MCP servers and skills have their own pages under the extensions area.
7. **Add extension**: a marketplace browser, plus installation from GitHub or an uploaded file.
8. **Plugin pages**: custom pages contributed by plugins.

**Global dialogs:** models (providers and models, with a connection test), system settings, workspace settings (members, invitations, quotas and storage analysis), account settings (password, passkeys and two-factor authentication), API integration (API keys), a new-version notice, and a guided tour. A built-in **workspace assistant** chat panel helps users operate the panel.

**Embeddable web chat:** a script widget for external websites, protected by a human-verification challenge. It supports history, reset and feedback.
