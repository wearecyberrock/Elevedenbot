# B6: Assimilis for any business and any job

**Goal.** One piece of software that any company can adopt and that can take on
any job position: a shop, restaurant, car parts counter, customer service desk,
marketing team, tradesman, accountant or law practice. It runs on a server or on
a PC, with accounts in both.

B6 has two halves:

* **The work** (built now): business records, kits for each business or job, and
  role brains. See "What is built" below.
* **The people** (organisations, roles, invites, Prime, marketplace): designed
  here, on top of what the accounts service already has. Each step below is small,
  needs the owner's approval, and touches sign-in, so it gets its own review.

## What is built (B6 part 1)

| Piece | What it does |
| --- | --- |
| **Records engine**<br>(`webui/api/world_records.py`, `POST /api/world/records`) | Typed lists kept on the server (text, number, money, date, choice, yes/no, email, phone, parts). Every value is checked: stock is a number, money has two decimals, a ticket status is one of its choices.<br>**sell** is all or nothing. It takes recipe ingredients or kit parts with the item, and it refuses to sell stock you do not have.<br>**adjust** records stock received or hours worked.<br>Every change is logged with who made it (canvas, till, agent). |
| **Records object** | One object for every business list. It has search, a form for each kind of field, totals (stock value, low stock, takings, owed, return per dollar, billable hours, whether the books balance) and a **till** (Sell) for anything with stock. Low stock rows are highlighted. |
| **Business kits**<br>(`webui/static/assimilis-business-kits.json`) | Shop, restaurant, car parts, customer service, ads and marketing, tradesman, accountant, law practice. Each kit lays out its records in a frame and wires them into a **role brain**: an AI Brain that knows its job and sees the records. Customer service also gets a memory for answers and policies. |
| **Any other job** | The agent can make records with any fields (`create_records`), add or change rows (`add_record`, `update_record`), and set up a kit (`set_up_business`). |
| **Prompt bar** | "set up a restaurant", "I'm an accountant", "start car parts with examples". These work without an AI call. |

**Business test.** `webui/tests/test_business_kits.py` sets up every kit with
example data and runs a day's work for each business:
* sell rice and refuse to sell oil you do not have;
* a dish takes its chicken and rice;
* a service kit takes its oil filter and brake pads;
* part-number search;
* ticket rules;
* campaign numbers;
* job hours;
* a balanced ledger;
* billable time.

`test_object_world_business.py` checks the totals shown on each object. Both run in CI.

## What the accounts service already has

`controlplane/storage.py` and `controlplane/invitations.py` already provide:

* **Users** with roles `developer` (the creator, called Prime here), `admin`,
  `staff` and `client`, each staff or client tied to a **tenant** (a business).
* **Invites**: single-use, hashed tokens with an expiry, which can be revoked; the
  invite carries the role and the business.
* **Businesses**: one owner per business.
* **An audit log** of every role change and admission.
* **Per-client workers**: a sealed agent per client (`/assimilis-client/`).

So organisations, roles and invites exist on the server. What is missing is
showing them in Assimilis World and using them to decide who may see and change what.

## Design for the people half

### 1. Positions inside a business (roles stay coarse, positions are fine-grained)

Keep the four account roles: they decide who may sign in and administer. Add a
**position** per staff member, stored with the business, such as "Cashier", "Chef",
"Parts counter", "Support agent", "Bookkeeper" or "Paralegal". A position lists:

* which **kits and records** the person can open, and whether they may only
  read them, add to them, or edit them;
* which **role brain** the person works with;
* which **tools** they may open (for example, Quantgent never for a cashier).

Positions are data, not code, so a business can make its own. Kits come with
suggested positions:
* restaurant: chef (kitchen stock, can add and edit) and cashier (till only);
* law practice: paralegal (cases and time) and lawyer (everything).

### 2. Records belong to a business

Today a collection id is global to the WebUI state. Change it to
`<business id>/<collection>` and check, on every records request, that the
signed-in user belongs to that business and that their position allows the
operation. The rule fails closed: no business means no access. Owners and admins
see everything in their business; clients see only records marked shared with
clients, such as their own invoices or tickets.

### 3. Invites from the canvas

There is a **People** object, available to owners and admins:
* it lists staff and clients;
* it invites someone with a position, using the existing invites (link shown once, expiry, revoke);
* it changes a person's position or removes them.

Every action goes through the accounts service and is recorded in its audit log.

### 4. Prime at the centre

The owner's canvas centres on an **Assimilis Prime** object. It shows:
* the business;
* the people, and who is on shift now;
* today's key figures from every kit (takings, open tickets, overdue invoices, low stock);
* the System view.

Staff see their own centre: their position, their kits and their brain.

### 5. Server and local, one codebase

A local install runs the same WebUI and accounts service with a local database
and local models, and the same roles apply. A one-time licence or a subscription
only changes the billing check, never the code paths. A business on the server
can export its records and kits and import them locally, and the other way round
(JSON, using the records engine's own format).

### 6. Marketplace

What can be shared or sold:
* **kits** (templates, positions, role prompts, example data);
* **objects** (record templates, PPU routers, ARCI workflows);
* **tools**.

A listing is a signed JSON package; the creator signs it, and Assimilis checks the
signature before installing. A listing never contains code that runs in the page:
* templates and prompts are data;
* ARCI programs run in the server sandbox and still ask for approval in flows.

Buying one adds its kit or objects to the canvas. Prime/creator accounts publish;
businesses install.

### Status

**Built (B6 part 2)**: `controlplane/business.py`, served at `/v1/business/` by the accounts service (switch off with `ASSIMILIS_BUSINESS=0`).

| Step | Status |
| --- | --- |
| 1. Records kept per business, checked against each request's business and position | Done: `records` (create, list, get, add, update, delete, adjust, sell) |
| 2. Positions (none, read, add, edit per list, kind or everything), recorded in the audit log | Done: `positions/<name>`; staff with no position see nothing |
| 3. People object: team, invite with a position (the key goes in the link fragment), change position | Done: `people`, `invite`, `people/<id>` |
| 4. Business HQ (the Prime centre): today's figures from every list, alerts, people | Done (canvas object) |
| 5. Export and import a business (server and PC) | Done: `export`, `import`; never overwrites live records |
| 6. Business directory: when business A doesn't have it, suggest business B | Done: `directory` (owner opts in; item, price and in stock only) and "who has …" in the prompt bar |
| Kit marketplace (signed packages to share or sell kits) | Next: package format plus signature check; directory and export are the base |
| Prime overview of all businesses (creator only) | Next |

Tests: `controlplane/tests/test_business.py` covers:
- isolation between businesses;
- positions;
- assigning staff across businesses being refused;
- the directory never showing quantities or costs;
- export and import;
- Prime and strangers.

The page tests are in `webui/tests/test_object_world_business.py`.

On a PC install without the accounts service, records stay in that workspace (`/api/world/records`).

## Media, voice and video tools: is a new object needed?

No. The MCP object already calls any tool the agent has, including any MCP server
added to the agent (as `mcp-<server>.<tool>`). A video-making or voice API
added as an MCP server works in it straight away, and canvas-started calls still
ask for approval. The API object covers plain REST services.

What would help is **presets**: one click to add an MCP object already set to
"make a voice note", "make a short video" or "transcribe". These are worth adding
once the owner picks the providers, because each provider needs an API key added
to the agent's settings. Keys must never be stored on the canvas.
