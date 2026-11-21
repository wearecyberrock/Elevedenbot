"""Copy AppFlowy workspace pages into Assimilis's notes vault as Markdown (owner, 2026-11-21).

"Data goes in Assimilis's own stores, so agents can use it: pages become notes in the vault
(Obsidian sees them)... The app's own database stays its source of truth; the copy into Assimilis
is kept up to date by its API."

Reads workspaces and pages from loopback AppFlowy-Cloud (127.0.0.1:7492) using the owner's
AppFlowy session token (obtained from appflowy_gaps /api/assimilis/sso or passed explicitly),
converts AppFlowy document blocks/deltas to clean Markdown with YAML frontmatter, and saves them
under <ASSIMILIS_NOTES_VAULT>/AppFlowy/<Workspace>/<Page>.md via api.world_vault.write().
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any

CLOUD = os.environ.get("ASSIMILIS_APPFLOWY_CLOUD", "http://127.0.0.1:7492").rstrip("/")
GAPS = os.environ.get("ASSIMILIS_APPFLOWY_GAPS", "http://127.0.0.1:7493").rstrip("/")

_UNSAFE_SEG = re.compile(r'[\0:*?"<>|/\\]+')


def _safe_name(name: str, fallback: str = "Untitled") -> str:
    clean = _UNSAFE_SEG.sub(" ", str(name or "")).strip().strip(".")
    clean = re.sub(r"\s+", " ", clean)
    return (clean or fallback)[:100]


def _http_json(url: str, headers: dict[str, str] | None = None, timeout: int = 15) -> dict:
    req = urllib.request.Request(url, headers=headers or {"Accept": "application/json"}, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read() or b"{}")


def _acquire_owner_token(token: str | None = None) -> str:
    if token:
        tok = token.strip()
        return tok if tok.lower().startswith("bearer ") else f"Bearer {tok}"
    sso = _http_json(GAPS + "/api/assimilis/sso", timeout=10)
    access = str(sso.get("access_token") or "").strip()
    if not access:
        raise RuntimeError("Could not obtain an AppFlowy owner session token from /api/assimilis/sso")
    return f"Bearer {access}"


def _delta_to_text(delta: Any) -> str:
    if isinstance(delta, str):
        return delta
    if not isinstance(delta, list):
        return ""
    parts = []
    for op in delta:
        if not isinstance(op, dict):
            continue
        ins = op.get("insert")
        if not isinstance(ins, str):
            continue
        attrs = op.get("attributes") if isinstance(op.get("attributes"), dict) else {}
        seg = ins
        if attrs.get("code"):
            seg = f"`{seg}`"
        if attrs.get("bold"):
            seg = f"**{seg}**"
        if attrs.get("italic"):
            seg = f"*{seg}*"
        if attrs.get("href"):
            seg = f"[{seg}]({attrs['href']})"
        parts.append(seg)
    return "".join(parts)


def extract_markdown_from_doc(doc: Any, title: str = "") -> str:
    """Convert an AppFlowy document JSON payload (blocks/delta tree, markdown field, or plain text) to Markdown."""
    if isinstance(doc, str):
        body = doc.strip()
        return body if body.startswith("#") or not title else f"# {title}\n\n{body}\n"
    if not isinstance(doc, dict):
        return f"# {title}\n" if title else ""

    # Direct markdown or text snapshot if provided
    for key in ("markdown", "md", "content", "text"):
        val = doc.get(key)
        if isinstance(val, str) and val.strip():
            body = val.strip()
            return body if body.startswith("#") or not title else f"# {title}\n\n{body}\n"

    # AppFlowy structured document: {document: {blocks: {id: {type, data, children}}, page_id, meta: {children_map, text_map}}}
    inner = doc.get("document") if isinstance(doc.get("document"), dict) else doc
    blocks = inner.get("blocks") if isinstance(inner.get("blocks"), dict) else {}
    meta = inner.get("meta") if isinstance(inner.get("meta"), dict) else {}
    children_map = meta.get("children_map") if isinstance(meta.get("children_map"), dict) else {}
    text_map = meta.get("text_map") if isinstance(meta.get("text_map"), dict) else {}
    page_id = str(inner.get("page_id") or "")

    lines: list[str] = []
    visited: set[str] = set()

    def walk_block(bid: str, depth: int = 0) -> None:
        if not bid or bid in visited:
            return
        visited.add(bid)
        blk = blocks.get(bid)
        if not isinstance(blk, dict):
            return
        btype = str(blk.get("type") or "").lower()
        data = blk.get("data") if isinstance(blk.get("data"), dict) else {}
        ext_id = str(blk.get("external_id") or "")
        delta = data.get("delta")
        if delta is None and ext_id and ext_id in text_map:
            raw_t = text_map[ext_id]
            delta = json.loads(raw_t) if isinstance(raw_t, str) and raw_t.startswith("[") else raw_t
        txt = _delta_to_text(delta) if isinstance(delta, list) else str(delta or data.get("text") or "")
        txt = txt.strip()
        indent = "  " * max(0, depth - 1)

        if btype == "heading":
            lvl = max(1, min(6, int(data.get("level") or 2)))
            if txt:
                lines.append(f"{'#' * lvl} {txt}")
        elif btype == "bulleted_list":
            if txt:
                lines.append(f"{indent}- {txt}")
        elif btype == "numbered_list":
            if txt:
                lines.append(f"{indent}1. {txt}")
        elif btype == "todo_list":
            mark = "x" if data.get("checked") else " "
            if txt:
                lines.append(f"{indent}- [{mark}] {txt}")
        elif btype == "quote":
            if txt:
                lines.append(f"> {txt}")
        elif btype == "code":
            lang = str(data.get("language") or "").strip()
            lines.append(f"```{lang}\n{txt}\n```")
        elif btype == "divider":
            lines.append("---")
        elif btype != "page":
            if txt:
                lines.append(txt)

        child_key = blk.get("children")
        kids = children_map.get(child_key) if isinstance(child_key, str) else (child_key if isinstance(child_key, list) else [])
        for kid in kids or []:
            walk_block(str(kid), depth + (0 if btype == "page" else 1))

    if page_id and page_id in blocks:
        walk_block(page_id, 0)
    elif blocks:
        for bid in blocks:
            walk_block(str(bid), 0)

    # Also support simple list-of-blocks shape: {blocks: [{type, text|delta}]}
    if not lines and isinstance(inner.get("blocks"), list):
        for blk in inner["blocks"]:
            if not isinstance(blk, dict):
                continue
            txt = _delta_to_text(blk.get("delta")) if isinstance(blk.get("delta"), list) else str(blk.get("text") or "").strip()
            if txt:
                lines.append(txt)

    body = "\n\n".join(line for line in lines if line).strip()
    if title and not body.startswith("# "):
        return f"# {title}\n\n{body}\n" if body else f"# {title}\n"
    return (body + "\n") if body else ""


def _walk_views(node: Any, prefix: list[str] | None = None) -> list[dict]:
    """Flatten an AppFlowy folder tree into [{view_id, name, path_parts}]."""
    out: list[dict] = []
    trail = list(prefix or [])
    if isinstance(node, list):
        for item in node:
            out.extend(_walk_views(item, trail))
        return out
    if not isinstance(node, dict):
        return out
    vid = str(node.get("view_id") or node.get("id") or "").strip()
    name = _safe_name(str(node.get("name") or node.get("title") or ""), fallback=vid[:8] or "Untitled")
    layout = node.get("layout")
    is_doc = layout in (0, "0", "Document", "document", None)
    children = node.get("children") or node.get("views") or []
    next_trail = trail + ([name] if name and not node.get("is_root") else [])
    if vid and is_doc and not node.get("is_root"):
        out.append({"view_id": vid, "name": name, "path_parts": next_trail})
    if isinstance(children, list) and children:
        out.extend(_walk_views(children, next_trail))
    return out


def _fetch_page_doc(cloud_url: str, headers: dict[str, str], ws_id: str, view_id: str) -> Any:
    for path in (
        f"/api/workspace/{ws_id}/collab/{view_id}?collab_type=0",
        f"/api/workspace/{ws_id}/page-view/{view_id}",
    ):
        try:
            res = _http_json(cloud_url + path, headers=headers, timeout=15)
            data = res.get("data") if isinstance(res, dict) and "data" in res else res
            if data is not None:
                return data
        except Exception:
            continue
    return {}


def _strip_frontmatter_synced_at(md: str) -> str:
    return re.sub(r"^synced_at: .*\n", "", md, flags=re.MULTILINE)


def sync_to_vault(token: str | None = None, cloud_url: str | None = None) -> dict:
    """Copy every AppFlowy workspace document into ASSIMILIS_NOTES_VAULT/AppFlowy/<Workspace>/<Page>.md."""
    from api import world_vault

    base_cloud = (cloud_url or CLOUD).rstrip("/")
    auth = _acquire_owner_token(token)
    headers = {"Authorization": auth, "Accept": "application/json"}

    me = _http_json(base_cloud + "/api/user/workspace", headers=headers, timeout=15)
    workspaces = (me.get("data") or {}).get("workspaces") or []

    synced: list[str] = []
    unchanged: list[str] = []
    skipped: list[dict] = []
    errors: list[dict] = []
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

    for ws in workspaces:
        ws_id = str(ws.get("workspace_id") or "").strip()
        ws_name = _safe_name(str(ws.get("workspace_name") or ws.get("name") or ""), fallback=ws_id[:8] or "Workspace")
        if not ws_id:
            continue
        try:
            folder_res = _http_json(f"{base_cloud}/api/workspace/{ws_id}/folder?depth=5", headers=headers, timeout=15)
            tree = folder_res.get("data") if isinstance(folder_res, dict) else folder_res
        except Exception as exc:
            errors.append({"workspace_id": ws_id, "error": str(exc)[:200]})
            continue

        views = _walk_views(tree)
        for view in views:
            vid = view["view_id"]
            parts = ["AppFlowy", ws_name] + view["path_parts"]
            rel_path = "/".join(parts) + ".md"
            try:
                doc = _fetch_page_doc(base_cloud, headers, ws_id, vid)
                body_md = extract_markdown_from_doc(doc, title=view["name"])
                frontmatter = (
                    "---\n"
                    "source: appflowy\n"
                    f"workspace_id: {ws_id}\n"
                    f"view_id: {vid}\n"
                    f"synced_at: {now_iso}\n"
                    "---\n\n"
                )
                full_md = frontmatter + body_md
                try:
                    existing = world_vault.read(rel_path).get("content", "")
                    if _strip_frontmatter_synced_at(existing) == _strip_frontmatter_synced_at(full_md):
                        unchanged.append(rel_path)
                        continue
                except FileNotFoundError:
                    pass
                world_vault.write(rel_path, full_md)
                synced.append(rel_path)
            except world_vault.VaultError as exc:
                skipped.append({"path": rel_path, "reason": str(exc)})
            except Exception as exc:
                errors.append({"path": rel_path, "error": str(exc)[:200]})

    vault_path, _ = world_vault.root()
    return {
        "ok": True,
        "folder": str(vault_path / "AppFlowy"),
        "workspaces": len(workspaces),
        "synced": synced,
        "unchanged": unchanged,
        "skipped": skipped,
        "errors": errors,
    }
