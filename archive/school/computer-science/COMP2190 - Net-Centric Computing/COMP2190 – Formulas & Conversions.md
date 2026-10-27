---
type: reference
course: COMP2190
title: Formulas & Conversions
created: 2026-09-14
tags:
  - networking
  - exam-prep
  - formulas
  - conversions
  - units
---

# COMP2190 – Formulas & Unit Conversions (Master Reference)

The single place where **every formula from every note** lives — full name with its symbol beside it — plus all the unit conversions you'll need. When a tutorial or lecture adds a new formula, add it here.

## 1. Unit Conversions

### 1.1 SI prefixes — the "×10^n" habit

| Prefix | Symbol | Multiply by | Example used in this course |
|--------|--------|-------------|-----------------------------|
| giga | G | $10^9$ | 1 Gbps = $10^9$ bps |
| mega | M | $10^6$ | 1 Mbps = $10^6$ bps = 1,000,000 bps |
| kilo | k | $10^3$ | 1 km = $10^3$ m; 10 kbits = 10,000 bits |
| base | — | $10^0$ | bps, m, s |
| milli | m | $10^{-3}$ | 1 ms = 0.001 s = $10^{-3}$ s |
| micro | μ | $10^{-6}$ | 1 μs = $10^{-6}$ s |

> [!warning] Networking uses powers of 10
> In this course, **kilo/mega/giga are always $10^3$, $10^6$, $10^9$** (decimal). Do NOT use the 1024 (binary) convention unless a question explicitly says so — the notes always convert 10 kbits = 10,000 bits, 100 Mbps = 100,000,000 bps.

### 1.2 Bits vs bytes — the #1 trap

| You see | Means | Conversion |
|---------|-------|------------|
| b (lowercase), bps, Mbps | **bit(s)** | 1 byte = **8 bits** |
| B (uppercase), Bps, MBps | **byte(s)** | 1 B = 8 b |

Worked example from [[COMP2190 – Tutorial 1]] (Q4): $L = 1{,}500$ bytes $\times 8 = 12{,}000$ bits — always ×8 before plugging into $L/R$.

### 1.3 The "per" flip rule

"$X$ per $Y$" → "$Y$ per $X$" is $\dfrac{1}{X}$.

- 100 bps = 100 bits per second → $\dfrac{1}{100}$ **seconds per bit = 0.01 s**
- 12 s per car (toll booth) → $\dfrac{1}{12}$ cars per second

**Sanity check:** per-bit time × packet length must equal $d_{trans}$ → $0.01 \times 10 = 0.1$ s ✓

### 1.4 Worked conversions from your notes (memorise these)

| Given | Convert to | Calculation | Result | Where |
|-------|-----------|-------------|--------|-------|
| 10 kbits | bits | $10 \times 10^3$ | 10,000 bits | [[COMP2190 CHAPTER 1]] store-and-forward |
| 100 Mbps | bps | $100 \times 10^6$ | 100,000,000 bps | [[COMP2190 CHAPTER 1]] |
| 25 Mbps | bps | $25 \times 10^6$ | 25,000,000 bps | [[COMP2190 – Tutorial 1]] Q3g |
| 1,500 bytes | bits | $\times 8$ | 12,000 bits | [[COMP2190 – Tutorial 1]] Q4 |
| 3 ms | s | $3 \times 10^{-3}$ | 0.003 s | [[COMP2190 – Tutorial 1]] Q4 |
| 5,000 km | m | $5{,}000 \times 10^3$ | $5 \times 10^6$ m | [[COMP2190 – Tutorial 1]] Q4 |
| 20,000 km | m | $20{,}000 \times 10^3$ | $2 \times 10^7$ m | [[COMP2190 – Tutorial 1]] Q5 |
| 2 Mbps | bps | $2 \times 10^6$ | 2,000,000 bps | [[COMP2190 – Tutorial 1]] Q5 |

## 2. Variable Cheat Sheet (define these before every calculation)

| Symbol | Full name | Units |
|--------|-----------|-------|
| $L$ | packet (data) length | bits |
| $R$ | transmission rate / bandwidth / link rate | bps |
| $m$ (also $d$ in Chapter 1) | link (physical) length | meters |
| $s$ | propagation speed | m/s ($\approx 2 \times 10^8$ m/s on fibre) |
| $d_{trans}$ | transmission delay | s |
| $d_{prop}$ | propagation delay | s |
| $d_{proc}$ | nodal processing delay | s |
| $d_{queue}$ | queuing delay | s |
| $d_{nodal}$ | total nodal delay (one node) | s |
| $d_{end\text{-}to\text{-}end}$ | total end-to-end delay | s |

> [!tip] Chapter 1 calls the link length $d$; Tutorial 1 calls it $m$. Same quantity, same formula — don't let the letter change throw you: $d_{prop} = \frac{m}{s} = \frac{d}{s}$.

## 3. The Formula Hub — every formula, full name + symbol

| # | Full name | Symbol | Formula | Units | Plain-English meaning | Source |
|---|-----------|--------|---------|-------|-----------------------|--------|
| 1 | Transmission delay | $d_{trans}$ | $\dfrac{L}{R}$ | s | time to **push the whole packet onto** the link | [[COMP2190 – Tutorial 1]], [[COMP2190 CHAPTER 1]] |
| 2 | Time to push one bit | $\dfrac{1}{R}$ | $\dfrac{1}{R}$ | s | reciprocal of the rate; 100 bps → 0.01 s/bit | [[COMP2190 – Tutorial 1]] |
| 3 | Propagation delay | $d_{prop}$ | $\dfrac{m}{s}$ | s | time for **one bit to travel** the link | [[COMP2190 – Tutorial 1]], [[COMP2190 CHAPTER 1]] |
| 4 | End-to-end delay (single link) | $d_{end\text{-}to\text{-}end}$ | $d_{trans} + d_{prop}$ | s | push in + travel across (1 link, no nodes) | [[COMP2190 – Tutorial 1]] Q3 |
| 5 | End-to-end delay ($n$ links, $n-1$ switches) | $d_{end\text{-}to\text{-}end}$ | $\displaystyle\sum_{i=1}^{n}\left(\frac{L}{R_i} + \frac{m_i}{s_i}\right) + \sum_{\text{nodes}} d_{proc}$ | s | per-link trans+prop, plus processing per switch | [[COMP2190 – Tutorial 1]] Q4 |
| 6 | Nodal delay (at one router) | $d_{nodal}$ | $d_{proc} + d_{queue} + d_{trans} + d_{prop}$ | s | the four delays a packet faces at one node | [[COMP2190 CHAPTER 1]] |
| 7 | Bandwidth-delay product | $R \cdot d_{prop}$ | $R \cdot d_{prop}$ | bits | max bits the link can hold "in flight" at once | [[COMP2190 – Tutorial 1]] Q5 |
| 8 | Width of one bit on the wire | — | $\dfrac{s}{R} = \dfrac{m}{R \cdot d_{prop}}$ | m | physical length of a single bit | [[COMP2190 – Tutorial 1]] |
| 9 | Packet transmission per hop (store-and-forward) | $d_{trans}$ | $\dfrac{L}{R}$ | s | packet must fully arrive before next hop sends it | [[COMP2190 CHAPTER 1]] |
| 10 | Link length where $d_{prop} = d_{trans}$ | $m$ | $\dfrac{s \cdot L}{R}$ | m | the "pipe just full" boundary condition | [[COMP2190 – Tutorial 1]] Q3g |

### Formula-by-formula, in words with a number

1. **Transmission delay ($d_{trans}$) = $L/R$.** "Push time." Example: 12,000 bits ÷ 2 Mbps = 12,000 / 2,000,000 = 0.006 s = **6 ms**.
2. **Per-bit time = $1/R$.** Example: 100 bps → **0.01 s** per bit; 10 bits take 10 × 0.01 = 0.1 s = $d_{trans}$.
3. **Propagation delay ($d_{prop}$) = $m/s$.** "Travel time." Example: 5 × 10⁶ m ÷ 2.5 × 10⁸ m/s = **20 ms**.
4. **End-to-end (1 link) = $d_{trans} + d_{prop}$.** Example: 6 ms + 20 ms = **26 ms**.
5. **End-to-end (multi-link)** = sum of (trans + prop) over every link + processing at every switch. Example from Tutorial 1 Q4: 18 ms (trans ×3) + 40 ms (prop ×3) + 6 ms (proc ×2) = **64 ms**.
6. **Nodal delay ($d_{nodal}$)** = processing + queueing + transmission + propagation at one router. Queueing is the variable one (0 when empty, drops when full).
7. **Bandwidth-delay product = $R \cdot d_{prop}$.** Example: 2 Mbps × 0.08 s = **160,000 bits** max on the link.
8. **Bit width = $s/R$.** Example: 2.5 × 10⁸ ÷ 2 × 10⁶ = **125 m** per bit.
9. **Store-and-forward per hop = $L/R$.** Example: 10,000 bits ÷ 100 Mbps = **0.1 ms**.
10. **Boundary $m = sL/R$.** Example: 2.5 × 10⁸ × 12,000 ÷ 25 × 10⁶ = **120 km**.

### Which tutorial question uses which formula

| Question | Formulas used |
|----------|---------------|
| Tutorial 1 Q3 (a)–(g) | 1, 2, 3, 4, 10 |
| Tutorial 1 Q4 (three links) | 1, 3, 5 |
| Tutorial 1 Q5 (bandwidth-delay) | 3, 7, 8 |

When a new tutorial arrives, add it to this table.

## 4. Method Reminders (the repeated exam traps)

- **Convert first, always:** units → bits, bps, m, s before substituting (see section 1.4).
- **Trans assumes only rate + packet size; prop assumes only distance + medium.** They share nothing.
- **Per-bit vs per-packet:** $1/R$ per bit vs $L/R$ per packet — see the timeline recipe in [[COMP2190 – Tutorial 1]].
- **Sanity check every delay:** per-bit time × $L$ = $d_{trans}$; if it doesn't multiply back, re-check your units.
- **Count delays carefully:** $n$ links → $n$ transmissions + $n$ propagations; $n-1$ switches → $n-1$ processing delays.

## Related

- [[COMP2190 – Tutorial 1]] — formula sheet + timeline recipe + all Q&A
- [[COMP2190 – Tutorials]] — hub for all tutorials
- [[COMP2190 CHAPTER 1]] — delay definitions, caravan analogy, nodal delay
- [[COMP2190 – Protocols and the OSI Model]] — layering (no formulas, but exam Qs pair with these)