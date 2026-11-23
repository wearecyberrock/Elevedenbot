# Design Library skill folders and Install

Folder uploads with an exact `SKILL.md` descriptor appear as one bundle in the Library's Skills section. Supporting files stay at their workspace paths; Browse files opens that folder. Classification is display-only and never rewrites the Library index.

## Install (2026-11-02)
Install is a button the person presses, after a confirmation that says an installed skill can run its scripts when the agent uses it. Nothing installs automatically.

`POST /api/assimilis/library/install-skill` `{session_id, path, overwrite?}` copies the folder into the active profile's skills under `library/<folder-name>/`:
- only a folder inside the session workspace's `.assimilis-library/assets/` or `.assimilis-library/skills/` that contains `SKILL.md`;
- files are copied, never run; no copied file keeps an executable bit; symlinks and `.git` are skipped;
- bounded: 400 files, 20 MB total, 5 MB per file;
- staged and swapped in with one rename; an existing skill is replaced only with `overwrite: true` (the page asks first; otherwise 409);
- a `.assimilis-install.json` record keeps the source path, time, file count and the SKILL.md SHA-256.
Each client workspace runs its own server, so Install writes to that account's own skills. Zipped skills are not unpacked; upload the folder instead.

Tests: `webui/tests/test_library_skill_install.py` (copy, no exec bits, no .git, 409 then overwrite, refusals outside the Library or without SKILL.md) and `webui/tests/test_library_skill_folders.cjs` (offered not done, a No installs nothing, a Yes posts exactly that folder and shows Installed).
