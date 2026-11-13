# Assimilis World: the processing units

| Unit | Job | In short |
| --- | --- | --- |
| **MPU** (Memory) | Remember | A memory store you can wire. Wiring it to an object gives that object access. |
| **TPU** (Tokens) | Spend less | Sends an AI only the relevant context, within a budget, to a chosen model; shows tokens saved. |
| **PPU** (Processing) | Decide | Transforms, extracts, branches, and routes input to one of several outputs. |
| **ARCI** (Real compiler & interpreter) | Do | Runs code for real in the server sandbox; parameters are inputs; save as a workflow. |
| **ASCI** (Learn code) | Teach | The AI explains and simulates code in any language. For learning, not for real work. |

## MPU: memory

Kinds: **Working** (short-lived), **Project** (facts), **How-to** (procedures and
saved workflows), **History** (what happened). Search ranks by meaningful words
(common words ignored, word forms merged), then pinned, then newest. Passwords,
keys and tokens are refused: keep them in the secrets vault. Ports: QUERY and
WRITE in, TRIG (remember WRITE, then look up QUERY), MEMORY out. Stored on the
server (`world_memory/` in the WebUI state directory).

## TPU: tokens

Wire memory, notes or data into **CONTEXT** and the TPU into an AI Brain. For
each message the TPU asks wired MPUs for matching memories, splits other sources
into sentence-sized pieces, drops duplicates, and keeps the most relevant within
the **budget**. It can set the **model** the AI uses. The meter shows tokens sent
against what the same objects would have cost unfiltered (an estimate: 4
characters per token). In a test, a memory of 20 facts and a policies note sent
47% less context through a TPU and, unlike the unfiltered wiring, included the
fact that answered the question.

## PPU: decide and route

Operations: TRANSFORM, EXTRACT, BRANCH_IF, SYNTHESIZE, PASS_THROUGH and **ROUTE**.
ROUTE sends the input to one of several named outputs (plus **Other**). In rules
mode a route matches when its words appear (comma means "or"), or a `/regex/`; in
AI mode the model picks. Only the branch taken fires its trigger wires.
Conditions such as `> 100` or `== paid` are compared, never run as code. In AI
mode an unclear answer counts as false.

## ARCI: real execution

Python, JavaScript (Node), Bash, C and C++, run in the server sandbox (separate
account, no network, resource limits) when the server has
`ASSIMILIS_ASCI_NATIVE=1`; otherwise ARCI says execution is off. Each parameter
is an input port; the program reads all parameters as JSON on standard input.
OUT carries what it printed; ERR fires on failure. In a flow, ARCI is a code step,
so it asks for approval. **Save as workflow** stores the program and its
parameters as How-to memory in an MPU; **Load…** lists saved workflows.

## Security notes

The math evaluators (graphs, formulas, ASCI expressions) accept only arithmetic:
numbers, text values, operators, brackets and known names. Property access,
assignment and other code are rejected, so text written by the AI cannot run as
page code. Tests: `webui/tests/test_object_world_units.py`,
`webui/tests/test_world_memory.py`.
