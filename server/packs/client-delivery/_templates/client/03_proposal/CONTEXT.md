# 03_proposal - scope, plan, price, risks

One job: write the proposal the client signs, with the SRS it is based on.

## Inputs
- Working (this run): `../02_requirements/output/srs.md`
- Working (this run): `../01_intake/output/brief.md` (constraints: deadline, budget)
- Reference (every run): `../../../setup/settings.md`
- Reference (every run): `../../../_shared/offer.md`
- Reference (every run): `../../../_shared/lifecycle.md`
- Reference (every run): `../../../_shared/risk.md`
- Template: `../../../_templates/proposal.md`

Do NOT load: the interview transcript, other clients' proposals.

## Process
1. If the SRS check (`../02_requirements/output/check.md`) isn't `pass`, stop. If a setting the proposal needs says `not set` in `settings.md`, stop and ask Shakir (the setup questionnaire has the question).
2. Copy the proposal template to `output/proposal.md`.
3. Choose the approach from `lifecycle.md` and plan increments: features with no dependencies and High priority first.
4. Estimate effort per feature, turn it into dates, and price it from the settings. Show the working in a short table under "Price and payments" so Shakir can check it.
5. List the top risks (at most five) with a strategy each, from `risk.md`.
6. Shakir reviews the price and dates before it goes to the client.

## Outputs
- `proposal.md` -> `output/`
- the client's signed copy (PDF or their written acceptance) -> `output/`

## Check
The client signs the proposal and the SRS version it names. Write `output/check.md`: `pass` with who signed and when, or `fail: <what they want changed>` and go back to the stage that owns it (scope: 02; price or dates: here). Then set status to `build` and invoice the deposit.
