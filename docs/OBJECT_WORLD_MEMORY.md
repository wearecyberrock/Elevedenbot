# Assimilis World: one memory

Memory used to be scattered: a store per memory object, kept facts, notes recall and
the chat history index. Now it works as one memory.

## What you can do

* **Type "remember …"** in the prompt bar, for example "remember Jane prefers
  delivery on Fridays". It is saved at once, with no AI call, in **Main memory**.
  **"forget that"** undoes the last thing remembered.
* **The agent can remember too.** When you tell it something worth keeping, it saves
  it and says so ("Remembered: …"). "forget that" undoes that as well.
* **Every conversation recalls.** Before each message is sent, Assimilis looks in
  every memory marked **Use in chats** and sends only the few memories that match.
  Under the answer, **Used N memories** shows exactly which ones.
* **Choose what chats may use**: each memory object has a **Use in chats** switch.
  Main memory is on by default. Chat history is off.
* **Plain kinds**: Short-term, Facts, How-to, History.
* **One memory, many canvases**: Assimilis Memory's System view lists every memory on
  the server, including ones not on this canvas; click one, then **Put on canvas**.

Passwords, keys and tokens are always refused; keep them in the secrets vault.
Kept facts and Notes recall still live on the Memory page and appear in the
System view as parts of the server.

## For developers

Server (`webui/api/world_memory.py`, `POST /api/world/memory`):

* `list` returns every store: name, use-in-chats flag, count by kind, last update.
* `describe` sets a store's `name` and `recall`, kept in `<store>.meta.json`.
* `recall` takes a `query` and searches all stores marked for chats (plus any `stores`
  named), ranked by matching words, then pinned, then newest.
* The main store is `assimilis`.

Client: `MAIN_MEMORY_STORE`, `lastRemembered`, the `remember` canvas action,
`mpuSetRecall`, `memStoresCache` in the System view.

Tests: `webui/tests/test_world_memory.py`, `webui/tests/test_object_world_memory.py`.
