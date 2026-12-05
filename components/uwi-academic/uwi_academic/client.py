"""Moodle crawler and academic information extraction client for UWI Mona VLE.
Strictly READ-ONLY: extracts courses, deadlines, materials, and announcements.
Never submits assignments, attempts quizzes, or writes to Moodle.
"""
from __future__ import annotations

import html
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
import requests

from .db import AcademicDatabase
from .session import UwiSessionManager, HumanInterventionRequired, AuthenticationFailed

logger = logging.getLogger("uwi_academic.client")


class UwiClient:
    def __init__(self, session_manager: Optional[UwiSessionManager] = None):
        self.session_manager = session_manager or UwiSessionManager()
        self.session: Optional[requests.Session] = None
        self.sesskey: Optional[str] = None
        self.base_url = "https://vle.mona.uwi.edu"

    def ensure_authenticated(self, force: bool = False) -> None:
        if self.session and self.sesskey and not force:
            return
        self.session, self.sesskey = self.session_manager.authenticate(force_refresh=force)

    def discover_courses(self) -> List[Dict[str, Any]]:
        """Discovers all enrolled courses via Moodle timeline classification AJAX API."""
        self.ensure_authenticated()
        ajax_url = f"{self.base_url}/lib/ajax/service.php?sesskey={self.sesskey}&info=core_course_get_enrolled_courses_by_timeline_classification"
        payload = [{
            "index": 0,
            "methodname": "core_course_get_enrolled_courses_by_timeline_classification",
            "args": {"offset": 0, "limit": 48, "classification": "all", "sort": "fullname"}
        }]

        res = self.session.post(ajax_url, json=payload, timeout=20)
        data = res.json()
        if not data or "error" in data[0] and data[0]["error"]:
            raise RuntimeError(f"Failed to fetch enrolled courses: {data[0].get('exception', 'Unknown error')}")

        raw_courses = data[0]["data"]["courses"]
        results = []
        for c in raw_courses:
            cid = c.get("id")
            sname = c.get("shortname") or f"Course-{cid}"
            fname = c.get("fullname") or sname
            url = c.get("viewurl") or f"{self.base_url}/course/view.php?id={cid}"
            results.append({
                "course_id": cid,
                "shortname": sname,
                "fullname": fname,
                "url": url,
            })
        return results

    def fetch_calendar_action_events(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Extracts upcoming action events (assignments, quizzes, deadlines) with timestamps."""
        self.ensure_authenticated()
        ajax_url = f"{self.base_url}/lib/ajax/service.php?sesskey={self.sesskey}&info=core_calendar_get_action_events_by_timesort"
        payload = [{
            "index": 0,
            "methodname": "core_calendar_get_action_events_by_timesort",
            "args": {"timesortfrom": 0, "limitnum": min(limit, 50)}
        }]

        res = self.session.post(ajax_url, json=payload, timeout=20)
        data = res.json()
        if not data or "error" in data[0] and data[0]["error"]:
            logger.warning("Could not fetch calendar action events: %s", data)
            return []

        raw_events = data[0]["data"]["events"]
        events = []
        for ev in raw_events:
            course_info = ev.get("course", {})
            events.append({
                "moodle_event_id": ev.get("id"),
                "name": ev.get("name"),
                "modulename": ev.get("modulename"),
                "activity_id": ev.get("instance"),
                "course_id": course_info.get("id"),
                "course_shortname": course_info.get("shortname"),
                "course_fullname": course_info.get("fullname"),
                "timesort": ev.get("timesort"),
                "formatted_time": ev.get("formattedtime"),
                "url": ev.get("url"),
                "is_action_event": ev.get("isactionevent", True),
            })
        return events

    def crawl_course(self, course_id: int, course_url: str) -> Dict[str, Any]:
        """
        Visits a course page and extracts:
        - activities (assign, quiz) mapped to week / topic section
        - materials (resource, folder, url) mapped to week / topic section
        - forums
        - meeting links (Zoom, Meet, Teams)
        """
        self.ensure_authenticated()
        res = self.session.get(course_url, timeout=20)
        if res.status_code != 200:
            raise RuntimeError(f"HTTP {res.status_code} loading course {course_id}")

        page_html = res.text
        self.session_manager.check_human_intervention(page_html, res.url)

        activities = []
        materials = []
        forums = []
        seen_urls = set()

        # Check section blocks (Moodle 4 data-sectionname)
        section_matches = re.findall(
            r'<li[^>]*data-sectionname=\"([^\"]+)\"[^>]*>(.*?)</li>\s*(?=<li[^>]*data-sectionname|\s*</ul>|$)',
            page_html,
            re.DOTALL,
        )

        def extract_items_from_html(block_html: str, section_title: str) -> None:
            links = re.findall(
                r'<a[^>]*href=\"(https://vle\.mona\.uwi\.edu/mod/(assign|quiz|forum|resource|folder|url)/view\.php\?id=([0-9]+))\"[^>]*>(.*?)</a>',
                block_html,
            )
            for full_url, mod_type, instance_id, inner in links:
                if full_url in seen_urls:
                    continue
                seen_urls.add(full_url)

                clean_title = re.sub(r'<[^>]+>', ' ', inner).strip()
                clean_title = re.sub(r'\s+', ' ', clean_title)
                for suffix in [" File", " URL", " Assignment", " Quiz", " Forum", " Folder"]:
                    if clean_title.endswith(suffix):
                        clean_title = clean_title[:-len(suffix)].strip()

                if mod_type in ("assign", "quiz"):
                    activities.append({
                        "course_id": course_id,
                        "moodle_id": int(instance_id),
                        "mod_type": mod_type,
                        "title": clean_title,
                        "url": full_url,
                        "section_name": section_title,
                    })
                elif mod_type in ("resource", "folder", "url"):
                    materials.append({
                        "course_id": course_id,
                        "title": clean_title,
                        "file_url": full_url,
                        "mod_type": mod_type,
                        "file_type": "PDF/Doc" if mod_type == "resource" else mod_type.upper(),
                        "section_name": section_title,
                    })
                elif mod_type == "forum":
                    forums.append({
                        "course_id": course_id,
                        "title": clean_title,
                        "url": full_url,
                        "section_name": section_title,
                    })

        if section_matches:
            for sname_raw, scontent in section_matches:
                clean_sname = html.unescape(sname_raw).strip()
                extract_items_from_html(scontent, clean_sname)
        else:
            extract_items_from_html(page_html, "General")

        return {
            "course_id": course_id,
            "activities": activities,
            "materials": materials,
            "forums": forums,
        }

    def crawl_assignment_details(self, url: str) -> Dict[str, Any]:
        """Inspects an assignment page for submission status, due date, time remaining."""
        self.ensure_authenticated()
        try:
            res = self.session.get(url, timeout=15)
            if res.status_code != 200:
                return {}
            html = res.text
        except Exception as e:
            logger.warning("Failed to fetch assignment details from %s: %e", url, e)
            return {}

        details: Dict[str, Any] = {}

        # Look for Due date banner: "Due:  Thursday, 8 October 2026, 11:00 PM"
        due_match = re.search(
            r'Due:\s*([A-Za-z]+,\s*[0-9]+\s+[A-Za-z]+\s+[0-9]{4},\s*[0-9]+:[0-9]+\s*(?:AM|PM|am|pm))',
            html,
        )
        if due_match:
            details["due_date_str"] = due_match.group(1).strip()

        # Look for Opened date banner
        open_match = re.search(
            r'Opened:\s*([A-Za-z]+,\s*[0-9]+\s+[A-Za-z]+\s+[0-9]{4},\s*[0-9]+:[0-9]+\s*(?:AM|PM|am|pm))',
            html,
        )
        if open_match:
            details["opened_date_str"] = open_match.group(1).strip()

        # Parse table cells
        table_rows = re.findall(
            r'<tr[^>]*>.*?<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>.*?</tr>',
            html,
            re.DOTALL,
        )
        for th, td in table_rows:
            th_c = re.sub(r'<[^>]+>', ' ', th).strip().lower()
            td_c = re.sub(r'<[^>]+>', ' ', td).strip()
            td_c = re.sub(r'\s+', ' ', td_c)

            if "submission status" in th_c:
                if "submitted for grading" in td_c.lower():
                    details["submission_status"] = "SUBMITTED"
                elif "no submissions" in td_c.lower() or "not submitted" in td_c.lower():
                    details["submission_status"] = "UNSUBMITTED"
                else:
                    details["submission_status"] = td_c
            elif "due date" in th_c and not details.get("due_date_str"):
                details["due_date_str"] = td_c
            elif "time remaining" in th_c:
                details["time_remaining_str"] = td_c
            elif "grading status" in th_c:
                details["grading_status"] = td_c

        return details

    def crawl_forum_announcements(self, forum_url: str, course_id: int) -> List[Dict[str, Any]]:
        """Inspects an announcements forum for discussions."""
        self.ensure_authenticated()
        try:
            res = self.session.get(forum_url, timeout=15)
            if res.status_code != 200:
                return []
            html = res.text
        except Exception:
            return []

        # Find rows in discussion table
        rows = re.findall(
            r'<tr[^>]*class=\"discussion[^>]*>.*?<th[^>]*class=\"topic[^>]*>.*?<a[^>]*href=\"([^\"]+)\"[^>]*>([^<]+)</a>.*?<td[^>]*class=\"author[^>]*>.*?<a[^>]*>([^<]+)</a>',
            html,
            re.DOTALL,
        )
        announcements = []
        for url, title, author in rows:
            announcements.append({
                "course_id": course_id,
                "title": title.strip(),
                "author": author.strip(),
                "url": url,
            })
        return announcements

    def run_full_sync(self, db: AcademicDatabase, scan_type: str = "AUTO") -> Dict[str, Any]:
        """
        Executes a complete, coordinated academic scan across all enrolled courses:
        1. Discover courses
        2. Ingest calendar action events (due dates, timestamps)
        3. Crawl course pages for materials, assignments, quizzes, announcements
        4. Cross-verify deadlines and detect shifts
        5. Persist to AcademicDatabase with audit history
        """
        start_time = time.time()
        courses_scanned = 0
        activities_found = 0
        changes_detected = 0
        materials_found = 0
        errors: List[str] = []

        try:
            courses = self.discover_courses()
        except HumanInterventionRequired as e:
            db.record_scan(scan_type, "HUMAN_REQUIRED", 0, 0, 0, 0, str(e), start_time, time.time())
            db.add_notification("SCAN_ALERT", "Moodle Authentication Paused", str(e))
            raise
        except Exception as e:
            err_msg = f"Failed to authenticate/discover courses: {e}"
            db.record_scan(scan_type, "FAILED", 0, 0, 0, 0, err_msg, start_time, time.time())
            raise

        # 1. Upsert Courses
        for c in courses:
            db.upsert_course(c["course_id"], c["shortname"], c["fullname"], c["url"])

        # 2. Calendar Action Events (gives high-accuracy deadlines and timestamps)
        cal_events = self.fetch_calendar_action_events(limit=60)
        action_events_by_url: Dict[str, Dict[str, Any]] = {}
        for ev in cal_events:
            if ev.get("url"):
                action_events_by_url[ev["url"]] = ev
                # Also index base URL without extra query params
                clean_url = ev["url"].split("&")[0]
                action_events_by_url[clean_url] = ev

        # 3. Crawl Each Academic Course
        academic_courses = [
            c for c in courses
            if any(code in c["shortname"].upper() for code in ["COMP", "FOUN", "INFO", "MATH", "STAT"])
        ]
        # Include any remaining courses if filter is too restrictive
        target_courses = academic_courses if academic_courses else courses

        for c in target_courses:
            cid = c["course_id"]
            curl = c["url"]
            try:
                crawl_res = self.crawl_course(cid, curl)
                courses_scanned += 1

                # Ingest Materials
                for m in crawl_res.get("materials", []):
                    is_new = db.upsert_material(
                        course_id=cid,
                        title=m["title"],
                        file_url=m["file_url"],
                        mod_type=m["mod_type"],
                        section_name=m.get("section_name"),
                        file_type=m.get("file_type"),
                    )
                    if is_new:
                        materials_found += 1

                # Ingest Announcements
                for forum in crawl_res.get("forums", []):
                    # Check announcements forums
                    if "announcement" in forum["title"].lower() or "news" in forum["title"].lower():
                        ann_items = self.crawl_forum_announcements(forum["url"], cid)
                        for ann in ann_items:
                            db.upsert_announcement(
                                course_id=cid,
                                title=ann["title"],
                                url=ann["url"],
                                author=ann.get("author"),
                            )

                # Ingest Activities
                for act in crawl_res.get("activities", []):
                    act_url = act["url"]
                    # Check if calendar action event matches
                    cal_match = action_events_by_url.get(act_url) or action_events_by_url.get(act_url.split("&")[0])

                    due_timestamp = None
                    due_date_str = None
                    if cal_match:
                        due_timestamp = cal_match.get("timesort")
                        due_date_str = cal_match.get("formatted_time")

                    # Scrape assignment page for submission status and time remaining
                    extra_details: Dict[str, Any] = {}
                    if act["mod_type"] == "assign":
                        extra_details = self.crawl_assignment_details(act_url)
                        if not due_date_str and extra_details.get("due_date_str"):
                            due_date_str = extra_details["due_date_str"]

                    # Deadline classification
                    deadline_status = "CONFIRMED"
                    if not due_timestamp and not due_date_str:
                        deadline_status = "MISSING"

                    sub_status = extra_details.get("submission_status", "UNSUBMITTED")
                    grading_status = extra_details.get("grading_status")
                    time_rem = extra_details.get("time_remaining_str")

                    is_new, changed = db.upsert_activity(
                        course_id=cid,
                        mod_type=act["mod_type"],
                        title=act["title"],
                        url=act_url,
                        due_date_str=due_date_str,
                        due_timestamp=due_timestamp,
                        deadline_status=deadline_status,
                        submission_status=sub_status,
                        grading_status=grading_status,
                        time_remaining_str=time_rem,
                        moodle_id=act.get("moodle_id"),
                        raw_details=extra_details,
                        section_name=act.get("section_name"),
                    )
                    activities_found += 1
                    if changed:
                        changes_detected += 1

            except Exception as e:
                err_text = f"Error scanning course {c['shortname']}: {e}"
                logger.error(err_text)
                errors.append(err_text)

        end_time = time.time()
        final_status = "PARTIAL" if errors and courses_scanned > 0 else ("SUCCESS" if not errors else "FAILED")
        error_summary = "; ".join(errors) if errors else None

        db.record_scan(
            scan_type=scan_type,
            status=final_status,
            courses_scanned=courses_scanned,
            activities_found=activities_found,
            changes_detected=changes_detected,
            new_materials=materials_found,
            error_message=error_summary,
            started_at=start_time,
            completed_at=end_time,
        )

        return {
            "status": final_status,
            "courses_scanned": courses_scanned,
            "activities_found": activities_found,
            "changes_detected": changes_detected,
            "new_materials": materials_found,
            "errors": errors,
            "duration_ms": int((end_time - start_time) * 1000),
        }
