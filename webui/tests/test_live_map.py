"""The live system map: states come only from what systemd, health checks, Syncthing and the app report."""
from api import live_map


def unit(state='active', sub='running', cpu=0, **extra):
    return {'LoadState': 'loaded', 'Description': 'x', 'ActiveState': state, 'SubState': sub, 'Result': 'success',
            'NRestarts': '0', 'CPUUsageNSec': str(cpu), 'MemoryCurrent': str(50 * 1048576), **extra}


def fake_world(monkeypatch, tmp_path, overrides=None, cpu_after=None, answers=True, workers=('assimilis-native-nw-a.service',)):
    base = {p[4]: unit() for p in live_map.PARTS if p[4] and '*' not in p[4]}
    for name in list(base):
        if name.endswith('.timer'):
            base[name] = unit(sub='waiting', NextElapseUSecRealtime='Tue 2026-11-03 17:00:00 UTC')
            base[live_map._timer_service(name)] = unit(state='inactive', sub='dead')
    for w in workers:
        base[w] = unit()
    base.update(overrides or {})
    looks = []

    def show(units):
        looks.append(1)
        out = {u: dict(base[u], Id=u) for u in units if u in base}
        if cpu_after and len(looks) > 1:
            for u, ns in cpu_after.items():
                out[u] = dict(out[u], CPUUsageNSec=str(ns))
        return out
    monkeypatch.setattr(live_map, '_systemctl_show', show)
    monkeypatch.setattr(live_map, '_workers', lambda: list(workers))
    monkeypatch.setattr(live_map, '_answers', lambda url: answers)
    monkeypatch.setattr(live_map, 'HES_DIR', tmp_path / 'hes')
    monkeypatch.setattr(live_map, 'SEKKI_DB', tmp_path / 'sekki.sqlite')
    monkeypatch.setattr(live_map, 'NOTES_INDEX', tmp_path / 'index.json')
    monkeypatch.setattr(live_map, 'DIRECTIVES_STATE', tmp_path / 'applied.json')
    monkeypatch.setattr(live_map, 'MEMORY_SOCKET', tmp_path / 'memory.sock')
    (tmp_path / 'memory.sock').touch()
    monkeypatch.setattr(live_map.time, 'sleep', lambda s: None)
    live_map._cpu.clear()
    live_map._states.clear()
    live_map._events.clear()


def by_id(data):
    return {n['id']: n for n in data['nodes']}


def test_chappa_has_real_security_flow_edges_without_invented_store_health(monkeypatch, tmp_path):
    fake_world(monkeypatch, tmp_path)
    monkeypatch.setattr(live_map, 'SEKKI_DB', tmp_path/'absent.sqlite', raising=False)
    data = live_map.build()
    nodes = by_id(data)
    assert nodes['security:cases']['state'] == 'unknown'
    assert nodes['security:watch']['parent'] == 'security'
    assert live_map._timer_service('assimilis-sekki-watch.timer') == 'assimilis-sekki-watch.service'
    paths = {(e['from'], e['to']) for e in data['edges']}
    assert {('security:sekki','security:cases'),('security:watch','security:cases'),('workspace:webui','security:cases')} <= paths


def test_a_quiet_healthy_server(monkeypatch, tmp_path):
    fake_world(monkeypatch, tmp_path)
    data = live_map.build(streams=0)
    nodes = by_id(data)
    assert nodes['assimilis']['state'] == 'ok' and nodes['assimilis']['doing'] == 'All quiet'
    assert nodes['front:nginx']['state'] == 'ok' and nodes['front:nginx']['doing'] == 'Running, quiet'
    assert nodes['security:sekki']['state'] == 'idle' and '17:00' in nodes['security:sekki']['doing']
    assert nodes['security:sekki']['parent'] == 'security', 'Sekki checks sit under Security (Chappa), not HES'
    assert live_map._timer_service('assimilis-sekki.timer') == 'assimilis-sekki@scheduled.service'
    assert not any(n.startswith('hes:') and 'sekki' in (nodes[n]['label'] + n).lower() for n in nodes)
    assert live_map._timer_service('assimilis-sekki-night.timer') == 'assimilis-sekki@night.service'
    assert live_map._timer_service('assimilis-hes-gmail.timer') == 'assimilis-hes-gmail.service'
    assert nodes['memory:facts']['state'] == 'ok'
    assert nodes['memory:recall']['state'] == 'unknown', 'nothing reported is unknown, never guessed'
    assert data['hud']['attention'] == 0
    assert all(e['state'] in ('ok', 'unknown', 'contains') or e['kind'] == 'contains' for e in data['edges'])


def test_busy_parts_and_answering_chats_are_working_now(monkeypatch, tmp_path):
    fake_world(monkeypatch, tmp_path, cpu_after={'assimilis-wahgwan-link.service': 400_000_000})
    data = live_map.build(streams=2)
    nodes = by_id(data)
    assert nodes['wahgwan:link']['state'] == 'active' and nodes['wahgwan:link']['doing'].startswith('Busy now')
    assert nodes['workspace:webui']['state'] == 'active' and nodes['workspace:webui']['doing'] == 'Answering 2 chats now'
    assert nodes['wahgwan']['state'] == 'active'
    flow = next(e for e in data['edges'] if e['from'] == 'wahgwan:link' and e['to'] == 'memory:facts')
    assert flow['state'] == 'active', 'a line moves when the part sending on it is working'
    assert data['hud']['working'] >= 2 and data['hud']['chats'] == 2


def test_failures_and_silence_are_shown_plainly(monkeypatch, tmp_path):
    fake_world(monkeypatch, tmp_path, overrides={
        'assimilis-notes.service': unit(state='failed', sub='failed', Result='exit-code'),
        'assimilis-notes-directives.timer': {'LoadState': 'not-found', 'ActiveState': 'inactive'},
    }, answers=False)
    data = live_map.build()
    nodes = by_id(data)
    assert nodes['notes:server']['state'] == 'down' and 'exit-code' in nodes['notes:server']['doing']
    assert nodes['notes:directives']['state'] == 'off'
    assert nodes['front:gate']['state'] == 'warning' and nodes['front:gate']['doing'] == 'Running, but not answering'
    assert nodes['assimilis']['state'] == 'down' and data['mood']['alarm']
    line = next(e for e in data['edges'] if e['from'] == 'front:nginx' and e['to'] == 'notes:server')
    assert line['state'] == 'down'


def test_devices_come_from_syncthing_without_full_ids(monkeypatch, tmp_path):
    fake_world(monkeypatch, tmp_path)
    status = dict(available=True, two_way=False, warning='', devices=[
        dict(id='ABCDEFG-HIJKLMN-OPQ', name='Phone', connected=True, completion=100, folder='idle'),
        dict(id='ZYXWVUT-SRQPONM-LKJ', name='Laptop', connected=True, completion=40, folder='idle'),
        dict(id='QQQQQQQ-RRRRRRR-SSS', name='Old tablet', connected=False, completion=0, folder='unknown')])
    data = live_map.build(devices_status=status)
    nodes = by_id(data)
    assert nodes['notes:device:ABCDEFG']['doing'] == 'Connected · up to date'
    assert nodes['notes:device:ZYXWVUT']['state'] == 'active' and '40%' in nodes['notes:device:ZYXWVUT']['doing']
    assert nodes['notes:device:QQQQQQQ']['state'] == 'idle'
    assert nodes['notes:sync']['doing'] == 'Syncing 1 device now'
    assert data['hud']['devices'] == 3 and data['hud']['devices_ready'] == 1
    assert 'HIJKLMN' not in str(data), 'full device IDs never leave the server'


def test_changes_are_kept_as_recent_activity(monkeypatch, tmp_path):
    fake_world(monkeypatch, tmp_path)
    live_map.build()
    fake_world_after = {'assimilis-speech.service': unit(state='failed', sub='failed', Result='signal')}
    show = live_map._systemctl_show
    monkeypatch.setattr(live_map, '_systemctl_show', lambda units: {**show(units), **{k: dict(v, Id=k) for k, v in fake_world_after.items()}})
    data = live_map.build()
    assert any(e['id'] == 'wahgwan:speech' and e['from'] == 'ok' and e['to'] == 'down' for e in data['recent'])
