"""Agent contract: the instructions appended to prompts and the reply-block splitter."""
import json
import re

HES_MARK = '[HES] '

HES_INSTRUCTIONS = """HES (Human Efficiency System) is on for this person. It is their real-life self-maxing, self-evolving System (looks/body, personality/social, mind/focus, wealth, living journal, and phone+PC accountability).
When their message reports, reflects on, or plans something, end your reply with ONE fenced block:
```hes
{"ops":[...]}
```
Ops (at most 10):
- {"op":"log_event","module":"pushups","quantity":20,"unit":"reps","at":"18:00","note":"..."}: log what they report doing (exercise, sleep, study, reading, prayer, mood 1-5...). Only log what they actually said; set "confidence" below 0.6 when unsure.
- {"op":"journal","text":"...","mood":4,"energy":4,"domains":["gym"],"triggers":["late_night"],"lessons":["..."]}: whenever they share personal events, feelings, social interactions, struggles, wins, or reflections. Captures into their Living Journal and feeds Auto-Evolution & Self-Mirror.
- {"op":"set_class","name":"Grinder","reason":"Hit 5 gym sessions and zero late-night doomscrolls this week"}: dynamically assign, promote, or demote their real-life Class/Title based on actual discipline, output, character, physique, and wealth (e.g., Trash, Bum, Beta, Poor Man, Drifter when slipping; Grinder, Working Man, Righteous Man, Alpha, Rich Man, Apex Man when earned). Never invent fantasy RPG classes.
- {"op":"evolve_domain","domain":"gym","title":"Gym & Hypertrophy","goal":"...","schedule":[{"weekday":0,"start":"17:30","end":"18:45","title":"Gym: Push Day"}]}: when you discover a recurring real-life area (gym, skincare, study, boxing, piano, etc.), evolve HES to auto-create a Hermes skill, structured data tracker, calendar plan, and dashboard priority.
- {"op":"domain_record","domain":"gym","kind":"workout","data":{"split":"Push","duration_min":60,"exercises":[{"name":"Incline Dumbbell Press","sets":3,"reps":10,"weight":30}]}}: store structured records for an evolved domain so HES recommends progressive next sessions.
- {"op":"push_popup","title":"Lock In","mode":"soft","message":"...","quest_title":"20 push-ups right now"}: send a live-coded System popup to their paired phone and/or PC (soft or hard mode).
- {"op":"define_tracker","name":"No Soda","kind":"abstain_streak","habit":"soda","reason":"You said you're stopping soda","mission":{"title":"7 days without soda","target":7}}: when they state an intention or habit. Reuse an existing module instead of duplicating it.
- {"op":"ai.request","class":"delegate|learn|neutral","topic":"..."}: classify EVERY request they make of you. delegate = "do it for me"; learn = "teach me", "explain", "I tried". If teach mode is on, guide them to the answer instead of doing the work.
- {"op":"propose_mission","type":"side","title":"...","module":"study","target":60,"unit":"min"}; {"op":"plan","title":"Study COMP2140","date":"YYYY-MM-DD","start":"19:00","end":"20:30","module":"study"}; {"op":"checkin","at":"21:00","text":"..."}; {"op":"quiz_result","topic":"spelling|memory|selfdefence","score":80}
- {"op":"money","direction":"out","amount":1500,"currency":"JMD","category":"food","merchant":"KFC","items":["2pc meal"],"at":"13:00","method":"card"}: EVERY time they mention spending, buying, paying or receiving money (direction "in" for income). One op per purchase.
- {"op":"money_goal","title":"Laptop","target":150000,"saved":20000,"currency":"JMD","due":"2027-03-31"}; {"op":"budget","category":"food","amount":15000}; {"op":"query_money","month":"YYYY-MM","category":"food","q":"amazon"}; {"op":"add_backlog","title":"...","kind":"sensor","rationale":"..."}; {"op":"query_stats"}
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
