"""Design Library skill folders install into the active profile's skills by copying files only."""
import json
import os
import pathlib
import shutil
import urllib.error
import urllib.request

from tests._pytest_port import BASE


def post(path, body=None):
    data = json.dumps(body or {}).encode()
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read()), r.status
    except urllib.error.HTTPError as e:
        return json.loads(e.read()), e.code


def session(created):
    d, _ = post("/api/session/new", {})
    created.append(d["session"]["session_id"])
    return d["session"]["session_id"], pathlib.Path(d["session"]["workspace"])


def skill_folder(ws, name="scroll-craft"):
    root = ws / ".assimilis-library" / "assets" / "scrollcraft" / name
    (root / "scripts").mkdir(parents=True, exist_ok=True)
    (root / "SKILL.md").write_text("---\nname: scroll-craft\ndescription: Scroll pages.\n---\n# Scrollcraft\n", encoding="utf-8")
    (root / "scripts" / "serve.mjs").write_text("console.log('hi')\n", encoding="utf-8")
    os.chmod(root / "scripts" / "serve.mjs", 0o755)
    (root / ".git").mkdir(exist_ok=True)
    (root / ".git" / "HEAD").write_text("ref: main\n", encoding="utf-8")
    return root


def installed_dir(name="scroll-craft"):
    return pathlib.Path(os.environ["HERMES_WEBUI_TEST_STATE_DIR"]) / "skills" / "library" / name


def test_install_copies_the_folder_without_running_or_keeping_exec_bits(cleanup_test_sessions):
    sid, ws = session(cleanup_test_sessions)
    src = skill_folder(ws)
    rel = str(src.relative_to(ws))
    try:
        data, status = post("/api/assimilis/library/install-skill", {"session_id": sid, "path": rel})
        assert status == 200 and data["ok"] is True, data
        assert (data["name"], data["category"], data["files"]) == ("scroll-craft", "library", 2)
        dest = installed_dir()
        assert (dest / "SKILL.md").read_text().startswith("---\nname: scroll-craft")
        assert (dest / "scripts" / "serve.mjs").exists()
        assert not os.access(dest / "scripts" / "serve.mjs", os.X_OK), "installed files are never executable"
        assert not (dest / ".git").exists(), ".git is not copied"
        assert json.loads((dest / ".assimilis-install.json").read_text())["source"] == rel
        again, status = post("/api/assimilis/library/install-skill", {"session_id": sid, "path": rel})
        assert status == 409 and again["exists"] is True, "an installed skill is replaced only when asked"
        (src / "SKILL.md").write_text("---\nname: scroll-craft\n---\n# v2\n", encoding="utf-8")
        data, status = post("/api/assimilis/library/install-skill", {"session_id": sid, "path": rel, "overwrite": True})
        assert status == 200 and (installed_dir() / "SKILL.md").read_text().endswith("# v2\n")
    finally:
        shutil.rmtree(installed_dir(), ignore_errors=True)


def test_only_library_skill_folders_inside_the_workspace_install(cleanup_test_sessions):
    sid, ws = session(cleanup_test_sessions)
    plain = ws / ".assimilis-library" / "assets" / "photos"
    plain.mkdir(parents=True, exist_ok=True)
    (plain / "a.txt").write_text("x", encoding="utf-8")
    outside = ws / "notes"
    outside.mkdir(exist_ok=True)
    (outside / "SKILL.md").write_text("# not from the library\n", encoding="utf-8")
    for path, why in ((".assimilis-library/assets/photos", "no SKILL.md"), ("notes", "outside the Library"),
                      ("../../etc", "outside the workspace")):
        data, status = post("/api/assimilis/library/install-skill", {"session_id": sid, "path": path})
        assert status in (400, 404) and data.get("ok") is not True, (why, data)
    data, status = post("/api/assimilis/library/install-skill", {"session_id": "nope", "path": "x"})
    assert status == 404
