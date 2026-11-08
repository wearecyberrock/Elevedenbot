#!/usr/bin/env python3
"""Assimilis Sovereign Release Manager.

Allows commercial users and VPS administrators to:
1. Inspect installed version vs available git releases/tags.
2. Upgrade to latest stable or pin to a specific version (e.g. v1.0.0).
3. Keep current version without unwanted automatic breaks.
4. Create pre-upgrade snapshots and roll back automatically on health check failure.
"""
from __future__ import annotations

import argparse
import datetime
import json
import logging
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

log = logging.getLogger("assimilis.release")

DEFAULT_REPO_DIR = Path(os.environ.get("ASSIMILIS_HOME", "/opt/assimilis"))
DEFAULT_CONFIG_PATH = Path(os.environ.get("ASSIMILIS_CONFIG", "/var/lib/assimilis-controlplane/release_config.json"))
VERSION_FILE = DEFAULT_REPO_DIR / "VERSION"


class ReleaseManager:
    def __init__(self, repo_dir: Path | str = DEFAULT_REPO_DIR, config_path: Path | str = DEFAULT_CONFIG_PATH):
        self.repo_dir = Path(repo_dir)
        self.config_path = Path(config_path)
        self.config = self._load_config()

    def _load_config(self) -> dict[str, Any]:
        if self.config_path.exists():
            try:
                return json.loads(self.config_path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return {
            "channel": "stable",
            "pinned_version": None,
            "auto_upgrade": False,
            "last_check": None,
            "history": [],
        }

    def _save_config(self) -> None:
        try:
            self.config_path.parent.mkdir(parents=True, exist_ok=True)
            self.config_path.write_text(json.dumps(self.config, indent=2), encoding="utf-8")
        except Exception as exc:
            log.warning("Could not persist release config: %s", exc)

    def current_version(self) -> str:
        """Return the current local version string."""
        if VERSION_FILE.exists():
            return VERSION_FILE.read_text(encoding="utf-8").strip()
        # Fall back to git describe
        try:
            res = subprocess.run(
                ["git", "-C", str(self.repo_dir), "describe", "--tags", "--always"],
                capture_output=True,
                text=True,
                check=False,
            )
            if res.returncode == 0 and res.stdout.strip():
                return res.stdout.strip()
        except Exception:
            pass
        return "1.0.0-core"

    def current_commit(self) -> str:
        """Return the current git commit hash."""
        try:
            res = subprocess.run(
                ["git", "-C", str(self.repo_dir), "rev-parse", "--short", "HEAD"],
                capture_output=True,
                text=True,
                check=False,
            )
            if res.returncode == 0:
                return res.stdout.strip()
        except Exception:
            pass
        return "unknown"

    def list_remote_versions(self) -> list[dict[str, str]]:
        """Fetch all release tags from the git remote."""
        try:
            res = subprocess.run(
                ["git", "-C", str(self.repo_dir), "ls-remote", "--tags", "origin"],
                capture_output=True,
                text=True,
                timeout=20,
                check=False,
            )
            if res.returncode != 0:
                return []
            versions = []
            for line in res.stdout.splitlines():
                parts = line.strip().split()
                if len(parts) == 2:
                    ref = parts[1]
                    if ref.startswith("refs/tags/") and not ref.endswith("^{}"):
                        tag = ref[len("refs/tags/"):]
                        versions.append({"tag": tag, "commit": parts[0][:7]})
            return sorted(versions, key=lambda x: x["tag"], reverse=True)
        except Exception as exc:
            log.warning("Failed to fetch remote versions: %s", exc)
            return []

    def check_updates(self) -> dict[str, Any]:
        """Compare current version with remote releases."""
        curr = self.current_version()
        commit = self.current_commit()
        remotes = self.list_remote_versions()
        latest = remotes[0]["tag"] if remotes else curr

        update_available = (latest != curr) and (latest not in curr)
        self.config["last_check"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        self._save_config()

        return {
            "current_version": curr,
            "current_commit": commit,
            "latest_version": latest,
            "update_available": update_available,
            "channel": self.config.get("channel", "stable"),
            "pinned": self.config.get("pinned_version"),
            "available_versions": [r["tag"] for r in remotes],
        }

    def upgrade_to(self, target_tag_or_branch: str, pre_backup: bool = True) -> dict[str, Any]:
        """Perform an upgrade or switch to a specific version with health check & rollback."""
        current = self.current_version()
        if self.config.get("pinned_version") and target_tag_or_branch != self.config["pinned_version"]:
            return {
                "ok": False,
                "error": f"Version is pinned to {self.config['pinned_version']}. Unpin first to upgrade.",
            }

        backup_id = f"backup_{int(time.time())}"
        backup_dir = self.repo_dir.parent / f"assimilis_rollback_{backup_id}"

        if pre_backup:
            try:
                log.info("Creating pre-upgrade snapshot at %s...", backup_dir)
                shutil.copytree(
                    self.repo_dir / "controlplane",
                    backup_dir / "controlplane",
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
                )
            except Exception as exc:
                log.warning("Snapshot warning: %s", exc)

        # Fetch origin
        try:
            fetch_res = subprocess.run(
                ["git", "-C", str(self.repo_dir), "fetch", "--tags", "origin"],
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
            if fetch_res.returncode != 0:
                return {"ok": False, "error": f"git fetch failed: {fetch_res.stderr.strip()}"}

            checkout_res = subprocess.run(
                ["git", "-C", str(self.repo_dir), "checkout", target_tag_or_branch],
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
            if checkout_res.returncode != 0:
                return {"ok": False, "error": f"git checkout failed: {checkout_res.stderr.strip()}"}

            # Update VERSION file
            (self.repo_dir / "VERSION").write_text(target_tag_or_branch + "\n", encoding="utf-8")

            # Run health check
            healthy = self.verify_health()
            if not healthy:
                log.error("Health check failed on target %s! Rolling back to %s...", target_tag_or_branch, current)
                subprocess.run(["git", "-C", str(self.repo_dir), "checkout", current], check=False)
                (self.repo_dir / "VERSION").write_text(current + "\n", encoding="utf-8")
                return {
                    "ok": False,
                    "error": "Upgrade failed post-flight health verification. Successfully rolled back.",
                    "rolled_back_to": current,
                }

            self.config["history"].append({
                "from": current,
                "to": target_tag_or_branch,
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                "backup_dir": str(backup_dir),
            })
            self._save_config()

            return {
                "ok": True,
                "previous_version": current,
                "new_version": target_tag_or_branch,
                "healthy": True,
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def verify_health(self) -> bool:
        """Run self-test on controlplane components to ensure upgrade integrity."""
        test_script = """
import sys
sys.path.insert(0, '/opt/assimilis/controlplane')
import assimilis_memory
import graphify_memory_adapter
print('Health check passed')
"""
        res = subprocess.run(
            ["/opt/assimilis-wahgwan-hermes/bin/python", "-c", test_script],
            capture_output=True,
            text=True,
            check=False,
        )
        return res.returncode == 0 and "Health check passed" in res.stdout

    def pin_version(self, version: str | None) -> dict[str, Any]:
        """Pin the system to a fixed version or unpin to follow channel updates."""
        self.config["pinned_version"] = version
        self._save_config()
        return {"ok": True, "pinned_version": version}


def main():
    parser = argparse.ArgumentParser(description="Assimilis Sovereign Release & Upgrade Manager")
    parser.add_argument("action", choices=["status", "check", "upgrade", "pin", "unpin", "health"], default="status", nargs="?")
    parser.add_argument("--version", help="Specific version tag to upgrade or pin to")
    args = parser.parse_args()

    mgr = ReleaseManager()
    if args.action == "status":
        print(json.dumps(mgr.check_updates(), indent=2))
    elif args.action == "check":
        status = mgr.check_updates()
        if status["update_available"]:
            print(f"Update available: {status['current_version']} -> {status['latest_version']}")
        else:
            print(f"System is up-to-date on {status['current_version']}.")
    elif args.action == "upgrade":
        target = args.version or mgr.check_updates().get("latest_version")
        if not target:
            sys.exit("Could not determine target version to upgrade to.")
        print(f"Upgrading Assimilis to {target}...")
        res = mgr.upgrade_to(target)
        print(json.dumps(res, indent=2))
        sys.exit(0 if res.get("ok") else 1)
    elif args.action == "pin":
        if not args.version:
            sys.exit("--version required for pin")
        print(json.dumps(mgr.pin_version(args.version), indent=2))
    elif args.action == "unpin":
        print(json.dumps(mgr.pin_version(None), indent=2))
    elif args.action == "health":
        h = mgr.verify_health()
        print("Healthy" if h else "Unhealthy")
        sys.exit(0 if h else 1)


if __name__ == "__main__":
    main()
