---
name: token-efficiency
description: >-
  Use when a session is getting long or slow, a usage limit or API bill is climbing, or you write code that calls an AI model. Keeps context small, caches stable prompt prefixes, compacts or restarts long sessions, and trims what is sent and generated, without lowering quality.
owner: all
last_verified: unproven
---

# Token efficiency

Every token in context is paid for again on every turn. A conversation holding 780,000 tokens re-reads all of them on each message: about $3 a message on Claude Opus 5.5 without caching, about $0.16 with it. These rules cut that without making the work worse.

## When to use
- A session is past about 60-70% of its context, or answers are getting slower or vaguer.
- A usage limit or an API bill is climbing.
- You are writing or reviewing code that calls a model (Eden, Hermes, Vigil, Chappa's AI review, Quantgent).

## A. In your own session (Claude Code, Codex, Antigravity, Hermes CLI)
1. **One task, one session.** Start a fresh session when the task changes. Carry over a five-line handoff (goal, files, decisions, next step, open risks), not the whole chat.
2. **Compact or restart before about 80% full** (see `context-and-skills-playbook`). In Claude Code, use `/compact <what to keep>`, or `/clear` for a new task. Auto-compact is a safety net, not a plan.
3. **Read narrowly.** Search first (grep, glob), then read only the lines you need (offset and limit). Never read a whole generated, minified, lock, log or data file.
4. **Keep tool output small.** Pipe to `tail -n 40`, `head` or `grep`. Use `git diff --stat` / `--name-only`, `ffmpeg -v error`, and select JSON fields (`jq`, `node -e`) instead of dumping them.
5. **Send broad searches to a sub-agent or a script** that returns a summary, so the raw output never enters the main context.
6. **Images and PDFs are expensive.** Look at small crops or a contact sheet (for example six frames at 300 px wide), not full-resolution screenshots, and only when you need to see something.
7. **Don't re-read what is already in context**, and don't paste the same file twice.
8. **Keep always-loaded files short.** Rules in `AGENTS.md`, `CLAUDE.md` and `hermes/SOUL.md` take one line each; procedures belong in skills.

## B. In code that calls a model
1. **Cache the stable prefix.** Order every request as: tools, system prompt, fixed reference docs, conversation, then the new message. Anything that changes per request (the time, a user name, ids, search results) goes after the last stable part, never at the top.
   - **Claude API:** add `cache_control: {type: "ephemeral"}` (at the top level, or on the last stable block; at most 4 breakpoints). Cache reads cost a fraction of fresh input: on Opus 5.5, $0.20 instead of $4.00 per million tokens. Prefixes shorter than roughly 512-4,096 tokens (it depends on the model) are not cached.
   - **Other providers (OpenAI, Gemini, OpenRouter):** many cache a repeated prefix automatically or with their own setting, and the same ordering makes it work. Check that provider's docs before you rely on it.
   - **Silent cache killers:** a timestamp or random id in the system prompt, JSON with unsorted keys, a tool list that changes order, switching model or effort mid-conversation.
   - **Prove it:** log the provider's cached-token count (Claude: `usage.cache_read_input_tokens`). If it stays at 0 across repeated calls, something in the prefix keeps changing.
2. **Cap the history.** Send a window of recent messages plus a short running summary, not the whole chat (Eden's WhatsApp bridge sends the last 8 and keeps 16). For long Claude conversations, use server-side compaction (beta `compact-2026-01-12`; append the full `response.content` every turn) or context editing to clear old tool results (beta `context-management-2025-06-27`, `clear_tool_uses_20250919`).
3. **Trim inputs.** Send the fields the model needs, not whole records. Strip HTML, base64 and logs. Shrink images to the resolution the task needs.
4. **Size the output.** Set `max_tokens` for the job: short for classification and JSON, larger for writing. Ask for JSON or a fixed format when code will read the answer.
5. **Effort before model.** For routine work, lower the effort setting first (Claude: `output_config.effort` low or medium). Moving a route to a cheaper model is the owner's decision; measure quality on real examples first.
6. **Skip calls you don't need.** Reuse a cached answer for identical requests (Eden's platform already reports `cacheHit`), leave dormant chats alone (Eden's wake-word windows), and send non-urgent bulk jobs to a batch API (Claude's Batches API costs half; results come back later).
7. **Retry carefully.** Back off on 429 and 5xx errors, cap the retries, and never retry a 400 in a loop.

## Verify
- **Session:** a new session per task, and the context meter under about 70% for routine work.
- **Code:** the cached-token count is above 0 from the second call with the same prefix, and input tokens per request stay roughly flat as a chat grows instead of climbing.
- **Spend:** tokens or dollars per completed task went down, and the quality checks (tests, `bot-reply-audit`) still pass.

## Gotchas
- Caches belong to one model: a model switch or a fallback starts cold.
- Compaction loses detail. Write decisions and open questions to a file or the Angel board before you compact.
- A cheaper request that needs extra turns or retries is not cheaper. Judge the cost per finished task.
- Summaries drift. Keep exact numbers, ids and file paths word for word.

## Never
- Save tokens by dropping safety rules, approvals, tests or the customer context an answer depends on.
- Put secrets in a prompt to save a lookup, or log whole prompts that contain customer data.
- Cut a document short without saying what was cut and why.
- Switch a paying client's bot to another model without the owner's approval.
