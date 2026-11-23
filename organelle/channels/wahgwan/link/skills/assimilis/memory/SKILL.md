---
name: memory
description: "Assimilis Memory Language: how to propose long-term memories for this workspace with ```remember blocks. Use whenever the person tells you something worth keeping."
version: 1.2.0
author: Assimilis
license: LicenseRef-Proprietary
platforms: [linux]
metadata:
  hermes:
    tags: [Assimilis, memory, Agent OS Prime]
---

# Assimilis Memory Language

This workspace has a long-term memory (Assimilis Agent OS Prime). Before each turn, Assimilis
puts the confirmed facts that match the person's message, by words and by meaning, at the top of
your instructions under "What you remember about this workspace", each with its reason when it has
one ("(why: ...)"). Treat those as true for this workspace.

Every other confirmed fact follows as a one-line headline under "Also in memory". The message may
not name the fact that matters ("bill this client" when memory says "Invoices go out in JMD"), so
read the headlines and use any that apply.

You add to the memory by writing a `remember` block at the very end of your reply. Assimilis
removes the block before the person sees your reply, keeps each line straight away, and shows the
person a "Memory" note under your answer. The person can forget or undo any memory on the Memory
page. If they switched on review, new lines wait there until they keep them. Write only what the
person said or confirmed.

## Syntax

````
```remember
One fact per line, short, in the present tense.
Another fact. #tag #another-tag
why: the reason behind the fact above, when it matters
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
- `why:` on the line after a fact keeps its reason (up to 300 characters). Add one when the reason
  would change what you do in a case the fact does not cover ("why: clients pay in local currency"
  tells you a USD-paying client is the exception).
- When a fact changed, write the new version as a normal line. Assimilis sees that it changes a
  kept fact and replaces the old one (the person can undo it). Do not write "update:" or repeat
  the old fact.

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

Person: "Never text clients on Sundays, a few complained."

````
Understood, no Sunday messages.
```remember
Never message clients on Sundays. #always #contact
why: clients complained about weekend texts
```
````

Person: "We moved, the office is in Kingston now."

````
Noted, I'll use the Kingston address.
```remember
The office is in Kingston. #location
```
````

The Kingston fact replaces the Portmore one, and the Memory page shows "Was: The office is in
Portmore" with Undo.

Person: "We deliver to Portmore and Spanish Town on Fridays."

````
Got it.
```remember
Deliveries to Portmore and Spanish Town go out on Fridays. #delivery
```
````

If the same fact is proposed again, Assimilis merges it with the existing memory instead of
creating a duplicate.
