"""The live system map: every part of Assimilis on this server, how it is right now, and what flows between them.

Built only from live state, checked on each request:
  - systemd: is each unit running, did it fail, how much CPU it used since the last look ("working now");
  - health URLs on loopback: does the service answer;
  - Syncthing (read-only status): which phones and laptops are connected and up to date;
  - the WebUI itself: how many chats are being answered right now (a count, never their content);
  - file times: when HES, notes recall and the note-language timer last did something.
Anything that cannot be checked is "unknown" and says so. No secrets, chat text or full device IDs leave here.

Node: {id, label, layer (0 core, 1 area, 2 part, 3 detail), parent, kind, state, summary, doing, details, href}
Edge: {id, from, to, kind (contains|data|calls), label, state, metrics, source}
States: active (working now), ok, idle, warning, down, off (not set up), unknown (not reported).
"""
from __future__ import annotations

import collections
import os
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

BUSY = 0.03          # share of one CPU core since the last look that counts as working now
RECENT = 120         # seconds: a file touched this recently means that part just did something

# id, label, area, kind, systemd unit, health URL, what it is
PARTS = [
    ('front', 'Front door', None, 'area', None, None, 'Where every request arrives: the web server and the sign-in check.'),
    ('front:nginx', 'Web server (nginx)', 'front', 'service', 'nginx.service', None, 'Serves elevedenbot.tech and passes each request to the right part.'),
    ('front:gate', 'Owner gate', 'front', 'service', 'assimilis-webui-gate.service', 'http://127.0.0.1:8792/auth', 'Checks you are signed in before any Assimilis page opens.'),
    ('workspace', 'Assimilis Workspace', None, 'area', None, None, 'The app you use: chat, memory, tools and settings.'),
    ('workspace:webui', 'Workspace app', 'workspace', 'service', 'assimilis-webui.service', 'http://127.0.0.1:8790/health', 'The main app and your owner chat.'),
    ('workspace:dashboard', 'Hermes dashboard', 'workspace', 'service', 'hermes-dashboard.service', None, 'The Hermes agent dashboard.'),
    ('agent', 'Owner agent', None, 'area', None, None, 'Your own agent outside the app: WhatsApp self chat, sending and HES updates.'),
    ('agent:gateway', 'Hermes gateway', 'agent', 'service', 'hermes-gateway.service', None, 'Runs your agent on messaging platforms.'),
    ('agent:bridge', 'Owner agent bridge', 'agent', 'service', 'assimilis-owner-agent.service', None, 'Carries your agent\'s sends and HES changes to the right service.'),
    ('agent:parallel', 'AssimilisParallel', 'agent', 'service', 'assimilis-parallel.service', None, 'Runs several agent jobs side by side.'),
    ('wahgwan', 'Wha Gwan', None, 'area', None, None, 'WhatsApp for your business and your clients.'),
    ('wahgwan:link', 'Wha Gwan link engine', 'wahgwan', 'service', 'assimilis-wahgwan-link.service', None, 'Sends and receives WhatsApp messages and holds workspace memory.'),
    ('wahgwan:speech', 'Voice notes', 'wahgwan', 'service', 'assimilis-speech.service', None, 'Turns voice notes into text.'),
    ('wahgwan:schedulers', 'Client schedulers', 'wahgwan', 'service', 'assimilis-client-schedulers.service', None, 'Runs each client\'s scheduled jobs.'),
    ('wahgwan:clients', 'Client agents', 'wahgwan', 'service', 'assimilis-native-clients.service', None, 'Starts and watches each client\'s own agent.'),
    ('wahgwan:workers', 'Client workers', 'wahgwan', 'group', 'assimilis-native-nw-*.service', None, 'One sandboxed worker per client agent.'),
    ('accounts', 'Accounts', None, 'area', None, None, 'Sign-in, workspaces and shared AI models.'),
    ('accounts:service', 'Account service', 'accounts', 'service', 'assimilis-accounts.service', 'http://127.0.0.1:8793/__health', 'Accounts, sign-in, HES and the Wha Gwan hub.'),
    ('accounts:auth', 'Shared sign-in', 'accounts', 'service', 'assimilis-shared-auth.service', None, 'Sign-in shared by client workspaces.'),
    ('accounts:models', 'Shared AI models', 'accounts', 'service', 'assimilis-shared-models.service', None, 'AI model access shared by workspaces.'),
    ('notes', 'Assimilis Notes', None, 'area', None, None, 'Your notes, offline on every device.'),
    ('notes:server', 'Notes app', 'notes', 'service', 'assimilis-notes.service', 'http://127.0.0.1:8797/assimilis/notes/.ping', 'Assimilis Notes (SilverBullet) on your vault.', '/assimilis/notes/'),
    ('notes:sync', 'Notes sync', 'notes', 'service', 'assimilis-notes-sync.service', 'http://127.0.0.1:8384/rest/noauth/health', 'Syncthing: keeps the vault the same on your phone and laptop.', '/assimilis/devices'),
    ('notes:directives', 'Note language', 'notes', 'timer', 'assimilis-notes-directives.timer', None, 'Every 5 minutes, applies remember(...) and due(...) written in notes.'),
    ('memory', 'Assimilis memory', None, 'area', None, None, 'What Assimilis remembers: kept facts and your notes.'),
    ('memory:facts', 'Kept facts', 'memory', 'store', None, None, 'Facts you kept, recalled with every message.'),
    ('memory:recall', 'Notes recall', 'memory', 'store', None, None, 'Passages of your notes that match a message.'),
    ('hes', 'HES', None, 'area', None, None, 'Your life System: stats, quests, calendar and money.', '/hes'),
    ('hes:data', 'HES data', 'hes', 'store', None, None, 'Your HES stats, calendar and money records.'),
    ('hes:gmail', 'Gmail spending import', 'hes', 'timer', 'assimilis-hes-gmail.timer', None, 'Reads receipts from Gmail into HES money.'),
    ('security', 'Security (Chappa)', None, 'area', None, None, 'Chappa: OSINT (God\'s Red Eye), defence (Sekki) and attack (Malgent, not made).'),
    ('security:sekki', 'Sekki checks', 'security', 'timer', 'assimilis-sekki.timer', None, 'Sekki\'s server checks at the times you set in Chappa mode; WhatsApp only for urgent findings.'),
    ('security:watch', 'Sekki sensors', 'security', 'timer', 'assimilis-sekki-watch.timer', None, 'Enabled SSH, web and certificate observations between scheduled checks; no autonomous fixes.'),
    ('security:cases', 'Sekki cases', 'security', 'store', None, None, 'Stored security findings, investigations and approval records; file presence is not a complete engine health check.'),
]

# Flows verified in the code: from, to, kind, what travels
FLOWS = [
    ('front:nginx', 'front:gate', 'calls', 'Is this person signed in?'),
    ('front:nginx', 'workspace:webui', 'calls', 'Your app pages and chat'),
    ('front:nginx', 'notes:server', 'calls', 'Notes pages and saves'),
    ('front:nginx', 'accounts:service', 'calls', 'Sign-in, accounts and HES pages'),
    ('workspace:webui', 'memory:facts', 'data', 'Kept facts recalled with each message'),
    ('workspace:webui', 'memory:recall', 'data', 'Matching notes recalled into the chat'),
    ('agent:gateway', 'memory:facts', 'data', 'Kept facts recalled with each message'),
    ('notes:server', 'memory:recall', 'data', 'Your notes, as you edit them'),
    ('notes:sync', 'notes:server', 'data', 'Edits from your phone and laptop'),
    ('notes:directives', 'memory:facts', 'data', 'remember(...) from your notes'),
    ('notes:directives', 'agent:bridge', 'data', 'due(...) reminders for the HES calendar'),
    ('agent:bridge', 'wahgwan:link', 'calls', 'Messages your agent sends on WhatsApp'),
    ('agent:bridge', 'hes:data', 'data', 'HES updates from your agent'),
    ('wahgwan:link', 'memory:facts', 'data', 'Workspace memory it holds'),
    ('wahgwan:speech', 'wahgwan:link', 'data', 'Voice notes as text'),
    ('wahgwan:clients', 'wahgwan:workers', 'calls', 'Starts each client\'s agent'),
    ('hes:gmail', 'hes:data', 'data', 'Spending found in Gmail'),
    ('accounts:service', 'hes:data', 'data', 'HES pages read and write it'),
    ('security:sekki', 'security:cases', 'data', 'Scheduled audit findings and triage records'),
    ('security:watch', 'security:cases', 'data', 'Enabled sensor observations and source-health records'),
    ('workspace:webui', 'security:cases', 'calls', 'Owner case view and explicitly approved decisions'),
]

HES_DIR = Path('/var/lib/assimilis-controlplane/hes')
SEKKI_DB = Path('/var/lib/assimilis-sekki/sekki.sqlite')
NOTES_INDEX = Path(os.environ.get('ASSIMILIS_NOTES_INDEX') or Path.home() / '.hermes' / 'cache' / 'assimilis-notes-index.json')
DIRECTIVES_STATE = Path('/var/lib/assimilis-notes/directives-applied.json')
MEMORY_SOCKET = Path('/run/assimilis-wahgwan-link/memory.sock')

_lock = threading.Lock()
_cpu = {}                                   # unit -> (monotonic seconds, CPU nanoseconds)
_states = {}                                # node id -> last state, for the activity feed
_events = collections.deque(maxlen=30)      # {at, id, label, from, to}


def _systemctl_show(units):
    props = 'Id,LoadState,Description,ActiveState,SubState,Result,NRestarts,CPUUsageNSec,MemoryCurrent,ActiveEnterTimestamp,LastTriggerUSec,NextElapseUSecRealtime,UnitFileState'
    try:
        out = subprocess.run(['systemctl', 'show', '--no-pager', '-p', props, '--', *units], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return {}
    found, cur = {}, {}
    for line in out.splitlines() + ['']:
        if not line.strip():
            if cur.get('Id'):
                found[cur['Id']] = cur
            cur = {}
            continue
        key, _, value = line.partition('=')
        cur[key] = value
    return found


def _workers():
    try:
        out = subprocess.run(['systemctl', 'list-units', '--no-legend', '--plain', '--all', 'assimilis-native-nw-*.service'],
                             capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    return [line.split()[0] for line in out.splitlines() if line.strip()]


def _answers(url):
    """Whether something answers on this loopback URL (any HTTP status counts: it is alive)."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method='GET'), timeout=2):
            return True
    except urllib.error.HTTPError:
        return True
    except (urllib.error.URLError, OSError, ValueError):
        return False


def _ago(seconds):
    if seconds is None:
        return 'not reported'
    seconds = max(0, int(seconds))
    if seconds < 60:
        return '%d s ago' % seconds
    if seconds < 3600:
        return '%d min ago' % (seconds // 60)
    if seconds < 86400:
        return '%d h ago' % (seconds // 3600)
    return '%d days ago' % (seconds // 86400)


def _newest_mtime(path, depth=2):
    newest = None
    try:
        stack = [(Path(path), 0)]
        while stack:
            p, d = stack.pop()
            st = p.stat()
            newest = max(newest or 0, st.st_mtime)
            if p.is_dir() and d < depth:
                stack.extend((c, d + 1) for c in list(p.iterdir())[:500])
    except OSError:
        pass
    return newest


def _cpu_rates(info, now):
    """Share of one core each unit used since the last look (None the first time it is seen)."""
    rates = {}
    with _lock:
        for unit, props in info.items():
            try:
                ns = int(props.get('CPUUsageNSec') or '')
            except ValueError:
                continue
            last = _cpu.get(unit)
            _cpu[unit] = (now, ns)
            if last and now > last[0]:
                rates[unit] = min(float(os.cpu_count() or 1), max(0.0, (ns - last[1]) / 1e9 / (now - last[0])))
    return rates


def _unit_node(props, rate, answers):
    active, sub, result = props.get('ActiveState'), props.get('SubState'), props.get('Result')
    details = {'Unit': props.get('Id', ''), 'State': '%s (%s)' % (active, sub)}
    if props.get('NRestarts') not in (None, '', '0'):
        details['Restarts'] = props['NRestarts']
    if props.get('MemoryCurrent', '').isdigit():
        details['Memory'] = '%d MB' % (int(props['MemoryCurrent']) // 1048576)
    if rate is not None:
        details['CPU now'] = '%d%% of a core' % round(rate * 100)
    if active == 'failed':
        return 'down', 'Stopped: it failed (%s)' % (result or 'error'), details
    if props.get('LoadState') == 'not-found':
        return 'off', 'Not set up on this server', details
    if active in ('activating', 'reloading', 'deactivating'):
        return 'active', 'Starting or restarting', details
    if active != 'active':
        return 'down', 'Not running', details
    if answers is False:
        return 'warning', 'Running, but not answering', details
    if rate is not None and rate >= BUSY:
        return 'active', 'Busy now (%d%% CPU)' % round(rate * 100), details
    return 'ok', 'Running, quiet', details


def _timer_node(props, service_props):
    details = {'Timer': props.get('Id', '')}
    last, nxt = props.get('LastTriggerUSec', ''), props.get('NextElapseUSecRealtime', '')
    if last and last != 'n/a':
        details['Last run'] = last
    if nxt and nxt != 'n/a':
        details['Next run'] = nxt
    result = (service_props or {}).get('Result')
    if result:
        details['Last result'] = result
    if props.get('LoadState') == 'not-found' or not props.get('ActiveState'):
        return 'off', 'Not set up on this server', details
    if (service_props or {}).get('ActiveState') == 'activating':
        return 'active', 'Running now', details
    if props.get('ActiveState') != 'active':
        return 'down', 'Timer stopped', details
    if result and result != 'success':
        return 'warning', 'Last run did not finish cleanly (%s)' % result, details
    return 'idle', 'Waiting · next run %s' % (nxt.split(' ', 1)[-1] if nxt and nxt != 'n/a' else 'not reported'), details


def _timer_service(timer):
    """The service a timer starts. Sekki's three timers start one templated service (assimilis-sekki@<run>)."""
    if timer == 'assimilis-sekki-watch.timer':
        return 'assimilis-sekki-watch.service'
    if timer == 'assimilis-sekki.timer':
        return 'assimilis-sekki@scheduled.service'
    if timer.startswith('assimilis-sekki-') and timer.endswith('.timer'):
        return 'assimilis-sekki@' + timer[len('assimilis-sekki-'):-len('.timer')] + '.service'
    return timer[:-len('.timer')] + '.service' if timer.endswith('.timer') else timer


def build(streams=0, devices_status=None, now=None):
    """The whole map as JSON-ready data. streams: chats being answered now; devices_status: assimilis_devices.status()."""
    wall = time.time() if now is None else now
    mono = time.monotonic()
    units = sorted({p[4] for p in PARTS if p[4] and '*' not in p[4]})
    services_of_timers = [_timer_service(u) for u in units if u.endswith('.timer')]
    workers = _workers()
    info = _systemctl_show(units + services_of_timers + workers)
    if info and not _cpu:  # the first look: take a second sample so "working now" is real from the start
        _cpu_rates(info, mono)
        time.sleep(0.4)
        mono = time.monotonic()
        info = _systemctl_show(units + services_of_timers + workers)
    rates = _cpu_rates(info, mono)

    nodes, edges = {}, []

    def add(n):
        nodes[n['id']] = {**dict(details={}, summary='', doing='', state='unknown', parent=None, href=None), **n}
        return nodes[n['id']]

    add(dict(id='assimilis', label='Assimilis', layer=0, kind='core', summary='This server: every part of Assimilis and what flows between them.'))
    for part in PARTS:
        pid, label, area, kind, unit, health, summary = part[:7]
        href = part[7] if len(part) > 7 else None
        n = add(dict(id=pid, label=label, layer=1 if area is None else 2, parent=area or 'assimilis', kind=kind, summary=summary, href=href))
        if kind == 'service' and unit:
            props = info.get(unit)
            if not props:
                n['state'], n['doing'] = 'unknown', 'Not reported (systemd did not answer)'
                continue
            answers = _answers(health) if health and props.get('ActiveState') == 'active' else None
            n['state'], n['doing'], n['details'] = _unit_node(props, rates.get(unit), answers)
            if health:
                n['details']['Answers'] = 'yes' if answers else ('no' if answers is False else 'not checked')
        elif kind == 'timer' and unit:
            props = info.get(unit)
            service = _timer_service(unit)
            if props:
                n['state'], n['doing'], n['details'] = _timer_node(props, info.get(service))
            else:
                n['state'], n['doing'] = 'off', 'Not set up on this server'
        elif kind == 'group':
            running = [w for w in workers if (info.get(w) or {}).get('ActiveState') == 'active']
            failed = [w for w in workers if (info.get(w) or {}).get('ActiveState') == 'failed']
            busy = [w for w in running if (rates.get(w) or 0) >= BUSY]
            n['details'] = {'Running': str(len(running)), 'Failed': str(len(failed)), 'Busy now': str(len(busy))}
            if not workers:
                n['state'], n['doing'] = 'idle', 'No client workers running'
            elif failed:
                n['state'], n['doing'] = 'warning', '%d of %d failed' % (len(failed), len(workers))
            elif busy:
                n['state'], n['doing'] = 'active', '%d of %d busy now' % (len(busy), len(running))
            else:
                n['state'], n['doing'] = 'ok', '%d running, quiet' % len(running)

    # The owner chat: answering right now is the clearest "working" there is.
    web = nodes['workspace:webui']
    web['details']['Chats being answered'] = str(streams)
    if streams and web['state'] in ('ok', 'active'):
        web['state'], web['doing'] = 'active', 'Answering %d chat%s now' % (streams, '' if streams == 1 else 's')

    # Stores: judged by when they last changed, and whether what serves them is up.
    link_up = nodes['wahgwan:link']['state'] in ('ok', 'active')
    facts = nodes['memory:facts']
    if MEMORY_SOCKET.exists() and link_up:
        facts['state'], facts['doing'] = 'ok', 'Ready (served by the Wha Gwan link engine)'
    elif MEMORY_SOCKET.exists() or link_up:
        facts['state'], facts['doing'] = 'warning', 'The memory socket or its engine is missing'
    else:
        facts['state'], facts['doing'] = 'down', 'Not available: the link engine is down'
    for nid, path, words in (('memory:recall', NOTES_INDEX, 'Notes index refreshed'), ('hes:data', HES_DIR, 'Last change'), ('security:cases', SEKKI_DB, 'Case database file last modified')):
        n = nodes[nid]
        t = _newest_mtime(path) if path.exists() else None
        if t is None:
            n['state'], n['doing'] = 'unknown', 'Not reported (nothing found at %s)' % path.name
            continue
        age = wall - t
        n['details'][words] = _ago(age)
        if age <= RECENT:
            n['state'], n['doing'] = 'active', '%s %s' % (words, _ago(age))
        else:
            n['state'], n['doing'] = 'ok', '%s %s' % (words, _ago(age))
    directives = nodes['notes:directives']
    if DIRECTIVES_STATE.exists():
        directives['details']['Last applied'] = _ago(wall - DIRECTIVES_STATE.stat().st_mtime)

    # Phones and laptops: from Syncthing's own status, read-only.
    sync = nodes['notes:sync']
    if devices_status and devices_status.get('available'):
        syncing = 0
        for d in devices_status.get('devices') or []:
            did = 'notes:device:' + d['id'][:7]
            if not d.get('connected'):
                state, doing = 'idle', 'Offline'
            elif d.get('folder') == 'notSharing':
                state, doing = 'warning', 'Connected, but it has not accepted the notes folder'
            elif d.get('completion', 0) >= 100:
                state, doing = 'ok', 'Connected · up to date'
            else:
                state, doing = 'active', 'Getting your notes (%d%%)' % d.get('completion', 0)
                syncing += 1
            add(dict(id=did, label=d.get('name') or 'device', layer=3, parent='notes:sync', kind='device', state=state, doing=doing,
                     summary='A phone or laptop with your notes.', details={'Device': d['id'][:7] + '…', 'Synced': '%d%%' % d.get('completion', 0)}))
            edges.append(dict(from_='notes:sync', to=did, kind='data', label='Your notes, both ways' if devices_status.get('two_way') else 'Your notes, from the server'))
        sync['details']['Mode'] = 'two-way' if devices_status.get('two_way') else 'send only (until protection settles)'
        sync['details']['Devices'] = str(len(devices_status.get('devices') or []))
        if syncing and sync['state'] in ('ok', 'active'):
            sync['state'], sync['doing'] = 'active', 'Syncing %d device%s now' % (syncing, '' if syncing == 1 else 's')
        if devices_status.get('warning'):
            sync['state'], sync['doing'] = 'warning', devices_status['warning']
    elif sync['state'] in ('ok', 'active'):
        sync['details']['Devices'] = 'not reported'

    # Areas take the most telling state of their parts.
    rank = dict(down=6, warning=5, active=4, ok=3, idle=2, unknown=1, off=0)
    for area in [p for p in nodes.values() if p['layer'] == 1]:
        kids = [n for n in nodes.values() if n['parent'] == area['id']]
        reported = [k for k in kids if k['state'] not in ('unknown', 'off')]
        if not reported:
            area['state'], area['doing'] = 'unknown', 'Not reported'
            continue
        worst = max(reported, key=lambda k: rank[k['state']])
        area['state'] = worst['state'] if worst['state'] in ('down', 'warning') else ('active' if any(k['state'] == 'active' for k in reported) else 'ok')
        busy = [k['label'] for k in reported if k['state'] == 'active']
        bad = [k['label'] for k in reported if k['state'] in ('down', 'warning')]
        area['doing'] = ('Needs attention: ' + ', '.join(bad)) if bad else ('Working: ' + ', '.join(busy)) if busy else 'All quiet'
        area['details'] = {'Parts': str(len(kids)), 'Working now': str(len(busy)), 'Needs attention': str(len(bad))}

    for n in list(nodes.values()):
        if n['parent']:
            edges.append(dict(from_=n['parent'], to=n['id'], kind='contains', label='Part of ' + nodes[n['parent']]['label']))
    for a, b, kind, label in FLOWS:
        edges.append(dict(from_=a, to=b, kind=kind, label=label))

    out_edges = []
    for e in edges:
        a, b = nodes.get(e['from_']), nodes.get(e['to'])
        if not a or not b:
            continue
        if e['kind'] == 'contains':
            state = 'ok'
        elif 'down' in (a['state'], b['state']):
            state = 'down'
        elif a['state'] == 'active' and b['state'] in ('ok', 'active', 'idle'):
            state = 'active'
        elif 'unknown' in (a['state'], b['state']) or 'off' in (a['state'], b['state']):
            state = 'unknown'
        elif 'warning' in (a['state'], b['state']):
            state = 'warning'
        else:
            state = 'ok'
        out_edges.append(dict(id='%s:%s>%s' % (e['kind'], e['from_'], e['to']), **{'from': e['from_']}, to=e['to'], kind=e['kind'],
                              label=e['label'], state=state, metrics={}, source='live map'))

    parts = [n for n in nodes.values() if n['layer'] >= 2]
    reported = [n for n in parts if n['state'] not in ('unknown', 'off')]
    healthy = [n for n in reported if n['state'] in ('ok', 'active', 'idle')]
    working = [n for n in parts if n['state'] == 'active']
    attention = [n for n in parts if n['state'] in ('down', 'warning')]
    core = nodes['assimilis']
    core['state'] = 'down' if any(n['state'] == 'down' for n in parts) else 'warning' if attention else 'active' if working else 'ok'
    core['doing'] = ('Needs attention: ' + ', '.join(n['label'] for n in attention[:3])) if attention else \
        ('Working: ' + ', '.join(n['label'] for n in working[:3])) if working else 'All quiet'
    devices = [n for n in parts if n['kind'] == 'device']

    with _lock:
        for n in nodes.values():
            before = _states.get(n['id'])
            if before and before != n['state']:
                _events.appendleft(dict(at=wall, id=n['id'], label=n['label'], **{'from': before}, to=n['state']))
            _states[n['id']] = n['state']
        recent = list(_events)

    return dict(
        generated=wall,
        nodes=list(nodes.values()),
        edges=out_edges,
        mood=dict(alarm=core['state'] == 'down', attention=bool(attention), working=bool(working)),
        hud=dict(reported=len(reported), healthy=len(healthy), working=len(working), attention=len(attention), chats=streams,
                 devices=len(devices), devices_ready=sum(1 for d in devices if d['state'] == 'ok')),
        recent=recent,
    )
