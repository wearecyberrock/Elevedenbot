# The Agentsar SRS standard

An SRS says **what** the system must do, never **how** we will build it. The client reads it to check it's their business; we plan, price and test from it. The layout is in `../_templates/srs.md`; this file is the rules. Based on IEEE 830 as taught in COMP2140, and on the Karmanjahni SRS (2026).

## Four sections

1. **Overall description**: context and need, what the product does, stakeholders, where it runs, constraints, assumptions and dependencies.
2. **Specific requirements**: interfaces, use cases (UC), system features (F) with their requirements, acceptance criteria and test scenarios.
3. **Non-functional requirements**: performance, safety and security, quality attributes.
4. **Appendices**: interview summary, traceability matrix, change log.

## IDs and the chain

Everything links in one chain, so a test that fails points straight back to what the client asked for:

```
interview → UC-NN use case → F-NN feature → SR-n system requirement → AC-n acceptance criterion → TS-n test scenario
```

- `UC-01`, `F-01`: numbered across the whole SRS.
- `SR-n`, `AC-n`, `TS-n`: numbered inside their feature; the full name is `F-01/SR-2`.
- Each acceptance criterion names the requirements it proves: `AC-1 [SR-1, SR-2]`. Each test scenario names its criterion: `TS-1 [AC-1]`.
- Every SR has at least one AC; every AC has at least one TS. `python _tools/trace.py <srs.md>` checks the whole chain.

## Writing requirements

- **SHALL** for must-have, **SHOULD** for nice-to-have. One requirement per line: no "and also" bundles.
- Write the user requirement in the client's language, the system requirements in the system's.
- Give each feature a rationale that comes from the brief: why the client needs it.
- Priority is High, Medium or Low, agreed with the client.

## Test scenarios

- Start with "Verify that". Cover the normal case and at least one failure (missing input, not found, not allowed) for every feature that takes input.
- A test scenario must be something a person or a script can do and see pass or fail.

## Non-functional requirements must be measurable

"Fast" is not a requirement; "returns results in under 2 seconds for 15 users at once" is. Use numbers for speed, users, uptime, and training time. Security names who can see what (roles) and how data is protected (HTTPS, input checks, backups, soft delete).

## Use cases

Name, description, pre-condition, numbered basic flow, alternate flows where the client said "sometimes", post-condition. One actor goal per use case.
