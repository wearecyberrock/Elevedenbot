# Roadmap C: the owner's wishlist (November 2026)

Done in this round:
* **Deleting canvases.** Every canvas, archived ones included, has its own delete button. A pending autosave can no longer bring a deleted canvas back, and deleting the canvas you are on moves you to one that is not archived.
* **Thinking in every chat.** The agent's reasoning streams into a "Thinking" fold above each answer: open while it works, folded after.
* **Open beside.** Any object (document, note, image, code, records) can be docked beside the canvas and edited there. Use the header button, "preview Pitch for Carol" or "open X beside" in the prompt bar, or the agent's `preview` action.

The rest, in a suggested order. Each one ships with tests and is checked in a browser before it goes to main.

## C1. Studio: one prompt, many outputs

**Question: is it one super media object?** No, and it should not become one. Today the
Fan-Out object makes several versions of one kind of output. Image, audio, video and
document objects are **viewers**: they show what the agent makes with its tools. They do
not generate media themselves.

**Plan.** Add a **Studio** object. You give it one prompt (or several) and tick the kinds
you want: images, voice/audio, video, document, slides, chart, table, code, diagram.
* It asks the agent to make each kind in parallel.
* Each result becomes its own object around the Studio, so it can be reused, wired and opened beside the canvas.
* A gallery in the Studio shows everything at once.
* Generation runs through the agent's tools and MCP servers (voice and video providers are added as MCP servers, with keys in the agent's settings).

It is one place to ask, with separate objects for the results.

## C2. Living charts and diagrams (the canvas should excel here)

* A **Chart** object: line, bar, area, pie and live-updating series. It is fed by records, ARCI output or any wire, and animates as data arrives.
* A **Diagram** object with Mermaid (flowcharts, sequences, mind maps, timelines, entity diagrams): text in, a drawing out, editable beside the canvas. The `wearecyberrock/mermaid` fork can be used.
* **Understand-Anything**: turn a repository or document into a diagram of its parts on the canvas.

## C3. Assimilation engine object

One object that takes in **new code, skills, repositories and ideas**:
1. Give it a source (a GitHub repo, a skill, a URL), or let it **watch for updates** to repos it knows. It uses Agent Reach for web reading.
2. It reads and summarises the source, then proposes what to adopt.
   * REA can be the reading and evaluation component.
   * dembrandt can extract design tokens and brand from sites.
3. It adds the result as a skill, a kit, an object template or a code change. Every change is shown and approved; nothing is installed silently.

It is also available in chat: "assimilate wearecyberrock/rea".

## C4. Wha Gwan, perfect communication

* One **customer memory per contact**: what they bought, asked about and prefer, recalled whenever they write. This uses B5 memory and B6 records (Customers).
* **Funnels**: stages from New, Interested and Quoted to Bought and Repeat, with follow-ups per stage, broadcast lists and campaigns. This reuses the Leads and Campaigns records.
* Handles hundreds of conversations: a queue, priority, and hand-over to a person.
* `aaron-marketing-skills` and LangBot are sources for marketing flows and channel adapters.

## C5. Quantgent: a better Deriv bot (gold and synthetics first)

* Strategy objects for **gold (XAU/USD)** and **synthetic indices**, taken from the
  `Free-Dbots`, `Deriv-Bots-XML` and `DDBOt` repos. Their XML bots are converted into
  rules Quantgent can test.
* Backtest on history, then **demo first**, with risk limits (stake, daily loss, stop) the owner sets.
* Live P&L and position charts on the canvas (C2).
* Trading risks real money, so it never goes live without the owner's explicit switch.

## C6. Agent delegation (Roamies, CrewAI)

* The AI Brain can **hand tasks to other brains** (role brains from the kits, or new ones), watch their progress and combine the results. On the canvas this shows as wires and a task board.
* Roamies and CrewAI show the patterns: roles, tasks, crews and hand-offs.
* vigil can be considered for monitoring agents.

## C7. Social media and marketing

* Content calendar to scheduled posts through connectors, ad results back into Campaigns, and charts of what works (C2).

## Notes

* The repositories listed by the owner are used as references and sources. Each one is read
  and checked before any code is adopted (licence, security).
* Order of work: C1 Studio, then C2 charts and diagrams, C3 assimilation engine, C4 Wha Gwan,
  C5 Quantgent, C6 delegation, C7 social. The owner can reorder.

## Progress

* **Order agreed with the owner:**
  1. Communication.
  2. Education: general, for students and teachers at any school, with UWI as one connector.
  3. Trading: demo only until the owner switches it on.
  4. Desktop overlay, after these.
* **Channels requested:** everything the agent can reach, plus WhatsApp, email, Instagram and Facebook DMs, and a website chat widget.

### Communication object: step 1 done

The **Inbox** object ("open inbox", or Add object → Communication) sits on the Wha Gwan hub API:
* accounts, with a filter by "needs a person", "hunting" and funnel stage;
* the conversation, with delivery state on every message;
* **Take over** and **Give back to AI**, and a reply once you have taken over (verified recipient, tracked delivery);
* hunt mode;
* what Assimilis remembers about the customer;
* **Draft with AI**, which uses the conversation and that memory and never sends by itself.

Its INBOX output feeds an AI Brain. Customer messages stay on the server and are never saved into the canvas.

### Communication: next

Each new channel is an adapter in `organelle/channels/wahgwan/engine/adapters.py`, made of an inbound webhook and a send operation through the egress broker. Today WhatsApp is live, Gmail can only send, and the rest are marked "coming soon". In order:
1. **Web chat widget.** Fully under our control: a script a business adds to its site, with replies through the same inbox.
2. **Gmail inbound** (reading replies).
3. **Telegram.**
4. **Instagram and Facebook DMs.** Needs the owner's Meta app approval and keys.
5. Discord, Slack, Signal, Matrix and Teams.

**Bulk follow-ups and broadcasts for hundreds of customers.** These use the hub's existing per-stage policy and hunt mode, with campaign records (B6) for tracking.

### Communication: web chat channel done; Wha Gwan and Inbox are one object

* **Wha Gwan on the canvas is the inbox.** "open wha gwan", "open inbox" and the Tools menu all open the same object. Its footer links to the full Wha Gwan settings (phones, bots, AI behaviour, policies, team).
* **Web chat channel (live).**
  * A business adds one script tag to its website (**Website code** in the Inbox, when a web chat account is selected).
    Since 2026-11-17 that is Chatwoot's own embed code, loading Chatwoot's website SDK from this server (copy-first;
    `docs/PLUGIN-OBJECTS.md`, the help desk section). Sites with the old script tag keep working.
  * Visitors chat in a bubble, and their messages land in the same inbox with the hub's duplicate checks, rate bounds, audit, holds and hand-overs.
  * Replies reach the visitor when the widget fetches them; replies waiting for approval or cancelled never do.
  * Each visitor sees only their own conversation (an unguessable id kept in their browser).
  * The owner can limit which websites may carry the chat (`webchat_origins` on the account).
  * Requests are rate-limited per address.
  * Code: `organelle/channels/wahgwan/hub/webchat.py`, `controlplane/api.py` (`/v1/wahgwan/webchat/...`), Chatwoot's SDK in
    `controlplane/webchat_sdk/` with our page inside it (`controlplane/webchat_frame.js`), and the old `controlplane/webchat_widget.js`.
  * Tests: `organelle/channels/wahgwan/tests/test_webchat.py`, `controlplane/tests/test_webchat_api.py`, `controlplane/tests/test_webchat_chatwoot.py`.
* **Next channels:** Gmail inbound, Telegram, Instagram and Facebook (needs the owner's Meta app approval and keys), then Discord, Slack, Signal, Matrix and Teams.

### Communication: one queue for every channel (DAOP phase 5)

* **All channels · one queue.** With two or more accounts, the Inbox opens on one list of every conversation from every
  connected account.
  * Conversations that need a person come first, then the ones being hunted, then the newest.
  * Each row shows its channel, and the top of the list counts the conversations, how many need a person and how many
    each channel has.
  * Opening, hunting and replying use the row's own account, so a reply goes back the way the message came. The same
    conversation id on two accounts never mixes.
  * With one account, or an account picked from the list, the Inbox works as before.
* **The queue only reads.** Replies still go through the hub's own rules: take over first, the verified recipient, and
  tracked delivery. Nothing is sent to anyone by the queue itself (JOBS_FIRST job 7).
* **Outlook and Chatwoot** are now in the channel list, marked "coming" like the others. Neither receives nor sends
  yet. Outlook needs Microsoft Graph sign-in. Chatwoot is MIT outside `enterprise/` (which stays out); its website SDK
  is now the web chat bubble (above), and a running Chatwoot's own inbox could still be reached as a plugin.
* Code: `HubStore.queue` in `organelle/channels/wahgwan/hub/linked.py`, `GET /v1/wahgwan/queue` in `controlplane/api.py`,
  and the Communication section of `webui/static/assimilis-notes.js`.
* Tests: `organelle/channels/wahgwan/tests/test_queue.py`, `controlplane/tests/test_webchat_api.py`,
  `webui/tests/test_world_comms_queue.py`.

### Channels that need the owner's setup first

* **Gmail inbound** needs:
  * the owner's Google Cloud OAuth app with the `gmail.readonly` scope;
  * a broker read operation (`gmail_list` / `gmail_get` with a route allowlist for gmail.googleapis.com);
  * a polling worker.

  Today only `gmail_send` exists in the broker, and no deployed worker calls it yet.
* **Telegram** needs a bot token from @BotFather, a webhook with a secret header, a `telegram_send` broker operation and a worker.
* **Instagram and Facebook DMs** need a Meta app with Messenger and Instagram messaging approval, and keys.

### Education: step 1 done

* **Student kit** ("I'm a student", optionally "with examples"):
  * Courses (average, how many are below target), Assignments and tests (due this week, average score), Timetable, Study log (hours, shaky topics);
  * a Study coach brain and a notes memory;
  * **From UWI** imports UWI courses and deadlines (UWI is one connector; other schools can connect the same way).
* **Teacher kit:** Classes, Students, Lesson plans, Attendance (attendance %, absences), Marks (class average, how many are below 50%), with a Teaching assistant brain.
* **Quiz object:**
  * "quiz me on <topic>" in the prompt bar: the AI makes it and it opens beside the canvas;
  * instant score with an explanation for every answer and a history of scores;
  * "New questions on my mistakes".
  * The agent action is `make_quiz`.
* **Next:**
  * flashcards with spaced repetition;
  * diagrams and charts for lessons (Mermaid, live charts);
  * a parent report from marks and attendance;
  * more school connectors.
