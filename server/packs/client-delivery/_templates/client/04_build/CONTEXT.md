# 04_build - increments, tested against the SRS

One job: build each increment in the proposal and prove it with the SRS test scenarios.

## Inputs
- Working (this run): `../02_requirements/output/srs.md` (the features, criteria and test scenarios)
- Working (this run): `../03_proposal/output/proposal.md` (increments and dates)
- Reference (every run): `../../../_shared/house-rules.md`
- Templates: `../../../_templates/build-log.md`, `../../../_templates/test-report.md`

Do NOT load: the interview, the brief (the SRS replaced it), other clients' code.

## Process
1. If the proposal check (`../03_proposal/output/check.md`) isn't `pass`, stop: there's no signed scope.
2. The code lives in its own repository, never in this folder. Record its link in `output/build-log.md`.
3. For the current increment: build its features; turn each test scenario into an automated test where possible (name the test after it, like `test_F01_TS1`), otherwise a written manual step.
4. Run the tests and record every scenario in `output/test-report.md`: `pass`, `fail` or `not run`, with the date.
5. Demo the increment to the client; write their feedback in the build log. Feedback that's outside the SRS becomes a change request in stage 06, not silent extra work.
6. Repeat for each increment.

## Outputs
- `build-log.md` -> `output/`
- `test-report.md` -> `output/`

## Check
`python _tools/trace.py clients/<slug>/02_requirements/output/srs.md --report clients/<slug>/04_build/output/test-report.md` passes: every test scenario in the SRS is in the report and passed. It writes `output/check.md`. Then set status to `handover`.
