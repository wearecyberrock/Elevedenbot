# ASSIMILIS AGENT OS PRIME

This folder captures the current operating plan and the stage-by-stage implementation status for the Assimilis memory-first agent OS architecture.

## Mission

Build a real autonomous agent operating system where Hermes remains the execution/runtime foundation, while Assimilis becomes the memory, compaction, retrieval, assimilation, and self-evolution layer.

Core architectural split:

- Hermes: reasoning, orchestration, tool execution, runtime loops
- Assimilis: memory graph, trust-aware retrieval, compaction, fusion, policy, trace, long-term knowledge
- Vigil: safety, validation, guardrails, verification
- REA: repo and code understanding, reverse engineering, adaptation

## Current Architecture Direction

### Layer 1: Runtime
- Hermes orchestrates task execution and tool use.
- It remains the active engine that performs work.

### Layer 2: Memory OS
- Assimilis stores and manages memory as structured, versioned, provenance-aware units.
- Memory is treated as a graph of relations, not just chat transcript.
- Retrieval is trust- and confidence-aware.
- Compaction reduces context cost while preserving meaning.
- Verifiable facts can be promoted into long-term memory.

### Layer 3: Safety and Verification
- Vigil validates actions, risks, and guardrails.
- Checks prevent unsafe or low-trust merges.

### Layer 4: Evolution
- Assimilis learns from successful outcomes and failures.
- Benchmarking, policies, and compaction support continuous improvement.

## Plan

### Stage 1: Memory Foundation
Completed.

- Versioned memory entries
- Persistent JSON-backed registry
- Provenance metadata
- Summary generation
- Trust/confidence controls
- Versioning and archive state

Files:
- controlplane/memory_core.py
- controlplane/tests/test_memory_core.py

### Stage 2: Memory Graph
Completed.

- Memory nodes and edge relations
- Graph queries by kind/relation
- Neighbor traversal
- Light graph persistence

Files:
- controlplane/memory_graph.py

### Stage 3: Retrieval and Ranking
Completed.

- Query layer over memory entries
- Filter by kind, tag, trust, confidence, query text
- Ranked retrieval for prompt-safe memory selection
- Compact context builder for model input

Files:
- controlplane/memory_retrieval.py

### Stage 4: Policy and Compaction
Completed.

- Trust threshold enforcement
- Archive and compact decisions
- Summary and abstraction utility
- Context reduction for runtime efficiency

Files:
- controlplane/memory_policy.py
- controlplane/memory_compact.py
- controlplane/memory_service.py

### Stage 5: Memory Trace / Proof of Working
Completed.

- Visible trace events for:
  - thinking
  - retrieval
  - compacting
  - merging
  - assimilating
  - verifying
- Human-readable lifecycle summary

Files:
- controlplane/memory_trace.py
- controlplane/tests/test_memory_trace.py

### Stage 6: Assimilis Naming and Export Layer
Completed.

- Unified Assimilis module exposing the memory stack
- Clear separation from Hermes runtime

Files:
- controlplane/assimilis.py

### Stage 7: Runtime Integration
Completed (2026-11-01, branch assimilis/os-prime).

- Every workspace agent turn selects the confirmed memories that match the message, compacts
  them and adds them to the system prompt (controlplane/assimilis_memory.py, wahgwan_link.agent_turn).
- The agent proposes memories in ```remember blocks (Assimilis Memory Language, guide:
  organelle/channels/wahgwan/link/skills/assimilis/memory/SKILL.md). Proposals wait for the person;
  duplicates merge; secrets are refused; #always pins a standing instruction.
- Live routes: /v1/assimilis/memory (list, add, keep, forget) and /v1/assimilis/memory/trace.
- Visible proof of working: Wha Gwan > Memory (kept, waiting, live trace) and a "Memory" note in the
  dashboard chat under each question and answer (Retrieving · Compacting · Assimilating).
- The owner's own Hermes (/assimilis/ main chat, WhatsApp self chat, gateway) uses the same creator
  memory through a Hermes memory provider (controlplane/hermes_plugins/assimilis), which asks the
  accounts service on its root-only socket (/run/assimilis-wahgwan-link/memory.sock). The main chat
  shows "Memory · Retrieving · Compacting · Assimilating" in the live turn when memory was used, and a
  ```remember block shows as a Memory note. Turn on with controlplane/install_owner_memory.sh.

#### Stage 7.1: meaning, index, reasons, changes (2026-11-01, branch assimilis/memory-meaning)
- Recall by meaning: Model2Vec potion-base-8M (MIT, 30 MB) read in plain Python, no numpy and no
  network (controlplane/memory_meaning.py). Files are pinned by SHA-256; install with
  controlplane/install_memory_model.sh. Without it, memory matches words only.
- The index: every kept fact that does not match in full goes to the agent as a one-line headline
  (at most 30 lines, 1,500 characters), so a fact the message never names is still in reach.
- Reasons: a fact can carry why ("why:" line in a remember block, or the Why box on the Memory page);
  the agent gets the reason with the fact.
- Changes: a proposal that rewrites a kept fact (same sentence with a value changed, or the same
  meaning) shows "Replaces: ..." with Replace or Keep both. The person's own additions are never
  treated as replacements.
- No approval step (2026-11-01): what the agent learns from the person's own chats is kept at once
  ("Learned by your agent"), a learned change replaces the old fact, and Undo brings it back. The
  person can switch on review per workspace (Memory page) to approve each fact instead. Customer
  conversations never write to memory.

#### Two memories, one rule
| | Assimilis memory | Hermes memory (MEMORY.md, USER.md) |
|---|---|---|
| holds | facts about the person, the business, people, decisions, standing instructions | the agent's own notepad: how this server and its tools work |
| who sees it | every agent of that workspace (Wha Gwan, WhatsApp line, owner's main chat) | only the owner's Hermes |
| how it is used | per message: matching facts in full (words and meaning, plus #always), headlines of the rest | always in the system prompt (small, about 3,500 characters) |
| who writes | the agent writes in a remember block (kept at once; forget or undo, or switch on review) | the agent writes directly with its memory tool |
| proof | trace on the Memory page and the Memory strip in chat | none |

Hermes profile notes (memory tool, target "user") are about the person, so they are also proposed to
Assimilis memory. Notepad entries (target "memory") stay in Hermes.

Not built yet (next stages):
- contradictions that are not rewrites of a kept fact (changed facts are offered as replacements)
- memory_graph relations in the live path (the graph module exists but turns do not use it)
- Vigil as a separate verification service and REA (repo understanding) as layers
- memory steps in the main chat are shown live only (they are not saved with the reply)
- the Obsidian vault as the live memory store (assimilis-memory/PLAN.md on main)

## What Has Been Implemented So Far

The repo now contains the practical base for a memory-driven agent OS:

- persistent memory registry with versioning
- graph memory relations
- retrieval engine for context filtering
- compaction engine for context budget control
- policy engine for trust and archive decisions
- trace engine for visible “thinking / compacting / merging / assimilating” events
- unified Assimilis exporter module

This is enough to support a real memory-first workflow, and it gives the repo the correct conceptual foundation for the next runtime integration step.

## Recommended Next Step

Integrate the memory stack into the active controlplane session/task flow so that the agent can:

1. select relevant memory for a task
2. compact it to fit a context budget
3. merge duplicates and contradictions
4. verify trust and confidence
5. assimilate the confirmed fact into long-term memory
6. surface the lifecycle trace for visible proof of operation

## Important Principle

The memory system is not just a database of notes. It is a system for:

- durable fact storage
- versioned knowledge
- trust-aware retrieval
- compaction under context pressure
- relation-aware understanding
- traceable self-improvement

This is the foundation of the Assimilis Agent OS Prime direction.

## Status Summary

Status: Stages 1 to 7 complete; memory is live in every workspace agent turn, with a visible trace.
Next: contradictions, graph relations in the live path, Vigil and REA layers, and the live Obsidian vault.

---

This folder exists to track the project as a proper staged implementation, not just as a concept.
