"""UWI Mona Academic Intelligence - Course Notes & Materials Downloader.
Downloads course documents, lecture slides, assignments, and past papers into structured local storage.
"""
from __future__ import annotations

import html
from html.parser import HTMLParser
import logging
import os
import re
import time
import urllib.parse
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import requests

from .db import AcademicDatabase
from .session import UwiSessionManager

logger = logging.getLogger("uwi_academic.downloader")

DEFAULT_STORAGE_ROOT = Path("/opt/assimilis/components/uwi-academic/data/storage")

class HTMLTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text_parts = []
        self.skip = False
        self.current_tag = ''

    def handle_starttag(self, tag, attrs):
        self.current_tag = tag.lower()
        if tag.lower() in ('script', 'style', 'nav', 'header', 'footer', 'noscript', 'svg'):
            self.skip = True
        elif tag.lower() in ('h1', 'h2', 'h3', 'h4'):
            self.text_parts.append('\n\n### ')
        elif tag.lower() in ('p', 'div', 'br', 'li'):
            self.text_parts.append('\n')

    def handle_endtag(self, tag):
        if tag.lower() in ('script', 'style', 'nav', 'header', 'footer', 'noscript', 'svg'):
            self.skip = False
        elif tag.lower() in ('p', 'div', 'li'):
            self.text_parts.append('\n')

    def handle_data(self, data):
        if not self.skip and data.strip():
            self.text_parts.append(data.strip() + ' ')

    def get_text(self):
        raw = ''.join(self.text_parts)
        raw = re.sub(r'\n\s*\n', '\n\n', raw)
        return raw.strip()

COURSE_FOLDER_MAP = {
    18680: "COMP2130_Systems_Programming",
    18683: "COMP2140_Software_Engineering",
    18687: "COMP2190_Net_Centric_Computing",
    18627: "COMP2201_Discrete_Mathematics",
    19015: "FOUN1014_Critical_Reading_and_Writing",
    9733: "UWIML1_Mona_Library_Resources",
}


def sanitize_filename(name: str) -> str:
    """Sanitizes filename for filesystem safety."""
    clean = re.sub(r'[\/\\:\*\?\"<>\|]', '_', name)
    clean = re.sub(r'\s+', ' ', clean).strip()
    return clean[:120]


class CourseMaterialsDownloader:
    def __init__(
        self,
        db: Optional[AcademicDatabase] = None,
        session_manager: Optional[UwiSessionManager] = None,
        storage_root: Optional[Path] = None,
    ):
        self.db = db or AcademicDatabase()
        self.session_manager = session_manager or UwiSessionManager()
        self.storage_root = Path(storage_root or DEFAULT_STORAGE_ROOT)
        self.storage_root.mkdir(parents=True, exist_ok=True)
        self.session: Optional[requests.Session] = None
        self.sesskey: Optional[str] = None

    def ensure_authenticated(self) -> None:
        if not self.session:
            self.session, self.sesskey = self.session_manager.authenticate()

    def get_course_storage_dir(self, course_id: int, course_code: Optional[str] = None) -> Path:
        folder_name = COURSE_FOLDER_MAP.get(course_id)
        if not folder_name:
            code = (course_code or f"Course_{course_id}").split()[0].replace('/', '_')
            folder_name = f"{code}_Materials"
        cdir = self.storage_root / folder_name
        cdir.mkdir(parents=True, exist_ok=True)
        return cdir

    def download_material(self, material_id: int) -> Dict[str, Any]:
        """Downloads a single material record by ID."""
        self.ensure_authenticated()

        with self.db.get_connection() as conn:
            cur = conn.execute(
                """
                SELECT m.*, c.shortname AS course_shortname
                FROM materials m
                JOIN courses c ON m.course_id = c.course_id
                WHERE m.id = ?
                """,
                (material_id,),
            )
            row = cur.fetchone()
            if not row:
                raise ValueError(f"Material {material_id} not found")

        item = dict(row)
        return self._download_single_item(item)

    def _download_single_item(self, item: Dict[str, Any]) -> Dict[str, Any]:
        cid = item["course_id"]
        mid = item["id"]
        title = item["title"]
        file_url = item["file_url"]
        mod_type = item["mod_type"]
        section_name = item.get("section_name") or "General"

        cdir = self.get_course_storage_dir(cid, item.get("course_shortname"))
        # If section is specific (e.g. Week 1, Exams, Projects), create subfolder
        clean_sec = sanitize_filename(section_name)
        if clean_sec and clean_sec.lower() not in ("general", "none"):
            dest_dir = cdir / clean_sec
            dest_dir.mkdir(parents=True, exist_ok=True)
        else:
            dest_dir = cdir

        try:
            if mod_type == "resource":
                return self._download_resource(item, dest_dir)
            elif mod_type == "folder":
                return self._download_folder(item, dest_dir)
            elif mod_type == "url":
                return self._resolve_url_material(item, dest_dir)
            else:
                return {"status": "skipped", "message": f"Unsupported mod_type: {mod_type}"}
        except Exception as e:
            logger.warning("Error downloading material %d (%s): %s", mid, title, e)
            with self.db.get_connection() as conn:
                conn.execute(
                    "UPDATE materials SET download_status = 'FAILED' WHERE id = ?",
                    (mid,),
                )
            return {"status": "failed", "error": str(e), "material_id": mid}

    def _download_resource(self, item: Dict[str, Any], dest_dir: Path) -> Dict[str, Any]:
        mid = item["id"]
        title = item["title"]
        url = item["file_url"]

        resp = self.session.get(url, allow_redirects=True, timeout=25)
        # Check if wrapped in a Moodle frameset
        frame_match = re.search(
            r'<frame\s+src=\"(https://vle\.mona\.uwi\.edu/pluginfile\.php/[^\"]+)\"',
            resp.text,
        )
        if frame_match:
            real_url = frame_match.group(1).replace("&amp;", "&")
            resp = self.session.get(real_url, allow_redirects=True, timeout=30)

        # Determine filename
        filename = ""
        cd_hdr = resp.headers.get("Content-Disposition", "")
        if "filename=" in cd_hdr:
            cd_m = re.search(r'filename\*?=(?:UTF-8\'\')?\"?([^\";]+)\"?', cd_hdr)
            if cd_m:
                filename = urllib.parse.unquote(cd_m.group(1)).strip()

        if not filename:
            path_part = urllib.parse.urlparse(resp.url).path
            end_name = urllib.parse.unquote(os.path.basename(path_part))
            if end_name and not end_name.endswith(".php"):
                filename = end_name

        if not filename or filename.endswith(".php"):
            # Fall back to sanitized title + extension derived from content type
            ctype = resp.headers.get("Content-Type", "").lower()
            ext = ".pdf"
            if "presentation" in ctype or "powerpoint" in ctype:
                ext = ".pptx"
            elif "word" in ctype:
                ext = ".docx"
            elif "zip" in ctype:
                ext = ".zip"
            filename = f"{sanitize_filename(title)}{ext}"

        safe_filename = sanitize_filename(filename)
        save_path = dest_dir / safe_filename

        with open(save_path, "wb") as f:
            f.write(resp.content)

        size_bytes = len(resp.content)
        now = time.time()

        with self.db.get_connection() as conn:
            conn.execute(
                """
                UPDATE materials SET
                    local_path = ?,
                    file_size_bytes = ?,
                    download_status = 'DOWNLOADED',
                    downloaded_at = ?
                WHERE id = ?
                """,
                (str(save_path), size_bytes, now, mid),
            )

        return {
            "status": "downloaded",
            "material_id": mid,
            "filename": safe_filename,
            "size_bytes": size_bytes,
            "local_path": str(save_path),
        }

    def _download_folder(self, item: Dict[str, Any], dest_dir: Path) -> Dict[str, Any]:
        mid = item["id"]
        title = item["title"]
        url = item["file_url"]

        folder_dir = dest_dir / sanitize_filename(title)
        folder_dir.mkdir(parents=True, exist_ok=True)

        resp = self.session.get(url, timeout=20)
        file_links = re.findall(
            r'href=\"(https://vle\.mona\.uwi\.edu/pluginfile\.php/[^\"]+)\"[^>]*>(.*?)</a>',
            resp.text,
        )

        downloaded_files = []
        total_bytes = 0

        for flink, fname_raw in file_links:
            clean_fname = re.sub(r'<[^>]+>', '', fname_raw).strip()
            if not clean_fname:
                path_part = urllib.parse.urlparse(flink).path
                clean_fname = urllib.parse.unquote(os.path.basename(path_part))
            if not clean_fname or clean_fname.endswith(".php"):
                continue

            safe_name = sanitize_filename(clean_fname)
            file_dest = folder_dir / safe_name

            f_resp = self.session.get(flink.replace("&amp;", "&"), allow_redirects=True, timeout=25)
            with open(file_dest, "wb") as f:
                f.write(f_resp.content)

            f_size = len(f_resp.content)
            total_bytes += f_size
            downloaded_files.append({"name": safe_name, "size": f_size, "path": str(file_dest)})
            time.sleep(0.1)

        now = time.time()
        with self.db.get_connection() as conn:
            conn.execute(
                """
                UPDATE materials SET
                    local_path = ?,
                    file_size_bytes = ?,
                    download_status = 'DOWNLOADED',
                    downloaded_at = ?
                WHERE id = ?
                """,
                (str(folder_dir), total_bytes, now, mid),
            )

        return {
            "status": "downloaded",
            "material_id": mid,
            "folder": str(folder_dir),
            "files_count": len(downloaded_files),
            "total_bytes": total_bytes,
        }

    def _resolve_url_material(self, item: Dict[str, Any], dest_dir: Path) -> Dict[str, Any]:
        mid = item["id"]
        title = item["title"]
        url = item["file_url"]
        c_code = item.get("course_shortname", "UWI")

        session = self.session or requests.Session()
        resp = session.get(url, timeout=20)
        # Check .urlworkaround link
        workaround = re.search(r'<div class=\"urlworkaround\"><a href=\"([^\"]+)\"', resp.text)
        target_url = workaround.group(1) if workaround else resp.url

        safe_name = f"{sanitize_filename(title)}.url.md"
        meta_path = dest_dir / safe_name

        # Extract web note text if HTML page
        extracted_text = ""
        try:
            target_resp = requests.get(target_url, timeout=20, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64)"})
            if target_resp.status_code == 200 and "text/html" in target_resp.headers.get("Content-Type", ""):
                parser = HTMLTextExtractor()
                parser.feed(target_resp.text)
                extracted_text = parser.get_text()
        except Exception as e:
            logger.debug("Could not fetch external target url %s: %s", target_url, e)

        content = f"""# {title}
**Course**: {c_code}
- **Original VLE Module**: {url}
- **Resolved Target URL**: {target_url}
- **Indexed At**: {time.strftime('%Y-%m-%d %H:%M:%S')}

## Extracted Lecture & Reading Notes
{extracted_text if extracted_text else '*Interactive or secure external resource. Open target URL to view live.*'}
"""
        with open(meta_path, "w", encoding="utf-8") as f:
            f.write(content)

        # Also save dedicated .notes.md if substantial text was found
        notes_path = None
        if len(extracted_text) > 100:
            notes_path = dest_dir / f"{sanitize_filename(title)}.notes.md"
            with open(notes_path, "w", encoding="utf-8") as f:
                f.write(f"# {title}\n\n{extracted_text}\n")

        # If target_url points directly to a PDF or document, also attempt downloading it
        downloaded_direct = False
        if any(target_url.lower().endswith(ext) for ext in [".pdf", ".docx", ".pptx"]):
            try:
                doc_resp = requests.get(target_url, timeout=25)
                if doc_resp.status_code == 200:
                    doc_ext = os.path.splitext(target_url)[1]
                    doc_path = dest_dir / f"{sanitize_filename(title)}{doc_ext}"
                    with open(doc_path, "wb") as f:
                        f.write(doc_resp.content)
                    downloaded_direct = True
            except Exception:
                pass

        now = time.time()
        chosen_path = notes_path or meta_path
        fsize = os.path.getsize(chosen_path)
        with self.db.get_connection() as conn:
            conn.execute(
                """
                UPDATE materials SET
                    local_path = ?,
                    file_size_bytes = ?,
                    download_status = 'DOWNLOADED',
                    downloaded_at = ?
                WHERE id = ?
                """,
                (str(chosen_path), fsize, now, mid),
            )

        return {
            "status": "downloaded",
            "material_id": mid,
            "target_url": target_url,
            "local_path": str(meta_path),
            "direct_file": downloaded_direct,
        }

    def download_all_course_materials(
        self,
        course_id: Optional[int] = None,
        limit: int = 150,
        progress_callback: Optional[Callable[[int, int, str], None]] = None,
    ) -> Dict[str, Any]:
        """Downloads all course materials sequentially with safe pacing."""
        self.ensure_authenticated()

        query = """
            SELECT m.*, c.shortname AS course_shortname
            FROM materials m
            JOIN courses c ON m.course_id = c.course_id
            WHERE m.download_status != 'DOWNLOADED' OR m.local_path IS NULL
        """
        params: List[Any] = []
        if course_id:
            query += " AND m.course_id = ?"
            params.append(course_id)
        query += " ORDER BY m.course_id, m.id LIMIT ?"
        params.append(limit)

        with self.db.get_connection() as conn:
            cur = conn.execute(query, params)
            items = [dict(r) for r in cur.fetchall()]

        total = len(items)
        downloaded = 0
        failed = 0
        total_bytes = 0

        logger.info("Starting materials download: %d items queued", total)

        for i, item in enumerate(items):
            if progress_callback:
                progress_callback(i + 1, total, item["title"])

            res = self._download_single_item(item)
            if res.get("status") == "downloaded":
                downloaded += 1
                total_bytes += res.get("size_bytes", 0) + res.get("total_bytes", 0)
            elif res.get("status") == "failed":
                failed += 1

            time.sleep(0.15)  # Safe throttle to avoid overwhelming Mona VLE

        return {
            "status": "completed",
            "total_queued": total,
            "downloaded": downloaded,
            "failed": failed,
            "total_bytes": total_bytes,
            "storage_root": str(self.storage_root),
        }
