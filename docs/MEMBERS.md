# Members, the agent page and hiring (the UI brief, slice 3, 2026-11-17)

Darnell's UI brief (2026-11-17) asks for agents to be members, like people. They share one list, each agent has a
page in plain words, and hiring an agent asks where it runs. This slice builds all three in the Main Object's
**Agents** view, the room (`docs/FOUR-DEPTHS.md`).

## One members list
* **Tabs.** All, People and Agents, at the top of the list. All shows the agents, then the people.
* **Agents.** Assimilis is pinned first as "Head of your agents". Every AI brain on the canvas follows, with its
  specialty, if it has one, before its status.
* **The avatar's ring** shows the agent's state:
  * green while it works;
  * magenta when it needs you. The magenta ring pulses once (400 ms, `--as-dur-slow`), then holds. With reduced
    motion it doesn't pulse.
* **The engine badge** names the model family: Claude, GPT, Gemini or DeepSeek; Llama, Qwen, Mistral or Grok by
  name; otherwise the model's own short name. An agent on the server's default model says "Default", never a
  made-up name.
* **People.** The owner of a business account sees its people, each with a position, marked "disabled" when their
  account is off. The list comes from the business service (`people`) and is kept for 60 seconds. A member who isn't
  the owner sees themself, with their position and the business. A canvas with no business account says it's just
  you, and that people join through one.
* **People** opens the People object, where the owner invites people and sets roles (Phase 1).

## The agent's page
Choose an agent to open its page beside its chat.

* **Profile.** Three plain fields the owner writes:
  * **Who it is**;
  * **How it thinks**;
  * **Voice**.

  Each field holds up to 600 characters. **Save profile** keeps them on the brain. They're sent with each of the
  agent's turns, ahead of everything else it is given, with its specialty, as "Who you are, how you think and your
  voice, set by the owner". When all three are empty, nothing is sent.
* **Runs on.** The model or plan chosen when it was hired, or its engine.
* **Access.**
  * Read-only (it never changes the canvas), or it can change the canvas, with big changes following the approval
    setting.
  * A narrow toolset, with how many tools it has, or the full toolset.
* **Skills.** The third-party skills it was given (Phase 4, slice 2).
* Assimilis has no profile form. Its behaviour is the system's own, not a brain's.

## Hiring asks where it runs
**New agent** opens a small form in the list (it no longer adds a brain straight away):
* **Name** (required).
* **Specialty**, shown in the list and sent with each turn.
* **How it runs.** The choices come from the server's own providers and models (`/api/providers`, `/api/models`):
  * **Assimilis default**: the server's default model, as before.
  * **Your own plan, signed in on this server**: only for providers whose terms allow a plan in another tool. Today
    that is ChatGPT (`openai-codex`) alone.
  * **The server's API key, paid per use**, or **your API key, paid per use**: any provider with a key.
  * Providers without a key aren't offered.

**Hire** adds an AI brain with that name, specialty and model, and opens its page.

### Why only a ChatGPT plan (checked 2026-11-17)
* **Claude (Free, Pro, Max).** Anthropic's terms keep these plans to its own apps. Using a plan's sign-in in a
  third-party tool isn't allowed ([The Register, 2026-02-20](https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access)).
  The form says so, and offers an API key for Claude instead.
* **ChatGPT.** OpenAI offers Sign in with ChatGPT so a plan can be used in other tools
  ([The New Stack](https://thenewstack.io/sign-in-with-chatgpt/), [OpenAI Codex auth](https://developers.openai.com/codex/auth)).
* **Others** (Grok, Gemini and the like) are left out until their terms are checked. To add one, add its provider id
  to `PLAN_OK` in `assimilis-notes.js`, with the source in this file.

## Not done yet
* **The server's onboarding** still lets Anthropic's plan sign in (`webui/api/oauth.py`,
  `_ALLOWED_ONBOARDING_OAUTH_PROVIDERS` includes `anthropic`, `claude` and `claude-code`). The World no longer offers
  it for agents, but the sign-in itself is Shakir's call.
* **Spend per agent** is on Overview (8.7). It isn't on the agent's page yet.
* **People as chat members.** People are listed; they can't be messaged from the room yet. That waits on
  per-account chats (Phase 1).
* **Editing access and skills** from the agent's page. They're shown, set where they were set before.
* **Rooms** with Apps, Automations and Files came in the next slice (`docs/ROOMS.md`).

## Checked
In the built-in browser, on a scratch server with sample providers (ChatGPT plan, Claude plan, DeepSeek key, Groq
with no key):
* the hire form offered the ChatGPT plan and the DeepSeek key, and left out the Claude plan and Groq;
* the hired agent showed its specialty, a GPT badge and its page;
* the saved World kept its profile, specialty, how it runs and its model;
* the All, People and Agents tabs switched.

Not checked: a real business account's people (the scratch server has none), and a turn sent with a profile (no model
on the scratch server).

## Tests
`webui/tests/test_world_members.py` covers:
* the engine badge, and "Default" for the default model;
* the profile sent with each turn, capped, and nothing sent when it's empty;
* hiring's choices: no Claude plan, no other unchecked plan, no provider without a key;
* the tabs, rings, badges and escaping in the list;
* the agent's page: the three fields, access and skills, and none of it for Assimilis;
* hiring uses only a choice the form offered, and typing isn't lost when the list redraws;
* the styles: tokens only, the ring pulses once, nothing pulses with reduced motion.
