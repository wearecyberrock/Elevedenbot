# Eden Node Lab - live results

Updated 2026-10-20T17:07:49Z | engine 2.0.0 | server http://127.0.0.1:8765

Eden is a self-growing network (neurons bud mutated copies along rewarded paths, keep short and long-term memory, release chemical signals, and rewrite their own DNA). It races a standard fixed backprop network on the same lessons with the same neuron cap. A brain wins by holding full marks for 50 lessons in a row.

## Races open now (0)

_No races open. Start one in the app, or POST /api/races._

## Finished races (most recent last)

| Race | Task / mode | Cap | Verdict |
|---|---|---|---|
| r1 (cli) | recite / teacher | 50 | EDEN WINS: full marks at lesson 30 vs 40 (1.33x fewer lessons) |
| r1 (cli) | recite / teacher | 50 | EDEN WINS: full marks at lesson 30 vs 40 (1.33x fewer lessons) |

## Recent events

```
{"seq":1,"time":"2026-10-20T17:07:48Z","type":"app_started","data":{"version":"1.0.0","engine":"2.0.0"}}
```

## For AI agents

- Read this file, `summary.json` (all races + history), `events.jsonl` (every event), `races/<id>.json`.
- Over HTTP: `GET /api/agent/report`, `GET /api/agent/summary`, `GET /api/agent/events?since=<seq>`, full API at `GET /api`.
- Drive it: `POST /api/races {"task":"lights","cap":100}`, `POST /api/races/<id>/step {"lessons":3000}`, `POST /api/races/<id>/dna {"instructions":"GROW class=5"}`.
