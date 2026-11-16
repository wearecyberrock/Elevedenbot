"""World reports: the owner's agents send a PDF to "me", to a WhatsApp group by name, and by email with the file
attached (owner, 2026-11-16)."""
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'controlplane'), str(ROOT / 'organelle/channels/wahgwan'), str(Path(__file__).resolve().parent)]
import test_hes_link as fixtures

PDF = dict(mimetype='application/pdf', data='JVBERi0xLjQ=', filename='Monthly-report-October-2026.pdf')


class ReportSendTests(unittest.TestCase):
    setUp = fixtures.OwnerHesTests.setUp
    link = fixtures.OwnerHesTests.link

    def test_pdf_goes_to_me_and_to_a_group_by_name(self):
        fake = self.link()
        me = self.service.owner_send(dict(to='me', text='Monthly report', image=PDF))
        self.assertTrue(me['ok'], me)
        self.assertEqual(fake.sent[-1]['to'], '18765550100')
        self.assertEqual(fake.sent[-1]['image'], PDF)
        group = self.service.owner_send(dict(to='group:Corrville', text='Monthly report', image=PDF))
        self.assertTrue(group['ok'], group)
        self.assertEqual(fake.sent[-1]['to'], 'group:Corrville')
        self.assertFalse(self.service.owner_send(dict(to='Corrville', text='x'))['ok'])

    def test_email_with_the_pdf_attached_and_me_is_the_owner_address(self):
        mails = []
        self.service.send_email = lambda uid, to, subject, body, attachments=None: mails.append((uid, to, subject, attachments)) or True
        with patch.dict(os.environ, {'ASSIMILIS_HES_ALERT_EMAIL': 'owner@example.test'}):
            self.hes.alarm_email = lambda uid: ''
            result = self.service.owner_email(dict(to='me', subject='Monthly report', body='Attached.', attachments=[PDF]))
        self.assertEqual(result, dict(ok=True))
        self.assertEqual(mails, [(self.store.creator_id, 'owner@example.test', 'Monthly report', [PDF])])
        bad = self.service.owner_email(dict(to='a@example.test', attachments=[dict(PDF, mimetype='application/x-sh')]))
        self.assertEqual(bad['ok'], False)
        self.service.send_email = lambda *a, **k: False
        self.assertFalse(self.service.owner_email(dict(to='a@example.test', subject='S', body='B'))['ok'])

    def test_creator_8090451_me_routes_to_owner_phone_and_hes_email(self):
        fake = self.link()
        fake.write(type='state', account=self.account['id'], state='connected', number='+18768090451')
        fixtures.wait(lambda: self.service.owner_line_number(self.hub._user_scope(self.owner_user))[1] == '+18768090451')
        me = self.service.owner_send(dict(to='me', text='Monthly report', image=PDF))
        self.assertTrue(me['ok'], me)
        self.assertEqual(fake.sent[-1]['to'], '18763293677')
        mails = []
        self.service.send_email = lambda uid, to, subject, body, attachments=None: mails.append((uid, to)) or True
        self.hes.alarm_email = lambda uid: 'hes-owner@example.test'
        res = self.service.owner_email(dict(to='me', subject='Monthly report', body='Attached.', attachments=[PDF]))
        self.assertEqual(res, dict(ok=True))
        self.assertEqual(mails, [(self.store.creator_id, 'hes-owner@example.test')])


if __name__ == '__main__':
    unittest.main()
