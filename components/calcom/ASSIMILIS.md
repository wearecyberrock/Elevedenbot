# Cal.com in Assimilis

This folder holds part of Cal.com (https://github.com/calcom/cal.diy, which `calcom/cal.com` now redirects to; MIT,
`LICENSE`), copied in on 2026-11-17 at commit `ae027bb70e694e2d2c44569f398d6cbcee0389b1`. `SOURCE.json` lists the
folders. Nothing here was changed. The whole repository is 1.1 GB; only the slot and availability code and what it
imports came in. Nothing in it is built, installed or run on the server as it is: no `yarn`, no Prisma, no Docker.

dayjs 1.11.2 (MIT, the version `packages/dayjs/package.json` pins) is copied whole into `components/dayjs/`.

## What runs, and where

| Original | Runs as | Called from |
|---|---|---|
| `packages/features/schedules/lib/date-ranges.ts` (`buildDateRanges`, `subtract`) and `slots.ts` (`getSlots`) | `webui/api/calcom/cal/date-ranges.mjs` and `slots.mjs`, made by `webui/scripts/gen_calcom.mjs` (types erased, imports pointed at the files there). Don't edit them: change this folder or the script and run it again | `webui/api/calcom/run.mjs` → `webui/api/calcom/__init__.py` (`slots`) → `webui/api/world_booking.py` (`free_slots`) |
| `packages/dayjs/index.ts`, `plugins/business-days-plugin.ts`, `packages/lib/dayjs/index.ts` | `webui/api/calcom/cal/calcom-dayjs.mjs`, `business-days-plugin.mjs`, `lib-dayjs.mjs` (generated the same way) | the two files above |
| dayjs 1.11.2 `src/` (the core and the ten plugins Cal.com loads) | `webui/api/calcom/dayjs/**/*.mjs`, generated from `components/dayjs/src` with only the file endings added to the imports | Cal.com's dayjs file |
| `packages/features/busyTimes/services/getBusyTimes.ts` (the bookings part: buffers and seats) | ported line for line to Python, `busy_times` in `webui/api/calcom/__init__.py` | `world_booking.py` (`_calcom_ask`) |
| `packages/lib/sentryWrapper.ts`, and `zod` (npm) | stand-ins of our own, `webui/api/calcom/shims/`: Sentry's wrapper without Sentry (its own no-Sentry branch), and the one `z.string().transform()` the slot code uses. Anything else refuses out loud | `slots.ts`, `date-ranges.ts` |
| `packages/features/schedules/lib/*.test.ts` | run with `node --test` after `gen_calcom.mjs --tests DIR`, in `TZ=UTC` as Cal.com's `yarn test` does; `webui/scripts/calcom_vitest.mjs` stands in for vitest. 93 pass, 2 are skipped by Cal.com | `webui/tests/test_world_booking.py` |

`getSlots` reads the clock itself for the minimum notice, so `webui/api/calcom/clock.mjs` sets it to the moment the
World asks about. The child process gets `TZ=UTC`, as Cal.com's servers and tests run.

Installing npm packages isn't approved on this Mac, so zod and Sentry have stand-ins; with the real packages the
generated files would need only their import lines changed.

## What doesn't run

* `packages/features/availability`: the availability settings screens (React) and their tRPC handlers. They are
  here because the schedule code sits next to them; they are the next Cal.com pass, with the booker.
* The rest of `getUserAvailability.ts`: calendar busy times (they need a calendar connected), team and round-robin
  hosts, booking and duration limits from the database (the World applies its own limits after Cal.com's slots).
* The booker itself (`packages/features/bookings/Booker`, React), which isn't copied yet.

## Updating

1. Copy the new upstream folders over this one (keep `SOURCE.json` and this file; update `SOURCE.json`). If Cal.com
   pins another dayjs, copy that version into `components/dayjs/`.
2. `node webui/scripts/gen_calcom.mjs` writes the generated files again. `--check` says whether they are current.
3. `cd webui && .venv/bin/python -m pytest tests/test_world_booking.py -q` runs the World's booking tests and Cal.com's
   own slot tests.
