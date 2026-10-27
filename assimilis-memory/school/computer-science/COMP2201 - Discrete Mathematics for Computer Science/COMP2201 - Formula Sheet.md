---
type: formula-sheet
course: COMP2201
topic: Discrete Mathematics & Counting
tags:
  - math
  - discrete-math
  - formulas
  - exam-prep
created: 2026-09-20
---

# COMP2201 — Master Formula Sheet: Counting & Discrete Probability

> [!IMPORTANT]
> **Exam Tip (UWI Format)**: On assessed tutorials and exams, you are only required to write the **formula with values substituted** (e.g., $\binom{10}{3}$, $5! \times 3! \times 2!$, or $\binom{15+6-1}{15}$). You do **not** earn marks for calculating the massive decimal answer unless asked.

---

## 1. The Core 4 Counting Decision Matrix

Before touching any numbers, ask two questions:
1. **Does order matter?** (Line-up, passwords, positions $\to$ YES. Committee, team, hand of cards $\to$ NO).
2. **Is repetition allowed?** (Can the same item/digit/letter be used again?)

| | **Order Matters (Sequences)** | **Order Does NOT Matter (Sets / Groups)** |
|---|---|---|
| **No Repetition** | **Permutations**: $P(n, r) = \dfrac{n!}{(n-r)!}$ | **Combinations**: $C(n, r) = \binom{n}{r} = \dfrac{n!}{r!(n-r)!}$ |
| **Repetition Allowed** | **Power / Product Rule**: $n^r$ | **Stars & Bars (Multisets)**: $\binom{n+r-1}{r} = \binom{n+r-1}{n-1}$ |

---

## 2. Permutations & Ordering

* **Arranging $n$ distinct items in a line**:
  $$n! = n \times (n-1) \times \dots \times 2 \times 1$$
  *(Special case: $0! = 1$)*

* **Permutations of $r$ items chosen from $n$ distinct items**:
  $$P(n, r) = \frac{n!}{(n-r)!} = n(n-1)\dots(n-r+1)$$

* **Permutations with Identical / Repeated Items (Anagram Rule)**:
  If you have $n$ total items where $n_1$ are identical of type 1, $n_2$ identical of type 2, etc.:
  $$\frac{n!}{n_1! \times n_2! \times \dots \times n_k!}$$
  *Example (`SALESPERSONS` — 12 letters, 4 S's, 2 E's)*: $\dfrac{12!}{4! \times 2!}$

* **Circular Permutations**:
  Arranging $n$ distinct people in a circle (where rotations are identical):
  $$(n-1)!$$

---

## 3. Combinations (Unordered Selection)

* **Choosing $r$ items from $n$ distinct items**:
  $$\binom{n}{r} = C(n, r) = \frac{n!}{r!(n-r)!}$$

* **Key Identities**:
  * **Symmetry**: $\binom{n}{r} = \binom{n}{n-r}$ (e.g., choosing 3 to keep is the same as choosing $n-3$ to leave out).
  * **Boundary Cases**: $\binom{n}{0} = 1, \quad \binom{n}{1} = n, \quad \binom{n}{n} = 1$.
  * **Pascal's Identity**: $\binom{n}{r} = \binom{n-1}{r-1} + \binom{n-1}{r}$.
  * **Sum of All Subsets**: $\sum_{r=0}^{n} \binom{n}{r} = 2^n$.

---

## 4. Combinations with Repetition (Stars and Bars)

Used when choosing $r$ identical objects from $n$ categories, or distributing $r$ identical items into $n$ distinct containers.

$$\binom{r + n - 1}{r} \quad \text{or equivalently} \quad \binom{r + n - 1}{n - 1}$$

* **Memory Anchor**:
  * $r$ = number of items to distribute (**stars** $\star$)
  * $n$ = number of bins / categories
  * $n-1$ = number of dividers (**bars** $|$)

* **Integer Solutions to Equations**:
  $$x_1 + x_2 + \dots + x_n = r$$
  * If $x_i \ge 0$ (non-negative): $\displaystyle \binom{r + n - 1}{n - 1}$
  * If $x_i \ge 1$ (strictly positive, $x_i > 0$): $\displaystyle \binom{r - 1}{n - 1}$
  * If lower bounds exist ($x_1 \ge c_1, x_2 \ge c_2, \dots$):
    1. Subtract requirements from total: $r' = r - \sum c_i$
    2. Solve $y_1 + \dots + y_n = r'$ with $y_i \ge 0$:
       $$\binom{r' + n - 1}{n - 1}$$

---

## 5. Substring & Adjacency ("Glue" Method)

* **Items must be consecutive / together**:
  * Treat the grouped items as **one single super-item**.
  * Count total items (including super-item) and multiply by internal permutations of the grouped items.
  * *Example*: `ABCDE` where `AE` must appear together as substring:
    Objects = `{[AE], B, C, D}` $\to 4!$.
  * *Example*: `SALESPERSONS` where four `S`'s must be consecutive:
    Super-item = `[SSSS]`. Remaining = 8 letters (`A, L, E, P, E, R, O, N`).
    Total objects = 9. Letter `E` repeats twice $\to \dfrac{9!}{2!}$.

---

## 6. Principle of Inclusion-Exclusion (PIE)

Used when counting elements in unions of sets (the "OR" rule with overlap).

* **Two Sets**:
  $$|A \cup B| = |A| + |B| - |A \cap B|$$

* **Three Sets**:
  $$|A \cup B \cup C| = |A| + |B| + |C| - (|A \cap B| + |A \cap C| + |B \cap C|) + |A \cap B \cap C|$$

* **Neither $A$ nor $B$ (De Morgan's)**:
  $$|\overline{A} \cap \overline{B}| = |U| - |A \cup B| = |U| - (|A| + |B| - |A \cap B|)$$

---

## 7. The Complement Rule ("At Least One")

Whenever you see **"at least one"**, avoid adding up multiple positive cases. Use the complement:

$$N(\text{At least one}) = N(\text{Total possible}) - N(\text{Zero / None})$$

* *Example*: From 50 microprocessors (4 defective, 46 good), select 4 containing at least one defective:
  $$\binom{50}{4} - \binom{46}{4}$$

---

## 8. The Pigeonhole Principle (PHP)

* **Basic Form**: If $k+1$ or more objects are placed into $k$ boxes, then at least one box must contain 2 or more objects.
* **Generalized Form**: If $N$ objects are placed into $k$ boxes, at least one box contains at least:
  $$\left\lceil \frac{N}{k} \right\rceil \text{ objects}$$
  *(where $\lceil \cdot \rceil$ is the ceiling function, rounding up).*

---

## 9. Discrete Probability (Lecture 4a)

* **Basic Definition (Equally Likely Outcomes)**:
  $$P(E) = \frac{|E|}{|S|} = \frac{\text{Number of favourable outcomes}}{\text{Total number of outcomes in sample space}}$$

* **Complement Rule**:
  $$P(\overline{E}) = 1 - P(E)$$

* **Union Rule (Addition Rule)**:
  $$P(A \cup B) = P(A) + P(B) - P(A \cap B)$$
  *If mutually exclusive ($A \cap B = \emptyset$)*: $P(A \cup B) = P(A) + P(B)$

* **Conditional Probability**:
  $$P(A \mid B) = \frac{P(A \cap B)}{P(B)} \quad (\text{provided } P(B) > 0)$$

* **Independent Events**:
  Events $A$ and $B$ are independent **if and only if**:
  $$P(A \cap B) = P(A) \times P(B)$$
  *(Equivalently: $P(A \mid B) = P(A)$)*

* **Bayes' Theorem**:
  $$P(A \mid B) = \frac{P(B \mid A) \cdot P(A)}{P(B)}$$
