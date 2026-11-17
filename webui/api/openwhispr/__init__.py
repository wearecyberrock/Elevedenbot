"""OpenWhispr's dictation logic, ported file by file from its own source (OpenWhispr · assimilated).

OpenWhispr (https://github.com/OpenWhispr/openwhispr) is MIT. Copyright (c) 2024 OpenWhispr Team. The full licence is
in `upstream/LICENSE`, next to the original files these modules follow (`upstream/src/...`, commit
1611a290440ce2dcccc0c7aacd4035744a84c864).

Why a port and not the files themselves: OpenWhispr runs these in its Electron app (JavaScript and TypeScript), and
Assimilis polishes dictation on its server, in Python. So each module here follows one original file, function by
function, and keeps every prompt and rule string word for word; the English prompt bundle
(`upstream/src/locales/en/prompts.json`) is read as it is. `webui/tests/test_openwhispr_port.py` runs the originals in
Node and these in Python on the same inputs and checks they give the same answers.

  tone_app_categories  src/helpers/toneAppCategories.js   which kind of app a dictation goes into
  tone_style           src/config/toneStyle.ts, src/config/prompts/toneStyle.ts   the tone picked for each kind
  prompts              src/config/prompts/index.ts + src/locales/en/prompts.json   the cleanup and translate prompts
  cleanup_output       src/utils/cleanupOutput.ts         refuses a cleanup that repeats the transcript
  selection_editing    src/helpers/selectionEditing.js    editing selected text by voice
  strip_thinking       src/helpers/stripThinking.js       removes a reasoning model's <think> blocks
  translation_chain    src/helpers/translationChain.js    cleanup, then translate
  correction_learner   src/utils/correctionLearner.js     learns dictionary words from a corrected dictation
"""
