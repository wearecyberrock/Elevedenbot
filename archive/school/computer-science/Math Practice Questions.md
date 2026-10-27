---
type: practice
topic: Bridging Math Questions
tags: [math, practice, algebra, probability, calculus, matrices, logs]
created: 2026-09-20
---

# Math Practice Questions — Bridging All Topics

> These questions are designed so each one connects to the next. Work through them in order. Answers are folded below each question — try it yourself first, then check.
> 
> Return to [[Math Foundations - The Complete Story]] if a topic feels shaky.

---

## Level 1 — Algebra & Percentages

> **Q1.** Solve for $x$: $\quad 3(x + 4) = 27$

<details>
<summary>Show Answer</summary>

Expand the bracket: $3x + 12 = 27$  
Subtract 12 both sides: $3x = 15$  
Divide both sides by 3: $x = 5$

</details>

---

> **Q2.** A phone was discounted by 25% and now costs \$135. What was the original price?

<details>
<summary>Show Answer</summary>

After a 25% discount, the remaining price is 75% of original:
$$\text{Original} \times 0.75 = 135$$
$$\text{Original} = \frac{135}{0.75} = \mathbf{\$180}$$

Trap: don't add 25% to \$135. That's wrong because the 25% was taken off the original, not \$135.

</details>

---

> **Q3.** If a server's load increases by 20% on Monday, then increases another 15% on Tuesday, what is the total percentage increase from the original Sunday load?

<details>
<summary>Show Answer</summary>

After Monday: $\times 1.20$  
After Tuesday: $\times 1.15$  
Combined: $1.20 \times 1.15 = 1.38$  
That's a **38% total increase** — not $20 + 15 = 35\%$.

The reason percentages don't simply add: Tuesday's 15% was applied to the already-inflated Monday value.

</details>

---

## Level 2 — Indices, Surds & Logs

> **Q4.** Simplify: $\quad \dfrac{x^5 \cdot x^{-2}}{x^0 \cdot x}$

<details>
<summary>Show Answer</summary>

Numerator: $x^5 \cdot x^{-2} = x^{5 + (-2)} = x^3$  
Denominator: $x^0 \cdot x = 1 \cdot x^1 = x^1$  
Result: $x^{3-1} = \mathbf{x^2}$

</details>

---

> **Q5.** Simplify: $\quad \sqrt{72} - \sqrt{8}$

<details>
<summary>Show Answer</summary>

$\sqrt{72} = \sqrt{36 \times 2} = 6\sqrt{2}$  
$\sqrt{8} = \sqrt{4 \times 2} = 2\sqrt{2}$  
$$6\sqrt{2} - 2\sqrt{2} = \mathbf{4\sqrt{2}}$$

</details>

---

> **Q6.** Solve for $x$: $\quad \log_3(x) = 4$

<details>
<summary>Show Answer</summary>

Rewrite as the equivalent exponential:
$$3^4 = x$$
$$x = \mathbf{81}$$

</details>

---

> **Q7. (Connecting logs to indices)** Use log rules to expand: $\quad \log\!\left(\dfrac{x^3 \sqrt{y}}{z^2}\right)$

<details>
<summary>Show Answer</summary>

Apply the log rules step by step:

$$= \log(x^3) + \log(y^{1/2}) - \log(z^2)$$
$$= 3\log(x) + \frac{1}{2}\log(y) - 2\log(z)$$

This is why programmers can take the log of huge products — it converts multiplication into addition, which computers find much cheaper.

</details>

---

## Level 3 — Graphs & Straight Lines

> **Q8.** Two points on a line are $(2,\, 5)$ and $(6,\, 13)$. Find the equation of the line in the form $y = mx + c$.

<details>
<summary>Show Answer</summary>

**Step 1 — Gradient:**
$$m = \frac{13 - 5}{6 - 2} = \frac{8}{4} = 2$$

**Step 2 — y-intercept** (substitute one point into $y = 2x + c$):
$$5 = 2(2) + c \implies c = 5 - 4 = 1$$

**Answer:** $y = 2x + 1$

**Check:** At $x = 6$: $y = 2(6) + 1 = 13$ ✓

</details>

---

> **Q9. (Connecting line to area)** A computer downloads data at a constant rate of 8 MB/s. If you plot **download rate (MB/s)** on the $y$-axis and **time (seconds)** on the $x$-axis, what does the area under the graph from $t = 0$ to $t = 30$ represent, and what is it?

<details>
<summary>Show Answer</summary>

The area under a rate graph = the cumulative total.

Download rate × time = total data downloaded.

Area = height × width = $8 \times 30 = \mathbf{240 \text{ MB}}$

This is integration in action — even without formal calculus, you just found $\int_0^{30} 8 \, dt = 240$.

</details>

---

## Level 4 — Calculus

> **Q10.** Differentiate: $\quad y = 4x^3 - 6x^2 + 5x - 7$

<details>
<summary>Show Answer</summary>

Apply the power rule term by term (bring down the power, reduce it by 1):

$$\frac{dy}{dx} = 4 \cdot 3x^2 - 6 \cdot 2x + 5 \cdot 1 - 0$$
$$= \mathbf{12x^2 - 12x + 5}$$

The constant $-7$ vanishes because a flat line has zero slope.

</details>

---

> **Q11.** Find the gradient of $y = x^3 - 3x$ at the point where $x = 2$.

<details>
<summary>Show Answer</summary>

**Step 1 — Differentiate:**
$$\frac{dy}{dx} = 3x^2 - 3$$

**Step 2 — Substitute $x = 2$:**
$$\frac{dy}{dx}\bigg|_{x=2} = 3(4) - 3 = 12 - 3 = \mathbf{9}$$

The curve is climbing at a slope of 9 at that point.

</details>

---

> **Q12.** Evaluate: $\quad \displaystyle\int_1^3 (2x + 1)\, dx$

<details>
<summary>Show Answer</summary>

**Step 1 — Integrate:**
$$\int (2x + 1)\, dx = x^2 + x + C$$

**Step 2 — Apply limits $[1, 3]$:**
$$= \left[x^2 + x\right]_1^3 = (9 + 3) - (1 + 1) = 12 - 2 = \mathbf{10}$$

This is the area under the line $y = 2x + 1$ between $x = 1$ and $x = 3$.

</details>

---

## Level 5 — Matrices

> **Q13.** Multiply: $\quad \begin{pmatrix} 2 & 1 \\ 3 & 4 \end{pmatrix} \begin{pmatrix} 5 \\ 2 \end{pmatrix}$

<details>
<summary>Show Answer</summary>

Row 1 × Column: $(2 \times 5) + (1 \times 2) = 10 + 2 = 12$  
Row 2 × Column: $(3 \times 5) + (4 \times 2) = 15 + 8 = 23$

$$\mathbf{\begin{pmatrix} 12 \\ 23 \end{pmatrix}}$$

</details>

---

> **Q14.** Find $\det(A)$ for $A = \begin{pmatrix} 4 & 3 \\ 2 & 1 \end{pmatrix}$. Can this matrix be inverted?

<details>
<summary>Show Answer</summary>

$$\det(A) = (4)(1) - (3)(2) = 4 - 6 = \mathbf{-2}$$

Since $\det(A) \neq 0$, the matrix **can be inverted** ✓.  
The negative value means space was flipped/reflected — but it wasn't squashed, so information wasn't lost.

</details>

---

## Level 6 — Probability

> **Q15.** A bag has 5 red and 3 blue balls. You draw two balls without replacement. What is the probability that both are red?

<details>
<summary>Show Answer</summary>

**First draw:** $P(\text{Red}) = \frac{5}{8}$

**Second draw** (one red is gone, 7 balls remain): $P(\text{Red} \mid \text{first was Red}) = \frac{4}{7}$

**Both red (AND → multiply):**
$$P = \frac{5}{8} \times \frac{4}{7} = \frac{20}{56} = \mathbf{\frac{5}{14}}$$

</details>

---

> **Q16.** In a class of 30 students, 18 passed Maths, 15 passed English, and 10 passed both. How many passed at least one subject?

<details>
<summary>Show Answer</summary>

Apply Inclusion-Exclusion:
$$|M \cup E| = |M| + |E| - |M \cap E| = 18 + 15 - 10 = \mathbf{23}$$

</details>

---

> **Q17. (Connecting probability + logs + CS)** A password system rejects repeated characters. It uses lowercase letters (26) and digits (10) — 36 characters total. You must create a 4-character password. 
> 
> a) How many 4-character passwords exist with no repeated characters?  
> b) If an attacker tries 1000 passwords per second, approximately how many seconds would a brute-force attack take on average?  
> c) If you doubled the password length to 8 characters, roughly how many **times harder** does the search become? (Use logs to estimate.)

<details>
<summary>Show Answer</summary>

**Part a)** No repetition, order matters → Permutations:
$$P(36, 4) = 36 \times 35 \times 34 \times 33 = 1,413,720$$

**Part b)** Expected attempts = half the total (on average):
$$\text{Average attempts} = \frac{1,413,720}{2} = 706,860$$
At 1000/second: $706.86$ seconds ≈ **~12 minutes** ← Easily crackable!

**Part c)** 8-character space: $P(36, 8) = 36 \times 35 \times \cdots \times 29 \approx 1.032 \times 10^{12}$

Ratio: $\dfrac{1.032 \times 10^{12}}{1,413,720} \approx 730,000$

An 8-character password is roughly **730,000 times harder** to brute-force than a 4-character one.

This is why every extra character in your password matters exponentially — and why CS security uses logarithms to measure key strength (bits of security = $\log_2(\text{keyspace})$).

</details>

---

## Level 7 — Connecting Everything

> **Q18 (Boss Question).** 
> 
> You are profiling a server. Its response time in milliseconds follows $T(x) = x^2 - 4x + 10$ where $x$ is the number of active connections (in hundreds).
> 
> a) At $x = 2$ (200 connections), is the response time increasing or decreasing? Find $\frac{dT}{dx}$ at $x = 2$.  
> b) Find the minimum response time and at what connection level it occurs.  
> c) The probability that any given connection is "high priority" is 0.3. If 3 connections arrive simultaneously, what is the probability that at least one is high priority?

<details>
<summary>Show Answer</summary>

**Part a)** Differentiate:
$$\frac{dT}{dx} = 2x - 4$$
At $x = 2$: $\frac{dT}{dx} = 2(2) - 4 = 0$

Slope is 0 — the response time is at its minimum here, neither increasing nor decreasing.

**Part b)** Set $\frac{dT}{dx} = 0$:
$$2x - 4 = 0 \implies x = 2$$
Minimum response time: $T(2) = (2)^2 - 4(2) + 10 = 4 - 8 + 10 = \mathbf{6 \text{ ms}}$

**Part c)** At least one high priority = complement of "none high priority":
$$P(\text{none HP}) = (1 - 0.3)^3 = (0.7)^3 = 0.343$$
$$P(\text{at least one HP}) = 1 - 0.343 = \mathbf{0.657 \approx 65.7\%}$$

</details>
