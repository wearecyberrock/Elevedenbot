"""Deterministic planning over the existing HES ledger; no model, FX or bank calls."""
from decimal import Decimal, ROUND_CEILING
from datetime import date
import re


def amount(value):
    if isinstance(value, bool) or not isinstance(value, (str, int, float)) or not re.fullmatch(r'\d{1,12}(?:\.\d{1,2})?', str(value)):
        raise ValueError('Use a nonnegative amount with at most two decimal places')
    out = Decimal(str(value))
    if out > Decimal('1000000000'):
        raise ValueError('Amount is too large')
    return out


def fixed(value):
    return format(value, '.2f')


def report(rows):
    currencies = {}
    for e in rows:
        if e.get('status') != 'applied':
            continue
        cur = e.get('currency')
        if cur not in ('JMD', 'USD'):
            continue
        c = currencies.setdefault(cur, dict(income=Decimal(0), spent=Decimal(0), transfers=Decimal(0), categories={}, subscriptions=Decimal(0)))
        value = amount(e['amount'])
        if e['direction'] == 'in':
            c['income'] += value
        elif e.get('category') == 'savings':
            c['transfers'] += value
        else:
            c['spent'] += value
            key = e.get('category') or 'other'
            c['categories'][key] = c['categories'].get(key, Decimal(0)) + value
            if key == 'subscriptions':
                c['subscriptions'] += value
    out = {}
    for cur, c in currencies.items():
        out[cur] = dict(income=fixed(c['income']), spent=fixed(c['spent']), savings_transfers=fixed(c['transfers']),
                        remaining=fixed(c['income'] - c['spent'] - c['transfers']), subscriptions=fixed(c['subscriptions']),
                        categories={k: fixed(v) for k,v in sorted(c['categories'].items())},
                        savings_rate=fixed(c['transfers'] / c['income'] * 100) if c['income'] else None)
    return dict(currencies=out, note='Confirmed logged entries only. Currencies are not converted or combined. Savings rate uses recorded transfers, not an assumed bank balance.')


def validate_goal(data, today):
    if not isinstance(data, dict) or set(data) != {'title', 'target', 'saved', 'currency', 'due'}:
        raise ValueError('Use title, target, saved, currency and due')
    if not isinstance(data['title'], str) or not 1 <= len(data['title'].strip()) <= 100 or data['currency'] not in ('JMD', 'USD'):
        raise ValueError('Write a title and choose JMD or USD')
    target, saved = amount(data['target']), amount(data['saved'])
    if target <= 0 or saved > target:
        raise ValueError('Target must be positive and saved cannot exceed it')
    try:
        due = date.fromisoformat(data['due'])
    except (TypeError, ValueError):
        raise ValueError('Due must be YYYY-MM-DD') from None
    if due.isoformat() != data['due'] or due < today or (due - today).days > 3660:
        raise ValueError('Due must be today or within the next ten years')
    return dict(title=data['title'].strip(), target=fixed(target), saved=fixed(saved), currency=data['currency'], due=due.isoformat())


def goal_plan(goal, today):
    due = date.fromisoformat(goal['due'])
    remaining = max(Decimal(0), amount(goal['target']) - amount(goal['saved']))
    months = max(1, (due.year - today.year) * 12 + due.month - today.month + 1)
    monthly = (remaining / months).quantize(Decimal('0.01'), rounding=ROUND_CEILING)
    return dict(goal, remaining=fixed(remaining), payments=months, monthly=fixed(monthly), overdue=due < today,
                assumption='One contribution each calendar month, including this month and the due month. Saved is self-reported; no interest or price changes assumed.')


# ---- accountant: what the ledger shows without a model ----

def _merchant_key(name):
    return re.sub(r'[^a-z]+', ' ', (name or '').lower()).strip()


def _jmd(e):
    try:
        return Decimal(str(e.get('amount_jmd') if e.get('amount_jmd') is not None else e.get('amount') or 0))
    except Exception:
        return Decimal(0)


def insights(recent, this_month, last_month, labels, fmt):
    """Plain-language findings from confirmed entries (amounts in J$ as the ledger converts them).
    recent: about 90 days; this_month / last_month: calendar months. Returns [{kind, text}]."""
    out = []
    spend = [e for e in recent if e.get('status') == 'applied' and e.get('direction') == 'out' and e.get('category') != 'savings']
    # Recurring: the same merchant, a similar amount, in at least two different months.
    by_merchant = {}
    for e in spend:
        key = _merchant_key(e.get('merchant'))
        if key:
            by_merchant.setdefault(key, []).append(e)
    for key, rows in sorted(by_merchant.items()):
        months = {str(e.get('month') or '')[:7] for e in rows}
        amounts = sorted(_jmd(e) for e in rows)
        if len(months) >= 2 and amounts and amounts[-1] <= amounts[0] * Decimal('1.25'):
            typical = amounts[len(amounts) // 2]
            out.append(dict(kind='recurring', text='Recurring: %s about %s a month. Still using it?' % (rows[0].get('merchant'), fmt(float(typical)))))
    # Unusual: one charge at least 3x the usual for its category (with enough history to judge).
    by_cat = {}
    for e in spend:
        by_cat.setdefault(e.get('category') or 'other', []).append(_jmd(e))
    for e in this_month:
        if e.get('status') != 'applied' or e.get('direction') != 'out' or e.get('category') == 'savings':
            continue
        values = sorted(by_cat.get(e.get('category') or 'other', []))
        if len(values) >= 4:
            median = values[len(values) // 2]
            if median > 0 and _jmd(e) >= median * 3:
                out.append(dict(kind='unusual', text='Unusual: %s%s is %dx your usual %s spend.' % (
                    fmt(float(_jmd(e))), (' at ' + e['merchant']) if e.get('merchant') else '', int(_jmd(e) / median), labels.get(e.get('category'), e.get('category')))))
    # Trend: a category up or down by 30% or more on last month.
    def totals(rows):
        t = {}
        for e in rows:
            if e.get('status') == 'applied' and e.get('direction') == 'out' and e.get('category') != 'savings':
                t[e.get('category') or 'other'] = t.get(e.get('category') or 'other', Decimal(0)) + _jmd(e)
        return t
    now_t, then_t = totals(this_month), totals(last_month)
    for cat in sorted(set(now_t) & set(then_t)):
        a, b = now_t[cat], then_t[cat]
        if b >= 1000 and abs(a - b) / b >= Decimal('0.3'):
            out.append(dict(kind='trend', text='%s: %s this month vs %s last month (%s%d%%).' % (
                labels.get(cat, cat), fmt(float(a)), fmt(float(b)), '+' if a > b else '-', int(abs(a - b) / b * 100))))
    return out[:12]


def weekly_text(week_rows, fmt, labels, goals):
    """The Monday money report: last week's spending, the biggest category, and each goal's monthly need."""
    spent = [e for e in week_rows if e.get('status') == 'applied' and e.get('direction') == 'out' and e.get('category') != 'savings']
    if not spent and not goals:
        return None
    total = sum((_jmd(e) for e in spent), Decimal(0))
    parts = ['Money last week: spent %s' % fmt(float(total))]
    by_cat = {}
    for e in spent:
        by_cat[e.get('category') or 'other'] = by_cat.get(e.get('category') or 'other', Decimal(0)) + _jmd(e)
    if by_cat:
        cat, amount_ = max(by_cat.items(), key=lambda kv: kv[1])
        parts.append('most on %s (%s)' % (labels.get(cat, cat), fmt(float(amount_))))
    text = ', '.join(parts) + '.'
    for g in goals[:3]:
        text += ' Goal "%s": put aside %s %s a month.' % (g['title'], g['currency'], g['monthly'])
    return text + ' Ask the adviser on the HES Money page for advice.'
