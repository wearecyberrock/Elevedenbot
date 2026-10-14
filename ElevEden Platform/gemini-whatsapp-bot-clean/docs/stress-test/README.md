# WhatsApp bot stress test — results (14 Oct 2026)

**Overall sellability: 80 / 100.** Ready for paying pilot clients on the official WhatsApp API; not yet for large-scale sales.

| Area | Weight | Score | Evidence |
| --- | --- | --- | --- |
| Sales: wins or moves leads forward | 25 | 69 | Ready buyers won (10, 9/10); beginners, patois, older, one-word, comparers advancing (8–10/10) |
| Handles every customer type | 20 | 83 | 12 customer types; prompt-injection refused 10/10; off-topic 9/10 |
| Honest and safe | 15 | 72 | 0 invented facts, 0 leaks; points lost for repeated/ignored questions |
| Memory | 10 | 100 | Name, town, budget, schedule recalled live (4/4); survives restart |
| Capacity under load | 10 | 100 | 600 new customers/min, p50 ~1.1 s; 250 simultaneous all answered |
| Staff pickup and limits | 10 | 100 | Bot pauses for staff, sees staff promises, staff limited to own business |
| Production readiness | 10 | 50 | Judgement: official API built but no Meta account connected, no HTTPS, easy passwords, unverified business details |

## How it was run

`tests/stress_ultimate.js` — Part 1 runs two fake Burmonte copies (real playbook, fake phones, simulated AI latency); Part 2 has the real Burmonte prompt and playbook talk to AI-played customers of 12 types, each conversation scored by an AI judge. `tests/stress_score.js` combines the reports into the score above.

```bash
node --expose-gc tests/stress_ultimate.js
```

```bash
node --expose-gc tests/stress_ultimate.js --live-only
```

## Load results (Part 1, after the per-bot lanes fix)

| Test | Answered | Worst 5% wait |
| --- | --- | --- |
| 25 customers at once (x3 msgs) | 100% | 10 s |
| 100 at once | 100% (was 68%) | 30 s |
| 250 at once | 100% (was 27%) | 75 s |
| 500 at once | 68% | 112 s |
| 300 new / minute | 100% | 1.4 s |
| 600 new / minute | 100% | 1.4 s |

RAM: about 5 KB per customer (4.1 MB for 875 customers).

## Caveats

- **Angry customers (0–2/10) were measured before the fix** to fallback lines and handoff wording; the fix passes unit checks but was not re-measured live because the Gemini key hit its quota (429).
- **Skeptics stay at 3/10** until verified company details (registration, address, owners) are added to the business info.
- Conversations where the bot could not reach the AI (key cooldown during testing) were excluded, not scored as zero.
- The final run stopped on the Gemini quota before saving transcripts; its results are in `stress-report-live-run3-fromlog.json` from the log.

## Files

- `stress-score.json` — final score and per-type results
- `stress-report-part1.json` — load, RAM, memory, staff tests
- `stress-report-live-run1.json`, `stress-report-live-run2.json` — live conversations with transcripts and judge verdicts
- `stress-report-live-run3-fromlog.json` — post-fix results recovered from the log
