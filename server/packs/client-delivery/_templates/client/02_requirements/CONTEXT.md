# 02_requirements - brief to SRS

One job: write the SRS: what the system must do, traced from use cases to test scenarios.

## Inputs
- Working (this run): `../01_intake/output/brief.md`
- Working (this run): `../01_intake/input/` (only to check a requirement against what the client actually said)
- Reference (every run): `../../../_shared/srs-standard.md`
- Template: `../../../_templates/srs.md`
- Example (optional): `../../../_shared/examples/karmanjahni-srs.md`

Do NOT load: pricing, the proposal, other clients' folders.

## Process
1. If the brief's check (`../01_intake/output/check.md`) isn't `pass`, stop.
2. Copy the SRS template to `output/srs.md`. Write sections 1 to 3 from the brief, following the SRS standard.
3. One use case per actor goal; one feature per use case unless the brief joins them. Every requirement traces to the brief; nothing invented.
4. Resolve each open question from the brief, or list it in 1.6 as an assumption to confirm with the client.
5. Run `python _tools/trace.py clients/<slug>/02_requirements/output/srs.md`. Fix what it reports until it passes.
6. Run it again with `--matrix` and paste the table into 4.2.

## Outputs
- `srs.md` -> `output/`

## Check
`_tools/trace.py` passes: it writes `output/check.md` with `pass`, or `fail: <the broken links>`. The client's sign-off on the SRS comes in stage 03, with the proposal.
