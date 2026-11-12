# Assimilis World: flows, triggers and approvals

Objects on the Assimilis World canvas pass data along wires and can now start
each other. This page explains how.

## Ports have types

Every port has a data type, shown next to its label when you hover an object:

| Type | Meaning | Accepts from |
| --- | --- | --- |
| text | any text | anything |
| json | structured data | json, text, table |
| url | a web address | url, text, media |
| media | an image, audio or video link | media, url, text |
| table | rows of values | table, text |
| trigger | a start signal (drawn as a diamond) | anything |

A wire that does not fit is refused with a message saying which type each side
has.

## Trigger wires start objects

A wire into a **trigger** port (TRIG on MCP, REST API and ASCI; CLK on the PPU)
means *run this object when the other one finishes*. Trigger wires are dotted.

* A run that succeeds fires the trigger wires from its normal outputs.
* A wire from an **ERROR** output fires only when the run failed.
* Data wires still carry values as before; a run reads its inputs when it starts.

Press **▶** on an object's header (or its own Run / Send button) to run it. Its
trigger wires then run the next objects, and so on: a flow. Each object runs at
most once per flow, so loops stop, and a flow stops after 40 steps. **Stop** on
the flow bar ends a flow after the current step.

## Approvals

A click is your approval for that object. Steps started by the canvas (a trigger,
or the AI) ask first when they touch the outside world: an MCP tool, a web
request, server code, or the AI model. The object shows **Run once**,
**Always allow** (for that object, remembered with the world) and **Skip**. Local
steps such as a PPU in logic-gate mode run without asking.

The server enforces this too: MCP, web-request and server-code runs started by
the canvas are refused unless they carry the approval (`api/world_runs.py`).

## Run history

**World menu → Run history** lists the runs that reached the server: which
object, what it called, whether you clicked it or a trigger or the AI started it,
whether it was approved, the result and the time taken. The journal is kept in
the WebUI state directory (`world_runs.jsonl`, capped in size) and never records
arguments, request bodies, headers or URL query strings.

## For developers

* Port types: `PORT_SPEC` and `portDataType()` in `webui/static/assimilis-notes.js`.
* Runnable kinds: `RUNNERS` (run, success test, side effect, description).
  Adding a kind there gives it the ▶ button, triggers and approvals.
* Engine: `runObject()`; server gate and journal: `webui/api/world_runs.py`
  (tests: `webui/tests/test_world_runs.py`).
