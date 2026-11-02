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
