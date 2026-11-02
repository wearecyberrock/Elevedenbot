"""Scoped durable alert feed and reminder cancellation."""
import unittest
import json
from hes.tests.helpers import StoreCase,actor,at
class AlertTests(StoreCase):
 def test_feed_is_scoped_persistent_and_does_not_claim_delivery(self):
  self.onboard('dev');self.onboard('client')
  self.clock.set(at(2026,10,27,7,5));self.store.tick('dev',self.clock());self.store.tick('client',self.clock())
  self.store.apply_ops(actor('dev'),[dict(op='checkin',date='2026-10-27',at='15:00',text='Record a draft')],'web')
  feed=self.store.alerts(actor('dev'));self.assertEqual(len(feed['notifications']),1);self.assertEqual(len(feed['reminders']),1)
  self.assertEqual(feed['notifications'][0]['delivery'],'generated');self.assertEqual(feed['daily_limit'],4)
  self.assertEqual(self.store.alerts(actor('client'))['reminders'],[])
  self.assertEqual(self.open().alerts(actor('dev'))['notifications'],feed['notifications'])
 def test_cancel_cannot_touch_foreign_reminder(self):
  self.onboard('dev');self.onboard('client')
  self.store.apply_ops(actor('dev'),[dict(op='checkin',date='2026-10-27',at='15:00',text='Record draft')],'web')
  reminder=self.store.alerts(actor('dev'))['reminders'][0]
  self.assertFalse(self.store.cancel_reminder(actor('client'),reminder['id'])['cancelled'])
  self.assertEqual(len(self.store.alerts(actor('dev'))['reminders']),1)
  self.assertTrue(self.store.cancel_reminder(actor('dev'),reminder['id'])['cancelled'])
  self.assertFalse(self.store.cancel_reminder(actor('dev'),reminder['id'])['cancelled'])
  self.assertEqual(self.store.alerts(actor('dev'))['reminders'],[])
 def test_due_reminder_generates_once_at_cutoff_and_survives_reopen(self):
  self.onboard('dev')
  self.store.apply_ops(actor('dev'),[dict(op='checkin',date='2026-10-27',at='15:00',text='Record a draft')],'web')
  self.clock.set(at(2026,10,27,14,59))
  self.assertFalse(any(p['kind']=='checkin' for p in self.store.tick('dev',self.clock())))
  self.clock.set(at(2026,10,27,15))
  due=[p for p in self.open().tick('dev',self.clock()) if p['kind']=='checkin']
  self.assertEqual(len(due),1);self.assertEqual(due[0]['text'],'[HES] Record a draft')
  self.assertFalse(any(p['kind']=='checkin' for p in self.open().tick('dev',self.clock()+60)))
  self.assertEqual(self.store.alerts(actor('dev'))['reminders'],[])
 def test_quiet_and_optout_prevent_due_alert_generation(self):
  self.onboard('dev',quiet_start='09:00',quiet_end='11:00')
  self.store.apply_ops(actor('dev'),[dict(op='checkin',date='2026-10-27',at='10:00',text='Do not interrupt')],'web')
  self.assertEqual(self.store.tick('dev',self.clock()),[])
  self.assertTrue(self.store.alerts(actor('dev'))['quiet_now'])
  self.store.save_settings(actor('dev'),{'pings':False});self.clock.set(at(2026,10,27,11,5));self.assertEqual(self.store.tick('dev',self.clock()),[])
 def test_planned_activity_and_quest_deadline_alert_without_manual_checkin(self):
  self.onboard('dev')
  self.store.apply_ops(actor('dev'),[dict(op='plan',date='2026-10-27',start='15:00',end='16:00',title='Record video')],'web')
  self.clock.set(at(2026,10,27,14,49))
  self.assertFalse(any(p['kind']=='activity' for p in self.store.tick('dev',self.clock())))
  self.clock.set(at(2026,10,27,14,50))
  starts=[p for p in self.store.tick('dev',self.clock()) if p['kind']=='activity']
  self.assertEqual(len(starts),1);self.assertIn('Record video',starts[0]['text']);self.assertIn('15:00',starts[0]['text'])
  self.assertFalse(any(p['kind']=='activity' for p in self.open().tick('dev',self.clock()+30)))
  self.clock.set(at(2026,10,27,15,50))
  due=[p for p in self.store.tick('dev',self.clock()) if p['kind']=='quest_due']
  self.assertEqual(len(due),1);self.assertIn('Record video',due[0]['text']);self.assertIn('16:00',due[0]['text'])
  self.assertEqual(self.store.alerts(actor('dev'))['reminders'],[],'no separate checkin was created')
 def test_completed_activity_does_not_send_automatic_alarm(self):
  self.onboard('dev')
  self.store.apply_ops(actor('dev'),[dict(op='plan',date='2026-10-27',start='15:00',end='16:00',title='Done activity')],'web')
  with self.store._tx() as db:db.execute("UPDATE missions SET status='done' WHERE user_id=? AND type='plan'",('dev',))
  self.clock.set(at(2026,10,27,14,50))
  self.assertFalse(any(p['kind']=='activity' for p in self.store.tick('dev',self.clock())))
 def test_role_and_disabled_identity_denied(self):
  self.onboard('dev')
  for uid in ['staff','off']:
   with self.assertRaises(PermissionError):self.store.alerts(actor(uid))
 def test_unacknowledged_alarm_escalates_once_after_five_minutes(self):
  self.onboard('dev')
  self.clock.set(at(2026,10,27,14,50))
  self.store.apply_ops(actor('dev'),[dict(op='plan',date='2026-10-27',start='15:00',end='16:00',title='Record video')],'web')
  self.store.tick('dev',self.clock())
  self.assertEqual(self.store.escalations('dev',self.clock()+299),[])
  due=self.store.escalations('dev',self.clock()+300)
  self.assertEqual(len(due),1);self.assertIn('Record video',due[0]['text'])
  self.assertEqual(self.store.alerts(actor('dev'))['alarms'][0]['key'],due[0]['key'])
  self.assertTrue(self.store.mark_escalated('dev',due[0]['key'],self.clock()+300))
  self.assertEqual(self.store.escalations('dev',self.clock()+600),[])
  self.assertFalse(self.store.mark_escalated('dev',due[0]['key'],self.clock()+600))
 def test_ack_stops_escalation_and_foreign_ack_does_nothing(self):
  self.onboard('dev');self.onboard('client')
  self.store.apply_ops(actor('dev'),[dict(op='checkin',date='2026-10-27',at='15:00',text='Take meds')],'web')
  self.clock.set(at(2026,10,27,15))
  self.store.tick('dev',self.clock())
  key=self.store.alerts(actor('dev'))['alarms'][0]['key']
  self.assertFalse(self.store.ack_alarm(actor('client'),key)['acked'])
  self.assertEqual(len(self.store.alerts(actor('dev'))['alarms']),1)
  self.assertTrue(self.store.ack_latest_alarm(actor('dev'))['acked'])
  self.assertEqual(self.store.alerts(actor('dev'))['alarms'],[])
  self.assertEqual(self.store.escalations('dev',self.clock()+3600),[])
 def test_quiet_hours_hold_escalation(self):
  self.onboard('dev',quiet_start='09:00',quiet_end='11:00')
  self.clock.set(at(2026,10,27,8,30))
  self.store.apply_ops(actor('dev'),[dict(op='checkin',date='2026-10-27',at='08:30',text='Early task')],'web')
  self.store.tick('dev',self.clock())
  self.assertEqual(self.store.escalations('dev',self.clock()+3600),[])
 def test_push_subscription_is_saved_per_account_and_validated(self):
  self.onboard('dev');self.onboard('client')
  sub=dict(endpoint='https://push.example.test/x',keys=dict(p256dh='BPUB',auth='AUTH'))
  self.assertTrue(self.store.save_push_subscription(actor('dev'),sub)['subscribed'])
  self.assertEqual(self.store.push_subscriptions('dev'),[dict(endpoint=sub['endpoint'],p256dh='BPUB',auth='AUTH')])
  self.assertEqual(self.store.push_subscriptions('client'),[])
  with self.assertRaises(ValueError):self.store.save_push_subscription(actor('dev'),dict(endpoint='http://plain.test',keys=dict(p256dh='x',auth='y')))
  self.store.drop_push_subscription('dev',sub['endpoint'])
  self.assertEqual(self.store.push_subscriptions('dev'),[])
  self.clock.set(at(2026,10,27,15))
  self.store.apply_ops(actor('dev'),[dict(op='checkin',date='2026-10-27',at='15:00',text='Push me')],'web')
  self.assertTrue(any(p.get('alarm') for p in self.store.tick('dev',self.clock())))
 def test_alarm_email_is_each_persons_own_and_validated(self):
  self.onboard('dev');self.onboard('client')
  self.assertEqual(self.store.alarm_email('dev'),'')
  self.store.save_settings(actor('dev'),{'alarm_email':' me@example.test '})
  self.assertEqual(self.store.alarm_email('dev'),'me@example.test');self.assertEqual(self.store.alarm_email('client'),'')
  for bad in ('not-an-email','a@b','x@example.test, y@example.test',5):
   with self.assertRaises(ValueError):self.store.save_settings(actor('dev'),{'alarm_email':bad})
  self.store.save_settings(actor('dev'),{'alarm_email':''});self.assertEqual(self.store.alarm_email('dev'),'')


class AlertChannelTests(StoreCase):
    def test_every_channel_is_on_until_switched_off(self):
        self.onboard()
        self.assertEqual(self.store.alert_channels('dev'), dict(popup=True, whatsapp=True, email=True))
        self.store.save_settings(actor('dev'), {'alert_channels': {'email': False}})
        self.assertEqual(self.store.alert_channels('dev'), dict(popup=True, whatsapp=True, email=False))
        self.store.save_settings(actor('dev'), {'alert_channels': {'popup': False}})
        self.assertEqual(self.store.alert_channels('dev'), dict(popup=False, whatsapp=True, email=False), 'a change keeps the others')
        for bad in ({'sms': True}, {'email': 'no'}, ['email']):
            with self.assertRaises(ValueError):
                self.store.save_settings(actor('dev'), {'alert_channels': bad})
        self.assertEqual(self.store.alert_channels('stranger'), dict(popup=True, whatsapp=True, email=True))
