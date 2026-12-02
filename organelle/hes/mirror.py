"""HES Self-Mirror & Pattern Correlation Engine.

Cross-correlates Living Journal + Phone/PC Telemetry + Sleep + Spending + Training + Evolution
into concrete trigger chains, time reality, blindspots, Nightly Debrief, and Weekly Intel.
"""
from __future__ import annotations

from collections import Counter


def build_mirror(
    *,
    journal_entries: list[dict],
    telemetry_summary: dict,
    events: list[dict],
    money_summary: dict | None,
    profile: dict | None,
    evolutions: list[dict],
    days: int = 14,
) -> dict:
    totals = telemetry_summary.get("totals") or {}
    by_day = {d["day"]: d for d in telemetry_summary.get("by_day") or ()}

    # Trigger frequency across journal
    trigger_counts = Counter()
    mood_by_tag: dict[str, list[int]] = {}
    moods = []
    energies = []
    for entry in journal_entries:
        m = int(entry.get("mood") or 3)
        en = int(entry.get("energy") or 3)
        moods.append(m)
        energies.append(en)
        for tr in entry.get("triggers") or ():
            trigger_counts[tr] += 1
        for tag in entry.get("domains") or entry.get("tags") or ():
            mood_by_tag.setdefault(tag, []).append(m)

    # Correlate sleep vs late-night screen usage & mood
    late_short_sleep_days = 0
    high_distraction_days = 0
    for day_str, d in by_day.items():
        if float(d.get("late_night_min") or 0) >= 30 and 0 < float(d.get("sleep_hours") or 0) < 6.5:
            late_short_sleep_days += 1
        if float(d.get("distraction_min") or 0) >= 60:
            high_distraction_days += 1

    trigger_chains = []
    if late_short_sleep_days >= 1 or trigger_counts.get("late_night", 0) >= 1:
        trigger_chains.append({
            "id": "chain-late-sleep",
            "title": "Late-Night Screen -> Sleep Debt -> Next-Day Drag",
            "severity": "high",
            "evidence": (
                f"{totals.get('late_night_min', 0):.0f} min screen time after 11pm, "
                f"{late_short_sleep_days} nights linked with <6.5h sleep, "
                f"{trigger_counts.get('late_night', 0)} journal mentions."
            ),
            "countermeasure": "Enable Hard Bedtime Guard at 23:00 on both HES Mobile and Desktop PC.",
        })
    if trigger_counts.get("doomscrolling", 0) >= 1 or float(totals.get("distraction_min") or 0) >= 90:
        top_sink = (telemetry_summary.get("top_apps") or [{}])[0].get("name") or (
            (telemetry_summary.get("top_domains") or [{}])[0].get("domain") or "short-form apps"
        )
        trigger_chains.append({
            "id": "chain-dopamine-leak",
            "title": f"Dopamine Leak -> Time Loss ({top_sink})",
            "severity": "high" if float(totals.get("distraction_min") or 0) >= 120 else "medium",
            "evidence": (
                f"{totals.get('distraction_min', 0):.0f} min distraction vs {totals.get('productive_min', 0):.0f} min focused "
                f"(focus ratio {totals.get('focus_ratio_pct', 0):.0f}%)."
            ),
            "countermeasure": f"Cap {top_sink} to 20-30 min/day with a live-coded HES Hard Popup.",
        })
    if trigger_counts.get("porn_urge", 0) >= 1:
        trigger_chains.append({
            "id": "chain-clean-guard",
            "title": "Urge / Boredom / Late Night -> Relapse Risk",
            "severity": "high",
            "evidence": f"{trigger_counts['porn_urge']} journal signals referencing urges or relapse.",
            "countermeasure": "Keep Clean Focus Guard on Hard Mode (instant exit + 30s lock + 20 push-ups reset).",
        })

    # Blindspots: honest gaps between reality and intent
    blindspots = []
    if float(totals.get("distraction_min") or 0) > float(totals.get("productive_min") or 0) and float(totals.get("tracked_min") or 0) > 30:
        blindspots.append(
            f"You spent more tracked time distracted ({totals.get('distraction_min', 0):.0f}m) than focused ({totals.get('productive_min', 0):.0f}m). "
            "Your calendar says grinder, your screen says drift."
        )
    if float(totals.get("avg_sleep_hours") or 0) > 0 and float(totals.get("avg_sleep_hours") or 0) < 6.8:
        blindspots.append(
            f"Average sleep is {totals['avg_sleep_hours']:.1f}h. Chronic sub-7h sleep sabotages gym recovery, skin, testosterone, and composure."
        )
    if money_summary and float(money_summary.get("spent") or 0) > 0:
        food_spend = float((money_summary.get("by_category") or {}).get("food", 0))
        if food_spend > float(money_summary["spent"]) * 0.35:
            blindspots.append(
                f"Food/takeout is {(food_spend / float(money_summary['spent'])) * 100:.0f}% of monthly spending. Meal prep fixes both wealth and physique."
            )
    if not journal_entries:
        blindspots.append("No journal entries yet — write 2 honest lines tonight so HES can see your mental patterns, not just clicks.")

    # Mood correlations by domain
    mood_correlations = []
    for tag, vals in sorted(mood_by_tag.items(), key=lambda kv: (-sum(kv[1]) / len(kv[1]), -len(kv[1]))):
        if len(vals) >= 1:
            mood_correlations.append({
                "domain": tag,
                "avg_mood": round(sum(vals) / len(vals), 2),
                "entries": len(vals),
            })

    avg_mood = round(sum(moods) / len(moods), 2) if moods else 0.0
    avg_energy = round(sum(energies) / len(energies), 2) if energies else 0.0
    user_class = ((profile or {}).get("user") or {}).get("class") or "Unproven"

    nightly_debrief = {
        "title": "2-Minute Nightly Debrief",
        "prompts": [
            "1. What was your biggest win or kept promise today?",
            "2. Where did you slip, waste time, or lose composure?",
            "3. What is the single non-negotiable block for tomorrow morning?",
        ],
        "today_snapshot": {
            "class": user_class,
            "productive_min": totals.get("productive_min", 0),
            "distraction_min": totals.get("distraction_min", 0),
            "evolved_domains": [e["domain"] for e in evolutions[:5]],
        },
    }

    recommended_adjustments = []
    for ch in trigger_chains[:2]:
        recommended_adjustments.append(ch["countermeasure"])
    if not recommended_adjustments:
        recommended_adjustments.append("Keep logging workouts, study blocks, and 2-line nightly journal entries so HES keeps evolving your skills.")

    weekly_intel = {
        "window_days": days,
        "class": user_class,
        "avg_mood": avg_mood,
        "avg_energy": avg_energy,
        "journal_count": len(journal_entries),
        "events_count": len(events),
        "focus_ratio_pct": totals.get("focus_ratio_pct", 0.0),
        "high_distraction_days": high_distraction_days,
        "top_triggers": [{"trigger": k, "count": v} for k, v in trigger_counts.most_common(5)],
        "recommended_adjustments": recommended_adjustments,
    }

    return {
        "reality": {
            "totals": totals,
            "top_apps": telemetry_summary.get("top_apps") or [],
            "top_domains": telemetry_summary.get("top_domains") or [],
            "places": telemetry_summary.get("places") or [],
        },
        "trigger_chains": trigger_chains,
        "blindspots": blindspots,
        "mood_correlations": mood_correlations[:8],
        "nightly_debrief": nightly_debrief,
        "weekly_intel": weekly_intel,
    }
