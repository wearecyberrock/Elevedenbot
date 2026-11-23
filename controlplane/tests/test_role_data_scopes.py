"""DAOP phase 1, data scopes: the rule, what the ledger gives each member, and the broker's answer to a worker.

The member's own World server enforces the scopes (webui/api/role_scopes.py); webui/tests/test_role_data_scopes.py
joins the two halves end to end.
"""
import http.client
import json
import os
import socket
import socketserver
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import role_policy  # noqa: E402
from business import BusinessService  # noqa: E402
from shared_ledger import Ledger  # noqa: E402
from shared_models_service import Handler  # noqa: E402
from storage import Store  # noqa: E402

PASSWORD = 'Disposable-business-password-123'
NOTHING = {'memory': [], 'files': [], 'connections': []}


class Broker(socketserver.ThreadingMixIn, socketserver.UnixStreamServer):
    """The broker's worker socket for one account, without the Linux-only owner check."""
    daemon_threads = True


class UnixConnection(http.client.HTTPConnection):
    def __init__(self, path):
        super().__init__('assimilis-shared.invalid', timeout=5)
        self.path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.connect(self.path)


class ScopeRuleTests(unittest.TestCase):
    def test_the_rule(self):
        pol = role_policy.normalize('staff', {'scopes': {'memory': ['own', 'team/*', 'mpu-sales'], 'files': ['*']}})
        allow = role_policy.scope_allows
        self.assertTrue(allow(None, 'memory', 'anything'))                 # no role policy: today's access
        self.assertTrue(allow(pol, 'memory', 'mpu-sales'))                 # an exact id
        self.assertTrue(allow(pol, 'memory', 'team/notes'))                # a prefix
        self.assertFalse(allow(pol, 'memory', 'teamwork'))                 # a prefix ends at its slash
        with self.assertRaises(ValueError):                                # and "shared-*" is not a rule at all
            role_policy.normalize('staff', {'scopes': {'memory': ['shared-*']}})
        self.assertFalse(allow(pol, 'memory', 'mpu-hr'))
        self.assertTrue(allow(pol, 'memory', 'mpu-hr', own=True))          # "own": what belongs to the member
        self.assertFalse(allow(pol, 'memory', 'own'))                      # "own" is never a store's name
        self.assertTrue(allow(pol, 'files', '/anything'))                  # "*"
        self.assertFalse(allow(pol, 'connections', 'gmail', own=True))     # staff: no connections
        self.assertFalse(allow(pol, 'email', 'x'))                         # an unknown kind
        self.assertFalse(allow(role_policy.CLOSED, 'memory', 'x', own=True))
        guest = role_policy.normalize('guest')
        self.assertFalse(any(allow(guest, k, 'x', own=True) for k in role_policy.SCOPE_KEYS))



class LedgerAndBrokerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.s = Store(root / 'accounts', 'SHAKIRCREATOR')
        self.creator = self.s.developer()
        self.b = BusinessService(self.s, self.s.root / 'business')
        inv = self.s.issue_invite(self.creator, 'client', 'shop-a')
        self.alice = self.s.redeem_invite(inv['token'], 'alice', PASSWORD)
        self.call('positions/Seller', {'access': {}, 'tier': 'staff'})
        self.call('positions/Sales desk', {'access': {}, 'tier': 'staff', 'role': {'scopes': {'memory': ['mpu-sales']}}})
        self.call('positions/Visitor', {'access': {}, 'tier': 'guest'})
        self.call('positions/Cashier', {'access': {'sales': 'add'}})                       # made before roles
        self.bob, self.dee, self.gus, self.lee = (self.staff(n, p) for n, p in (
            ('bob', 'Seller'), ('dee', 'Sales desk'), ('gus', 'Visitor'), ('lee', 'Cashier')))
        self.l = Ledger(root / 'ledger.db', self.s.db_path)

    def call(self, resource, body):
        return self.b.response(self.alice, 'POST', resource, {}, body)

    def staff(self, username, position):
        return self.s.redeem_invite(self.call('invite', {'position': position})[1]['invite']['token'], username, PASSWORD)

    def ask(self, who, path='/v1/role'):
        """GET on the worker socket of `who`'s own World server, as serve_workers makes it."""
        sock = str(Path(self.tmp.name) / 'm.sock')
        Path(sock).unlink(missing_ok=True)
        server = Broker(sock, Handler)
        server.ledger, server.principal = self.l, who['id']
        server.engine = server.subscriptions = None                                # no model call is made here
        threading.Thread(target=server.serve_forever, daemon=True).start()
        conn = UnixConnection(sock)
        try:
            conn.request('GET', path)
            res = conn.getresponse()
            return res.status, json.loads(res.read())
        finally:
            conn.close()
            server.shutdown()
            server.server_close()

    def test_the_ledger_gives_each_member_their_roles_scopes(self):
        self.assertIsNone(self.l.data_scopes(self.alice['id']))                 # the owner
        self.assertIsNone(self.l.data_scopes(self.creator['id']))
        self.assertIsNone(self.l.data_scopes(self.lee['id']))                   # a position without a tier
        self.assertEqual(self.l.data_scopes(self.bob['id']), {'tier': 'staff', 'closed': False,
                         'scopes': {'memory': ['own'], 'files': ['own'], 'connections': []}})
        self.assertEqual(self.l.data_scopes(self.dee['id'])['scopes']['memory'], ['mpu-sales'])
        self.assertEqual(self.l.data_scopes(self.gus['id'])['scopes'], {'memory': [], 'files': [], 'connections': []})
        (self.s.root / 'business' / 'shop-a' / 'team.json').write_text('{not json', encoding='utf-8')
        self.assertEqual(self.l.data_scopes(self.bob['id']), {'tier': 'guest', 'closed': True,
                         'scopes': {'memory': [], 'files': [], 'connections': []}})   # unreadable: closed, never open

    def test_the_broker_tells_a_worker_its_own_accounts_scopes(self):
        self.assertFalse(self.l.status(self.dee['id'])['granted'])              # never unlocked shared models
        self.assertEqual(self.ask(self.dee), (200, {'role': {'tier': 'staff', 'closed': False,
                         'scopes': {'memory': ['mpu-sales'], 'files': ['own'], 'connections': []}}}))
        self.assertEqual(self.ask(self.alice), (200, {'role': None}))           # the owner: no role policy
        self.assertEqual(self.ask(self.gus)[1]['role']['scopes'], NOTHING)
        self.assertEqual(self.ask(self.dee, '/v1/models')[0], 403)              # models still need an unlock


if __name__ == '__main__':
    unittest.main()
