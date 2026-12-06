# 01_intake - the client's problem, in their words

One job: turn the intake call into a brief the client recognises as their business.

## Inputs
- Working (this run): `input/` (call transcript or notes, any documents the client sent)
- Reference (every run): `../../../_shared/interview-guide.md`
- Reference (every run): `../../../_shared/house-rules.md`
- Template: `../../../_templates/brief.md`
- Example (optional): `../../../_shared/examples/karmanjahni-brief.md`

Do NOT load: other clients' folders, the SRS standard, anything in later stages.

## Process
1. If `input/` is empty, stop: there's no call to work from yet. Offer the interview guide's questions for the call.
2. Copy the brief template to `output/brief.md` and fill each section from the input. Keep the client's own words in "The problem" and "What it must do".
3. Put anything unclear or missing under "Open questions"; never fill a gap by guessing.
4. Leave out details the work doesn't need (ID numbers, home addresses, bank details).
5. Fill "Fit": can Agentsar do this well?

## Outputs
- `brief.md` -> `output/`

## Check
The client reads the brief (send it, or read it out on a call) and confirms it's right. Write `output/check.md`: first line `pass` once they confirm, with who and when on the next line; or `fail: <what they corrected>` and fix the brief. Then set the client's status to `requirements`.
