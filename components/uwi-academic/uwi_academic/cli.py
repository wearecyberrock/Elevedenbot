"""CLI Entry Point for UWI Mona Academic Intelligence Subsystem.
"""
from __future__ import annotations

import argparse
import json
import sys
from typing import Optional

from .db import AcademicDatabase
from .client import UwiClient
from .briefing import AcademicBriefing
from .planner import AcademicPlanner
from .monitor import UwiAcademicMonitor
from .vault import UwiVault


def main(argv: Optional[list] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="uwi-academic",
        description="Assimilis UWI Mona Academic Intelligence System",
    )
    subparsers = parser.add_subparsers(dest="command", help="Academic Command")

    # Briefing / Daily
    subparsers.add_parser("briefing", help="What's happening with university today?")
    subparsers.add_parser("today", help="Alias for briefing")

    # Deadlines
    dl_parser = subparsers.add_parser("deadlines", help="Show upcoming coursework deadlines")
    dl_parser.add_argument("--all", action="store_true", help="Show all activities including completed")

    # Timetable
    subparsers.add_parser("timetable", help="Show official weekly timetable and lecture rooms")

    # Study Plan
    subparsers.add_parser("plan", help="Show prioritized 7-day autonomous study plan")

    # Materials
    subparsers.add_parser("materials", help="List newly uploaded lecture materials & slides")

    # Announcements
    subparsers.add_parser("announcements", help="Show recent course forum announcements")

    # Changes
    subparsers.add_parser("changes", help="Show detected deadline changes and audit log")

    # Scan
    scan_parser = subparsers.add_parser("scan", help="Run on-demand Moodle VLE sync")
    scan_parser.add_argument("--type", default="MANUAL", choices=["MANUAL", "MORNING", "EVENING", "CLI", "AUTO"])

    # Status / Health
    subparsers.add_parser("status", help="Inspect vault, session, and monitoring status")

    # Credentials and profile (kept out of the code, in private files)
    vs = subparsers.add_parser("vault-set", help="Save VLE login details, encrypted (the password is asked for, never echoed)")
    vs.add_argument("--username", required=True, help="VLE username (student ID)")
    vs.add_argument("--vle-url", default="https://vle.mona.uwi.edu")
    vs.add_argument("--moodle-user-id", type=int, default=None)
    subparsers.add_parser("vault-migrate", help="Encrypt an older plain-text vault in place")
    ps = subparsers.add_parser("profile-set", help="Save the student's name, ID, programme and faculty")
    for field in ("name", "student-id", "program", "faculty", "institution", "vle-url"):
        ps.add_argument(f"--{field}", default=None)

    args = parser.parse_args(argv)

    if args.command == "vault-set":
        import getpass
        from .vault import UwiCredentials
        password = getpass.getpass("VLE password: ")
        if not password:
            print("No password entered; nothing saved.", file=sys.stderr)
            return 1
        UwiVault().save_credentials(UwiCredentials(
            username=args.username, password=password,
            vle_base_url=args.vle_url, moodle_user_id=args.moodle_user_id))
        print("Saved, encrypted.")
        return 0

    if args.command == "vault-migrate":
        changed = UwiVault().migrate()
        print("Vault encrypted." if changed else "Nothing to do: no vault, or it is already encrypted.")
        return 0

    if args.command == "profile-set":
        from .profile import save_profile
        saved = save_profile({
            "name": args.name, "student_id": args.student_id, "program": args.program,
            "faculty": args.faculty, "institution": args.institution, "vle_url": args.vle_url,
        })
        print(f"Profile saved for {saved['name'] or '(no name set)'}.")
        return 0

    db = AcademicDatabase()
    briefing = AcademicBriefing(db)
    planner = AcademicPlanner(db)
    vault = UwiVault()

    cmd = args.command or "briefing"

    if cmd in ("briefing", "today"):
        print(briefing.render_markdown_briefing())
        return 0

    elif cmd == "deadlines":
        print(briefing.query("deadlines"))
        return 0

    elif cmd == "timetable":
        print(briefing.query("timetable"))
        return 0

    elif cmd == "plan":
        print(briefing.query("plan"))
        return 0

    elif cmd == "materials":
        print(briefing.query("materials"))
        return 0

    elif cmd == "announcements":
        anns = db.list_announcements(limit=20)
        print("### 📢 Recent Course Announcements (Mona VLE):\n")
        for an in anns:
            auth = f" by {an['author']}" if an.get('author') else ""
            print(f"- [{an['course_shortname']}] {an['title']}{auth} -> {an['url']}")
        return 0

    elif cmd == "changes":
        print(briefing.query("changes"))
        return 0

    elif cmd == "scan":
        print(f"Triggering Mona VLE scan ({args.type})...")
        monitor = UwiAcademicMonitor(db=db)
        try:
            res = monitor.run_scan(scan_type=args.type)
            print("\n=== Scan Complete ===")
            print(f"Status:             {res['status']}")
            print(f"Courses Monitored:  {res['courses_scanned']}")
            print(f"Activities Active:  {res['activities_found']}")
            print(f"Deadline Changes:   {res['changes_detected']}")
            print(f"Materials Indexed:  {res['new_materials']}")
            print(f"Duration:           {res['duration_ms']} ms")
            if res.get("errors"):
                print("Warnings/Errors:    ", res["errors"])
            return 0 if res["status"] in ("SUCCESS", "PARTIAL") else 1
        except Exception as e:
            print(f"Scan failed: {e}", file=sys.stderr)
            return 1

    elif cmd == "status":
        print("=== UWI Academic Intelligence Status ===")
        from .profile import load_profile
        print(f"Vault Configured:   {vault.is_configured()}")
        if vault.is_configured():
            print(f"Vault Encrypted:    {vault.is_encrypted()}"
                  + ("" if vault.is_encrypted() else "  (run: vault-migrate)"))
        creds = vault.load_credentials() if vault.is_configured() else None
        if creds:
            prof = load_profile()
            print(f"Student:            {prof['name'] or '(no profile set)'} (VLE user: {creds.username})")
            print(f"Target VLE:         {creds.vle_base_url}")
        courses = db.list_courses()
        print(f"Enrolled Courses:   {len(courses)}")
        activities = db.list_activities()
        print(f"Activities in DB:   {len(activities)}")
        materials = db.list_materials()
        print(f"Materials in DB:    {len(materials)}")
        latest_scan = db.get_latest_scan()
        if latest_scan:
            print(f"Latest Scan:        {latest_scan['status']} ({latest_scan['scan_type']}) at {latest_scan['completed_at']}")
        return 0

    return 0


if __name__ == "__main__":
    sys.exit(main())
