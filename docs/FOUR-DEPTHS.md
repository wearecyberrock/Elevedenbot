# The four depths (the UI brief, slice 2, 2026-11-17)

Darnell's UI brief (2026-11-17) asks for one continuous place, not a set of pages. It has four depths, joined by
zoom: room, command deck, canvas and brain. The eye stays in one spot through all four, so it works as the anchor and
the home button. This slice joins the four depths. The deck is slice 1 (`docs/COMMAND-DECK.md`).

## The four depths
| Depth | What it is today | Opens |
|---|---|---|
| **Room** | The Main Object's **Agents** view: each agent's thread is a room, with a drawer of Apps, Automations and Files (`docs/ROOMS.md`). | The Main Object in full view, on Agents |
| **Deck** | The Main Object's **Deck** view: the goal, the agents at work around the eye, one-click jobs. | The Main Object in full view, on Deck |
| **Canvas** | The World: the objects and their wires. | Full view closed |
| **Brain** | The system view: every memory and object around the eye. | The system view in full view |

A depth that has no object yet gets one: going to the room or the deck on a canvas with no Main Object adds one, and
going to the brain adds a system view. The room and the deck share one Main Object.

## Moving between them
* **The rail.** Four buttons at the end of the zoom controls, bottom right: Room, Deck, Canvas, Brain. The one you're
  in is marked in the helper's violet (and named to a screen reader as the current location).
  * In full view the other zoom controls hide and only the rail stays, above the stage, so every depth can reach the
    others.
  * The rail is the last control, so it keeps its spot when the others hide. **Checked** in the built-in browser: the
    Deck button sat at the same point in all four depths, at the pane's desktop size and at 375 px wide.
* **The eye is home.** The Deck button carries the helper's eye, the same one as in the prompt bar. It mirrors it:
  listening, speaking, thinking. It's the home button, and it doesn't move.
* **Alt+Up** goes in, toward the room. **Alt+Down** goes out, toward the brain. Neither works while you're typing,
  and neither goes past the room or the brain.
* **Zooming out** on the canvas when it's already at its smallest zoom: four more wheel turns within 0.7 seconds go
  out to the brain. Turns further apart don't add up, so an ordinary zoom-out never jumps.

## The zoom
* Moving uses the browser's view transitions.
  * Going in (toward the room), the old view grows and fades while the new one grows into place.
  * Going out (toward the brain), the reverse.
  * It takes 400 ms (`--as-dur-slow`, eased with `--as-ease-out`).
* The rail is held still through the zoom (`view-transition-name: assimilis-eye`), so the eye on it is the anchor.
* **Reduced motion:** the zoom becomes a 200 ms cross-fade, with no scaling.
* A browser without view transitions switches straight away.
* **Cost:** the eye on the rail is mounted with `idleStill`. **Measured** in the built-in browser on the canvas, idle,
  for 3 seconds: no animation frames were requested at all.

## Not done yet
* **Rooms several agents and people share.** Each room is one agent's thread, with its Apps, Automations and Files
  (`docs/ROOMS.md`).
* **A continuous zoom.** The canvas's own zoom and the depth zoom are separate. The canvas zooms smoothly; a depth
  change is one 400 ms transition. Zooming the canvas in on the Main Object doesn't open the deck.
* **Pinch on a phone.** The wheel gesture is wired; pinching out past the smallest zoom isn't yet. The phone has the
  eye as home, rooms as a bottom sheet, and a swipe up for the deck (`docs/MOODS-AND-PHONE.md`).
* **The desktop app's own keys.** Only the browser's Alt+Up and Alt+Down are wired.

## Tests
`webui/tests/test_world_depths.py` covers:
* which depth is shown, read from what is in full view;
* going to a depth opens its object, makes one when there is none, and keeps what was typed;
* steps stop at the room and the brain;
* the wheel's four quick turns, and slow turns not adding up;
* the view transition's direction, the reduced-motion cross-fade, and the rail marking the current depth;
* Alt+Up and Alt+Down, never while typing;
* the rail's markup, with the eye as home;
* the styles: the rail held still, tokens only, no glass.
