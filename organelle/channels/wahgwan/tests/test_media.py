"""Inbound media: caption atomicity, verified tenant blobs, scoped reads; no network."""
import base64
import hashlib
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hub import HubStore, ConflictError
from transports import parse_whatsapp_events

CUSTOMER = '1876' + '5550101'
JPEG = b'\xff\xd8\xff\xe0' + b'fixture-image' * 10
PDF = b'%PDF-1.4 fixture'


def media(message_id, kind='image', mime='image/jpeg', data=JPEG, caption='Receipt attached', sha=None):
    body = {'id': 'media-' + message_id, 'mime_type': mime, 'sha256': sha or hashlib.sha256(data).hexdigest()}
    if caption is not None:
        body['caption'] = caption
    return {'entry': [{'changes': [{'field': 'messages', 'value': {'metadata': {'phone_number_id': '111'},
            'messages': [{'id': message_id, 'from': CUSTOMER, 'timestamp': '1', 'type': kind, kind: body}]}}]}]}


class MediaTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.users = {'owner': dict(id='owner', role='client', tenant_id='one', enabled=True),
                      'other': dict(id='other', role='client', tenant_id='two', enabled=True),
                      'staff': dict(id='staff', role='staff', tenant_id='one', enabled=True)}
        self.store = HubStore(Path(self.tmp.name)/'hub', self.users.get)
        self.owner = {'id':'owner'}
        self.account = self.store.create_account(self.owner, dict(label='Phone',channel='whatsapp',connection_mode='cloud'))
        self.bot = self.store.create_bot(self.owner, dict(label='Sales',account_id=self.account['id'],playbook='p'))

    def ingest(self, payload):
        self.store.ingest_whatsapp(self.account['id'], parse_whatsapp_events(payload, '111'))
        return self.store.messages(self.owner)[-1]

    def test_caption_and_media_are_one_message_and_unsupported_stays_explicit(self):
        message = self.ingest(media('wamid.A'))
        self.assertEqual(message['text'], 'Receipt attached')
        [attachment] = message['attachments']
        self.assertEqual((attachment['kind'],attachment['media_type'],attachment['status']),('image','image/jpeg','pending'))
        self.assertNotIn('unsupported_type', message)
        video = self.ingest(media('wamid.B', kind='video', mime='video/mp4', caption=None))
        self.assertEqual((video['unsupported_type'],video['attachments']),('video',[]))
        exe = self.ingest(media('wamid.C', kind='document', mime='application/x-msdownload', caption=None))
        self.assertEqual(exe['attachments'][0]['status'], 'unsupported')

    def test_blob_must_match_declared_type_size_and_provider_hash(self):
        message = self.ingest(media('wamid.A'))
        store = lambda data, mime='image/jpeg': self.store.store_media(self.account['id'], message['id'], 0, data, mime)
        with self.assertRaises(ValueError):
            store(b'\x89PNG\r\n\x1a\n' + JPEG)
        with self.assertRaises(ValueError):
            store(JPEG + b'tampered')
        with self.assertRaises(ValueError):
            store(JPEG, 'image/png')
        self.store.max_media_bytes = 8
        with self.assertRaises(ValueError):
            store(JPEG)
        self.store.max_media_bytes = 16 * 1024 * 1024
        self.assertEqual(self.store.messages(self.owner)[-1]['attachments'][0]['status'], 'pending')
        stored = store(JPEG)
        self.assertEqual((stored['status'],stored['size'],stored['sha256']),('stored',len(JPEG),hashlib.sha256(JPEG).hexdigest()))
        with self.assertRaises(ConflictError):
            store(JPEG)

    def test_base64_provider_hash_is_accepted(self):
        digest = base64.b64encode(hashlib.sha256(PDF).digest()).decode()
        message = self.ingest(media('wamid.D', kind='document', mime='application/pdf', data=PDF, caption=None, sha=digest))
        self.assertEqual(self.store.store_media(self.account['id'], message['id'], 0, PDF, 'application/pdf')['status'], 'stored')

    def test_blob_reads_are_scoped_and_turn_input_waits_for_media(self):
        message = self.ingest(media('wamid.A'))
        with self.assertRaises(ConflictError):
            self.store.turn_input(self.owner, message['id'])
        with self.assertRaises(ConflictError):
            self.store.media_blob(self.owner, message['id'], 0)
        self.store.store_media(self.account['id'], message['id'], 0, JPEG, 'image/jpeg')
        self.assertEqual(self.store.media_blob(self.owner, message['id'], 0), ('image/jpeg', JPEG))
        for actor, error in (({'id':'other'}, LookupError), ({'id':'staff'}, PermissionError)):
            with self.assertRaises(error):
                self.store.media_blob(actor, message['id'], 0)
        self.store.set_staff_grant(self.owner, dict(bot_id=self.bot['id'],user_id='staff',enabled=True))
        self.assertEqual(self.store.media_blob({'id':'staff'}, message['id'], 0)[0], 'image/jpeg')
        with self.assertRaises(LookupError):
            self.store.media_blob(self.owner, message['id'], 1)
        turn = self.store.turn_input(self.owner, message['id'])
        self.assertEqual(turn['text'], 'Receipt attached')
        self.assertEqual(turn['attachments'], [dict(kind='image', media_type='image/jpeg', sha256=hashlib.sha256(JPEG).hexdigest(), size=len(JPEG))])

    def test_claim_is_durable_and_offline_api_cannot_bypass_authority(self):
        message = self.ingest(media('wamid.A'))
        claim = self.store.claim_media(self.account['id'])
        self.assertEqual(claim['item'], (message['id'], 0, 'media-wamid.A'))
        reopened = HubStore(self.store.root, self.users.get)
        self.assertIsNone(reopened.claim_media(self.account['id']))
        self.assertEqual(reopened.pending_media(self.account['id']), [])
        with self.assertRaises(ConflictError):
            reopened.fail_media(self.account['id'], message['id'], 0, 'download_failed')
        with self.assertRaises(ConflictError):
            reopened.store_media(self.account['id'], message['id'], 0, JPEG, 'image/jpeg')
        with self.assertRaises(PermissionError):
            reopened.store_media(self.account['id'], message['id'], 0, JPEG, 'image/jpeg', claim_token=claim['token'])
        reopened.fail_media(self.account['id'], message['id'], 0, 'download_failed', claim_token=claim['token'])
        self.assertIsNone(self.store.claim_media(self.account['id']))
        self.assertFalse(self.store.media_claim_current(self.account['id'], claim['item'], claim['token']))

    def test_failed_download_is_explicit_and_not_turn_input(self):
        message = self.ingest(media('wamid.A'))
        self.assertEqual(self.store.pending_media(self.account['id']), [(message['id'], 0, 'media-wamid.A')])
        self.store.fail_media(self.account['id'], message['id'], 0, 'download_failed')
        self.assertEqual(self.store.pending_media(self.account['id']), [])
        with self.assertRaises(ValueError):
            self.store.fail_media(self.account['id'], message['id'], 0, '../../etc')
        turn = self.store.turn_input(self.owner, message['id'])
        self.assertEqual((turn['attachments'],turn['unavailable']),([],[dict(kind='image',status='failed')]))


if __name__ == '__main__':
    unittest.main()
