"""Assimilis WebUI API bridge for UWI Mona Academic Intelligence Subsystem.
"""
from __future__ import annotations

import json
import logging
import mimetypes
import sys
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional

# The component sits beside webui/ in every checkout (/opt/assimilis on the server);
# UWI_ACADEMIC_HOME overrides it.
import os as _os
_component_path = Path(
    _os.environ.get("UWI_ACADEMIC_HOME")
    or (Path(__file__).resolve().parents[2] / "components" / "uwi-academic")
).resolve()
if str(_component_path) not in sys.path:
    sys.path.insert(0, str(_component_path))

from uwi_academic.db import AcademicDatabase
from uwi_academic.briefing import AcademicBriefing
from uwi_academic.planner import AcademicPlanner
from uwi_academic.client import UwiClient
from uwi_academic.vault import UwiVault
from uwi_academic.monitor import UwiAcademicMonitor
from uwi_academic.downloader import CourseMaterialsDownloader
from uwi_academic.quiz import AcademicQuizGenerator
from uwi_academic.profile import load_profile


def _student_profile() -> Dict[str, Any]:
    """The student's details from the private profile file, never from code."""
    prof = load_profile()
    return {
        "name": prof["name"],
        "id": prof["student_id"],
        "program": prof["program"],
        "faculty": prof["faculty"],
        "institution": prof["institution"],
        "vle_url": prof["vle_url"],
    }

logger = logging.getLogger("webui.api.uwi_academic")

_db = AcademicDatabase()
_briefing = AcademicBriefing(_db)
_planner = AcademicPlanner(_db)
_vault = UwiVault()
_monitor = UwiAcademicMonitor(db=_db)
_downloader = CourseMaterialsDownloader(db=_db)
_quiz_gen = AcademicQuizGenerator(db=_db)

_download_lock = threading.Lock()
_download_state: Dict[str, Any] = {
    "is_running": False,
    "current_course": None,
    "downloaded": 0,
    "total": 0,
    "last_result": None,
}


def get_overview() -> Dict[str, Any]:
    courses = _db.list_courses()
    activities = _db.list_activities()
    urgent_deadlines = _db.list_activities(unsubmitted_only=True, only_upcoming=True)
    latest_scan = _db.get_latest_scan()
    today_briefing = _briefing.get_today_briefing()
    exams = _db.list_exams()
    meeting_links = _db.list_meeting_links()
    all_materials = _db.list_materials(limit=1000)
    downloaded_materials = [m for m in all_materials if m.get("download_status") == "DOWNLOADED" or m.get("local_path")]

    submitted_activities = [a for a in activities if a.get("submission_status") == "SUBMITTED"]
    completion_rate = round((len(submitted_activities) / len(activities) * 100) if activities else 0, 1)

    # Next auto-scan schedule
    now = time.time()
    last_scan_time = latest_scan["completed_at"] if latest_scan else now - 1800
    next_scan_time = last_scan_time + 7200  # every 2 hours
    auto_scan_info = {
        "enabled": True,
        "interval_seconds": 7200,
        "last_scan_time": last_scan_time,
        "next_scan_time": next_scan_time,
        "seconds_until_next": max(0, int(next_scan_time - now)),
        "status": "active"
    }

    return {
        "status": "ok",
        "student": _student_profile(),
        "stats": {
            "courses_count": len(courses),
            "activities_total": len(activities),
            "upcoming_deadlines_count": len(urgent_deadlines),
            "submitted_count": len(submitted_activities),
            "unsubmitted_count": len(activities) - len(submitted_activities),
            "completion_rate": completion_rate,
            "materials_count": len(all_materials),
            "downloaded_materials_count": len(downloaded_materials),
            "announcements_count": len(_db.list_announcements()),
            "exams_count": len(exams),
        },
        "latest_scan": latest_scan,
        "auto_scan": auto_scan_info,
        "today": today_briefing,
        "exams": exams,
        "meeting_links": meeting_links,
        "download_status": _download_state,
    }


def get_courses() -> Dict[str, Any]:
    courses = _db.list_courses()
    for c in courses:
        cid = c["course_id"]
        c_acts = _db.list_activities(course_id=cid)
        c_mats = _db.list_materials(course_id=cid, limit=500)
        c["activities_count"] = len(c_acts)
        c["materials_count"] = len(c_mats)
        c["submitted_count"] = sum(1 for a in c_acts if a.get("submission_status") == "SUBMITTED")
        c["unsubmitted_count"] = len(c_acts) - c["submitted_count"]
        c["downloaded_count"] = sum(1 for m in c_mats if m.get("download_status") == "DOWNLOADED" or m.get("local_path"))
    return {"status": "ok", "courses": courses}


def get_deadlines() -> Dict[str, Any]:
    all_acts = _db.list_activities()
    upcoming = _db.list_activities(unsubmitted_only=True, only_upcoming=True)
    unsubmitted = _db.list_activities(unsubmitted_only=True)
    changes = _db.list_deadline_changes(limit=20)
    return {
        "status": "ok",
        "all": all_acts,
        "upcoming": upcoming,
        "unsubmitted": unsubmitted,
        "changes": changes,
    }


def get_timetable() -> Dict[str, Any]:
    _planner.seed_official_timetable()
    events = _db.list_timetable_events()
    study_sessions = _db.list_study_sessions()
    weekly_cal = _planner.get_weekly_calendar()
    exams = _db.list_exams()
    meeting_links = _db.list_meeting_links()
    return {
        "status": "ok",
        "events": events,
        "weekly": weekly_cal,
        "study_sessions": study_sessions,
        "exams": exams,
        "meeting_links": meeting_links,
    }


def get_materials(course_id: Optional[int] = None, section_name: Optional[str] = None) -> Dict[str, Any]:
    mats = _db.list_materials(course_id=course_id, section_name=section_name, limit=600)
    # Ensure downloadable flag is exposed
    for m in mats:
        lp = m.get("local_path")
        m["is_local"] = bool(lp and Path(lp).exists())
    return {
        "status": "ok",
        "materials": mats,
        "download_state": _download_state,
    }


def get_announcements(course_id: Optional[int] = None) -> Dict[str, Any]:
    anns = _db.list_announcements(course_id=course_id, limit=50)
    return {"status": "ok", "announcements": anns}


def get_briefing() -> Dict[str, Any]:
    b = _briefing.get_today_briefing()
    md = _briefing.render_markdown_briefing()
    return {"status": "ok", "briefing": b, "markdown": md}


def get_exams() -> Dict[str, Any]:
    exams = _db.list_exams()
    return {"status": "ok", "exams": exams}


def get_meeting_links() -> Dict[str, Any]:
    links = _db.list_meeting_links()
    return {"status": "ok", "meeting_links": links}


def get_course_detail(course_ref: Any) -> Dict[str, Any]:
    dossier = _db.get_course_detail(course_ref)
    if not dossier:
        return {"status": "error", "message": f"Course {course_ref} not found"}
    return {"status": "ok", "dossier": dossier}


def serve_material_file(handler: Any, mid: Any) -> None:
    """Streams a downloaded local material file (PDF, PPTX, DOCX, MD) directly to client."""
    if not mid:
        handler.send_error(400, "Material ID required")
        return
    try:
        mat_id = int(mid)
    except ValueError:
        handler.send_error(400, "Invalid Material ID")
        return

    with _db.get_connection() as conn:
        cur = conn.execute("SELECT * FROM materials WHERE id = ?", (mat_id,))
        row = cur.fetchone()
        if not row:
            handler.send_error(404, "Material not found")
            return
        mat = dict(row)

    local_path_str = mat.get("local_path")
    if local_path_str and Path(local_path_str).exists() and Path(local_path_str).is_file():
        p = Path(local_path_str)
        ctype, _ = mimetypes.guess_type(str(p))
        if not ctype:
            ctype = "application/octet-stream"

        try:
            data = p.read_bytes()
            handler.send_response(200)
            handler.send_header("Content-Type", f"{ctype}; charset=utf-8" if "text" in ctype else ctype)
            handler.send_header("Content-Length", str(len(data)))
            safe_filename = p.name.replace('"', '\\"')
            handler.send_header("Content-Disposition", f'inline; filename="{safe_filename}"')
            handler.send_header("Cache-Control", "public, max-age=3600")
            handler.end_headers()
            handler.wfile.write(data)
        except Exception as e:
            logger.error("Error serving material file %s: %s", local_path_str, e)
            handler.send_error(500, f"Error reading file: {e}")
    elif mat.get("file_url") and str(mat["file_url"]).startswith("http"):
        handler.send_response(302)
        handler.send_header("Location", mat["file_url"])
        handler.end_headers()
    else:
        handler.send_error(404, "Material file is not downloaded locally yet")


def post_scan(body: Any = None) -> Dict[str, Any]:
    scan_type = "MANUAL"
    if isinstance(body, dict) and body.get("type"):
        scan_type = str(body["type"]).upper()
    try:
        res = _monitor.run_scan(scan_type=scan_type)
        return {"status": "ok", "result": res}
    except Exception as e:
        logger.error("Scan error: %s", e)
        return {"status": "error", "message": str(e)}


def post_plan(body: Any = None) -> Dict[str, Any]:
    days = 14
    if isinstance(body, dict) and body.get("days"):
        days = int(body["days"])
    plan = _planner.generate_study_plan(days_ahead=days)
    return {"status": "ok", "study_plan": plan, "sessions_count": len(plan)}


def post_download_materials(body: Any = None) -> Dict[str, Any]:
    """Triggers background or synchronous download of course notes and materials."""
    course_id = None
    if isinstance(body, dict) and body.get("course_id"):
        try:
            course_id = int(body["course_id"])
        except ValueError:
            course_id = None

    if _download_state["is_running"]:
        return {
            "status": "already_running",
            "message": "Materials download is already executing in background",
            "state": _download_state,
        }

    def _worker():
        with _download_lock:
            _download_state["is_running"] = True
            _download_state["current_course"] = course_id
            try:
                res = _downloader.download_all_course_materials(course_id=course_id, limit=200)
                _download_state["last_result"] = res
            except Exception as e:
                logger.error("Download worker error: %s", e)
                _download_state["last_result"] = {"status": "error", "error": str(e)}
            finally:
                _download_state["is_running"] = False

    t = threading.Thread(target=_worker, daemon=True)
    t.start()

    return {
        "status": "started",
        "message": "Course notes download initiated in background.",
        "course_id": course_id,
    }


def post_generate_quiz(body: Any = None) -> Dict[str, Any]:
    course_code = "COMP2201"
    topic = None
    num_q = 5
    if isinstance(body, dict):
        if body.get("course_code"):
            course_code = str(body["course_code"]).strip()
        if body.get("topic"):
            topic = str(body["topic"]).strip()
        if body.get("num_questions"):
            try:
                num_q = int(body["num_questions"])
            except ValueError:
                pass
    try:
        quiz = _quiz_gen.generate_quiz(course_code=course_code, topic=topic, num_questions=num_q)
        return {"status": "ok", "quiz": quiz}
    except Exception as e:
        logger.error("Quiz generation error: %s", e)
        return {"status": "error", "message": str(e)}


def get_quizzes(course_code: Optional[str] = None) -> Dict[str, Any]:
    quizzes = _quiz_gen.list_saved_quizzes(course_code=course_code)
    # If no quizzes saved yet for this course, auto-generate one
    if not quizzes and course_code:
        try:
            new_quiz = _quiz_gen.generate_quiz(course_code=course_code, num_questions=5)
            quizzes = [new_quiz]
        except Exception:
            pass
    return {"status": "ok", "quizzes": quizzes, "total": len(quizzes)}


def get_calendar(year: Optional[int] = None, month: Optional[int] = None) -> Dict[str, Any]:
    """Returns full academic calendar for specified or current month with topics & study resources."""
    try:
        return _planner.get_semester_calendar(year=year, month=month)
    except Exception as e:
        logger.error("Calendar generation error: %s", e)
        return {"status": "error", "message": str(e)}


def get_chat_system_context() -> str:
    """Provides real-time academic timetable and exam context for the agent's ephemeral system prompt."""
    try:
        return _briefing.get_llm_system_context()
    except Exception as e:
        logger.error("Error building academic system context: %s", e)
        return ""


def get_chat_query(query: str) -> Dict[str, Any]:
    """Answers specific academic commands directly via AcademicBriefing."""
    try:
        ans = _briefing.query(query)
        return {"status": "ok", "query": query, "answer": ans, "text": ans}
    except Exception as e:
        logger.error("Academic query error: %s", e)
        return {"status": "error", "message": str(e)}


def post_quiz_export_world(body: Any = None) -> Dict[str, Any]:
    """Exports a generated quiz as an Assimilis Object World canvas topology."""
    quiz_id = None
    if isinstance(body, dict):
        quiz_id = body.get("quiz_id")
    if not quiz_id:
        return {"status": "error", "message": "quiz_id is required"}
    try:
        topology = _quiz_gen.export_quiz_to_object_world(quiz_id)
        return {
            "status": "ok",
            "topology": topology,
            "object_count": len(topology.get("objects", [])),
        }
    except Exception as e:
        logger.error("Object World quiz export error: %s", e)
        return {"status": "error", "message": str(e)}

