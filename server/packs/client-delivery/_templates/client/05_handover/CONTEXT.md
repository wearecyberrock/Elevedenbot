# 05_handover - acceptance, guides, keys, training

One job: hand the client a working system they can run, and get their signed acceptance.

## Inputs
- Working (this run): `../02_requirements/output/srs.md` (acceptance criteria and use cases)
- Working (this run): `../04_build/output/test-report.md`
- Working (this run): `../04_build/output/build-log.md` (where the code and system live)
- Reference (every run): `../../../_shared/house-rules.md` (Secrets)
- Templates: `../../../_templates/handover.md`, `../../../_templates/user-guide.md`

Do NOT load: the proposal's pricing, the interview.

## Process
1. If the build check (`../04_build/output/check.md`) isn't `pass`, stop.
2. Write `output/user-guide.md`: one section per use case, in the users' words, steps they can follow.
3. Write `output/handover.md`: where it runs, who owns the code, backups and how to restore, how updates go live, who to call.
4. Move every login and key into the client's password manager. The handover says where they are, never what they are.
5. Run the acceptance criteria with the client and fill the acceptance table. Train the people who will use it.

## Outputs
- `handover.md` -> `output/`
- `user-guide.md` -> `output/`
- the client's signed acceptance -> `output/`

## Check
The client signs acceptance. Write `output/check.md`: `pass` with who and when, or `fail: <which criteria they reject>` and go back to stage 04 for those. Then invoice the final payment and set status to `support`.
