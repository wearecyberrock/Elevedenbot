# Risks

Every proposal lists its top risks (at most five), each with a strategy. From COMP2140 module 4: identify, analyse, plan, monitor.

## Kinds of risk

| Kind | Hits | Common in our work |
|---|---|---|
| **Project** | schedule and resources | one person (us) is the bottleneck; client slow to give data or feedback |
| **Product** | quality of the software | requirements change mid-build; a third-party service or API changes or goes down |
| **Business** | the client's or our money | client can't pay a milestone; a competitor launches first |

## For each risk write

`Risk | kind | likelihood (low/medium/high) | impact (low/medium/high) | strategy`

Strategies:
- **Avoid**: change the plan so it can't happen (drop the unstable dependency).
- **Minimise**: make it less likely or smaller (document so another developer can pick it up; get the client's data in increment 1).
- **Contingency**: what we do if it happens (fallback provider; pause until the milestone is paid).

## Monitor

At each increment demo, look at the list again. A risk that happened goes in the build log; a new one goes in the list and is told to the client.
