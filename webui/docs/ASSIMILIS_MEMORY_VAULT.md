# Assimilis Memory vault candidate

## Scope
A new note workspace inside Assimilis Memory → Notes & recall → Open note workspace. It uses the native authenticated session file APIs and the current workspace's `assimilis-memory/` folder. No personal notes, client data, remembered facts or existing vaults are copied or migrated.

Implemented: folder navigation, filename/content search, explicit note creation/save, Markdown source and safe basic preview, wiki-link navigation, backlinks, main-chat draft handoff, keyboard save, unsaved-close warning, save errors, outside-edit check and save readback. Mobile uses Write/Read modes, not compressed desktop panes. HTML is rendered as text; plugins are never run. Existing native memory and Coordination navigation remain.

Obsidian is a proprietary third-party application. This adapter does not embed its application, sync a phone, install its plugins or assimilate its source. The files remain ordinary Markdown; open the same accessible folder in Obsidian separately. Remote VPS paths are not local-device Obsidian URLs.

## State and boundaries
The canonical note state is the workspace file, not browser storage. All requests carry the captured session ID; switching the session object, ID or workspace closes the dialog and discards its private in-memory display. Chat drafts are never cleared. The Ask Assimilis action appends a request to the existing composer and does not send it.

Read bounds: 300 notes, 100 folders, 200,000 characters per note and 2 million aggregate characters. Symlinks, hidden subfolders and non-Markdown files are excluded. An oversized vault fails visibly rather than silently claiming all content was indexed.

Before overwriting a note the editor re-reads it and checks against the version originally opened. This detects pre-existing outside edits but is NOT an atomic compare-and-swap: another writer could race between check and save because the native file-save API has no version precondition. Do not promise safe simultaneous Obsidian/agent/editor writes. Use one writer at a time until an atomic, shared file-write contract is implemented. New files use the native exclusive create route.

Memory facts as notes (2026-11-02): the owner's kept Assimilis memory facts appear in a read-only `Memory facts` folder (one note per fact with its reason, tags and when it was kept). Notes can link to them with [[fact title]] and the fact shows those backlinks. They come from `GET /api/assimilis/memory-facts`, which reads the accounts service's root-only memory socket (op `facts`); client workspaces cannot reach it, so the folder is absent there. Facts change or are forgotten on the Memory page, never from the vault, and nothing is written to disk for them.

Not implemented: full CommonMark rendering, attachments/transclusion, automatic vault-to-fact promotion, graph-layout redesign, live graph retrieval, device sync, local Obsidian app embedding, custom themes/plugins, folder creation UI or a backend vault migration.

## Verification
`node --test webui/tests/test_assimilis_vault.cjs` runs disposable HTTP/browser fixtures against the candidate's actual static files, including menu entry, save/readback, conflicts, failed save, dirty close, session switch, wiki links/backlinks, XSS text and 320/390/768/1440 viewport bounds. These do not by themselves prove native production API authorization or public deployment. Visual review is blocked by the reviewer provider's budget; screenshots exist in private scratch.

## Rollback
This is a static-only adapter. Revert its index.html includes and Memory-menu entry to stop exposing it; existing notes and native memory remain intact. No runtime plugin/tool changes are needed in this active turn. Release remains gated on independent review, native API tests and deployed asset readback.
