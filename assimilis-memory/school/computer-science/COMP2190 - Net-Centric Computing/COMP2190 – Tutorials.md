---
type: index
course: COMP2190
title: Tutorials
created: 2026-09-10
tags:
  - networking
  - tutorials
  - exam-prep
---

# COMP2190 – Tutorials

Hub for all tutorial solutions. Each tutorial gets its own note, following the same structure so exam revision is easy.

> [!tip] Need any formula or unit conversion in one place?
> See the master reference: [[COMP2190 – Formulas & Conversions]] — every formula from every note, full name + symbol + units, plus the conversion toolkit.

## Tutorial Index

| # | Topics Covered | Note | Status |
| --- | --- | --- | --- |
| 1 | Layered protocols, OSI layers, transmission/propagation delay, end-to-end delay, bandwidth-delay product | [[COMP2190 – Tutorial 1]] | Done |

## Standard Structure for Each Tutorial Note

Every tutorial note follows this exact layout so patterns become automatic:

1. **Question** — restated in full.
2. **Keywords / Definitions** — the terms the question is testing (say these out loud before answering).
3. **Formulas** — the equations needed, written with units.
4. **Working** — step-by-step reasoning, showing unit conversions.
5. **Answer** — the final, exam-ready answer in a boxed/highlighted line.
6. **Exam Tip** — how to recognise this type of question and avoid common traps.

## Reusable Exam Strategy (applies to every tutorial)

- **Define the variable first.** Write $L$, $R$, $d_{prop}$, $d_{trans}$ etc. with their units before calculating. Half the marks are often for setup.
- **Check units before plugging in.** Convert everything to bits, seconds, and bps:
  - 1 byte = 8 bits
  - 1 Mbps = $10^6$ bps
  - 1 ms = $10^{-3}$ s
  - 1 km = $10^3$ m
- **Transmission vs propagation — remember the difference:**
  - $d_{trans} = L/R$ — time to *push* bits onto the link (depends on packet size + link rate, NOT distance).
  - $d_{prop} = m/s$ — time for a bit to *travel* the link (depends on distance + medium speed, NOT packet size).
- **End-to-end delay** = sum of $d_{trans} + d_{prop}$ per link, plus processing/queuing delays per node.
- **Bandwidth-delay product** $R \cdot d_{prop}$ = the maximum number of bits the link can hold "in flight" at any moment.
- **When stuck, ask:** "Which layer/function does this question test?" — mirror the OSI layer table in [[COMP2190 – Protocols and the OSI Model]].

## Related

- [[COMP2190 – Net-Centric Computing|Course Home]]
- [[COMP2190 – Protocols and the OSI Model]]
- [[COMP2190 CHAPTER 1]]