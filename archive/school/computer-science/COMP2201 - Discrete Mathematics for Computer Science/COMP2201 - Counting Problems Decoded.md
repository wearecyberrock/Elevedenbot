---
type: study-guide
course: COMP2201
topic: Counting Problems in Sentence Format
tags:
  - math
  - discrete-math
  - counting
  - intuitive-guide
  - tutorial-breakdown
created: 2026-09-20
---

# COMP2201 — Counting Problems Decoded: Plain-English Sentence Explanations

> **How to use this guide**: Discrete math exam questions look intimidating because math notation hides the common sense. Every counting problem is just a real-world story about making choices.
> 
> Below are the **10 core problem patterns** taken directly from your **Assessed Tutorials (Groups 1–7)**. Each problem is broken down using **The Translation Sentence**, **The Spotter Clue**, and **The Exact Mental Chain of Logic**.

---

## Pattern 1: Book Arrangements on a Shelf

### Question A (Fixed Ends):
> *There are 5 distinct art books, 3 distinct math books, and 2 distinct computer science books. In how many ways can they be arranged on a shelf if all 5 art books are on the left and both CS books are on the right?*

* **The Translation Sentence**: 
  "We have 10 shelf slots. The first 5 slots are reserved exclusively for art, the middle 3 slots are reserved for math, and the last 2 slots are reserved for CS."
* **The Spotter Clue**: 
  Look at the word **"distinct"** (each book is unique) and **"shelf"** (order matters). The zones are locked, so we shuffle inside each zone independently.
* **The Sentence Breakdown**:
  1. *Sentence 1*: Shuffle the 5 unique art books amongst the 5 left slots $\to 5!$ ways.
  2. *Sentence 2*: Shuffle the 3 unique math books amongst the 3 middle slots $\to 3!$ ways.
  3. *Sentence 3*: Shuffle the 2 unique CS books amongst the 2 right slots $\to 2!$ ways.
  4. *Sentence 4*: Because we must do Step 1 **AND** Step 2 **AND** Step 3 to finish the shelf, we multiply them together.
* **Exam Formula**:
  $$\mathbf{5! \times 3! \times 2!} \quad (\text{or } {}^5P_5 \times {}^3P_3 \times {}^2P_2)$$

---

### Question B (Disciplines Grouped Together):
> *In how many ways can these same books be arranged if all books of the same discipline must stay together?*

* **The Translation Sentence**: 
  "Instead of placing loose books, we pack the 5 art books into one Art Box, the 3 math books into one Math Box, and the 2 CS books into one CS Box. Then we arrange the 3 boxes on the shelf, and shuffle the books inside each box."
* **The Spotter Clue**: 
  Whenever things must be **"grouped together"**, treat each group as **one super-object (a box)**.
* **The Sentence Breakdown**:
  1. *Sentence 1*: Arrange the 3 discipline boxes on the shelf $\to 3!$ ways.
  2. *Sentence 2*: Shuffle the 5 art books inside the Art Box $\to 5!$ ways.
  3. *Sentence 3*: Shuffle the 3 math books inside the Math Box $\to 3!$ ways.
  4. *Sentence 4*: Shuffle the 2 CS books inside the CS Box $\to 2!$ ways.
  5. *Sentence 5*: Multiply the box order by every internal shuffle.
* **Exam Formula**:
  $$\mathbf{3! \times 5! \times 3! \times 2!}$$

---

## Pattern 2: Distributing Identical Items (Stars & Bars)

### Question A (Identical Books to Students):
> *In how many ways can 15 identical mathematics books be distributed among 6 students?*

* **The Translation Sentence**: 
  "Imagine 15 identical dollar bills being divided among 6 kids; some kids might get zero, some might get multiple, but all 15 bills look identical."
* **The Spotter Clue**: 
  Look for **"identical items"** being given to **"distinct people/bins"**. This is **never** a standard combination; this is **always Stars and Bars**.
* **The Sentence Breakdown**:
  1. *Sentence 1*: The items are the **Stars** ($r = 15$).
  2. *Sentence 2*: To divide items into 6 student piles, you need 5 dividing walls, called **Bars** ($n - 1 = 6 - 1 = 5$).
  3. *Sentence 3*: Line up the 15 stars and 5 bars in a single row of $15 + 5 = 20$ total spots.
  4. *Sentence 4*: Any choice of which 15 spots hold stars automatically decides where the dividers go.
* **Exam Formula**:
  $$\binom{15 + 6 - 1}{15} = \mathbf{\binom{20}{15}} \quad (\text{or } \binom{20}{5})$$

---

### Question B (Ball Selections with Exact Requirements):
> *From piles of identical red, green, blue, and purple balls, in how many ways can 12 balls be selected if exactly one green ball and exactly one purple ball must be selected?*

* **The Translation Sentence**: 
  "Before you start choosing freely, your shopping list forces you to put 1 green ball and 1 purple ball in your basket right away. Now you just need to pick the remaining 10 balls from the remaining choices."
* **The Spotter Clue**: 
  **"Piles of identical"** $\to$ Stars & Bars. **"Exactly one"** $\to$ fulfill the requirement first, then count what's left.
* **The Sentence Breakdown**:
  1. *Sentence 1*: You need 12 balls total, but 1 green and 1 purple are fixed, leaving $12 - 2 = 10$ balls still to choose.
  2. *Sentence 2*: Since green and purple quotas are met, you can only pick those 10 balls from the other 2 colors (red and blue).
  3. *Sentence 3*: Distributing 10 identical balls between 2 color categories is Stars & Bars with $r = 10$ and $n = 2$.
* **Exam Formula**:
  $$\binom{10 + 2 - 1}{10} = \mathbf{\binom{11}{10}} = \mathbf{11}$$

---

## Pattern 3: Number Construction with Digit Constraints

> *Suppose we have the digits $\{1, 3, 4, 5, 7, 8\}$ and repetitions are not permitted.*

### Question A (Odd Numbers):
> *How many three-digit numbers can be formed that are odd?*

* **The Translation Sentence**: 
  "To make a number odd, the last digit is the boss: it must end in an odd digit (1, 3, 5, or 7)."
* **The Spotter Clue**: 
  **Golden Rule of Counting**: *Always fill the most restricted position first!*
* **The Sentence Breakdown**:
  1. *Sentence 1*: Look at the 3rd (units) digit first. From our 6 available digits, 4 are odd $\{1, 3, 5, 7\}$, giving us **4 choices**.
  2. *Sentence 2*: Now move to the 1st digit. We started with 6 digits, and 1 is already used up for the end, leaving **5 choices**.
  3. *Sentence 3*: Move to the 2nd digit. Two digits are now used, leaving **4 choices**.
  4. *Sentence 4*: Multiply the choices: $(\text{slot 1}) \times (\text{slot 2}) \times (\text{slot 3})$.
* **Exam Formula**:
  $$\mathbf{5 \times 4 \times 4} = \mathbf{80} \quad (\text{or } {}^5P_2 \times 4)$$

---

### Question B (Numbers Less Than 500):
> *How many three-digit numbers can be formed that are less than 500?*

* **The Translation Sentence**: 
  "To be less than 500, a three-digit number must start with a digit smaller than 5 (namely 1, 3, or 4)."
* **The Sentence Breakdown**:
  1. *Sentence 1*: Fill the 1st (hundreds) digit first: our options are $\{1, 3, 4\}$, giving **3 choices**.
  2. *Sentence 2*: For the 2nd digit, pick any of the remaining digits from the original 6, leaving **5 choices**.
  3. *Sentence 3*: For the 3rd digit, pick from what's left, leaving **4 choices**.
* **Exam Formula**:
  $$\mathbf{3 \times 5 \times 4} = \mathbf{60} \quad (\text{or } 3 \times {}^5P_2)$$

---

## Pattern 4: Committee Selections & Exclusions

> *A 6-person committee $\{ \text{Alice, Beth, Carr, David, Essy, Fran} \}$ selects a Chairperson, Secretary, and Treasurer.*

### Question A (Specific Person in One of Two Roles):
> *How many selections have Beth as either Chairperson or Treasurer?*

* **The Translation Sentence**: 
  "Beth either wins the Chair seat, OR she wins the Treasurer seat; she cannot hold both."
* **The Spotter Clue**: 
  Different titles mean **order/assignment matters**. Split into mutually exclusive cases and add them.
* **The Sentence Breakdown**:
  1. *Sentence 1 (Case 1)*: If Beth is Chairperson (1 choice), we fill Secretary from the 5 remaining people, and Treasurer from the 4 remaining people $\to 1 \times 5 \times 4 = 20$.
  2. *Sentence 2 (Case 2)*: If Beth is Treasurer (1 choice), we fill Chairperson from 5 people, and Secretary from 4 people $\to 5 \times 4 \times 1 = 20$.
  3. *Sentence 3*: Add the two cases together ($20 + 20$) or simply note there are 2 seats for Beth times $5 \times 4$ for the others.
* **Exam Formula**:
  $$\mathbf{2 \times 5 \times 4} = \mathbf{40} \quad (\text{or } 2 \times {}^5P_2)$$

---

### Question B (Overlapping Roles — Inclusion-Exclusion):
> *How many selections have either Carr as Chairperson OR Alice as Secretary?*

* **The Translation Sentence**: 
  "Carr might be Chair, Alice might be Secretary, or BOTH could happen at the exact same time."
* **The Spotter Clue**: 
  The word **"EITHER ... OR"** between two events that can happen simultaneously requires **Inclusion-Exclusion**: $|A \cup B| = |A| + |B| - |A \cap B|$.
* **The Sentence Breakdown**:
  1. *Sentence 1*: Count selections where Carr is Chair: remaining 2 seats filled from 5 people $\to 5 \times 4 = 20$.
  2. *Sentence 2*: Count selections where Alice is Secretary: remaining 2 seats filled from 5 people $\to 5 \times 4 = 20$.
  3. *Sentence 3*: Count the overlap where Carr is Chair **AND** Alice is Secretary simultaneously: only Treasurer is left, chosen from remaining 4 people $\to 4$.
  4. *Sentence 4*: Add the single cases and subtract the overlap so nobody is double-counted.
* **Exam Formula**:
  $$\mathbf{5 \cdot 4 + 5 \cdot 4 - 4} = \mathbf{36} \quad (\text{or } 2(5 \cdot 4) - 4)$$

---

## Pattern 5: Equations with Inequalities (Integer Solutions)

### Question:
> *Find the number of non-negative integer solutions to:*
> $$a_1 + a_2 + a_3 + a_4 = 14 \quad \text{subject to } a_1 \ge 0, \; a_2 > 1, \; a_3 > 2, \; a_4 \ge 5$$

* **The Translation Sentence**: 
  "You have 14 cookies to distribute into 4 jars. Jar 1 has no requirement; Jar 2 must get at least 2 cookies; Jar 3 must get at least 3 cookies; Jar 4 must get at least 5 cookies."
* **The Spotter Clue**: 
  First rewrite strict inequalities $(>)$ into $\ge$: $a_2 > 1 \implies a_2 \ge 2$, and $a_3 > 2 \implies a_3 \ge 3$. Then **pre-pay** the requirements before applying the formula!
* **The Sentence Breakdown**:
  1. *Sentence 1*: Calculate the minimum cookies required by the rules: $0 + 2 + 3 + 5 = 10$ cookies.
  2. *Sentence 2*: Place those 10 required cookies into the jars first, leaving $14 - 10 = 4$ cookies left to distribute freely.
  3. *Sentence 3*: Now distribute the remaining 4 cookies among the 4 jars with no restrictions ($r = 4, n = 4$).
  4. *Sentence 4*: Use standard Stars & Bars: $\binom{r + n - 1}{n - 1}$.
* **Exam Formula**:
  $$\binom{(14 - 10) + 4 - 1}{4 - 1} = \mathbf{\binom{4 + 3}{3}} = \mathbf{\binom{7}{3}} = \mathbf{35}$$

---

## Pattern 6: Defective Microprocessors / "At Least One"

> *A shipment of 50 microprocessors contains 4 defective ones. In how many ways can we select a set of 4 microprocessors containing at least one defective?*

* **The Translation Sentence**: 
  "Out of all the possible batches of 4 we could grab, throw away the clean batches that have zero defectives."
* **The Spotter Clue**: 
  **"At least one"** is your signal to stop and do: $\text{Total} - \text{None}$.
* **The Sentence Breakdown**:
  1. *Sentence 1*: The total number of ways to pick any 4 microprocessors from all 50 is $\binom{50}{4}$.
  2. *Sentence 2*: The non-defective (good) pile has $50 - 4 = 46$ chips.
  3. *Sentence 3*: The number of ways to pick 4 chips that are ALL good (zero defective) is $\binom{46}{4}$.
  4. *Sentence 4*: Subtract the all-good selections from the total selections; whatever is left must contain at least one defective chip.
* **Exam Formula**:
  $$\mathbf{\binom{50}{4} - \binom{46}{4}} = \mathbf{67115}$$

---

## Pattern 7: Bit Strings with Conditions

### Question A (Fixed Pattern):
> *How many 8-bit strings begin with 0 and end with 101?*

* **The Translation Sentence**: 
  "An 8-bit string has 8 slots. Slot 1 is locked to `0`. Slots 6, 7, 8 are locked to `1, 0, 1`. Only the 4 middle slots can be chosen."
* **The Sentence Breakdown**:
  1. *Sentence 1*: Slot 1 has **1 choice** (`0`).
  2. *Sentence 2*: Slots 2, 3, 4, 5 each have **2 choices** (`0` or `1`) $\to 2^4 = 16$.
  3. *Sentence 3*: Slots 6, 7, 8 have **1 choice** (`101`).
* **Exam Formula**:
  $$\mathbf{1 \times 2^4 \times 1} = \mathbf{16}$$

---

### Question B (Starts with 1 OR Ends with 1):
> *How many 8-bit strings either start with a 1 or end with a 1?*

* **The Translation Sentence**: 
  "Strings that start with 1, PLUS strings that end with 1, MINUS strings that do both (to prevent double-counting)."
* **The Sentence Breakdown**:
  1. *Sentence 1*: Starts with 1: 1st bit is locked, remaining 7 bits are free $\to 2^7 = 128$.
  2. *Sentence 2*: Ends with 1: last bit is locked, remaining 7 bits are free $\to 2^7 = 128$.
  3. *Sentence 3*: Starts AND ends with 1: both ends locked, middle 6 bits are free $\to 2^6 = 64$.
  4. *Sentence 4*: By Inclusion-Exclusion, add the two groups and subtract the intersection.
* **Exam Formula**:
  $$\mathbf{2^7 + 2^7 - 2^6} = 128 + 128 - 64 = \mathbf{192} \quad (\text{or } 3 \times 2^6)$$

---

## Pattern 8: Substrings and Overlapping Blocks

> *Determine how many strings can be formed by ordering the letters ABCDE:*

### Question A (A appears before D):
> *How many strings have A appearing somewhere before D (not necessarily adjacent)?*

* **The Translation Sentence**: 
  "In any randomly scrambled string of ABCDE, either A comes before D, or D comes before A. Because every letter is unique, neither letter is favored."
* **The Spotter Clue**: 
  **The Symmetry Rule**: When two elements compete for relative order across all permutations, exactly **half** have $A$ before $D$, and the other half have $D$ before $A$.
* **The Sentence Breakdown**:
  1. *Sentence 1*: Total permutations of the 5 distinct letters is $5! = 120$.
  2. *Sentence 2*: Exactly half of these orderings place A before D.
* **Exam Formula**:
  $$\mathbf{\frac{5!}{2}} = \mathbf{60} \quad (\text{or } \binom{5}{2} \times 3!)$$

---

### Question B (Substring DB or Substring BE):
> *Contains either the substring DB or the substring BE?*

* **The Translation Sentence**: 
  "Count permutations containing block [DB], add permutations containing block [BE], and subtract permutations containing the merged block [DBE]."
* **The Sentence Breakdown**:
  1. *Sentence 1*: Glue `DB` into one block: the items are $\{[DB], A, C, E\}$, which is 4 items $\to 4! = 24$.
  2. *Sentence 2*: Glue `BE` into one block: the items are $\{[BE], A, C, D\}$, which is 4 items $\to 4! = 24$.
  3. *Sentence 3*: If a string has both `DB` and `BE`, the letters overlap into the 3-letter block `[DBE]`. The items are $\{[DBE], A, C\}$, which is 3 items $\to 3! = 6$.
  4. *Sentence 4*: Inclusion-Exclusion gives $|DB| + |BE| - |DBE|$.
* **Exam Formula**:
  $$\mathbf{4! + 4! - 3!} = 24 + 24 - 6 = \mathbf{42}$$

---

## Pattern 9: The Dominoes Problem

> *A domino is a rectangle divided into two squares with each square numbered one of $\{0, 1, 2, 3, 4, 5, 6\}$. Repetitions are allowed (e.g. [3,3]). How many distinct dominoes are there?*

* **The Translation Sentence**: 
  "You are picking 2 numbers from 7 available choices $\{0, 1, 2, 3, 4, 5, 6\}$. Order doesn't matter because flipping a domino over ([1, 4] vs [4, 1]) doesn't create a new domino, and doubles like [5, 5] are allowed."
* **The Spotter Clue**: 
  Unordered + Repetitions Allowed = **Stars and Bars** (Multisets)! Here $r = 2$ slots to fill, from $n = 7$ possible numbers.
* **The Sentence Breakdown**:
  1. *Sentence 1*: Use the formula $\binom{r + n - 1}{r}$ with $r = 2$ and $n = 7$.
  2. *Sentence 2*: Plug in the numbers: $\binom{2 + 7 - 1}{2} = \binom{8}{2}$.
  3. *Sentence 3 (Sanity Check)*: There are 7 doubles ($[0,0]$ to $[6,6]$) plus $\binom{7}{2} = 21$ mixed pairs $\to 7 + 21 = 28$.
* **Exam Formula**:
  $$\binom{2 + 7 - 1}{2} = \mathbf{\binom{8}{2}} = \mathbf{28}$$

---

## Pattern 10: Repetitions in Words (SALESPERSONS)

### Question:
> *How many strings can be formed by ordering the letters SALESPERSONS if the four S's must be consecutive?*

* **The Translation Sentence**: 
  "Tape all 4 letter S's together into a single block `[SSSS]`. Now arrange this block alongside the remaining 8 letters, making sure to divide out any remaining duplicate letters."
* **The Sentence Breakdown**:
  1. *Sentence 1*: Total letters in `SALESPERSONS` = 12. Letter counts: $S=4, E=2, A=1, L=1, P=1, R=1, O=1, N=1$.
  2. *Sentence 2*: Glue the four S's into one mega-letter `[SSSS]`.
  3. *Sentence 3*: Count your items now: 1 mega-letter + 8 individual letters = **9 total objects**.
  4. *Sentence 4*: Among these 9 objects, the letter `E` still repeats twice.
  5. *Sentence 5*: Arrange 9 objects with one pair of identical items: divide $9!$ by $2!$.
* **Exam Formula**:
  $$\mathbf{\frac{9!}{2!}} = \mathbf{181440}$$
