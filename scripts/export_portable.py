#!/usr/bin/env python3
"""Zero-rebuild portable & prebuilt-agent exporter for Assimilis 3.

Modes:
  - portable (default):
      Packages the full editable Assimilis source folder PLUS all prebuilt agent
      outputs and `.assimilis-prebuilt-manifest.json` (minus secrets `.env`,
      `data/`, `.venv/`, `.git/`, `.map` sourcemaps, and build-only node_modules).
      Unzip on another device -> run `Assimilis App.vbs` or `start.bat` ->
      ZERO agent rebuilding!
  - prebuilt-pack:
      Packages ONLY the prebuilt agent outputs + `.assimilis-prebuilt-manifest.json`
      into `assimilis-prebuilt-<os>-<arch>.zip`. Drop next to any fresh `git clone`
      or attach to a GitHub Release (`prebuilt-latest`) and `build_components.py`
      unpacks it automatically instead of compiling locally.
"""
from __future__ import annotations

import argparse
import fnmatch
import os
import shutil
import sys
import time
import zipfile
from datetime import datetime
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from build_components import (  # noqa: E402
    COMPONENT_ORDER,
    PREBUILT_MANIFEST_NAME,
    current_platform_tag,
    is_component_ready,
    write_prebuilt_manifest,
)

# Relative POSIX paths of built agent outputs shipped in prebuilt-pack & portable exports
PREBUILT_OUTPUT_PATHS: tuple[str, ...] = (
    "server/static/botkit-real",
    "components/openmausbot/dist",
    "components/openmausbot/dist-server",
    "hermes-agent/hermes_cli/web_dist",
    "components/opendesign/apps/daemon/dist",
    "components/opendesign/apps/web/out",
    "components/t3code/apps/server/dist",
    "components/t3code/apps/web/dist",
    "components/opencode/bin",
)

# Runtime-required node_modules for unbundled Node daemons (opendesign)
OPENDESIGN_RUNTIME_NM: tuple[str, ...] = (
    "components/opendesign/node_modules",
    "components/opendesign/apps/daemon/node_modules",
)

# Top-level directories always excluded from portable exports (machine-local / secrets / caches)
PORTABLE_SKIP_TOP_DIRS: frozenset[str] = frozenset({
    ".git",
    ".venv",
    ".tools",
    "data",
    "exports",
    "rollbacks",
    "quarantine",
    "staging",
    "reports",
    "graphify-out",
    "stress-results",
})

# Exact relative POSIX directory prefixes excluded from portable exports
PORTABLE_SKIP_DIR_PREFIXES: tuple[str, ...] = (
    "desktop/node_modules",
    "desktop/dist",
    "components/botkit/node_modules",
    "components/openmausbot/node_modules",
    "components/openmausbot/.vite",
    "components/opencode/node_modules",
    "components/opencode/packages/opencode/node_modules",
    "components/t3code/node_modules",
    "components/t3code/apps/web/node_modules",
    "components/t3code/apps/server/node_modules",
    "hermes-agent/node_modules",
    "hermes-agent/web/node_modules",
    "hermes-agent/apps/shared/node_modules",
    "components/opendesign/apps/web/node_modules",
    "components/opendesign/apps/web/.next",
    "webui/.local-review",
    "webui/deployment/evidence",
)

ALWAYS_SKIP_DIR_NAMES: frozenset[str] = frozenset({
    "__pycache__",
    ".pytest_cache",
    ".git",
    ".cache",
    ".turbo",
    ".vite",
    ".next",
    ".assimilis-ui",
    "sessions",
    "memories",
    "attachments",
})

SECRET_FILE_PATTERNS: tuple[str, ...] = (
    ".env",
    ".env.*",
    "auth.json",
    "vault.key",
    ".webui_password",
    "*.pem",
    "*.key",
    "*.sqlite",
    "*.sqlite3",
    "*.sqlite-wal",
    "*.sqlite-shm",
    "*.db",
    "*.db-wal",
    "*.db-shm",
    "*.log",
    "*.pyc",
    "*.pyo",
    "*.pyd",
    "assimilis-prebuilt*.zip",
    "Assimilis-Portable-*.zip",
)

ALLOWED_ENV_EXAMPLES: frozenset[str] = frozenset({
    ".env.example",
    ".env.docker.example",
})

EXPORT_README = """ASSIMILIS 3 — ZERO-REBUILD PORTABLE PACKAGE
===========================================

This package includes the full editable Assimilis source folder PLUS all
prebuilt bundled agents (Bot Kit, OpenMausBot, Hermes WebUI, Open Design,
T3 Code, OpenCode) and `.assimilis-prebuilt-manifest.json`.

QUICK START ON A NEW WINDOWS PC
-------------------------------
1. Extract this folder anywhere (e.g., C:\\Users\\<you>\\Desktop\\Assimilis).
2. Double-click `Assimilis App.vbs` (or run `start.bat` / `start.ps1`).
   - First launch sets up the local Python `.venv` and `./data/` folder only.
   - All 6 bundled agents are ALREADY prebuilt and verified by
     `.assimilis-prebuilt-manifest.json` — ZERO agent rebuilding required.
3. Open Settings -> Providers to sign in to Google (Antigravity), Codex, or
   enter your API keys (saved locally in `./data/`, never in the export).

MAC / LINUX
-----------
Run `./start.sh`. Platform-agnostic web/Node bundles are reused immediately;
only OS-native binaries (like `opencode`) auto-fetch for your OS.

TIP: PREBUILT PACK FOR FRESH GIT CLONES
---------------------------------------
If you prefer `git clone` on a new PC, run `Export Assimilis.bat` -> option [2]
to create `assimilis-prebuilt-<os>-<arch>.zip` and either:
  - Drop it into the cloned Assimilis folder before running `start.bat`, OR
  - Upload it to a GitHub Release tagged `prebuilt-latest` so `start.bat`
    downloads and unpacks it automatically.
"""


def _is_secret_or_junk_file(name: str, *, keep_maps: bool = False) -> bool:
    if name in ALLOWED_ENV_EXAMPLES:
        return False
    if not keep_maps and name.endswith(".map"):
        return True
    for pat in SECRET_FILE_PATTERNS:
        if fnmatch.fnmatch(name, pat):
            return True
    return False


def _collect_prebuilt_roots(repo_root: Path, *, include_opendesign_deps: bool) -> list[Path]:
    roots: list[Path] = []
    for rel in PREBUILT_OUTPUT_PATHS:
        p = repo_root / rel
        if p.exists():
            roots.append(p)
    # Include compiled workspace packages under components/opendesign/packages/*/dist
    od_pkgs = repo_root / "components" / "opendesign" / "packages"
    if od_pkgs.is_dir():
        for pkg_dir in sorted(od_pkgs.iterdir()):
            dist_dir = pkg_dir / "dist"
            if dist_dir.is_dir():
                roots.append(dist_dir)
    if include_opendesign_deps:
        for rel in OPENDESIGN_RUNTIME_NM:
            p = repo_root / rel
            if p.exists():
                roots.append(p)
    manifest = repo_root / PREBUILT_MANIFEST_NAME
    if manifest.is_file():
        roots.append(manifest)
    return roots


def _iter_files_under(
    repo_root: Path,
    base: Path,
    *,
    keep_maps: bool = False,
    skip_prefixes: tuple[str, ...] = (),
    skip_top_dirs: frozenset[str] = frozenset(),
    allow_node_modules_prefixes: tuple[str, ...] = (),
) -> list[tuple[Path, str]]:
    """Walk base and return (abs_path, posix_rel_path) pairs safely."""
    collected: list[tuple[Path, str]] = []
    if base.is_file():
        rel = base.relative_to(repo_root).as_posix()
        if not _is_secret_or_junk_file(base.name, keep_maps=keep_maps):
            collected.append((base, rel))
        return collected

    for root, dirs, files in os.walk(base, followlinks=False):
        root_p = Path(root)
        try:
            rel_dir = root_p.relative_to(repo_root).as_posix()
        except ValueError:
            continue
        if rel_dir == ".":
            rel_dir = ""

        kept_dirs: list[str] = []
        for d in dirs:
            if d in ALWAYS_SKIP_DIR_NAMES:
                continue
            child_rel = f"{rel_dir}/{d}" if rel_dir else d
            if not rel_dir and d in skip_top_dirs:
                continue
            if any(child_rel == pfx or child_rel.startswith(pfx + "/") for pfx in skip_prefixes):
                continue
            if d == "node_modules":
                if not any(
                    child_rel == allow or child_rel.startswith(allow + "/") or allow.startswith(child_rel + "/")
                    for allow in allow_node_modules_prefixes
                ):
                    continue
            # Avoid broken symlinks / recursive junctions inside pnpm stores
            child_path = root_p / d
            if child_path.is_symlink():
                continue
            kept_dirs.append(d)
        dirs[:] = sorted(kept_dirs)

        for fn in sorted(files):
            if _is_secret_or_junk_file(fn, keep_maps=keep_maps):
                continue
            fp = root_p / fn
            if fp.is_symlink():
                continue
            rel_fp = f"{rel_dir}/{fn}" if rel_dir else fn
            collected.append((fp, rel_fp))
    return collected


def collect_export_files(
    repo_root: Path,
    *,
    mode: str,
    keep_maps: bool = False,
    include_opendesign_deps: bool = True,
    include_data: bool = False,
) -> list[tuple[Path, str]]:
    if mode == "prebuilt-pack":
        seen: set[str] = set()
        out: list[tuple[Path, str]] = []
        allow_nm = OPENDESIGN_RUNTIME_NM if include_opendesign_deps else ()
        for target in _collect_prebuilt_roots(repo_root, include_opendesign_deps=include_opendesign_deps):
            for fp, rel in _iter_files_under(
                repo_root,
                target,
                keep_maps=keep_maps,
                allow_node_modules_prefixes=allow_nm,
            ):
                if rel not in seen:
                    seen.add(rel)
                    out.append((fp, rel))
        return out

    # mode == "portable"
    skip_top = set(PORTABLE_SKIP_TOP_DIRS)
    if include_data:
        skip_top.discard("data")
    allow_nm = OPENDESIGN_RUNTIME_NM if include_opendesign_deps else ()
    return _iter_files_under(
        repo_root,
        repo_root,
        keep_maps=keep_maps,
        skip_prefixes=PORTABLE_SKIP_DIR_PREFIXES,
        skip_top_dirs=frozenset(skip_top),
        allow_node_modules_prefixes=allow_nm,
    )


def export_to_zip(
    files: list[tuple[Path, str]],
    out_zip: Path,
    *,
    mode: str,
    root_folder: str = "",
    compress_level: int = 1,
) -> tuple[int, int]:
    out_zip.parent.mkdir(parents=True, exist_ok=True)
    tmp_zip = out_zip.with_name(f".{out_zip.name}.tmp.{os.getpid()}")
    raw_bytes = 0
    written = 0
    try:
        with zipfile.ZipFile(tmp_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=compress_level) as zf:
            prefix = f"{root_folder.strip('/')}/" if root_folder.strip("/") else ""
            if mode == "portable":
                zf.writestr(f"{prefix}EXPORT-README.txt", EXPORT_README)
            for idx, (fp, rel) in enumerate(files, 1):
                try:
                    st = fp.stat()
                    raw_bytes += st.st_size
                    zf.write(fp, arcname=f"{prefix}{rel}")
                    written += 1
                except OSError:
                    continue
                if idx % 2000 == 0:
                    print(f"[export] packed {idx}/{len(files)} files...", flush=True)
        os.replace(tmp_zip, out_zip)
    finally:
        if tmp_zip.exists():
            try:
                tmp_zip.unlink()
            except OSError:
                pass
    return written, raw_bytes


def export_to_dir(
    files: list[tuple[Path, str]],
    dest_dir: Path,
    *,
    mode: str,
) -> tuple[int, int]:
    dest_dir.mkdir(parents=True, exist_ok=True)
    raw_bytes = 0
    written = 0
    if mode == "portable":
        (dest_dir / "EXPORT-README.txt").write_text(EXPORT_README, encoding="utf-8")
    for idx, (fp, rel) in enumerate(files, 1):
        target = dest_dir / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            shutil.copy2(fp, target)
            raw_bytes += fp.stat().st_size
            written += 1
        except OSError:
            continue
        if idx % 2000 == 0:
            print(f"[export] copied {idx}/{len(files)} files...", flush=True)
    return written, raw_bytes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Export Assimilis 3 for another device with zero agent rebuilding."
    )
    parser.add_argument(
        "--mode",
        choices=("portable", "prebuilt-pack"),
        default="portable",
        help="portable = full editable folder + prebuilt agents; prebuilt-pack = prebuilt agents overlay zip",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output .zip file path (default: exports/Assimilis-Portable-<plat>-<date>.zip or exports/assimilis-prebuilt-<plat>.zip)",
    )
    parser.add_argument(
        "--to-dir",
        type=Path,
        default=None,
        help="Copy directly to a target folder/USB drive instead of creating a .zip",
    )
    parser.add_argument(
        "--stamp-only",
        action="store_true",
        help="Only refresh .assimilis-prebuilt-manifest.json and exit",
    )
    parser.add_argument(
        "--keep-maps",
        action="store_true",
        help="Keep .map sourcemaps (increases archive size by ~170 MB)",
    )
    parser.add_argument(
        "--no-opendesign-deps",
        action="store_true",
        help="Exclude Open Design runtime node_modules (smaller archive, requires pnpm install for Open Design on target)",
    )
    parser.add_argument(
        "--include-data",
        action="store_true",
        help="Include local ./data/ folder (WARNING: contains private memory/accounts/tokens; off by default)",
    )
    parser.add_argument(
        "--compress-level",
        type=int,
        default=1,
        choices=range(0, 10),
        help="ZIP compression level 0-9 (default 1 = fast)",
    )
    parser.add_argument(
        "--allow-low-disk",
        action="store_true",
        help="Proceed even if the destination drive has less than 1.0 GB free",
    )
    args = parser.parse_args(argv)

    t0 = time.monotonic()
    plat = current_platform_tag()

    # 1. Always stamp .assimilis-prebuilt-manifest.json so target devices skip rebuilding
    manifest = write_prebuilt_manifest(REPO_ROOT)
    stamped = sorted((manifest.get("components") or {}).keys())
    missing = [c for c in COMPONENT_ORDER if c not in stamped]
    print(f"[stamp] {PREBUILT_MANIFEST_NAME}: {len(stamped)}/{len(COMPONENT_ORDER)} agents stamped ({', '.join(stamped)})")
    if missing:
        print(f"[stamp] WARNING: missing prebuilt outputs for: {', '.join(missing)}", file=sys.stderr)
    if args.stamp_only:
        return 0 if not missing else 1

    # 2. Check free disk space on the target drive before writing hundreds of MB
    if args.to_dir is not None:
        check_target = args.to_dir
    elif args.out is not None:
        check_target = args.out.parent
    else:
        check_target = REPO_ROOT / "exports"
    probe = check_target
    while not probe.exists() and probe.parent != probe:
        probe = probe.parent
    try:
        free_gb = shutil.disk_usage(probe).free / (1024 ** 3)
        if free_gb < 1.0 and not args.allow_low_disk:
            print(
                f"[export] ERROR: Target drive ({probe}) only has {free_gb:.2f} GB free (< 1.0 GB).\n"
                f"         Pass --out D:\\Assimilis-Portable.zip or --to-dir D:\\Assimilis (e.g. a USB/external drive),\n"
                f"         or pass --allow-low-disk to override.",
                file=sys.stderr,
            )
            return 2
    except OSError:
        pass

    # 2. Collect files
    files = collect_export_files(
        REPO_ROOT,
        mode=args.mode,
        keep_maps=args.keep_maps,
        include_opendesign_deps=not args.no_opendesign_deps,
        include_data=args.include_data,
    )
    print(f"[export] mode={args.mode} platform={plat} files={len(files)}")

    # 3. Write directory or zip
    if args.to_dir is not None:
        written, raw_bytes = export_to_dir(files, args.to_dir, mode=args.mode)
        dt = time.monotonic() - t0
        print(f"[export] DONE -> {args.to_dir} ({written} files, {raw_bytes / (1024**2):.1f} MB in {dt:.1f}s)")
        return 0

    if args.out is not None:
        out_zip = args.out
    else:
        exports_dir = REPO_ROOT / "exports"
        if args.mode == "prebuilt-pack":
            out_zip = exports_dir / f"assimilis-prebuilt-{plat}.zip"
        else:
            stamp = datetime.now().strftime("%Y%m%d")
            out_zip = exports_dir / f"Assimilis-Portable-{plat}-{stamp}.zip"

    root_folder = "Assimilis" if args.mode == "portable" else ""
    written, raw_bytes = export_to_zip(
        files,
        out_zip,
        mode=args.mode,
        root_folder=root_folder,
        compress_level=args.compress_level,
    )
    zip_mb = out_zip.stat().st_size / (1024 ** 2)
    dt = time.monotonic() - t0
    print(
        f"[export] DONE -> {out_zip}\n"
        f"         files={written} raw={raw_bytes / (1024**2):.1f} MB zip={zip_mb:.1f} MB time={dt:.1f}s"
    )
    if args.mode == "prebuilt-pack":
        print(
            f"[export] Tip: drop {out_zip.name} into any cloned Assimilis folder or upload it to\n"
            f"         GitHub Release tag 'prebuilt-latest' for automatic zero-rebuild installs."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
