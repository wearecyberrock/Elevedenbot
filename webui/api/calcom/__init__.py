"""Cal.com's own slot code, for the World's booking pages (copy-first, 2026-11-17).

The originals are copied into components/calcom/ (calcom/cal.diy, MIT, commit ae027bb70e69) and components/dayjs/
(iamkun/dayjs 1.11.2, MIT, the version Cal.com pins); NOTICE.md.

* slots(ask) runs Cal.com's code itself: webui/scripts/gen_calcom.mjs makes cal/*.mjs from its TypeScript (types erased,
  nothing else changed) and dayjs/**/*.mjs from dayjs's source (file endings added to its imports), and run.mjs calls
  buildDateRanges, subtract and getSlots (packages/features/schedules/lib/date-ranges.ts and slots.ts). Weekly hours,
  date overrides, trips in other zones, time off, busy times, the minimum notice and how the times line up are all
  Cal.com's code. Cal.com's own 93 tests for those two files pass against this build (tests/test_world_booking.py runs
  them).
* busy_times is a line-for-line port of the bookings part of packages/features/busyTimes/services/getBusyTimes.ts:
  each booking blocks its own time plus the buffers of both event types, and a seat in a group event doesn't block until
  the seats are full.

Node is needed for slots(); without it world_booking.py uses its own slot code, which gives the same times for plain
hours (tests/test_world_booking.py checks both). The child gets only PATH, HOME, the locale and TZ=UTC (Cal.com's
servers and tests run in UTC; some of its date code reads the process's zone), so no key reaches it.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from datetime import datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUN = HERE / "run.mjs"
GENERATED = json.loads((HERE / "GENERATED.json").read_text(encoding="utf-8"))
SOURCE = GENERATED["source"]
KEEP_ENV = ("PATH", "HOME", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR", "SYSTEMROOT")


class CalcomError(Exception):
    pass


def node_path() -> str | None:
    return os.environ.get("CALCOM_NODE") or shutil.which("node")


def slots(ask: dict, timeout: float = 15) -> list:
    """Free start times (ISO, UTC) from Cal.com's buildDateRanges, subtract and getSlots. Raises CalcomError."""
    node = node_path()
    if not node:
        raise CalcomError("Cal.com's slot code runs in Node, and Node isn't installed on this server.")
    env = {k: os.environ[k] for k in KEEP_ENV if k in os.environ}
    env["TZ"] = "UTC"
    try:
        done = subprocess.run([node, str(RUN)], input=json.dumps(ask), capture_output=True, text=True,
                              timeout=timeout, env=env, cwd=str(HERE))
    except subprocess.TimeoutExpired:
        raise CalcomError("Cal.com's slot code took too long and was stopped.") from None
    try:
        out = json.loads(done.stdout or "")
    except ValueError:
        last = (done.stderr or "").strip().splitlines()[-1:] or ["no output"]
        raise CalcomError("Cal.com's slot code stopped with an error: " + last[0][:300]) from None
    if not out.get("ok"):
        raise CalcomError(out.get("error") or "Cal.com's slot code refused that.")
    return out["slots"]


# --- packages/features/busyTimes/services/getBusyTimes.ts (the bookings part) --------------------------------------

def busy_times(bookings: list, event_type_id, before_event_buffer: int, after_event_buffer: int, event_type_of) -> list:
    """The busy times of these bookings for the event type being booked, as getBusyTimes makes them.

    bookings: dicts with start and end (datetimes). event_type_of(booking) gives that booking's event type as
    {"id", "before", "after", "seats"}, or None. before_event_buffer and after_event_buffer are the buffers of the event
    type being booked (getBusyTimes' own beforeEventBuffer and afterEventBuffer). Returns [(start, end)].
    """
    booking_seat_count_map: dict = {}
    busy = []
    for booking in bookings:
        start_time, end_time = booking["start"], booking["end"]
        event_type = event_type_of(booking)

        minutes_to_block_before_event = ((event_type or {}).get("before") or 0) + (after_event_buffer or 0)
        minutes_to_block_after_event = ((event_type or {}).get("after") or 0) + (before_event_buffer or 0)

        if event_type and (event_type.get("seats") or 1) > 1:   # rest._count?.seatsReferences
            booked_at = f"{start_time.isoformat()}<>{end_time.isoformat()}"
            booking_seat_count_map[booked_at] = booking_seat_count_map.get(booked_at, 0) + 1
            # Seat references on the current event are non-blocking until the event is fully booked.
            if (booking_seat_count_map[booked_at] < (event_type.get("seats") or 1)
                    and event_type_id == event_type.get("id")):
                # then we ONLY add the before/after buffer times as busy times.
                if minutes_to_block_before_event:
                    busy.append((start_time - timedelta(minutes=minutes_to_block_before_event), start_time))
                if minutes_to_block_after_event:
                    busy.append((end_time, end_time + timedelta(minutes=minutes_to_block_after_event)))
                continue
            # if it does get blocked at this point; we remove the bookingSeatCountMap entry
            del booking_seat_count_map[booked_at]
        busy.append((start_time - timedelta(minutes=minutes_to_block_before_event),
                     end_time + timedelta(minutes=minutes_to_block_after_event)))
    return busy


def iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")
