# ElevEden Platform

The original platform that Assimilis grew out of. It still runs (the `eleveden`
service on port 3000), and its parts are being assimilated into Assimilis one at
a time (see `../ASSIMILATION_QUEUE.md`). Some folders here are our code and
some are open-source projects we absorbed.

| Folder | Whose | What it is |
|---|---|---|
| `gemini-whatsapp-bot-clean/` | ours | ElevEden: Eden the assistant, Wha Gwan Bot, Angel (delegation), Chappa, Quantgent, and Vigil (git submodule `vigil/`). Start with its `PROTOTYPE_STATUS.md`. |
| `anansi/` | ours | ANANSI and the Consumer: layered skill memory, plus safe intake of outside skills and tools. |
| `eden-agent/` | Nous Research, MIT | Hermes Agent, the engine. Do not edit it; extend it through plugins. See `VENDORED.md`. |
| `gods-eye-view/` | Bilawal Sidhu, MIT | God's Eye View, the 3D world map used by Chappa. |

Licences: our folders are covered by `../LICENSE`, the others by their own licence
files (listed in `../NOTICE.md`).
