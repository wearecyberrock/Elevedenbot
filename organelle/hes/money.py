"""HES money: the ledger rules. Pure functions: categories, amounts, the quick money parser, summaries and Wealth."""
from datetime import date, timedelta
import re

from .engine import clamp, finite, local

OUT = ('food', 'groceries', 'transport', 'bills', 'phone', 'housing', 'school', 'health', 'clothes', 'personal',
       'entertainment', 'subscriptions', 'shopping', 'giving', 'family', 'fees', 'savings', 'other')
IN = ('salary', 'business', 'gift', 'refund', 'other_income')
LABELS = dict(food='Food & eating out', groceries='Groceries', transport='Transport', bills='Bills & utilities',
              phone='Phone & data', housing='Rent & housing', school='School', health='Health', clothes='Clothes',
              personal='Personal care', entertainment='Fun', subscriptions='Subscriptions', shopping='Shopping',
              giving='Church & giving', family='Family', fees='Bank fees', savings='Moved to savings', other='Other',
              salary='Salary', business='Business & gigs', gift='Gifts received', refund='Refunds',
              other_income='Other income')
ALIASES = {'eating out': 'food', 'restaurant': 'food', 'lunch': 'food', 'dinner': 'food', 'utilities': 'bills',
           'utility': 'bills', 'transportation': 'transport', 'gas': 'transport', 'fuel': 'transport', 'data': 'phone',
           'rent': 'housing', 'education': 'school', 'medical': 'health', 'fun': 'entertainment', 'church': 'giving',
           'donation': 'giving', 'charity': 'giving', 'fee': 'fees', 'income': 'other_income', 'wage': 'salary',
           'wages': 'salary', 'pay': 'salary', 'gig': 'business', 'freelance': 'business', 'sales': 'business'}
METHODS = ('card', 'cash', 'transfer', 'lynk', 'online', 'other')
SOURCES = ('manual', 'agent', 'gmail', 'photo', 'statement', 'notification')
# Words and Jamaican merchants that point to a category. Checked in order; first hit wins.
KEYWORDS = (
    ('subscriptions', 'netflix|spotify|chatgpt|openai|claude|anthropic|icloud|youtube premium|subscription|disney|apple music|prime video'),
    ('phone', 'digicel|flow|top up|topup|top-up|phone credit|credit|data plan|phone bill'),
    ('bills', 'jps|light bill|electricity|nwc|water bill|cable|internet bill|wifi bill|utility|utilities'),
    ('groceries', 'hi-lo|hilo|megamart|mega mart|pricesmart|price smart|shoppers fair|progressive|grocery|groceries|'
                  'supermarket|loshusan|general food|fresh approach'),
    ('food', "kfc|juici|burger king|wendys|wendy's|popeyes|island grill|tastee|mothers|mother's|pizza|dominos|domino's|"
             'lunch|dinner|breakfast|patty|patties|restaurant|chicken|jerk|cafe|coffee|starbucks|subway|sushi|food|snack|snacks'),
    ('transport', 'taxi|bus|jutc|knutsford|uber|indrive|gas|fuel|petrol|texaco|rubis|total energies|parking|toll|'
                  'highway|route taxi|fare'),
    ('housing', 'rent|landlord|housing|mortgage'),
    ('school', 'tuition|uwi|utech|ncu|school fees|school|textbook|textbooks|stationery|printing|lab fee|course'),
    ('health', 'pharmacy|fontana|doctor|medicine|clinic|hospital|dentist|gym|vitamins'),
    ('clothes', 'clothes|shoes|sneakers|shirt|pants|jeans|dress|jersey|payless'),
    ('personal', 'barber|haircut|salon|hair|nails|skincare|toiletries'),
    ('entertainment', 'movie|movies|carib|cinema|palace amusement|party|club|concert|games|game|steam|playstation|xbox|nintendo|fete'),
    ('giving', 'church|offering|tithe|donation|donate'),
    ('family', 'mom|mother|mommy|dad|father|daddy|sister|brother|granny|family'),
    ('fees', 'bank fee|abm fee|atm fee|service charge|interest charge|fee'),
    ('savings', 'savings account|to savings|savings'),
    ('shopping', 'amazon|ebay|shein|temu|aliexpress|mall|headphones|laptop|phone case|charger|shopping'),
)
INCOME_KEYWORDS = (('salary', 'salary|paycheck|pay day|payday|wages|work'), ('refund', 'refund|reversal|cashback'),
                   ('gift', 'gift|birthday|mom|mother|mommy|dad|father|daddy|granny|family|sister|brother'), ('business', 'gig|client|sale|sales|sold|freelance|business'))
MERCHANT_WORDS = frozenset('kfc juici popeyes wendys burger king tastee island grill dominos starbucks subway hi-lo megamart '
                           'pricesmart progressive jps nwc digicel flow netflix spotify amazon ebay shein temu uber indrive '
                           'texaco rubis fontana payless knutsford jutc'.split())
NUM = r'(us\$|usd\s*|j\$|jmd\s*|\$)?\s*(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k)?(?:\s*(usd|us dollars?|jmd|j\$|dollars?))?'
WHEN = r'(?:\s+(today|yesterday|this morning|last night|tonight))?'
MAX_AGE = dict(manual=60, agent=60, gmail=400, photo=400, statement=400, notification=60)
RATE = 157.0


def fmt(amount, currency='JMD'):
    sign = '-' if amount < 0 else ''
    amount = abs(amount)
    text = ('{:,.0f}' if float(amount).is_integer() else '{:,.2f}').format(amount)
    return sign + ('US$' if currency == 'USD' else 'J$') + text


def _words(text):
    return ' ' + re.sub(r'[^a-z0-9$\'-]+', ' ', str(text).lower()) + ' '


def categorize(text, direction='out'):
    t = _words(text)
    for cat, words in (KEYWORDS if direction == 'out' else INCOME_KEYWORDS):
        for w in words.split('|'):
            if (' %s ' % w) in t:
                return cat
    return 'other' if direction == 'out' else 'other_income'


def category(value, direction, text=''):
    if isinstance(value, str) and value.strip():
        c = value.strip().lower().replace('&', 'and').replace('-', '_')
        c = ALIASES.get(c, c.replace(' ', '_'))
        if c in (OUT if direction == 'out' else IN):
            return c
    return categorize(text or (value if isinstance(value, str) else ''), direction)


def amount(m, offset=0):
    """(value, currency) from NUM groups starting at `offset`."""
    pre, digits, k, post = m.group(offset + 1), m.group(offset + 2), m.group(offset + 3), m.group(offset + 4)
    value = float(digits.replace(',', '')) * (1000 if k else 1)
    usd = (pre or '').strip() in ('us$', 'usd') or (post or '').startswith(('usd', 'us dollar'))
    return value, 'USD' if usd else 'JMD'


def _title(text):
    text = text.strip(' .,')
    def word(w):
        if '-' in w and all(p.isalpha() for p in w.split('-')):
            return '-'.join(p.capitalize() for p in w.split('-'))
        if len(w) > 1 and w.endswith('.') and w[:-1].isalpha():
            return word(w[:-1]) + '.'
        return w if w.isupper() or not w.isalpha() else (w.upper() if w in MERCHANT_WORDS and len(w) <= 4 else w.capitalize())
    return ' '.join(word(w) for w in text.split())


def _split(what):
    """'lunch at kfc' -> (item, merchant)."""
    what = what.strip(' .,')
    m = re.match(r'^(.*?)\s+(?:at|from|@)\s+(.+)$', what)
    if m:
        return m.group(1), m.group(2)
    if what.split()[0] in MERCHANT_WORDS or what in MERCHANT_WORDS:
        return None, what
    return what, None


def parse(text, now, tz):
    """One money entry from a short report, or None when it needs the agent."""
    if not isinstance(text, str) or len(text) > 160 or '?' in text:
        return None
    t = re.sub(r'\s+', ' ', text.strip().lower()).rstrip('.! ')
    original = re.sub(r'\s+', ' ', text.strip()).rstrip('.! ')
    m = re.match(r'^(.*?)' + WHEN + r'$', t)
    when = m.group(2)
    if when:
        t = m.group(1)
    at = now - 86400 if when in ('yesterday', 'last night') else now
    found = None
    patterns = (
        ('in', r'^(?:i\s+)?(?:got paid|received|earned|made|got)\s+' + NUM + r'(?:\s+(?:from|for)\s+(.+))?$', 0, 5, None),
        ('in', r'^(?:my\s+)?(?:salary|paycheck|pay)\s+(?:was\s+|is\s+|came in\s+|of\s+)?' + NUM + r'$', 0, None, 'salary'),
        ('out', r'^(?:i\s+)?(?:spent|spend|paid|pay)\s+' + NUM + r'\s+(?:on|for|at|to)\s+(.+)$', 0, 5, None),
        ('out', r'^(?:i\s+)?(?:paid|pay)\s+' + NUM + r'\s+(?!(?:mins?|minutes?|h|hrs?|hours?|days?|weeks?|times?)\b)(.+)$', 0, 5, None),
        ('out', r'^(?:i\s+)?(?:bought|purchased|got)\s+(.+?)\s+(?:at|from)\s+(.+?)\s+(?:for\s+)?' + NUM + r'$', 2, (1, 2), None),
        ('out', r'^(?:i\s+)?(?:bought|purchased|got)\s+(.+?)\s+(?:for\s+)?' + NUM + r'(?:\s+(?:at|from)\s+(.+))?$', 1, (1, 6), None),
        ('out', r'^(?:i\s+)?(?:paid|pay)\s+(?:the\s+|my\s+)?(.+?)\s+(?:of\s+)?' + NUM + r'$', 1, 1, None),
    )
    for direction, pattern, offset, what, cat in patterns:
        hit = re.match(pattern, t)
        if hit and (direction == 'in' or not re.match(r'^(?:i\s+)?got\s+paid', t)):
            found = (direction, hit, offset, what, cat)
            break
    if not found:
        return None
    direction, hit, offset, what, cat = found
    value, currency = amount(hit, offset)
    if not 0 < value <= 1e8:
        return None
    item = merchant = None
    if direction == 'in':
        merchant = hit.group(what) if what and hit.group(what) else None
    elif isinstance(what, tuple):
        item, merchant = hit.group(what[0]), hit.group(what[1])
    else:
        item, merchant = _split(hit.group(what))
    def orig(part):
        if not part:
            return None
        found_part = re.search(re.escape(part), original, re.I)
        return _title(found_part.group(0)) if found_part and not found_part.group(0).islower() else _title(part)
    merchant, item = orig(merchant), (item.strip(' .,') if item else None)
    if direction == 'in' and not cat and re.match(r'^(?:i\s+)?got paid', t) and not merchant:
        cat = 'salary'
    blob = ' '.join(x for x in (item, merchant) if x)
    return dict(direction=direction, amount=value, currency=currency,
                category=cat or categorize(blob, direction), merchant=merchant,
                items=[dict(name=item, amount=None)] if item and item not in ('it', 'that', 'stuff', 'things') else [],
                at=at, method=None, note=None, confidence=0.95)


BANKS = (('ncb', r'\bncb\b|jncb|national commercial bank'), ('lynk', r'\blynk\b'))
ALERT_AMOUNT = r'(JMD|J\$|USD|US\$|\$)\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)'
ALERT_SKIP = re.compile(r'one[- ]time (?:password|pin|code)|\botp\b|verification code|declined|unsuccessful|failed|'
                        r'unsubscribe|promo|special offer|% off|statement is ready|e-?statement', re.I)
ALERT_IN = re.compile(r'\b(?:received|credited|credit(?:ed)? to your|deposit(?:ed)?|sent you|paid you|incoming|refund(?:ed)?|reversal)\b', re.I)
ALERT_OUT = re.compile(r'\b(?:used (?:for|at)|purchase|debit(?:ed)?|withdraw(?:n|al)|payment|paid|you sent|sent|charged|transfer(?:red)? to|bill)\b', re.I)
RECEIPT = re.compile(r'\b(?:receipt|order confirm|your order|invoice|payment confirm)', re.I)


def _alert_merchant(text, direction):
    pat = (r'\b(?:from)\s+([A-Za-z0-9&\'.*\- ]{2,40}?)' if direction == 'in'
           else r'\b(?:at|to|merchant:?)\s+([A-Za-z0-9&\'.*\- ]{2,40}?)')
    m = re.search(pat + r'(?=\s+(?:on|using|via|with|for|at|ref|reference)\b|[.,;\n]|\s*$)', text)
    if not m:
        return None
    return _merchant_name(m.group(1))


def _merchant_name(raw):
    name = re.sub(r'\s+', ' ', raw or '').strip(' .-*')
    if not name or re.fullmatch(r'(?:your|you|the|this|our|a|an|account|card|\d+)(?:\s.*)?', name, re.I):
        return None
    return _title(name.lower()) if name.isupper() else name


def _field(text, label):
    """The value on the line under a label, as NCB card alerts lay them out ("Merchant\\nKFC")."""
    m = re.search(r'(?im)^\s*\*?' + label + r'\*?\s*:?\s*\n\s*(\S.*?)\s*$', text)
    return m.group(1) if m else None


def parse_alert(sender, subject, body, at):
    """A money op from a bank alert or a receipt email, or None. Bank alerts are sure enough to apply;
    receipts and anything unclear come back below 0.95, so HES asks the person to confirm them."""
    sender, subject, body = str(sender or ''), str(subject or ''), str(body or '')[:4000]
    text = re.sub(r'[ \t\r\f\v]+', ' ', subject + '\n' + body)
    if ALERT_SKIP.search(text):
        return None
    bank = next((name for name, pat in BANKS if re.search(pat, sender + ' ' + subject, re.I)), None)
    receipt = not bank and RECEIPT.search(subject)
    if not bank and not receipt:
        return None
    labelled = re.fullmatch(ALERT_AMOUNT, _field(text, 'Amount') or '')
    total = labelled or re.search(r'\b(?:order |grand )?total\b[^0-9\n]{0,20}' + ALERT_AMOUNT, text, re.I)
    amounts = re.findall(ALERT_AMOUNT, text)
    hit = total.groups() if total else (amounts[0] if amounts else None)
    if not hit:
        return None
    cur, digits = hit
    value = float(digits.replace(',', ''))
    if not 0 < value <= 1e8:
        return None
    currency = 'USD' if cur.upper() in ('USD', 'US$') or (cur == '$' and receipt) else 'JMD'
    sure_in, sure_out = ALERT_IN.search(text), ALERT_OUT.search(text)
    direction = 'in' if sure_in and not (sure_out and sure_out.start() < sure_in.start()) else 'out'
    if bank and re.search(r'\byou sent\b', text, re.I):
        direction = 'out'
    # A reversed card charge is money back, but its first charge may never have been logged: ask.
    status = (_field(text, 'Status') or '').strip(' *').lower()
    back = status in ('reversed', 'refunded')
    if status == 'approved':
        sure_out = True
    if back:
        direction = 'in'
    seller = re.search(r'\bpurchase from\s+(.{2,60}?)\s+on\b', text, re.I)
    merchant = (_merchant_name(_field(text, 'Merchant')) or (receipt and seller and _merchant_name(seller.group(1)))
                or _alert_merchant(text, direction))
    if receipt and not merchant:
        name = re.sub(r'\s*<[^>]*>\s*$', '', sender).strip(' "\'')
        merchant = name[:60] or None
    clear = bank and (sure_in or sure_out) and len({a[1] for a in amounts}) <= 2 and not back
    method = 'lynk' if bank == 'lynk' else 'card' if re.search(r'\bcard\b', text, re.I) else ('transfer' if bank else 'online')
    op = dict(op='money', direction=direction, amount=value, currency=currency, merchant=merchant, method=method,
              at=at, via='gmail', confidence=0.97 if clear else 0.8)
    if direction == 'in':
        op['category'] = 'refund' if re.search(r'refund|revers', text, re.I) else None
    return {k: v for k, v in op.items() if v is not None}


def _text(value, maximum, name):
    if value is None or value == '':
        return None
    if not isinstance(value, str) or len(value) > maximum:
        raise ValueError('Invalid ' + name)
    return value.strip() or None


def entry(data, *, now, rate=RATE, source='manual'):
    """Validate and normalise one ledger entry (amounts in JMD as well)."""
    if not isinstance(data, dict):
        raise ValueError('Money entry must be an object')
    unknown = set(data) - {'direction', 'amount', 'currency', 'category', 'merchant', 'items', 'method', 'note', 'at',
                           'confidence', 'ref', 'id', 'status', 'source'}
    if unknown:
        raise ValueError('Unknown money fields: ' + ', '.join(sorted(unknown))[:200])
    if source not in SOURCES:
        raise ValueError('Invalid money source')
    direction = data.get('direction') or 'out'
    if direction not in ('out', 'in'):
        raise ValueError('direction must be out or in')
    value = data.get('amount')
    if not finite(value) or isinstance(value, bool) or not 0 < value <= 1e8:
        raise ValueError('Amount must be a number above 0')
    currency = str(data.get('currency') or 'JMD').upper().replace('J$', 'JMD').replace('US$', 'USD')
    if currency not in ('JMD', 'USD'):
        raise ValueError('Currency must be JMD or USD')
    if not finite(rate) or not 1 <= rate <= 1000:
        raise ValueError('Invalid USD rate')
    items = []
    raw_items = data.get('items') or []
    if not isinstance(raw_items, list) or len(raw_items) > 40:
        raise ValueError('At most 40 items')
    for it in raw_items:
        if isinstance(it, str):
            it = dict(name=it)
        if not isinstance(it, dict) or set(it) - {'name', 'amount', 'qty'}:
            raise ValueError('Invalid item')
        name = _text(it.get('name'), 80, 'item name')
        if not name:
            continue
        price = it.get('amount')
        if price is not None and (not finite(price) or isinstance(price, bool) or not 0 <= price <= 1e8):
            raise ValueError('Invalid item amount')
        qty = it.get('qty')
        if qty is not None and (not finite(qty) or isinstance(qty, bool) or not 0 < qty <= 10000):
            raise ValueError('Invalid item quantity')
        items.append(dict(name=name, amount=price, **({'qty': qty} if qty is not None else {})))
    merchant = _text(data.get('merchant'), 60, 'merchant')
    note = _text(data.get('note'), 200, 'note')
    method = data.get('method')
    if method is not None and method not in METHODS:
        method = 'other'
    at = data.get('at', now)
    if not finite(at) or not now - MAX_AGE[source] * 86400 <= at <= now + 3600:
        raise ValueError('Date must be within the last %d days' % MAX_AGE[source])
    conf = data.get('confidence', 1.0)
    if not finite(conf) or not 0 <= conf <= 1:
        raise ValueError('Invalid confidence')
    blob = ' '.join(x for x in [merchant or '', note or ''] + [i['name'] for i in items])
    usd = currency == 'USD'
    return dict(direction=direction, amount=round(float(value), 2), currency=currency, rate=rate if usd else 1.0,
                amount_jmd=round(float(value) * (rate if usd else 1.0), 2), category=category(data.get('category'), direction, blob),
                merchant=merchant, items=items, method=method, note=note, at=float(at), confidence=round(float(conf), 2),
                source=source)


def month_of(at, tz):
    d = local(at, tz).date()
    return date(d.year, d.month, 1)


def month_range(first, tz):
    """(start, end) epochs of a calendar month in local time."""
    from datetime import datetime, time as dtime
    nxt = date(first.year + (first.month == 12), first.month % 12 + 1, 1)
    return (datetime.combine(first, dtime(0, 0), tzinfo=tz).timestamp(), datetime.combine(nxt, dtime(0, 0), tzinfo=tz).timestamp())


def previous_month(first):
    return date(first.year - (first.month == 1), (first.month - 2) % 12 + 1, 1)


def spending(entries):
    """Real spending: applied outflows, not counting money moved to savings."""
    return [e for e in entries if e['status'] == 'applied' and e['direction'] == 'out' and e['category'] != 'savings']


def summary(entries, first, budgets, tz, now, last=None):
    """Month totals, by category with budgets, by day, top merchants and savings."""
    applied = [e for e in entries if e['status'] == 'applied']
    out = spending(entries)
    income = sum(e['amount_jmd'] for e in applied if e['direction'] == 'in')
    spent = sum(e['amount_jmd'] for e in out)
    moved = sum(e['amount_jmd'] for e in applied if e['direction'] == 'out' and e['category'] == 'savings')
    cats = {}
    for e in out:
        cats[e['category']] = cats.get(e['category'], 0) + e['amount_jmd']
    rows = []
    for c in OUT:
        b = (budgets or {}).get(c)
        if c == 'savings' or (c not in cats and not b):
            continue
        s = round(cats.get(c, 0), 2)
        rows.append(dict(category=c, label=LABELS[c], spent=s, budget=b, pct=round(100 * s / b) if b else None))
    rows.sort(key=lambda r: (-r['spent'], r['category']))
    start, end = month_range(first, tz)
    days, d = [], first
    while d.month == first.month:
        days.append([d.isoformat(), 0.0])
        d += timedelta(days=1)
    for e in out:
        i = local(e['at'], tz).day - 1
        if 0 <= i < len(days):
            days[i][1] = round(days[i][1] + e['amount_jmd'], 2)
    merchants = {}
    for e in out:
        if e.get('merchant'):
            k = e['merchant']
            total, n = merchants.get(k, (0, 0))
            merchants[k] = (total + e['amount_jmd'], n + 1)
    top = [dict(merchant=k, spent=round(v[0], 2), count=v[1]) for k, v in sorted(merchants.items(), key=lambda kv: (-kv[1][0], kv[0]))[:8]]
    budget_total = sum(v for k, v in (budgets or {}).items() if k in OUT)
    budget_spent = sum(cats.get(k, 0) for k in (budgets or {}))
    saved = income - spent
    out_dict = dict(month=first.strftime('%Y-%m'), spent=round(spent, 2), income=round(income, 2), saved=round(saved, 2),
                    moved_to_savings=round(moved, 2), savings_rate=round(saved / income, 3) if income else None,
                    by_category=rows, days=days, top_merchants=top, budget_total=budget_total, budget_spent=round(budget_spent, 2),
                    pending=sum(1 for e in entries if e['status'] == 'pending_confirm'), count=len(applied),
                    days_left=max(0, (end - max(now, start)) // 86400) if now < end else 0)
    if last is not None:
        out_dict['last_month'] = dict(spent=round(sum(e['amount_jmd'] for e in spending(last)), 2),
                                      income=round(sum(e['amount_jmd'] for e in last if e['status'] == 'applied' and e['direction'] == 'in'), 2))
    return out_dict


def wealth_score(week, month, budgets):
    """0-100 from the last 7 days against budgets and the last 30 days' savings rate; None without data."""
    parts = []
    budgeted = {k: v for k, v in (budgets or {}).items() if k in OUT and v}
    if budgeted:
        spent = sum(e['amount_jmd'] for e in spending(week) if e['category'] in budgeted)
        ratio = spent / (sum(budgeted.values()) * 7 / 30.4)
        parts.append(1.0 if ratio <= 1 else max(0.0, 2 - ratio))
    income = sum(e['amount_jmd'] for e in month if e['status'] == 'applied' and e['direction'] == 'in')
    if income:
        rate = (income - sum(e['amount_jmd'] for e in spending(month))) / income
        parts.append((clamp(rate / 0.3, -1, 1) + 1) / 2)
    if not parts:
        return None
    return round(100 * sum(parts) / len(parts), 1)


def wealth_steps(entries30, budgets, tz):
    """The Wealth assessment: income logged, a budget set, money tracked on 14 of the last 30 days."""
    applied = [e for e in entries30 if e['status'] == 'applied']
    tracked = len({local(e['at'], tz).date() for e in applied})
    return [dict(label='Log your income', done=any(e['direction'] == 'in' for e in applied)),
            dict(label='Set a monthly budget', done=any(v for v in (budgets or {}).values())),
            dict(label='Track money on 14 days (%d so far)' % min(tracked, 14), done=tracked >= 14)]


def wealth_value(entries30):
    """Starting Wealth (0-20) from the last 30 days' savings rate."""
    income = sum(e['amount_jmd'] for e in entries30 if e['status'] == 'applied' and e['direction'] == 'in')
    if not income:
        return 2.0
    rate = (income - sum(e['amount_jmd'] for e in spending(entries30))) / income
    return round(clamp(4 + rate * 40, 0, 20), 1)
