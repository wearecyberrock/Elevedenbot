---
tags: meta/library
---
# Assimilis buttons
Buttons in the top bar of Assimilis Notes for the rest of Assimilis: your devices, the live map and the chat.

```space-lua
-- priority: 30
local prefix = string.gsub(system.getURLPrefix(), "notes/$", "")

actionButton.define {
  icon = "smartphone",
  description = "Devices: pair your phone and laptop",
  priority = 3,
  run = function() editor.openUrl(prefix .. "devices", true) end
}

actionButton.define {
  icon = "activity",
  description = "Live map: what Assimilis is doing now",
  priority = 2.9,
  run = function() editor.openUrl(prefix .. "live-map", true) end
}

actionButton.define {
  icon = "message-circle",
  description = "Assimilis chat",
  priority = 2.8,
  run = function() editor.openUrl(prefix, true) end
}
```
