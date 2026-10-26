"""Agent contract: the instructions appended to prompts and the reply-block splitter."""
import json
import re

HES_MARK = '[HES] '

HES_INSTRUCTIONS = """HES (Human Efficiency System) is on for this person. It is their life "System": stats, quests and trackers.
When their message reports or plans something, end your reply with ONE fenced block:
```hes
{"ops":[...]}
```
Ops (at most 10):
- {"op":"log_event","module":"pushups","quantity":20,"unit":"reps","at":"18:00","note":"..."}: log what they report doing (exercise, sleep, study, reading, prayer, mood 1-5, expenses...). Only log what they actually said; set "confidence" below 0.6 when unsure.
- {"op":"define_tracker","name":"No Soda","kind":"abstain_streak","habit":"soda","reason":"You said you're stopping soda","mission":{"title":"7 days without soda","target":7}}: when they state an intention or habit ("I'm going to stop X", "I want to start Y"). Kinds: count, duration, amount, boolean, abstain_streak, score, ratio, quiz, checkin. Reuse an existing module instead of duplicating it. Add exactly one mission.
- {"op":"ai.request","class":"delegate|learn|neutral","topic":"..."}: classify EVERY request they make of you. delegate = "do it for me"; learn = "teach me", "explain", "I tried". If teach mode is on, guide them to the answer instead of doing the work.
- {"op":"propose_mission","type":"side","title":"...","module":"study","target":60,"unit":"min"}; {"op":"plan","title":"Study COMP2140","date":"YYYY-MM-DD","start":"19:00","end":"20:30","module":"study"}; {"op":"checkin","at":"21:00","text":"..."}; {"op":"quiz_result","topic":"spelling|memory|selfdefence","score":80}
- {"op":"add_backlog","title":"Track laptop time (ActivityWatch)","kind":"sensor","rationale":"..."}: when they want something tracked that needs a new data source or code.
- {"op":"query_stats"}: read their stats.
You can never set stats, XP, levels or baselines; HES computes those. Never mention the block, ops or JSON in your visible reply; just answer naturally. Omit the block when nothing applies."""

BLOCK = re.compile(r'```[ \t]*hes[ \t]*(?:\r?\n)?(.*?)```', re.S | re.I)
OPEN = re.compile(r'```[ \t]*hes\b.*\Z', re.S | re.I)


def split_reply(text):
    """(clean_text, ops_or_None, error_or_None). Every ```hes block is always stripped, valid or not."""
    if not isinstance(text, str):
        return '', None, 'Reply is not text'
    bodies = []

    def take(match):
        bodies.append(match.group(1))
        return ''
    clean = BLOCK.sub(take, text)
    errors = []
    tail = OPEN.search(clean)
    if tail:
        clean = clean[:tail.start()]
        errors.append('Unterminated hes block')
    clean = re.sub(r'[ \t]+\n', '\n', clean)
    clean = re.sub(r'\n{3,}', '\n\n', clean).strip()
    ops = []
    for body in bodies:
        try:
            data = json.loads(body.strip() or 'null')
        except ValueError:
            errors.append('Invalid JSON in hes block')
            continue
        if isinstance(data, dict) and isinstance(data.get('ops'), list):
            ops.extend(data['ops'])
        elif isinstance(data, list):
            ops.extend(data)
        elif isinstance(data, dict) and 'op' in data:
            ops.append(data)
        else:
            errors.append('hes block must hold {"ops":[...]}')
    if errors:
        return clean, None, '; '.join(errors)
    if not bodies:
        return clean, None, None
    return clean, ops, None


def strip_mark(text):
    return text[len(HES_MARK):] if isinstance(text, str) and text.startswith(HES_MARK) else text
