"""Packs: the Agentsar client-delivery workspace ships with Assimilis; "New client" makes the client's folder from
the pack and a Board card that works in it, one stage per run."""
from __future__ import annotations

import subprocess
import sys

import pytest

from api import agent_delegation, delegation_board as board, packs


@pytest.fixture
def hub(tmp_path, monkeypatch):
    monkeypatch.setattr(agent_delegation, "_state_dir", lambda: tmp_path)
    started = []

    def starter(prompt, agents, context, workdir):
        started.append({"prompt": prompt, "agents": agents, "context": context, "workdir": workdir})
        return f"run_{len(started)}"

    monkeypatch.setattr(board, "_starter", starter)
    return started


def test_the_client_delivery_pack_ships_with_its_tools_and_no_client_data():
    m = packs.get("client-delivery")
    assert m and m["entry"] == "AGENTS.md" and m["new_record"]["tool"] == "_tools/new_client.py"
    root = packs.PACKS_DIR / "client-delivery"
    for f in ("AGENTS.md", "CONTEXT.md", "_shared/house-rules.md", "_templates/client/01_intake/CONTEXT.md",
              "_tools/trace.py", "_tools/LICENSE-icm-architect", "setup/settings.md"):
        assert (root / f).is_file(), f
    assert [p.name for p in (root / "clients").iterdir()] == ["CONTEXT.md"]
    assert [p["id"] for p in packs.available()] == ["client-delivery"]
    assert packs.get("../etc") is None and packs.get("Client-Delivery") is None


def test_install_copies_once_and_never_overwrites_the_owners_edits(hub, tmp_path):
    dest = packs.install("client-delivery")
    assert dest == tmp_path / "packs" / "client-delivery" and (dest / "AGENTS.md").is_file()
    settings = dest / "setup" / "settings.md"
    settings.write_text("| Currency | JMD |\n", encoding="utf-8")
    (dest / "_shared" / "offer.md").unlink()  # a file a newer pack still has comes back...
    packs.install("client-delivery")
    assert settings.read_text(encoding="utf-8") == "| Currency | JMD |\n"  # ...but the owner's edit stays
    assert (dest / "_shared" / "offer.md").is_file()


def test_new_client_makes_the_folder_and_a_card_that_works_in_it_one_stage_per_run(hub, tmp_path):
    res, code = packs.new_record("client-delivery", "Karmanjahni Co. Ltd", about="shipment and inventory tracking")
    assert code == 200 and res["ok"], res
    client = tmp_path / "packs" / "client-delivery" / "clients" / "karmanjahni-co-ltd"
    assert res["record"]["path"] == str(client)
    ctx = (client / "CONTEXT.md").read_text(encoding="utf-8")
    assert 'name: "Karmanjahni Co. Ltd"' in ctx and "status: intake" in ctx
    assert 'description: "shipment and inventory tracking"' in ctx
    for stage in ("01_intake", "02_requirements", "03_proposal", "04_build", "05_handover", "06_support"):
        assert (client / stage / "CONTEXT.md").is_file() and (client / stage / "output").is_dir()
    assert (client / "01_intake" / "input").is_dir()
    assert "karmanjahni-co-ltd" in (tmp_path / "packs" / "client-delivery" / "clients" / "_index.md").read_text()
    # The Board started it right away, in the client's own folder, for one stage only.
    card = board.board()["columns"]["running"][0]
    assert card["label"] == "Client: Karmanjahni Co. Ltd" and card["workdir"] == str(client)
    # ICM stage run (api/icm_runner.py): the first stage only, with only the files it declares, run by one agent.
    assert hub[0]["workdir"] == str(client) and "Run ONE stage: 01_intake" in hub[0]["prompt"]
    assert hub[0]["agents"] == ["hermes"] and "_shared/house-rules.md" in hub[0]["prompt"]
    assert "brief to SRS" not in hub[0]["prompt"]          # the next stage's contract is not loaded
    assert "Work in your current folder, an ICM workspace" not in hub[0]["prompt"]
    # Its check is the client's: the card waits in Review.
    board.on_run_completed({"id": "run_1", "ok": True, "final_summary": "Brief drafted; client to confirm"})
    waiting = board.board()["columns"]["review"][0]
    assert waiting["icm_last"]["stage"] == "01_intake" and waiting["icm_last"]["next"] == "review"
    # The check passed: the owner runs the card again and it picks up the next stage from the files.
    (client / "01_intake" / "output" / "check.md").write_text("pass\nThe client confirmed on a call.\n", encoding="utf-8")
    board.move(waiting["id"], "todo")
    assert hub[1]["workdir"] == str(client) and "Run ONE stage: 02_requirements" in hub[1]["prompt"]
    listed = packs.listing()["packs"][0]
    assert listed["installed"] and listed["records"] == [
        {"slug": "karmanjahni-co-ltd", "name": "Karmanjahni Co. Ltd", "status": "intake",
         "started": listed["records"][0]["started"], "path": str(client)}]


def test_new_client_refuses_duplicates_and_bad_names_and_unknown_packs(hub):
    assert packs.new_record("client-delivery", "Acme")[1] == 200
    res, code = packs.new_record("client-delivery", "ACME!")
    assert code == 409 and "acme" in res["error"]
    assert packs.new_record("client-delivery", "  ")[1] == 400
    assert packs.new_record("client-delivery", 'Say "hi"')[1] == 400
    assert packs.new_record("client-delivery", "***")[1] == 400
    assert packs.new_record("nope", "Acme")[1] == 404
    assert len(hub) == 1


def test_owner_api_ops(hub):
    assert packs.owner_api({})[0]["packs"][0]["installed"] is False
    assert packs.owner_api({"op": "install", "id": "client-delivery"})[0]["packs"][0]["installed"] is True
    assert packs.owner_api({"op": "install", "id": "x"})[1] == 404
    res, code = packs.owner_api({"op": "new", "id": "client-delivery", "name": "Blue Mountain Coffee"})
    assert code == 200 and res["record"]["slug"] == "blue-mountain-coffee"
    assert packs.owner_api({"op": "drop"})[1] == 400


def test_the_installed_pack_passes_its_own_link_check(hub):
    dest = packs.install("client-delivery")
    r = subprocess.run([sys.executable, "-I", str(dest / "_tools" / "links.py"), str(dest)], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
