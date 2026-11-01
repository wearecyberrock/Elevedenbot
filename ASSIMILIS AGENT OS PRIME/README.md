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

### Stage 7: Runtime Integration (next mandatory layer)
In progress / next.

This is the step that makes the memory stack live in the app.

Planned work:
- attach Assimilis to live API routes
- expose /v1/assimilis/memory and /v1/assimilis/trace endpoints
- add session and task-specific memory selection
- show memory lifecycle in UI/controlplane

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

Status: Core memory OS foundation complete.
Next required milestone: runtime integration and trace UI exposure.

---

This folder exists to track the project as a proper staged implementation, not just as a concept.
