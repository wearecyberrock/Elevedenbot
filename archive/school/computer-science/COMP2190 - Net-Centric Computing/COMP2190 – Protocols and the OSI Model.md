---
type: lecture-notes
course: COMP2190
topic: Protocols and the OSI Model
created: 2026-09-10
tags:
  - networking
  - osi-model
  - protocols
  - layers
---

# COMP2190 – Protocols and the OSI Model

## Layered Protocols

### What is a Layered Protocol?

A **layered protocol** is a networking design approach where communication between two systems is broken down into multiple distinct **layers**, each with its own specific responsibility. Each layer provides services to the layer directly above it and relies on the services of the layer directly below it. This collection of layers is called a **protocol stack**.

Think of it like a mail delivery system — you write a letter (application), it gets put in an envelope with an address (packaging), sorted and routed through postal facilities (routing), and finally driven to the door (physical delivery). Each step has its own job and doesn't care how the other steps do theirs.

**Key mechanism — Encapsulation:** (nested function)
Each layer takes the data from the layer above, adds its own **header** (control information), and passes it down. At the receiving end, each layer strips its header and passes the payload upward. This process is called **encapsulation / decapsulation**.

### Two Reasons for Using Layered Protocols [1, prob. 10]

1. **Modularity / Simplification of Design:** Each layer handles one specific, well-defined task (physical transmission, error-free delivery, routing, etc.). A hugely complex problem (global communication) is broken into smaller, independently solvable pieces. Engineers can design, build, and debug one layer without understanding every detail of the others.
2. **Interoperability / Flexibility:** Because each layer communicates only through a defined interface with its neighbours, you can **swap the implementation of one layer without changing the others**. Example: changing from wired Ethernet to Wi-Fi at the Link layer does not require any change to HTTP, TCP, or IP. Products from different vendors work together as long as they obey the same layer specifications.

### One Possible Disadvantage of Layered Protocols [1, prob. 10]

**Performance overhead:** Every layer adds its own header (and sometimes a trailer), increasing the total amount of data transmitted. Additional processing at each layer (header inspection, error checks, encryption) adds computation time and latency. A monolithic, non-layered protocol could theoretically do the same job with less overhead — but it would be far harder to design and maintain.

### Exam Q&A [1, prob. 10]

> **Q:** What are two reasons for using layered protocols? What is one possible disadvantage?
> **A:** Reasons: (1) modularity — the network is divided into smaller, easier-to-design pieces; (2) interoperability — one layer can be changed/replaced without affecting the others. Disadvantage: overhead — extra headers and per-layer processing reduce efficiency (bandwidth + latency).

---

## The Order of Layering — OSI 7-Layer Reference Model

The reference model reviewed in lecture is the **OSI (Open Systems Interconnection) model**. Layers are numbered **bottom-up**: data flows **down** the stack on the sending side and **up** the stack on the receiving side.

| Layer | Name | PDU (unit of data) | Plain-English job |
|-------|------|--------------------|-------------------|
| 7 | Application | Data | The protocols your apps actually use (HTTP, email, DNS) |
| 6 | Presentation | Data | Formatting, translation, compression, encryption of data |
| 5 | Session | Data | Establishes and manages the "conversation" between two devices |
| 4 | Transport | Segment/Datagram | End-to-end delivery; reliability (TCP) or speed (UDP) |
| 3 | Network | Packet | Addressing (IP) and choosing the route across networks |
| 2 | Data Link | Frame | Frames bits so directly-connected devices can talk; MAC addresses |
| 1 | Physical | Bits | Moving raw 1s and 0s over the wire/air |

### Simple Explanation of Each Layer (bottom-up)

- **Layer 1 — Physical:** Deals with the raw physical medium — copper, fiber, radio waves. Decides how a 0 or 1 is represented (voltage, light pulse, radio signal), bit timing, connectors.
- **Layer 2 — Data Link:** Takes the raw bit stream and groups it into **frames**, adds error detection (CRC) and MAC addresses so two devices on the same link can exchange data reliably (Ethernet, Wi-Fi).
- **Layer 3 — Network:** Handles **logical addressing (IP)** and **routing** — deciding which path a packet takes through the mesh of routers to reach a destination on another network.
- **Layer 4 — Transport:** Provides **end-to-end** delivery between the source and destination processes — **TCP** (reliable, ordered, connection-oriented) or **UDP** (fast, connectionless).
- **Layer 5 — Session:** Sets up, manages, and tears down the dialog/session between two applications.
- **Layer 6 — Presentation:** Translates data formats, compresses, and encrypts data so the two ends can understand each other (e.g., TLS encryption, JPEG/MPEG conversions).
- **Layer 7 — Application:** The protocols the user-facing applications use directly — **HTTP** (web), SMTP/IMAP (email), DNS (name resolution).

> [!tip] Note for the TCP/IP model
> The TCP/IP model used on the real Internet merges these into 4 layers: **Application** (OSI 7+6+5), **Transport** (OSI 4), **Network** (OSI 3), **Link** (OSI 2+1).

---

## Exam Q&A [1, prob. 16]

> **Q:** Which of the layers in the reference model handles: (a) dividing the transmitted bit stream into frames; (b) determining which route through the subnet to use.
> **A:**
> - (a) **Layer 2 — Data Link Layer** (frames bits; PDU is the *frame*)
> - (b) **Layer 3 — Network Layer** (routing algorithms decide the source-to-destination path; PDU is the *packet*)

---

## Mapping the Layers to Your Home Internet (Flow)

Scenario: you open your browser at home and load a website over a **Flow** cable/fiber connection.

- **Layer 7 (Application):** Your browser sends an **HTTP** request for the webpage.
- **Layer 4 (Transport):** **TCP** creates the connection, numbers the segments, and makes sure the page arrives complete and in order.
- **Layer 3 (Network):** **IP** puts source/destination addresses on the packets. Your home router consults its routing table and sends them toward Flow's network — where they travel through Flow's regional headend (Kingston, e.g., Carlton Crescent), possibly out Jamaica via undersea cables (CWiLink, Fibralink, ALBA-1) to a Tier-1 backbone, or locally via **IXP-JA** if the site is hosted in Jamaica.
- **Layer 2 (Data Link):** The **Wi-Fi** or **Ethernet** link between your laptop and your router, then the **cable/fiber link** from your Flow gateway to the pole and headend. Everything here is in **frames** using MAC addresses.
- **Layer 1 (Physical):** The actual radio waves (Wi-Fi), the copper coaxial cable from Flow, or fiber optics carrying light pulses — the physical bits.Good question — the confusion usually comes from the fact that there are **two different "firsts"**: it depends whether you're looking at the **sending side** or the **receiving side**. Your note already has the key line on this (line 44):

> Layers are numbered **bottom-up**: data flows **down** the stack on the sending side and **up** the stack on the receiving side.

## Sending side (your browser loading a page)

On the sender, the **highest layer goes first** — the protocol stack is built top-down through **encapsulation** (each layer adds its header, line 23-24):

1. **HTTP** (Layer 7) — the browser creates the request
2. **TCP** (Layer 4) — adds its header, chops data into segments
3. **IP** (Layer 3) — adds source/destination addresses → packet
4. **Ethernet/Wi-Fi** (Layer 2) — wraps it in a frame with MAC addresses
5. **Physical** (Layer 1) — actually transmits the bits

So: **HTTP happens first, then TCP, then IP, then the link protocol, and the physical layer transmits last.**

## Receiving side (the server)

On the receiver it's exactly reversed — **the lowest layer goes first**, working up through **decapsulation**:

1. Physical bits arrive (Layer 1)
2. The link layer strips the frame header (Layer 2)
3. IP strips the packet header, routes it onward (Layer 3)
4. TCP reassembles and checks the segments (Layer 4)
5. Finally the application/HTTP sees the complete request (Layer 7)

## Why it feels confusing

- You'll often see layers listed **bottom-up** (1 → 7: Physical, Data Link, Network...), as in the table on line 46-54. That's just the standard way of *drawing* the model.
- But **how the data actually flows** is the opposite: **7 → 1 on the way out, 1 → 7 on the way in**.
- Your note's Flow example (lines 84-88) is exactly the sender's ordering: HTTP → TCP → IP → Wi-Fi/Ethernet → physical wire.

A quick memory hook: **"send down, receive up."** If a question asks "what order do protocols run in?", always clarify which end of the connection you're at.

Want me to add a small "Which protocol happens first?" Q&A box to the note so this is captured for revision?

| OSI Layer | In your Flow home setup |
|-----------|-------------------------|
| 7 Application | Browser using HTTP/HTTPS |
| 4 Transport | TCP — reliable page loading |
| 3 Network | IP addressing; router → Flow network → IXP-JA / undersea cables → destination |
| 2 Data Link | Wi-Fi (802.11) + Ethernet frames; Flow gateway ↔ headend link |
| 1 Physical | Radio waves, coaxial cable, fiber optic cable |

---

## Is Security a Reason for Layering?

**Short answer: No — security is not the *primary* reason for layering.** The primary reasons are modularity (simpler design) and interoperability (flexibility to swap implementations). Layering on its own does not provide security; that is done by specific security mechanisms (e.g., TLS at the Transport/Presentation layer, IPsec at the Network layer, WPA2/WPA3 at the Data Link layer).

**However, layering gives two related *secondary* benefits:**

1. **Fault isolation (robustness):** "If one layer fails, the others can still work" is a real benefit of modular design. Examples:
   - If the **Application layer fails** (e.g., DNS or an app bug), the underlying link, network, and transport layers keep running — your connection stays up even if one service breaks.
   - If one protocol at a layer has a bug, it can be patched or replaced without rewriting the whole stack.
   - *Caveat:* this is not total. A **Layer 1 (physical) failure** — a cut cable or dead Wi-Fi radio — takes down *everything* above it, because every higher layer depends on physical transmission.

2. **Security can be added per-layer, independently:** Because layers are modular, you can insert security (encryption, authentication) at whichever layer fits the threat model without redesigning the stack — TLS for web traffic, Wi-Fi encryption for the link, etc. A layered design also lets firewalls and IDS systems inspect traffic at different layers.

> [!warning] Exam wording
> If asked "is security a reason for layering?", the safe exam answer is: **no — the reasons are modularity and interoperability; layering supports security only indirectly (independent per-layer security mechanisms and fault isolation), and it adds overhead instead of guaranteeing protection.**

---

## Related

- [[COMP2190 CHAPTER 1]] — network fundamentals, delays, packet switching
- [[COMP2190 – Net-Centric Computing|Course Home]]![[Tutorial1.pdf]]