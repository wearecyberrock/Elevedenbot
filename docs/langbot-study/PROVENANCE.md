# Provenance of the LangBot study

| Item | Value |
|---|---|
| Project studied | LangBot |
| Repository | https://github.com/langbot-app/LangBot (formerly `RockChinQ/LangBot`) |
| Commit studied | `33653244fc27b9e302fb3e02723021d3f77b9c84` (merge commit dated 2026-10-25) |
| Version | Nearest tag `v4.11.3` (27 commits after the tag, `git describe` reports `v4.11.3-27-g33653244`). The package metadata at both the tag and the studied commit still says 4.11.2. |
| Study date | 2026-10-25 |
| Study location | A clone at `/opt/research/langbot` on the VPS, outside every Assimilis repository |
| Method | Reading the source and in-repo documentation only. LangBot was **not** run: no Docker container, image, account, API key or messenger connection was used. The REA tool was not used. |
| Companion repository | `langbot-plugin-sdk`, which defines the shared message and event entities, was **not** cloned or read. Its shapes were inferred from how the main repository uses them. |

## Licence

The brief described LangBot as AGPL-3.0. The repository history shows something more specific:

- the project was AGPL-3.0 from 2022 until a commit dated 2025-09-13 ("switch LICENSE to Apache 2.0");
- since then its LICENSE file is **Apache License 2.0**, and that applies to the studied commit.

This study treats LangBot conservatively, as if the stricter licence applied: nothing was copied either way. The licence change does not authorise importing LangBot code into Assimilis. Any future reuse would need a separate licence and notice review.

## Statement of clean-room separation

- **No LangBot code, files, configuration, schemas, CSS, prompts, user-facing strings, icons or other assets** were copied into the Elevedenbot repository or into these documents.
- `SPEC.md` and `GAP.md` describe behaviour and structure in the study agent's own words. Tables of concepts and field purposes are original summaries, not transcriptions. The only identifiers used are single class or concept names, such as RuntimeBot, MessageAggregator, QueryPool and Controller, and these appear only to name ideas.
- The documents contain no fenced code blocks taken from LangBot.
- LangBot's own agent-instruction files (its CLAUDE.md and AGENTS.md) were treated as data about the project, not as instructions.
- The specification was written by a separate **study agent (Claude)**. It is for a **builder agent that does not read LangBot source**. The builder must work only from `SPEC.md` and `GAP.md`, together with Wha Gwan's own code and documents, and must not open the LangBot clone.
- No LangBot material was placed under `/opt/assimilis`, and `digestion/quarantine/` was not opened.
