#!/usr/bin/python3
"""Assimilis OpenDesign bridge to the bundled OpenCode v2 CLI.

OpenDesign's built-in opencode driver passes v1 flags (`--pure`, `--dir <path>`)
that OpenCode v2 removed in favor of `--auto` and process `cwd`. This thin
wrapper translates those flags cleanly while preserving `--version`, `models`,
`--format json`, `-m`, `-s`, and stdin prompts.
"""
import os
import shutil
import sys
from pathlib import Path


def _find_opencode() -> str:
    explicit = os.environ.get("ASSIMILIS_REAL_OPENCODE_BIN", "").strip()
    if explicit and Path(explicit).is_file():
        return explicit
    repo_root = Path(__file__).resolve().parents[3]
    bundled = repo_root / "components" / "opencode" / "bin" / ("opencode.exe" if os.name == "nt" else "opencode")
    if bundled.is_file():
        return str(bundled)
    return shutil.which("opencode") or "/opt/assimilis/components/opencode/bin/opencode"


def main() -> None:
    bin_path = _find_opencode()
    argv = list(sys.argv[1:])
    if argv and argv[0] == "run":
        out = ["run"]
        i = 1
        target_dir = None
        has_auto = False
        while i < len(argv):
            a = argv[i]
            if a == "--pure":
                i += 1
                continue
            if a == "--dir" and i + 1 < len(argv):
                target_dir = argv[i + 1]
                i += 2
                continue
            if a.startswith("--dir="):
                target_dir = a.split("=", 1)[1]
                i += 1
                continue
            if a == "--auto":
                has_auto = True
            out.append(a)
            i += 1
        if not has_auto:
            out.append("--auto")
        if target_dir and os.path.isdir(target_dir):
            os.chdir(target_dir)
        argv = out
    os.execv(bin_path, [bin_path, *argv])


if __name__ == "__main__":
    main()
