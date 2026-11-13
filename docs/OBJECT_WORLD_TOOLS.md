# Assimilis World: the tools as objects

Every tool of Assimilis is an object you can place, wire and open on the canvas.

| Object | What it is | Opens |
| --- | --- | --- |
| **Assimilis Memory** | System view: the whole of Assimilis as one live galaxy | On the canvas |
| **Wha Gwan** | WhatsApp for your business | Its own tab |
| **HES** | Human Efficiency System: stats, quests, abilities | Its own tab |
| **UWI Academic** | Study desk for UWI Mona | Here, in full view |
| **Carmic Studio** | Scenes, images and video | Here, in full view |
| **Chappa** | Security mode: Red Eye (OSINT), Sekki (blue team) | Here, in full view |
| **Quantgent** | Deriv trading desk | Here, in full view |
| **Agent Reach** | Reads the web and social platforms for your agent | Here, in full view |
| **Assimilis Design** | Design workspace for agents | Its own tab |

## Using them

* **Add object → Tools of Assimilis**, or type in the prompt bar: "open quantgent",
  "show chappa", "open the system", "open tools" (all tools, laid out in one frame).
  These act at once, with no AI call.
* A tool card shows its live status where the server reports one (from the live
  map, or Quantgent's own status), and its **STATUS** output can be wired into an
  AI Brain or a PPU.
* **Open here** shows the tool in full view; the page loads only then, so tools
  cost nothing while they sit on the canvas. Wha Gwan, HES and Design forbid being
  shown inside another page, so they open in their own tab.

## Assimilis Memory: the System view

One galaxy of everything Assimilis is, checked live:

* **Server**: every part on this server from the live map, coloured by state
  (working now, running, needs a look, down, not set up), with what flows between them.
* **Canvas**: this canvas's objects by group, and its wires (data and trigger).
* **Tools**: each tool, linked to the server part it runs on.
* **Memory**: memory stores (MPUs), attached to Assimilis memory.
* **Conversations** from the prompt bar.

Click a star to see what it is; double-click (or the button) to go there, put a
tool on the canvas, or open a chat. Drag to pan, scroll to zoom (0.3x to 3x),
**Reset** to re-frame. The chips at the top hide or show each part. The view
refreshes every 15 seconds while it is on screen and stops drawing when it is not.
Its **SYSTEM** output is a plain report (parts that need a look, objects, memory
stores, tools), so an AI Brain wired to it can answer "what is wrong with my server?".

## For developers

`APP_SPECS`, `APP_WORDS`, `buildAppBodyHtml()`, `appRefresh()`, `spawnAllTools()`;
System view: `sysmapBuildGraph()`, `sysmapStep()` (Coulomb `k/(d²+100)`, k = 30,000),
`sysmapDraw()`, `sysmapMount()`, `sysmapReport()`. The app shell opens a native tool
from `?tool=<name>` through a fixed table in `assimilis.js`.
Tests: `webui/tests/test_object_world_tools.py`.
