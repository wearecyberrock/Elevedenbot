#!/usr/bin/env python3
"""Cross-platform (Windows-native + macOS/Linux) component builder for Assimilis.

Builds all bundled in-repo agent components when their build outputs are missing
or stale, skipping up-to-date components and never letting one component failure
block the others or server startup.

Components built:
  - botkit:      components/botkit -> server/static/botkit-real/{index.html,botkit-app.js}
  - openmausbot: components/openmausbot -> dist/index.html + dist-server/index.js
  - hermes-web:  hermes-agent/web -> hermes-agent/hermes_cli/web_dist/index.html
  - opendesign:  components/opendesign -> apps/daemon/dist/cli.js
  - t3code:      components/t3code -> apps/server/dist/bin.mjs
  - opencode:    components/opencode -> bin/opencode[.exe] (bootstraps local bun if missing)
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
TOOLS_DIR = REPO_ROOT / ".tools"
PREBUILT_MANIFEST_NAME = ".assimilis-prebuilt-manifest.json"
DEFAULT_PREBUILT_REPO = "wearecyberrock/Elevedenbot"
PLATFORM_AGNOSTIC_COMPONENTS = frozenset({"botkit", "openmausbot", "hermes-web", "t3code"})

SKIP_WALK_DIRS = frozenset({
    "node_modules",
    ".git",
    "dist",
    "dist-server",
    ".next",
    ".turbo",
    ".cache",
    ".vite",
    ".od",
    "web_dist",
    "bin",
    "__pycache__",
})

DEFAULT_MIN_FREE_GB = 4.0

COMPONENT_ORDER: tuple[str, ...] = (
    "botkit",
    "openmausbot",
    "hermes-web",
    "opendesign",
    "t3code",
    "opencode",
)


@dataclass(frozen=True)
class BuildResult:
    component: str
    status: str  # ready | skipped | failed
    message: str
    duration_s: float = 0.0
    free_gb_after: float | None = None


def _is_windows() -> bool:
    return os.name == "nt"


def _free_disk_gb(path: Path) -> float:
    try:
        usage = shutil.disk_usage(path)
        return round(usage.free / (1024 ** 3), 2)
    except OSError:
        return -1.0


def _status_file(data_dir: Path | None = None) -> Path:
    base = data_dir
    if base is None:
        raw = os.environ.get("ASSIMILIS_DATA_DIR") or os.environ.get("ASSIMILIS_HOME")
        base = Path(raw) if raw else (REPO_ROOT / "data")
    return base / "logs" / "component_builds.json"


def _write_status(status_path: Path, payload: dict[str, Any]) -> None:
    try:
        status_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = status_path.with_name(f".{status_path.name}.tmp.{os.getpid()}")
        tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        os.replace(tmp, status_path)
    except OSError:
        pass


def _find_cmd(name: str) -> str | None:
    """Find an executable on PATH, preferring .cmd/.exe on Windows."""
    if _is_windows():
        for cand in (f"{name}.cmd", f"{name}.exe", name):
            found = shutil.which(cand)
            if found:
                return found
        return None
    return shutil.which(name)


def _find_git_bash() -> str | None:
    """Find Git Bash on Windows (explicitly never WSL WindowsApps/bash.exe)."""
    if not _is_windows():
        return shutil.which("bash")
    candidates = [
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Git" / "bin" / "bash.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Git" / "bin" / "bash.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Git" / "bin" / "bash.exe",
    ]
    for cand in candidates:
        if cand.is_file():
            return str(cand)
    found = shutil.which("bash")
    if found and "windowsapps" not in found.lower() and "system32" not in found.lower():
        return found
    return None


def _pnpm_store_dir() -> Path:
    env_store = os.environ.get("PNPM_STORE_DIR", "").strip()
    if env_store:
        return Path(env_store)
    return TOOLS_DIR / "pnpm-store"


def _base_node_env() -> dict[str, str]:
    env = dict(os.environ)
    store = _pnpm_store_dir()
    store.mkdir(parents=True, exist_ok=True)
    pnpm_home = TOOLS_DIR / "pnpm-home"
    pnpm_home.mkdir(parents=True, exist_ok=True)
    env["CI"] = "true"
    env["COREPACK_ENABLE_DOWNLOAD_PROMPT"] = "0"
    env["NPM_CONFIG_FUND"] = "false"
    env["NPM_CONFIG_AUDIT"] = "false"
    env["PNPM_HOME"] = str(pnpm_home)
    env["PNPM_STORE_DIR"] = str(store)
    env["npm_config_store_dir"] = str(store)
    env["npm_config_engine_strict"] = "false"
    env["npm_config_manage_package_manager_versions"] = "false"
    return env


def _pnpm_cmd(version: str) -> list[str]:
    pnpm = _find_cmd("pnpm")
    if pnpm:
        return [pnpm]
    npx = _find_cmd("npx")
    if not npx:
        raise RuntimeError("Node.js / npx is required to build components.")
    return [npx, "--yes", f"pnpm@{version}"]


def _run(
    cmd: list[str],
    *,
    cwd: Path,
    env: dict[str, str],
    log_fp: io.TextIOBase | None = None,
    timeout: int = 2400,
) -> subprocess.CompletedProcess[str]:
    header = f"\n$ {' '.join(cmd)}  (cwd={cwd})\n"
    if log_fp is not None:
        log_fp.write(header)
        log_fp.flush()
    proc = subprocess.run(
        cmd,
        cwd=str(cwd),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=log_fp if log_fp is not None else subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )
    if log_fp is not None:
        log_fp.flush()
    return proc


def _newest_mtime(paths: list[Path]) -> float:
    newest = 0.0
    for p in paths:
        if not p.exists():
            continue
        if p.is_file():
            try:
                newest = max(newest, p.stat().st_mtime)
            except OSError:
                pass
            continue
        for root, dirs, files in os.walk(p):
            dirs[:] = [d for d in dirs if d not in SKIP_WALK_DIRS]
            for fn in files:
                fp = Path(root) / fn
                try:
                    newest = max(newest, fp.stat().st_mtime)
                except OSError:
                    pass
    return newest


def _outputs_up_to_date(outputs: list[Path], sources: list[Path]) -> bool:
    if not outputs:
        return False
    oldest_out = float("inf")
    for out in outputs:
        if not out.is_file():
            return False
        try:
            oldest_out = min(oldest_out, out.stat().st_mtime)
        except OSError:
            return False
    if not sources:
        return True
    return _newest_mtime(sources) <= oldest_out


def component_outputs(repo_root: Path, name: str) -> list[Path]:
    exe = "opencode.exe" if _is_windows() else "opencode"
    mapping: dict[str, list[Path]] = {
        "botkit": [
            repo_root / "server" / "static" / "botkit-real" / "index.html",
            repo_root / "server" / "static" / "botkit-real" / "botkit-app.js",
        ],
        "openmausbot": [
            repo_root / "components" / "openmausbot" / "dist" / "index.html",
            repo_root / "components" / "openmausbot" / "dist-server" / "index.js",
        ],
        "hermes-web": [
            repo_root / "hermes-agent" / "hermes_cli" / "web_dist" / "index.html",
        ],
        "opendesign": [
            repo_root / "components" / "opendesign" / "apps" / "daemon" / "dist" / "cli.js",
        ],
        "t3code": [
            repo_root / "components" / "t3code" / "apps" / "server" / "dist" / "bin.mjs",
        ],
        "opencode": [
            repo_root / "components" / "opencode" / "bin" / exe,
        ],
    }
    return mapping[name]


def component_sources(repo_root: Path, name: str) -> list[Path]:
    mapping: dict[str, list[Path]] = {
        "botkit": [
            repo_root / "components" / "botkit" / "src",
            repo_root / "components" / "botkit" / "assimilis-sdk.tsx",
            repo_root / "components" / "botkit" / "assimilis-main.tsx",
            repo_root / "components" / "botkit" / "package-lock.json",
        ],
        "openmausbot": [
            repo_root / "components" / "openmausbot" / "src",
            repo_root / "components" / "openmausbot" / "server",
            repo_root / "components" / "openmausbot" / "shared",
            repo_root / "components" / "openmausbot" / "package.json",
            repo_root / "components" / "openmausbot" / "vite.config.ts",
        ],
        "hermes-web": [
            repo_root / "hermes-agent" / "web" / "src",
            repo_root / "hermes-agent" / "web" / "index.html",
            repo_root / "hermes-agent" / "web" / "package.json",
            repo_root / "hermes-agent" / "web" / "vite.config.ts",
        ],
        "opendesign": [
            repo_root / "components" / "opendesign" / "apps" / "daemon" / "src",
            repo_root / "components" / "opendesign" / "apps" / "web" / "src",
            repo_root / "components" / "opendesign" / "package.json",
        ],
        "t3code": [
            repo_root / "components" / "t3code" / "apps" / "server" / "src",
            repo_root / "components" / "t3code" / "apps" / "web" / "src",
            repo_root / "components" / "t3code" / "package.json",
        ],
        "opencode": [
            repo_root / "components" / "opencode" / "packages" / "cli" / "src",
            repo_root / "components" / "opencode" / "packages" / "core" / "src",
            repo_root / "components" / "opencode" / "package.json",
        ],
    }
    return mapping[name]


def current_platform_tag() -> str:
    sys_name = platform.system().lower()
    machine = platform.machine().lower()
    if sys_name.startswith("win"):
        os_tag = "windows"
    elif sys_name == "darwin":
        os_tag = "darwin"
    else:
        os_tag = "linux"
    arch = "arm64" if machine in ("arm64", "aarch64") else "x64"
    return f"{os_tag}-{arch}"


def component_source_fingerprint(repo_root: Path, name: str) -> str:
    """Fast deterministic fingerprint of a component's tracked sources (immune to ZIP/copy mtime shifts)."""
    h = hashlib.sha256()
    file_entries: list[tuple[str, Path, int]] = []
    repo_root_str = str(repo_root)

    def _scan_dir(d: Path) -> None:
        try:
            with os.scandir(d) as it:
                entries = sorted(it, key=lambda e: e.name)
        except OSError:
            return
        for entry in entries:
            try:
                if entry.is_dir(follow_symlinks=False):
                    if entry.name not in SKIP_WALK_DIRS:
                        _scan_dir(Path(entry.path))
                elif entry.is_file(follow_symlinks=False):
                    st = entry.stat(follow_symlinks=False)
                    rel = os.path.relpath(entry.path, repo_root_str).replace("\\", "/")
                    file_entries.append((rel, Path(entry.path), st.st_size))
            except OSError:
                continue

    for src in component_sources(repo_root, name):
        if not src.exists():
            continue
        if src.is_file():
            try:
                st = src.stat()
                rel = src.relative_to(repo_root).as_posix()
                file_entries.append((rel, src, st.st_size))
            except OSError:
                pass
            continue
        _scan_dir(src)

    file_entries.sort(key=lambda item: item[0])
    # Full content hash for small source trees (<= 50 files) and key manifest/config files;
    # fast (rel_path, byte_size) hash for large multi-thousand-file trees to avoid Windows AV open latency.
    hash_all_contents = len(file_entries) <= 50
    key_manifests = {"package.json", "package-lock.json", "vite.config.ts", "tsconfig.json"}
    for rel, fp, size in file_entries:
        h.update(f"{rel}:{size}\x00".encode("utf-8"))
        if hash_all_contents or fp.name in key_manifests:
            try:
                with open(fp, "rb") as f:
                    while True:
                        chunk = f.read(65536)
                        if not chunk:
                            break
                        h.update(chunk)
            except OSError:
                h.update(b"<unreadable>")
            h.update(b"\x00")
    return h.hexdigest()


def _git_head_sha(repo_root: Path) -> str:
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=str(repo_root),
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if proc.returncode == 0:
            return proc.stdout.strip()
    except Exception:
        pass
    return ""


def load_prebuilt_manifest(repo_root: Path) -> dict[str, Any]:
    path = repo_root / PREBUILT_MANIFEST_NAME
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def write_prebuilt_manifest(repo_root: Path, components: list[str] | None = None) -> dict[str, Any]:
    """Stamp ready components with source content hashes so exported/copied installs skip rebuilding."""
    manifest = load_prebuilt_manifest(repo_root)
    comps = dict(manifest.get("components") or {}) if isinstance(manifest.get("components"), dict) else {}
    plat = current_platform_tag()
    targets = list(components) if components else list(COMPONENT_ORDER)
    for name in targets:
        if name not in COMPONENT_ORDER:
            continue
        outs = component_outputs(repo_root, name)
        if not all(p.is_file() for p in outs):
            continue
        comps[name] = {
            "source_hash": component_source_fingerprint(repo_root, name),
            "platform": plat,
            "platform_agnostic": name in PLATFORM_AGNOSTIC_COMPONENTS,
            "outputs": [p.relative_to(repo_root).as_posix() for p in outs],
            "stamped_at": datetime.now(timezone.utc).isoformat(),
        }
    payload: dict[str, Any] = {
        "version": 1,
        "platform": plat,
        "git_commit": _git_head_sha(repo_root) or manifest.get("git_commit", ""),
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "components": comps,
    }
    path = repo_root / PREBUILT_MANIFEST_NAME
    tmp = path.with_name(f".{path.name}.tmp.{os.getpid()}")
    tmp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    return payload


def manifest_matches_component(repo_root: Path, name: str, manifest: dict[str, Any] | None = None) -> bool:
    data = manifest if manifest is not None else load_prebuilt_manifest(repo_root)
    comps = data.get("components")
    if not isinstance(comps, dict):
        return False
    entry = comps.get(name)
    if not isinstance(entry, dict):
        return False
    want_hash = str(entry.get("source_hash") or "").strip()
    if not want_hash:
        return False
    if not entry.get("platform_agnostic"):
        entry_plat = str(entry.get("platform") or data.get("platform") or "").strip()
        if entry_plat and entry_plat != current_platform_tag():
            return False
    return component_source_fingerprint(repo_root, name) == want_hash


def is_component_ready(repo_root: Path, name: str, *, check_stale: bool = True) -> bool:
    outs = component_outputs(repo_root, name)
    if not all(p.is_file() for p in outs):
        return False
    if not check_stale:
        return True
    if manifest_matches_component(repo_root, name):
        return True
    return _outputs_up_to_date(outs, component_sources(repo_root, name))


def _safe_extract_zip(zip_path: Path, dest_dir: Path) -> int:
    """Safely extract a prebuilt pack zip into dest_dir, blocking path traversal."""
    dest_resolved = dest_dir.resolve()
    count = 0
    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            member = info.filename.replace("\\", "/")
            if not member or member.startswith("/") or ".." in Path(member).parts:
                continue
            target = (dest_resolved / member).resolve()
            try:
                target.relative_to(dest_resolved)
            except ValueError:
                continue
            if info.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info, "r") as src, open(target, "wb") as dst:
                shutil.copyfileobj(src, dst, length=1024 * 1024)
            if not _is_windows():
                unix_mode = (info.external_attr >> 16) & 0o777
                if unix_mode:
                    try:
                        os.chmod(target, unix_mode)
                    except OSError:
                        pass
            count += 1
    return count


def try_install_prebuilt_pack(
    repo_root: Path,
    needed: list[str],
    *,
    quiet: bool = False,
) -> list[str]:
    """Try installing prebuilt agent outputs from a local pack or GitHub Release before compiling."""
    if not needed:
        return []
    plat = current_platform_tag()
    pack_name = f"assimilis-prebuilt-{plat}.zip"

    # 1. Check local drop-in packs first (USB/Drive/manual export next to repo)
    local_candidates: list[Path] = []
    env_pack = os.environ.get("ASSIMILIS_PREBUILT_PACK", "").strip()
    if env_pack and not env_pack.startswith(("http://", "https://")):
        local_candidates.append(Path(env_pack))
    local_candidates.extend([
        repo_root / pack_name,
        repo_root / "assimilis-prebuilt.zip",
        repo_root.parent / pack_name,
    ])
    for cand in local_candidates:
        if cand.is_file():
            if not quiet:
                print(f"[build] unpacking local prebuilt pack: {cand}", flush=True)
            try:
                extracted = _safe_extract_zip(cand, repo_root)
                ready_now = [n for n in needed if is_component_ready(repo_root, n)]
                if not quiet:
                    print(f"[build] unpacked {extracted} files -> {len(ready_now)}/{len(needed)} components ready", flush=True)
                if ready_now:
                    return ready_now
            except Exception as exc:
                if not quiet:
                    print(f"[build] local prebuilt pack failed ({exc}); falling back", file=sys.stderr, flush=True)

    # 2. Check optional remote URL or GitHub Release asset (zero-rebuild fresh git clone)
    if os.environ.get("ASSIMILIS_NO_PREBUILT_DOWNLOAD", "").strip().lower() in ("1", "true", "yes"):
        return []
    urls: list[str] = []
    if env_pack and env_pack.startswith(("http://", "https://")):
        urls.append(env_pack)
    else:
        repo_slug = os.environ.get("ASSIMILIS_PREBUILT_REPO", DEFAULT_PREBUILT_REPO).strip() or DEFAULT_PREBUILT_REPO
        urls.extend([
            f"https://github.com/{repo_slug}/releases/download/prebuilt-latest/{pack_name}",
            f"https://github.com/{repo_slug}/releases/latest/download/{pack_name}",
        ])

    cache_dir = repo_root / ".tools" / "prebuilt-cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    tmp_zip = cache_dir / f"{pack_name}.tmp"
    for url in urls:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Assimilis-Prebuilt-Fetcher/3.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                if getattr(resp, "status", 200) != 200:
                    continue
                if not quiet:
                    print(f"[build] downloading prebuilt agent pack from {url} ...", flush=True)
                with open(tmp_zip, "wb") as out:
                    shutil.copyfileobj(resp, out, length=1024 * 1024)
            extracted = _safe_extract_zip(tmp_zip, repo_root)
            try:
                tmp_zip.unlink()
            except OSError:
                pass
            ready_now = [n for n in needed if is_component_ready(repo_root, n)]
            if not quiet:
                print(f"[build] prebuilt pack unpacked ({extracted} files) -> {len(ready_now)}/{len(needed)} ready", flush=True)
            if ready_now:
                return ready_now
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError, zipfile.BadZipFile):
            try:
                if tmp_zip.exists():
                    tmp_zip.unlink()
            except OSError:
                pass
            continue
    return []


def find_bun_bin(repo_root: Path = REPO_ROOT) -> str | None:
    exe = "bun.exe" if _is_windows() else "bun"
    local_candidates = [
        repo_root / ".tools" / "bun" / exe,
        repo_root / ".tools" / "bun-npm" / "node_modules" / ".bin" / ("bun.cmd" if _is_windows() else "bun"),
        repo_root / ".venv" / "Scripts" / exe,
        Path.home() / ".bun" / "bin" / exe,
    ]
    for cand in local_candidates:
        if cand.is_file():
            return str(cand)
    return _find_cmd("bun")


def _desired_bun_version(repo_root: Path) -> str:
    pkg = repo_root / "components" / "opencode" / "package.json"
    if pkg.is_file():
        try:
            data = json.loads(pkg.read_text(encoding="utf-8"))
            pm = str(data.get("packageManager") or "")
            if pm.startswith("bun@"):
                return pm.split("@", 1)[1].strip()
        except Exception:
            pass
    return "1.2.15"


def ensure_bun(repo_root: Path = REPO_ROOT, log_fp: io.TextIOBase | None = None) -> str:
    """Locate bun or bootstrap an official bun binary into gitignored .tools/bun/."""
    existing = find_bun_bin(repo_root)
    if existing:
        return existing

    bun_dir = repo_root / ".tools" / "bun"
    bun_dir.mkdir(parents=True, exist_ok=True)
    exe = "bun.exe" if _is_windows() else "bun"
    target_bin = bun_dir / exe

    sys_name = platform.system().lower()
    machine = platform.machine().lower()
    if sys_name == "windows":
        arch = "aarch64" if machine in ("arm64", "aarch64") else "x64"
        asset = f"bun-windows-{arch}.zip"
    elif sys_name == "darwin":
        arch = "aarch64" if machine in ("arm64", "aarch64") else "x64"
        asset = f"bun-darwin-{arch}.zip"
    else:
        arch = "aarch64" if machine in ("arm64", "aarch64") else "x64"
        asset = f"bun-linux-{arch}.zip"

    desired = _desired_bun_version(repo_root)
    urls = [
        f"https://github.com/oven-sh/bun/releases/download/bun-v{desired}/{asset}",
        f"https://github.com/oven-sh/bun/releases/latest/download/{asset}",
    ]

    last_err = ""
    for url in urls:
        try:
            if log_fp:
                log_fp.write(f"[bun] downloading {url}\n")
                log_fp.flush()
            req = urllib.request.Request(url, headers={"User-Agent": "Assimilis-Builder/1.0"})
            with urllib.request.urlopen(req, timeout=120) as resp:
                raw = resp.read()
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                member = next((m for m in zf.namelist() if m.endswith(f"/{exe}") or m == exe), None)
                if not member:
                    raise RuntimeError(f"Archive from {url} did not contain {exe}")
                tmp_bin = target_bin.with_suffix(".tmp")
                tmp_bin.write_bytes(zf.read(member))
                if not _is_windows():
                    os.chmod(tmp_bin, 0o755)
                os.replace(tmp_bin, target_bin)
            if log_fp:
                log_fp.write(f"[bun] installed into {target_bin}\n")
                log_fp.flush()
            return str(target_bin)
        except Exception as exc:
            last_err = str(exc)
            if log_fp:
                log_fp.write(f"[bun] download failed from {url}: {exc}\n")
                log_fp.flush()

    # Fallback: npm install bun into .tools/bun-npm
    npm = _find_cmd("npm")
    if npm:
        npm_dir = repo_root / ".tools" / "bun-npm"
        npm_dir.mkdir(parents=True, exist_ok=True)
        res = _run(
            [npm, "install", "--no-audit", "--no-fund", "--prefix", str(npm_dir), "bun"],
            cwd=npm_dir,
            env=_base_node_env(),
            log_fp=log_fp,
            timeout=300,
        )
        if res.returncode == 0:
            found = find_bun_bin(repo_root)
            if found:
                return found

    raise RuntimeError(f"Could not bootstrap bun ({last_err})")


def _build_botkit(repo_root: Path, log_fp: io.TextIOBase | None) -> None:
    src = repo_root / "components" / "botkit"
    out = repo_root / "server" / "static" / "botkit-real"
    if not (src / "package.json").is_file():
        raise RuntimeError(f"Bot Kit source missing at {src}")
    node = _find_cmd("node")
    npm = _find_cmd("npm")
    if not node or not npm:
        raise RuntimeError("Node.js and npm are required to build Bot Kit.")
    env = _base_node_env()

    if not (src / "node_modules" / "esbuild").is_dir() or not (src / "node_modules" / "react").is_dir():
        res = _run(
            [npm, "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org"],
            cwd=src,
            env=env,
            log_fp=log_fp,
        )
        if res.returncode != 0:
            raise RuntimeError(f"Bot Kit npm ci failed (exit {res.returncode})")

    out_new = out.with_name(out.name + ".new")
    out_old = out.with_name(out.name + ".old")
    shutil.rmtree(out_new, ignore_errors=True)
    out_new.mkdir(parents=True, exist_ok=True)

    esbuild_js = r"""
const path = require("node:path");
const { build } = require("esbuild");
const here = process.cwd();
const outFile = path.resolve(process.argv[1], "botkit-app.js");
build({
  entryPoints: [path.join(here, "assimilis-main.tsx")],
  bundle: true,
  minify: true,
  sourcemap: false,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": "\"production\"",
    "__GBO_PROBE__": "false"
  },
  alias: {
    "@hermes/plugin-sdk": path.join(here, "assimilis-sdk.tsx")
  },
  plugins: [{
    name: "resolve-novnc",
    setup(b) {
      b.onResolve({ filter: /novnc-rfb\.mjs$/ }, () => ({
        path: path.join(here, "vendor", "novnc-rfb.mjs")
      }));
    }
  }],
  outfile: outFile
}).catch(err => { console.error(err); process.exit(1); });
"""
    res = _run([node, "-e", esbuild_js, str(out_new)], cwd=src, env=env, log_fp=log_fp)
    if res.returncode != 0:
        raise RuntimeError(f"Bot Kit esbuild failed (exit {res.returncode})")

    (out_new / "index.html").write_text(
        """<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Bot Kit · Assimilis</title>
  <link rel="icon" type="image/svg+xml" href="/static/favicon.svg">
</head>
<body>
  <div id="botkit-root"></div>
  <script type="module" src="/botkit/botkit-app.js"></script>
</body>
</html>
""",
        encoding="utf-8",
    )
    for notice in (
        "LICENSE-APACHE-2.0",
        "LICENSE-HERMES-AGENT-MIT",
        "LICENSE-THIRD-PARTY-MIT",
        "NOTICE.md",
        "NOTICE-computer-viewer.md",
    ):
        fp = src / notice
        if fp.is_file():
            shutil.copy2(fp, out_new / notice)

    shutil.rmtree(out_old, ignore_errors=True)
    if out.exists():
        os.replace(out, out_old)
    os.replace(out_new, out)
    shutil.rmtree(out_old, ignore_errors=True)


def _build_openmausbot(repo_root: Path, log_fp: io.TextIOBase | None) -> None:
    src = repo_root / "components" / "openmausbot"
    if not (src / "package.json").is_file():
        raise RuntimeError(f"OpenMausBot source missing at {src}")
    node = _find_cmd("node")
    if not node:
        raise RuntimeError("Node.js is required to build OpenMausBot.")
    env = _base_node_env()
    pnpm = _pnpm_cmd("10.33.0")

    if not (src / "node_modules" / "vite" / "bin" / "vite.js").is_file() or not (src / "node_modules" / "esbuild").is_dir():
        res = _run(
            [*pnpm, "install", "--frozen-lockfile", "--ignore-scripts", "--config.engine-strict=false"],
            cwd=src,
            env=env,
            log_fp=log_fp,
        )
        if res.returncode != 0:
            res = _run(
                [*pnpm, "install", "--ignore-scripts", "--config.engine-strict=false"],
                cwd=src,
                env=env,
                log_fp=log_fp,
            )
            if res.returncode != 0:
                raise RuntimeError(f"OpenMausBot pnpm install failed (exit {res.returncode})")

    build_env = dict(env)
    node_opts = build_env.get("NODE_OPTIONS", "").strip()
    if "--max-old-space-size" not in node_opts:
        build_env["NODE_OPTIONS"] = f"{node_opts} --max-old-space-size=4096".strip()

    res = _run(
        [node, str(src / "node_modules" / "vite" / "bin" / "vite.js"), "build", "--outDir", str(src / "dist")],
        cwd=src,
        env=build_env,
        log_fp=log_fp,
    )
    if res.returncode != 0:
        raise RuntimeError(f"OpenMausBot vite build failed (exit {res.returncode})")

    res = _run([node, "scripts/bundle-server.mjs"], cwd=src, env=build_env, log_fp=log_fp)
    if res.returncode != 0:
        raise RuntimeError(f"OpenMausBot server bundle failed (exit {res.returncode})")


def _build_hermes_web(repo_root: Path, log_fp: io.TextIOBase | None) -> None:
    agent = repo_root / "hermes-agent"
    src = agent / "web"
    if not (src / "package.json").is_file():
        raise RuntimeError(f"Hermes WebUI source missing at {src}")

    pnpm_ver = "12.15.0"
    lock_json = agent / "pm" / "lock.json"
    if lock_json.is_file():
        try:
            d = json.loads(lock_json.read_text(encoding="utf-8"))
            pnpm_ver = str(((d.get("packages") or {}).get("pnpm") or {}).get("version") or pnpm_ver)
        except Exception:
            pass

    env = _base_node_env()
    env["HERMES_WEB_BUILD_LIGHT"] = "1"
    pnpm = _pnpm_cmd(pnpm_ver)

    res = _run(
        [*pnpm, "install", "--filter", "web...", "--frozen-lockfile", "--config.engine-strict=false"],
        cwd=agent,
        env=env,
        log_fp=log_fp,
    )
    if res.returncode != 0:
        res = _run(
            [*pnpm, "install", "--filter", "web...", "--config.engine-strict=false"],
            cwd=agent,
            env=env,
            log_fp=log_fp,
        )
        if res.returncode != 0:
            raise RuntimeError(f"Hermes WebUI pnpm install failed (exit {res.returncode})")

    res = _run([*pnpm, "--filter", "web", "run", "build"], cwd=agent, env=env, log_fp=log_fp)
    if res.returncode != 0:
        raise RuntimeError(f"Hermes WebUI build failed (exit {res.returncode})")

    out_index = agent / "hermes_cli" / "web_dist" / "index.html"
    alt_dist = src / "dist"
    if not out_index.is_file() and (alt_dist / "index.html").is_file():
        out_dir = agent / "hermes_cli" / "web_dist"
        shutil.rmtree(out_dir, ignore_errors=True)
        shutil.copytree(alt_dist, out_dir)


def _build_opendesign(repo_root: Path, log_fp: io.TextIOBase | None) -> None:
    src = repo_root / "components" / "opendesign"
    if not (src / "package.json").is_file():
        raise RuntimeError(f"Open Design source missing at {src}")
    env = _base_node_env()
    pnpm = _pnpm_cmd("10.33.2")

    res = _run(
        [*pnpm, "install", "--frozen-lockfile", "--ignore-scripts", "--config.engine-strict=false"],
        cwd=src,
        env=env,
        log_fp=log_fp,
    )
    if res.returncode != 0:
        res = _run(
            [*pnpm, "install", "--ignore-scripts", "--config.engine-strict=false"],
            cwd=src,
            env=env,
            log_fp=log_fp,
        )
        if res.returncode != 0:
            raise RuntimeError(f"Open Design pnpm install failed (exit {res.returncode})")

    # Rebuild native better-sqlite3 if needed (non-fatal if prebuilt or unavailable)
    _run([*pnpm, "--filter", "@open-design/daemon", "rebuild", "better-sqlite3"], cwd=src, env=env, log_fp=log_fp)

    res = _run([*pnpm, "--filter", "@open-design/daemon...", "build"], cwd=src, env=env, log_fp=log_fp)
    if res.returncode != 0:
        raise RuntimeError(f"Open Design daemon build failed (exit {res.returncode})")

    # Web static export (best-effort, needed for UI)
    _run([*pnpm, "--filter", "@open-design/web...", "build"], cwd=src, env=env, log_fp=log_fp)


def _ensure_t3code_local_tarballs(src: Path, log_fp: io.TextIOBase | None, *, include_mobile: bool = False) -> None:
    """Restore gitignored file:deps/*.tgz tarballs from upstream pingdotgg/t3code when missing."""
    rel_dirs = ["apps/web"]
    if include_mobile:
        rel_dirs.append("apps/mobile")
    for rel in rel_dirs:
        pkg_path = src / rel / "package.json"
        if not pkg_path.is_file():
            continue
        try:
            pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        for sec in ("dependencies", "devDependencies", "optionalDependencies"):
            deps = pkg.get(sec)
            if not isinstance(deps, dict):
                continue
            for val in deps.values():
                if isinstance(val, str) and val.startswith("file:deps/") and val.endswith(".tgz"):
                    rel_tgz = f"{rel}/{val[len('file:'):]}"
                    dest = src / rel_tgz
                    if dest.is_file():
                        continue
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    url = f"https://raw.githubusercontent.com/pingdotgg/t3code/main/{rel_tgz}"
                    if log_fp:
                        log_fp.write(f"[t3code] fetching missing gitignored tarball {url}\n")
                        log_fp.flush()
                    req = urllib.request.Request(url, headers={"User-Agent": "Assimilis-Builder/1.0"})
                    with urllib.request.urlopen(req, timeout=60) as resp:
                        tmp = dest.with_suffix(".tgz.tmp")
                        tmp.write_bytes(resp.read())
                        os.replace(tmp, dest)


def _build_t3code(repo_root: Path, log_fp: io.TextIOBase | None) -> None:
    src = repo_root / "components" / "t3code"
    pkg_file = src / "package.json"
    if not pkg_file.is_file():
        raise RuntimeError(f"T3 Code source missing at {src}")
    pnpm_ver = "12.14.0"
    try:
        pm = str(json.loads(pkg_file.read_text(encoding="utf-8")).get("packageManager") or "")
        if pm.startswith("pnpm@"):
            pnpm_ver = pm.split("@", 1)[1].strip()
    except Exception:
        pass
    env = _base_node_env()
    pnpm = _pnpm_cmd(pnpm_ver)

    _ensure_t3code_local_tarballs(src, log_fp, include_mobile=False)

    # Filter to web + server (skips apps/mobile and saves React Native / Expo disk space).
    res = _run(
        [*pnpm, "install", "--filter", "@t3tools/web...", "--filter", "t3...", "--frozen-lockfile", "--ignore-scripts", "--config.engine-strict=false"],
        cwd=src,
        env=env,
        log_fp=log_fp,
    )
    if res.returncode != 0:
        _ensure_t3code_local_tarballs(src, log_fp, include_mobile=True)
        res = _run(
            [*pnpm, "install", "--ignore-scripts", "--config.engine-strict=false"],
            cwd=src,
            env=env,
            log_fp=log_fp,
        )
        if res.returncode != 0:
            raise RuntimeError(f"T3 Code pnpm install failed (exit {res.returncode})")

    _run([*pnpm, "--filter", "@t3tools/web...", "build"], cwd=src, env=env, log_fp=log_fp)

    res = _run([*pnpm, "--filter", "t3...", "run", "build:bundle"], cwd=src, env=env, log_fp=log_fp)
    if res.returncode != 0:
        res = _run([*pnpm, "--filter", "t3...", "run", "build"], cwd=src, env=env, log_fp=log_fp)
        if res.returncode != 0:
            raise RuntimeError(f"T3 Code server build failed (exit {res.returncode})")


def _desired_opencode_version(repo_root: Path) -> str:
    pkg = repo_root / "components" / "opencode" / "package.json"
    if pkg.is_file():
        try:
            ver = str(json.loads(pkg.read_text(encoding="utf-8")).get("version") or "").strip().lstrip("v")
            if ver:
                return ver
        except Exception:
            pass
    return "2.3.0"


def _prebuilt_opencode_urls(repo_root: Path) -> list[tuple[str, str]]:
    """Return candidate official upstream opencode release asset URLs for this host."""
    sys_name = platform.system().lower()
    machine = platform.machine().lower()
    arch = "arm64" if machine in ("arm64", "aarch64") else "x64"
    if sys_name == "windows":
        asset = f"opencode-windows-{arch}.zip"
    elif sys_name == "darwin":
        asset = f"opencode-darwin-{arch}.zip"
    else:
        asset = f"opencode-linux-{arch}.tar.gz"
    ver = _desired_opencode_version(repo_root)
    return [
        (f"https://github.com/anomalyco/opencode/releases/download/v{ver}/{asset}", asset),
        (f"https://github.com/anomalyco/opencode/releases/latest/download/{asset}", asset),
    ]


def _download_prebuilt_opencode(repo_root: Path, log_fp: io.TextIOBase | None = None) -> Path:
    """Download the official prebuilt opencode binary into components/opencode/bin/."""
    src = repo_root / "components" / "opencode"
    exe = "opencode.exe" if _is_windows() else "opencode"
    out_bin = src / "bin" / exe
    out_bin.parent.mkdir(parents=True, exist_ok=True)

    last_err = ""
    for url, asset in _prebuilt_opencode_urls(repo_root):
        try:
            if log_fp:
                log_fp.write(f"[opencode] fetching prebuilt binary {url}\n")
                log_fp.flush()
            req = urllib.request.Request(url, headers={"User-Agent": "Assimilis-Builder/1.0"})
            with urllib.request.urlopen(req, timeout=180) as resp:
                raw = resp.read()
            tmp = out_bin.with_suffix(out_bin.suffix + ".tmp")
            extracted = False
            if asset.endswith(".zip"):
                with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                    member = next(
                        (m for m in zf.namelist() if m.endswith(f"/{exe}") or m == exe),
                        None,
                    )
                    if not member:
                        raise RuntimeError(f"{asset} did not contain {exe}")
                    tmp.write_bytes(zf.read(member))
                    extracted = True
            else:
                with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as tf:
                    member = next(
                        (m for m in tf.getmembers() if m.isfile() and (m.name.endswith(f"/{exe}") or Path(m.name).name == exe)),
                        None,
                    )
                    if not member:
                        raise RuntimeError(f"{asset} did not contain {exe}")
                    fp = tf.extractfile(member)
                    if fp is None:
                        raise RuntimeError(f"Could not read {member.name} from {asset}")
                    with fp:
                        tmp.write_bytes(fp.read())
                    extracted = True
            if not extracted:
                raise RuntimeError(f"Failed extracting {exe} from {asset}")
            if not _is_windows():
                os.chmod(tmp, 0o755)
            os.replace(tmp, out_bin)
            if log_fp:
                log_fp.write(f"[opencode] installed prebuilt binary to {out_bin}\n")
                log_fp.flush()
            return out_bin
        except Exception as exc:
            last_err = str(exc)
            if log_fp:
                log_fp.write(f"[opencode] prebuilt download failed from {url}: {exc}\n")
                log_fp.flush()
    raise RuntimeError(f"Prebuilt opencode download failed ({last_err})")


def _build_opencode(repo_root: Path, log_fp: io.TextIOBase | None) -> None:
    src = repo_root / "components" / "opencode"
    if not (src / "package.json").is_file():
        raise RuntimeError(f"OpenCode source missing at {src}")

    from_source = os.environ.get("ASSIMILIS_BUILD_OPENCODE_FROM_SOURCE", "").strip().lower() in ("1", "true", "yes")
    if not from_source:
        try:
            _download_prebuilt_opencode(repo_root, log_fp=log_fp)
            return
        except Exception as exc:
            if log_fp:
                log_fp.write(f"[opencode] prebuilt unavailable ({exc}); falling back to source build...\n")
                log_fp.flush()

    bun = ensure_bun(repo_root, log_fp=log_fp)
    env = _base_node_env()
    bun_dir = str(Path(bun).parent)
    env["PATH"] = bun_dir + os.pathsep + env.get("PATH", "")
    bun_cache = TOOLS_DIR / "bun-cache"
    bun_cache.mkdir(parents=True, exist_ok=True)
    env.setdefault("BUN_INSTALL_CACHE_DIR", str(bun_cache))

    res = _run([bun, "install", "--frozen-lockfile"], cwd=src, env=env, log_fp=log_fp, timeout=1200)
    if res.returncode != 0:
        res = _run([bun, "install"], cwd=src, env=env, log_fp=log_fp, timeout=1200)
        if res.returncode != 0:
            raise RuntimeError(f"OpenCode bun install failed (exit {res.returncode})")

    # --single builds only for the host OS/arch; --skip-install avoids pulling cross-OS musl/darwin packages.
    res = _run(
        [bun, "run", "--cwd", "packages/cli", "script/build.ts", "--single", "--skip-install"],
        cwd=src,
        env=env,
        log_fp=log_fp,
        timeout=1200,
    )
    if res.returncode != 0:
        res = _run(
            [bun, "run", "--cwd", "packages/cli", "script/build.ts", "--single", "--skip-install", "--skip-web-ui"],
            cwd=src,
            env=env,
            log_fp=log_fp,
            timeout=1200,
        )
        if res.returncode != 0:
            raise RuntimeError(f"OpenCode bun build failed (exit {res.returncode})")

    exe = "opencode.exe" if _is_windows() else "opencode"
    dist_root = src / "packages" / "cli" / "dist"
    built = next((p for p in dist_root.rglob(exe) if p.is_file()), None) if dist_root.is_dir() else None
    if not built:
        raise RuntimeError(f"OpenCode build finished without {exe} under {dist_root}")

    out_bin = src / "bin" / exe
    out_bin.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_bin.with_suffix(out_bin.suffix + ".tmp")
    shutil.copy2(built, tmp)
    if not _is_windows():
        os.chmod(tmp, 0o755)
    os.replace(tmp, out_bin)


def prune_disposable_caches(repo_root: Path = REPO_ROOT, log_fp: io.TextIOBase | None = None) -> list[str]:
    """Remove disposable build caches/modules that built static/binary targets no longer need at runtime.

    Keeps node_modules for unbundled Node servers (openmausbot, opendesign, t3code).
    """
    removed: list[str] = []
    candidates: list[tuple[Path, str | None]] = [
        (repo_root / "components" / "opencode" / "node_modules", "opencode"),
        (repo_root / "components" / "botkit" / "node_modules", "botkit"),
        (repo_root / ".tools" / "bun-cache", "opencode"),
        (repo_root / ".tools" / "pnpm-home", None),
    ]
    for target, req_comp in candidates:
        if not target.exists():
            continue
        if req_comp and not is_component_ready(repo_root, req_comp, check_stale=False):
            continue
        try:
            shutil.rmtree(target)
            removed.append(str(target))
            if log_fp:
                log_fp.write(f"[prune] removed disposable cache {target}\n")
                log_fp.flush()
        except OSError:
            pass
    return removed


_BUILDERS = {
    "botkit": _build_botkit,
    "openmausbot": _build_openmausbot,
    "hermes-web": _build_hermes_web,
    "opendesign": _build_opendesign,
    "t3code": _build_t3code,
    "opencode": _build_opencode,
}


def _acquire_build_lock(lock_path: Path) -> bool:
    """Prevent two concurrent component builders from colliding on the same repo."""
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    if lock_path.is_file():
        try:
            old_pid = int(lock_path.read_text(encoding="utf-8").strip() or "0")
        except Exception:
            old_pid = 0
        if old_pid and old_pid != os.getpid():
            alive = False
            if _is_windows():
                try:
                    import ctypes
                    h = ctypes.windll.kernel32.OpenProcess(0x1000, False, old_pid)
                    if h:
                        ctypes.windll.kernel32.CloseHandle(h)
                        alive = True
                except Exception:
                    alive = False
            else:
                try:
                    os.kill(old_pid, 0)
                    alive = True
                except OSError:
                    alive = False
            if alive:
                return False
    try:
        lock_path.write_text(str(os.getpid()), encoding="utf-8")
        return True
    except OSError:
        return True


def _release_build_lock(lock_path: Path) -> None:
    try:
        if lock_path.is_file() and lock_path.read_text(encoding="utf-8").strip() == str(os.getpid()):
            lock_path.unlink()
    except OSError:
        pass


def build_components(
    repo_root: Path = REPO_ROOT,
    *,
    only: list[str] | None = None,
    force: bool = False,
    min_free_gb: float = DEFAULT_MIN_FREE_GB,
    data_dir: Path | None = None,
    quiet: bool = False,
) -> list[BuildResult]:
    targets = list(only) if only else list(COMPONENT_ORDER)
    status_path = _status_file(data_dir)
    logs_dir = status_path.parent
    logs_dir.mkdir(parents=True, exist_ok=True)
    lock_path = logs_dir / "component_builds.lock"
    if not _acquire_build_lock(lock_path):
        if not quiet:
            print("[build] Another component build is already running; skipping duplicate launch.", flush=True)
        return [BuildResult(name, "skipped", "build already running in another process") for name in targets]

    # Try zero-rebuild prebuilt pack (local drop-in or GitHub Release) before compiling anything
    if not force:
        needed_now = [n for n in targets if n in _BUILDERS and not is_component_ready(repo_root, n)]
        if needed_now:
            try_install_prebuilt_pack(repo_root, needed_now, quiet=quiet)

    state: dict[str, Any] = {
        "pid": os.getpid(),
        "started_at": time.time(),
        "finished_at": None,
        "running": True,
        "components": {
            name: {
                "status": "ready" if (not force and is_component_ready(repo_root, name)) else "pending",
                "message": "up to date" if (not force and is_component_ready(repo_root, name)) else "queued",
                "updated_at": time.time(),
            }
            for name in COMPONENT_ORDER
        },
    }
    _write_status(status_path, state)

    results: list[BuildResult] = []
    try:
        for name in targets:
            if name not in _BUILDERS:
                res = BuildResult(name, "failed", f"Unknown component: {name}")
                results.append(res)
                continue

            if not force and is_component_ready(repo_root, name):
                free_gb = _free_disk_gb(repo_root)
                msg = f"up to date (free={free_gb:.2f} GB)"
                state["components"][name] = {"status": "ready", "message": msg, "updated_at": time.time()}
                _write_status(status_path, state)
                if not quiet:
                    print(f"[build] {name}: {msg}", flush=True)
                results.append(BuildResult(name, "skipped", msg, 0.0, free_gb))
                continue

            free_gb = _free_disk_gb(repo_root)
            from_source = os.environ.get("ASSIMILIS_BUILD_OPENCODE_FROM_SOURCE", "").strip().lower() in ("1", "true", "yes")
            need_gb = 0.25 if (name == "opencode" and not from_source) else min_free_gb
            if free_gb >= 0 and free_gb < need_gb:
                msg = f"skipped: low disk space ({free_gb:.2f} GB free < {need_gb:.1f} GB threshold)"
                state["components"][name] = {"status": "failed", "message": msg, "updated_at": time.time()}
                _write_status(status_path, state)
                if not quiet:
                    print(f"[build] {name}: {msg}", file=sys.stderr, flush=True)
                results.append(BuildResult(name, "failed", msg, 0.0, free_gb))
                continue

            log_path = logs_dir / f"build-{name}.log"
            state["components"][name] = {
                "status": "building",
                "message": f"Building {name}...",
                "log": str(log_path),
                "started_at": time.time(),
                "updated_at": time.time(),
            }
            _write_status(status_path, state)
            if not quiet:
                print(f"[build] {name}: building... (free={free_gb:.2f} GB, log={log_path})", flush=True)

            t0 = time.monotonic()
            try:
                with open(log_path, "w", encoding="utf-8", errors="replace") as log_fp:
                    _BUILDERS[name](repo_root, log_fp)
                if not is_component_ready(repo_root, name, check_stale=False):
                    raise RuntimeError(f"Expected build outputs missing after build: {component_outputs(repo_root, name)}")
                try:
                    write_prebuilt_manifest(repo_root, [name])
                except Exception:
                    pass
                dur = round(time.monotonic() - t0, 1)
                free_after = _free_disk_gb(repo_root)
                msg = f"built in {dur}s (free={free_after:.2f} GB)"
                state["components"][name] = {
                    "status": "ready",
                    "message": msg,
                    "log": str(log_path),
                    "duration_s": dur,
                    "updated_at": time.time(),
                }
                _write_status(status_path, state)
                if not quiet:
                    print(f"[build] {name}: {msg}", flush=True)
                results.append(BuildResult(name, "ready", msg, dur, free_after))
            except Exception as exc:
                dur = round(time.monotonic() - t0, 1)
                free_after = _free_disk_gb(repo_root)
                msg = f"failed after {dur}s: {exc}"
                state["components"][name] = {
                    "status": "failed",
                    "message": msg,
                    "log": str(log_path),
                    "duration_s": dur,
                    "updated_at": time.time(),
                }
                _write_status(status_path, state)
                if not quiet:
                    print(f"[build] {name}: {msg} (see {log_path})", file=sys.stderr, flush=True)
                results.append(BuildResult(name, "failed", msg, dur, free_after))
    finally:
        prune_disposable_caches(repo_root)
        state["running"] = False
        state["finished_at"] = time.time()
        _write_status(status_path, state)
        _release_build_lock(lock_path)

    return results


def missing_or_stale_components(repo_root: Path = REPO_ROOT) -> list[str]:
    return [name for name in COMPONENT_ORDER if not is_component_ready(repo_root, name)]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build bundled Assimilis agent components (Windows/macOS/Linux)")
    parser.add_argument("--only", nargs="+", choices=COMPONENT_ORDER, help="Build only the specified component(s)")
    parser.add_argument("--force", action="store_true", help="Rebuild even if outputs appear up to date")
    parser.add_argument("--check", action="store_true", help="Print status of each component and exit without building")
    parser.add_argument("--status-json", action="store_true", help="Output component readiness as JSON")
    parser.add_argument("--min-free-gb", type=float, default=DEFAULT_MIN_FREE_GB, help="Skip builds if free disk drops below this GB")
    parser.add_argument("--prune-caches", action="store_true", help="Remove disposable build caches after checking/building")
    parser.add_argument("--from-source", action="store_true", help="Compile opencode from source instead of fetching prebuilt binary")
    parser.add_argument("--stamp-manifest", action="store_true", help="Write .assimilis-prebuilt-manifest.json for all currently built components and exit")
    parser.add_argument("--no-prebuilt-download", action="store_true", help="Do not attempt to fetch prebuilt agent pack from GitHub Releases")
    parser.add_argument("--quiet", action="store_true", help="Suppress progress output")
    args = parser.parse_args(argv)

    if args.from_source:
        os.environ["ASSIMILIS_BUILD_OPENCODE_FROM_SOURCE"] = "1"
    if args.no_prebuilt_download:
        os.environ["ASSIMILIS_NO_PREBUILT_DOWNLOAD"] = "1"
    if args.stamp_manifest:
        payload = write_prebuilt_manifest(REPO_ROOT, args.only)
        if not args.quiet:
            print(f"[stamp] wrote {PREBUILT_MANIFEST_NAME} ({len(payload.get('components', {}))} components, platform={payload.get('platform')})")
        return 0
    if args.prune_caches:
        removed = prune_disposable_caches(REPO_ROOT)
        if not args.quiet:
            print(f"[prune] removed {len(removed)} disposable cache path(s), free={_free_disk_gb(REPO_ROOT):.2f} GB")
        if args.only is None and not args.force and not args.check and not args.status_json:
            return 0

    if args.check or args.status_json:
        info = {
            name: {
                "ready": is_component_ready(REPO_ROOT, name),
                "outputs_exist": is_component_ready(REPO_ROOT, name, check_stale=False),
                "outputs": [str(p) for p in component_outputs(REPO_ROOT, name)],
            }
            for name in (args.only or COMPONENT_ORDER)
        }
        if args.status_json:
            print(json.dumps({"free_gb": _free_disk_gb(REPO_ROOT), "components": info}, indent=2))
        else:
            print(f"Free disk: {_free_disk_gb(REPO_ROOT):.2f} GB")
            for name, st in info.items():
                label = "READY" if st["ready"] else ("STALE" if st["outputs_exist"] else "MISSING")
                print(f"  {name:14s} {label}")
        return 0 if all(st["ready"] for st in info.values()) else 1

    results = build_components(
        REPO_ROOT,
        only=args.only,
        force=args.force,
        min_free_gb=args.min_free_gb,
        quiet=args.quiet,
    )
    failed = [r for r in results if r.status == "failed"]
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
