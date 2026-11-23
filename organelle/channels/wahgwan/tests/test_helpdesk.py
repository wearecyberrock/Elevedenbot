"""The help desk (Chatwoot · assimilated): owner settings, staff on granted conversations only, notes and mentions,
rules on verified ingress, business hours with the away message, saved views and reports. Fake clock, no network."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore  # noqa: E402

CUSTOMER = '1876' + '5550101'
LANE = 'wa:+' + CUSTOMER
SATURDAY_NOON = datetime(2026, 11, 28, 12, 0, tzinfo=timezone.utc).timestamp()     # after the Monday below
MONDAY_8AM = datetime(2026, 11, 23, 8, 0, tzinfo=timezone.utc).timestamp()
MONDAY_10AM = datetime(2026, 11, 23, 10, 0, tzinfo=timezone.utc).timestamp()
HOURS = dict(on=True, tz='UTC', away='We are closed. We open {opens}. Your ref is {ref}.',
             days=dict(mon=[['09:00', '17:00']], tue=[['09:00', '17:00']], wed=[['09:00', '17:00']],
                       thu=[['09:00', '17:00']], fri=[['09:00', '17:00']], sat=[], sun=[]))


def text(message_id, body='Anyone there?', sender=CUSTOMER):
    return dict(event_type='inbound_message', phone_number_id='111', message_id=message_id,
                **{'from': sender}, timestamp=None, type='text', text=body)


class HelpdeskTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {name: dict(id=name, role=role, tenant_id=tenant, enabled=True)
                      for name, role, tenant in [('owner', 'client', 'one'), ('staff', 'staff', 'one'), ('peer', 'staff', 'one'),
                                                 ('foreign', 'staff', 'two'), ('other', 'client', 'two')]}
        self.store = HubStore(Path(self.tmp.name) / 'hub', self.users.get)
        self.owner, self.staff, self.peer = {'id': 'owner'}, {'id': 'staff'}, {'id': 'peer'}
        self.account = self.store.create_account(self.owner, dict(label='Phone', channel='whatsapp', connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sunrise Tours', account_id=self.account['id'], playbook='p'))
        self.clock = [MONDAY_10AM]
        for target in ('hub.ingress.time.time', 'hub.team.time.time', 'hub.dispatch.time.time', 'hub.config.time.time', 'hub.helpdesk.time.time'):
            patcher = mock.patch(target, lambda: self.clock[0])
            patcher.start()
            self.addCleanup(patcher.stop)
        self.store.ingest_whatsapp(self.account['id'], [text('first')])

    def hd(self, actor, op, **args):
        return self.store.helpdesk(actor, dict(op=op, **args))

    def lane(self, actor, op, **args):
        return self.hd(actor, op, account_id=self.account['id'], conversation_id=LANE, **args)

    def grant(self, user='staff', enabled=True):
        self.store.set_staff_grant(self.owner, dict(bot_id=self.bot['id'], user_id=user, enabled=enabled))

    def setup_desk(self):
        self.hd(self.owner, 'save_settings', part='labels', value=[dict(name='Billing', colour='amber'), dict(name='vip', colour='violet')])
        self.hd(self.owner, 'save_settings', part='attributes', value=[
            dict(key='plan', label='Plan', type='list', options=['basic', 'pro']), dict(key='seats', label='Seats', type='number'),
            dict(key='renews', label='Renews', type='date'), dict(key='paid', label='Paid', type='checkbox')])

    def test_the_owner_sets_up_the_desk_and_staff_only_read_it(self):
        self.setup_desk()
        got = self.hd(self.owner, 'save_settings', part='canned', value=[dict(short='hours', text='We open 9 to 5, Monday to Friday.')])
        self.assertEqual([l['name'] for l in got['labels']], ['billing', 'vip'])          # names are kept lowercase
        self.assertEqual(got['canned'][0]['short'], 'hours')
        self.assertTrue(got['owner'])
        staff_view = self.hd(self.staff, 'settings')
        self.assertFalse(staff_view['owner'])
        self.assertEqual(staff_view['canned'][0]['text'], 'We open 9 to 5, Monday to Friday.')   # staff use the saved replies
        with self.assertRaises(PermissionError):
            self.hd(self.staff, 'save_settings', part='labels', value=[])
        with self.assertRaises(PermissionError):
            self.hd(self.staff, 'report', days=7)
        for part, value in [('labels', [dict(name='a'), dict(name='A')]),
                            ('labels', [dict(name='x', colour='#ff0000')]),
                            ('attributes', [dict(key='tier', label='Tier', type='list')]),
                            ('attributes', [dict(key='Bad Key', label='x', type='text')]),
                            ('hours', dict(HOURS, tz='Mars/Olympus')),
                            ('hours', dict(HOURS, days=dict(mon=[['09:00', '12:00'], ['11:00', '13:00']]))),
                            ('hours', dict(HOURS, days=dict(mon=[['17:00', '09:00']]))),
                            ('canned', [dict(short='x', text='')]),
                            ('nope', [])]:
            with self.assertRaises(ValueError, msg=(part, value)):
                self.hd(self.owner, 'save_settings', part=part, value=value)
        # The other business sees none of it.
        self.assertEqual(self.hd({'id': 'other'}, 'settings')['labels'], [])

    def test_staff_work_only_on_conversations_of_bots_they_are_granted(self):
        self.setup_desk()
        with self.assertRaises(LookupError):
            self.lane(self.staff, 'conversation')
        self.grant()
        got = self.lane(self.staff, 'tag', labels=['billing'])
        self.assertEqual(got['labels'], ['billing'])
        got = self.lane(self.staff, 'attrs', values=dict(plan='pro', seats=3, renews='2027-01-31', paid=True))
        self.assertEqual(got['attrs'], dict(plan='pro', seats=3, renews='2027-01-31', paid=True))
        got = self.lane(self.owner, 'attrs', values=dict(seats=None))
        self.assertNotIn('seats', got['attrs'])
        for bad in (dict(plan='gold'), dict(seats='three'), dict(seats=True), dict(renews='31/01/2027'), dict(paid='yes'), dict(colour='red')):
            with self.assertRaises(ValueError, msg=bad):
                self.lane(self.owner, 'attrs', values=bad)
        with self.assertRaises(ValueError):
            self.lane(self.owner, 'tag', labels=['made-up'])
        with self.assertRaises(LookupError):
            self.lane({'id': 'foreign'}, 'conversation')          # another business: not even found
        with self.assertRaises(LookupError):
            self.hd(self.owner, 'conversation', account_id=self.account['id'], conversation_id='wa:+10000000000')
        # The grant taken away: the conversation goes with it.
        self.grant(enabled=False)
        with self.assertRaises(LookupError):
            self.lane(self.staff, 'tag', labels=[])

    def test_notes_mention_only_people_who_can_see_the_conversation(self):
        self.grant()
        with self.assertRaises(ValueError):
            self.lane(self.owner, 'note', text='Peer, look at this', mentions=['peer'])     # peer has no grant
        with self.assertRaises(ValueError):
            self.lane(self.owner, 'note', text='x', mentions=['foreign'])
        got = self.lane(self.owner, 'note', text='@staff please call them back', mentions=['staff', 'owner'])
        [note] = got['notes']
        self.assertEqual((note['author_id'], note['mentions']), ('owner', ['staff']))       # never yourself
        mine = self.hd(self.staff, 'mentions')
        self.assertEqual((mine['unread'], mine['mentions'][0]['conversation_id']), (1, LANE))
        self.assertEqual(self.hd(self.owner, 'mentions')['unread'], 0)
        self.hd(self.staff, 'read', ids='all')
        self.assertEqual(self.hd(self.staff, 'mentions')['unread'], 0)
        with self.assertRaises(PermissionError):
            self.hd(self.staff, 'delete_note', id=note['id'])           # only the author or the owner
        staff_note = self.lane(self.staff, 'note', text='Called; they will pay Friday', mentions=['owner'])['notes'][-1]
        self.assertEqual(self.hd(self.owner, 'mentions')['unread'], 1)
        self.hd(self.staff, 'delete_note', id=staff_note['id'])
        self.assertEqual(self.hd(self.owner, 'mentions')['unread'], 0)
        # A lost grant hides the mentions too.
        self.lane(self.owner, 'note', text='Again', mentions=['staff'])
        self.grant(enabled=False)
        self.assertEqual(self.hd(self.staff, 'mentions')['mentions'], [])

    def test_deleting_the_customer_takes_the_desk_data_with_it(self):
        self.setup_desk()
        self.grant()
        self.lane(self.owner, 'tag', labels=['vip'])
        self.lane(self.owner, 'note', text='Keep an eye on this one', mentions=['staff'])
        self.store.delete_customer(self.owner, dict(account_id=self.account['id'], conversation_id=LANE, confirm='+' + CUSTOMER))
        self.assertEqual(self.hd(self.owner, 'tags')['tags'], [])
        self.assertEqual(self.hd(self.staff, 'mentions')['mentions'], [])
        with self.store._tx() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM hd_notes').fetchone()[0], 0)

    def test_rules_label_and_tell_people_and_never_lose_the_message(self):
        self.setup_desk()
        self.grant()
        self.hd(self.owner, 'save_settings', part='hours', value=HOURS)
        rules = self.hd(self.owner, 'save_settings', part='rules', value=[
            dict(name='Money', on=True, when=dict(channels=['whatsapp'], words=['Refund', 'invoice']),
                 then=dict(labels=['billing'], attrs=dict(paid=False), notify=['staff'])),
            dict(name='After hours', on=True, when=dict(closed=True), then=dict(labels=['vip'], note='Came in after hours')),
            dict(name='Off', on=False, when=dict(), then=dict(labels=['vip']))])['rules']
        self.assertRegex(rules[0]['id'], r'^r-[0-9a-f]{12}$')
        self.store.ingest_whatsapp(self.account['id'], [text('m2', 'Where is my REFUND?')])
        tags = self.hd(self.owner, 'tags')['tags']
        self.assertEqual((tags[0]['labels'], tags[0]['attrs']), (['billing'], dict(paid=False)))   # open hours: no "after hours"
        [mention] = self.hd(self.staff, 'mentions')['mentions']
        self.assertEqual(mention['rule'], 'Money')
        self.assertIn('REFUND', mention['text'])
        self.clock[0] = SATURDAY_NOON
        self.store.ingest_whatsapp(self.account['id'], [text('m3', 'hello?')])
        conv = self.lane(self.owner, 'conversation')
        self.assertEqual(conv['labels'], ['billing', 'vip'])
        self.assertEqual(conv['notes'][-1]['text'], 'Came in after hours')
        # A rule that tells someone who lost the grant still labels, and the message is still stored.
        self.grant(enabled=False)
        self.store.ingest_whatsapp(self.account['id'], [text('m4', 'invoice please')])
        self.assertEqual(self.store.chat(self.owner, self.account['id'], LANE)['messages'][-1]['text'], 'invoice please')
        for bad in [dict(name='x', on=True, when=dict(), then=dict()),
                    dict(name='x', on=True, when=dict(), then=dict(labels=['made-up'])),
                    dict(name='x', on=True, when=dict(), then=dict(notify=['foreign'])),
                    dict(name='x', on=True, when=dict(channels=['Not A Channel']), then=dict(labels=['vip']))]:
            with self.assertRaises(ValueError, msg=bad):
                self.hd(self.owner, 'save_settings', part='rules', value=[bad])

    def test_who_can_be_told_and_a_lookup_that_raises_never_loses_a_message(self):
        # The control plane's lookup (Storage.user) raises for an unknown or disabled person; the hub's own
        # checks must treat that as "nobody", not fail the request or the customer's message.
        def strict(uid):
            user = self.users.get(uid)
            if not user or user['enabled'] is not True:
                raise PermissionError('Account unavailable')
            return dict(user, display_name=uid.title() + ' Example')
        self.store.resolve_user = strict
        self.setup_desk()
        self.grant()
        people = self.lane(self.owner, 'conversation')['people']
        self.assertEqual([(p['id'], p['name']) for p in people], [('staff', 'Staff Example')])    # not peer: no grant
        people = self.lane(self.staff, 'conversation')['people']
        self.assertEqual([(p['id'], p['owner']) for p in people], [('owner', True)])               # never themselves
        with self.assertRaises(ValueError):
            self.lane(self.owner, 'note', text='Look at this', mentions=['peer'])                  # cannot see it
        self.hd(self.owner, 'save_settings', part='rules', value=[
            dict(name='Money', on=True, when=dict(words=['refund']), then=dict(labels=['billing'], notify=['staff']))])
        self.users['staff']['enabled'] = False
        self.store.ingest_whatsapp(self.account['id'], [text('m9', 'refund please')])
        self.assertEqual(self.store.chat(self.owner, self.account['id'], LANE)['messages'][-1]['text'], 'refund please')
        self.assertEqual(self.lane(self.owner, 'conversation')['labels'], ['billing'])
        self.assertEqual(self.lane(self.owner, 'conversation')['people'], [])                      # disabled: not offered
        with self.assertRaises(ValueError):
            self.lane(self.owner, 'note', text='Look at this', mentions=['staff'])

    def test_business_hours_say_when_they_open_and_the_away_message_replaces_the_hold(self):
        self.hd(self.owner, 'save_settings', part='hours', value=HOURS)
        open_now = self.hd(self.owner, 'settings')
        self.assertEqual((open_now['open'], open_now['opens']), (True, ''))
        self.clock[0] = MONDAY_8AM
        self.assertEqual(self.hd(self.owner, 'settings')['opens'], 'today 09:00')
        self.clock[0] = SATURDAY_NOON
        got = self.hd(self.owner, 'settings')
        self.assertEqual((got['open'], got['opens']), (False, 'Monday 09:00'))
        # Closed: a customer waiting for a person gets the away message instead of the usual holding message.
        self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id=LANE, action='open', version=0, reason='Needs a person'))
        self.store.ingest_whatsapp(self.account['id'], [text('m2')])
        [hold] = [d for d in self.store.deliveries(self.owner) if d.get('origin') == 'hold']
        self.assertRegex(hold['text'], r'^We are closed\. We open Monday 09:00\. Your ref is EV-0101-')
        # Open again, or hours turned off: no away message, so the usual holding message is used.
        scope = json.dumps(['business', 'one'])
        with self.store._tx() as db:
            self.assertIsNone(self.store._hd_away(db, scope, MONDAY_10AM))
        self.hd(self.owner, 'save_settings', part='hours', value=dict(HOURS, on=False))
        with self.store._tx() as db:
            self.assertIsNone(self.store._hd_away(db, scope, SATURDAY_NOON))

    def test_saved_views_belong_to_each_person(self):
        self.setup_desk()
        self.grant()
        views = [dict(name='Money', filter=dict(status='waiting', label='billing', query='refund')),
                 dict(name='Pro plans', filter=dict(attr='plan', value='pro'))]
        self.assertEqual(self.hd(self.owner, 'save_views', views=views)['views'][0]['filter'],
                         dict(status='waiting', label='billing', query='refund'))
        self.assertEqual(self.hd(self.staff, 'views')['views'], [])
        for bad in ([dict(name='x', filter=dict(status='nope'))], [dict(name='x', filter=dict(attr='colour'))],
                    [dict(name='x', filter={}), dict(name='x', filter={})], [dict(name='x', filter=dict(evil=1))]):
            with self.assertRaises(ValueError, msg=bad):
                self.hd(self.owner, 'save_views', views=bad)

    def test_reports_count_conversations_replies_and_response_times(self):
        self.setup_desk()
        self.lane(self.owner, 'tag', labels=['billing'])
        self.store.ingest_whatsapp(self.account['id'], [text('m2', 'and another', sender='1876' + '5550102')])
        start = self.clock[0] - 3000
        with self.store._tx() as db:      # two past handoffs, as the team log keeps them
            for agent, reply in (('staff', 120), ('staff', 360), ('', None)):
                value = dict(bot_id=self.bot['id'], conversation_id=LANE, opened_at=start, resolved_at=start + 900,
                             first_reply_at=start + reply if reply else None, assignee_id=agent or None)
                self.store._team_event(db, json.dumps(['business', 'one']), self.owner, 'handoff_resolve', value)
        self.store.change_handoff(self.owner, dict(bot_id=self.bot['id'], conversation_id=LANE, action='open', version=0, reason='x'))
        got = self.hd(self.owner, 'report', days=7)
        self.assertEqual((got['conversations'], got['new'], got['messages_in']), (2, 2, 2))
        self.assertEqual(got['handoffs'], dict(opened=1, resolved=3, waiting_now=1))
        self.assertEqual(got['first_response'], dict(median_s=240, count=2))
        self.assertEqual(got['resolution'], dict(median_s=900, count=3))
        self.assertEqual(got['by_agent'][0], dict(id='staff', resolved=2, median_first_response_s=240))
        self.assertEqual(got['by_label'], [dict(label='billing', conversations=1), dict(label='vip', conversations=0)])
        self.assertEqual(got['by_channel'], [dict(channel='whatsapp', conversations=2)])
        self.assertEqual(sum(d['messages'] for d in got['by_day']), 2)
        self.assertIsNone(got['csat'])
        for bad in (8, '7', 7.0):
            with self.assertRaises(ValueError):
                self.hd(self.owner, 'report', days=bad)

    def test_the_route_is_one_post_with_no_query(self):
        sys.path.insert(0, str(ROOT / 'controlplane'))
        from api import Application     # noqa: E402
        app = types.SimpleNamespace(hub=self.store, link=None)
        call = lambda method, body, query='': Application.hub_response(app, {'QUERY_STRING': query}, self.owner, method, '/v1/wahgwan/helpdesk', body)
        self.assertEqual(call('POST', dict(op='settings'))[0], 200)
        self.assertEqual(call('GET', {})[0], 405)
        with self.assertRaises(ValueError):
            call('POST', dict(op='settings'), 'x=1')
        with self.assertRaises(ValueError):
            call('POST', dict(op='settings', extra=1))


if __name__ == '__main__':
    unittest.main()
