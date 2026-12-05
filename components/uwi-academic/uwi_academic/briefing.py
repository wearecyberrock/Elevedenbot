"""Academic Briefing and Natural Language Query Engine for Assimilis.
Provides verified, source-linked responses to academic queries.
"""
from __future__ import annotations

import re
import time
from datetime import datetime, date, timedelta, timezone
from typing import Any, Dict, List, Optional

from .db import AcademicDatabase
from .profile import load_profile
from .planner import AcademicPlanner, DAYS_OF_WEEK

# Time formatting: Jamaican 12-hour format with lowercase am/pm as requested in user profile
JAMAICA_TZ = timezone(timedelta(hours=-5))

def format_time_12h(time_str: str) -> str:
    """Converts '14:00' to '2:00pm' or returns clean 12-hour string."""
    try:
        if ":" in time_str:
            parts = time_str.strip().split(":")
            h = int(parts[0])
            m = int(parts[1][:2])
            suffix = "am" if h < 12 else "pm"
            h12 = h if (h == 12 or h == 0) else (h % 12)
            if h12 == 0:
                h12 = 12
            return f"{h12}:{m:02d}{suffix}"
    except Exception:
        pass
    return time_str


class AcademicBriefing:
    def __init__(self, db: AcademicDatabase):
        self.db = db
        self.planner = AcademicPlanner(db)

    def get_today_briefing(self) -> Dict[str, Any]:
        """Generates the comprehensive 'What's happening with university today?' report."""
        now = datetime.now(JAMAICA_TZ)
        day_name = DAYS_OF_WEEK[now.weekday()]
        today_date_str = now.strftime("%Y-%m-%d")

        # 1. Today's classes
        today_classes = self.db.list_timetable_events(day_of_week=day_name)

        # 2. Upcoming & urgent deadlines (< 7 days or overdue)
        all_activities = self.db.list_activities(unsubmitted_only=True)
        urgent_deadlines = []
        overdue_tasks = []

        for act in all_activities:
            due_ts = act.get("due_timestamp")
            if due_ts:
                diff_sec = due_ts - now.timestamp()
                if diff_sec < 0:
                    overdue_tasks.append(act)
                elif diff_sec < 7 * 86400:
                    urgent_deadlines.append(act)
            elif act.get("deadline_status") == "MISSING":
                # Active task without formal deadline
                pass

        # 3. Recent announcements (last 14 days)
        announcements = self.db.list_announcements(limit=8)

        # 4. Recent materials
        recent_materials = self.db.list_materials(limit=8)

        # 5. Study sessions planned for today
        today_study = self.db.list_study_sessions(target_date=today_date_str)
        if not today_study:
            self.planner.generate_study_plan(days_ahead=7)
            today_study = self.db.list_study_sessions(target_date=today_date_str)

        # 6. Recent deadline changes
        recent_changes = self.db.list_deadline_changes(limit=5)

        # 7. Scan Health
        last_scan = self.db.get_latest_scan()

        # 8. Final Exams Schedule & Countdowns
        exams = self.db.list_exams()
        for ex in exams:
            ex_date_str = ex.get("exam_date", "")
            days_left = None
            try:
                clean_date = ex_date_str.split(",")[-1].strip() if "," in ex_date_str else ex_date_str
                dt = datetime.strptime(clean_date, "%B %d, %Y").replace(tzinfo=JAMAICA_TZ)
                days_left = (dt.date() - now.date()).days
            except Exception:
                pass
            ex["days_remaining"] = days_left

        # 9. Meeting links
        meeting_links = self.db.list_meeting_links()

        return {
            "date": today_date_str,
            "day": day_name.upper(),
            "today_classes": today_classes,
            "urgent_deadlines": urgent_deadlines,
            "overdue_tasks": overdue_tasks,
            "announcements": announcements,
            "recent_materials": recent_materials,
            "today_study": today_study,
            "recent_changes": recent_changes,
            "last_scan": last_scan,
            "exams": exams,
            "meeting_links": meeting_links,
        }

    def render_markdown_briefing(self) -> str:
        """Renders natural-language daily briefing in clean GitHub markdown."""
        b = self.get_today_briefing()
        now = datetime.now()
        lines = []

        lines.append(f"# 🎓 UWI Mona Academic Intelligence Briefing")
        lines.append(f"**Date**: {b['day']}, {b['date']} | **Jamaica Time**\n")

        # Classes Today
        lines.append(f"### 📅 Today's Schedule ({b['day']})")
        if b["today_classes"]:
            for c in b["today_classes"]:
                st = format_time_12h(c['start_time'])
                et = format_time_12h(c['end_time'])
                lines.append(f"- **{c['title']}**: {st} – {et} @ `{c.get('location', 'Campus')}`")
        else:
            lines.append("- *No scheduled university lectures or labs today. Clean study window.*")
        lines.append("")

        # Approaching Deadlines
        lines.append("### ⏳ Approaching Deadlines (< 7 Days)")
        if b["urgent_deadlines"]:
            for d in b["urgent_deadlines"][:6]:
                due_info = d.get('due_date_str') or 'Upcoming'
                clean_due = re.sub(r'<[^>]+>', '', due_info).strip()
                lines.append(f"- **[{d['course_shortname']}]** [{d['title']}]({d['url']}) — Due: *{clean_due}* ({d['submission_status']})")
        else:
            lines.append("- *No unsubmitted deadlines in the next 7 days.*")
        lines.append("")

        # Overdue Tasks (Action needed)
        if b["overdue_tasks"]:
            lines.append("### ⚠️ Overdue Coursework & Submissions")
            for ov in b["overdue_tasks"][:5]:
                due_info = ov.get('due_date_str') or 'Passed'
                clean_due = re.sub(r'<[^>]+>', '', due_info).strip()
                lines.append(f"- **[{ov['course_shortname']}]** [{ov['title']}]({ov['url']}) — Passed: *{clean_due}*")
            lines.append("")

        # Suggested Study Blocks
        lines.append("### 💡 Autonomous Study Priorities Today")
        if b["today_study"]:
            for s in b["today_study"]:
                lines.append(f"- **{s['start_time']} – {s['end_time']}**: {s['task_title']} `[{s['priority']}]`")
        else:
            lines.append("- *No specific study sessions booked for today.*")
        lines.append("")

        # Recent Announcements
        if b["announcements"]:
            lines.append("### 📢 Recent Course Announcements")
            for an in b["announcements"][:4]:
                auth = f" by {an['author']}" if an.get('author') else ""
                lines.append(f"- **[{an['course_shortname']}]** [{an['title']}]({an['url']}){auth}")
            lines.append("")

        # Recent Uploads
        if b["recent_materials"]:
            lines.append("### 📚 Newly Uploaded Course Materials")
            for m in b["recent_materials"][:5]:
                lines.append(f"- **[{m['course_shortname']}]** [{m['title']}]({m['file_url']}) (`{m['file_type']}`)")
            lines.append("")

        # Upcoming Final Exams
        if b.get("exams"):
            lines.append("### 🏛️ Official Final Examinations (Mona Semester 1)")
            for ex in b["exams"]:
                days_rem = f" ({ex['days_remaining']} days left)" if ex.get("days_remaining") is not None else ""
                lines.append(f"- **{ex['course_code']}** — {ex['course_title']}: {ex['exam_date']} at {ex['exam_time']} @ `{ex.get('venue')}`{days_rem}")
            lines.append("")

        # System Scan status
        scan = b["last_scan"]
        if scan:
            lines.append(f"> **Mona VLE Monitor**: Last scan `{scan['status']}` at {datetime.fromtimestamp(scan['completed_at']).strftime('%Y-%m-%d %I:%M%p').lower()} ({scan['courses_scanned']} courses, {scan['activities_found']} activities monitored).")

        return "\n".join(lines)

    def query(self, user_question: str) -> str:
        """Answers specific academic commands directly."""
        q = user_question.lower().strip()

        if any(k in q for k in ["today", "what's happening", "whats happening"]):
            return self.render_markdown_briefing()

        elif any(k in q for k in ["deadlines", "due this week", "what is due", "upcoming"]):
            activities = self.db.list_activities(unsubmitted_only=True, only_upcoming=True)
            if not activities:
                return "You have no upcoming unsubmitted deadlines recorded in Mona VLE."
            out = ["### 📅 Upcoming Course Deadlines & Tasks:\n"]
            for a in activities[:15]:
                clean_due = re.sub(r'<[^>]+>', '', a.get('due_date_str') or 'Pending announcement').strip()
                status_chip = f"`{a['deadline_status']}`"
                out.append(f"- **[{a['course_shortname']}]** [{a['title']}]({a['url']}) — Due: **{clean_due}** ({status_chip})")
            return "\n".join(out)

        elif any(k in q for k in ["exam", "exams", "finals", "examination", "final exam"]):
            exams = self.db.list_exams()
            now = datetime.now(JAMAICA_TZ)
            out = ["### 🏛️ Official Final Examinations Schedule (UWI Mona Semester 1):\n"]
            for ex in exams:
                ex_date_str = ex.get("exam_date", "")
                days_left = None
                try:
                    clean_date = ex_date_str.split(",")[-1].strip() if "," in ex_date_str else ex_date_str
                    dt = datetime.strptime(clean_date, "%B %d, %Y").replace(tzinfo=JAMAICA_TZ)
                    days_left = (dt.date() - now.date()).days
                except Exception:
                    pass
                days_rem = f" **({days_left} days left)**" if days_left is not None else ""
                out.append(f"- **{ex['course_code']}** — {ex['course_title']}: **{ex['exam_date']}** at `{ex['exam_time']}` @ `{ex.get('venue')}`{days_rem}")
            return "\n".join(out)

        elif any(k in q for k in ["class today", "classes today", "what class", "which class", "my class"]):
            now = datetime.now(JAMAICA_TZ)
            day_name = DAYS_OF_WEEK[now.weekday()]
            today_classes = self.db.list_timetable_events(day_of_week=day_name)
            out = [f"### 📅 Today's Classes ({now.strftime('%A')}, {now.strftime('%Y-%m-%d')}):\n"]
            if not today_classes:
                out.append("- *No scheduled university lectures or labs today. You have an open study window!*")
            else:
                for c in today_classes:
                    st = format_time_12h(c['start_time'])
                    et = format_time_12h(c['end_time'])
                    out.append(f"- **{c['title']}**: `{st} – {et}` @ `{c.get('location', 'Campus')}`")
            return "\n".join(out)

        elif any(k in q for k in ["timetable", "schedule", "classes"]):
            events = self.db.list_timetable_events()
            if not events:
                self.planner.seed_official_timetable()
                events = self.db.list_timetable_events()
            by_day: Dict[str, list] = {}
            for e in events:
                by_day.setdefault(e["day_of_week"].upper(), []).append(e)
            out = ["### 🏛️ Official Weekly Timetable (UWI Mona)\n"]
            for day in ["MON", "TUE", "WED", "THU", "FRI"]:
                evs = by_day.get(day, [])
                out.append(f"**{day}**:")
                if not evs:
                    out.append("- *No classes scheduled*")
                for ev in evs:
                    st = format_time_12h(ev['start_time'])
                    et = format_time_12h(ev['end_time'])
                    out.append(f"- `{st} – {et}`: **{ev['title']}** @ {ev.get('location', 'Campus')}")
                out.append("")
            return "\n".join(out)

        elif any(k in q for k in ["uncompleted", "outstanding", "not completed", "missing"]):
            uncompleted = self.db.list_activities(unsubmitted_only=True)
            out = [f"### 📋 Outstanding / Uncompleted Activities ({len(uncompleted)} total):\n"]
            for a in uncompleted[:15]:
                due = re.sub(r'<[^>]+>', '', a.get('due_date_str') or 'No date').strip()
                out.append(f"- **[{a['course_shortname']}]** [{a['title']}]({a['url']}) (Due: {due})")
            return "\n".join(out)

        elif any(k in q for k in ["materials", "lecture notes", "slides", "posted new"]):
            materials = self.db.list_materials(limit=15)
            out = ["### 📚 Recently Discovered Course Materials & Lecture Notes:\n"]
            for m in materials:
                out.append(f"- **[{m['course_shortname']}]** [{m['title']}]({m['file_url']}) (`{m['file_type']}`)")
            return "\n".join(out)

        elif any(k in q for k in ["changes", "deadline shift", "modified"]):
            changes = self.db.list_deadline_changes(limit=15)
            if not changes:
                return "No deadline changes detected since initial baseline scan."
            out = ["### 🔄 Detected Deadline Changes & Shifts:\n"]
            for ch in changes:
                det = datetime.fromtimestamp(ch['detected_at']).strftime('%b %d, %I:%M%p').lower()
                out.append(f"- **[{ch['course_shortname']}]** [{ch['task_title']}]({ch['source_url']}): Previous `{ch.get('previous_deadline_str') or 'None'}` -> **New `{ch.get('new_deadline_str')}`** (Detected {det})")
            return "\n".join(out)

        elif any(k in q for k in ["plan", "study week"]):
            plan = self.planner.generate_study_plan(days_ahead=7)
            out = ["### 🎯 Prioritized 7-Day Study Plan:\n"]
            for s in plan:
                out.append(f"- **{s['date']} ({s['time']})**: {s['task_title']} `[{s['priority']}]`")
            return "\n".join(out)

        return self.render_markdown_briefing()

    def get_llm_system_context(self) -> str:
        """Returns concise, high-priority context for Assimilis Agent system prompt."""
        now = datetime.now(JAMAICA_TZ)
        day_abbr = DAYS_OF_WEEK[now.weekday()]
        day_name = now.strftime("%A")
        today_date_str = now.strftime("%Y-%m-%d")

        today_classes = self.db.list_timetable_events(day_of_week=day_abbr)
        exams = self.db.list_exams()

        prof = load_profile()
        who = prof["name"] or "the student"
        details = ", ".join(x for x in (
            f"ID {prof['student_id']}" if prof["student_id"] else "",
            prof["program"], prof["faculty"]) if x)
        courses = self.db.list_courses()
        course_list = ", ".join(
            f"{c['shortname']} ({c['fullname']})" for c in courses) or "none recorded yet"
        lines = [
            f"### {prof['institution'].upper()} ACADEMIC INTELLIGENCE ({who.upper()})",
            f"- Student: {who}" + (f" ({details})" if details else ""),
            f"- Today: {day_name}, {today_date_str} (Kingston / Jamaica Time)",
            f"- Enrolled Courses: {course_list}"
        ]

        # Today's classes
        if today_classes:
            lines.append(f"#### Today's Classes ({day_name}):")
            for c in today_classes:
                st = format_time_12h(c['start_time'])
                et = format_time_12h(c['end_time'])
                lines.append(f"  * {st} – {et}: {c['title']} @ {c.get('location', 'Campus')}")
        else:
            lines.append(f"#### Today's Classes ({day_name}): No classes scheduled today.")

        # Final Exams
        lines.append("#### Official Final Examination Schedule (December 2026):")
        for ex in exams:
            lines.append(f"  * {ex['course_code']} ({ex['course_title']}): {ex['exam_date']} at {ex['exam_time']} @ {ex.get('venue')}")

        lines.append("#### Instructions:")
        lines.append(f"When {who} asks about classes, timetable, schedule, rooms, or final exams (e.g. 'what class do I have today?', 'when is my next exam?'), answer immediately, accurately, and concisely using the schedule above.")

        return "\n".join(lines)

