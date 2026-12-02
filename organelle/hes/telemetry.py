"""Phone & Desktop PC Telemetry ingestion, privacy scrubbing, bank alert parsing, and 60-day rollup.

Works identically on local Desktop Assimilis (zero VPS) and on a VPS.
Raw granular rows auto-prune after 60 days while daily aggregates are kept forever.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime
import hashlib
import re

from . import money as MO
from .engine import day_of, local

RETENTION_DAYS = 60
MAX_BATCH_ITEMS = 250

# Password managers & sensitive auth apps excluded from raw URL/title capture (defense in depth).
SENSITIVE_PACKAGES = {
    "com.x8bit.bitwarden",
    "com.onepassword.android",
    "com.agilebits.onepassword",
    "keepass2android.keepass2android",
    "com.lastpass.lpandroid",
    "com.dashlane",
    "com.google.android.apps.authenticator2",
    "com.authy.authy",
    "com.microsoft.azureauthenticator",
    "com.proton.pass",
    "1password",
    "bitwarden",
    "keepassxc",
    "keepass",
}

SENSITIVE_TITLE_RE = re.compile(
    r"\b(?:password\s*manager|enter\s+pin|enter\s+passcode|two-?factor|2fa\s+code|otp\s+code|"
    r"bank\s+login|sign\s+in\s+to\s+.*bank|master\s+password|recovery\s+phrase|seed\s+phrase)\b",
    re.I,
)

# Productive vs distraction classification (configurable via rules, sensible defaults here).
PRODUCTIVE_HINTS = (
    "vscode", "code.exe", "visual studio", "cursor", "intellij", "pycharm", "android studio",
    "terminal", "iterm", "powershell", "cmd.exe", "warp", "obsidian", "notion", "anki",
    "github.com", "stackoverflow.com", "docs.", "leetcode", "coursera", "khanacademy",
    "assimilis", "figma", "linear", "calendar", "overleaf", "jupyter", "word", "excel", "libreoffice",
)
DISTRACTION_HINTS = (
    "tiktok", "instagram", "youtube.com/shorts", "facebook", "snapchat", "twitter", "x.com",
    "reddit", "twitch", "netflix", "pornhub", "xvideos", "xnxx", "onlyfans", "chaturbate",
    "9gag", "reels", "shorts", "threads.net",
)

BANK_SENDER_HINTS = (
    "ncb", "scotiabank", "scotia", "sagicor", "jn bank", "cibc", "firstcaribbean",
    "chase", "bank of america", "wells fargo", "citibank", "capital one", "monzo", "revolut",
    "wise", "paypal", "cash app", "venmo", "zelle", "visa", "mastercard", "amex", "bank",
    "wallet", "card", "credit", "debit",
)

BANK_TX_RE = re.compile(
    r"(?:(?P<cur>JMD|USD|GBP|EUR|CAD|J\$|US\$|\$|£|€)\s*(?P<amt1>\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)"
    r"|(?P<amt2>\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?)\s*(?P<cur2>JMD|USD|GBP|EUR|CAD))",
    re.I,
)
SPENT_VERBS_RE = re.compile(r"\b(?:spent|charged|debited|debit|purchase|paid|payment|pos|withdrawn|withdrawal|sent|bought)\b", re.I)
INCOME_VERBS_RE = re.compile(r"\b(?:credited|credit|deposited|deposit|received|refund|salary|payout|transfer\s+from)\b", re.I)
MERCHANT_RE = re.compile(r"\b(?:at|to|from)\s+([A-Za-z0-9&'._\- ]{2,40}?)(?:\s+on\b|\s+for\b|\s+via\b|[.,;!\n]|$)", re.I)

VALID_KINDS = {
    "app_usage",      # {package/app, title, minutes, seconds, category}
    "browser_url",    # {domain, url, title, browser, minutes}
    "window_focus",   # Desktop PC active window {app, title, domain, minutes}
    "screen_event",   # {action: unlock|lock|screen_on|screen_off}
    "notification",   # {package/app, title, text, is_bank}
    "health",         # {steps, sleep_hours, workout_minutes, workout_type, heart_rate}
    "place",          # {place: home|gym|campus|work|..., minutes, action: enter|exit|stay}
    "device_state",   # {battery_pct, wifi_ssid, charging, idle_minutes}
}


def is_sensitive(item: dict) -> bool:
    """True when a raw telemetry item comes from a password manager or login/PIN screen."""
    pkg = str(item.get("package") or item.get("app") or "").lower().strip()
    if any(p in pkg for p in SENSITIVE_PACKAGES):
        return True
    kind = str(item.get("kind") or "")
    # Bank transaction *notifications* are allowed through for automatic spending capture;
    # interactive login/PIN windows and URLs are scrubbed.
    if kind != "notification":
        blob = " ".join(str(item.get(k) or "") for k in ("title", "url", "domain"))
        if SENSITIVE_TITLE_RE.search(blob):
            return True
    return False


def classify_activity(item: dict) -> str:
    """Classify an app/browser/window record as productive, distraction, or neutral."""
    explicit = str(item.get("category") or "").lower().strip()
    if explicit in ("productive", "distraction", "neutral"):
        return explicit
    blob = " ".join(
        str(item.get(k) or "") for k in ("package", "app", "domain", "url", "title")
    ).lower()
    if any(h in blob for h in DISTRACTION_HINTS):
        return "distraction"
    if any(h in blob for h in PRODUCTIVE_HINTS):
        return "productive"
    return "neutral"


def _norm_currency(raw: str | None, default: str = "JMD") -> str:
    c = (raw or "").upper().strip()
    if c in ("JMD", "J$"):
        return "JMD"
    if c in ("USD", "US$"):
        return "USD"
    if c in ("GBP", "£"):
        return "GBP"
    if c in ("EUR", "€"):
        return "EUR"
    if c == "CAD":
        return "CAD"
    return default


def parse_bank_notification(item: dict, *, default_currency: str = "JMD") -> dict | None:
    """Extract a structured HES money entry from a phone bank/payment notification."""
    if item.get("kind") != "notification":
        return None
    app_name = str(item.get("app") or item.get("package") or "")
    title = str(item.get("title") or "")
    text = str(item.get("text") or "")
    combined = f"{app_name} {title} {text}".strip()
    low = combined.lower()
    if not item.get("is_bank") and not any(h in low for h in BANK_SENDER_HINTS):
        return None
    # Ignore OTP / verification alerts even from banks
    if re.search(r"\b(?:otp|one[- ]time|verification\s+code|security\s+code|login\s+attempt)\b", low):
        return None
    m = BANK_TX_RE.search(f"{title} {text}")
    if not m:
        return None
    raw_amt = (m.group("amt1") or m.group("amt2") or "").replace(",", "")
    try:
        amount = float(raw_amt)
    except ValueError:
        return None
    if amount <= 0 or amount > 1e8:
        return None

    direction = "out"
    if INCOME_VERBS_RE.search(combined) and not SPENT_VERBS_RE.search(combined):
        direction = "in"
    elif not SPENT_VERBS_RE.search(combined) and not INCOME_VERBS_RE.search(combined):
        # Must look like a real transaction alert, not a promo banner
        return None

    cur_raw = m.group("cur") or m.group("cur2")
    currency = _norm_currency(cur_raw, default_currency)
    merch_m = MERCHANT_RE.search(f"{title} {text}")
    merchant = merch_m.group(1).strip()[:60] if merch_m else (title.strip()[:40] or app_name[:40])
    cat = MO.categorize(f"{merchant} {text}", direction)
    ref_seed = f"{item.get('at', 0)}|{app_name}|{title}|{amount}|{currency}|{merchant}"
    ref = "notif:" + hashlib.sha256(ref_seed.encode()).hexdigest()[:24]
    return {
        "direction": direction,
        "amount": round(amount, 2),
        "currency": currency,
        "category": cat,
        "merchant": merchant,
        "method": "card",
        "note": f"Auto-captured from {app_name or 'phone notification'}",
        "at": item.get("at"),
        "ref": ref,
    }


def sanitize_item(raw: dict, now: float) -> dict | None:
    """Validate and clean one raw telemetry item; return None if sensitive or invalid."""
    if not isinstance(raw, dict):
        return None
    kind = str(raw.get("kind") or "").strip().lower()
    if kind not in VALID_KINDS:
        raise ValueError(f"Unknown telemetry kind: {kind}")
    if is_sensitive(raw):
        return None
    at = raw.get("at")
    if at is None:
        at_val = float(now)
    elif isinstance(at, (int, float)) and not isinstance(at, bool) and 0 < float(at) <= now + 86400:
        at_val = float(at)
    else:
        raise ValueError("Invalid telemetry timestamp")

    clean = {"kind": kind, "at": at_val}
    for key, lim in (
        ("package", 120), ("app", 80), ("domain", 120), ("title", 140), ("browser", 40),
        ("action", 24), ("place", 40), ("workout_type", 40), ("wifi_ssid", 64), ("text", 280),
    ):
        if raw.get(key) is not None:
            clean[key] = re.sub(r"\s+", " ", str(raw[key])).strip()[:lim]
    if raw.get("url"):
        # Keep scheme + host + path without query tokens/secrets
        u = str(raw["url"]).split("?", 1)[0].split("#", 1)[0].strip()[:200]
        clean["url"] = u
    for key, hi in (
        ("minutes", 1440), ("seconds", 86400), ("steps", 200000), ("sleep_hours", 24),
        ("workout_minutes", 600), ("heart_rate", 250), ("battery_pct", 100), ("idle_minutes", 1440),
    ):
        if raw.get(key) is not None:
            v = raw[key]
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= float(v) <= hi:
                raise ValueError(f"Invalid telemetry field: {key}")
            clean[key] = round(float(v), 2)
    if "minutes" not in clean and "seconds" in clean:
        clean["minutes"] = round(clean["seconds"] / 60.0, 2)
    if raw.get("is_bank") is True:
        clean["is_bank"] = True
    if raw.get("charging") is not None:
        clean["charging"] = bool(raw["charging"])
    if kind in ("app_usage", "browser_url", "window_focus"):
        clean["category"] = classify_activity(clean)
    return clean


def update_daily_rollup(existing: dict | None, items: list[dict], platform: str, tz) -> dict:
    """Fold a batch of sanitized items into a permanent daily telemetry summary."""
    roll = dict(existing or {})
    roll.setdefault("productive_min", 0.0)
    roll.setdefault("distraction_min", 0.0)
    roll.setdefault("neutral_min", 0.0)
    roll.setdefault("late_night_min", 0.0)
    roll.setdefault("unlocks", 0)
    roll.setdefault("steps", 0)
    roll.setdefault("sleep_hours", 0.0)
    roll.setdefault("workout_minutes", 0.0)
    roll.setdefault("bank_alerts", 0)
    roll.setdefault("apps", {})
    roll.setdefault("domains", {})
    roll.setdefault("places", {})
    roll.setdefault("platforms", {})

    apps = dict(roll["apps"])
    domains = dict(roll["domains"])
    places = dict(roll["places"])
    platforms = dict(roll["platforms"])

    for it in items:
        kind = it["kind"]
        dt = local(it["at"], tz)
        is_late = dt.hour >= 23 or dt.hour < 5
        mins = float(it.get("minutes") or 0.0)

        if kind in ("app_usage", "browser_url", "window_focus"):
            cat = it.get("category") or "neutral"
            if mins > 0:
                roll[f"{cat}_min"] = round(float(roll.get(f"{cat}_min", 0.0)) + mins, 2)
                platforms[platform] = round(float(platforms.get(platform, 0.0)) + mins, 2)
                if is_late:
                    roll["late_night_min"] = round(float(roll["late_night_min"]) + mins, 2)
            app_label = it.get("app") or it.get("package") or it.get("browser")
            if app_label and mins > 0:
                apps[app_label] = round(float(apps.get(app_label, 0.0)) + mins, 2)
            dom = it.get("domain")
            if dom:
                domains[dom] = round(float(domains.get(dom, 0.0)) + max(mins, 0.5), 2)
        elif kind == "screen_event":
            if it.get("action") == "unlock":
                roll["unlocks"] = int(roll["unlocks"]) + 1
        elif kind == "health":
            if it.get("steps"):
                roll["steps"] = max(int(roll["steps"]), int(it["steps"]))
            if it.get("sleep_hours"):
                roll["sleep_hours"] = round(max(float(roll["sleep_hours"]), float(it["sleep_hours"])), 2)
            if it.get("workout_minutes"):
                roll["workout_minutes"] = round(float(roll["workout_minutes"]) + float(it["workout_minutes"]), 2)
        elif kind == "place":
            pl = str(it.get("place") or "").lower().strip()
            if pl:
                places[pl] = round(float(places.get(pl, 0.0)) + max(mins, 1.0), 2)

    # Keep top 40 apps/domains per day so JSON stays compact forever
    roll["apps"] = dict(sorted(apps.items(), key=lambda kv: -kv[1])[:40])
    roll["domains"] = dict(sorted(domains.items(), key=lambda kv: -kv[1])[:40])
    roll["places"] = dict(sorted(places.items(), key=lambda kv: -kv[1])[:20])
    roll["platforms"] = platforms
    return roll


def summarize_telemetry(daily_rows: list[tuple[str, dict]], devices: list[dict]) -> dict:
    """Build dashboard-ready Phone + PC telemetry reality overview."""
    tot_prod = tot_dist = tot_neut = tot_late = 0.0
    tot_unlocks = tot_steps = tot_workouts = 0
    sleep_vals = []
    apps = defaultdict(float)
    domains = defaultdict(float)
    places = defaultdict(float)
    platforms = defaultdict(float)
    by_day = []

    for day_str, d in sorted(daily_rows):
        prod = float(d.get("productive_min") or 0.0)
        dist = float(d.get("distraction_min") or 0.0)
        neut = float(d.get("neutral_min") or 0.0)
        late = float(d.get("late_night_min") or 0.0)
        tot_prod += prod
        tot_dist += dist
        tot_neut += neut
        tot_late += late
        tot_unlocks += int(d.get("unlocks") or 0)
        tot_steps += int(d.get("steps") or 0)
        tot_workouts += int(round(float(d.get("workout_minutes") or 0.0)))
        if float(d.get("sleep_hours") or 0.0) > 0:
            sleep_vals.append(float(d["sleep_hours"]))
        for k, v in (d.get("apps") or {}).items():
            apps[k] += float(v)
        for k, v in (d.get("domains") or {}).items():
            domains[k] += float(v)
        for k, v in (d.get("places") or {}).items():
            places[k] += float(v)
        for k, v in (d.get("platforms") or {}).items():
            platforms[k] += float(v)
        by_day.append({
            "day": day_str,
            "productive_min": round(prod, 1),
            "distraction_min": round(dist, 1),
            "neutral_min": round(neut, 1),
            "late_night_min": round(late, 1),
            "unlocks": int(d.get("unlocks") or 0),
            "steps": int(d.get("steps") or 0),
            "sleep_hours": float(d.get("sleep_hours") or 0.0),
            "workout_minutes": float(d.get("workout_minutes") or 0.0),
        })

    tracked = tot_prod + tot_dist + tot_neut
    focus_ratio = round((tot_prod / (tot_prod + tot_dist)) * 100.0, 1) if (tot_prod + tot_dist) > 0 else 0.0
    return {
        "days": len(daily_rows),
        "totals": {
            "tracked_min": round(tracked, 1),
            "productive_min": round(tot_prod, 1),
            "distraction_min": round(tot_dist, 1),
            "neutral_min": round(tot_neut, 1),
            "late_night_min": round(tot_late, 1),
            "focus_ratio_pct": focus_ratio,
            "unlocks": tot_unlocks,
            "steps": tot_steps,
            "workout_minutes": tot_workouts,
            "avg_sleep_hours": round(sum(sleep_vals) / len(sleep_vals), 2) if sleep_vals else 0.0,
        },
        "platforms": {k: round(v, 1) for k, v in sorted(platforms.items())},
        "top_apps": [{"name": k, "minutes": round(v, 1)} for k, v in sorted(apps.items(), key=lambda kv: -kv[1])[:12]],
        "top_domains": [{"domain": k, "minutes": round(v, 1)} for k, v in sorted(domains.items(), key=lambda kv: -kv[1])[:12]],
        "places": [{"place": k, "minutes": round(v, 1)} for k, v in sorted(places.items(), key=lambda kv: -kv[1])[:10]],
        "by_day": by_day,
        "devices": devices,
    }
