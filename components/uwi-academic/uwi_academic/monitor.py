"""Autonomous Monitor for UWI Mona Academic Intelligence.
Executes periodic background scans (7:00 AM & 7:00 PM Jamaica time), detects changes, and records telemetry.
"""
from __future__ import annotations

import logging
import sys
import time
from datetime import datetime
from typing import Any, Dict

from .db import AcademicDatabase
from .client import UwiClient
from .briefing import AcademicBriefing
from .planner import AcademicPlanner

logger = logging.getLogger("uwi_academic.monitor")


class UwiAcademicMonitor:
    def __init__(self, db: Optional[AcademicDatabase] = None, client: Optional[UwiClient] = None):
        self.db = db or AcademicDatabase()
        self.client = client or UwiClient()
        self.planner = AcademicPlanner(self.db)
        self.briefing = AcademicBriefing(self.db)

    def run_scan(self, scan_type: str = "AUTO") -> Dict[str, Any]:
        """Runs scheduled or manual scan, checks for deltas, updates timetable/study plan."""
        logger.info("Starting UWI Academic scan (type=%s)", scan_type)
        res = self.client.run_full_sync(self.db, scan_type=scan_type)

        # Recalculate study planner if changes detected or activities discovered
        if res.get("activities_found", 0) > 0:
            self.planner.seed_official_timetable()
            self.planner.generate_study_plan(days_ahead=14)

        # Check for urgent alerts
        urgent_tasks = self.db.list_activities(unsubmitted_only=True, only_upcoming=True)
        now = time.time()
        for t in urgent_tasks:
            due_ts = t.get("due_timestamp")
            if due_ts and 0 < (due_ts - now) <= 48 * 3600:
                # Due in under 48 hours
                self.db.add_notification(
                    category="DEADLINE_URGENT",
                    title=f"URGENT: {t['title']} due soon",
                    message=f"Course: {t.get('course_shortname')} | Due: {t.get('due_date_str')}",
                    course_code=t.get("course_shortname"),
                    link_url=t.get("url"),
                )

        return res
