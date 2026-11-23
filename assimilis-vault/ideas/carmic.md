# Carmic, motion-comic tool for agents

**Status:** vaulted
**Owner:** Shakir
**Added:** 2026-10-21 (renamed from Caribtoon)

## What it is
A lightweight motion-comic and motion-graphics tool built for AI agents. A short,
readable scene file (`scene.yaml`) plus prebuilt code. Text skills attached to
shots, layers, paths and sound tell the agent what to do. Do-not-touch skills act
as locks.

## Why we want it
A full version of the AgentShak rebrand took about 1,000 hand-written lines
(about 20k tokens). Carmic aims for scene files of about 80 lines and one-line
edits.

## Where it would live
An Assimilis tool for video and motion work, with its skills in the Assimilis
skills library.

## Evidence
- Prototype: `C:\Users\shaki\Documents\Carmic` on Shakir's PC (local git, no
  remote). Vite + TypeScript + PixiJS. The agent guide is `AGENTS.md`, the open
  gaps are in `ROADMAP.md`.
- Not yet pinned into `../software/`; do that before it enters the queue.
