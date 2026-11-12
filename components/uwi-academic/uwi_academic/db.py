"""Central Academic Database for UWI Academic Intelligence Subsystem.
Implements persistent storage, deadline change auditing, deduplication, and timetable tracking.
"""
from __future__ import annotations

import json
import re
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from . import paths

DEFAULT_DB_PATH = paths.db_path()


class AcademicDatabase:
    def __init__(self, db_path: Optional[Path] = None):
        self.db_path = Path(db_path or DEFAULT_DB_PATH)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def get_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _init_schema(self) -> None:
        with self.get_connection() as conn:
            conn.executescript(
                """
                -- Enrolled Courses
                CREATE TABLE IF NOT EXISTS courses (
                    course_id INTEGER PRIMARY KEY,
                    shortname TEXT NOT NULL,
                    fullname TEXT NOT NULL,
                    url TEXT NOT NULL,
                    enrolled_status TEXT DEFAULT 'active',
                    last_scanned_at REAL,
                    created_at REAL NOT NULL
                );

                -- Academic Activities (Assignments, Quizzes, Graded Labs, Exams)
                CREATE TABLE IF NOT EXISTS activities (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    moodle_id INTEGER,
                    course_id INTEGER NOT NULL,
                    mod_type TEXT NOT NULL, -- 'assign', 'quiz', 'forum', 'workshop', etc.
                    title TEXT NOT NULL,
                    url TEXT NOT NULL,
                    description TEXT,
                    due_date_str TEXT,
                    due_timestamp REAL,
                    deadline_status TEXT NOT NULL DEFAULT 'CONFIRMED', -- CONFIRMED, TENTATIVE, MISSING, CHANGED
                    submission_status TEXT DEFAULT 'UNSUBMITTED', -- 'SUBMITTED', 'UNSUBMITTED', 'GRADED'
                    grading_status TEXT,
                    time_remaining_str TEXT,
                    raw_details TEXT,
                    is_active INTEGER NOT NULL DEFAULT 1,
                    first_discovered_at REAL NOT NULL,
                    last_verified_at REAL NOT NULL,
                    FOREIGN KEY (course_id) REFERENCES courses(course_id) ON DELETE CASCADE,
                    UNIQUE(course_id, mod_type, url)
                );

                -- Deadline Change History (Audit Trail)
                CREATE TABLE IF NOT EXISTS deadline_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    activity_id INTEGER NOT NULL,
                    course_id INTEGER NOT NULL,
                    task_title TEXT NOT NULL,
                    previous_deadline_str TEXT,
                    previous_timestamp REAL,
                    new_deadline_str TEXT,
                    new_timestamp REAL,
                    detected_at REAL NOT NULL,
                    source_url TEXT NOT NULL,
                    acknowledged INTEGER NOT NULL DEFAULT 0,
                    FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE
                );

                -- Announcements
                CREATE TABLE IF NOT EXISTS announcements (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    course_id INTEGER NOT NULL,
                    moodle_post_id INTEGER,
                    title TEXT NOT NULL,
                    author TEXT,
                    url TEXT NOT NULL,
                    content TEXT,
                    posted_at_str TEXT,
                    posted_timestamp REAL,
                    discovered_at REAL NOT NULL,
                    FOREIGN KEY (course_id) REFERENCES courses(course_id) ON DELETE CASCADE,
                    UNIQUE(course_id, url)
                );

                -- Course Materials & Lecture Notes
                CREATE TABLE IF NOT EXISTS materials (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    course_id INTEGER NOT NULL,
                    section_name TEXT,
                    title TEXT NOT NULL,
                    mod_type TEXT NOT NULL, -- 'resource', 'folder', 'url', etc.
                    file_url TEXT NOT NULL,
                    file_type TEXT,
                    discovered_at REAL NOT NULL,
                    FOREIGN KEY (course_id) REFERENCES courses(course_id) ON DELETE CASCADE,
                    UNIQUE(course_id, file_url)
                );

                -- Timetable Events (Official Lectures, Labs, Tutorials)
                CREATE TABLE IF NOT EXISTS timetable_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    course_code TEXT NOT NULL,
                    title TEXT NOT NULL,
                    day_of_week TEXT NOT NULL, -- 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'
                    start_time TEXT NOT NULL, -- '10:00'
                    end_time TEXT NOT NULL, -- '10:59'
                    location TEXT,
                    event_type TEXT NOT NULL, -- 'Lecture', 'Tutorial', 'Lab', 'Seminar'
                    is_active INTEGER NOT NULL DEFAULT 1
                );

                -- Suggested Study Sessions (Autonomous Planner)
                CREATE TABLE IF NOT EXISTS study_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    course_code TEXT NOT NULL,
                    activity_id INTEGER,
                    task_title TEXT NOT NULL,
                    scheduled_date TEXT NOT NULL, -- 'YYYY-MM-DD'
                    start_time TEXT NOT NULL, -- 'HH:MM'
                    end_time TEXT NOT NULL, -- 'HH:MM'
                    duration_minutes INTEGER NOT NULL,
                    priority TEXT NOT NULL, -- 'CRITICAL', 'HIGH', 'MEDIUM', 'NORMAL'
                    reason TEXT,
                    status TEXT NOT NULL DEFAULT 'PLANNED', -- 'PLANNED', 'COMPLETED', 'DISMISSED'
                    created_at REAL NOT NULL,
                    FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE SET NULL
                );

                -- Scan History
                CREATE TABLE IF NOT EXISTS scan_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    scan_type TEXT NOT NULL DEFAULT 'AUTO', -- 'MORNING', 'EVENING', 'MANUAL', 'CLI'
                    status TEXT NOT NULL, -- 'SUCCESS', 'PARTIAL', 'FAILED', 'HUMAN_REQUIRED'
                    courses_scanned INTEGER DEFAULT 0,
                    activities_found INTEGER DEFAULT 0,
                    changes_detected INTEGER DEFAULT 0,
                    new_materials INTEGER DEFAULT 0,
                    error_message TEXT,
                    started_at REAL NOT NULL,
                    completed_at REAL NOT NULL,
                    duration_ms INTEGER NOT NULL
                );

                -- Notifications / Alerts
                CREATE TABLE IF NOT EXISTS notifications (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    category TEXT NOT NULL, -- 'DEADLINE_URGENT', 'DEADLINE_CHANGED', 'NEW_TASK', 'ANNOUNCEMENT', 'SCAN_ALERT'
                    title TEXT NOT NULL,
                    message TEXT NOT NULL,
                    course_code TEXT,
                    link_url TEXT,
                    is_read INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL
                );

                -- Final examinations (read by the briefing, API and UI; was never created,
                -- so a fresh database crashed on first use)
                CREATE TABLE IF NOT EXISTS exams (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    course_code TEXT NOT NULL,
                    course_title TEXT,
                    course_name TEXT,
                    exam_date TEXT,
                    exam_time TEXT,
                    time_slot TEXT,
                    venue TEXT
                );

                -- Online class meeting links (Zoom, Teams, ...)
                CREATE TABLE IF NOT EXISTS meeting_links (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    course_code TEXT NOT NULL,
                    platform TEXT,
                    title TEXT,
                    url TEXT,
                    schedule_note TEXT,
                    passcode TEXT
                );

                -- Indices for rapid querying
                CREATE INDEX IF NOT EXISTS idx_activities_due ON activities(due_timestamp);
                CREATE INDEX IF NOT EXISTS idx_activities_course ON activities(course_id);
                CREATE INDEX IF NOT EXISTS idx_activities_status ON activities(submission_status, deadline_status);
                CREATE INDEX IF NOT EXISTS idx_deadline_history_activity ON deadline_history(activity_id);
                CREATE INDEX IF NOT EXISTS idx_timetable_day ON timetable_events(day_of_week);
                CREATE INDEX IF NOT EXISTS idx_study_sessions_date ON study_sessions(scheduled_date);
                CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(is_read, created_at);
                """
            )

    # ---------------- Course Operations ---------------- #
    def upsert_course(self, course_id: int, shortname: str, fullname: str, url: str) -> None:
        now = time.time()
        with self.get_connection() as conn:
            conn.execute(
                """
                INSERT INTO courses (course_id, shortname, fullname, url, enrolled_status, created_at, last_scanned_at)
                VALUES (?, ?, ?, ?, 'active', ?, ?)
                ON CONFLICT(course_id) DO UPDATE SET
                    shortname = excluded.shortname,
                    fullname = excluded.fullname,
                    url = excluded.url,
                    enrolled_status = 'active',
                    last_scanned_at = excluded.last_scanned_at
                """,
                (course_id, shortname, fullname, url, now, now),
            )

    def list_courses(self) -> List[Dict[str, Any]]:
        course_purposes = {
            "COMP2130": "Low-level systems programming in C and assembly language under POSIX/Linux. Covers memory management, pointer arithmetic, CPU architecture, process lifecycle (fork/exec), IPC (pipes, signals), system calls, POSIX threads, synchronization primitives, and systems software design.",
            "COMP2140": "Disciplined software engineering lifecycle and development methodology. Covers Agile/Scrum processes, requirements analysis, UML object-oriented design, architectural and design patterns, comprehensive testing (unit, integration, regression), Git workflows, and team-based delivery. Lecturer: Dr. Claudine Allen.",
            "COMP2190": "Network architectures, protocols, and distributed application engineering. Covers the OSI 7-layer and TCP/IP stack, socket programming, application protocols (HTTP, DNS, DHCP), transport mechanisms (TCP flow/congestion control, UDP), IP routing, subnetting, network security, and client-server systems. Department of Computing.",
            "COMP2201": "Foundational mathematical structures and analytical techniques for computer science. Covers propositional and predicate logic, set theory, functions and relations, counting principles, permutations and combinations, discrete probability, asymptotic analysis and Big-O notation, recurrence relations, generating functions, and graph theory. Lecturer: Dr. Ashley Taylor.",
            "FOUN1014": "Advanced academic literacy and scholarly communication for STEM disciplines. Focuses on rhetorical analysis, scientific discourse, critique of published empirical research, academic synthesis, APA 7th edition referencing, and producing a formal Scientific Research Paper (SRP) proposal and portfolio. Department of Language, Linguistics & Philosophy (FHE).",
            "UWIML1": "Mona Library resources, academic databases (EBSCOhost, ScienceDirect), UWILinC repository, referencing tools, and research guidance.",
            "UWIMCE": "Official UWI Mona Course Evaluations portal for student feedback and teaching assessment.",
            "SHST0001": "Sexual Harassment Awareness and Prevention certificate training module.",
        }

        with self.get_connection() as conn:
            cur = conn.execute("SELECT * FROM courses ORDER BY shortname ASC")
            raw_courses = [dict(r) for r in cur.fetchall()]

        results = []
        for c in raw_courses:
            sname = c["shortname"]
            fname = c["fullname"]
            code_match = re.search(r'\b([A-Z]{4}[0-9]{4})\b', sname)
            ccode = code_match.group(1) if code_match else sname.split()[0]
            ctitle = fname.strip()
            if ctitle.startswith(ccode):
                ctitle = ctitle[len(ccode):].lstrip(' :-|')
            display_name = f"{ccode} — {ctitle}" if ctitle and ctitle != ccode else sname

            c["course_code"] = ccode
            c["course_title"] = ctitle
            c["display_name"] = display_name
            c["purpose"] = course_purposes.get(ccode, f"Official UWI Mona curriculum for {fname}.")
            results.append(c)

        return results

    # ---------------- Activity & Deadline Tracking ---------------- #
    def upsert_activity(
        self,
        course_id: int,
        mod_type: str,
        title: str,
        url: str,
        description: Optional[str] = None,
        due_date_str: Optional[str] = None,
        due_timestamp: Optional[float] = None,
        deadline_status: str = "CONFIRMED",
        submission_status: str = "UNSUBMITTED",
        grading_status: Optional[str] = None,
        time_remaining_str: Optional[str] = None,
        moodle_id: Optional[int] = None,
        raw_details: Optional[dict] = None,
        section_name: Optional[str] = None,
    ) -> Tuple[bool, bool]:
        """
        Upserts an academic activity.
        Returns (is_new, is_deadline_changed).
        """
        now = time.time()
        raw_json = json.dumps(raw_details or {})

        with self.get_connection() as conn:
            # Check existing
            cur = conn.execute(
                "SELECT id, due_date_str, due_timestamp, deadline_status, submission_status FROM activities WHERE course_id = ? AND mod_type = ? AND url = ?",
                (course_id, mod_type, url),
            )
            existing = cur.fetchone()

            if not existing:
                # Insert new activity
                conn.execute(
                    """
                    INSERT INTO activities (
                        moodle_id, course_id, mod_type, title, url, description,
                        due_date_str, due_timestamp, deadline_status, submission_status,
                        grading_status, time_remaining_str, raw_details, section_name,
                        is_active, first_discovered_at, last_verified_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                    """,
                    (
                        moodle_id,
                        course_id,
                        mod_type,
                        title,
                        url,
                        description,
                        due_date_str,
                        due_timestamp,
                        deadline_status,
                        submission_status,
                        grading_status,
                        time_remaining_str,
                        raw_json,
                        section_name,
                        now,
                        now,
                    ),
                )
                return True, False

            # Existing activity: check for deadline change
            act_id = existing["id"]
            old_ts = existing["due_timestamp"]
            old_str = existing["due_date_str"]

            changed = False
            # Check if timestamp changed significantly (more than 60 seconds diff)
            if due_timestamp and old_ts and abs(due_timestamp - old_ts) > 60:
                changed = True
            elif due_timestamp and not old_ts:
                changed = True
            elif due_date_str and old_str and due_date_str != old_str:
                changed = True

            new_status = "CHANGED" if changed else (deadline_status or existing["deadline_status"])

            if changed:
                # Record to deadline_history audit table
                conn.execute(
                    """
                    INSERT INTO deadline_history (
                        activity_id, course_id, task_title, previous_deadline_str,
                        previous_timestamp, new_deadline_str, new_timestamp,
                        detected_at, source_url
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        act_id,
                        course_id,
                        title,
                        old_str,
                        old_ts,
                        due_date_str,
                        due_timestamp,
                        now,
                        url,
                    ),
                )
                # Also log alert notification
                conn.execute(
                    """
                    INSERT INTO notifications (category, title, message, course_code, link_url, created_at)
                    VALUES ('DEADLINE_CHANGED', ?, ?, (SELECT shortname FROM courses WHERE course_id = ?), ?, ?)
                    """,
                    (
                        f"Deadline Changed: {title}",
                        f"Previous: {old_str or 'None'} -> New: {due_date_str}",
                        course_id,
                        url,
                        now,
                    ),
                )

            # Update existing activity
            conn.execute(
                """
                UPDATE activities SET
                    title = ?,
                    description = COALESCE(?, description),
                    due_date_str = COALESCE(?, due_date_str),
                    due_timestamp = COALESCE(?, due_timestamp),
                    deadline_status = ?,
                    submission_status = COALESCE(?, submission_status),
                    grading_status = COALESCE(?, grading_status),
                    time_remaining_str = COALESCE(?, time_remaining_str),
                    section_name = COALESCE(?, section_name),
                    raw_details = ?,
                    is_active = 1,
                    last_verified_at = ?
                WHERE id = ?
                """,
                (
                    title,
                    description,
                    due_date_str,
                    due_timestamp,
                    new_status,
                    submission_status,
                    grading_status,
                    time_remaining_str,
                    section_name,
                    raw_json,
                    now,
                    act_id,
                ),
            )
            return False, changed

    def list_activities(
        self,
        course_id: Optional[int] = None,
        only_upcoming: bool = False,
        unsubmitted_only: bool = False,
    ) -> List[Dict[str, Any]]:
        query = """
            SELECT a.*, c.shortname AS course_shortname, c.fullname AS course_fullname
            FROM activities a
            JOIN courses c ON a.course_id = c.course_id
            WHERE a.is_active = 1
        """
        params: List[Any] = []
        if course_id:
            query += " AND a.course_id = ?"
            params.append(course_id)
        if unsubmitted_only:
            query += " AND a.submission_status != 'SUBMITTED'"
        if only_upcoming:
            # tasks due in the future, or with missing deadlines
            now = time.time()
            query += " AND (a.due_timestamp IS NULL OR a.due_timestamp >= ?)"
            params.append(now)

        query += " ORDER BY CASE WHEN a.due_timestamp IS NULL THEN 9999999999 ELSE a.due_timestamp END ASC"

        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            return [dict(r) for r in cur.fetchall()]

    def list_deadline_changes(self, limit: int = 20) -> List[Dict[str, Any]]:
        with self.get_connection() as conn:
            cur = conn.execute(
                """
                SELECT dh.*, c.shortname AS course_shortname
                FROM deadline_history dh
                JOIN courses c ON dh.course_id = c.course_id
                ORDER BY dh.detected_at DESC
                LIMIT ?
                """,
                (limit,),
            )
            return [dict(r) for r in cur.fetchall()]

    # ---------------- Announcements & Materials ---------------- #
    def upsert_announcement(
        self,
        course_id: int,
        title: str,
        url: str,
        author: Optional[str] = None,
        content: Optional[str] = None,
        posted_at_str: Optional[str] = None,
        posted_timestamp: Optional[float] = None,
    ) -> bool:
        now = time.time()
        with self.get_connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO announcements (
                    course_id, title, author, url, content, posted_at_str, posted_timestamp, discovered_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(course_id, url) DO UPDATE SET
                    title = excluded.title,
                    author = COALESCE(excluded.author, announcements.author),
                    content = COALESCE(excluded.content, announcements.content),
                    posted_at_str = COALESCE(excluded.posted_at_str, announcements.posted_at_str)
                """,
                (course_id, title, author, url, content, posted_at_str, posted_timestamp, now),
            )
            return cur.rowcount > 0

    def list_announcements(self, course_id: Optional[int] = None, limit: int = 30) -> List[Dict[str, Any]]:
        query = """
            SELECT an.*, c.shortname AS course_shortname
            FROM announcements an
            JOIN courses c ON an.course_id = c.course_id
        """
        params: List[Any] = []
        if course_id:
            query += " WHERE an.course_id = ?"
            params.append(course_id)
        query += " ORDER BY an.discovered_at DESC LIMIT ?"
        params.append(limit)

        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            return [dict(r) for r in cur.fetchall()]

    def upsert_material(
        self,
        course_id: int,
        title: str,
        file_url: str,
        mod_type: str = "resource",
        section_name: Optional[str] = None,
        file_type: Optional[str] = None,
    ) -> bool:
        now = time.time()
        with self.get_connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO materials (course_id, section_name, title, mod_type, file_url, file_type, discovered_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(course_id, file_url) DO UPDATE SET
                    title = excluded.title,
                    section_name = COALESCE(excluded.section_name, materials.section_name),
                    file_type = COALESCE(excluded.file_type, materials.file_type)
                """,
                (course_id, section_name, title, mod_type, file_url, file_type, now),
            )
            return cur.rowcount > 0

    def list_materials(
        self,
        course_id: Optional[int] = None,
        section_name: Optional[str] = None,
        limit: int = 500,
    ) -> List[Dict[str, Any]]:
        query = """
            SELECT m.*, c.shortname AS course_shortname, c.fullname AS course_fullname
            FROM materials m
            JOIN courses c ON m.course_id = c.course_id
            WHERE 1=1
        """
        params: List[Any] = []
        if course_id:
            query += " AND m.course_id = ?"
            params.append(course_id)
        if section_name:
            query += " AND m.section_name = ?"
            params.append(section_name)

        query += " ORDER BY m.discovered_at DESC LIMIT ?"
        params.append(limit)

        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            rows = [dict(r) for r in cur.fetchall()]

        for r in rows:
            sname = r.get("course_shortname") or ""
            code_match = re.search(r'\b([A-Z]{4}[0-9]{4})\b', sname)
            ccode = code_match.group(1) if code_match else sname.split()[0]
            r["course_code"] = ccode
            # Also clean title
            ctitle = (r.get("course_fullname") or "").strip()
            if ctitle.startswith(ccode):
                ctitle = ctitle[len(ccode):].lstrip(' :-|')
            r["display_course"] = f"{ccode} — {ctitle}" if ctitle and ctitle != ccode else sname

        return rows

    # ---------------- Examinations & Meeting Links ---------------- #
    def list_exams(self, course_code: Optional[str] = None) -> List[Dict[str, Any]]:
        query = "SELECT * FROM exams WHERE 1=1"
        params: List[Any] = []
        if course_code:
            query += " AND course_code = ?"
            params.append(course_code.upper())
        query += " ORDER BY id ASC"
        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            return [dict(r) for r in cur.fetchall()]

    def list_meeting_links(self, course_code: Optional[str] = None) -> List[Dict[str, Any]]:
        query = "SELECT * FROM meeting_links WHERE 1=1"
        params: List[Any] = []
        if course_code:
            query += " AND course_code = ?"
            params.append(course_code.upper())
        query += " ORDER BY course_code ASC, id ASC"
        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            return [dict(r) for r in cur.fetchall()]

    def get_course_detail(self, course_id_or_code: Any) -> Optional[Dict[str, Any]]:
        """Returns deep dossier for an enrolled course."""
        courses = self.list_courses()
        target = None
        for c in courses:
            if str(c["course_id"]) == str(course_id_or_code):
                target = c
                break
            if c.get("course_code", "").upper() == str(course_id_or_code).upper():
                target = c
                break

        if not target:
            return None

        cid = target["course_id"]
        ccode = target["course_code"]

        activities = self.list_activities(course_id=cid)
        materials = self.list_materials(course_id=cid, limit=200)
        meetings = self.list_meeting_links(course_code=ccode)
        exams = self.list_exams(course_code=ccode)
        schedule = [ev for ev in self.list_timetable_events() if ev.get("course_code") == ccode]

        # Group materials by section
        sections_map: Dict[str, List[Dict[str, Any]]] = {}
        for m in materials:
            sec = m.get("section_name") or "General"
            sections_map.setdefault(sec, []).append(m)

        # Summaries
        submitted_count = sum(1 for a in activities if a.get("submission_status") == "SUBMITTED")
        unsubmitted_count = len(activities) - submitted_count
        downloaded_count = sum(1 for m in materials if m.get("download_status") == "DOWNLOADED" or m.get("local_path"))

        return {
            "course": target,
            "schedule": schedule,
            "meetings": meetings,
            "exams": exams,
            "activities": activities,
            "materials_by_section": sections_map,
            "materials_count": len(materials),
            "activities_count": len(activities),
            "submitted_count": submitted_count,
            "unsubmitted_count": unsubmitted_count,
            "downloaded_materials_count": downloaded_count,
        }

    # ---------------- Timetable & Study Sessions ---------------- #
    def seed_timetable_event(
        self,
        course_code: str,
        title: str,
        day_of_week: str,
        start_time: str,
        end_time: str,
        location: Optional[str] = None,
        event_type: str = "Lecture",
    ) -> None:
        with self.get_connection() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO timetable_events (
                    course_code, title, day_of_week, start_time, end_time, location, event_type, is_active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
                """,
                (course_code, title, day_of_week.lower(), start_time, end_time, location, event_type),
            )

    def list_timetable_events(self, day_of_week: Optional[str] = None) -> List[Dict[str, Any]]:
        query = "SELECT * FROM timetable_events WHERE is_active = 1"
        params: List[Any] = []
        if day_of_week:
            query += " AND day_of_week = ?"
            params.append(day_of_week.lower())
        query += " ORDER BY CASE day_of_week WHEN 'mon' THEN 1 WHEN 'tue' THEN 2 WHEN 'wed' THEN 3 WHEN 'thu' THEN 4 WHEN 'fri' THEN 5 WHEN 'sat' THEN 6 WHEN 'sun' THEN 7 END, start_time ASC"

        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            return [dict(r) for r in cur.fetchall()]

    def save_study_session(
        self,
        course_code: str,
        activity_id: Optional[int],
        task_title: str,
        scheduled_date: str,
        start_time: str,
        end_time: str,
        duration_minutes: int,
        priority: str,
        reason: str,
    ) -> int:
        now = time.time()
        with self.get_connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO study_sessions (
                    course_code, activity_id, task_title, scheduled_date,
                    start_time, end_time, duration_minutes, priority, reason, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PLANNED', ?)
                """,
                (
                    course_code,
                    activity_id,
                    task_title,
                    scheduled_date,
                    start_time,
                    end_time,
                    duration_minutes,
                    priority,
                    reason,
                    now,
                ),
            )
            return cur.lastrowid

    def list_study_sessions(self, target_date: Optional[str] = None) -> List[Dict[str, Any]]:
        query = "SELECT * FROM study_sessions"
        params: List[Any] = []
        if target_date:
            query += " WHERE scheduled_date = ?"
            params.append(target_date)
        query += " ORDER BY scheduled_date ASC, start_time ASC"

        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            return [dict(r) for r in cur.fetchall()]

    def clear_study_sessions(self) -> None:
        with self.get_connection() as conn:
            conn.execute("DELETE FROM study_sessions WHERE status = 'PLANNED'")

    # ---------------- Scan Logging ---------------- #
    def record_scan(
        self,
        scan_type: str,
        status: str,
        courses_scanned: int,
        activities_found: int,
        changes_detected: int,
        new_materials: int,
        error_message: Optional[str],
        started_at: float,
        completed_at: float,
    ) -> int:
        duration_ms = int((completed_at - started_at) * 1000)
        with self.get_connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO scan_history (
                    scan_type, status, courses_scanned, activities_found,
                    changes_detected, new_materials, error_message,
                    started_at, completed_at, duration_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    scan_type,
                    status,
                    courses_scanned,
                    activities_found,
                    changes_detected,
                    new_materials,
                    error_message,
                    started_at,
                    completed_at,
                    duration_ms,
                ),
            )
            return cur.lastrowid

    def get_latest_scan(self) -> Optional[Dict[str, Any]]:
        with self.get_connection() as conn:
            cur = conn.execute("SELECT * FROM scan_history ORDER BY id DESC LIMIT 1")
            row = cur.fetchone()
            return dict(row) if row else None

    def list_scans(self, limit: int = 15) -> List[Dict[str, Any]]:
        with self.get_connection() as conn:
            cur = conn.execute("SELECT * FROM scan_history ORDER BY id DESC LIMIT ?", (limit,))
            return [dict(r) for r in cur.fetchall()]

    # ---------------- Notifications ---------------- #
    def add_notification(
        self,
        category: str,
        title: str,
        message: str,
        course_code: Optional[str] = None,
        link_url: Optional[str] = None,
    ) -> int:
        now = time.time()
        with self.get_connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO notifications (category, title, message, course_code, link_url, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (category, title, message, course_code, link_url, now),
            )
            return cur.lastrowid

    def list_notifications(self, unread_only: bool = False, limit: int = 20) -> List[Dict[str, Any]]:
        query = "SELECT * FROM notifications"
        params: List[Any] = []
        if unread_only:
            query += " WHERE is_read = 0"
        query += " ORDER BY created_at DESC LIMIT ?"
        params.append(limit)

        with self.get_connection() as conn:
            cur = conn.execute(query, params)
            return [dict(r) for r in cur.fetchall()]

    def mark_notifications_read(self) -> None:
        with self.get_connection() as conn:
            conn.execute("UPDATE notifications SET is_read = 1 WHERE is_read = 0")
