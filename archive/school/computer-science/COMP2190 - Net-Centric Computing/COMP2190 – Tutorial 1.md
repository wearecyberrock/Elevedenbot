---
type: tutorial
course: COMP2190
tutorial: 1
created: 2026-09-10
tags:
  - networking
  - tutorial
  - delay
  - bandwidth-delay-product
  - osi-model
---

# COMP2190 – Tutorial 1

Source: [[Tutorial1.pdf]] — problems from course text, Chapter 1 (cited as [1, prob. X]).

## Formula Sheet for This Tutorial (memorise)

$$d_{trans} = \frac{L}{R} \quad (\text{seconds}) \qquad d_{prop} = \frac{m}{s} \quad (\text{seconds})$$

$$d_{end\text{-}to\text{-}end} = d_{trans} + d_{prop} \quad \text{(single link, no processing/queuing)}$$

$$d_{end\text{-}to\text{-}end} = \sum_i \left(\frac{L}{R_i} + \frac{m_i}{s_i}\right) + \sum_{\text{nodes}} d_{proc}$$

$$\text{Bandwidth-Delay Product} = R \cdot d_{prop} \quad \text{(maximum bits in the link at any time)}$$

$$\text{Width of one bit} = \frac{s}{R} = \frac{m}{R \cdot d_{prop}} \quad \text{(meters per bit)}$$

| Variable | Meaning | Typical units |
|----------|---------|---------------|
| $L$ | packet length | bits |
| $R$ | transmission rate (bandwidth) | bps |
| $m$ | link length | meters |
| $s$ | propagation speed | m/s ($\approx 2 \times 10^8$ m/s) |
| $d_{trans}$ | transmission delay | s |
| $d_{prop}$ | propagation delay | s |

> [!tip] The one-line distinction that wins marks
> Transmission delay = time to **push the packet onto** the link. Propagation delay = time for one bit to **travel across** the link. Transmission depends on $L$ and $R$; propagation depends on $m$ and $s$. They have **nothing** to do with each other.

---

## Per-Bit vs Per-Packet Timing (where 0.01 s vs 0.1 s come from)

$R$ is a **rate**: bits pushed per second. The time for **one** bit is its reciprocal:

$$d_{trans,\text{ per bit}} = \frac{1}{R} \quad\Rightarrow\quad R = 100 \text{ bps} \to \frac{1}{100} = 0.01 \text{ s per bit}$$

The time for the **whole packet** is $L$ of those:

$$d_{trans} = L \times \frac{1}{R} = \frac{L}{R} = 10 \times 0.01 = 0.1 \text{ s}$$

| Concept | Formula | With $L = 10$, $R = 100$ | Meaning |
|---------|---------|--------------------------|---------|
| Per-bit time | $\dfrac{1}{R}$ | 0.01 s | pushing **one** bit onto the link |
| Packet time | $\dfrac{L}{R}$ | 0.1 s | pushing **all 10** bits (10 × 0.01) |

> [!tip] Same pattern as the caravan
> The toll booth in Chapter 1 services **12 seconds per car** (reciprocal of "cars per second"). 10 cars × 12 s/car = 120 s of transmission — the same flip as 0.01 s/bit × 10 bits = 0.1 s.

## Timeline Recipe — how to trace any delay question with numbers

1. Convert everything to base units (bits, bps, m, s).
2. Compute $d_{trans} = L/R$ and $d_{prop} = m/s$ separately — they do **not** interfere.
3. Draw a time axis; mark the instant the question asks about.
4. Bit $k$ finishes being pushed at $t = k \cdot \frac{1}{R}$ (one bit every $\frac{1}{R}$ s).
5. Position of a bit = $s \times$ (time it has been travelling).

## Worked Example — tracing the packet by hand

**Numbers:** $L = 10$ bits, $R = 100$ bps, $m = 1000$ m, $s = 10$ m/s → $d_{trans} = 0.1$ s, $d_{prop} = 100$ s.

| Bit # | finishes being pushed at | starts travelling at | position at $t = 0.10$ s |
|-------|--------------------------|----------------------|--------------------------|
| 1 | 0.01 s | 0.00 s | $10 \times 0.10 = 1.0$ m |
| 2 | 0.02 s | 0.01 s | $10 \times 0.09 = 0.9$ m |
| 3 | 0.03 s | 0.02 s | $10 \times 0.08 = 0.8$ m |
| ... | ... | ... | ... |
| 9 | 0.09 s | 0.08 s | $10 \times 0.02 = 0.2$ m |
| 10 | 0.10 s | 0.09 s | just entering, ≈ 0 m |

- **(d)** at $t = d_{trans} = 0.1$ s, bit 10 has just left A → sits at **0 m**.
- **(e)** whole packet = a 10-bit train over the first **1 m** of a 1000 m link. Bit 1 is at $s \cdot d_{trans} = 1$ m, nowhere near B → link "not full".
- **(f)** same packet, short link ($m = 0.5$ m → $d_{prop} = 0.05$ s < 0.1 s): bit 1 lands at B at $t = 0.05$ s; at $t = 0.1$ s bits 1–5 are already at B while bit 10 is still leaving A → link "full".

> [!tip] Train vs track picture
> The packet is a **train** of physical length $s \cdot d_{trans} = sL/R$ meters; the link is a **track** of $m$ meters.
> - Train shorter than track ($d_{trans} < d_{prop}$) → whole packet fits; nothing reaches B until A finishes → case (e).
> - Train longer than track ($d_{trans} > d_{prop}$) → head spills out of B before the tail leaves A → case (f).
> - Bits in the train are spaced $\frac{s}{R}$ meters apart. Max bits the track can hold = bandwidth-delay product $R \cdot d_{prop}$.

## Conversion Toolkit — fix timeline / unit mistakes

- "**per**" means divide, and it **flips**: "$X$ per $Y$" → "$Y$ per $X$" is $\frac{1}{X}$. 100 bits/s → $\frac{1}{100}$ s/bit = 0.01 s.
- **Sanity check:** per-bit time × packet length must equal $d_{trans}$: $0.01 \times 10 = 0.1$ ✓. If it doesn't multiply back, something is wrong.
- Always convert to base units first: Mbps → bps, km → m, ms → s.
- Practice drills: $R = 50$ bps → 1 bit = 0.02 s → 10 bits = 0.2 s ✓; $R = 250$ bps → 1 bit = 0.004 s → 10 bits = 0.04 s ✓.

---

## Q1 — Layered Protocols: Reasons and Disadvantage [1, prob. 10]

**Question:** What are two reasons for using layered protocols? What is one possible disadvantage of using layered protocols?

**Keywords:** modularity, interoperability, overhead.

**Answer:**

1. **Modularity (simplification of design):** The enormous problem of network communication is broken into smaller, independent pieces. Each layer handles one well-defined task (physical transmission, routing, reliable delivery, etc.), so each can be designed, implemented, and debugged separately.
2. **Interoperability (flexibility):** Because each layer interacts with its neighbours only through a well-defined interface, the implementation of one layer can be **changed or replaced without affecting the others**. E.g., switching Ethernet → Wi-Fi does not require changing HTTP, TCP, or IP.

**One disadvantage — performance overhead:** Every layer adds its **own header** (control information) to the data, increasing the total bits transmitted. Each layer also adds **processing** (header inspection, checksums, encryption). This costs extra bandwidth and latency compared to a single monolithic protocol.

---

## Q2 — Which OSI Layer Handles Each Function? [1, prob. 16]

**Question:** Which of the layers in the reference model reviewed in lecture handles:
a. Dividing the transmitted bit stream into frames.
b. Determining which route through the subnet to use.

**Answer:**

| Function | Layer | Name |
|----------|-------|------|
| (a) Dividing the bit stream into frames | **Layer 2** | **Data Link Layer** |
| (b) Determining the route through the subnet | **Layer 3** | **Network Layer** |

**Why:** The Data Link Layer's job is framing — it takes the raw bits from the Physical layer, groups them into units called **frames**, adds MAC addresses and error detection so two directly-connected devices can communicate. The Network Layer's job is logical (IP) addressing and **routing** — choosing the path a packet takes through the mesh of routers.

> [!tip] Memory hook
> "Frame" rhymes with Layer **2**. "Route" is chosen by **R**outers = Layer **3** (R for Routing, 3 links in an R). See [[COMP2190 – Protocols and the OSI Model]] for the full table.

---

## Q3 — Single Link: Transmission vs Propagation Delay

**Question:** Two hosts A and B are connected by a single link of rate $R$ bps. They are separated by $m$ meters; propagation speed along the link is $s$ m/s. Host A sends a packet of size $L$ bits to Host B.

### (a) Propagation delay in terms of $m$ and $s$

$$d_{prop} = \frac{m}{s}$$

Units check: $\dfrac{\text{m}}{\text{m/s}} = \text{seconds}$.

### (b) Transmission time in terms of $L$ and $R$

$$d_{trans} = \frac{L}{R}$$

Units check: $\dfrac{\text{bits}}{\text{bits/s}} = \text{seconds}$.

### (c) End-to-end delay (ignoring processing and queuing)

$$d_{end\text{-}to\text{-}end} = d_{trans} + d_{prop} = \frac{L}{R} + \frac{m}{s}$$

**Why:** On a single link with no intermediate nodes, there is no processing or queueing — only the time to push the packet in and the time for the last bit to travel across.

### (d) At $t = d_{trans}$, where is the last bit of the packet?

**Answer: Just leaving Host A — at the very beginning of the link (it has travelled 0 meters).**

At $t = d_{trans}$ the last bit has just been pushed onto the link by the transmitter, so it sits at the head of the link at A.

### (e) If $d_{prop} > d_{trans}$: where is the first bit at $t = d_{trans}$?

**Answer: On the link, at distance $s \cdot d_{trans}$ from A — it has NOT yet reached B.**

The first bit was sent at $t = 0$, so at $t = d_{trans}$ it has been propagating for $d_{trans}$ seconds, covering distance $s \cdot d_{trans}$. Since $d_{prop} > d_{trans}$ means $s \cdot d_{trans} < s \cdot d_{prop} = m$, it is still somewhere between A and B. *The link is "not full" — the whole packet is still being pushed in.*

### (f) If $d_{prop} < d_{trans}$: where is the first bit at $t = d_{trans}$?

**Answer: It has already arrived at Host B.**

The first bit arrived at B at time $d_{prop} < d_{trans}$, so by $t = d_{trans}$ it was received long ago. *The link is "full" — bits are still being transmitted at A while earlier bits are already arriving at B.*

> [!tip] If (d)–(f) feel abstract, trace them with numbers
> See the **Worked Example** in the timeline section near the top of this note — it walks (d), (e), (f) bit-by-bit with $L = 10$, $R = 100$, $m = 1000$, $s = 10$ (and the short-link flip for (f)).

### (g) Find $m$ so that $d_{prop} = d_{trans}$, given $s = 2.5 \times 10^8$ m/s, $L = 12{,}000$ bits, $R = 25$ Mbps.

Set the two delays equal and solve for $m$:

$$\frac{m}{s} = \frac{L}{R} \;\Rightarrow\; m = \frac{s \cdot L}{R}$$

Convert: $R = 25$ Mbps $= 25 \times 10^6$ bps.

$$m = \frac{2.5 \times 10^8 \times 12{,}000}{25 \times 10^6} = \frac{3.0 \times 10^{12}}{2.5 \times 10^7} = 1.2 \times 10^5 \text{ m}$$

**Answer: $m = 120{,}000$ m = 120 km.**

(Check: $d_{prop} = 120{,}000 / 2.5 \times 10^8 = 0.48$ ms and $d_{trans} = 12{,}000 / 25 \times 10^6 = 0.48$ ms ✓)

---

## Q4 — Three Links, Two Packet Switches: Total Delay

**Question:** A packet of length $L$ begins at end system A and travels over three links (lengths $d_i$, propagation speeds $s_i$, transmission rates $R_i$, for $i = 1, 2, 3$) connected by two packet switches. Each switch delays the packet by $d_{proc}$. Assuming no queuing delays:

### (a) Total end-to-end delay in terms of $d_i$, $s_i$, $R_i$, $L$, $d_{proc}$

Every link contributes its own transmission + propagation delay; every switch contributes one processing delay:

$$d_{end\text{-}to\text{-}end} = \left(\frac{L}{R_1} + \frac{d_1}{s_1}\right) + \left(\frac{L}{R_2} + \frac{d_2}{s_2}\right) + \left(\frac{L}{R_3} + \frac{d_3}{s_3}\right) + 2 \cdot d_{proc}$$

or compactly:

$$d_{end\text{-}to\text{-}end} = \sum_{i=1}^{3}\left(\frac{L}{R_i} + \frac{d_i}{s_i}\right) + 2 \cdot d_{proc}$$

> [!warning] Common trap
> It is **3 transmissions and 3 propagations** (one per link) plus **2 processing delays** (one per switch), not 3 of each. Do not multiply transmission delay by the number of switches.

### (b) Numeric value: $L = 1{,}500$ bytes, $s_i = 2.5 \times 10^8$ m/s, $R_i = 2$ Mbps, $d_{proc} = 3$ ms, $d_1 = 5{,}000$ km, $d_2 = 4{,}000$ km, $d_3 = 1{,}000$ km.

**Step 1 — Convert units:**
- $L = 1{,}500$ bytes $\times 8 = 12{,}000$ bits
- $R_i = 2$ Mbps $= 2 \times 10^6$ bps
- $d_{proc} = 3$ ms $= 0.003$ s
- $d_1 = 5 \times 10^6$ m, $d_2 = 4 \times 10^6$ m, $d_3 = 10^6$ m

**Step 2 — Per-link delays:**
- Transmission per link: $\dfrac{L}{R} = \dfrac{12{,}000}{2 \times 10^6} = 6$ ms → all three links: $3 \times 6 = 18$ ms
- Propagation:
  - Link 1: $\dfrac{5 \times 10^6}{2.5 \times 10^8} = 0.02$ s $= 20$ ms
  - Link 2: $\dfrac{4 \times 10^6}{2.5 \times 10^8} = 0.016$ s $= 16$ ms
  - Link 3: $\dfrac{10^6}{2.5 \times 10^8} = 0.004$ s $= 4$ ms
  - Total propagation: $20 + 16 + 4 = 40$ ms
- Processing: $2$ switches $\times 3$ ms $= 6$ ms

**Step 3 — Total:**

$$d_{total} = 18 + 40 + 6 = 64 \text{ ms}$$

**Answer: 64 ms = 0.064 s.**

---

## Q5 — Bandwidth-Delay Product

**Question:** Hosts A and B are separated by 20,000 km and connected by a direct link of $R = 2$ Mbps. Propagation speed is $2.5 \times 10^8$ m/s.

### (a) Calculate the bandwidth-delay product $R \cdot d_{prop}$

Convert distance: $m = 20{,}000$ km $= 2 \times 10^7$ m.

$$d_{prop} = \frac{m}{s} = \frac{2 \times 10^7}{2.5 \times 10^8} = 0.08 \text{ s} = 80 \text{ ms}$$

$$R \cdot d_{prop} = 2 \times 10^6 \times 0.08 = 160{,}000 \text{ bits}$$

**Answer: 160,000 bits.**

### (b) Maximum number of bits in the link at any time (sending 800,000 bits as one stream)

**Answer: 160,000 bits — exactly the bandwidth-delay product.**

**Why:** bits enter the link at A at rate $R$ and leave at B at rate $R$, but the first bit takes $d_{prop}$ to get there. The number of bits simultaneously "in flight" is at most $R \times d_{prop}$. The 800,000-bit file just means the sender keeps the pipe full for several pipe-fulls — the link itself can never hold more than 160,000 bits at once.

### (c) Interpretation of the bandwidth-delay product

The bandwidth-delay product is the **volume of the link, measured in bits** — the maximum amount of data that can be in transit between A and B at any instant. It is also the number of bits a sender must put "in flight" (before receiving the first ACK) to keep the pipe completely full in a request-response protocol.

### (d) Width of a bit in the link. Longer than a football field (100 m)?

Each bit in flight occupies a slice of the link, so:

$$\text{width of one bit} = \frac{m}{R \cdot d_{prop}} = \frac{2 \times 10^7}{160{,}000} = 125 \text{ m}$$

**Answer: 125 m — YES, longer than a 100 m football field.**

### (e) General expression for the width of a bit in terms of $s$, $R$ (and $m$)

Using the same logic: the link of length $m$ holds $R \cdot d_{prop} = R \cdot \dfrac{m}{s}$ bits, so each bit occupies:

$$\text{width} = \frac{m}{R \cdot \frac{m}{s}} = \frac{s}{R}$$

**Answer: width of a bit $= \dfrac{s}{R}$** (independent of $m$). Check with the numbers: $\dfrac{2.5 \times 10^8}{2 \times 10^6} = 125$ m ✓.

> [!tip] Key insight for (d)–(e)
> The bit width only depends on how fast bits are injected ($R$) and how fast they physically move ($s$). A 100 Mbps link on fibre packs bits ~5x denser than a 20 Mbps link on the same medium.

---

## Exam Strategy Summary for Tutorial 1

- **Always convert to base units** (bits, bps, m, s) before substituting.
- **Distinguish** $d_{trans} = L/R$ from $d_{prop} = m/s$ — then *add* them for end-to-end delay, per link.
- **End-to-end over $n$ links** $= \sum(\text{trans + prop per link}) + \sum(\text{node delays})$ — count switches carefully.
- **Bandwidth-delay product** answers: max bits in flight, and interpreting link "volume" — plus bit width $= s/R$.
- **Layering answers** should always name the two reasons (modularity, interoperability) and the one disadvantage (overhead) exactly as in [[COMP2190 – Protocols and the OSI Model]].

## Related

- [[COMP2190 – Formulas & Conversions]] — master formula + unit-conversion reference
- [[COMP2190 – Tutorials]]
- [[COMP2190 – Protocols and the OSI Model]]
- [[COMP2190 CHAPTER 1]]