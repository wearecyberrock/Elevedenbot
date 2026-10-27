---
type: foundation-guide
topic: Complete Mathematics Foundations
tags: [math, foundations, algebra, calculus, probability, matrices, indices, logs]
created: 2026-09-20
---

# Math Foundations — The Complete Story

> **How to read this**: Each Act builds on the last. Read top to bottom like a book. Every concept explains *what real problem it was invented to solve*, not just rules to memorize.
> 
> When you finish, do **[[Math Practice Questions]]** to connect everything together.

---

## Act 0 — Algebra: The Rules of the Game

### The Equal Sign is a Balance Scale

Forget "moving things to the other side." Nothing moves.

An equation is a **balance scale** — both sides weigh the same. To keep balance, whatever you do to one side, you **must** do to the other:

$$x + 5 = 12 \quad \xrightarrow{-5 \text{ both sides}} \quad x = 7$$

The $+5$ didn't move. You **cancelled** it by applying the opposite operation.

**The 4 inverse pairs you must know:**

| Operation | Its Destroyer |
|---|---|
| Addition $(+a)$ | Subtraction $(-a)$ |
| Multiplication $(\times a)$ | Division $(\div a)$ |
| Power $(x^n)$ | Root $(\sqrt[n]{x})$ |
| Exponential $(b^x)$ | Logarithm $(\log_b x)$ |

> [!TIP]
> **Stuck solving an equation?** Ask: *"What operation is wrapped around my unknown — and what destroys it?"*

---

### When to Expand vs. When to Leave It

**Expand when** you need to combine like terms or isolate an unknown trapped inside brackets.

The **Distributive Law** — like ordering food for 3 people, each wanting 1 pizza slice ($p$) and 2 sodas ($s$):

$$3(p + 2s) = 3p + 6s$$

The 3 touches **every term** inside. Not just the first one.

**The classic trap:** $(a + b)^2 \neq a^2 + b^2$

Picture a square garden of side $(a+b)$. Cut it into 4 plots:

```
      a         b
  +--------+-------+
  |        |       |
a |  a²    |  ab   |
  |        |       |
  +--------+-------+
b |  ab    |  b²   |
  +--------+-------+
```

$$\mathbf{(a+b)^2 = a^2 + 2ab + b^2}$$

Forgetting the $2ab$ middle strips means you just lost half the garden.

---

## Act 1 — Percentages, Fractions & Decimals

These are **the same thing in three different costumes**. "Percent" means *per hundred* in Latin.

$$15\% = \frac{15}{100} = 0.15$$

### The Multiplier Secret

| Action | Multiplier | Example |
|---|---|---|
| Find 15% of $200 | $\times 0.15$ | $200 \times 0.15 = 30$ |
| Increase by 15% | $\times 1.15$ | $200 \times 1.15 = 230$ |
| Decrease by 20% | $\times 0.80$ | $200 \times 0.80 = 160$ |

### The Reverse Percentage Trap

> *A phone costs \$115 including 15% tax. What was the price before tax?*

❌ **Wrong:** "Subtract 15% from \$115" → $115 - 17.25 = \$97.75$

✅ **Correct:** The tax was applied by multiplying. Undo it by dividing:
$$\text{Original} \times 1.15 = 115 \quad \Rightarrow \quad \text{Original} = \frac{115}{1.15} = \$100$$

Balance scale: multiply was done → divide to undo.

---

## Act 2 — Laws of Indices (Powers)

$x^3 = x \times x \times x$ — the index is just a **counter** of how many copies multiply together.

### The 5 Laws (Derived, Not Memorised)

**Law 1 — Multiply same base → Add powers:**
$(x \times x)(x \times x \times x) = x^5$
$$x^a \times x^b = x^{a+b}$$

**Law 2 — Divide same base → Subtract powers:**
$$\frac{x^5}{x^2} = x^{5-2} = x^3$$

**Law 3 — Power of a power → Multiply powers:**
$(x^2)^3 = x^2 \times x^2 \times x^2 = x^6$
$$( x^a )^b = x^{ab}$$

**Law 4 — Zero power = 1:**
Walking the staircase down: $2^3=8, \; 2^2=4, \; 2^1=2, \; 2^0=\mathbf{1}$
Because $\frac{x^a}{x^a} = x^{a-a} = x^0$, and anything over itself is 1.

**Law 5 — Negative power = Reciprocal:**
Keep walking down: $2^{-1} = \frac{1}{2},\; 2^{-2} = \frac{1}{4}$
$$x^{-n} = \frac{1}{x^n} \quad \text{(elevator to the denominator)}$$

### Fractional Powers = Roots

$x^{1/2} \times x^{1/2} = x^1$ by Law 1. So $x^{1/2}$ must be $\sqrt{x}$.

$$x^{1/n} = \sqrt[n]{x} \qquad x^{m/n} = \left(\sqrt[n]{x}\right)^m$$

---

## Act 3 — Surds (Unresolved Roots)

A **surd** is a root that can't simplify to a clean integer, like $\sqrt{2}$ or $\sqrt{50}$.

**Simplify by finding hidden perfect squares:**
$$\sqrt{50} = \sqrt{25 \times 2} = \sqrt{25} \times \sqrt{2} = 5\sqrt{2}$$

**Rules:**
- ✅ $\sqrt{a \times b} = \sqrt{a} \times \sqrt{b}$
- ❌ $\sqrt{a + b} \neq \sqrt{a} + \sqrt{b}$ ← **Never split addition under a root!**

**Rationalising the denominator** (no roots allowed in the basement):
$$\frac{1}{\sqrt{2}} \times \frac{\sqrt{2}}{\sqrt{2}} = \frac{\sqrt{2}}{2}$$

---

## Act 4 — Logarithms

A logarithm is a **detective** running an exponent equation backwards.

$$2^3 = 8 \iff \log_2(8) = 3$$

> *"To what power must I raise the base 2, to get 8?"*

$\log(x)$ without a base means $\log_{10}(x)$.
$\ln(x)$ means $\log_e(x)$ where $e \approx 2.718$.

### The 3 Log Laws (Mirror the Index Laws)

| What happened to exponents | What happens inside logs |
|---|---|
| $b^x \cdot b^y = b^{x+y}$ | $\log(xy) = \log x + \log y$ |
| $b^x / b^y = b^{x-y}$ | $\log(x/y) = \log x - \log y$ |
| $(b^x)^k = b^{kx}$ | $\log(x^k) = k\log x$ |

> [!NOTE]
> **Why CS loves logs:** Binary search halves the problem each step. How many halves until 1 item remains from $n$? That's exactly $\log_2 n$. A million items → only 20 steps.

---

## Act 5 — Graphs: The $x$–$y$ Relationship

$x$ = **input** (the cause, the knob you turn).  
$y$ = **output** (the effect that responds).

### The Straight Line: $y = mx + c$

- $c$ = **starting value** when $x = 0$ (y-intercept). *Example: a taxi costs \$5 just to sit in it.*
- $m$ = **gradient / slope** — how much $y$ changes per 1 unit of $x$:

$$m = \frac{\Delta y}{\Delta x} = \frac{y_2 - y_1}{x_2 - x_1}$$

Positive $m$ → line climbs. Negative $m$ → line falls. Zero $m$ → flat.

### Area Under the Graph = Cumulative Total

A speed vs time graph at constant 60 km/h for 3 hours:

```
Speed (km/h)
60 |█████████|
   |  area = |
   |  180 km |
 0 +----------→ Time (h)
   0          3
```

$$\text{Area} = 60 \times 3 = 180 \text{ km (Distance travelled)}$$

**The rule:** Area under a *rate* graph = the accumulated total.
- Area under speed = distance
- Area under probability density = probability in that range
- Area under power draw = energy used

---

## Act 6 — Calculus: Zooming In and Adding Up

Two opposing operations — they undo each other.

### Differentiation: $\frac{dy}{dx}$

If you zoom into any smooth curve close enough, it looks like a straight line. That line's slope **at that exact point** is $\frac{dy}{dx}$.

**The Power Rule:**
$$y = x^n \implies \frac{dy}{dx} = nx^{n-1}$$

| Function | Derivative | Plain meaning |
|---|---|---|
| $y = x^2$ | $\frac{dy}{dx} = 2x$ | Slope increases as $x$ grows |
| $y = x^3$ | $\frac{dy}{dx} = 3x^2$ | |
| $y = 5x$ | $\frac{dy}{dx} = 5$ | Constant slope — it's a straight line |
| $y = 7$ | $\frac{dy}{dx} = 0$ | Flat line — zero slope |

> [!TIP]
> $\frac{dy}{dx}$ tells you: *"Is the function growing or shrinking right now, and how fast?"*

### Integration: $\int$

The $\int$ symbol is an elongated **S** for Sum. It slices the area under a curve into infinitely thin rectangles and adds them all up.

**Reverse Power Rule:**
$$\int x^n \, dx = \frac{x^{n+1}}{n+1} + C$$

*(+1 to the power, divide by the new power, always add the constant $C$.)*

**Definite integral** (area between two points $a$ and $b$):
$$\int_{a}^{b} f(x)\, dx = F(b) - F(a)$$

---

## Act 7 — Matrices

A matrix is not a boring box of numbers. It is a **transformation machine** — used in 3D game engines, neural networks, and solving simultaneous equations.

### Matrix Multiplication: Row × Column

Think of it as a grocery receipt:
- **Row** = quantities bought: $\begin{pmatrix} 3 & 4 \end{pmatrix}$ (3 apples, 4 bananas)
- **Column** = prices: $\begin{pmatrix} 2 \\ 1 \end{pmatrix}$ (\$2 each, \$1 each)

$$\begin{pmatrix} 3 & 4 \end{pmatrix}\begin{pmatrix} 2 \\ 1 \end{pmatrix} = (3 \times 2) + (4 \times 1) = \$10$$

Each row entry multiplies the matching column entry — then sum them all.

### Determinant $\det(A) = ad - bc$

$$A = \begin{pmatrix} a & b \\ c & d \end{pmatrix}, \quad \det(A) = ad - bc$$

The determinant is the **area scaling factor** — how much the matrix stretches or squashes 2D space.

> [!WARNING]
> If $\det(A) = 0$, the matrix collapsed 2D space into a flat line. Information is permanently lost — the inverse matrix **does not exist**.

---

## Act 8 — Probability

$$P(E) = \frac{\text{Favourable outcomes}}{\text{Total possible outcomes}}$$

Always between 0 (impossible) and 1 (guaranteed).

### AND vs OR

**AND** (both events happen) → **Multiply:**
$$P(A \text{ and } B) = P(A) \times P(B) \quad \text{(if independent)}$$

**OR** (at least one happens) → **Add, then subtract overlap:**
$$P(A \cup B) = P(A) + P(B) - P(A \cap B)$$

Why subtract? Any outcome counted in both $P(A)$ and $P(B)$ was double-counted.

### The "At Least One" Trick

Always use the complement — it is almost always faster:
$$P(\text{at least one}) = 1 - P(\text{none})$$

### Conditional Probability: Shrinking the Universe

$P(A \mid B)$ = "probability of $A$, given $B$ already happened."

$$P(A \mid B) = \frac{P(A \cap B)}{P(B)}$$

**Story:** 100 students, 40 play games, 30 are CS majors, 20 are both.
- $P(\text{CS major})$ from everyone = $30/100 = 30\%$
- $P(\text{CS major} \mid \text{gamer})$ — universe shrinks to 40 gamers: $20/40 = \mathbf{50\%}$

### Independent Events

$A$ and $B$ are **independent** if:
$$P(A \cap B) = P(A) \times P(B)$$

If this equation doesn't hold, they influence each other.

---

## Quick Reference — The Intuition Dictionary

| Symbol | Plain-English Meaning |
|---|---|
| $=$ | Balance scale. Same thing, both sides. |
| $x^0 = 1$ | Any number divided by itself is 1. |
| $x^{-n}$ | Not negative — elevator to denominator: $\frac{1}{x^n}$ |
| $x^{1/2}$ | Square root $\sqrt{x}$ |
| $\log_b(x)$ | "What power on $b$ gives $x$?" |
| $m = \Delta y / \Delta x$ | Rate of change. How steep is the line? |
| $\frac{dy}{dx}$ | Instantaneous slope at one point |
| $\int y\, dx$ | Area accumulated under the curve |
| $\det(A) = 0$ | Matrix destroyed info — no inverse exists |
| $P(A \mid B)$ | Universe shrinks to $B$. What chance of $A$ inside there? |

---

Next: **[[Math Practice Questions]]** — bridging questions to connect all these topics.
