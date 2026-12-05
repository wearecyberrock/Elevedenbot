"""DAOP phase 5, slice 1: who may use each plugin object, decided on the server.

The owner picks the tiers for each plugin (admins only until then). A member is told only the plugins their tier may
use; a member with no position, or a role that can't be read, gets none. Strix is the owner's alone. Changes are
audited and only the owner makes them.

Slice 2, the plugin gate: nginx asks GET business/plugins/<id>/access before it lets anyone reach a plugin's own GUI.
200 means this person may use it; anything else is a refusal (403, so nginx refuses rather than fails).
"""
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import business  # noqa: E402
from business import BusinessService  # noqa: E402
from storage import Store  # noqa: E402

PASSWORD = 'Disposable-business-password-123'
# The rules are tested on a fixed catalog of their own: the shipped one changes as plugins come and go.
CATALOG = {'version': 1, 'plugins': [
    {'id': 'appflowy', 'name': 'AppFlowy'}, {'id': 'calcom', 'name': 'Cal.com'},
    {'id': 'strix', 'name': 'Strix', 'owner_only': True}, {'id': 'roamies', 'name': 'Roamies'}]}
IDS = [p['id'] for p in CATALOG['plugins']]


class PluginAccessTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        catalog = Path(self.tmp.name) / 'assimilis-plugins.json'
        catalog.write_text(json.dumps(CATALOG), encoding='utf-8')
        old_catalog, business.PLUGIN_CATALOG = business.PLUGIN_CATALOG, catalog
        self.addCleanup(setattr, business, 'PLUGIN_CATALOG', old_catalog)
        self.s = Store(Path(self.tmp.name) / 'accounts', 'SHAKIRCREATOR')
        self.creator = self.s.developer()
        self.b = BusinessService(self.s, self.s.root / 'business')
        self.alice = self.owner('alice', 'shop-a')
        self.call(self.alice, 'POST', 'positions/Ops lead', {'access': {'*': 'read'}, 'tier': 'admin'})
        self.call(self.alice, 'POST', 'positions/Seller', {'access': {}, 'tier': 'staff'})
        self.call(self.alice, 'POST', 'positions/Cashier', {'access': {'sales': 'add'}})     # made before tiers
        self.ada = self.staff(self.alice, 'ada', 'Ops lead')
        self.bob = self.staff(self.alice, 'bob', 'Seller')
        self.lee = self.staff(self.alice, 'lee', 'Cashier')

    def owner(self, username, biz):
        inv = self.s.issue_invite(self.creator, 'client', biz)
        return self.s.redeem_invite(inv['token'], username, PASSWORD)

    def staff(self, owner, username, position):
        inv = self.call(owner, 'POST', 'invite', {'position': position})[1]['invite']
        return self.s.redeem_invite(inv['token'], username, PASSWORD)

    def call(self, actor, method, resource, body=None):
        return self.b.response(actor, method, resource, {}, body or {})

    def mine(self, who):
        return self.call(who, 'GET', 'plugins')[1]['mine']

    def test_admins_get_plugins_until_the_owner_says_otherwise(self):
        owner = self.call(self.alice, 'GET', 'plugins')[1]
        self.assertEqual(owner['mine'], IDS)
        self.assertEqual(owner['allow']['appflowy'], ['admin'])
        self.assertEqual(owner['allow']['strix'], [])                     # the owner's alone
        self.assertEqual(self.mine(self.ada), [i for i in IDS if i != 'strix'])
        self.assertIn('allow', self.call(self.ada, 'GET', 'plugins')[1])  # admins see who may use what
        self.assertEqual(self.mine(self.bob), [])
        self.assertNotIn('allow', self.call(self.bob, 'GET', 'plugins')[1])

    def test_the_owner_opens_a_plugin_to_staff_and_it_is_audited(self):
        status, out = self.call(self.alice, 'POST', 'plugins/calcom', {'allow': ['staff', 'admin', 'staff']})
        self.assertEqual((status, out), (200, {'id': 'calcom', 'allow': ['admin', 'staff']}))
        self.assertEqual(self.mine(self.bob), ['calcom'])
        self.assertEqual(self.mine(self.lee), ['calcom'])                 # a position from before tiers counts as staff
        self.call(self.alice, 'POST', 'plugins/appflowy', {'allow': []})
        self.assertNotIn('appflowy', self.mine(self.ada))                 # now only the owner
        audit = self.call(self.alice, 'GET', 'audit')[1]['entries']
        self.assertEqual([(e['event'], e['target']) for e in audit[:2]],
                         [('plugin.allow', 'appflowy: owner only'), ('plugin.allow', 'calcom: admin, staff')])

    def test_only_the_owner_changes_it_and_bad_requests_are_refused(self):
        with self.assertRaises(PermissionError):
            self.call(self.ada, 'POST', 'plugins/calcom', {'allow': ['staff']})
        for pid, body in (('strix', {'allow': ['admin']}), ('nope', {'allow': []}), ('../x', {'allow': []}),
                          ('calcom', {'allow': ['owner']}), ('calcom', {'allow': 'staff'}), ('calcom', {})):
            self.assertIn(self.call(self.alice, 'POST', 'plugins/' + pid, body)[0], (400, 404), (pid, body))
        self.assertEqual(self.call(self.alice, 'POST', 'plugins/strix', {'allow': []})[0], 200)

    def test_no_position_or_an_unreadable_role_gets_nothing(self):
        self.call(self.alice, 'POST', 'plugins/calcom', {'allow': ['staff', 'admin', 'manager', 'guest']})
        self.call(self.alice, 'DELETE', 'positions/Seller')
        self.assertEqual(self.mine(self.bob), [])
        team = self.b._dir('shop-a') / 'team.json'
        data = json.loads(team.read_text(encoding='utf-8'))
        data['positions']['Ops lead']['role'] = {'tier': 'emperor'}            # broken: closed, never more
        team.write_text(json.dumps(data), encoding='utf-8')
        self.assertEqual(self.mine(self.ada), [])

    def access(self, who, pid):
        return self.call(who, 'GET', f'plugins/{pid}/access')

    def test_the_gate_lets_through_only_who_may_use_the_plugin(self):
        self.assertEqual(self.access(self.alice, 'strix'), (200, {'id': 'strix', 'allowed': True}))   # the owner: all
        self.assertEqual(self.access(self.ada, 'calcom')[0], 200)                                     # admins by default
        for who, pid in ((self.ada, 'strix'), (self.bob, 'calcom'), (self.lee, 'roamies'),
                         (self.alice, 'nope'), (self.alice, 'Calcom'), (self.alice, 'x')):
            self.assertEqual(self.access(who, pid), (403, {'error': 'not_allowed'}), pid)
        self.call(self.alice, 'POST', 'plugins/calcom', {'allow': ['staff']})
        self.assertEqual(self.access(self.bob, 'calcom')[0], 200)
        self.assertEqual(self.access(self.ada, 'calcom')[0], 403)                                     # admin untoggled
        self.assertEqual(self.call(self.bob, 'POST', 'plugins/calcom/access')[0], 404)                # a question only
        with self.assertRaises(PermissionError):                                                      # no business: 403
            self.access({'id': 'nobody'}, 'calcom')

    def test_the_gate_over_http_sends_strangers_to_sign_in(self):
        from api import Application
        app = Application(self.s, origin='https://fixture.invalid', business=self.b)

        def get(path, user=None):
            cookie = 'assimilis_session=' + self.s.session(user['id']) if user else ''
            env = {'REQUEST_METHOD': 'GET', 'PATH_INFO': path, 'HTTP_HOST': 'fixture.invalid', 'HTTP_COOKIE': cookie,
                   'CONTENT_LENGTH': '0', 'wsgi.input': io.BytesIO(b'')}      # as nginx asks: no Origin, no body
            status = []
            json.loads(b''.join(app(env, lambda s, h: status.append(int(s.split()[0])))))
            return status[0]
        path = '/v1/business/plugins/calcom/access'
        self.assertEqual(get(path), 401)                                      # nginx: error_page 401 -> sign in
        self.assertEqual(get(path, self.bob), 403)
        self.assertEqual(get(path, self.ada), 200)
        self.assertEqual(get('/v1/business/plugins/strix/access', self.alice), 200)

    def test_a_missing_catalog_gives_nobody_a_plugin(self):
        old = business.PLUGIN_CATALOG
        business.PLUGIN_CATALOG = Path(self.tmp.name) / 'missing.json'
        try:
            self.assertEqual(self.mine(self.alice), [])
            self.assertEqual(self.access(self.alice, 'calcom')[0], 403)
            self.assertEqual(self.call(self.alice, 'POST', 'plugins/calcom', {'allow': []})[0], 400)
        finally:
            business.PLUGIN_CATALOG = old


if __name__ == '__main__':
    unittest.main()


class ShippedCatalogTests(unittest.TestCase):
    def test_the_shipped_catalog_reads_and_its_ids_are_unique_and_path_safe(self):
        ids = [p['id'] for p in json.loads(business.PLUGIN_CATALOG.read_text(encoding='utf-8'))['plugins']]
        self.assertTrue(ids)
        self.assertEqual(len(ids), len(set(ids)))
        for pid in ids:
            self.assertRegex(pid, r'^[a-z0-9][a-z0-9-]*$')

