"""Validation for modules, ops and events. Everything the agent sends passes through here."""
import re

from .engine import finite, hhmm, stats_index

KINDS = ('count', 'duration', 'amount', 'boolean', 'abstain_streak', 'score', 'ratio', 'quiz', 'checkin')
WIDGETS = dict(count='bar', duration='bar', amount='bar', boolean='heatmap', abstain_streak='streak',
               score='gauge', ratio='split', quiz='quiz', checkin='checkin')
DEFAULT_UNITS = dict(count='reps', duration='min', amount='unit', boolean='day', abstain_streak='day',
                     score='score', ratio='request', quiz='score', checkin='1-5')
FIELDS = {'id', 'name', 'domain', 'kind', 'unit', 'units', 'aliases', 'feeds', 'relapse', 'goal', 'missions',
          'checkins', 'milestones', 'ui', 'created_by', 'reason', 'locked_fields', 'status', 'typical', 'max',
          'options', 'xp', 'range', 'desc', 'sensor', 'requires', 'daily_cap', 'template'}
EDITABLE = FIELDS - {'id', 'created_by', 'locked_fields', 'sensor', 'template'}
MAX_FEEDS = 4
MAX_GAIN_PER_UNIT = 0.3
MAX_MODULE_DAY = 0.6
MAX_AGENT_MODULES_PER_DAY = 3
MAX_ACTIVE = 40
MAX_OPS = 10
WEEK = 7 * 86400
ID_RE = re.compile(r'^[a-z][a-z0-9_-]{1,39}$')
DOMAIN_RE = re.compile(r'^[a-z][a-z0-9_.]{0,39}$')
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
OPS = ('log_event', 'define_tracker', 'propose_mission', 'plan', 'checkin', 'quiz_result', 'add_backlog',
       'query_stats', 'ai.request', 'money', 'budget', 'query_money', 'money_goal',
       'set_class', 'journal', 'evolve_domain', 'domain_record', 'push_popup', 'manage_rule')
MONEY_FIELDS = ('direction', 'amount', 'currency', 'category', 'merchant', 'items', 'method', 'note', 'at', 'confidence')
SYSTEM_OPS = ('adjust_target', 'set_flag', 'assess')
FORBIDDEN = {'baseline', 'baselines', 'stats', 'stat_value', 'set_stat', 'xp', 'level', 'ap', 'coins', 'power', 'rank'}
QUIZ_TOPICS = {'selfdefence': 'self_defence_quiz', 'self_defence': 'self_defence_quiz', 'combat': 'self_defence_quiz',
               'spelling': 'spelling_quiz', 'memory': 'memory_quiz'}


class CapacityError(ValueError):
    status = 429


class ConflictError(ValueError):
    status = 409


def slug(text, sep='-'):
    return re.sub(r'[^a-z0-9]+', sep, str(text).lower()).strip(sep)[:40]


def text(value, maximum, name='text', empty=False):
    if not isinstance(value, str) or len(value) > maximum or (not empty and not value.strip()):
        raise ValueError('Invalid ' + name)
    return value.strip()


def number(value, lo, hi, name='number'):
    if not finite(value) or isinstance(value, bool) or not lo <= value <= hi:
        raise ValueError('Invalid ' + name)
    return value


def strings(value, count, maximum, name):
    if not isinstance(value, list) or len(value) > count:
        raise ValueError('Invalid ' + name)
    return [text(v, maximum, name) for v in value]


def _feeds(value, kind, source, assessed, losses=False):
    index = stats_index()
    if not isinstance(value, list) or len(value) > MAX_FEEDS:
        raise ValueError('At most %d feeds per module' % MAX_FEEDS)
    out = []
    for f in value:
        if not isinstance(f, dict) or not {'stat', 'gain'} <= f.keys() or f.keys() - {'stat', 'per', 'gain', 'mid', 'band'}:
            raise ValueError('Feed needs stat and gain')
        stat = f['stat']
        if stat not in index:
            raise ValueError('Unknown stat: %s' % stat)
        if source == 'agent' and (stat.startswith('materials.') or stat not in assessed):
            raise ValueError('Agents cannot feed %s' % stat)
        per = number(f.get('per', 1), 0.001, 1e6, 'feed per')
        if kind not in ('count', 'duration', 'amount'):
            per = 1
        gain = number(f['gain'], -1, 1, 'feed gain')
        if abs(gain) / per > MAX_GAIN_PER_UNIT + 1e-9 or abs(gain) > MAX_MODULE_DAY:
            raise ValueError('Feed gain is capped at %.1f per unit' % MAX_GAIN_PER_UNIT)
        if losses and gain > 0:
            raise ValueError('Relapse feeds must be losses')
        item = dict(stat=stat, per=per, gain=gain)
        if 'mid' in f:
            item['mid'] = number(f['mid'], -1e6, 1e6, 'feed mid')
        if 'band' in f:
            band = f['band']
            if not isinstance(band, list) or len(band) != 2 or not all(finite(b) for b in band) or band[0] >= band[1]:
                raise ValueError('Invalid feed band')
            item['band'] = list(band)
        out.append(item)
    return out


def validate_module(data, *, source, assessed, existing=None):
    """Normalise a module definition. `existing` is the stored module when this is an update."""
    if not isinstance(data, dict):
        raise ValueError('Module must be an object')
    unknown = set(data) - FIELDS
    if unknown:
        raise ValueError('Unknown module fields: ' + ', '.join(sorted(unknown)))
    if source not in ('system', 'user', 'agent'):
        raise ValueError('Invalid module source')
    if existing:
        locked = set(existing.get('locked_fields') or ())
        merged = dict(existing)
        for key, value in data.items():
            if key in ('id', 'created_by', 'locked_fields'):
                continue
            if source == 'agent' and key in locked:
                continue  # fields the user edited stay the user's
            merged[key] = value
        if source == 'user':
            locked |= {k for k in data if k in EDITABLE and data[k] != existing.get(k)}
        merged['locked_fields'] = sorted(locked)
        data, created_by = merged, existing.get('created_by', source)
    else:
        created_by = source
    m = {}
    m['name'] = text(data.get('name'), 40, 'module name')
    m['id'] = data.get('id') or slug(m['name'])
    if not isinstance(m['id'], str) or not ID_RE.match(m['id']):
        raise ValueError('Invalid module id')
    kind = data.get('kind')
    if kind not in KINDS:
        raise ValueError('Module kind must be one of ' + ', '.join(KINDS))
    m['kind'] = kind
    m['domain'] = data.get('domain') or 'custom'
    if not isinstance(m['domain'], str) or not DOMAIN_RE.match(m['domain']):
        raise ValueError('Invalid module domain')
    if source == 'agent' and m['domain'].startswith('materials') and not existing:
        raise ValueError('Agents cannot create wealth modules')
    m['unit'] = text(data.get('unit') or DEFAULT_UNITS[kind], 16, 'unit')
    if 'units' in data:
        units = data['units']
        if not isinstance(units, dict) or len(units) > 16:
            raise ValueError('Invalid units')
        m['units'] = {text(k, 16, 'unit').lower(): number(v, 1e-6, 1e6, 'unit factor') for k, v in units.items()}
    m['aliases'] = [a.lower() for a in strings(data.get('aliases', []), 12, 40, 'aliases')]
    m['feeds'] = _feeds(data.get('feeds', []), kind, source if not existing or existing.get('created_by') != 'system' else 'system', assessed)
    if data.get('relapse'):
        m['relapse'] = _feeds(data['relapse'], 'boolean', source if not existing or existing.get('created_by') != 'system' else 'system', assessed, losses=True)
    for key in ('goal', 'typical', 'max'):
        if data.get(key) is not None:
            m[key] = number(data[key], 0, 1e7, key)
    if 'range' in data:
        r = data['range']
        if not isinstance(r, list) or len(r) != 2 or not all(finite(v) for v in r) or r[0] >= r[1]:
            raise ValueError('Invalid range')
        m['range'] = list(r)
    if 'missions' in data:
        if not isinstance(data['missions'], list) or len(data['missions']) > 3 or not all(isinstance(x, dict) for x in data['missions']):
            raise ValueError('At most 3 mission templates')
        for x in data['missions']:
            text(x.get('title', ''), 80, 'mission title')
            if x.get('type') not in ('daily', 'weekly', 'side'):
                raise ValueError('Invalid mission template type')
        m['missions'] = data['missions']
    if 'checkins' in data:
        if not isinstance(data['checkins'], list) or len(data['checkins']) > 3:
            raise ValueError('At most 3 check-ins')
        m['checkins'] = []
        for c in data['checkins']:
            if not isinstance(c, dict):
                raise ValueError('Invalid check-in')
            hhmm(c.get('at'))
            m['checkins'].append(dict(at=c['at'], text=text(c.get('text'), 140, 'check-in text')))
    if 'milestones' in data:
        ms = data['milestones']
        if not isinstance(ms, list) or len(ms) > 10:
            raise ValueError('Invalid milestones')
        m['milestones'] = [number(v, 0, 1e7, 'milestone') for v in ms]
    if 'options' in data:
        m['options'] = [o.lower() for o in strings(data['options'], 12, 24, 'options')]
    if 'xp' in data:
        m['xp'] = number(data['xp'], 0, 10, 'xp')
    if 'daily_cap' in data:
        m['daily_cap'] = number(data['daily_cap'], 0, MAX_MODULE_DAY, 'daily cap')
    for key, maximum in (('reason', 200), ('desc', 280), ('requires', 40)):
        if data.get(key):
            m[key] = text(data[key], maximum, key)
    for key in ('sensor', 'template'):
        if data.get(key):
            if source == 'agent' and not existing:
                raise ValueError('Agents cannot create %s modules' % key)
            m[key] = True
    m['ui'] = dict(widget=WIDGETS[kind])
    m['created_by'] = created_by
    m['locked_fields'] = sorted(set(data.get('locked_fields') or ()) & EDITABLE)
    status = data.get('status', 'active')
    if status not in ('active', 'disabled'):
        raise ValueError('Module status must be active or disabled')
    m['status'] = status
    return m


def check_event(module, quantity, unit, at, now, confidence=1.0, option=None):
    """Return (canonical_quantity, status) or raise ValueError."""
    if module.get('status') != 'active':
        raise ValueError('Module %s is disabled' % module['id'])
    if not finite(at) or not now - WEEK <= at <= now + 3600:
        raise ValueError('Event time must be within the last 7 days')
    if not finite(confidence) or not 0 <= confidence <= 1:
        raise ValueError('Invalid confidence')
    kind = module['kind']
    if kind == 'ratio' and option is not None:
        quantity = dict(delegate=-1, learn=1, neutral=0).get(option)
        if quantity is None:
            raise ValueError('Invalid ratio option')
    if quantity is None:
        quantity = 1
    if not finite(quantity) or isinstance(quantity, bool):
        raise ValueError('Quantity must be a finite number')
    if option is not None and module.get('options') and option not in module['options']:
        raise ValueError('Unknown option for %s' % module['id'])
    if unit and unit.lower() != module['unit'].lower():
        factor = (module.get('units') or {}).get(unit.lower())
        if factor is None:
            raise ValueError('Unit %s does not fit %s' % (unit, module['name']))
        quantity = quantity * factor
    if kind == 'ratio':
        lo, hi = -1, 1
    elif kind in ('score', 'quiz', 'checkin'):
        lo, hi = (module.get('range') or [0, 100])[:2]
    elif kind in ('boolean', 'abstain_streak'):
        lo, hi = 0, 1
    else:
        lo, hi = 0, module.get('max', 1e6)
    if not lo <= quantity <= hi or quantity > module.get('max', float('inf')) and kind != 'ratio':
        raise ValueError('Quantity out of bounds for %s' % module['name'])
    status = 'applied'
    if confidence < 0.6 or (module.get('typical') is not None and quantity > module['typical']):
        status = 'pending_confirm'
    return round(float(quantity), 4), status


def _date(value):
    if not isinstance(value, str) or not DATE_RE.match(value):
        raise ValueError('Date must be YYYY-MM-DD')
    return value


def validate_op(op, source):
    if not isinstance(op, dict) or not isinstance(op.get('op'), str):
        raise ValueError('Each op needs an "op" name')
    name = op['op']
    if (FORBIDDEN - ({'stats'} if name == 'query_stats' else set())) & op.keys():
        raise ValueError('Ops can never set baselines or stats directly')
    if name in SYSTEM_OPS and source != 'system':
        raise PermissionError('System-only op')
    if name not in OPS + SYSTEM_OPS:
        raise ValueError('Unknown op: %s' % name[:40])
    o = dict(op=name)
    if name == 'log_event':
        o['module'] = text(op.get('module') or op.get('kind'), 40, 'module')
        for key in ('quantity', 'confidence'):
            if op.get(key) is not None:
                o[key] = number(op[key], -1e7, 1e7, key)
        if op.get('at') is not None:
            o['at'] = op['at'] if isinstance(op['at'], str) and hhmm(op['at']) else number(op['at'], 0, 1e11, 'at')
        for key, maximum in (('unit', 16), ('note', 140), ('option', 24)):
            if op.get(key) is not None:
                o[key] = text(op[key], maximum, key)
    elif name == 'define_tracker':
        body = op.get('module') if isinstance(op.get('module'), dict) else {k: v for k, v in op.items() if k not in ('op', 'mission', 'habit')}
        o['module'] = body
        if op.get('habit') is not None:
            o['habit'] = text(op['habit'], 40, 'habit')
        if op.get('mission') is not None:
            if not isinstance(op['mission'], dict):
                raise ValueError('Invalid mission')
            o['mission'] = op['mission']
    elif name == 'propose_mission':
        o['title'] = text(op.get('title'), 80, 'mission title')
        types = ('side', 'weekly', 'goal') if source != 'system' else ('side', 'weekly', 'goal', 'daily', 'redemption', 'hidden')
        o['type'] = op.get('type', 'side')
        if o['type'] not in types:
            raise ValueError('Invalid mission type')
        if op.get('target') is not None:
            o['target'] = number(op['target'], 0, 1e6, 'target')
        for key, maximum in (('unit', 16), ('module', 40), ('desc', 200), ('key', 40)):
            if op.get(key) is not None:
                o[key] = text(op[key], maximum, key)
        if op.get('due') is not None:
            o['due'] = _date(op['due'])
        if isinstance(op.get('data'), dict):
            o['data'] = op['data']
    elif name == 'plan':
        o['title'] = text(op.get('title'), 80, 'plan title')
        o['date'] = _date(op.get('date'))
        for key in ('start', 'end'):
            hhmm(op.get(key))
            o[key] = op[key]
        if op.get('module') is not None:
            o['module'] = text(op['module'], 40, 'module')
    elif name == 'checkin':
        o['text'] = text(op.get('text'), 140, 'check-in text')
        hhmm(op.get('at'))
        o['at'] = op['at']
        if op.get('date') is not None:
            o['date'] = _date(op['date'])
        if op.get('module') is not None:
            o['module'] = text(op['module'], 40, 'module')
    elif name == 'quiz_result':
        module = op.get('module') or QUIZ_TOPICS.get(slug(op.get('topic', ''), '_'))
        o['module'] = text(module, 40, 'quiz module')
        o['score'] = number(op.get('score'), 0, 100, 'score')
        if op.get('questions') is not None:
            o['questions'] = number(op['questions'], 1, 200, 'questions')
    elif name == 'add_backlog':
        o['title'] = text(op.get('title'), 80, 'backlog title')
        o['kind'] = op.get('kind', 'feature')
        if o['kind'] not in ('sensor', 'integration', 'feature', 'module'):
            raise ValueError('Invalid backlog kind')
        o['rationale'] = text(op.get('rationale', ''), 280, 'rationale', empty=True)
    elif name == 'query_stats':
        if op.get('stats') is not None:
            o['stats'] = strings(op['stats'], 30, 60, 'stats')
    elif name == 'ai.request':
        o['class'] = op.get('class')
        if o['class'] not in ('delegate', 'learn', 'neutral'):
            raise ValueError('ai.request class must be delegate, learn or neutral')
        if op.get('topic') is not None:
            o['topic'] = text(op['topic'], 80, 'topic')
    elif name == 'money':
        o['entry'] = {k: op[k] for k in MONEY_FIELDS if op.get(k) is not None}
        if 'amount' not in o['entry']:
            raise ValueError('money needs an amount')
        if isinstance(o['entry'].get('at'), str):
            o['entry']['at'] = text(o['entry']['at'], 16, 'at')
        if op.get('ref') is not None:
            o['ref'] = text(op['ref'], 200, 'ref')
        if op.get('via') is not None:
            if op['via'] not in ('gmail', 'photo', 'statement'):
                raise ValueError('via must be gmail, photo or statement')
            o['via'] = op['via']
    elif name == 'budget':
        from .money import OUT, category
        o['category'] = category(op.get('category'), 'out')
        if o['category'] == 'savings' or (o['category'] == 'other' and str(op.get('category')).lower() != 'other'):
            raise ValueError('Unknown budget category')
        o['amount'] = number(op.get('amount'), 0, 1e8, 'budget amount')
    elif name == 'money_goal':
        # A savings goal the person texted ("save 150000 for a laptop by March"); validated again in the store.
        for key in ('title', 'target', 'currency', 'due'):
            if key not in op:
                raise ValueError('money_goal needs title, target, currency and due')
        o.update(title=op['title'], target=op['target'], saved=op.get('saved', 0), currency=op['currency'], due=op['due'])
    elif name == 'query_money':
        if op.get('month') is not None:
            if not isinstance(op['month'], str) or not re.fullmatch(r'\d{4}-(0[1-9]|1[0-2])', op['month']):
                raise ValueError('month must be YYYY-MM')
            o['month'] = op['month']
        for key in ('category', 'q'):
            if op.get(key) is not None:
                o[key] = text(op[key], 60, key).lower()
    elif name == 'adjust_target':
        o['key'] = text(op.get('key'), 40, 'key')
        o['factor'] = number(op.get('factor'), 0.5, 1.5, 'factor')
    elif name == 'set_flag':
        o['flag'] = op.get('flag')
        if o['flag'] not in ('teach_mode', 'preclass_checkins'):
            raise ValueError('Unknown flag')
        if not isinstance(op.get('value'), bool):
            raise ValueError('Flag value must be a bool')
        o['value'] = op['value']
    elif name == 'set_class':
        o['name'] = text(op.get('name'), 40, 'class name')
        o['reason'] = text(op.get('reason', ''), 240, 'class reason', empty=True)
    elif name == 'journal':
        o['text'] = text(op.get('text'), 8000, 'journal text')
        if op.get('summary') is not None:
            o['summary'] = text(op['summary'], 280, 'summary', empty=True)
        for key in ('mood', 'energy'):
            if op.get(key) is not None:
                o[key] = int(number(op[key], 1, 5, key))
        for key, lim, mlen in (('tags', 12, 32), ('domains', 8, 32), ('triggers', 10, 40), ('people', 10, 32), ('lessons', 6, 240)):
            if op.get(key) is not None:
                o[key] = strings(op[key], lim, mlen, key)
    elif name == 'evolve_domain':
        o['domain'] = slug(text(op.get('domain'), 40, 'domain'), '_')
        if not o['domain']:
            raise ValueError('Invalid domain')
        for key, mlen in (('title', 60), ('goal', 240), ('category', 32), ('skill_instructions', 3000)):
            if op.get(key) is not None:
                o[key] = text(op[key], mlen, key, empty=True)
        if op.get('schedule') is not None:
            if not isinstance(op['schedule'], list) or len(op['schedule']) > 7:
                raise ValueError('Invalid schedule')
            o['schedule'] = op['schedule']
        if op.get('recommendations') is not None:
            o['recommendations'] = strings(op['recommendations'], 10, 200, 'recommendations')
        if op.get('tracker') is not None:
            if not isinstance(op['tracker'], dict):
                raise ValueError('Invalid tracker')
            o['tracker'] = op['tracker']
    elif name == 'domain_record':
        o['domain'] = slug(text(op.get('domain'), 40, 'domain'), '_')
        if not o['domain']:
            raise ValueError('Invalid domain')
        o['kind'] = text(op.get('kind') or 'session', 32, 'record kind')
        if not isinstance(op.get('data'), dict):
            raise ValueError('domain_record requires a data object')
        o['data'] = op['data']
    elif name == 'push_popup':
        o['title'] = text(op.get('title') or 'HES System Alert', 100, 'popup title')
        o['mode'] = op.get('mode') or 'soft'
        if o['mode'] not in ('soft', 'hard'):
            raise ValueError('Popup mode must be soft or hard')
        if op.get('message') is not None:
            o['message'] = text(op['message'], 400, 'popup message', empty=True)
        if op.get('html') is not None:
            o['html'] = text(op['html'], 65536, 'popup html', empty=True)
        if op.get('lock_seconds') is not None:
            o['lock_seconds'] = int(number(op['lock_seconds'], 0, 300, 'lock_seconds'))
        if op.get('force_exit_app') is not None:
            o['force_exit_app'] = bool(op['force_exit_app'])
        if op.get('quest_title') is not None:
            o['quest_title'] = text(op['quest_title'], 120, 'quest_title', empty=True)
        if op.get('target_platform') is not None:
            o['target_platform'] = text(op['target_platform'], 24, 'target_platform')
    elif name == 'manage_rule':
        if not isinstance(op.get('rule'), dict):
            raise ValueError('manage_rule requires a rule object')
        o['rule'] = op['rule']
    elif name == 'assess':
        o['stat'] = op.get('stat')
        if o['stat'] not in stats_index():
            raise ValueError('Unknown stat')
        o['value'] = number(op.get('value'), 0, 20, 'value')
    return o


def ops_list(ops):
    if isinstance(ops, dict) and 'ops' in ops:
        ops = ops['ops']
    if not isinstance(ops, list):
        raise ValueError('ops must be a list')
    if len(ops) > MAX_OPS:
        raise ValueError('At most %d ops at once' % MAX_OPS)
    return ops
