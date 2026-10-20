# Eden Node Lab - live results

Updated 2026-10-20T19:11:00Z | engine 2.0.0 | server (command line)

Eden is a self-growing network (neurons bud mutated copies along rewarded paths, keep short and long-term memory, release chemical signals, and rewrite their own DNA). It races a standard fixed backprop network on the same lessons with the same neuron cap. A brain wins by holding full marks for 50 lessons in a row.

## Races open now (1)

### Race r1 - letters / teacher (cap 40, seed 1, via cli)

Lesson 1,500 | finished

**Verdict:** TIE: both held full marks first at lesson 150

| Brain | Test accuracy | Best | Streak | Neurons | Full marks at lesson |
|---|---|---|---|---|---|
| Eden (grows itself) | 100.0% | 2600.0% | 136 | 74 | 150 |
| Standard AI (fixed backprop) | 100.0% | 2600.0% | 136 | 92 | 150 |

## Finished races (most recent last)

| Race | Task / mode | Cap | Verdict |
|---|---|---|---|
| r6 (gui/api) | lights / teacher | 29 | in progress, neck and neck (5.0% vs 5.0%) |
| r7 (gui/api) | lights / teacher | 29 | in progress, neck and neck (12.9% vs 14.3%) |
| r10 (gui/api) | lights / teacher | 31 | in progress, Eden ahead on test accuracy (10.0% vs 4.3%) |
| r11 (gui/api) | lights / teacher | 33 | in progress, neck and neck (11.4% vs 10.7%) |
| r13 (gui/api) | lights / teacher | 34 | in progress, neck and neck (10.7% vs 11.4%) |
| r14 (gui/api) | lights / teacher | 36 | in progress, Eden ahead on test accuracy (10.0% vs 5.0%) |
| r16 (gui/api) | lights / teacher | 34 | in progress, neck and neck (10.7% vs 11.4%) |
| r17 (gui/api) | lights / teacher | 33 | in progress, neck and neck (11.4% vs 10.7%) |
| r20 (gui/api) | lights / teacher | 30 | in progress, neck and neck (10.0% vs 8.6%) |
| r22 (gui/api) | lights / teacher | 28 | in progress, Eden ahead on test accuracy (15.0% vs 10.0%) |
| r27 (gui/api) | lights / teacher | 25 | in progress, standard AI ahead on test accuracy (9.3% vs 6.4%) |
| r32 (gui/api) | lights / teacher | 20 | EDEN WINS: full marks at lesson 3,540 vs 4,000 (1.13x fewer lessons) |
| r33 (gui/api) | lights / teacher | 32 | in progress, Eden ahead on test accuracy (10.7% vs 7.1%) |
| r34 (gui/api) | lights / reward | 500 | in progress, standard AI ahead on test accuracy (17.9% vs 15.0%) |
| r35 (gui/api) | lights / reward | 100 | in progress, standard AI ahead on test accuracy (42.1% vs 21.4%) |
| r36 (gui/api) | lights / reward | 100 | in progress, Eden ahead on test accuracy (19.3% vs 10.0%) |
| r37 (gui/api) | lights / teacher | 100 | in progress, Eden ahead on test accuracy (19.3% vs 10.0%) |
| r38 (gui/api) | lights / teacher | 100 | EDEN WINS: full marks at lesson 2,410 vs 4,530 (1.88x fewer lessons) |
| r39 (gui/api) | lights / reward | 100 | in progress, Eden ahead on test accuracy (72.1% vs 7.9%) |
| r40 (gui/api) | lights / reward | 100 | in progress, neck and neck (8.6% vs 10.0%) |
| r41 (gui/api) | lights / reward | 100 | in progress, standard AI ahead on test accuracy (20.0% vs 13.6%) |
| r1 (cli) | recite / teacher | 50 | EDEN WINS: full marks at lesson 30 vs 40 (1.33x fewer lessons) |
| r1 (cli) | math / teacher | 40 | in progress, neck and neck (80.6% vs 80.6%) |
| r1 (cli) | colors / teacher | 40 | STANDARD AI WINS: full marks at lesson 70 vs 150 (2.14x fewer lessons) |
| r1 (cli) | letters / teacher | 40 | TIE: both held full marks first at lesson 150 |

## Recent events

```
{"seq":1,"time":"2026-10-20T19:10:59Z","type":"app_started","data":{"version":"1.0.0","engine":"2.0.0"}}
{"seq":2,"time":"2026-10-20T19:10:59Z","type":"race_created","race":"r1","data":{"task":"letters","mode":"teacher","cap":40,"seed":1,"origin":"cli"}}
{"seq":3,"time":"2026-10-20T19:11:00Z","type":"full_marks","race":"r1","data":{"brain":"eden","label":"Eden (grows itself)","lesson":150}}
{"seq":4,"time":"2026-10-20T19:11:00Z","type":"full_marks","race":"r1","data":{"brain":"std","label":"Standard AI (fixed backprop)","lesson":150}}
{"seq":5,"time":"2026-10-20T19:11:00Z","type":"race_finished","race":"r1","data":{"verdict":"TIE: both held full marks first at lesson 150"}}
```

## For AI agents

- Read this file, `summary.json` (all races + history), `events.jsonl` (every event), `races/<id>.json`.
- Over HTTP: `GET /api/agent/report`, `GET /api/agent/summary`, `GET /api/agent/events?since=<seq>`, full API at `GET /api`.
- Drive it: `POST /api/races {"task":"lights","cap":100}`, `POST /api/races/<id>/step {"lessons":3000}`, `POST /api/races/<id>/dna {"instructions":"GROW class=5"}`.
