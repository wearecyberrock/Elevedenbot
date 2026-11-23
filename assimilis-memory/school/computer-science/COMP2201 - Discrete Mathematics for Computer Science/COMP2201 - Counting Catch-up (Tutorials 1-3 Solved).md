---
type: note
course: COMP2201
topic: counting
tags:
  - math
  - discrete-mathematics
  - counting
  - tutorial-solutions
created: 2026-09-16
---

# COMP2201 – Counting Catch-up: Foundations + Tutorials 1, 2 & 3 Solved

> **Why this note exists:** you missed Tutorials 1 and 2 and were worried about the maths foundation (sets, reasoning, counting). All three tutorials so far are about **one topic — Counting** — so you can catch up fast. This note gives you (1) the 30-minute foundation primer, (2) full solutions to all three tutorials, and (3) a plan to get back on track.

Course: [[COMP2201]]. Tutorial sheets: [[tutorials]].

---

## Part 1 – The Foundation Primer (read this first, ~30 min)

Everything in Tutorials 1–3 runs on ~8 tools. Learn these and most questions become pattern-matching.

### 1. Sets — the language

A **set** is a collection of distinct objects, written $\{...\}$, e.g. $A = \{2,3,5,7\}$.

| Operation | Meaning | Example |
| --- | --- | --- |
| $A \cup B$ | union: in $A$ **or** $B$ | $\{1,2\} \cup \{2,3\} = \{1,2,3\}$ |
| $A \cap B$ | intersection: in $A$ **and** $B$ | $\{1,2\} \cap \{2,3\} = \{2\}$ |
| $\neg A$ / $\bar{A}$ | complement: **not** in $A$ | among 8-bit strings, $\bar{A}$ = strings "not in $A$" |
| $\|A\|$ | cardinality: **number of elements** | $\|\{2,3,5,7\}\| = 4$ |

Counting is really just "how big is this set?" — and inclusion–exclusion (Section 6) is about sizes of unions/intersections. Probability only needs one idea from counting: if all outcomes are equally likely, $P(\text{event}) = \dfrac{\text{favourable outcomes}}{\text{total outcomes}}$. So *counting is the engine of probability too* — you'll see it in later tutorials.

### 2. The Product Rule (the single most-used tool)

If a task can be done in $k$ stages, with $n_1$ choices for stage 1, $n_2$ for stage 2, ..., then the total number of ways is:

$$n_1 \times n_2 \times \cdots \times n_k$$

> Example: 3 shirts × 2 trousers = 6 outfits. That's it.

### 3. The Sum Rule

If alternatives are **disjoint** (can't happen together), add them. Example: "even OR less than 400" questions split into cases and add.

### 4. Factorials

$$n! = n \times (n-1) \times \cdots \times 2 \times 1, \quad 0! = 1$$

$5! = 120$, $4! = 24$, $6! = 720$.

### 5. Permutations vs Combinations (the big fork in the road)

Ask one question: **does the order of the chosen items matter?**

| | Order matters → **Permutation** | Order doesn't matter → **Combination** |
| --- | --- | --- |
| Choose $r$ from $n$ | $P(n,r) = \dfrac{n!}{(n-r)!}$ | $C(n,r) = \dfrac{n!}{r!(n-r)!}$ |
| Example | arranging 3 people in 3 seats: $3! = 6$ | choosing a 3-person committee: $C(3,3) = 1$… if $n=3$; generally $C(n,r)$ |
| $C(n,r)$ alt. | | also written $nCr$, $\binom{n}{r}$ |

Key identities: $C(n,r) = C(n, n-r)$, and ordering all $n$ distinct objects: $n!$.

**Circular arrangements:** $n$ objects around a circle: $(n-1)!$ (fix one person to break the rotation).

**Multiset permutations** (letters with repeats, e.g. RADAR): $\dfrac{n!}{n_1!\,n_2!\,\cdots}$ where $n_i$ are the counts of repeated letters.

### 6. Inclusion–Exclusion (for "or" questions with overlap)

$\qquad |A \cup B| = |A| + |B| - |A \cap B|$

$\qquad |A \cup B \cup C| = |A| + |B| + |C| - |A \cap B| - |A \cap C| - |B \cap C| + |A \cap B \cap C|$

Intuition: add the sizes, subtract what you counted twice, add back what you subtracted too much.

**Complement trick:** "number of strings **that do NOT** contain X" $=$ (total strings) $-$ (strings that DO contain X).

### 7. The Pigeonhole Principle (the "reasoning" tool)

If $n$ items go into $m$ boxes, some box has **at least** $\lceil \frac{n}{m} \rceil$ items.

> Example: 26 paydays into 12 months → some month has $\lceil 26/12 \rceil = 3$ paydays. (Tutorial 3 Q2 uses exactly this.)

### 8. Stars and Bars (identical items into boxes)

The number of non-negative integer solutions of $x_1 + x_2 + \cdots + x_k = n$ is:

$$C(n + k - 1,\; k - 1)$$

> Example: solutions of $x_1+x_2+x_3 = 15$: $C(15+3-1, 3-1) = C(17,2) = 136$.

### 9. Tree Diagrams

Draw branches for each stage; the number of **leaves** = total outcomes. Divide by $r!$ when order doesn't matter (each combination is counted $r!$ times down the tree).

---

## Part 2 – Tutorial 1: Review of Counting (SOLVED)

> These are the questions you missed. Read the approach line, attempt it, then check.

### Q1 – Bus lines

**A → B has 4 lines, B → C has 3 lines.**

- **(a)** A→C via B: **$4 \times 3 = 12$** (product rule: pick A→B line, then B→C line).
- **(b)** Round trip A→B→C→B→A: **$4 \times 3 \times 3 \times 4 = 144$** (there and back: A→B: 4, B→C: 3, C→B: 3, B→A: 4).
- **(c)** Round trip, no bus line used twice: on return you can't reuse the two lines already taken: **$4 \times 3 \times 2 \times 3 = 72$** (A→B: 4, B→C: 3, C→B: 3−1=2, B→A: 4−1=3).

### Q2 – Three-digit numbers from {2,3,5,6,7,9}, no repetition

- **(a)** Total: **$6 \times 5 \times 4 = 120$** (hundreds: 6 choices, tens: 5, units: 4).
- **(b)** Less than 400: hundreds digit must be 2 or 3 → **$2 \times 5 \times 4 = 40$**.
- **(c)** Even: units digit must be 2 or 6 → **$2 \times 5 \times 4 = 40$** (units: 2 choices, then hundreds: 5, tens: 4).

### Q3 – Seven people

- **(a)** In a row: **$7! = 5040$**.
- **(b)** Around a circular table: **(7−1)! = $6! = 720$** (fix one person first).

### Q4 – Distinct permutations of the letters

- **(a)** RADAR (5 letters, R×2, A×2): **$\dfrac{5!}{2!\,2!} = 30$**.
- **(b)** UNUSUAL (7 letters, U×3): **$\dfrac{7!}{3!} = 840$**.

### Q5 – Books grouped by subject

4 math, 3 history, 3 chemistry, 2 sociology — all together by subject:

**$4! \times 4! \times 3! \times 3! \times 2! = 24 \times 24 \times 6 \times 6 \times 2 = 41,472$**

(Order the 4 subject-blocks: 4!; order books within each block.)

### Q6 – Marbles: 6 white, 5 red, draw 4

- **(a)** Any colour: **$C(11,4) = 330$**.
- **(b)** 2 white and 2 red: **$C(6,2) \times C(5,2) = 15 \times 10 = 150$**.
- **(c)** All the same colour: **$C(6,4) + C(5,4) = 15 + 5 = 20$** (sum rule: all white OR all red).

### Q7 – Committees of 5 with a given chairperson from 12

The chairperson is fixed; choose the other 4 from the remaining 11: **$C(11,4) = 330$**.

### Q8 – 9 students into teams of 4, 3, 2 (labelled teams)

**$C(9,4) \times C(5,3) \times C(2,2) = 126 \times 10 \times 1 = 1,260$** — equivalently **$\dfrac{9!}{4!\,3!\,2!} = 1,260$**.

### Q9 – 12 students, 4 different tests, 3 per test

The tests are **distinct** (labelled groups):

**$\dfrac{12!}{3!\,3!\,3!\,3!} = C(12,3)\,C(9,3)\,C(6,3)\,C(3,3) = 369,600$**

### Q10 – 12 students into 4 teams of 3 (teams NOT labelled)

Like Q9 but the four teams are interchangeable, so divide by 4!:

**$\dfrac{12!}{3!\,3!\,3!\,3!\,4!} = \dfrac{369,600}{4!} = 15,400$**

---

## Part 3 – Tutorial 2: Assessed Tutorial (SAMPLE) SOLVED

> **This is the format of the real assessed tutorial — remember the rules:**
> *"Show **only the formula with values inserted**"* — e.g. `4×3×2`, `6C2`, `10C5·12C3·4C2`, `5!/(3!2!)`. You earn marks for the formula, not the arithmetic. Practice writing answers like the ones in bold below.

### Q1 – Digits {4,3,5,7,8,9}, no repetition, 3-digit numbers

- **(a)** Total: **$6 \times 5 \times 4$** $= 120$
- **(b)** Even (units = 4 or 8): **$2 \times 5 \times 4$** $= 40$
- **(c)** Less than 400 (hundreds = 3 only): **$1 \times 5 \times 4$** $= 20$

### Q2 – Strings from letters

- **(a)** Ordering FIRST (5 distinct letters): **$5!$** $= 120$
- **(b)** ELEVEN, starting E and ending N: fix E at front, N at back; remaining E, L, V, E (E repeats): **$4!/2!$** $= 12$

### Q3 – Books (5 art, 3 math, 2 CS — all distinct)

- **(a)** Any arrangement (10 books): **$10!$** $= 3,628,800$
- **(b)** Grouped by discipline: **$3! \times 5! \times 3! \times 2!$** $= 8,640$
- **(c)** 6 history, 9 classics, 7 law, 4 education — pick 3 books, one per subject:
  **$6 \cdot 9 \cdot 7 + 6 \cdot 9 \cdot 4 + 6 \cdot 7 \cdot 4 + 9 \cdot 7 \cdot 4$** $= 1,014$
  (sum rule: pick which 3 of the 4 subjects are involved first, then multiply).

### Q4 – Groups and balls

- **(a)** Teams of 4, 2, 2 from 8 persons: **$8C4 \times 4C2 \times 2C2$** $= 70 \times 6 \times 1 = 420$
- **(b)** 20 distinct balls, draw 5, replace, draw 5 again: **(20C5)²** $= 15504^2 = 240,374,016$
- **(c)** Draw 5, then 5 more **without** replacement: **$20C5 \times 15C5$** $= 15504 \times 3003 = 46,558,512$

### Q5 – Routes, bit strings, outfits

- **(a)** 10 roads × 5 roads: **$10 \times 5$** $= 50$
- **(b)** 8-bit strings with 2nd **or** 4th bit = 1 (inclusion–exclusion):
  **$2^7 + 2^7 - 2^6$** $= 128 + 128 - 64 = 192$
- **(c)** 8 shoes × 4 pants × 5 shirts: **$8 \times 4 \times 5$** $= 160$

### Q6 – Permutations

- **(a)** Permutations of A, B, C, D: **$4!$** $= 24$
- **(b)** 5-permutations of 11 objects: **$11P5 = 11 \times 10 \times 9 \times 8 \times 7$** $= 55,440$
- **(c)** Length-3 strings from ABCDE with repetition: **$5^3$** $= 125$
- **(d)** Length-3 strings without A, no repetition (letters B,C,D,E): **$4 \times 3 \times 2$** $= 24$

### Q7 – CDs, cards, equations

- **(a)** 100 CDs, 5 defective; select 4 with **more defective than good** (3 bad + 1 good, or 4 bad):
  **$5C3 \times 95C1 + 5C4$** $= 10 \times 95 + 5 = 955$
- **(b)** 6-card hands, 3 cards of one suit + 3 of another:
  **$4C2 \times 13C3 \times 13C3$** $= 6 \times 286 \times 286 = 490,776$
- **(c)** Non-negative integer solutions of $x_1 + x_2 + x_3 = 15$ (stars and bars):
  **$15+3-1C_{3-1} = 17C2$** $= 136$

### Q8 – Balls, coins, book categories

- **(a)** 10 green, 10 blue, 10 red; pick 10 with **exactly one green**: green is forced (1 way), then 9 balls from blue/red with repetition: **$1 \times {9+2-1}C_{2-1} = {10}C1$** $= 10$
- **(b)** Coin flipped 10 times, head on 5th toss: 5th toss fixed, other 9 free: **$2^9$** $= 512$
- **(c)** Select any 6 books from 6 categories (repetition allowed): **${6+6-1}C_{6-1} = 11C5$** $= 462$

### Q9 – Officers from {Alan, Beth, Carr, David, Essy, Fran}

Chair, secretary, treasurer are **distinct roles → order matters → P(n,r)**.

- **(a)** Exclude Carr (5 people left, 3 roles): **$5P3 = 5 \times 4 \times 3$** $= 60$
- **(b)** Neither Beth nor Fran (4 people left): **$4P3 = 4 \times 3 \times 2$** $= 24$

### Q10 – Committees

- **(a)** Committee of 4 from 12: **$12C4$** $= 495$
- **(b)** 6 men + 7 women, committee of 5: **$13C5$** $= 1,287$
- **(c)** Committee of 4 with **at most one man** (0 men, or 1 man + 3 women):
  **$7C4 + 6C1 \times 7C3$** $= 35 + 210 = 245$
- **(d)** 10 Democrats, 12 Republicans, 4 Independents — pick 4 D, 3 R, 2 I:
  **$10C4 \times 12C3 \times 4C2$** $= 210 \times 220 \times 6 = 277,200$

---

## Part 4 – Tutorial 3: Basics of Counting Pt 1 (SOLVED) ← submit this one

### Q1 – Phone numbers for a country of 9 million

**Answer: 7 digits (with standard assumptions), 8 if you want headroom.**

Approach: this is the product rule + worst-case reasoning — you need **at least 9,000,000 distinct numbers**.

With $n$ digits where the **first digit cannot be 0** (standard telephone convention), the number of distinct numbers is:

$$9 \times 10^{n-1}$$

We need $9 \times 10^{n-1} \ge 9{,}000{,}000$, i.e. $10^{n-1} \ge 10^6$, so $n \ge 7$.

- $n = 6$: $9 \times 10^5 = 900{,}000$ — way too few.
- $n = 7$: $9 \times 10^6 = 9{,}000{,}000$ — exactly enough.

**Assumptions to state:**
- Each person needs at least one distinct phone number (no sharing, no extra numbers for businesses/faxes/modems).
- Numbers must not begin with 0 (and you could add "not with 1" — then you'd need 8 digits: $n=8$ gives $9 \times 10^7 = 90$ million).
- **Justification:** by the pigeonhole principle, if there were fewer numbers than people, two people would have to share a number; the product rule gives exactly how many numbers $n$ digits produce.

**Discussion:** in practice you'd choose 8–10 digits to leave room for population growth, businesses, area codes, special services (emergency, operator), because 7 digits gives **zero spare capacity**.

### Q2 – Biweekly paycheques

**Claim: every month cannot contain ≤2 paycheques for a whole year, so some month gets 3.**

- Getting paid "every other week" = every 14 days = **26 paydays per 52-week year**.
- There are **12 months**.
- Pigeonhole principle: 26 paydays distributed into 12 months → some month has at least $\lceil 26/12 \rceil = 3$ paydays.
- ✱ *Tightening:* 26 > 2 × 12 = 24, so if every month had at most 2 paycheques there would be at most 24 — contradiction. Hence some month has at least 3 paycheques. □

*(State the assumption: paydays are evenly spaced every 2 weeks throughout the year.)*

### Q3 – Bit strings of length 7 with no five consecutive 1s

**Answer: $120$.**

Step 1 — total strings of length 7: $2^7 = 128$.

Step 2 — name the "bad" sets by where the run of five 1s starts (positions 1–3):

- $A_1$: positions 1–5 are 1s → $2^2 = 4$ strings (last 2 bits free)
- $A_2$: positions 2–6 are 1s → $4$
- $A_3$: positions 3–7 are 1s → $4$

Step 3 — overlaps (two runs overlap into longer runs):

- $A_1 \cap A_2$: positions 1–6 are 1s → 2 strings
- $A_2 \cap A_3$: positions 2–7 are 1s → 2 strings
- $A_1 \cap A_3$: positions 1–5 **and** 3–7 are 1s → positions 1–7 all 1 → **1** string ($1111111$)
- $A_1 \cap A_2 \cap A_3$: the all-1s string → 1

Step 4 — inclusion–exclusion for the bad strings:

$$|A_1 \cup A_2 \cup A_3| = 4 + 4 + 4 - 2 - 1 - 2 + 1 = 8$$

Step 5 — complement (strings with **no** run of five 1s):

$$128 - 8 = 120$$

*Checkable by brute force: the 8 bad strings are 1111100, 1111101, 1111110, 1111111, 0111110, 0111111, 0011111, 1011111.*

### Q4 – Length-9 bit strings: begin with 00, OR have eight consecutive 0s, OR end in 1

**Answer: $322$.**

Define the three sets over all $2^9 = 512$ strings:

- $A$: begins with 00 → $2^7 = 128$
- $B$: has eight consecutive 0s → runs at positions 1–8 or 2–9: $2 + 2 = 4$ (the string $000000000$ is in both)
- $C$: ends with 1 → $2^8 = 256$

Intersections:

- $A \cap C$: begins 00 and ends 1 → 6 middle bits free → $2^6 = 64$
- $A \cap B$: begins 00 and has 8 consecutive 0s → $000000000$, $000000001$ → **2**
- $B \cap C$: eight consecutive 0s and ends in 1 → run must be positions 1–8, bit 9 = 1 → $000000001$ → **1**
- $A \cap B \cap C$: all three → $000000001$ → **1**

Inclusion–exclusion:

$$|A \cup B \cup C| = 128 + 4 + 256 - 64 - 2 - 1 + 1 = 322$$

### Q5 – Tree diagram: 3-combinations of 6 objects

**Answer: $C(6,3) = 20$.** *(The sheet's "(selecting all 6 objects)" looks like a typo — it means selecting 3 of the 6. If it literally meant "all 6 of 6", the answer would be 1.)*

Tree-diagram reasoning:

- Level 1: choose the 1st object → 6 branches.
- Level 2: choose the 2nd → 5 branches each.
- Level 3: choose the 3rd → 4 branches each.
- Leaves: $6 \times 5 \times 4 = 120$ **ordered** triples.
- But each 3-element set appears in $3! = 6$ orders down the tree, so:

$$\frac{6 \times 5 \times 4}{3!} = 20$$

### Q6 – Python: `fib_val(n)`

Return the $n$-th Fibonacci value ($F_0 = 0$, $F_1 = 1$, matching the `print_fib` series: 0, 1, 1, 2, 3, 5, ...). Iterative version (O(n) time, O(1) memory):

```python
def fib_val(n):
    """Return the n-th value of the Fibonacci sequence (F_0 = 0, F_1 = 1)."""
    a, b = 0, 1          # a = F_0, b = F_1
    for _ in range(n):
        a, b = b, a + b  # slide the window forward
    return a
```

Recursive version (matches the *definition* but is exponential — fine for small n, bad for large n):

```python
def fib_val(n):
    if n <= 1:
        return n
    return fib_val(n - 1) + fib_val(n - 2)
```

> Note: if the marker expects $F_1 = 1, F_2 = 1$, the same code works — the loop runs `n` steps either way to reach the $n$-th value. State your convention in a comment.

### Q7 – Java: `lexic_less(x, y)`

Compare strings character-by-character (dictionary order):

```java
public static boolean lexic_less(String x, String y) {
    int n = Math.min(x.length(), y.length());
    for (int i = 0; i < n; i++) {
        if (x.charAt(i) != y.charAt(i)) {
            return x.charAt(i) < y.charAt(i);   // first differing char decides
        }
    }
    return x.length() < y.length();             // one string is a prefix of the other
}
```

The one-liner equivalent (what the method ultimately boils down to):

```java
public static boolean lexic_less(String x, String y) {
    return x.compareTo(y) < 0;
}
```

---

## Part 5 – Your Action Plan (the "fix this problem" part)

1. **Today (30–45 min):** Read Part 1, then try Tutorial 3 (Part 4) yourself — cover the answers, write attempts, then check. That gets you submitted on time.
2. **This week (2 × 1 hour):** Do Tutorial 1 (Part 2) question by question. Then do Tutorial 2 (Part 3) in **exam conditions**: 1 hour, formula-only answers, no notes. Tutorial 2 is literally a *sample* of the real **assessed** tutorial — this practice is the highest-value thing you can do.
3. **Mechanic to internalise — the 3-question checklist for any counting problem:**
   - Order matters or not? → permutation or combination.
   - Independent stages or disjoint cases? → product rule or sum rule.
   - "At least / or / not" → pigeonhole, inclusion–exclusion, or complement trick.
4. **Probability bridge:** don't panic about "probability" — this module builds it on counting: $P = \text{favourable}/\text{total}$. Master the counting above and probability will be a notation change, not a new subject.
5. **Use support:** go to the tutorial with specific questions, email the lecturer, and bring this note with you. Showing up with attempted solutions (even wrong ones) is the fastest way to clear things up.

## Revision drill (30 problems → the fast way to rebuild the foundation)

Do these cold in 20 minutes; anything you can't do instantly, re-read the matching Part 1 section:

- $5!$, $6!$, $0!$
- $P(7,3)$, $C(7,3)$, $C(10,4)$, $11P5$, $12C5$
- $9 \times 10^5$, $2^{10}$, $5^3$
- Circular arrangements of 6 people
- Permutations of AABBC
- Number of 4-person committees from 10
- Solutions of $x_1 + x_2 + x_3 + x_4 = 10$ (non-negative)
- $\lceil 26/12 \rceil$, $\lceil 30/7 \rceil$
- $|A \cup B|$ when $|A| = 10$, $|B| = 8$, $|A \cap B| = 3$