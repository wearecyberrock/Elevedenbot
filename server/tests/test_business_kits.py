"""Business test: can Assimilis run each kind of business?

For every business kit (shop, restaurant, car parts, customer service, ads and
marketing, tradesman, accountant, law practice) this creates all of its records,
loads example data and runs the work that business does every day: selling,
recipes taking ingredients, part kits, refusing to oversell, tickets, campaigns,
jobs, a balanced ledger and billable time.
"""
import json
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from api import world_records as wr  # noqa: E402

KITS = json.loads((REPO / "static" / "assimilis-business-kits.json").read_text(encoding="utf-8"))


@pytest.fixture(autouse=True)
def root(tmp_path, monkeypatch):
    monkeypatch.setattr(wr, "_root", lambda: tmp_path)
    return tmp_path


def setup_kit(kit_id):
    """Create every collection of a kit (as the canvas does) and load its examples."""
    kit = KITS["kits"][kit_id]
    ids = {}
    for i, o in enumerate(kit["objects"]):
        cid = f"{kit_id}-{o['template']}-{i}"
        tpl = KITS["templates"][o["template"]]
        wr.create(cid, o["title"], tpl["fields"], o["template"])
        ids.setdefault(o["template"], cid)
    for template, rows in KITS["samples"].get(kit_id, {}).items():
        for r in rows:
            wr.add(ids[template], r, by="test")
    return ids


def rows(cid, key="name"):
    return {r.get(key): r for r in wr.get(cid)["rows"]}


def test_every_kit_has_working_records():
    assert set(KITS["kits"]) >= {"retail", "restaurant", "car_parts", "customer_service", "marketing",
                                 "tradesman", "accountant", "lawyer"}
    for kit_id, kit in KITS["kits"].items():
        assert kit["brain"]["role"] and kit["words"], kit_id
        ids = setup_kit(kit_id)
        for cid in ids.values():
            assert wr.get(cid)["schema"]


def test_shop_sells_and_refuses_to_oversell():
    ids = setup_kit("retail")
    sale = wr.sell(ids["inventory"], [{"ref": "RICE2", "qty": 2}], ids["sales"], "Jane Brown", by="test")
    assert sale["total"] == 9.0 and rows(ids["inventory"])["Rice 2kg"]["qty"] == 38
    assert wr.get(ids["sales"])["rows"][0]["customer"] == "Jane Brown"
    with pytest.raises(wr.RecordsError, match="Not enough Cooking oil"):
        wr.sell(ids["inventory"], [{"ref": "Rice 2kg", "qty": 1}, {"ref": "Cooking oil 1L", "qty": 7}], ids["sales"])
    assert rows(ids["inventory"])["Rice 2kg"]["qty"] == 38          # all or nothing
    assert len(wr.get(ids["sales"])["rows"]) == 1
    wr.adjust(ids["inventory"], "OIL1", "qty", 24, by="delivery")    # stock received
    assert rows(ids["inventory"])["Cooking oil 1L"]["qty"] == 30


def test_restaurant_dishes_take_their_ingredients():
    ids = setup_kit("restaurant")
    sale = wr.sell(ids["kitchen"], [{"ref": "Jerk chicken plate", "qty": 4}], ids["sales"])
    stock = rows(ids["kitchen"])
    assert sale["total"] == 50.0
    assert stock["Chicken"]["qty"] == 9 and stock["Rice"]["qty"] == 19.2
    with pytest.raises(wr.RecordsError, match="Not enough Chicken"):
        wr.sell(ids["kitchen"], [{"ref": "Jerk chicken plate", "qty": 40}], ids["sales"])


def test_car_parts_by_part_number_and_kits():
    ids = setup_kit("car_parts")
    wr.sell(ids["parts_catalog"], [{"ref": "bp-1123", "qty": 1}], ids["sales"])          # part numbers match any case
    wr.sell(ids["parts_catalog"], [{"ref": "SVC-KIT", "qty": 2}], ids["sales"])          # a kit takes its parts
    stock = rows(ids["parts_catalog"], "part_no")
    assert stock["BP-1123"]["qty"] == 5 and stock["OF-220"]["qty"] == 23
    assert [r["total"] for r in wr.get(ids["sales"])["rows"]] == [35.0, 80.0]
    found = wr.get(ids["parts_catalog"], query="corolla brake")["rows"]
    assert [r["part_no"] for r in found] == ["BP-1123"]


def test_customer_service_tickets_follow_their_rules():
    ids = setup_kit("customer_service")
    t = wr.get(ids["tickets"])["rows"][0]
    with pytest.raises(wr.RecordsError, match="choose one of"):
        wr.update(ids["tickets"], t["id"], {"status": "Hot"})
    assert wr.update(ids["tickets"], t["id"], {"status": "resolved"})["status"] == "Resolved"
    with pytest.raises(wr.RecordsError, match="Subject is required"):
        wr.add(ids["tickets"], {"customer": "Nobody"})


def test_marketing_tradesman_accountant_and_lawyer_numbers():
    m = setup_kit("marketing")
    c = wr.get(m["campaigns"])["rows"][0]
    assert c["spend"] == 200.0 and c["leads"] == 40
    t = setup_kit("tradesman")
    job = wr.adjust(t["jobs"], "Replace water heater", "hours", 2)
    assert job["hours"] == 7
    a = setup_kit("accountant")
    ledger = wr.get(a["ledger"])["rows"]
    assert sum(r["debit"] or 0 for r in ledger) == sum(r["credit"] or 0 for r in ledger) == 100.0
    law = setup_kit("lawyer")
    billable = sum(r["hours"] * r["rate"] for r in wr.get(law["time_entries"])["rows"] if r["billable"])
    assert billable == 375.0


def test_values_are_checked():
    wr.create("v", "Check", KITS["templates"]["invoices"]["fields"], "invoices")
    assert wr.add("v", {"number": "1", "total": "$1,234.567"})["total"] == 1234.57
    for bad, msg in (({"number": "2", "total": -5}, "cannot be negative"), ({"number": "3", "issued": "13/11/2026"}, "use a date"),
                     ({"number": "4", "nope": 1}, "Unknown field")):
        with pytest.raises(wr.RecordsError, match=msg):
            wr.add("v", bad)
    wr.create("c", "Customers", KITS["templates"]["customers"]["fields"])
    with pytest.raises(wr.RecordsError, match="not an email"):
        wr.add("c", {"name": "x", "email": "not-an-email"})


def test_collection_ids_and_schemas_fail_closed():
    for bad in ("../x", "a/b", "", "x" * 81):
        assert wr.handle({"op": "get", "collection": bad})[1] == 400
    assert wr.handle({"op": "create", "collection": "s", "schema": [{"key": "Bad Key"}]})[1] == 400
    assert wr.handle({"op": "create", "collection": "s", "schema": [{"key": "a", "type": "script"}]})[1] == 400
    assert wr.handle({"op": "sell", "collection": "missing", "items": [{"ref": "x"}]})[1] == 400
    assert wr.handle({"op": "nope"})[1] == 400
