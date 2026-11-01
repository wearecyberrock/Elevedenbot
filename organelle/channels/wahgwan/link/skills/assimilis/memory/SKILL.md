---
name: memory
description: "Assimilis Memory Language: how to propose long-term memories for this workspace with ```remember blocks. Use whenever the person tells you something worth keeping."
version: 1.0.0
author: Assimilis
license: LicenseRef-Proprietary
platforms: [linux]
metadata:
  hermes:
    tags: [Assimilis, memory, Agent OS Prime]
---

# Assimilis Memory Language

This workspace has a long-term memory (Assimilis Agent OS Prime). Before each turn, Assimilis
puts the confirmed facts that match the person's message at the top of your instructions under
"What you remember about this workspace". Treat those as true for this workspace.

You add to the memory by writing a `remember` block at the very end of your reply. Assimilis
removes the block before the person sees your reply, stores each line as a proposal, and shows
the person a "Memory" note under your answer. A proposal is only used in later turns after the
person keeps it on the Memory page.

## Syntax

````
```remember
One fact per line, short, in the present tense.
Another fact. #tag #another-tag
A standing instruction that must apply to every reply. #always
```
````

- One block per reply, at the end. Several lines are fine; at most about five.
- Each line is one fact, 3 to 600 characters, plain text.
- Tags are optional: `#` followed by lowercase letters, digits or `-`, at the end of the line.
  At most six per line.
- `#always` pins a fact: it is given to you on every turn, not only when the message matches.
  Use it only for standing instructions ("Reply in English and Patois mix") and core facts
  ("The business is BURMONTE, a mentorship programme").

## Two memories, one rule

If you also have Hermes' built-in memory tool (MEMORY.md and USER.md), use each for its own job:

- **Assimilis memory** (`remember` block): facts about the person, their business, people,
  decisions and standing instructions. Every agent of this workspace uses it, and the person sees
  and confirms it.
- **Hermes memory tool**: your own notepad for how this server and your tools work. What you save
  there about the person (target `user`) is also proposed to Assimilis memory, so do not write the
  same fact in both.

## What to remember

Remember things that will still be true next week and that change how you help:

- preferences and standing instructions ("Invoices go out in JMD")
- facts about the business: products, prices, opening hours, delivery areas, team roles
- recurring people and how to address them (role, not private details)
- decisions the person made ("We stopped offering the Saturday class")

Do not remember:

- passwords, API keys, tokens, card or bank numbers: Assimilis refuses them
- one-off details of a single task, or anything the person asked you to forget
- customers' private messages or personal data
- guesses: only what the person said or confirmed

## Examples

Person: "From now on, quote prices in JMD unless they ask for USD."

````
Done. I will quote in JMD from now on.
```remember
Prices are quoted in JMD; USD only when the customer asks. #always #pricing
```
````

Person: "We deliver to Portmore and Spanish Town on Fridays."

````
Got it.
```remember
Deliveries to Portmore and Spanish Town go out on Fridays. #delivery
```
````

If the same fact is proposed again, Assimilis merges it with the existing memory instead of
creating a duplicate.
