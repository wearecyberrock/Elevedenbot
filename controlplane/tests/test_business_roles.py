"""DAOP phase 1: roles with policies, enforced by the shared-model ledger, and the business audit log.

Security first: a member's role is read on the server; a role can only narrow what the system already allows; a team
file that can't be read closes access; and positions made before roles existed keep working as they did.
"""
import calendar
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import role_policy  # noqa: E402
from business import BusinessService  # noqa: E402
from shared_ledger import Ledger  # noqa: E402
from storage import Store  # noqa: E402

PASSWORD = 'Disposable-business-password-123'
SHARE = 'Fixture-share-password'
MID_NOVEMBER = calendar.timegm((2026, 11, 10, 12, 0, 0))


class PolicyTests(unittest.TestCase):
    def test_tier_templates_fill_in_and_owner_changes_win(self):
        pol = role_policy.normalize('staff', {'models': ['openai/*', 'model-a'], 'budget': {'daily_usd': 2.5}})
        self.assertEqual(pol['tier'], 'staff')
        self.assertEqual(pol['models'], ['openai/*', 'model-a'])
        self.assertEqual(pol['budget'], {'daily_usd': 2.5, 'monthly_usd': 20, 'daily_requests': 20})
        self.assertEqual(pol['approval'], 'ask')
        self.assertEqual(role_policy.normalize('guest')['models'], [])
        self.assertEqual(set(role_policy.templates()), set(role_policy.TIERS))

    def test_bad_policies_are_refused(self):
        for tier, data in (('ceo', {}), ('staff', {'models': 'all'}), ('staff', {'models': ['bad name!']}),
                           ('staff', {'budget': {'daily_usd': -1}}), ('staff', {'budget': {'daily_usd': True}}),
                           ('staff', {'budget': {'weekly_usd': 1}}), ('staff', {'budget': {'daily_requests': 1.5}}),
                           ('staff', {'approval': 'never'}), ('staff', {'canvas': 'casino'}),
                           ('staff', {'scopes': {'email': ['*']}}), ('staff', {'superpowers': True})):
            with self.assertRaises(ValueError, msg=(tier, data)):
                role_policy.normalize(tier, data)

    def test_model_patterns(self):
        pol = role_policy.normalize('staff', {'models': ['openai/*', 'anthropic/claude-sonnet']})
        self.assertTrue(role_policy.model_allowed(pol, 'openai/gpt-5'))
        self.assertTrue(role_policy.model_allowed(pol, 'anthropic/claude-sonnet'))
        self.assertFalse(role_policy.model_allowed(pol, 'anthropic/claude-opus'))
        self.assertFalse(role_policy.model_allowed(pol, 'openaix/gpt'))
        self.assertTrue(role_policy.model_allowed(None, 'anything'))     # no role policy: the system's own limits


class RoleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.s = Store(Path(self.tmp.name) / 'accounts', 'SHAKIRCREATOR')
        self.creator = self.s.developer()
        self.b = BusinessService(self.s, self.s.root / 'business')
        self.alice = self.owner('alice', 'shop-a')
        self.carol = self.owner('carol', 'shop-b')
        self.call(self.alice, 'POST', 'positions/Seller', {'access': {}, 'tier': 'staff', 'role': {
            'models': ['model-a', 'oauth/*'], 'budget': {'daily_usd': 1, 'monthly_usd': 1.5, 'daily_requests': 1}}})
        self.call(self.alice, 'POST', 'positions/Ops lead', {'access': {'*': 'read'}, 'tier': 'admin'})
        self.call(self.alice, 'POST', 'positions/Visitor', {'access': {}, 'tier': 'guest'})
        self.call(self.alice, 'POST', 'positions/Cashier', {'access': {'sales': 'add'}})     # made before roles
        self.bob = self.staff(self.alice, 'bob', 'Seller')
        self.ada = self.staff(self.alice, 'ada', 'Ops lead')
        self.gus = self.staff(self.alice, 'gus', 'Visitor')
        self.lee = self.staff(self.alice, 'lee', 'Cashier')
        self.now = MID_NOVEMBER
        self.l = Ledger(Path(self.tmp.name) / 'ledger.db', self.s.db_path, clock=lambda: self.now)
        self.l.configure(self.creator['id'], SHARE, ['model-a', 'model-b', 'oauth/x'])
        for who in (self.bob, self.ada, self.gus, self.lee):
            self.l.unlock(who['id'], SHARE)

    def owner(self, username, business):
        inv = self.s.issue_invite(self.creator, 'client', business)
        return self.s.redeem_invite(inv['token'], username, PASSWORD)

    def staff(self, owner, username, position):
        inv = self.call(owner, 'POST', 'invite', {'position': position})[1]['invite']
        return self.s.redeem_invite(inv['token'], username, PASSWORD)

    def call(self, actor, method, resource, body=None, q=None):
        return self.b.response(actor, method, resource, q or {}, body or {})

    def test_the_ledger_enforces_a_roles_models_and_budgets(self):
        uid = self.bob['id']                     # invited onto Seller; not settled yet, still bound by it
        with self.assertRaisesRegex(PermissionError, 'role does not allow'):
            self.l.reserve(uid, 'model-b', 'r0', 100_000)
        self.l.reserve(uid, 'model-a', 'r1', 900_000)
        with self.assertRaisesRegex(PermissionError, 'daily AI budget'):
            self.l.reserve(uid, 'model-a', 'r2', 200_000)          # $1.10 today on a $1 a day role
        self.now += 86400                                          # the next day, same month
        self.l.unlock(uid, SHARE)                                  # an unlock lasts 8 hours
        with self.assertRaisesRegex(PermissionError, 'monthly AI budget'):
            self.l.reserve(uid, 'model-a', 'r3', 700_000)          # $1.60 this month on a $1.50 role
        self.l.reserve(uid, 'model-a', 'r4', 500_000)
        st = self.l.status(uid)
        self.assertEqual(st['models'], ['model-a', 'oauth/x'])     # model-b is hidden from this role
        self.assertEqual((st['role']['tier'], st['role']['month_used_micros']), ('staff', 1_400_000))
        self.l.reserve_subscription(uid, 'oauth/x', 's1')
        with self.assertRaisesRegex(PermissionError, 'request limit'):
            self.l.reserve_subscription(uid, 'oauth/x', 's2')      # one subscription request a day

    def test_guests_get_no_models_and_old_positions_keep_todays_limits(self):
        with self.assertRaisesRegex(PermissionError, 'role does not allow'):
            self.l.reserve(self.gus['id'], 'model-a', 'g1', 1)
        self.assertEqual(self.l.status(self.gus['id'])['models'], [])
        self.l.reserve(self.lee['id'], 'model-b', 'c1', 3_000_000)    # no tier: the system's $5 a day still applies
        self.assertIsNone(self.l.status(self.lee['id'])['role'])
        self.assertIsNone(self.l.status(self.alice['id'])['role'])   # owners aren't bound by a role

    def test_a_team_file_that_cant_be_read_closes_access(self):
        (self.s.root / 'business' / 'shop-a' / 'team.json').write_text('{not json')
        with self.assertRaisesRegex(PermissionError, 'role does not allow'):
            self.l.reserve(self.lee['id'], 'model-a', 'x1', 1)
        self.assertTrue(role_policy.for_user(self.s.db_path, self.s.root / 'business', self.lee['id']).get('closed'))

    def test_owner_sets_roles_and_members_see_their_own(self):
        st, roles = self.call(self.alice, 'GET', 'roles')
        self.assertEqual((st, roles['tiers']), (200, ['admin', 'manager', 'staff', 'guest']))
        st, err = self.call(self.alice, 'POST', 'positions/Boss', {'access': {}, 'tier': 'ceo'})
        self.assertEqual(st, 400)
        st, err = self.call(self.alice, 'POST', 'positions/Boss', {'access': {}, 'role': {'models': ['*']}})
        self.assertEqual(st, 400)                                     # a role needs a tier
        me = self.call(self.bob, 'GET', 'me')[1]
        self.assertEqual((me['position'], me['tier'], me['role']['budget']['daily_usd']), ('Seller', 'staff', 1))
        self.assertEqual(self.call(self.alice, 'GET', 'me')[1]['tier'], 'owner')
        with self.assertRaises(PermissionError):
            self.call(self.bob, 'POST', 'positions/Seller', {'access': {}, 'tier': 'admin'})   # no self-promotion
        people = {p['username']: p['tier'] for p in self.call(self.alice, 'GET', 'people')[1]['people']}
        self.assertEqual(people, {'alice': 'owner', 'ada': 'admin', 'bob': 'staff', 'gus': 'guest', 'lee': ''})

    def test_owner_and_admins_read_the_audit_and_nobody_else_does(self):
        self.call(self.carol, 'POST', 'positions/Helper', {'access': {}, 'tier': 'staff'})
        entries = self.call(self.alice, 'GET', 'audit')[1]['entries']
        events = [(e['username'], e['event'], e['target']) for e in entries]
        self.assertIn(('alice', 'business.position.set', 'Seller (staff)'), events)
        self.assertNotIn('Helper (staff)', [e['target'] for e in entries])     # Carol's business stays apart
        self.assertEqual(self.call(self.ada, 'GET', 'audit')[1]['business'], 'shop-a')   # admin tier may read
        self.assertEqual(len(self.call(self.ada, 'GET', 'people')[1]['people']), 5)
        for who in (self.bob, self.gus, self.lee):
            with self.assertRaises(PermissionError):
                self.call(who, 'GET', 'audit')
        with self.assertRaises(PermissionError):
            self.call(self.ada, 'POST', 'positions/Seller', {'access': {}, 'tier': 'admin'})  # admins read, owners change
        self.assertEqual(len(self.call(self.alice, 'GET', 'audit', q={'limit': ['2']})[1]['entries']), 2)

    def test_record_changes_and_agent_actions_are_audited_under_the_signed_in_person(self):
        schema = [{'key': 'name', 'label': 'Name', 'type': 'text'}, {'key': 'qty', 'label': 'Qty', 'type': 'number'}]
        self.call(self.alice, 'POST', 'records', {'op': 'create', 'collection': 'sales', 'name': 'Sales', 'schema': schema})
        st, _ = self.call(self.lee, 'POST', 'records', {'op': 'add', 'collection': 'sales', 'values': {'name': 'Tea', 'qty': 1}})
        self.assertEqual(st, 200)
        with self.assertRaises(PermissionError):                      # refused changes are not logged as changes
            self.call(self.gus, 'POST', 'records', {'op': 'add', 'collection': 'sales', 'values': {'name': 'x'}})
        self.call(self.lee, 'POST', 'records', {'op': 'get', 'collection': 'sales'})            # reads are not logged
        st, out = self.call(self.lee, 'POST', 'audit', {'event': 'agent.build', 'target': 'Stock tracker'})
        self.assertEqual((st, out), (200, {'logged': True}))
        for bad in ({'event': 'business.position.set'}, {'event': 'agent.'}, {'event': 'agent.Build!'},
                    {'event': 'agent.build', 'target': 5}, {}):
            self.assertEqual(self.call(self.lee, 'POST', 'audit', bad)[0], 400, bad)   # only agent.* events
        events = [(e['username'], e['event'], e['target']) for e in self.call(self.alice, 'GET', 'audit')[1]['entries']]
        self.assertIn(('alice', 'business.records.create', 'sales'), events)
        self.assertIn(('lee', 'business.records.add', 'sales'), events)
        self.assertIn(('lee', 'agent.build', 'Stock tracker'), events)
        self.assertFalse([e for e in events if e[1].startswith('business.records.') and (e[0] == 'gus' or e[1].endswith('.get'))])

    def test_agent_events_are_capped_per_person_per_day(self):
        import business
        cap, business.AGENT_EVENTS_PER_DAY = business.AGENT_EVENTS_PER_DAY, 2
        self.addCleanup(setattr, business, 'AGENT_EVENTS_PER_DAY', cap)
        logged = [self.call(self.bob, 'POST', 'audit', {'event': 'agent.edit_note'})[1]['logged'] for _ in range(3)]
        self.assertEqual(logged, [True, True, False])
        self.assertTrue(self.call(self.lee, 'POST', 'audit', {'event': 'agent.edit_note'})[1]['logged'])   # per person

    def test_a_page_that_predates_roles_keeps_the_role_and_brain(self):
        self.call(self.alice, 'POST', 'positions/Seller', {'access': {}, 'brain': 'Sales brain', 'tier': 'staff',
                                                           'role': {'models': ['model-a']}})
        self.call(self.alice, 'POST', 'positions/Seller', {'access': {'sales': 'add'}})     # the old People form
        pos = self.call(self.alice, 'GET', 'people')[1]['positions']['Seller']
        self.assertEqual((pos['access'], pos['brain'], pos['role']['models']), ({'sales': 'add'}, 'Sales brain', ['model-a']))
        self.call(self.alice, 'POST', 'positions/Seller', {'access': {}, 'brain': '', 'tier': ''})   # the role editor clears it
        pos = self.call(self.alice, 'GET', 'people')[1]['positions']['Seller']
        self.assertEqual((pos.get('role'), pos['brain']), (None, ''))


if __name__ == '__main__':
    unittest.main()
