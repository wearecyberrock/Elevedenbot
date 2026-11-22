"""Booking pages (Cal.com · assimilated): event types, free times and public booking (2026-11-17).

Everything runs on a fixed clock so the times are the same every run. The free times come from Cal.com's own slot code
(webui/api/calcom) when Node is installed, as on this Mac, so the tests above the Cal.com section check that code
through the World's booking pages. Cal.com's own 93 tests for it run here too, and the World's own slot code (used
without Node) is checked against it.
"""
import json
import re
import shutil
import subprocess
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode, unquote

import pytest

ROOT = Path(__file__).resolve().parents[1]
JS = (ROOT / "static" / "assimilis-notes.js").read_text(encoding="utf-8")
CSS = (ROOT / "static" / "assimilis-notes.css").read_text(encoding="utf-8")
CATALOG = json.loads((ROOT / "static" / "assimilis-plugins.json").read_text(encoding="utf-8"))
NOW = datetime(2026, 11, 16, 8, 0, tzinfo=timezone.utc)        # a Monday, 08:00 in London (UTC in winter)


@pytest.fixture()
def wb(tmp_path, monkeypatch):
    monkeypatch.setenv("ASSIMILIS_BOOKING_DIR", str(tmp_path))
    from api import world_booking
    return world_booking


def make(wb, **over):
    t = {"title": "Intro call", "on": True, "lengths": [30], "notice": 60, "window": 14, "tz": "Europe/London"}
    t.update(over)
    out, code = wb.handle({"op": "new_type", "type": t}, NOW)
    assert code == 200, out
    return out["type"]


def slots_on(wb, t, day, length=None):
    data = wb._load()
    t = next(x for x in data["types"] if x["id"] == t["id"])
    return [s.strftime("%H:%M") for s in wb.free_slots(t, data, length or t["lengths"][0], day, 1, NOW)]


def post(wb, t, **form):
    """Book like a browser: POST, then follow the 303 to the booker's own link."""
    st, body, h = wb.public_post(t["token"], urlencode(form).encode(), NOW)
    if st != 303:
        return st, body, h
    q = {k: [v] for k, v in (x.split("=", 1) for x in h["Location"].lstrip("?").split("&"))}
    q = {k: [unquote(v[0])] for k, v in q.items()}
    return wb.public_get(t["token"], q, NOW)


def test_hours_notice_and_the_working_week(wb):
    t = make(wb)
    assert slots_on(wb, t, date(2026, 11, 16))[0] == "09:00"           # notice is 60 min: 09:00 is fine at 08:00
    assert slots_on(wb, t, date(2026, 11, 16))[-1] == "16:30"           # the last 30 minutes end at 17:00
    assert slots_on(wb, t, date(2026, 11, 21)) == []                    # Saturday is off by default
    assert len(slots_on(wb, t, date(2026, 11, 17))) == 16
    t2 = make(wb, title="Long chat", lengths=[60], interval=30)
    assert slots_on(wb, t2, date(2026, 11, 17))[:3] == ["09:00", "09:30", "10:00"]   # a 60-minute event every 30 minutes


def test_time_zones_and_daylight_saving(wb):
    t = make(wb, tz="America/New_York", window=60)
    # New York's 09:00 is 14:00 UTC in winter; on 2027-03-15 (after the change) it is 13:00 UTC.
    assert slots_on(wb, t, date(2026, 11, 17))[0] == "14:00"
    data = wb._load()
    t = data["types"][0]
    t["window"] = 200
    later = wb.free_slots(t, data, 30, date(2027, 3, 15), 1, NOW)
    assert later[0].strftime("%H:%M") == "13:00"


def test_overrides_buffers_limits_and_seats(wb):
    t = make(wb, overrides={"2026-11-17": [], "2026-11-18": [["13:00", "14:00"]]}, before=15, after=15)
    assert slots_on(wb, t, date(2026, 11, 17)) == []                    # a day off
    assert slots_on(wb, t, date(2026, 11, 18)) == ["13:00", "13:30"]    # other hours that day
    st, body, _ = post(wb, t, slot="2026-11-19T10:00:00Z", len=30, name="Ada", email="ada@example.com", tz="Europe/London")
    assert st == 200 and "Booked" in body
    left = slots_on(wb, t, date(2026, 11, 19))
    assert "10:00" not in left and "09:30" not in left and "10:30" not in left and "09:00" in left and "11:00" in left
    t2 = make(wb, title="Workshop", per_day=1)
    post(wb, t2, slot="2026-11-20T09:00:00Z", len=30, name="Bo", email="bo@example.com")
    assert slots_on(wb, t2, date(2026, 11, 20)) == []                   # one a day
    t4 = make(wb, title="Calls", lengths=[30, 60], minutes_day=60)
    post(wb, t4, slot="2026-11-24T09:00:00Z", len=30, name="Di", email="di@example.com")
    assert slots_on(wb, t4, date(2026, 11, 24), 30) and not slots_on(wb, t4, date(2026, 11, 24), 60)   # 30 of 60 used
    t3 = make(wb, title="Class", seats=2, lengths=[60], overrides={"2026-11-23": [["09:00", "10:00"]]})
    for who in ("a", "b"):
        assert post(wb, t3, slot="2026-11-23T09:00:00Z", len=60, name=who, email=f"{who}@example.com")[0] == 200
    assert slots_on(wb, t3, date(2026, 11, 23)) == []                   # both seats taken
    assert post(wb, t3, slot="2026-11-23T09:00:00Z", len=60, name="c", email="c@example.com")[0] == 400


def test_the_public_page_and_booking_flow(wb):
    t = make(wb, questions=[{"label": "What's it about?", "required": True}], location="https://meet.example/room")
    st, body, h = wb.public_get(t["token"], {}, NOW)                    # no zone yet: the nonce'd script picks it
    nonce = re.search(r"'nonce-([^']+)'", h["Content-Security-Policy"]).group(1)
    assert f'<script nonce="{nonce}">' in body and "default-src 'none'" in h["Content-Security-Policy"]
    st, body, h = wb.public_get(t["token"], {"tz": ["Asia/Tokyo"]}, NOW)
    assert st == 200 and "script-src 'none'" in h["Content-Security-Policy"] and "<script" not in body
    assert "18:00" in body                                              # 09:00 London is 18:00 in Tokyo
    assert "meet.example" not in body                                   # the meeting link only after booking
    slot = unquote(re.search(r"slot=([^&\"]+)", body).group(1))
    st, form, _ = wb.public_get(t["token"], {"tz": ["Asia/Tokyo"], "slot": [slot]}, NOW)
    assert 'name="website"' in form and "What&#x27;s it about?" in form
    assert post(wb, t, slot=slot, len=30, name="Ada", email="ada@example.com")[0] == 400       # the question is needed
    assert post(wb, t, slot=slot, len=30, name="Ada", email="not-an-email", q1="x")[0] == 400
    assert post(wb, t, slot=slot, len=30, name="Ada", email="ada@example.com", q1="x", website="spam")[0] == 400
    st, done, _ = post(wb, t, slot=slot, len=30, name="Ada", email="ada@example.com", q1="Pricing", tz="Asia/Tokyo")
    assert st == 200 and "Booked" in done and "Keep this page" in done and "meet.example/room" in done
    secret = re.search(r'name="manage" value="([^"]+)"', done).group(1)
    first = wb.public_post(t["token"], urlencode({"slot": slot, "len": 30, "name": "Cy", "email": "cy@example.com", "q1": "x"}).encode(), NOW)
    assert first[0] == 400                                              # a reload of the form can't book twice
    st, _, h = wb.public_post(t["token"], urlencode({"manage": secret, "op": "cancel_nothing"}).encode(), NOW)
    assert st == 400
    assert slot not in re.findall(r'name="slot" value="([^"]+)"', done)  # "Move it to" never offers its own time
    assert post(wb, t, slot=slot, len=30, name="Bo", email="bo@example.com", q1="x")[0] == 400  # taken now
    st, cal, h = wb.public_get(t["token"], {"ics": [secret]}, NOW)
    assert "BEGIN:VEVENT" in cal and "DTSTART:" in cal and h["Content-Type"].startswith("text/calendar")
    owner = wb.handle({"op": "state"}, NOW)[0]
    assert owner["upcoming"][0]["answers"] == {"q1": "Pricing"} and "secret" not in owner["upcoming"][0]
    new = re.findall(r'name="slot" value="([^"]+)"', done)[0]
    st, _, h = wb.public_post(t["token"], urlencode({"manage": secret, "op": "move", "slot": new}).encode(), NOW)
    assert st == 303 and h["Location"].startswith("?manage=" + secret) and wb._load()["bookings"][0]["start"] == new
    st, _, h = wb.public_post(t["token"], urlencode({"manage": secret, "op": "cancel"}).encode(), NOW)
    assert st == 303 and wb._load()["bookings"][0]["status"] == "cancelled"
    assert "Cancelled" in wb.public_get(t["token"], {"manage": [secret]}, NOW)[1]


def test_host_confirmation_and_the_owner_controls(wb):
    t = make(wb, confirm=True)
    st, body, _ = post(wb, t, slot="2026-11-17T09:00:00Z", len=30, name="Ada", email="ada@example.com")
    assert "Asked: the host confirms it" in body
    b = wb.handle({"op": "state"}, NOW)[0]["upcoming"][0]
    assert b["status"] == "pending"
    assert "09:00" not in slots_on(wb, t, date(2026, 11, 17))          # a pending booking holds the time
    assert wb.handle({"op": "set_booking", "id": b["id"], "status": "confirmed"}, NOW)[0]["booking"]["status"] == "confirmed"
    assert wb.handle({"op": "set_booking", "id": b["id"], "status": "confirmed"}, NOW)[1] == 400
    assert wb.handle({"op": "set_booking", "id": b["id"], "status": "cancelled"}, NOW)[0]["booking"]["cancelled_by"] == "host"
    assert "09:00" in slots_on(wb, t, date(2026, 11, 17))


def test_a_link_that_is_off_or_replaced_shows_nothing(wb):
    t = make(wb)
    old = t["token"]
    new = wb.handle({"op": "new_link", "id": t["id"]}, NOW)[0]["type"]["token"]
    assert new != old and wb.public_get(old, {"tz": ["UTC"]}, NOW)[0] == 404
    assert wb.public_get(new, {"tz": ["UTC"]}, NOW)[0] == 200
    wb.handle({"op": "save_type", "id": t["id"], "type": {"on": False}}, NOW)
    assert wb.public_get(new, {"tz": ["UTC"]}, NOW)[0] == 404
    for bad in ("short", "../../etc", "a" * 70, "x<script>yyyyyyyyyyyyyyyy"):
        assert wb.public_get(bad, {}, NOW)[0] == 404
    assert wb.handle({"op": "delete_type", "id": t["id"]}, NOW) == ({"ok": True}, 200)


def test_what_the_owner_types_is_checked_and_escaped(wb):
    for bad in ({"hours": {"mon": [["17:00", "09:00"]]}}, {"hours": {"mon": [["9am", "5pm"]]}},
                {"hours": {"mon": [["09:00", "12:00"], ["11:00", "13:00"]]}}, {"overrides": {"25/12": []}}, {"title": ""}):
        assert wb.handle({"op": "new_type", "type": {"title": "x", **bad}}, NOW)[1] == 400, bad
    t = make(wb, title='<script>alert(1)</script>"', description="<img src=x onerror=alert(1)>", tz="Not/AZone")
    assert t["tz"] == "UTC"
    body = wb.public_get(t["token"], {"tz": ["UTC"]}, NOW)[1]
    assert "<script>alert(1)" not in body and "&lt;script&gt;" in body and "<img src=x" not in body
    st, body, _ = wb.public_get(t["token"], {"tz": ['"><script>alert(1)</script>']}, NOW)
    assert "<script>alert(1)" not in body


def test_the_route_auth_nginx_catalog_and_notice():
    routes = (ROOT / "api" / "routes.py").read_text(encoding="utf-8")
    assert 'if parsed.path == "/api/world/booking":' in routes and "world_booking.public_get(" in routes
    assert "world_booking.public_post(" in routes and 'handler.send_header("Referrer-Policy", "no-referrer")' in routes
    auth = (ROOT / "api" / "auth.py").read_text(encoding="utf-8")
    assert "parsed.path.startswith('/api/public/book/')" in auth
    for name in ("assimilis-nginx-site.conf", "nginx-site.conf"):
        conf = (ROOT / "deployment" / name).read_text(encoding="utf-8")
        assert "limit_req_zone $binary_remote_addr zone=assimilis_book:10m rate=30r/m;" in conf
        loc = conf[conf.index("location ~ ^/book/"):]
        loc = loc[:loc.index("\n    }") + 6]
        assert "limit_req zone=assimilis_book" in loc and 'proxy_set_header Cookie "";' in loc and "$is_args$args" in loc
        assert 'proxy_set_header X-Assimilis-Owner "";' in loc and "limit_except GET POST" in loc
    spec = next(p for p in CATALOG["plugins"] if p["id"] == "calcom")
    assert spec["native"] == "booking" and spec["licence"] == "MIT"
    notice = (ROOT.parent / "NOTICE.md").read_text(encoding="utf-8")
    assert "Cal.com (calcom/cal.diy" in notice and "dayjs 1.11.2" in notice


def test_the_card():
    assert "PLUG_NATIVE.booking = {" in JS and "const bookBusy = new Set();" in JS
    card = JS[JS.index("  function bookHtml(obj, spec, full) {"):JS.index("  async function bookSave(objId) {")]
    assert "escHtml(" in card and "location.origin + '/book/'" in JS
    block = CSS[CSS.index("/* Booking pages"):CSS.index("/* end of the booking pages */")]
    assert "#" not in block and "animation" not in block and "transition" not in block


# --- Pass 2 (2026-11-17): repeats, a video room per booking, time off, trips and embedding ----------------------

def test_repeats_book_all_or_nothing_and_cancel_the_rest(wb):
    t = make(wb, repeat_max=4, repeat_weeks=1, window=7)
    slot = "2026-11-17T10:00:00Z"                                        # Tuesday 10:00 London
    st, body, _ = post(wb, t, slot=slot, len=30, name="Ana", email="ana@example.com", repeat=3, tz="Europe/London")
    assert st == 200 and "Repeats: 1 of 3" in body
    mine = sorted((b for b in wb._load()["bookings"]), key=lambda b: b["start"])
    assert [b["start"] for b in mine] == ["2026-11-17T10:00:00Z", "2026-11-24T10:00:00Z", "2026-12-01T10:00:00Z"]
    assert len({b["series"] for b in mine}) == 1 and [b["occurrence"] for b in mine] == [1, 2, 3]   # past the 7-day window
    # One busy week books nothing at all.
    wb.handle({"op": "save_away", "away": [{"from": "2026-12-08", "to": "2026-12-08", "note": "Dentist"}]}, NOW)
    st, body, _ = wb.public_post(t["token"], urlencode({"slot": "2026-11-17T11:00:00Z", "len": 30, "name": "Bo",
                                                        "email": "bo@example.com", "repeat": 4}).encode(), NOW)
    assert st == 400 and "nothing was booked" in body and len(wb._load()["bookings"]) == 3
    # Cancelling the second cancels it and the third, not the first.
    second = mine[1]
    wb.manage(second["secret"], "cancel_series", {}, NOW)
    assert [b["status"] for b in sorted(wb._load()["bookings"], key=lambda b: b["start"])] == ["confirmed", "cancelled", "cancelled"]
    # The calendar file has every time of the series.
    st, cal, h = wb.public_get(t["token"], {"ics": [mine[0]["secret"]]}, NOW)
    assert cal.count("BEGIN:VEVENT") == 3 and cal.count("STATUS:CANCELLED") == 2
    # The picker shows only when more than one time may be booked.
    q = {"slot": ["2026-11-18T12:00:00Z"], "len": ["30"], "tz": ["Europe/London"]}
    assert 'name="repeat"' in wb.public_get(t["token"], q, NOW)[1]
    once = make(wb, repeat_max=1)
    st, page, _ = wb.public_get(once["token"], q, NOW)
    assert st == 200 and 'name="email"' in page and 'name="repeat"' not in page


def test_monthly_repeats_keep_the_date(wb):
    t = make(wb, repeat_max=3, repeat_weeks=1, repeat_unit="month", window=7)
    q = {"slot": ["2026-11-18T10:00:00Z"], "len": ["30"], "tz": ["Europe/London"]}
    assert "3 times, every month" in wb.public_get(t["token"], q, NOW)[1]
    st, body, _ = post(wb, t, slot="2026-11-18T10:00:00Z", len=30, name="Ana", email="ana@example.com", repeat=3, tz="Europe/London")
    assert st == 200 and "Repeats: 1 of 3" in body
    starts = sorted(b["start"] for b in wb._load()["bookings"])
    assert starts == ["2026-11-18T10:00:00Z", "2026-12-18T10:00:00Z", "2027-01-18T10:00:00Z"]   # Wed, Fri, Mon
    # The 31st falls back to a shorter month's last day.
    assert wb._add_months(datetime(2027, 1, 31, 9, 0), 1) == datetime(2027, 2, 28, 9, 0)
    assert wb._add_months(datetime(2026, 12, 15, 9, 0), 2) == datetime(2027, 2, 15, 9, 0)


def test_a_video_room_for_each_booking(wb):
    t = make(wb, video="jitsi", location="Online")
    post(wb, t, slot="2026-11-17T10:00:00Z", len=30, name="Ana", email="ana@example.com")
    st, body, _ = post(wb, t, slot="2026-11-17T11:00:00Z", len=30, name="Bo", email="bo@example.com")
    rooms = [b["meet"] for b in wb._load()["bookings"]]
    assert len(set(rooms)) == 2 and all(re.match(r"^https://meet\.jit\.si/Assimilis-[0-9a-f]{24}$", r) for r in rooms)
    assert rooms[1] in body                                             # shown on the booker's page
    assert make(wb, title="No video")["video"] == ""


def test_time_off_and_trips_cover_every_event_type(wb):
    t = make(wb)
    out, code = wb.handle({"op": "save_away", "away": [{"from": "2026-11-18", "to": "2026-11-19", "note": "Holiday"}]}, NOW)
    assert code == 200 and out["away"][0]["note"] == "Holiday"
    assert slots_on(wb, t, date(2026, 11, 18)) == [] and slots_on(wb, t, date(2026, 11, 19)) == []
    assert slots_on(wb, t, date(2026, 11, 20))[0] == "09:00"
    wb.handle({"op": "save_travel", "travel": [{"from": "2026-11-20", "to": "2026-11-20", "tz": "America/New_York"}]}, NOW)
    assert slots_on(wb, t, date(2026, 11, 20))[0] == "14:00"           # 09:00 in New York, shown in London time
    assert wb.handle({"op": "state"}, NOW)[0]["travel"][0]["tz"] == "America/New_York"
    for bad in ([{"from": "2026-11-20", "to": "2026-11-19"}], [{"from": "soon"}]):
        assert wb.handle({"op": "save_away", "away": bad}, NOW)[1] == 400
    assert wb.handle({"op": "save_travel", "travel": [{"from": "2026-11-20", "tz": "Mars/Base"}]}, NOW)[1] == 400


def test_embedding_only_on_the_sites_the_owner_lists(wb):
    t = make(wb, embed="https://shop.example.com, https://example.org/")
    assert t["embed"] == ["https://shop.example.com", "https://example.org"]
    st, body, h = wb.public_get(t["token"], {"tz": ["Europe/London"], "embed": ["1"]}, NOW)
    assert "frame-ancestors 'self' https://shop.example.com https://example.org" in h["Content-Security-Policy"]
    assert "embed=1" in body                                             # links keep it framed
    st, body, h = wb.public_get(t["token"], {"tz": ["Europe/London"]}, NOW)
    assert h["Content-Security-Policy"].endswith("frame-ancestors 'self'")
    plain = make(wb, title="Not embeddable")
    st, body, h = wb.public_get(plain["token"], {"tz": ["Europe/London"], "embed": ["1"]}, NOW)
    assert h["Content-Security-Policy"].endswith("frame-ancestors 'self'")
    st, _, h = wb.public_post(t["token"], urlencode({"slot": "2026-11-17T10:00:00Z", "len": 30, "name": "Ana",
                                                     "email": "ana@example.com", "embed": "1"}).encode(), NOW)
    assert st == 303 and "embed=1" in h["Location"] and "https://shop.example.com" in h["Content-Security-Policy"]
    for bad in ("http://shop.example.com", "https://x.example.com/path", "javascript:alert(1)"):
        out, code = wb.handle({"op": "new_type", "type": {"title": "x", "embed": [bad]}}, NOW)
        assert code == 400, bad


# --- Cal.com's own slot code (copy-first, 2026-11-17) ---

NODE = shutil.which("node")
needs_node = pytest.mark.skipif(not NODE, reason="Node isn't installed: Cal.com's slot code runs in Node")
CALCOM = ROOT / "api" / "calcom"


@needs_node
def test_calcoms_own_slot_tests_pass(tmp_path):
    """Cal.com's tests for date-ranges.ts and slots.ts, against the copy here, in UTC as Cal.com runs them."""
    gen = subprocess.run([NODE, str(ROOT / "scripts" / "gen_calcom.mjs"), "--tests", str(tmp_path)],
                         capture_output=True, text=True, timeout=60)
    if gen.returncode and "stripTypeScriptTypes" in gen.stderr:
        pytest.skip("This Node can't erase TypeScript types (it needs 22.13 or later)")
    assert gen.returncode == 0, gen.stderr
    run = lambda: subprocess.run([NODE, "--test", *sorted(str(t) for t in tmp_path.rglob("*.test.*"))], capture_output=True, text=True, timeout=240,
                                 env={"PATH": "", "TZ": "UTC"})
    done = run()
    # One of Cal.com's tests times itself ("handles hundreds of date ranges efficiently", under 3 s; 0.4 to 1.1 s on this
    # Mac). On a machine busy with other work it can go over, so when that is the only failure the suite runs once more.
    if done.returncode and re.search(r"^(?:ℹ|#) fail 1$", done.stdout, re.M) and "handles hundreds of date ranges efficiently" in done.stdout:
        done = run()
    assert done.returncode == 0, done.stdout[-3000:]
    assert re.search(r"^(?:ℹ|#) pass 93$", done.stdout, re.M) and re.search(r"^(?:ℹ|#) fail 0$", done.stdout, re.M) and re.search(r"^(?:ℹ|#) skipped 2$", done.stdout, re.M)   # 2 skipped by Cal.com


@needs_node
def test_the_slot_code_is_what_the_originals_give():
    made = json.loads((CALCOM / "GENERATED.json").read_text(encoding="utf-8"))
    major = subprocess.run([NODE, "-p", "process.versions.node.split('.')[0]"], capture_output=True, text=True).stdout.strip()
    if major != made["node"] or not (ROOT.parent / "components" / "calcom" / "packages").is_dir():
        pytest.skip(f"Made with Node {made['node']} from components/calcom; this is Node {major}")
    done = subprocess.run([NODE, str(ROOT / "scripts" / "gen_calcom.mjs"), "--check"], capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stdout
    cal = json.loads((ROOT.parent / "components" / "calcom" / "SOURCE.json").read_text(encoding="utf-8"))
    dj = json.loads((ROOT.parent / "components" / "dayjs" / "SOURCE.json").read_text(encoding="utf-8"))
    assert made["source"]["commit"] == cal["commit"] and made["dayjs"]["commit"] == dj["commit"]
    # The SOURCE.json records now say more than the licence's name ("MIT (original LICENSE preserved unchanged)").
    assert cal["licence"].split(" (")[0] == dj["licence"].split(" (")[0] == "MIT" and dj["tag"] == "v1.11.2"
    pinned = json.loads((ROOT.parent / "components" / "calcom" / "packages" / "dayjs" / "package.json").read_text(encoding="utf-8"))
    assert pinned["dependencies"]["dayjs"] == "1.11.2"                        # the dayjs Cal.com pins


@needs_node
def test_calcom_lines_the_times_up_and_ours_follows_without_node(wb, monkeypatch):
    """Hours from 09:05: Cal.com starts 60-minute times on the hour (slots.ts); the World's own code started at 09:05."""
    t = make(wb, lengths=[60], hours={"tue": [["09:05", "12:00"]]})
    assert slots_on(wb, t, date(2026, 11, 17)) == ["10:00", "11:00"]
    monkeypatch.setattr(wb.calcom, "node_path", lambda: None)
    assert slots_on(wb, t, date(2026, 11, 17)) == ["09:05", "10:05"]


@needs_node
def test_without_node_the_worlds_own_code_gives_the_same_plain_week(wb, monkeypatch):
    t = make(wb, before=10, after=5, overrides={"2026-11-18": [], "2026-11-19": [["13:00", "15:00"]]})
    post(wb, t, slot="2026-11-17T10:00:00Z", len=30, name="Ada", email="ada@example.com", tz="Europe/London")
    data = wb._load()
    t = data["types"][0]
    calcom_times = wb.free_slots(t, data, 30, date(2026, 11, 16), 7, NOW)
    monkeypatch.setattr(wb.calcom, "node_path", lambda: None)
    assert wb.free_slots(t, data, 30, date(2026, 11, 16), 7, NOW) == calcom_times and len(calcom_times) > 40


@needs_node
def test_a_failed_run_falls_back_and_says_so(wb, monkeypatch, caplog):
    t = make(wb)
    monkeypatch.setattr(wb.calcom, "RUN", CALCOM / "missing.mjs")
    with caplog.at_level("WARNING"):
        assert slots_on(wb, t, date(2026, 11, 16))[0] == "09:00"
    assert "Cal.com's slot code failed" in caplog.text


def test_busy_times_follow_calcoms_rule():
    """packages/features/busyTimes/services/getBusyTimes.ts: both event types' buffers, and seats."""
    from api import calcom
    at = lambda h, m=0: datetime(2026, 12, 1, h, m, tzinfo=timezone.utc)
    types = {"a": {"id": "a", "before": 10, "after": 20, "seats": 1}, "g": {"id": "g", "before": 0, "after": 15, "seats": 3}}
    of = lambda b: types.get(b.get("type"))
    one = [{"start": at(10), "end": at(11), "type": "a"}]
    # booking type a for a type with 5 before and 7 after: 10 + 7 before it, 20 + 5 after it
    assert calcom.busy_times(one, "x", 5, 7, of) == [(at(9, 43), at(11, 25))]
    assert calcom.busy_times([{"start": at(10), "end": at(11), "type": "gone"}], "x", 5, 7, of) == [(at(9, 53), at(11, 5))]
    seats = [{"start": at(14), "end": at(15), "type": "g"} for _ in range(3)]
    # the same group event: the first two seats don't block, only the buffer after; the third fills it
    assert calcom.busy_times(seats, "g", 0, 0, of) == [(at(15), at(15, 15)), (at(15), at(15, 15)), (at(14), at(15, 15))]
    # another event type: a seated booking blocks at once
    assert calcom.busy_times(seats[:1], "a", 0, 0, of) == [(at(14), at(15, 15))]


@needs_node
def test_the_stand_ins_say_when_they_are_not_enough():
    done = subprocess.run([NODE, "--input-type=module", "-e",
                           "import { z } from './shims/zod.mjs'; import { withReporting } from './shims/sentryWrapper.mjs';"
                           "const out = [z.string().transform((s) => s.length).parse('abc'), withReporting(() => 7, 'f')()];"
                           "for (const f of [() => z.number(), () => withReporting(() => 1, ' ')]) { try { f(); out.push('no error'); } catch (e) { out.push(e.message); } }"
                           "console.log(JSON.stringify(out));"], capture_output=True, text=True, timeout=60, cwd=str(CALCOM))
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout) == [3, 7, "zod stand-in: z.number isn't covered (webui/api/calcom/shims/zod.mjs)",
                                       "withReporting requires a non-empty name parameter"]
