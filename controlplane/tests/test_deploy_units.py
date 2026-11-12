"""The VPS installer ships copies of systemd units kept elsewhere in the repo.

These checks keep the copies identical to their sources, make sure every timer
is shipped and installed, and that each timer's target service is shipped too.
"""
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist" / "vps" / "systemd"
def _skipped(path: str) -> bool:
    # Third-party engines, frozen release snapshots and the installer's own copies.
    return (path.startswith(("ElevEden Platform/", "rea/", "dist/vps/systemd/"))
            or "/releases/" in path)


def tracked_units():
    out = subprocess.run(["git", "ls-files", "-z", "*.service", "*.timer"], cwd=ROOT,
                         capture_output=True, text=True, check=True).stdout
    return [p for p in out.split("\0") if p and not _skipped(p)]


class DeployUnitTests(unittest.TestCase):
    def test_installer_copies_match_their_sources(self):
        for rel in tracked_units():
            copy = DIST / Path(rel).name
            if copy.exists():
                self.assertEqual(copy.read_bytes(), (ROOT / rel).read_bytes(),
                                 f"{copy.relative_to(ROOT)} has drifted from {rel}")

    def test_every_timer_is_shipped(self):
        for rel in tracked_units():
            if rel.endswith(".timer"):
                self.assertTrue((DIST / Path(rel).name).exists(), f"{rel} is not in dist/vps/systemd")

    def test_every_shipped_timer_has_its_service(self):
        for timer in DIST.glob("*.timer"):
            m = re.search(r"^Unit=(\S+)", timer.read_text(), re.M)
            target = m.group(1) if m else timer.name.replace(".timer", ".service")
            template = re.sub(r"@[^.]+\.service$", "@.service", target)
            self.assertTrue((DIST / target).exists() or (DIST / template).exists(),
                            f"{timer.name} starts {target}, which is not shipped")

    def test_installer_installs_timers(self):
        script = (ROOT / "dist" / "vps" / "install.sh").read_text()
        self.assertIn('dist/vps/systemd/"*.timer /etc/systemd/system/', script)


if __name__ == "__main__":
    unittest.main()
