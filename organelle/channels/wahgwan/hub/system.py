"""Wha Gwan System overview: platform totals for developer and admin only.

Counts and dates only. No message text, playbooks, addresses, conversation,
account or bot ids leave this method; opening a client's chats is a separate,
audited access path.
"""
import json
import statistics
import time
from typing import Any

ACCEPTED = ('provider_accepted', 'sent', 'delivered', 'read', 'confirmed_delivered')


class SystemMethods:
    _tx: Any
    _identity: Any
    _handoff_view: Any
    resolve_user: Any

    def system_overview(self, actor, days=14):
        user = self._identity(actor)
        if user.get('role') not in ('developer', 'admin'):
            raise PermissionError('System overview requires developer or admin')
        now = time.time()
        series = [time.strftime('%Y-%m-%d', time.gmtime(now - 86400 * offset)) for offset in range(days - 1, -1, -1)]
        daily = {day: dict(day=day, messages=0, handoffs=0, sends_sent=0, sends_failed=0, responses=[]) for day in series}
        def day_of(at):
            return time.strftime('%Y-%m-%d', time.gmtime(at)) if isinstance(at, (int, float)) else None
        tenants = {}
        def tenant(scope):
            if scope not in tenants:
                tenants[scope] = dict(label=self._scope_label(scope), accounts=0, connected=0, bots=0, playbook_versions=[],
                                      handoffs_waiting=0, sends_failed=0, sends_uncertain=0)
            return tenants[scope]
        totals = dict(handoffs_overdue=0)
        with self._tx() as db:
            for scope, data in db.execute('SELECT scope,data FROM accounts ORDER BY rowid'):
                row = tenant(scope); row['accounts'] += 1
                row['connected'] += json.loads(data).get('connection_status') == 'connected'
            for scope, data in db.execute('SELECT scope,data FROM bots ORDER BY rowid'):
                row = tenant(scope); row['bots'] += 1
                version = json.loads(data).get('approved_version', 1)
                row['playbook_versions'].append(version if isinstance(version, int) else 1)
            for (data,) in db.execute('SELECT data FROM messages'):
                value = json.loads(data)
                day = day_of(value.get('received_at', value.get('created_at')))
                if day in daily:
                    daily[day]['messages'] += 1
            for scope, data in db.execute('SELECT scope,data FROM handoffs'):
                handoff = self._handoff_view(json.loads(data), now)
                if handoff.get('ai_paused'):
                    tenant(scope)['handoffs_waiting'] += 1
                    totals['handoffs_overdue'] += bool(handoff.get('overdue'))
                day = day_of(handoff.get('opened_at'))
                if day in daily:
                    daily[day]['handoffs'] += 1
                    if isinstance(handoff.get('first_reply_at'), (int, float)):
                        daily[day]['responses'].append(handoff['first_reply_at'] - handoff['opened_at'])
            for scope, status, updated in db.execute('SELECT scope,status,updated_at FROM outbox'):
                row = tenant(scope)
                row['sends_failed'] += status == 'failed'
                row['sends_uncertain'] += status == 'delivery_unknown'
                day = day_of(updated)
                if day in daily:
                    daily[day]['sends_sent'] += status in ACCEPTED
                    daily[day]['sends_failed'] += status == 'failed'
        rows = sorted(tenants.values(), key=lambda t: t['label'])
        for row in rows:
            row['playbook_versions'].sort(reverse=True)
        totals.update(tenants=len(rows), **{key: sum(t[key] for t in rows) for key in
                      ('accounts', 'bots', 'handoffs_waiting', 'sends_failed', 'sends_uncertain')})
        for value in daily.values():
            responses = value.pop('responses')
            value['first_response_seconds'] = int(statistics.median(responses)) if responses else None
        return dict(totals=totals, tenants=rows, daily=[daily[day] for day in series])

    def _scope_label(self, scope):
        try:
            kind, owner = json.loads(scope)
        except (ValueError, TypeError):
            return 'Unknown workspace'
        if kind == 'business':
            return str(owner)
        user = self.resolve_user(owner) or {}
        return 'Personal · ' + str(user.get('username') or 'unknown')
