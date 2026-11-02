# Scrollcraft / Library skill-folder candidate

Folder uploads with an exact `SKILL.md` descriptor now appear as one bundle in the Skills section. Supporting files stay at their existing workspace paths and Browse files opens that folder. Classification is display-only; it does not rewrite the Library index or execute imported code.

Installed state is explicitly unverified. Install is disabled and explains that a reviewed, account-scoped folder importer is not connected. The discovered native API offers save/delete/toggle for skill content, not an approved bundle installer preserving supporting files and quarantine evidence. No new unsafe importer or automatic script execution was substituted.

Verification: `node --test webui/tests/test_library_skill_folders.cjs webui/tests/test_assimilis_library.cjs` passed 3 tests, including bundle classification, preserved supporting-folder navigation, no mutation requests on browsing, ordinary image/document upload/preview/download, memory-note publication and chat-draft preservation. This is a fixture result, not a live Scrollcraft installation or public deployment.

Still required: inspect and pin the supplied Scrollcraft source and its own licence, scan/quarantine, provide a bounded native account/profile-scoped folder installer, explicit user-triggered installation, readback in the native Skills panel, and release verification. Imported skill text/scripts remain untrusted until those gates pass.
