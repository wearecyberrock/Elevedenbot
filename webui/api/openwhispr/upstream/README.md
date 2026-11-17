# OpenWhispr, the original files

These are OpenWhispr's own files, copied unchanged from https://github.com/OpenWhispr/openwhispr at commit
`1611a290440ce2dcccc0c7aacd4035744a84c864` (2026-11-17). OpenWhispr is MIT; its licence is `LICENSE` here.

Assimilis's dictation runs on the server in Python, so the Python modules one folder up (`webui/api/openwhispr/*.py`)
are file-by-file ports of these, with every prompt and rule string kept word for word. `src/locales/en/prompts.json`
is read as it is, at run time. `webui/tests/test_openwhispr_port.py` runs these originals in Node and the ports in
Python on the same inputs and checks they agree.

`components/assimilis-desktop/lib/openwhispr/toneAppCategories.js` is the same file as
`src/helpers/toneAppCategories.js` and runs as it is in the desktop app.

Don't edit these files. To update, copy the new versions over them, then run the port test.
