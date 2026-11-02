"""HES browser routes under /v1/hes/ (Human Efficiency System).

Identity is always the cookie's actor; HesStore enforces roles. Free text the
quick parser cannot read goes to the person's own agent through LinkService
and is answered asynchronously (202 then poll), because owner turns can take
minutes and nginx gives this service 15 seconds.
"""
import re

ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}')
QUERY = {'stats': {'days'}, 'events': {'after'}, 'money': {'month', 'q', 'category'}, 'calendar': {'start', 'days'}}
MONEY_FIELDS = {'direction', 'amount', 'currency', 'category', 'merchant', 'items', 'method', 'note', 'at'}


def _id(value):
    if not ID.fullmatch(value or ''):
        raise ValueError('Invalid id')
    return value


def _only(body, allowed, required=()):
    if not isinstance(body, dict) or set(body) - set(allowed) or not set(required) <= set(body):
        raise ValueError('Unsupported fields')
    return body


def _number(query, name, default, low, high):
    raw = query.get(name, [str(default)])[0]
    if not raw.isdigit() or not low <= int(raw) <= high:
        raise ValueError('Invalid %s' % name)
    return int(raw)


class HesRoutes:
    def __init__(self, hes, link=None):
        self.hes, self.link = hes, link

    def response(self, actor, method, resource, query, body):
        parts = resource.strip('/').split('/') if resource else []
        head = parts[0] if parts else ''
        if set(query) - QUERY.get(head, set()) or any(len(v) > 1 for v in query.values()):
            raise ValueError('Invalid query')
        hes = self.hes
        if method == 'GET' and len(parts) == 1:
            if head == 'alerts':
                return 200, {'alerts': hes.alerts(actor)}
            if head == 'status':
                return 200, {'subject': hes.subject(actor)}
            if head == 'profile':
                if not hes.subject(actor).get('onboarded'):
                    return 409, {'error': 'onboarding_required'}
                return 200, {'profile': hes.profile(actor)}
            if head == 'onboarding':
                return 200, {'questionnaire': hes.questionnaire(), 'subject': hes.subject(actor)}
            if head == 'stats':
                return 200, {'history': hes.history(actor, _number(query, 'days', 30, 1, 366))}
            if head == 'events':
                return 200, {'events': hes.events(actor, after=_number(query, 'after', 0, 0, 2 ** 62))}
            if head == 'calendar':
                return 200, {'calendar': hes.calendar(actor, start=query.get('start', [None])[0], days=_number(query, 'days', 7, 1, 42))}
            if head == 'money':
                return 200, {'money': hes.money(actor, **{k: v[0] for k, v in query.items()})}
            readers = {'modules': hes.modules, 'missions': hes.missions, 'abilities': hes.abilities,
                       'backlog': hes.backlog, 'settings': hes.settings, 'export': hes.export}
            if head in readers:
                return 200, {head: readers[head](actor)}
        if method == 'GET' and parts == ['push', 'key']:
            # The VAPID public key a device needs to subscribe for alarm popups.
            if self.link is None:
                return 404, {'error': 'push_unavailable'}
            return 200, {'key': self.link.hes_push_public_key()}
        if method == 'GET' and len(parts) == 2 and head == 'log':
            if not self.link:
                raise LookupError('No agent bridge')
            return 200, {'pending': self.link.hes_pending(actor, _id(parts[1]))}
        if method == 'POST' and len(parts) == 1:
            if head == 'onboarding':
                _only(body, {'answers', 'reassess'}, {'answers'})
                if not isinstance(body['answers'], dict):
                    raise ValueError('answers must be an object')
                if body.get('reassess') is True:
                    return 200, {'profile': hes.reassess(actor, body['answers'])}
                return 200, {'profile': hes.onboard(actor, body['answers'])}
            if head == 'log':
                # at: a tapped calendar slot (epoch); what the text describes happened then.
                _only(body, {'text', 'at'}, {'text'})
                text, at = body['text'], body.get('at')
                if not isinstance(text, str) or not 1 <= len(text.strip()) <= 2000:
                    raise ValueError('Write 1 to 2000 characters')
                if at is not None and (isinstance(at, bool) or not isinstance(at, (int, float))):
                    raise ValueError('at must be a time')
                result = hes.quick_log(actor, text.strip(), 'web', at=at) if at is not None else hes.quick_log(actor, text.strip(), 'web')
                if result.get('parsed'):
                    return 201, {'result': result}
                if not self.link:
                    return 201, {'result': result}
                if at is not None:
                    from datetime import datetime
                    from zoneinfo import ZoneInfo
                    try:
                        tz = ZoneInfo(str(hes.settings(actor).get('timezone') or 'UTC'))
                    except Exception:
                        tz = ZoneInfo('UTC')
                    stamp = datetime.fromtimestamp(at, tz).strftime('%A %d %B %Y, %H:%M (%Z)')
                    text = '%s\n(This happened on %s; log it at that time.)' % (text.strip(), stamp)
                return 202, {'pending': self.link.hes_free_text(actor, text.strip())}
            if head == 'money-goals':
                return 201, {'goal': hes.money_goal_add(actor, body)}
            if head == 'money':
                _only(body, MONEY_FIELDS, {'amount'})
                return 201, {'result': hes.money_add(actor, body, 'manual')}
            if head == 'ops':
                _only(body, {'ops'}, {'ops'})
                return 200, {'result': hes.apply_ops(actor, body['ops'], 'web')}
            if head == 'redeem':
                _only(body, {'item'}, {'item'})
                return 200, {'result': hes.redeem(actor, body['item'])}
            if head == 'settings':
                return 200, {'settings': hes.save_settings(actor, body)}
            if head == 'delete':
                _only(body, {'confirm'}, {'confirm'})
                if body['confirm'] != 'DELETE':
                    raise ValueError('Type DELETE to confirm')
                hes.delete_all(actor)
                return 200, {'deleted': True}
        if method == 'POST' and parts == ['push', 'subscribe']:
            # PushSubscription.toJSON() always carries expirationTime (null in Chrome); it is not stored.
            _only(body, ('endpoint', 'keys', 'expirationTime'), ('endpoint', 'keys'))
            return 200, hes.save_push_subscription(actor, body)
        if method == 'POST' and parts == ['alerts', 'test']:
            _only(body, ())
            if self.link is None:
                return 404, {'error': 'alerts_unavailable'}
            return 200, {'test': self.link.test_alerts(actor['id'])}
        if method == 'POST' and parts == ['alarms', 'ack']:
            _only(body, ('key',), ('key',))
            return 200, hes.ack_alarm(actor, body['key'])
        if method == 'POST' and len(parts) == 3:
            item, action = _id(parts[1]), parts[2]
            _only(body, ())
            if head == 'reminders' and action == 'cancel':
                return 200, hes.cancel_reminder(actor, item)
            if head == 'events' and action == 'undo':
                return 200, {'event': hes.undo_event(actor, item)}
            if head == 'events' and action == 'confirm':
                return 200, {'event': hes.confirm_event(actor, item)}
            if head == 'missions' and action == 'done':
                return 200, {'mission': hes.complete_mission(actor, item)}
            if head == 'missions' and action in ('confirm', 'deny'):
                return 200, {'mission': hes.confirm_mission(actor, item, action == 'confirm')}
            if head == 'abilities' and action == 'unlock':
                return 200, {'ability': hes.unlock_ability(actor, item)}
            if head == 'backlog' and action == 'approve':
                approved = hes.approve_backlog(actor, item)
                if self.link:
                    self.link.hes_backlog_approved(actor, approved)
                return 200, {'item': approved}
        if method == 'POST' and parts == ['money', 'advice']:
            # The person's own agent answers as accountant and adviser; the accounts service only builds the brief.
            _only(body, {'question'})
            if self.link is None:
                return 404, {'error': 'adviser_unavailable'}
            question = body.get('question') or ''
            prompt = hes.money_advice_prompt(actor, question)
            return 202, {'pending': self.link.hes_free_text(actor, prompt, on_done=lambda reply: hes.money_advice_save(actor['id'], question, reply))}
        if len(parts) == 2 and head == 'money-goals' and method == 'DELETE':
            return 200, hes.money_goal_delete(actor, _id(parts[1]))
        if len(parts) == 2 and head == 'money':
            item = _id(parts[1])
            if method == 'POST':
                _only(body, MONEY_FIELDS | {'status'})
                return 200, {'entry': hes.money_update(actor, item, body)}
            if method == 'DELETE':
                return 200, hes.money_delete(actor, item)
        if len(parts) == 2 and head == 'modules':
            item = _id(parts[1])
            if method == 'POST':
                _only(body, {'status'}, {'status'})
                return 200, {'module': hes.set_module_status(actor, item, body['status'])}
            if method == 'DELETE':
                hes.delete_module(actor, item)
                return 200, {'deleted': True}
        return 404, {'error': 'not_found'}
