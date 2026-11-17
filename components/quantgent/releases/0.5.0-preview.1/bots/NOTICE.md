# Bot library notice

`library/*.json` are block trees compiled (by `research/research.py bots-export`) from Deriv Bot XML files in:

* **wearecyberrock/Free-Dbots** (fork of DerivBots/Free-Dbots, commit 93cc4f0f): no licence file. Used at the
  repository owner's direction; the original authors keep their rights. Remove any file on request.
* **wearecyberrock/Deriv-Bots-XML** (commit 1c669486): MIT License, Copyright (c) 2023 Lewisluseka.
* **wearecyberrock/DDBOt** (commit 22f207c1): MIT License, Copyright (c) 2024 deriv.com.

The MIT permission notice is reproduced in `../research/NOTICE.md`.

What was left out on purpose (see `manifest.json`, field `why`):
* files that download code from a URL at start-up (18);
* files that send data to Telegram or a web hook (13);
* templates, unsupported contract types and exact duplicates.

Quantgent runs these bots through `modules/quantgent/xmlBot.js`: no eval, no network, a step budget, and the bots'
own stakes, martingale and loss recovery are ignored (stakes come from the risk engine).
