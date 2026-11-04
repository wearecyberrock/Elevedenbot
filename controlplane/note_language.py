"""The note language: small calls written straight into a message or a note that tell Assimilis what to do with it.

    remember(my COMP2201 exam is on Dec 3)        a kept fact
    private(my bank PIN hint)                      never goes into memory
    compact(after 2d, keep the formulas only)      shrink this part later
    plan(compare both methods)                     plan before answering
    reason(check each step)                        think this part through
    quiz(5)                                        practice questions on this part
    explain(simply)                                explain this part, building from the basics
    present(8)                                     turn this into slides
    generate(flashcards)                           make something new from this part
    assimilate(repo or tool)                       fold it into Assimilis, by the queue's rules
    due(2026-11-20 15:00, COMP2140 assignment)    onto the HES calendar

Where a call applies (its scope):
  - with other text on the line, it covers that line;
  - alone on its line, it covers everything below it until the next heading or `end()`.
  - remember(x), private(x) and due(...) carry their own content, so alone on a line they cover just that line.

Calls inside code blocks and `inline code` are ignored, and a call must not follow a letter, digit, `_` or `.`
(so `x.plan(3)` and `myplan(` in prose or code are not calls). Arguments are split on top-level commas;
"quotes" keep commas in one argument.

One parser for chat messages (controlplane/hermes_plugins/assimilis) and notes (notes_recall, notes_directives).
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

VERBS = ('remember', 'private', 'compact', 'plan', 'reason', 'quiz', 'explain', 'present',
         'generate', 'assimilate', 'due', 'end')
SELF_CONTAINED = ('remember', 'private', 'due')
CALL = re.compile(r'(?<![\w.])(%s)\(' % '|'.join(VERBS))
FENCE = re.compile(r'^\s*(```|~~~)')
HEADING = re.compile(r'^#{1,6}\s')
INLINE_CODE = re.compile(r'`[^`\n]*`')


@dataclass
class Directive:
    verb: str
    args: list
    line: int                 # 0-based line of the call
    block: bool               # alone on its line, covering what follows
    scope: str = ''           # the text it covers, calls removed
    end_line: int = 0         # last line of the scope (inclusive)
    raw: str = ''
    col: int = 0              # where the call starts and ends on its line
    end_col: int = 0

    @property
    def key(self):
        """Stable identity for 'already applied' bookkeeping: the call plus what it covers."""
        return hashlib.sha256(('%s|%s|%s' % (self.verb, '\x1f'.join(self.args), self.scope)).encode()).hexdigest()[:24]


def _close(text, start):
    """Index of the ')' closing the '(' just before start, or -1. Brackets nest; quotes hide them."""
    depth, quote = 1, None
    for i in range(start, len(text)):
        c = text[i]
        if quote:
            if c == quote:
                quote = None
        elif c in '"“”':
            quote = '"' if c == '"' else '”'
        elif c == '(':
            depth += 1
        elif c == ')':
            depth -= 1
            if depth == 0:
                return i
    return -1


def split_args(inner):
    out, buf, depth, quote = [], [], 0, None
    for c in inner:
        if quote:
            if c == quote:
                quote = None
            else:
                buf.append(c)
            continue
        if c in '"“':
            quote = '"' if c == '"' else '”'
        elif c == '(':
            depth += 1
            buf.append(c)
        elif c == ')':
            depth -= 1
            buf.append(c)
        elif c == ',' and depth == 0:
            out.append(''.join(buf).strip())
            buf = []
        else:
            buf.append(c)
    last = ''.join(buf).strip()
    if last or out:
        out.append(last)
    return [a for a in out if a != ''] if out != [''] else []


def _calls(line):
    """[(start, end, verb, args)] of calls on one line, outside inline code."""
    masked = INLINE_CODE.sub(lambda m: ' ' * len(m.group(0)), line)
    found, pos = [], 0
    while True:
        m = CALL.search(masked, pos)
        if not m:
            return found
        close = _close(masked, m.end())
        if close < 0:
            return found
        found.append((m.start(), close + 1, m.group(1), split_args(line[m.end():close])))
        pos = close + 1


def strip_calls(line):
    """The line with its calls removed, keeping what remember(...)/private(...) etc. wrap as plain text."""
    out, pos = [], 0
    for start, end, verb, args in _calls(line):
        out.append(line[pos:start])
        if verb in ('remember', 'private') and args:
            out.append(', '.join(args))
        pos = end
    out.append(line[pos:])
    return re.sub(r'[ \t]{2,}', ' ', ''.join(out)).strip()


def parse(text):
    """Every directive in a message or note, in order. Never raises."""
    lines = (text or '').split('\n')
    in_code = False
    code = []
    for raw in lines:
        if FENCE.match(raw):
            code.append(True)
            in_code = not in_code
        else:
            code.append(in_code)
    out = []
    for i, raw in enumerate(lines):
        if code[i]:
            continue
        calls = _calls(raw)
        if not calls:
            continue
        rest = raw
        for start, end, _, _ in reversed(calls):
            rest = rest[:start] + rest[end:]
        alone = not rest.strip() and len(calls) == 1
        for start, end, verb, args in calls:
            if verb == 'end':
                continue
            d = Directive(verb=verb, args=args, line=i, block=False, raw=raw[start:end], end_line=i, col=start, end_col=end)
            if alone and not (verb in SELF_CONTAINED and args):
                d.block = True
                body, j = [], i + 1
                while j < len(lines):
                    if not code[j] and (HEADING.match(lines[j]) or any(v == 'end' for _, _, v, _ in _calls(lines[j]))):
                        break
                    body.append(lines[j] if code[j] else strip_calls(lines[j]))
                    j += 1
                d.end_line = j - 1
                d.scope = '\n'.join(body).strip()
            elif verb in SELF_CONTAINED and alone:
                d.scope = ', '.join(args) if verb != 'due' else ''
            else:
                d.scope = strip_calls(raw)
            out.append(d)
    return out


def outside_private(directives):
    """The calls that are not inside a private part (private calls themselves are dropped too)."""
    privates = [d for d in directives if d.verb == 'private']

    def hidden(d):
        for p in privates:
            if p.block and p.line < d.line <= p.end_line:
                return True
            if not p.block and p.line == d.line and (not p.args or p.col < d.col < p.end_col):
                return True
        return False
    return [d for d in directives if d.verb != 'private' and not hidden(d)]


def without_private(text):
    """The text with every private part removed and the other calls stripped: what may reach memory or recall.
    private(x) drops x; private() in a line drops the line; private() alone drops its section."""
    lines = (text or '').split('\n')
    drop, unwrap = set(), set()
    for d in parse(text):
        if d.verb != 'private':
            continue
        if d.block:
            drop.update(range(d.line, d.end_line + 1))
        elif d.args:
            unwrap.add(d.line)
        else:
            drop.add(d.line)
    out, in_code = [], False
    for i, raw in enumerate(lines):
        fence = FENCE.match(raw)
        if fence:
            in_code = not in_code
        if i in drop:
            continue
        if fence or in_code:
            out.append(raw)
            continue
        if i in unwrap:
            raw = ''.join(_remove_verb(raw, 'private'))
        out.append(strip_calls(raw))
    return '\n'.join(out)


def _remove_verb(line, verb):
    pos = 0
    for start, end, v, _ in _calls(line):
        if v == verb:
            yield line[pos:start]
            pos = end
    yield line[pos:]


# ---------- times ----------

UNITS = dict(m=60, min=60, mins=60, minute=60, minutes=60, h=3600, hr=3600, hrs=3600, hour=3600, hours=3600,
             d=86400, day=86400, days=86400, w=604800, wk=604800, week=604800, weeks=604800)
MONTHS = {m: i + 1 for i, m in enumerate(('jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'))}
WEEKDAYS = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')


def after(when):
    """compact's `when` as a delay: "2d", "after 3 hours", "1 week" -> timedelta; None if unreadable."""
    m = re.fullmatch(r'\s*(?:after\s+|in\s+)?(\d+(?:\.\d+)?)\s*([a-z]+)\s*', (when or '').lower())
    if not m or m.group(2) not in UNITS:
        return None
    return timedelta(seconds=float(m.group(1)) * UNITS[m.group(2)])


def when_due(text, today=None):
    """due's date and optional time: (date, 'HH:MM' or None), or None if it isn't a date.
    Reads 2026-11-20, 20/11/2026, Nov 20, 20 November, today, tomorrow, friday, next friday; times 15:00, 3pm, 3:30 pm."""
    today = today or date.today()
    s = ' '.join((text or '').lower().replace(',', ' ').split())
    at = None
    t = re.search(r'\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\b(\d{1,2}):(\d{2})\b', s)
    if t:
        if t.group(3):
            hour = int(t.group(1)) % 12 + (12 if t.group(3) == 'pm' else 0)
            minute = int(t.group(2) or 0)
        else:
            hour, minute = int(t.group(4)), int(t.group(5))
        if hour > 23 or minute > 59:
            return None
        at = '%02d:%02d' % (hour, minute)
        s = (s[:t.start()] + s[t.end():]).strip()
    s = re.sub(r'\b(at|on|by)\b', ' ', s).strip()
    s = ' '.join(s.split())
    try:
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', s):
            return date.fromisoformat(s), at
        m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{4})', s)
        if m:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1))), at
        if s in ('today', ''):
            return (today, at) if s == 'today' or at else None
        if s == 'tomorrow':
            return today + timedelta(days=1), at
        m = re.fullmatch(r'(next\s+)?(%s)' % '|'.join(WEEKDAYS), s)
        if m:
            ahead = (WEEKDAYS.index(m.group(2)) - today.weekday()) % 7 or 7
            return today + timedelta(days=ahead + (7 if m.group(1) and ahead < 7 else 0)), at
        m = re.fullmatch(r'([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?', s) or None
        if m and m.group(1) in MONTHS:
            month, day, year = MONTHS[m.group(1)], int(m.group(2)), m.group(3)
        else:
            m = re.fullmatch(r'(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\.?(?:\s+(\d{4}))?', s)
            if not m or m.group(2) not in MONTHS:
                return None
            month, day, year = MONTHS[m.group(2)], int(m.group(1)), m.group(3)
        d = date(int(year) if year else today.year, month, day)
        if not year and d < today - timedelta(days=30):
            d = date(today.year + 1, month, day)  # "Jan 5" written in December means next year
        return d, at
    except ValueError:
        return None


def due_item(d, today=None):
    """A due(...) directive -> {'date', 'at', 'title'} for the calendar, or None when it can't be read.
    The date is the first argument (or the first one that reads as a date); the rest is the title."""
    args = list(d.args)
    for i, a in enumerate(args):
        found = when_due(a, today)
        if found:
            title = ', '.join(args[:i] + args[i + 1:]).strip() or d.scope.strip()
            if not title:
                return None
            return dict(date=found[0].isoformat(), at=found[1], title=title[:140])
    return None


# ---------- what each directive asks of the AI in chat ----------

def chat_instructions(directives):
    """Instructions for this reply, from the calls in the person's message. '' when there are none."""
    lines = []
    for d in directives:
        topic = ', '.join(d.args)
        part = _excerpt(d.scope)
        if d.verb == 'plan':
            lines.append('- plan(): before answering, write a short numbered plan of how you will answer%s, then follow it.'
                         % (' (focus: %s)' % topic if topic else ''))
        elif d.verb == 'reason':
            lines.append('- reason(): think %s through carefully and check each step before you answer%s.'
                         % ('"%s"' % part if part else 'this', ' (%s)' % topic if topic else ''))
        elif d.verb == 'quiz':
            n = next((int(a) for a in d.args if a.isdigit()), 5)
            lines.append('- quiz(): after your answer, add %d practice questions on %s, with the answers in a separate '
                         'section at the end.' % (min(n, 20), '"%s"' % part if part else 'this topic'))
        elif d.verb == 'explain':
            how = ' '.join(d.args) if d.args else ''
            lines.append('- explain(): explain %s from the ground up%s: start from what it builds on, define each '
                         'term as it appears, and finish with one worked example.'
                         % ('"%s"' % part if part else 'this part', ' (%s)' % how if how else ''))
        elif d.verb == 'present':
            n = next((int(a) for a in d.args if a.isdigit()), 8)
            lines.append('- present(): turn %s into %d slides. Give each a title and at most four short bullets, '
                         'in order, and say what the last slide should leave them with.'
                         % ('"%s"' % part if part else 'this part', min(n, 40)))
        elif d.verb == 'generate':
            what = ', '.join(d.args) if d.args else 'a useful study aid'
            lines.append('- generate(): make %s from %s, using only what is in the notes. Say plainly if the notes '
                         'do not cover something rather than inventing it.'
                         % (what, '"%s"' % part if part else 'this part'))
        elif d.verb == 'assimilate':
            what = ', '.join(d.args) if d.args else (part or 'this')
            lines.append('- assimilate(): you are assimilating %s, so use the assimilation engine rather than '
                         'folding it in by hand: `assimilis assimilate /abs/source --name <intake>` runs '
                         'quarantine, the licence scan and the REA analysis and stages an adapter, then '
                         '`assimilis engine show <intake>` and `assimilis engine verify <intake>` read it back '
                         'and catch drift. Stop if the licence is unknown. Keep the upstream code recognisable '
                         'and credited; adapt the runtime around it, do not rewrite it. Prove each ability with '
                         'a test before calling it live, and update its row in ASSIMILATION_QUEUE.md, where '
                         'status must match evidence. Say so plainly if it turns out not to be an assimilation.' % what)
        elif d.verb == 'private':
            lines.append('- private(): the parts the person marked private must never go into memory: no ```remember '
                         'lines or memory-tool saves about them.')
        elif d.verb == 'compact':
            how = d.args[1] if len(d.args) > 1 else 'a short summary'
            lines.append('- compact(): when this conversation is summarised, keep only %s of "%s".' % (how, part or 'that part'))
    return ('The person used note-language calls in this message:\n' + '\n'.join(dict.fromkeys(lines))) if lines else ''


def compress_instructions(messages):
    """For Hermes's summariser: what each compact(...) in the conversation asked to keep."""
    out = []
    for m in messages or []:
        if m.get('role') != 'user' or not isinstance(m.get('content'), str):
            continue
        for d in parse(m['content']):
            if d.verb == 'compact':
                how = d.args[1] if len(d.args) > 1 else 'a short summary'
                out.append('- "%s": keep only %s.' % (_excerpt(d.scope, 120), how))
            elif d.verb == 'private':
                out.append('- Leave out everything the person marked private().')
    return ('The person marked parts of this conversation with compact(when, how) or private():\n' + '\n'.join(dict.fromkeys(out))) if out else ''


def _excerpt(text, limit=160):
    text = ' '.join((text or '').split())
    return text if len(text) <= limit else text[:limit - 1].rstrip() + '…'


def compacted(d, written_at, now=None):
    """Whether a compact(...) section is past its `when` (written_at: when the note or message was written)."""
    delay = after(d.args[0]) if d.args else None
    if delay is None:
        return False
    now = now or datetime.now()
    return now - written_at >= delay


def for_recall(text, written_at, now=None):
    """A note as recall should see it: private parts gone, calls stripped, and each compact(when, how) part past
    its time shrunk to one short line. Returns (text, next_change): the datetime when another part is due to
    shrink, so the index re-reads the note then (None when nothing is waiting)."""
    now = now or datetime.now()
    lines = (text or '').split('\n')
    next_change = None
    for d in sorted((d for d in parse(text) if d.verb == 'compact'), key=lambda d: d.line, reverse=True):
        delay = after(d.args[0]) if d.args else None
        if delay is None:
            continue
        if now - written_at < delay:
            due_at = written_at + delay
            next_change = due_at if next_change is None or due_at < next_change else next_change
            continue
        how = d.args[1] if len(d.args) > 1 else 'a short summary'
        short = '(compacted: use only %s) %s' % (how, _excerpt(d.scope, 200))
        lines[d.line:d.end_line + 1] = [short]
    return without_private('\n'.join(lines)), next_change


def remembered_facts(directives):
    """The facts remember(...) asks to keep: the arguments, or for a remember() section each of its lines."""
    facts = []
    for d in directives:
        if d.verb != 'remember':
            continue
        if d.args:
            facts.append(', '.join(d.args))
        elif d.block:
            facts.extend(l.strip(' -*\t') for l in d.scope.split('\n') if l.strip(' -*\t'))
        elif d.scope:
            facts.append(d.scope)
    return [f[:400] for f in facts if f]


def remember_block(facts):
    """The ```remember block the memory service's learn op reads."""
    return '```remember\n%s\n```' % '\n'.join(f.replace('`', "'") for f in facts) if facts else ''
