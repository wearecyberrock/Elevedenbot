"""HES Auto-Evolution & Self-Structuring Engine.

When Assimilis discovers a recurring real-life activity or goal from the user's journal,
chat, phone GPS/Health, or Desktop PC activity (for example: going to the gym), HES
autonomously builds and rearranges itself around that domain:

1. Creates/updates a dedicated Hermes skill (`$HERMES_HOME/skills/hes-auto/<domain>/SKILL.md`)
   so Assimilis knows the user's exact history, PRs, schedule, and coaching workflow.
2. Creates/links HES trackers (modules) and stores structured domain records
   (e.g., gym workout splits, exercises, sets, reps, weights, PRs).
3. Generates progressive next-session recommendations and schedules calendar blocks.
4. Rearranges HES dashboard priorities & layout so active domains surface first.
"""
from __future__ import annotations

from collections import Counter
from datetime import date, timedelta
import os
from pathlib import Path
import re

from .schema import slug

GYM_SPLITS = [
    {
        "split": "Push",
        "focus": "Chest, Shoulders & Triceps",
        "exercises": [
            {"name": "Incline Dumbbell Press", "sets": 3, "reps": "8-10", "rest_sec": 120},
            {"name": "Flat Bench Press", "sets": 3, "reps": "6-8", "rest_sec": 150},
            {"name": "Overhead Shoulder Press", "sets": 3, "reps": "8-10", "rest_sec": 120},
            {"name": "Lateral Raises", "sets": 4, "reps": "12-15", "rest_sec": 60},
            {"name": "Tricep Rope Pushdowns", "sets": 3, "reps": "10-12", "rest_sec": 75},
        ],
    },
    {
        "split": "Pull",
        "focus": "Back, Rear Delts & Biceps",
        "exercises": [
            {"name": "Pull-Ups / Lat Pulldown", "sets": 4, "reps": "8-10", "rest_sec": 120},
            {"name": "Barbell or Seated Cable Row", "sets": 3, "reps": "8-10", "rest_sec": 120},
            {"name": "Chest-Supported Row", "sets": 3, "reps": "10-12", "rest_sec": 90},
            {"name": "Face Pulls", "sets": 3, "reps": "15", "rest_sec": 60},
            {"name": "Incline Dumbbell Curls", "sets": 3, "reps": "10-12", "rest_sec": 75},
        ],
    },
    {
        "split": "Legs",
        "focus": "Quads, Hamstrings, Glutes & Core",
        "exercises": [
            {"name": "Barbell Back Squat / Hack Squat", "sets": 4, "reps": "6-8", "rest_sec": 150},
            {"name": "Romanian Deadlift", "sets": 3, "reps": "8-10", "rest_sec": 120},
            {"name": "Bulgarian Split Squats", "sets": 3, "reps": "10 each", "rest_sec": 90},
            {"name": "Seated Leg Curl", "sets": 3, "reps": "12", "rest_sec": 75},
            {"name": "Hanging Leg Raises", "sets": 3, "reps": "12-15", "rest_sec": 60},
        ],
    },
]

DOMAIN_BLUEPRINTS = {
    "gym": {
        "domain": "gym",
        "title": "Gym & Hypertrophy Training",
        "category": "looks_body",
        "goal": "Build lean muscle, strength, and visible physique discipline with progressive overload.",
        "tracker": {
            "id": "gym_session",
            "name": "Gym Session",
            "domain": "fitness.strength",
            "kind": "duration",
            "unit": "min",
            "goal": 60,
            "typical": 180,
            "aliases": ["gym", "workout", "weight training", "lifting", "push day", "pull day", "leg day"],
            "feeds": [{"stat": "flesh.strength", "per": 45, "gain": 0.25}, {"stat": "flesh.vitality", "per": 45, "gain": 0.15}],
            "reason": "Auto-evolved by HES after detecting regular gym activity.",
        },
        "schedule": [
            {"weekday": 0, "start": "17:30", "end": "18:45", "title": "Gym: Push Day"},
            {"weekday": 2, "start": "17:30", "end": "18:45", "title": "Gym: Pull Day"},
            {"weekday": 4, "start": "17:30", "end": "18:45", "title": "Gym: Legs Day"},
        ],
        "record_schema": ["split", "exercises", "duration_min", "bodyweight", "energy", "notes"],
        "dashboard_widgets": ["next_workout", "gym_prs", "weekly_volume"],
        "skill_guidance": (
            "1. Track every gym session with split (Push/Pull/Legs/Upper/Lower), exercises, sets, reps, and weights via `hes_log_domain_record(domain='gym', ...)`.\n"
            "2. Apply progressive overload: when the user hits the top of their target rep range with good form, recommend +2.5kg (or +5lb) next session.\n"
            "3. Cross-check HES sleep and nutrition/protein data before hard leg or heavy compound sessions; if sleep < 6h, adjust volume and push recovery.\n"
            "4. Keep upcoming gym slots on the HES calendar and adjust around exams, work blocks, or missed days automatically."
        ),
    },
    "looksmaxing": {
        "domain": "looksmaxing",
        "title": "Looksmaxing, Skincare & Grooming",
        "category": "looks_body",
        "goal": "Maximize skin clarity, hydration, posture, grooming consistency, and physical presentation.",
        "tracker": {
            "id": "skincare_routine",
            "name": "Skincare & Grooming",
            "domain": "fitness.vitality",
            "kind": "boolean",
            "unit": "day",
            "goal": 1,
            "aliases": ["skincare", "cleanser", "moisturizer", "sunscreen", "grooming"],
            "feeds": [{"stat": "flesh.vitality", "per": 1, "gain": 0.15}],
            "reason": "Auto-evolved by HES after detecting skincare/looksmaxing interest.",
        },
        "schedule": [
            {"weekday": 0, "start": "07:30", "end": "07:45", "title": "AM Skincare + Sunscreen"},
            {"weekday": 0, "start": "22:00", "end": "22:15", "title": "PM Cleanser + Moisturizer"},
            {"weekday": 6, "start": "11:00", "end": "11:30", "title": "Weekly Grooming & Haircut Check"},
        ],
        "record_schema": ["routine", "products", "water_liters", "sleep_hours", "notes"],
        "dashboard_widgets": ["routine_checklist", "grooming_cycle"],
        "skill_guidance": (
            "1. Maintain AM (cleanser, moisturizer, SPF) and PM (cleanser, active/moisturizer) skincare streaks.\n"
            "2. Track haircut/barber cycle every 14-21 days and hydration targets (2.5-3L water/day).\n"
            "3. Correlate skin/appearance notes in journal with sleep hours, junk food spending, and stress."
        ),
    },
    "social": {
        "domain": "social",
        "title": "Personality, Charisma & Social Mastery",
        "category": "personality_social",
        "goal": "Build genuine confidence, articulation, composure, and high-trust relationships through daily reps.",
        "tracker": {
            "id": "social_reps",
            "name": "Social Reps",
            "domain": "mind.social_bond",
            "kind": "count",
            "unit": "reps",
            "goal": 2,
            "aliases": ["social rep", "approached", "conversation", "networking", "voice call"],
            "feeds": [{"stat": "mind.social_bond", "per": 2, "gain": 0.2}, {"stat": "mind.communication", "per": 2, "gain": 0.15}],
            "reason": "Auto-evolved by HES after detecting social/personality growth logs.",
        },
        "schedule": [
            {"weekday": 1, "start": "16:00", "end": "16:30", "title": "Social Rep: Call or Meet Someone"},
            {"weekday": 4, "start": "16:00", "end": "16:30", "title": "Social Review & Articulation Drill"},
        ],
        "record_schema": ["interaction", "confidence", "composure", "takeaway"],
        "dashboard_widgets": ["social_streak", "communication_score"],
        "skill_guidance": (
            "1. Encourage real-world voice/in-person interactions over passive texting.\n"
            "2. After social events logged in the journal, extract one concrete win and one composure/articulation upgrade.\n"
            "3. Pair with HES writing/vocabulary clarity scores to sharpen how the user communicates."
        ),
    },
    "study": {
        "domain": "study",
        "title": "Deep Study & Academic Mastery",
        "category": "mind_focus",
        "goal": "Execute distraction-free deep study blocks with active recall instead of passive cramming.",
        "tracker": {
            "id": "deep_study",
            "name": "Deep Study",
            "domain": "mind.intellect",
            "kind": "duration",
            "unit": "min",
            "goal": 90,
            "typical": 360,
            "aliases": ["deep study", "revision", "exam prep", "flashcards", "anki"],
            "feeds": [{"stat": "mind.intellect", "per": 60, "gain": 0.25}, {"stat": "mind.memory", "per": 60, "gain": 0.15}],
            "reason": "Auto-evolved by HES after detecting study/course signals.",
        },
        "schedule": [
            {"weekday": 0, "start": "19:00", "end": "20:30", "title": "Deep Study Block (Active Recall)"},
            {"weekday": 2, "start": "19:00", "end": "20:30", "title": "Deep Study Block (Practice Problems)"},
            {"weekday": 4, "start": "19:00", "end": "20:00", "title": "Weekly Revision & Quiz"},
        ],
        "record_schema": ["subject", "topic", "duration_min", "recall_score", "next_topic"],
        "dashboard_widgets": ["study_blocks", "focus_ratio"],
        "skill_guidance": (
            "1. Enforce Teach Mode when AI dependency rises: make the user attempt problems first before giving full answers.\n"
            "2. Schedule active-recall study blocks around exam dates and cross-check phone/PC distraction telemetry.\n"
            "3. Store subject progress and weak topics in `hes_domain_records(domain='study')`."
        ),
    },
    "coding": {
        "domain": "coding",
        "title": "Engineering & Ship Velocity",
        "category": "mind_focus",
        "goal": "Ship real software daily in uninterrupted focus blocks.",
        "tracker": {
            "id": "deep_coding",
            "name": "Deep Coding",
            "domain": "skills.coding",
            "kind": "duration",
            "unit": "min",
            "goal": 90,
            "typical": 480,
            "aliases": ["coding", "programming", "building", "shipping"],
            "feeds": [{"stat": "skills.coding", "per": 60, "gain": 0.25}, {"stat": "mind.intellect", "per": 60, "gain": 0.1}],
            "reason": "Auto-evolved by HES after detecting coding activity.",
        },
        "schedule": [
            {"weekday": 1, "start": "20:00", "end": "21:30", "title": "Deep Build Sprint"},
            {"weekday": 3, "start": "20:00", "end": "21:30", "title": "Deep Build Sprint"},
        ],
        "record_schema": ["project", "shipped", "duration_min", "blocker"],
        "dashboard_widgets": ["ship_log", "focus_ratio"],
        "skill_guidance": (
            "1. Measure real shipped commits/features, not hours spent tweaking config.\n"
            "2. Combine Desktop PC IDE telemetry with short sprint blocks and automatic distraction popups."
        ),
    },
    "wealth": {
        "domain": "wealth",
        "title": "Wealth, Cashflow & Discipline",
        "category": "wealth_life",
        "goal": "Eliminate impulse spending, maximize savings rate, and build real income streams.",
        "tracker": {
            "id": "wealth_review",
            "name": "Wealth Check-in",
            "domain": "mind.intellect",
            "kind": "boolean",
            "unit": "day",
            "goal": 1,
            "aliases": ["money review", "budget check", "income work"],
            "feeds": [{"stat": "spirit.willpower", "per": 1, "gain": 0.1}],
            "reason": "Auto-evolved by HES after detecting active money/wealth tracking.",
        },
        "schedule": [
            {"weekday": 6, "start": "18:00", "end": "18:30", "title": "Weekly Cashflow & Budget Audit"},
        ],
        "record_schema": ["focus", "saved_amount", "impulse_leaks", "next_move"],
        "dashboard_widgets": ["cashflow_summary", "budget_alerts"],
        "skill_guidance": (
            "1. Cross-check auto-captured bank notifications and Gmail receipts against monthly budgets.\n"
            "2. Flag late-night food delivery or impulse spending patterns in the Self-Mirror."
        ),
    },
    "sleep": {
        "domain": "sleep",
        "title": "Sleep & Circadian Recovery",
        "category": "looks_body",
        "goal": "Lock in 7.5-8.5h consistent sleep to compound physique, looks, mood, and cognition.",
        "tracker": None,  # uses built-in sleep module
        "schedule": [
            {"weekday": 0, "start": "22:30", "end": "23:00", "title": "Wind-down & Phone Away"},
        ],
        "record_schema": ["bedtime", "wake_time", "hours", "quality"],
        "dashboard_widgets": ["sleep_consistency", "bedtime_guard"],
        "skill_guidance": (
            "1. Compare bedtime screen-off telemetry and Health Connect sleep hours against target bedtime.\n"
            "2. Fire bedtime guard popup when phone or PC stays active past bedtime."
        ),
    },
    "faith": {
        "domain": "faith",
        "title": "Faith, Integrity & Inner Composure",
        "category": "spirit",
        "goal": "Live with daily prayer, honesty, restraint, and unshakable moral backbone.",
        "tracker": {
            "id": "daily_reflection",
            "name": "Prayer & Integrity",
            "domain": "spirit.faith",
            "kind": "boolean",
            "unit": "day",
            "goal": 1,
            "aliases": ["prayer", "scripture", "gratitude", "integrity"],
            "feeds": [{"stat": "spirit.faith", "per": 1, "gain": 0.2}, {"stat": "spirit.integrity", "per": 1, "gain": 0.15}],
            "reason": "Auto-evolved by HES after detecting faith/integrity entries.",
        },
        "schedule": [
            {"weekday": 0, "start": "06:45", "end": "07:05", "title": "Morning Prayer & Focus"},
        ],
        "record_schema": ["practice", "reflection", "kept_promises"],
        "dashboard_widgets": ["faith_streak"],
        "skill_guidance": (
            "1. Anchor the morning with prayer/reflection and the night with an honest integrity review.\n"
            "2. Hold the user to their stated values when evaluating class promotions (e.g., Righteous Man)."
        ),
    },
}

TELEMETRY_DOMAIN_HINTS = (
    ("gym", ("gym", "strava", "strong", "hevy", "jefit", "myfitnesspal", "workout", "fitness")),
    ("coding", ("vscode", "code.exe", "cursor", "github.com", "terminal", "intellij", "pycharm", "stackoverflow")),
    ("study", ("anki", "coursera", "canvas", "moodle", "blackboard", "overleaf", "khanacademy", "obsidian", "notion")),
    ("wealth", ("tradingview", "robinhood", "interactive brokers", "mint", "ynab", "excel")),
)


def synthesize_blueprint(
    domain: str,
    *,
    title: str | None = None,
    goal: str | None = None,
    category: str | None = None,
    schedule: list[dict] | None = None,
    recommendations: list[str] | None = None,
    tracker: dict | None = None,
    skill_instructions: str | None = None,
) -> dict:
    """Return a rich domain blueprint, either from curated starters or synthesized dynamically for any domain."""
    key = slug(domain, "_")
    if not key:
        raise ValueError("Invalid domain name")
    base = dict(DOMAIN_BLUEPRINTS.get(key) or {})
    if not base:
        pretty = (title or key.replace("_", " ").title()).strip()[:60]
        base = {
            "domain": key,
            "title": pretty,
            "category": category or "custom",
            "goal": (goal or f"Build consistent, measurable mastery and efficiency in {pretty}.").strip()[:240],
            "tracker": {
                "id": f"auto_{key}"[:36],
                "name": pretty[:40],
                "domain": "skills.craft",
                "kind": "duration",
                "unit": "min",
                "goal": 45,
                "typical": 240,
                "aliases": [key.replace("_", " "), pretty.lower()],
                "feeds": [{"stat": "mind.intellect", "per": 45, "gain": 0.15}, {"stat": "spirit.willpower", "per": 45, "gain": 0.1}],
                "reason": f"Auto-evolved by HES for {pretty}.",
            },
            "schedule": [
                {"weekday": 1, "start": "18:00", "end": "18:45", "title": f"{pretty} Session"},
                {"weekday": 4, "start": "18:00", "end": "18:45", "title": f"{pretty} Session"},
            ],
            "record_schema": ["activity", "duration_min", "metric", "notes"],
            "dashboard_widgets": ["domain_log", "next_recommendation"],
            "skill_guidance": (
                f"1. Track every {pretty} session in structured `hes_domain_records(domain='{key}')`.\n"
                f"2. Recommend progressive next steps based on prior records and schedule upcoming blocks in HES Calendar.\n"
                f"3. Adapt frequency and difficulty automatically when sleep, focus, or energy shifts."
            ),
        }
    else:
        base = {k: (list(v) if isinstance(v, list) else dict(v) if isinstance(v, dict) else v) for k, v in base.items()}

    if title:
        base["title"] = str(title).strip()[:60]
    if goal:
        base["goal"] = str(goal).strip()[:240]
    if category:
        base["category"] = str(category).strip()[:32]
    if schedule is not None and isinstance(schedule, list):
        base["schedule"] = schedule[:7]
    if recommendations:
        base["custom_recommendations"] = [str(r).strip()[:200] for r in recommendations[:10] if str(r).strip()]
    if tracker is not None and isinstance(tracker, dict):
        base["tracker"] = tracker
    if skill_instructions:
        base["skill_guidance"] = str(skill_instructions).strip()[:3000]
    return base


def detect_domains(
    journal_entries: list[dict],
    telemetry_summary: dict,
    events: list[dict],
    existing_domains: set[str] | None = None,
) -> list[dict]:
    """Discover life domains from journal, phone/PC telemetry, and HES events."""
    scores = Counter()
    reasons: dict[str, list[str]] = {}

    def bump(dom: str, weight: int, reason: str):
        d = slug(dom, "_")
        if not d:
            return
        scores[d] += weight
        reasons.setdefault(d, [])
        if reason not in reasons[d] and len(reasons[d]) < 6:
            reasons[d].append(reason)

    for entry in journal_entries:
        for d in entry.get("domains") or ():
            bump(d, 2, f"Mentioned in journal: {entry.get('summary', '')[:70]}")

    for pl in telemetry_summary.get("places") or ():
        name = str(pl.get("place") or "").lower()
        if "gym" in name:
            bump("gym", 3, f"Phone GPS recorded {pl.get('minutes', 0)} min at Gym")
        elif "campus" in name or "library" in name:
            bump("study", 2, f"Phone GPS recorded {pl.get('minutes', 0)} min at {pl.get('place')}")

    if float((telemetry_summary.get("totals") or {}).get("workout_minutes") or 0) >= 15:
        bump("gym", 3, f"Health telemetry logged {telemetry_summary['totals']['workout_minutes']} workout min")

    for app_item in (telemetry_summary.get("top_apps") or []) + [
        {"name": d.get("domain", ""), "minutes": d.get("minutes", 0)}
        for d in (telemetry_summary.get("top_domains") or [])
    ]:
        blob = str(app_item.get("name") or "").lower()
        mins = float(app_item.get("minutes") or 0)
        if mins < 10:
            continue
        for dom, hints in TELEMETRY_DOMAIN_HINTS:
            if any(h in blob for h in hints):
                bump(dom, 2, f"Active usage ({mins:.0f} min) in {app_item.get('name')}")

    for ev in events[-80:]:
        mod = str(ev.get("module") or "").lower()
        if mod in ("gym_session", "pushups", "running", "workout", "weights"):
            bump("gym", 1, f"Logged training event ({mod})")
        elif mod in ("study", "deep_study", "class_attendance"):
            bump("study", 1, f"Logged study event ({mod})")
        elif mod == "sleep":
            bump("sleep", 1, "Tracked sleep sessions")

    existing = existing_domains or set()
    candidates = []
    for dom, score in scores.most_common(12):
        if score >= 2 or dom in existing:
            candidates.append({
                "domain": dom,
                "score": int(score),
                "already_evolved": dom in existing,
                "reasons": reasons.get(dom, []),
            })
    return candidates


def _gym_progressive_recommendation(records: list[dict], today: date) -> dict:
    """Inspect stored gym workout records and recommend the next split, exercises, and progressive weights."""
    last_split = None
    best_by_ex: dict[str, dict] = {}
    for rec in records:
        d = rec.get("data") or {}
        sp = str(d.get("split") or "").strip().lower()
        if sp and last_split is None:
            last_split = sp
        for ex in d.get("exercises") or ():
            if not isinstance(ex, dict) or not ex.get("name"):
                continue
            key = str(ex["name"]).strip().lower()
            weight = float(ex.get("weight") or 0)
            reps = ex.get("reps")
            prev = best_by_ex.get(key)
            if not prev or weight >= prev.get("weight", 0):
                best_by_ex[key] = {"name": ex["name"], "weight": weight, "reps": reps, "sets": ex.get("sets", 3)}

    order = [s["split"].lower() for s in GYM_SPLITS]
    if last_split in order:
        next_idx = (order.index(last_split) + 1) % len(GYM_SPLITS)
    else:
        next_idx = 0
    template = GYM_SPLITS[next_idx]

    plan_exercises = []
    for ex in template["exercises"]:
        item = dict(ex)
        hist = best_by_ex.get(ex["name"].lower())
        if hist and hist.get("weight", 0) > 0:
            # Progressive overload: suggest +2.5kg if previous reps hit top or >=10
            prev_w = hist["weight"]
            try:
                rep_num = int(str(hist.get("reps") or "0").split("-")[-1])
            except ValueError:
                rep_num = 0
            bump = 2.5 if rep_num >= 10 else 0.0
            item["last_weight_kg"] = prev_w
            item["target_weight_kg"] = round(prev_w + bump, 1)
            item["progression_note"] = f"Progress to {item['target_weight_kg']}kg (+2.5kg)" if bump else f"Match {prev_w}kg and beat last reps"
        else:
            item["progression_note"] = "Find clean working weight with 2 reps in reserve"
        plan_exercises.append(item)

    next_day = today + timedelta(days=1 if records and records[0].get("day") == today.isoformat() else 0)
    return {
        "headline": f"Next Recommended Workout: {template['split']} Day ({template['focus']})",
        "split": template["split"],
        "focus": template["focus"],
        "recommended_date": next_day.isoformat(),
        "recommended_slot": {"start": "17:30", "end": "18:45"},
        "exercises": plan_exercises,
        "prs": sorted(best_by_ex.values(), key=lambda x: -x["weight"])[:8],
    }


def recommend_next(domain: str, blueprint: dict, records: list[dict], today: date) -> dict:
    """Compute concrete next-session recommendation for any evolved domain."""
    if domain == "gym":
        return _gym_progressive_recommendation(records, today)
    custom = blueprint.get("custom_recommendations") or []
    sched = blueprint.get("schedule") or []
    next_slot = sched[0] if sched else {"start": "18:00", "end": "18:45", "title": blueprint.get("title", domain)}
    return {
        "headline": custom[0] if custom else f"Next {blueprint.get('title', domain)} session",
        "recommended_date": today.isoformat(),
        "recommended_slot": {"start": next_slot.get("start", "18:00"), "end": next_slot.get("end", "18:45")},
        "actions": custom or [
            f"Complete scheduled {blueprint.get('title', domain)} block",
            f"Log session metrics to HES {domain} store so next targets auto-adjust",
        ],
        "records_count": len(records),
    }


def build_skill_markdown(blueprint: dict, records: list[dict], next_rec: dict) -> str:
    """Generate a valid Hermes SKILL.md for an evolved HES domain."""
    dom = blueprint["domain"]
    title = blueprint["title"]
    goal = blueprint["goal"]
    cat = blueprint.get("category", "custom")
    guidance = blueprint.get("skill_guidance", "")

    lines = [
        "---",
        f"name: hes-{dom}",
        f"description: Auto-evolved HES skill for {title}. Tracks structured {dom} data, recommends next sessions/workouts, and adapts HES calendar and layout.",
        "version: 1.0.0",
        "metadata:",
        "  hermes:",
        f"    tags: [hes, auto-evolved, {dom}, {cat}]",
        "---",
        "",
        f"# HES Auto-Evolved Skill: {title}",
        "",
        f"**Goal:** {goal}",
        "",
        "## Standing Workflow",
        guidance,
        "",
        "## Next Recommended Session",
        f"- **Focus:** {next_rec.get('headline', title)}",
        f"- **Suggested Date/Time:** {next_rec.get('recommended_date', '')} "
        f"{(next_rec.get('recommended_slot') or {}).get('start', '')}-{(next_rec.get('recommended_slot') or {}).get('end', '')}".strip(),
    ]

    if next_rec.get("exercises"):
        lines.append("")
        lines.append("### Prescribed Exercises & Progressive Targets")
        for ex in next_rec["exercises"]:
            note = f" — {ex['progression_note']}" if ex.get("progression_note") else ""
            lines.append(f"- **{ex['name']}**: {ex.get('sets', 3)} x {ex.get('reps', '8-12')}{note}")
    elif next_rec.get("actions"):
        lines.append("")
        lines.append("### Next Actions")
        for act in next_rec["actions"]:
            lines.append(f"- {act}")

    if records:
        lines.append("")
        lines.append(f"## Recent Logged Data ({len(records)} records)")
        for rec in records[:6]:
            d = rec.get("data") or {}
            summary = d.get("split") or d.get("topic") or d.get("activity") or d.get("notes") or str(d)[:100]
            lines.append(f"- `{rec.get('day', '')}` ({rec.get('kind', 'log')}): {summary}")

    lines.append("")
    lines.append("## Logging & Adaptation")
    lines.append(f"- Log structured data with `hes_log_domain_record(domain='{dom}', kind='session', data=...)`.")
    lines.append(f"- Evolve or reshape this skill and schedule anytime with `hes_evolve_domain(domain='{dom}', ...)`.")
    lines.append("")
    return "\n".join(lines)


def resolve_skills_root(explicit_root: str | Path | None = None) -> Path:
    """Resolve the local Hermes skills folder (same on Desktop and VPS, zero VPS required)."""
    if explicit_root:
        return Path(explicit_root)
    if os.environ.get("ASSIMILIS_HES_SKILLS_DIR"):
        return Path(os.environ["ASSIMILIS_HES_SKILLS_DIR"]).expanduser()
    hermes_home = os.environ.get("HERMES_HOME")
    if hermes_home:
        return Path(hermes_home).expanduser() / "skills" / "hes-auto"
    return Path.home() / ".hermes" / "skills" / "hes-auto"


def write_hermes_skill(domain: str, markdown: str, *, skills_root: str | Path | None = None) -> str:
    """Write `<skills_root>/<domain>/SKILL.md` safely and return the written file path."""
    safe_dom = slug(domain, "-")
    if not safe_dom:
        raise ValueError("Invalid skill domain")
    root = resolve_skills_root(skills_root).resolve()
    target_dir = (root / safe_dom).resolve()
    if root not in target_dir.parents:
        raise ValueError("Invalid skill path")
    target_dir.mkdir(parents=True, exist_ok=True)
    skill_file = target_dir / "SKILL.md"
    skill_file.write_text(markdown, encoding="utf-8")
    return str(skill_file)


def upcoming_calendar_ops(blueprint: dict, today: date, horizon_days: int = 7) -> list[dict]:
    """Generate `plan` ops for upcoming scheduled blocks in this evolved domain."""
    ops = []
    tracker_id = (blueprint.get("tracker") or {}).get("id")
    for slot in blueprint.get("schedule") or ():
        if not isinstance(slot, dict) or "weekday" not in slot:
            continue
        wd = int(slot["weekday"]) % 7
        delta = (wd - today.weekday()) % 7
        if delta >= horizon_days:
            continue
        day_str = (today + timedelta(days=delta)).isoformat()
        op = {
            "op": "plan",
            "title": str(slot.get("title") or blueprint["title"])[:80],
            "date": day_str,
            "start": str(slot.get("start") or "18:00"),
            "end": str(slot.get("end") or "19:00"),
        }
        if tracker_id:
            op["module"] = tracker_id
        ops.append(op)
    return ops


def compute_layout(evolutions: list[dict], telemetry_summary: dict, user_prefs: dict | None = None) -> dict:
    """Dynamically arrange HES dashboard tabs, pinned domains, and cards for maximum user efficiency."""
    prefs = dict(user_prefs or {})
    pinned = [slug(d, "_") for d in prefs.get("pinned_domains") or () if slug(d, "_")]
    hidden = set(slug(d, "_") for d in prefs.get("hidden_domains") or () if slug(d, "_"))

    ranked = []
    for ev in evolutions:
        dom = ev["domain"]
        if dom in hidden:
            continue
        weight = float(ev.get("priority_weight") or 1.0)
        if dom in pinned:
            weight += 100.0
        weight += min(25.0, float(ev.get("evidence_count") or 0) * 2.0)
        weight += min(20.0, float(ev.get("records_count") or 0) * 3.0)
        ranked.append((weight, dom, ev.get("title") or dom))
    ranked.sort(key=lambda t: (-t[0], t[1]))

    totals = telemetry_summary.get("totals") or {}
    # Order primary tabs dynamically: always keep Status & Journal prominent, lift Telemetry/Evolution when active
    tab_order = ["status", "journal", "evolution", "calendar", "quests", "telemetry", "rules", "money", "connect", "settings"]
    if float(totals.get("distraction_min") or 0) >= 60:
        # High distraction detected -> surface Telemetry and Rules right next to Status
        tab_order = ["status", "telemetry", "rules", "journal", "evolution", "calendar", "quests", "money", "connect", "settings"]

    return {
        "pinned_domains": pinned,
        "hidden_domains": sorted(hidden),
        "domain_order": [dom for _, dom, _ in ranked],
        "tab_order": prefs.get("tab_order") or tab_order,
        "focus_banner": (
            f"Distraction alert: {totals.get('distraction_min', 0):.0f}m off-track vs {totals.get('productive_min', 0):.0f}m focused."
            if float(totals.get("distraction_min") or 0) > float(totals.get("productive_min") or 0) and float(totals.get("distraction_min") or 0) >= 45
            else f"Active evolved systems: {', '.join(title for _, _, title in ranked[:3])}" if ranked
            else "Start logging or connect HES Mobile / Desktop sensor so HES adapts to your life."
        ),
    }
