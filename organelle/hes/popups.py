"""Reflex rules and HMAC-signed live-coded System popups (Android + Desktop PC)."""
from __future__ import annotations

import hashlib
import hmac
import html as _html
import re

MAX_HTML_BYTES = 65536
MAX_LOCK_SECONDS = 300
RULE_KINDS = ("domain_watch", "app_limit", "bedtime", "place_trigger", "keyword_watch")
MODES = ("soft", "hard")

DEFAULT_RULES = [
    {
        "id": "rule-adult-guard",
        "name": "Clean Focus Guard",
        "kind": "domain_watch",
        "enabled": True,
        "mode": "hard",
        "force_exit_app": True,
        "lock_seconds": 30,
        "cooldown_sec": 120,
        "patterns": ["pornhub", "xvideos", "xnxx", "onlyfans", "chaturbate"],
        "message": "Stop. Protect your discipline and your streak. Close this tab and do 20 push-ups right now.",
        "quest_title": "Emergency Reset: 20 push-ups + walk away from screen",
    },
    {
        "id": "rule-shortform-cap",
        "name": "Short-Form Scroll Cap",
        "kind": "app_limit",
        "enabled": True,
        "mode": "soft",
        "force_exit_app": False,
        "lock_seconds": 0,
        "cooldown_sec": 900,
        "daily_limit_min": 30,
        "patterns": ["tiktok", "instagram", "youtube.com/shorts", "reels"],
        "message": "You hit your short-form scrolling limit. Trade cheap dopamine for real work.",
        "quest_title": "25-minute deep work sprint",
    },
    {
        "id": "rule-bedtime-guard",
        "name": "Bedtime Recovery Guard",
        "kind": "bedtime",
        "enabled": True,
        "mode": "soft",
        "force_exit_app": False,
        "lock_seconds": 0,
        "cooldown_sec": 1800,
        "start_hhmm": "23:30",
        "end_hhmm": "05:30",
        "patterns": [],
        "message": "Past bedtime. Sleep debt kills your looks, hormones, mood, and focus tomorrow.",
        "quest_title": "Lights out now",
    },
]


def validate_rule(raw: dict) -> dict:
    if not isinstance(raw, dict):
        raise ValueError("Rule must be an object")
    kind = str(raw.get("kind") or "domain_watch").strip().lower()
    if kind not in RULE_KINDS:
        raise ValueError("Rule kind must be one of: " + ", ".join(RULE_KINDS))
    name = re.sub(r"\s+", " ", str(raw.get("name") or "")).strip()[:80]
    if not name:
        raise ValueError("Rule name is required")
    mode = str(raw.get("mode") or "soft").strip().lower()
    if mode not in MODES:
        raise ValueError("Rule mode must be soft or hard")
    rid = str(raw.get("id") or "").strip()
    if rid and not re.fullmatch(r"[a-zA-Z0-9_-]{3,48}", rid):
        raise ValueError("Invalid rule id")
    lock_sec = int(raw.get("lock_seconds") or 0)
    if not 0 <= lock_sec <= MAX_LOCK_SECONDS:
        raise ValueError(f"lock_seconds must be 0 to {MAX_LOCK_SECONDS}")
    cooldown = int(raw.get("cooldown_sec") if raw.get("cooldown_sec") is not None else 300)
    if not 0 <= cooldown <= 86400:
        raise ValueError("cooldown_sec must be 0 to 86400")
    patterns = []
    for p in raw.get("patterns") or ():
        s = str(p).strip().lower()[:120]
        if s:
            patterns.append(s)
    if len(patterns) > 40:
        raise ValueError("At most 40 patterns per rule")

    rule = {
        "id": rid or ("rule-" + hashlib.sha256(f"{name}|{kind}".encode()).hexdigest()[:10]),
        "name": name,
        "kind": kind,
        "enabled": bool(raw.get("enabled", True)),
        "mode": mode,
        "force_exit_app": bool(raw.get("force_exit_app", mode == "hard")),
        "lock_seconds": lock_sec,
        "cooldown_sec": cooldown,
        "patterns": patterns,
        "message": str(raw.get("message") or "").strip()[:300] or f"HES rule triggered: {name}",
        "quest_title": str(raw.get("quest_title") or "").strip()[:120],
    }
    if raw.get("daily_limit_min") is not None:
        lim = int(raw["daily_limit_min"])
        if not 1 <= lim <= 720:
            raise ValueError("daily_limit_min must be 1 to 720")
        rule["daily_limit_min"] = lim
    for k in ("start_hhmm", "end_hhmm"):
        if raw.get(k):
            v = str(raw[k]).strip()
            if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", v):
                raise ValueError(f"Invalid {k}")
            rule[k] = v
    return rule


def canonical_popup_string(popup: dict) -> str:
    return "|".join([
        str(popup.get("id") or ""),
        str(popup.get("mode") or "soft"),
        "1" if popup.get("force_exit_app") else "0",
        str(int(popup.get("lock_seconds") or 0)),
        str(int(popup.get("expires_at") or 0)),
        str(popup.get("html") or ""),
        str(popup.get("fallback_text") or ""),
    ])


def sign_popup(popup: dict, hmac_secret: str) -> str:
    return hmac.new(hmac_secret.encode("utf-8"), canonical_popup_string(popup).encode("utf-8"), hashlib.sha256).hexdigest()


def verify_popup(popup: dict, signature: str, hmac_secret: str) -> bool:
    expected = sign_popup(popup, hmac_secret)
    return hmac.compare_digest(expected, str(signature or ""))


def render_system_popup_html(
    *,
    title: str,
    message: str,
    mode: str = "soft",
    lock_seconds: int = 0,
    quest_title: str = "",
    badge: str = "HES // SYSTEM INTERVENTION",
    class_name: str = "Unproven",
    accent: str = "#38d6ff",
) -> str:
    """Generate a sleek dark-hologram HTML/CSS/JS popup wired to the native `window.HES` bridge."""
    t = _html.escape(title[:100])
    m = _html.escape(message[:500])
    b = _html.escape(badge[:60])
    c = _html.escape(class_name[:40])
    q = _html.escape(quest_title[:120])
    accent_safe = accent if re.fullmatch(r"#[0-9a-fA-F]{6}", accent or "") else "#38d6ff"
    is_hard = mode == "hard"
    lock = max(0, min(MAX_LOCK_SECONDS, int(lock_seconds or 0)))

    quest_btn = (
        f'<button class="btn primary" onclick="act(\'accept_quest\', {{title: {q!r}}})">Accept Emergency Quest: {q}</button>'
        if q else ""
    )
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(3,6,13,.88);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#eaf6ff}}
.panel{{width:min(460px,100%);border-radius:18px;padding:22px;background:linear-gradient(180deg,rgba(13,25,48,.96),rgba(5,10,22,.98));border:1px solid {accent_safe};box-shadow:0 0 36px rgba(56,214,255,.28),inset 0 0 24px rgba(56,214,255,.08)}}
.badge{{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:{accent_safe};font-weight:700;display:flex;justify-content:space-between;margin-bottom:10px}}
.cls{{color:#9bb6d4;font-weight:600}}
h1{{font-size:22px;line-height:1.25;margin-bottom:10px;color:#fff}}
p{{font-size:15px;line-height:1.5;color:#cfe2f5;margin-bottom:14px}}
.timer{{font-family:ui-monospace,Consolas,monospace;font-size:13px;color:#ffb84d;margin-bottom:12px}}
.jarvis-box{{display:none;margin-bottom:12px;padding:10px 12px;border-radius:10px;background:rgba(56,214,255,.09);border:1px solid rgba(56,214,255,.35);font-size:13.5px;line-height:1.45;color:#dff6ff}}
.talk-row{{display:flex;gap:6px;margin-bottom:10px}}
.talk-row input{{flex:1;padding:10px 11px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.35);color:#eaf6ff;font-size:13.5px}}
.actions{{display:flex;flex-direction:column;gap:9px}}
.btn{{width:100%;padding:11px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#eaf6ff;font-size:14px;font-weight:600;cursor:pointer}}
.btn.primary{{background:{accent_safe};color:#03060d;border-color:{accent_safe}}}
.btn.jarvis{{border-color:{accent_safe};color:{accent_safe};background:rgba(56,214,255,.10)}}
.btn.danger{{border-color:#ff5a7a;color:#ff9ab0}}
.btn:disabled{{opacity:.45;cursor:not-allowed}}
.row{{display:flex;gap:8px}}
.row .btn{{flex:1}}
</style></head><body>
<div class="panel">
  <div class="badge" id="badge"><span>{b}</span><span class="cls">CLASS: {c}</span></div>
  <h1 id="ptitle">{t}</h1>
  <p id="pmsg">{m}</p>
  <div id="jarvisBox" class="jarvis-box"></div>
  <div id="timer" class="timer"></div>
  <div class="talk-row">
    <input id="talkInput" placeholder="Reply to JARVIS (or tap Mic)..." autocomplete="off">
    <button class="btn jarvis" style="width:auto;padding:10px 12px" onclick="sendTypedReply()">Send</button>
  </div>
  <div class="actions">
    <button id="micBtn" class="btn jarvis" onclick="talkBack()">🎙 Talk to JARVIS</button>
    {quest_btn}
    <button class="btn" onclick="act('journal', {{note: 'Triggered: ' + document.getElementById('ptitle').textContent}})">Log trigger to Journal</button>
    <div class="row">
      <button id="snooze" class="btn" onclick="act('snooze', {{minutes: 10}})">Snooze 10m</button>
      <button id="dismiss" class="btn danger" onclick="act('dismiss', {{}})">{'Cooldown...' if is_hard and lock > 0 else 'Acknowledge'}</button>
    </div>
  </div>
</div>
<script>
let left = {lock};
const isHard = {str(is_hard).lower()};
const dBtn = document.getElementById('dismiss');
const sBtn = document.getElementById('snooze');
const tEl = document.getElementById('timer');
const jBox = document.getElementById('jarvisBox');
let escapeTaps = 0;
document.getElementById('badge').addEventListener('click', () => {{ if (++escapeTaps >= 5) {{ left = 0; tick(); }} }});
function tick() {{
  if (isHard && left > 0) {{
    dBtn.disabled = true; sBtn.disabled = true;
    dBtn.textContent = 'Locked (' + left + 's)';
    tEl.textContent = 'HARD LOCK ACTIVE · Breathe, step back, reset (' + left + 's remaining)';
    left--; setTimeout(tick, 1000);
  }} else {{
    dBtn.disabled = false; sBtn.disabled = false;
    dBtn.textContent = 'Acknowledge & Close';
    tEl.textContent = isHard ? 'Lock complete. Choose your next move.' : '';
  }}
}}
tick();
window.__hesJarvisReply = function(replyText, heardText) {{
  jBox.style.display = 'block';
  jBox.textContent = (heardText ? ('You: "' + heardText + '" · ') : '') + 'JARVIS: ' + String(replyText || '');
  const mb = document.getElementById('micBtn');
  if (mb) {{ mb.disabled = false; mb.textContent = '🎙 Talk to JARVIS'; }}
}};
function talkBack() {{
  const mb = document.getElementById('micBtn');
  try {{
    if (window.HES && typeof window.HES.startVoiceReply === 'function') {{
      mb.disabled = true; mb.textContent = '🎙 Listening...';
      window.HES.startVoiceReply();
      return;
    }}
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {{
      const rec = new SR(); rec.lang = 'en-US';
      mb.disabled = true; mb.textContent = '🎙 Listening...';
      rec.onresult = (ev) => {{
        const said = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : '';
        if (said) sendReplyText(said); else window.__hesJarvisReply('I did not catch that, sir. Try again.');
      }};
      rec.onerror = () => window.__hesJarvisReply('Microphone unavailable — type your reply above.');
      rec.start();
      return;
    }}
  }} catch (e) {{}}
  document.getElementById('talkInput').focus();
}}
function sendTypedReply() {{
  const inp = document.getElementById('talkInput');
  const txt = (inp.value || '').trim();
  if (!txt) return;
  inp.value = '';
  sendReplyText(txt);
}}
function sendReplyText(txt) {{
  jBox.style.display = 'block';
  jBox.textContent = 'You: "' + txt + '" · JARVIS is thinking...';
  try {{
    if (window.HES && typeof window.HES.sendVoiceReply === 'function') {{
      window.HES.sendVoiceReply(txt);
    }} else if (window.HES && typeof window.HES.sendAction === 'function') {{
      window.HES.sendAction('journal', JSON.stringify({{note: txt}}));
    }}
  }} catch (e) {{}}
}}
function act(kind, payload) {{
  try {{
    if (window.HES && typeof window.HES.sendAction === 'function') {{
      window.HES.sendAction(kind, typeof payload === 'string' ? payload : JSON.stringify(payload || {{}}));
    }} else if (window.HES && kind === 'dismiss' && typeof window.HES.dismiss === 'function') {{
      window.HES.dismiss();
    }} else if (window.parent && window.parent !== window) {{
      window.parent.postMessage({{type: 'hes-popup-action', action: kind, payload: payload || {{}}}}, '*');
    }}
  }} catch (e) {{}}
}}
// Auto-speak naturally in JARVIS voice on popup open when native bridge supports it
setTimeout(() => {{
  try {{
    if (window.HES && typeof window.HES.speak === 'function') {{
      window.HES.speak(document.getElementById('ptitle').textContent + '. ' + document.getElementById('pmsg').textContent);
    }}
  }} catch (e) {{}}
}}, 250);
</script></body></html>"""


def sanitize_popup_request(raw: dict, now: float, *, class_name: str = "Unproven") -> dict:
    if not isinstance(raw, dict):
        raise ValueError("Popup request must be an object")
    mode = str(raw.get("mode") or "soft").strip().lower()
    if mode not in MODES:
        raise ValueError("Popup mode must be soft or hard")
    lock_seconds = int(raw.get("lock_seconds") or 0)
    if not 0 <= lock_seconds <= MAX_LOCK_SECONDS:
        raise ValueError(f"lock_seconds must be 0 to {MAX_LOCK_SECONDS}")
    ttl = int(raw.get("ttl_seconds") or 900)
    if not 30 <= ttl <= 86400:
        raise ValueError("ttl_seconds must be 30 to 86400")
    title = str(raw.get("title") or "HES System Alert").strip()[:100]
    fallback_text = str(raw.get("fallback_text") or raw.get("message") or title).strip()[:400]
    custom_html = raw.get("html")
    if custom_html is not None:
        html_str = str(custom_html)
        if len(html_str.encode("utf-8")) > MAX_HTML_BYTES:
            raise ValueError(f"Popup HTML exceeds {MAX_HTML_BYTES} bytes")
    else:
        html_str = render_system_popup_html(
            title=title,
            message=fallback_text,
            mode=mode,
            lock_seconds=lock_seconds,
            quest_title=str(raw.get("quest_title") or ""),
            class_name=class_name,
        )
    return {
        "title": title,
        "mode": mode,
        "force_exit_app": bool(raw.get("force_exit_app", mode == "hard")),
        "lock_seconds": lock_seconds,
        "sound": str(raw.get("sound") or ("alarm" if mode == "hard" else "chime"))[:32],
        "vibrate": bool(raw.get("vibrate", True)),
        "expires_at": int(now + ttl),
        "html": html_str,
        "fallback_text": fallback_text,
        "target_platform": str(raw.get("target_platform") or "all").lower()[:24],
        "rule_id": str(raw.get("rule_id") or "")[:48],
        "quest_title": str(raw.get("quest_title") or "")[:120],
    }
