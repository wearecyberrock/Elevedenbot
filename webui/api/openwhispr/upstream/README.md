# OpenWhispr, the original files

These are OpenWhispr's own files, copied unchanged from https://github.com/OpenWhispr/openwhispr at commit
`1611a290440ce2dcccc0c7aacd4035744a84c864` (2026-11-17). OpenWhispr is MIT; its licence is `LICENSE` here.

Assimilis's dictation runs on the server in Python, so the Python modules one folder up (`webui/api/openwhispr/*.py`)
are file-by-file ports of these, with every prompt and rule string kept word for word. `src/locales/en/prompts.json`
is read as it is, at run time. `webui/tests/test_openwhispr_port.py` runs these originals in Node and the ports in
Python on the same inputs and checks they agree.

`components/assimilis-desktop/lib/openwhispr/toneAppCategories.js` is the same file as
`src/helpers/toneAppCategories.js` and runs as it is in the desktop app. So does `smartSpacing.js`
(`src/helpers/smartSpacing.js`), which adds the space after each dictation when the desktop pastes it.

`src/config/agentDetection.ts` is ported as `agent_detection.py` (whether a dictation addresses the agent by name),
without its snippet-trigger test and its formatting-preserving strip, which Assimilis has no use for; the port says
so at its top.

Two files are here as the record only, and nothing runs them:

* `src/helpers/textEditMonitor.js` watches the text field after a paste, to learn from the person's corrections. It
  drives native helper programs that ship with OpenWhispr's app (a Swift accessibility observer on macOS, and others
  on Windows and Linux) and needs the Accessibility permission. Assimilis's desktop has no such helpers; here the
  person types the corrected words into the card, and the correction learner takes it from there.
* `src/helpers/dictationAgentInference.js` chooses which provider and model OpenWhispr's dictation agent uses, from
  OpenWhispr's own settings store and cloud account. Assimilis's dictation agent uses the World's one model, so there
  is nothing for it to choose.

Don't edit these files. To update, copy the new versions over them, then run the port test.
