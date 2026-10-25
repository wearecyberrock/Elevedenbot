# triggers (generated; add with `consumer.mjs triggers add`)

| Id | User | When / on | Task | Output | Budget today | Last |
|---|---|---|---|---|---|---|
| inbox | u1 | daily 08:00 | Summarise the inbox | notify | 1/1 | 2026-10-19T08:05 |
| alerts | u1 | event vigil: login score>=70 (quiet 22:00-07:00) | Triage this alert | notify then notify | 0/24 | - |
| notify | u1 | event never:  | Ask the owner to approve the response | approve | 0/24 | - |
