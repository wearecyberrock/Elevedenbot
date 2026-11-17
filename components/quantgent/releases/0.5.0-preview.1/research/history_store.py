"""Part A 1.1: a local OHLC history store with gap handling (SQLite, standard library).

The store never talks to the network itself. backfill() takes a `fetch_page`
callable (deriv_ws.PublicSocket.candles in production, a fixture reader in tests),
so the maths downstream always runs on the same plain candle dicts:
{t: epoch seconds of the candle open, o, h, l, c}.

* upsert(): idempotent inserts keyed on (symbol, granularity, t); a candle that
  arrives again replaces the stored one (the last, still-forming candle changes).
* backfill(): pages backwards from `end` to `start` until the broker returns no
  older candles, so a re-run only fills what is missing.
* gaps(): every hole longer than one candle, classified as `weekend`,
  `daily_break` (Deriv's metals close for about an hour a day) or `unexpected`.
  Unexpected gaps are reported, never filled with invented prices.
* load(): candles for research, with an `upto` cut-off for point-in-time reads
  and the still-forming last candle dropped unless asked for.
* CSV export/import (optionally gzipped) for recorded fixtures.
"""
from __future__ import annotations

import csv
import gzip
import io
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Iterable

SCHEMA = """
CREATE TABLE IF NOT EXISTS ticks (
  symbol TEXT NOT NULL, t INTEGER NOT NULL, price REAL NOT NULL,
  PRIMARY KEY (symbol, t)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS candles (
  symbol TEXT NOT NULL, granularity INTEGER NOT NULL, t INTEGER NOT NULL,
  o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL,
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (symbol, granularity, t)
) WITHOUT ROWID;
"""


def validate(c: dict) -> None:
    if not (c["l"] <= min(c["o"], c["c"]) and c["h"] >= max(c["o"], c["c"]) and c["l"] > 0):
        raise ValueError(f"inconsistent candle at {c['t']}: {c}")


class Store:
    def __init__(self, path: str | Path = ":memory:"):
        self.db = sqlite3.connect(str(path))
        self.db.executescript(SCHEMA)

    def close(self) -> None:
        self.db.close()

    def upsert(self, symbol: str, granularity: int, candles: Iterable[dict], fetched_at: int | None = None) -> int:
        now = int(fetched_at if fetched_at is not None else time.time())
        rows = []
        for c in candles:
            validate(c)
            if c["t"] % granularity:
                raise ValueError(f"candle time {c['t']} is not aligned to {granularity}s")
            rows.append((symbol, granularity, int(c["t"]), c["o"], c["h"], c["l"], c["c"], now))
        with self.db:
            self.db.executemany("INSERT OR REPLACE INTO candles VALUES (?,?,?,?,?,?,?,?)", rows)
        return len(rows)

    def load(self, symbol: str, granularity: int, *, since: int | None = None, upto: int | None = None,
             include_forming: bool = False, now: int | None = None) -> list[dict]:
        """Candles oldest first. `upto` keeps candles that had CLOSED by that time (point-in-time)."""
        q = "SELECT t,o,h,l,c FROM candles WHERE symbol=? AND granularity=?"
        args: list = [symbol, granularity]
        if since is not None:
            q += " AND t>=?"
            args.append(since)
        cutoff = upto if upto is not None else (None if include_forming else int(now if now is not None else time.time()))
        if cutoff is not None:
            q += " AND t+?<=?"
            args += [granularity, cutoff]
        rows = self.db.execute(q + " ORDER BY t", args).fetchall()
        return [dict(t=r[0], o=r[1], h=r[2], l=r[3], c=r[4]) for r in rows]

    def span(self, symbol: str, granularity: int) -> tuple[int, int, int] | None:
        r = self.db.execute("SELECT MIN(t), MAX(t), COUNT(*) FROM candles WHERE symbol=? AND granularity=?",
                            (symbol, granularity)).fetchone()
        return None if r[2] == 0 else (r[0], r[1], r[2])

    # -- ticks (synthetic indices) ----------------------------------------
    def upsert_ticks(self, symbol: str, ticks: Iterable[tuple[int, float]]) -> int:
        rows = [(symbol, int(t), float(p)) for t, p in ticks if p > 0]
        with self.db:
            self.db.executemany("INSERT OR REPLACE INTO ticks VALUES (?,?,?)", rows)
        return len(rows)

    def load_ticks(self, symbol: str) -> list[tuple[int, float]]:
        return [tuple(r) for r in self.db.execute("SELECT t, price FROM ticks WHERE symbol=? ORDER BY t", (symbol,))]

    # -- CSV -------------------------------------------------------------
    def export_csv(self, symbol: str, granularity: int, path: str | Path, include_forming: bool = False,
                   now: int | None = None) -> int:
        rows = self.load(symbol, granularity, include_forming=include_forming, now=now)
        opener = gzip.open if str(path).endswith(".gz") else open
        with opener(path, "wt", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["t", "o", "h", "l", "c"])
            for r in rows:
                w.writerow([r["t"], repr(r["o"]), repr(r["h"]), repr(r["l"]), repr(r["c"])])
        return len(rows)

    def import_csv(self, symbol: str, granularity: int, path: str | Path) -> int:
        return self.upsert(symbol, granularity, read_csv(path), fetched_at=0)


def read_csv(path: str | Path) -> list[dict]:
    opener = gzip.open if str(path).endswith(".gz") else open
    with opener(path, "rt", newline="") as fh:
        return [dict(t=int(r["t"]), o=float(r["o"]), h=float(r["h"]), l=float(r["l"]), c=float(r["c"]))
                for r in csv.DictReader(fh)]


def backfill(store: Store, fetch_page: Callable[..., list[dict]], symbol: str, granularity: int, *,
             start: int, end: int, page: int = 500, max_pages: int = 400, pause: float = 0.0,
             stop_after_empty: int = 3) -> dict:
    """Page backwards from `end` to `start`. fetch_page(symbol, granularity, start=, end=, count=).

    Deriv's public feed returns at most ~670 candles per request and only about a
    year of history, so pages are small, `pause` spaces them out, and the walk stops
    after `stop_after_empty` windows in a row come back empty.
    """
    start -= start % granularity          # an unaligned start makes Deriv return a partial first candle
    got, pages, cursor, dropped, empty = 0, 0, end, 0, 0
    while cursor > start and pages < max_pages and empty < stop_after_empty:
        if pages and pause:
            time.sleep(pause)
        lo = max(start, cursor - page * granularity)
        lo -= lo % granularity
        raw = fetch_page(symbol, granularity, start=lo, end=cursor, count=page)
        batch = [c for c in raw if lo <= c["t"] <= cursor and c["t"] % granularity == 0]
        dropped += len(raw) - len(batch)
        pages += 1
        if batch:
            got += store.upsert(symbol, granularity, batch)
        oldest = min((c["t"] for c in batch), default=None)
        empty = 0 if batch else empty + 1                # the broker's history has run out
        if oldest is None:
            if lo == start:
                break
            cursor = lo                      # an empty window (e.g. a holiday): keep going back
            continue
        if oldest >= cursor:
            break
        cursor = min(oldest - granularity, lo) if oldest > lo else lo
        if lo == start:
            break
    return dict(candles=got, pages=pages, dropped_partial=dropped, span=store.span(symbol, granularity))


# -- gaps ---------------------------------------------------------------
def _utc(t: int) -> datetime:
    return datetime.fromtimestamp(t, tz=timezone.utc)


def classify_gap(t_from: int, t_to: int, granularity: int, daily_break_hours: tuple[int, ...] = (21, 22)) -> str:
    """Why candles are missing between t_from (last candle before) and t_to (next candle).

    weekend: the hole covers Saturday (UTC).
    daily_break: at most two missing hours, starting in the metals' daily break window.
    holiday_session: an early close from 16:00 UTC, possibly with a closed day, reopening
      at 00:00 UTC (Thanksgiving, Christmas, New Year, US Monday holidays).
    unexpected: anything else (a feed outage); reported, not filled.
    """
    a, b = _utc(t_from + granularity), _utc(t_to)
    span_days = (t_to - t_from) / 86400
    if span_days >= 1 and any(_utc(t_from + k * 3600).weekday() == 5 for k in range(int((t_to - t_from) / 3600) + 1)):
        return "weekend"
    if (t_to - t_from - granularity) <= 2 * 3600 and (a.hour in daily_break_hours or b.hour in daily_break_hours):
        return "daily_break"
    if span_days <= 2.5 and a.hour >= 16 and b.hour == 0:
        return "holiday_session"      # early close and/or a closed day (US market holidays), reopening at 00:00
    return "unexpected"


def gaps(candles: list[dict], granularity: int) -> list[dict]:
    out = []
    for prev, cur in zip(candles, candles[1:]):
        missing = (cur["t"] - prev["t"]) // granularity - 1
        if missing > 0:
            out.append(dict(after=prev["t"], before=cur["t"], missing=missing,
                            kind=classify_gap(prev["t"], cur["t"], granularity),
                            price_jump=cur["o"] - prev["c"]))
    return out


def gap_report(candles: list[dict], granularity: int) -> dict:
    g = gaps(candles, granularity)
    kinds: dict[str, int] = {}
    for x in g:
        kinds[x["kind"]] = kinds.get(x["kind"], 0) + 1
    return dict(candles=len(candles), gaps=len(g), by_kind=kinds,
                unexpected=[x for x in g if x["kind"] == "unexpected"][:20])


def resample(candles: list[dict], granularity: int) -> list[dict]:
    """Aggregate smaller candles into `granularity` buckets aligned to the epoch (e.g. H1 into H4)."""
    out: list[dict] = []
    for c in candles:
        b = c["t"] - c["t"] % granularity
        if out and out[-1]["t"] == b:
            o = out[-1]
            o["h"], o["l"], o["c"] = max(o["h"], c["h"]), min(o["l"], c["l"]), c["c"]
        else:
            out.append(dict(t=b, o=c["o"], h=c["h"], l=c["l"], c=c["c"]))
    return out


def backfill_ticks(store: Store, fetch_page: Callable[..., tuple], symbol: str, *, total: int, page: int = 5000,
                   end: int | None = None, pause: float = 0.0) -> dict:
    """Walk back from `end` (or now) collecting about `total` ticks, `page` at a time."""
    cursor: int | str = end if end is not None else "latest"
    got = pages = 0
    while got < total:
        if pages and pause:
            time.sleep(pause)
        batch, _pip = fetch_page(symbol, end=cursor, count=min(page, total - got))
        pages += 1
        if not batch:
            break
        got += store.upsert_ticks(symbol, batch)
        nxt = batch[0][0] - 1
        if cursor != "latest" and nxt >= cursor:
            break
        cursor = nxt
    return dict(ticks=got, pages=pages)


def write_ticks_csv(ticks: list[tuple[int, float]], path: str | Path) -> None:
    opener = gzip.open if str(path).endswith(".gz") else open
    with opener(path, "wt", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["t", "price"])
        w.writerows((t, repr(p)) for t, p in ticks)


def read_ticks_csv(path: str | Path) -> list[tuple[int, float]]:
    opener = gzip.open if str(path).endswith(".gz") else open
    with opener(path, "rt", newline="") as fh:
        return [(int(r["t"]), float(r["price"])) for r in csv.DictReader(fh)]


def to_csv_text(candles: list[dict]) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["t", "o", "h", "l", "c"])
    for r in candles:
        w.writerow([r["t"], r["o"], r["h"], r["l"], r["c"]])
    return buf.getvalue()
