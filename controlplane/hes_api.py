"""HES browser routes under /v1/hes/ (Human Efficiency System).

Identity is always the cookie's actor; HesStore enforces roles. Free text the
quick parser cannot read goes to the person's own agent through LinkService
and is answered asynchronously (202 then poll), because owner turns can take
minutes and nginx gives this service 15 seconds.
"""
import os
import re
import socket

ID = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}')
QUERY = {
    'stats': {'days'},
    'events': {'after'},
    'money': {'month', 'q', 'category'},
    'calendar': {'start', 'days'},
    'journal': {'days', 'q', 'tag', 'limit'},
    'mirror': {'days'},
    'telemetry': {'days'},
    'popups': {'device_id', 'status', 'limit'},
}
MONEY_FIELDS = {'direction', 'amount', 'currency', 'category', 'merchant', 'items', 'method', 'note', 'at'}


def _local_ips():
    """Detect local LAN and Tailscale IPv4 addresses so HES Mobile pairs with Desktop with zero VPS."""
    found = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(('10.255.255.255', 1))
            ip = s.getsockname()[0]
            if ip and not ip.startswith('127.'):
                found.append(ip)
        finally:
            s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith('127.') and ip not in found:
                found.append(ip)
    except OSError:
        pass
    return found[:6]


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

    def authenticate_device(self, token):
        return self.hes.authenticate_device_token(token)

    def _connection_info(self, actor):
        origin = os.environ.get('ASSIMILIS_ORIGIN', 'http://127.0.0.1:8765').rstrip('/')
        desktop_mode = os.environ.get('ASSIMILIS_DESKTOP') == '1' or '127.0.0.1' in origin or 'localhost' in origin
        port = ''
        if ':' in origin.split('://', 1)[-1]:
            port = ':' + origin.split('://', 1)[-1].split(':', 1)[1].split('/', 1)[0]
        lan_urls = [f'http://{ip}{port}' for ip in _local_ips()] if desktop_mode else []
        return {
            'local_first': True,
            'desktop_mode': desktop_mode,
            'origin': origin,
            'lan_urls': lan_urls,
            'api_prefix': '/assimilis-api/v1/hes',
            'dashboard_path': '/hes',
            'devices': self.hes.list_devices(actor),
        }

    def response(self, actor, method, resource, query, body, *, device=None):
        parts = resource.strip('/').split('/') if resource else []
        head = parts[0] if parts else ''
        if set(query) - QUERY.get(head, set()) or any(len(v) > 1 for v in query.values()):
            raise ValueError('Invalid query')
        hes = self.hes
        dev_id = (device or {}).get('id')
        dev_platform = (device or {}).get('platform')
        if method == 'GET' and len(parts) == 1:
            if head == 'alerts':
                return 200, {'alerts': hes.alerts(actor)}
            if head == 'alert-health':
                return 200, {'health': hes.alert_health(actor)}
            if head == 'connection-info':
                return 200, {'connection': self._connection_info(actor)}
            if head == 'devices':
                return 200, {'devices': hes.list_devices(actor), 'connection': self._connection_info(actor)}
            if head == 'journal':
                return 200, {'entries': hes.list_journal(
                    actor,
                    days=_number(query, 'days', 30, 1, 3660),
                    q=query.get('q', [None])[0],
                    tag=query.get('tag', [None])[0],
                    limit=_number(query, 'limit', 60, 1, 200),
                )}
            if head == 'mirror':
                return 200, {'mirror': hes.mirror(actor, days=_number(query, 'days', 14, 1, 366))}
            if head == 'evolution':
                return 200, {'evolution': hes.get_evolution(actor)}
            if head == 'telemetry':
                return 200, {'telemetry': hes.get_telemetry(actor, days=_number(query, 'days', 7, 1, 366))}
            if head == 'rules':
                return 200, {'rules': hes.list_rules(actor)}
            if head == 'popups':
                status_filter = query.get('status', ['pending'])[0]
                if status_filter not in ('pending', 'resolved', 'snoozed', 'expired', 'all'):
                    raise ValueError('Invalid status filter')
                qdev = query.get('device_id', [dev_id])[0]
                return 200, {'popups': hes.list_popups(actor, device_id=qdev, status=status_filter, limit=_number(query, 'limit', 20, 1, 100))}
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
        if method == 'GET' and len(parts) == 2 and head == 'evolution':
            return 200, {'domain': hes.get_domain_detail(actor, _id(parts[1]))}
        if method == 'GET' and parts == ['voice', 'status']:
            return 200, {'voice': hes.voice_status(actor)}
        if method == 'POST' and parts == ['voice', 'speak']:
            _only(body, {'text', 'persona', 'voice_id'}, {'text'})
            return 200, hes.voice_speak(actor, body['text'], persona=body.get('persona') or 'jarvis', voice_id=body.get('voice_id') or '')
        if method == 'POST' and parts == ['voice', 'reply']:
            _only(body, {'text', 'popup_id', 'popup_title', 'mode', 'speak', 'persona', 'voice_id'}, {'text'})
            return 200, hes.voice_reply(
                actor,
                body['text'],
                popup_id=body.get('popup_id') or '',
                popup_title=body.get('popup_title') or '',
                mode=body.get('mode') or 'soft',
                speak=body.get('speak', True) is not False,
                persona=body.get('persona') or 'jarvis',
                voice_id=body.get('voice_id') or '',
            )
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
            if head == 'class':
                _only(body, {'name', 'reason'}, {'name'})
                return 200, {'class': hes.set_class(actor, body['name'], body.get('reason', ''), by='web')}
            if head == 'journal':
                _only(body, {'text', 'source', 'at', 'summary', 'mood', 'energy', 'tags', 'domains', 'triggers', 'people', 'lessons', 'auto_evolve'}, {'text'})
                res = hes.add_journal(
                    actor,
                    body['text'],
                    source=body.get('source') or (dev_platform or 'web'),
                    at=body.get('at'),
                    summary=body.get('summary'),
                    mood=body.get('mood'),
                    energy=body.get('energy'),
                    tags=body.get('tags'),
                    domains=body.get('domains'),
                    triggers=body.get('triggers'),
                    people=body.get('people'),
                    lessons=body.get('lessons'),
                    auto_evolve=body.get('auto_evolve', True) is not False,
                )
                return 201, res
            if head == 'layout':
                _only(body, {'pinned_domains', 'hidden_domains', 'tab_order'})
                return 200, {'layout': hes.save_layout(actor, body)}
            if head == 'telemetry':
                _only(body, {'items', 'device_id', 'platform'}, {'items'})
                res = hes.ingest_telemetry(
                    actor,
                    body['items'],
                    device_id=dev_id or body.get('device_id') or 'local',
                    platform=dev_platform or body.get('platform') or 'android',
                )
                return 200, {'telemetry': res}
            if head == 'rules':
                return 200, {'rule': hes.upsert_rule(actor, body)}
            if head == 'trigger':
                return 200, hes.handle_trigger(actor, body, device_id=dev_id or body.get('device_id'))
            if head == 'popups':
                return 201, {'popup': hes.push_popup(actor, body, device_id=body.get('device_id') or dev_id)}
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
        if method == 'POST' and parts == ['devices', 'pair']:
            _only(body, {'name', 'platform', 'meta'}, {'name'})
            paired = hes.pair_device(actor, body['name'], platform=body.get('platform') or 'android', meta=body.get('meta'))
            paired['connection'] = self._connection_info(actor)
            return 201, paired
        if method == 'DELETE' and len(parts) == 2 and head == 'devices':
            return 200, hes.revoke_device(actor, _id(parts[1]))
        if method == 'DELETE' and len(parts) == 2 and head == 'rules':
            return 200, hes.delete_rule(actor, _id(parts[1]))
        if method == 'POST' and parts == ['evolution', 'run']:
            _only(body, {'domain', 'title', 'goal', 'category', 'schedule', 'recommendations', 'tracker', 'skill_instructions'})
            if body.get('domain') and len(body) > 1:
                evo = hes.evolve_domain(
                    actor, body['domain'],
                    title=body.get('title'), goal=body.get('goal'), category=body.get('category'),
                    schedule=body.get('schedule'), recommendations=body.get('recommendations'),
                    tracker=body.get('tracker'), skill_instructions=body.get('skill_instructions'),
                )
                return 200, {'evolved': [evo], 'evolution': hes.get_evolution(actor)}
            res = hes.run_auto_evolution(actor, domain=body.get('domain'))
            res['evolution'] = hes.get_evolution(actor)
            return 200, res
        if method == 'POST' and len(parts) == 3 and head == 'evolution' and parts[2] == 'record':
            _only(body, {'kind', 'data', 'at'}, {'data'})
            return 201, hes.add_domain_record(actor, _id(parts[1]), body.get('kind') or 'session', body['data'], at=body.get('at'))
        if method == 'POST' and len(parts) == 3 and head == 'popups' and parts[2] == 'action':
            _only(body, {'action', 'payload'}, {'action'})
            return 200, hes.popup_action(actor, _id(parts[1]), body['action'], body.get('payload'))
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
