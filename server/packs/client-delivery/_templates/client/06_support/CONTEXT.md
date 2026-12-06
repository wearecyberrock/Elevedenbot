# 06_support - changes and care after launch

One job: keep the system working and change it only through approved change requests.

## Inputs
- Working (this run): the client's request (email, message, call notes)
- Working (this run): `../02_requirements/output/srs.md` (to see what the request changes)
- Reference (every run): `../../../_shared/offer.md` (support plans)
- Templates: `../../../_templates/change-request.md`, `../../../_templates/lessons.md`

Do NOT load: the interview, the original proposal's working.

## Process
1. Each request becomes `output/change-requests/CR-NNN-<short-name>.md`, copied from the template, numbered in order.
2. Decide what it is: a fault in signed scope (fix it, no charge), covered by the support plan, or new scope (estimate and price it).
3. Send the estimate; start work only when the client approves.
4. When done: update the SRS (new version, its change log names the CR), add or change its test scenarios, run them, and update `../04_build/output/test-report.md`.
5. When the project closes, or every three months, write `output/lessons.md`, including proposed edits to `_shared/`.

## Outputs
- `change-requests/CR-NNN-*.md` -> `output/`
- `lessons.md` -> `output/`

## Check
Each change request shows the client's approval before work started (its Approval section is filled). When support ends, set the client's status to `closed`.
