# Two moods and the phone (the UI brief, slice 5, 2026-11-17)

Darnell's UI brief (2026-11-17) asks for two moods: a calm, light one where people talk (rooms) and a dark "command"
one where you watch and steer (the deck and the brain). It also asks for a phone layout: the eye as home, rooms as a
bottom sheet, and a swipe up for the deck. This slice builds both on the four depths (`docs/FOUR-DEPTHS.md`).

## The moods
The moods are the token file's two themes (`design/tokens.json`, `docs/DESIGN-SYSTEM.md`): **calm** is the light
theme and **command** is the dark one. No new colours were added.

| Depth  | Auto (the default) | Pinned calm | Pinned command | Off            |
| ------ | ------------------ | ----------- | -------------- | -------------- |
| Room   | calm               | calm        | command        | the owner's    |
| Deck   | command            | calm        | command        | the owner's    |
| Canvas | the owner's        | the owner's | the owner's    | the owner's    |
| Brain  | command            | calm        | command        | the owner's    |

* **The canvas always keeps the owner's own theme** (Settings → Appearance), so the place you build in never changes
  under you.
* **Leaving a mood gives the owner's theme back.** Going from the deck to the canvas puts back whatever the owner
  chose, light or dark, read again from their saved choice. Changing the theme in Settings while a mood is showing
  is applied as soon as you're back on the canvas.
* **The switch** happens inside the depth's own view transition (400 ms, a cross-fade with reduced motion), so the
  colours change with the zoom, not before or after it. Opening an object in full view some other way changes the
  mood at once, without a transition.
* **Choosing.** The Appearance menu has a **Moods** row: Auto, Calm, Command and Off. It says what the choice does,
  and is kept in this browser (`assimilis-mood`).
* The page says which mood is on (`data-mood="calm"` or `"command"` on the page, beside `data-depth-now`), so a later
  slice can tune either mood without touching the themes.

## The phone (600 px and under)
* **The eye as home.** The eye on the depth rail is a 44 × 44 button, the smallest comfortable touch target. Tapping
  it still goes to the canvas.
* **Rooms are a bottom sheet.** In the room, the Main Object in full view sits at the bottom, 90% of the screen high,
  with rounded top corners. The canvas shows above it.
* **The handle** on the sheet's top edge is a real button: "Open the deck (on a phone: swipe up for the deck, down for
  the canvas)".
  * Tapping it opens the deck, so a keyboard or a screen reader has the same way in as a swipe.
  * **A swipe up** on the handle, or on the eye, opens the deck.
  * **A swipe down** on the handle goes back to the canvas. On the eye it does nothing.
* **What counts as a swipe:** at least 56 px up or down, in under 0.7 s, and mostly straight (the vertical move at
  least one and a half times the sideways one).
  * Only a finger or a pen counts. A mouse drag never does.
  * A tap on the handle right after a swipe (within 0.4 s) is ignored, so one swipe never moves twice.
* **No motion of its own.** The sheet doesn't slide on its own. The depth transition already moves it. An animation
  of its own would replay every time the room redraws, and would run in a hidden tab.

## Not done yet
* **Pinch.** A pinch on the phone doesn't change depth yet; the swipe and the rail do.
* **Dragging the sheet.** The sheet opens and closes by swipe or tap; it can't be dragged to a half-open height.
* **The desktop app** keeps its own theme; the moods are the World's.
* **Tuning the moods** beyond the two themes (for example a warmer calm) is for the design pass.

## Checked
In the built-in browser, on a scratch server:
* **Auto:** the room was calm (light), the deck and the brain were command (dark), and the canvas kept the owner's
  theme. With the owner on Light: the canvas was light, the deck dark, and back on the canvas it was light again.
* **Pinned:** Calm, Command and Off each did what the table says.
* **The menu:** the Appearance menu showed the Moods row with the current choice pressed.
* **At 375 px wide:**
  * the eye button was 44 × 44;
  * the sheet ran from 81 px down to the bottom (812 px) with 16 px top corners, the handle at its top;
  * the page didn't scroll sideways.
* **Swipes:** a touch swipe up on the handle opened the deck; a swipe down went back to the canvas; a mouse drag did
  nothing.

Not checked:
* a real phone (the swipes were synthetic pointer events in the built-in browser);
* the reduced-motion cross-fade during a mood change.

## Tests
`webui/tests/test_world_moods.py` covers:
* which mood each depth gets for Auto, Calm, Command and Off;
* a mood setting the theme, and leaving it giving the owner's own theme back (once, not on every redraw);
* swipe thresholds and wiring: up from the handle or the eye, down only from the handle, never a mouse, never too
  slow, never from elsewhere;
* the handle's markup, the Moods row and its checks, the tap-after-swipe guard;
* the phone styles: tokens only, the sheet's overrides, `touch-action`, the 44 px eye, no animation of its own.
