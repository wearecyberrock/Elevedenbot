# Assimilis World: zooming, finding and layers

## Zoom levels

What an object shows depends on how far out you are:

| Zoom | Level | Each object shows |
| --- | --- | --- |
| 60% and closer | **Object** | Everything: its full working interface |
| 30–60% | **System** | A summary card: icon, name, type, run status and a line of its current output |
| below 30% | **Universe** | A tile: icon and name |
| below 12% | Universe, far | Icons only; the name appears on hover or selection |

Summaries are drawn at screen size, so they stay readable however far out you
are. Hidden object interfaces are skipped by the browser entirely, and audio
and video stop drawing while they are off screen or too small to see. With 120
objects at 13% zoom, the elements drawn fell from 8,360 to 2,860 and layout time
while panning from 83 ms to 18 ms.

**Keep details** (the pin on an object's header) shows that object's full
interface at every zoom, for something you want to watch from far away.

## Finding and flying

* **Find** in the top bar, **Ctrl+K**, or **/** opens search: type part of a
  name, a type ("table"), a group or something the object contains; arrow keys
  and Enter fly you there.
* Clicking an object in the sidebar flies to it too.
* Any wheel or drag stops a flight midway and gives you control back.
* The AI can take you to an object: `{"action":"focus","id":"…"}` or
  `{"action":"focus","query":"…"}` in its canvas actions.

## Layers

Each object group in the sidebar has an eye: click to cycle **shown → dimmed →
hidden**. Under **Wires** you can hide data wires or trigger wires. Layer
settings are saved with each canvas. Flying to an object in a hidden layer shows
that layer again.

## For developers

Zoom levels: `lodLevelFor()`, `summaryHtml()`, CSS `.lod-universe` / `.lod-system`.
Camera: `animateCamera()`, `flyToObject()`. Search: `searchObjects()`,
`openSearch()`. Layers: `state.layers`, `layerStateOf()`, `applyLayers()`.
Tests: `webui/tests/test_object_world_zoom_layers.py`.
