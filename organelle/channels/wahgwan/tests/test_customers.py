"""Customer directory, corrections, exports and deletion; disposable stores only."""
import csv
import io
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError

A, B = '1876' + '5550101', '1876' + '5550102'


def text(message_id, sender=A, body='Hello'):
    return dict(event_type='inbound_message', message_id=message_id, **{'from': sender}, type='text', text=body)


class CustomerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True),
                      'other': dict(id='other', role='client', tenant_id='two', enabled=True),
                      'staff': dict(id='staff', role='staff', tenant_id='one', enabled=True)}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.owner = {'id':'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sales',account_id=self.account['id'],playbook='Private playbook'))
        self.store.ingest_whatsapp(self.account['id'], [text('a1'), text('a2', body='=HYPERLINK("http://x")'), text('b1', sender=B)])
        foreign = self.store.create_account({'id':'other'}, dict(label='Theirs',channel='whatsapp',connection_mode='cloud'))
        self.store.ingest_whatsapp(foreign['id'], [text('f1', sender=A)])

    def test_directory_is_scoped_searchable_paged_and_unknown_stays_unknown(self):
        page = self.store.customers(self.owner, dict(query='', limit=1, offset=0))
        self.assertEqual((page['total'], len(page['customers'])), (2, 1))
        rows = self.store.customers(self.owner, dict(query='0102'))['customers']
        self.assertEqual([r['address'] for r in rows], ['+' + B])
        row = self.store.customers(self.owner, dict(query='0101'))['customers'][0]
        self.assertEqual((row['message_count'], row['name'], row['stage']), (2, None, None))
        self.assertEqual(len(self.store.customers({'id':'other'}, {})['customers']), 1)
        with self.assertRaises(PermissionError):
            self.store.customers({'id':'staff'}, {})
        for bad in (dict(limit=0), dict(limit=101), dict(offset=-1), dict(query='x'*200), dict(tenant='two')):
            with self.assertRaises(ValueError):
                self.store.customers(self.owner, bad)

    def test_corrections_are_checked_audited_and_validated(self):
        conversation = 'wa:+' + A
        row = self.store.correct_customer(self.owner, dict(account_id=self.account['id'], conversation_id=conversation,
                                                           name='Ann Brown', stage='won'))
        self.assertEqual((row['name'], row['stage'], row['corrected_by']), ('Ann Brown', 'won', 'owner'))
        for bad in (dict(stage='vip'), dict(name=''), dict(verified=True), dict(name='x'*121)):
            with self.assertRaises(ValueError):
                self.store.correct_customer(self.owner, dict(account_id=self.account['id'], conversation_id=conversation, **bad))
        with self.assertRaises(LookupError):
            self.store.correct_customer({'id':'other'}, dict(account_id=self.account['id'], conversation_id=conversation, name='X'))
        self.assertEqual(self.store.customers(self.owner, dict(query='ann'))['customers'][0]['address'], '+' + A)

    def test_export_is_owner_only_consistent_and_secret_free(self):
        snapshot = self.store.export_snapshot(self.owner)
        self.assertEqual(set(snapshot), {'exported_at', 'scope_kind', 'accounts', 'bots', 'customers', 'messages', 'handoffs', 'deliveries'})
        self.assertEqual(len(snapshot['messages']), 3)
        self.assertEqual(snapshot['bots'][0]['approved_playbook'], 'Private playbook')
        flat = repr(snapshot)
        for secret in ('lease_token', 'access_token', 'app_secret', 'worker'):
            self.assertNotIn(secret, flat)
        with self.assertRaises(PermissionError):
            self.store.export_snapshot({'id':'staff'})
        self.assertEqual(len(self.store.export_snapshot({'id':'other'})['messages']), 1)

    def test_csv_ledger_neutralizes_formulas(self):
        rows = list(csv.reader(io.StringIO(self.store.customers_csv(self.owner))))
        self.assertEqual(rows[0], ['address', 'name', 'stage', 'account', 'messages', 'first_seen', 'last_seen', 'last_message'])
        self.assertEqual(len(rows), 3)
        last = {r[0]: r[7] for r in rows[1:]}
        self.assertEqual(last["'+" + A], "'=HYPERLINK(\"http://x\")")

    def test_deletion_needs_exact_confirmation_fences_sends_and_blocks_reimport(self):
        conversation = 'wa:+' + A
        target = dict(account_id=self.account['id'], conversation_id=conversation)
        seeded = self.store.enqueue(self.owner, dict(account_id=self.account['id'], bot_id=self.bot['id'],
            conversation_id=conversation, event_id='draft', text='AI draft'))
        operation = self.store.approve_send(self.owner, self.store.propose_send(self.owner, seeded['id'], '+' + A)['id'])
        lease = self.store.claim_send(self.owner, 'worker')
        self.store.mark_sending(self.owner, lease['lease_token'])
        with self.assertRaises(ValueError):
            self.store.delete_customer(self.owner, dict(target, confirm='+1876'))
        with self.assertRaises(ConflictError):
            self.store.delete_customer(self.owner, dict(target, confirm='+' + A))
        self.store.settle_send(self.owner, lease['lease_token'], outcome='delivery_unknown')
        with self.assertRaises(ConflictError):
            self.store.delete_customer(self.owner, dict(target, confirm='+' + A))
        self.store.confirm_unknown(self.owner, operation['id'], False)
        with self.assertRaises(PermissionError):
            self.store.delete_customer({'id':'staff'}, dict(target, confirm='+' + A))
        result = self.store.delete_customer(self.owner, dict(target, confirm='+' + A))
        self.assertEqual(result['messages_deleted'], 3)
        self.assertEqual([r['address'] for r in self.store.customers(self.owner, {})['customers']], ['+' + B])
        self.assertEqual(self.store.deliveries(self.owner), [])
        replay = self.store.ingest_whatsapp(self.account['id'], [text('a1'), text('a2')])
        self.assertEqual((replay['stored'], replay['duplicates']), (0, 2))
        self.assertEqual(self.store.ingest_whatsapp(self.account['id'], [text('a3', body='New start')])['stored'], 1)
        self.assertEqual(len(self.store.messages({'id':'other'})), 1)


if __name__ == '__main__':
    unittest.main()
