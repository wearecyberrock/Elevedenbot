# Choosing how to build

Pick the lifecycle in the proposal and say why in one line. From COMP2140 modules 2 and 3.

| Situation | Use | Why |
|---|---|---|
| Requirements are clear and stable, small system | **Incremental delivery** (our default) | the client sees and uses working parts early and pays per increment |
| Client unsure what they want | **Prototype first**, then incremental | a throw-away prototype settles the requirements before real building |
| Strict rules, contracts or safety (government, money, health) | **Plan-driven** with the SRS frozen per phase | regulators and contracts need documents and fixed scope |
| Existing tools nearly fit | **Reuse first** (configure or connect existing software) | cheaper and faster; accept some requirement trade-offs and say which |

## Increments

- Increment 1 carries the features the client can't work without (High priority, no dependencies). Each later increment adds features whose dependencies are already built.
- Each increment ends with a demo to the client and its test scenarios passing. That is when its milestone payment is due.
- Keep increments to 1 to 3 weeks. If one would be longer, split its features.

## Time and effort

Effort is person-hours; elapsed time is calendar time. Estimate effort per feature, then lay it on a calendar with real working hours and dependencies. Quote elapsed time to the client, with a buffer.

## The triple constraint

Scope, time and cost pull against each other; quality suffers if one moves without the others. When a client adds scope, the proposal changes time or cost, never quietly quality.
