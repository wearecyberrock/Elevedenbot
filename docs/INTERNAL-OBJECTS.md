# Internal objects

DAOP phase 5: "Internal objects are blocks of code in the canvas." An internal object is a custom object type, a small
app (HTML, CSS and JavaScript) with named inputs and outputs, that runs in the World. Plugin objects
(`docs/PLUGIN-OBJECTS.md`) are the other half: software that runs as its own program.

## Where they come from

| Kind | Where it is kept | Who makes it |
|---|---|---|
| **Built in** | `webui/static/assimilis-internal-objects.json`, so it is on every device | Assimilis, in this repo |
| **Your objects** | This browser's library, copied to the World server | You, or the AI (`define_object`) |

- Built-in objects are listed in the **+** menu under **Internal objects · built in**. The AI can use them in a
  blueprint by id, for example `"objectType": "io-booking-slots"`.
- **Edit** on a built-in object saves your own copy under **Your objects**. The built-in one never changes.
- Every object keeps a copy of its type, so a canvas keeps working wherever it is opened.

The first two built-in objects:

| Id | Object | IN | OUT |
|---|---|---|---|
| `io-booking-slots` | **Booking slots**: opening hours cut into slots | Times already booked (any text with `HH:MM` times) | The free slots, one per line |
| `io-quick-table` | **Quick table**: rows shown as a table | CSV, tab-separated text or JSON rows | The rows as JSON |

## How they run

- Each object runs in a sandboxed frame (`sandbox="allow-scripts"`). It has no network and no access to the World,
  this site or its cookies.
- It talks only through `window.assimilis`: `onInput(fn)`, `output(name, value)`, `save(data)` and `data`.
- A built-in object's code is written for Assimilis. Third-party code comes in under the licence rule in AGENTS.md
  section 7, never by pasting it into the catalog.

## The health check

Every code object, built in or not, is checked each time it opens:

| The card says | Meaning |
|---|---|
| **Running** | Its frame started and its code reported no error. |
| **Error** | Its code threw. Hover for the message. |
| **Not running** | It didn't start within 5 seconds. |

Health is never saved into the canvas, so each opening starts a fresh check.

## Who may add them

A member's role lists the objects they may add (`objects` in `controlplane/role_policy.py`).

- `*` or `custom`: every internal object, built in or not.
- `internal/*`: every built-in object, but not objects the AI makes.
- `internal/<id>`, for example `internal/io-booking-slots`: just that one.

The owner, and a World with no business, may add them all. A member whose role doesn't allow an object can't add it.
A built-in object the role doesn't allow is left out of their **+** menu, and a canvas that already has one shows that
the role doesn't allow it.

## Adding a built-in object

1. Write it for Assimilis. Give it an id that starts with `io-`, a `name`, a `description`, a `glyph` from the World's
   icons, `inputs`, `outputs`, `html`, `css` and `js`, and `"licence": "Assimilis"`.
2. Its code may not use the network, the parent page or storage. `tests/test_world_internal_objects.py` checks for
   these and runs each object's code against a small fake page.
3. Raise `version` when you change one. Objects already on a canvas keep their copy until they are made again.
