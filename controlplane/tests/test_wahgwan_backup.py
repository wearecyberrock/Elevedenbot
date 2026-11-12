"""Operator backup/restore against real temporary hub tables and verified media."""
import hashlib
import os
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT/'controlplane'), str(ROOT/'organelle/channels/wahgwan')]
from hub import HubStore
from transports import parse_whatsapp_events
try:
    from wahgwan_backup import snapshot_hub, restore_hub
except ModuleNotFoundError:
    snapshot_hub = restore_hub = None

JPEG = b'\xff\xd8\xff\xe0' + b'backup-fixture-only' * 4


class HubBackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'))
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.users = {'one':dict(id='one',role='client',tenant_id='one',enabled=True),
                      'two':dict(id='two',role='client',tenant_id='two',enabled=True)}
        self.hub = HubStore(self.root/'live', self.users.get)
        self.actor = {'id':'one'}
        self.account = self.hub.create_account(self.actor, dict(label='Fixture',channel='whatsapp',connection_mode='cloud'))
        self.hub.create_bot(self.actor, dict(label='Fixture',account_id=self.account['id'],playbook='Approved fixture'))
        payload = {'entry':[{'changes':[{'field':'messages','value':{'metadata':{'phone_number_id':'111'},
            'messages':[{'id':'wamid.fixture','from':'1555'+'5550101','timestamp':'1','type':'image',
            'image':{'id':'media-fixture','mime_type':'image/jpeg','sha256':hashlib.sha256(JPEG).hexdigest(),'caption':'Receipt fixture'}}]}}]}]}
        self.hub.ingest_whatsapp(self.account['id'],parse_whatsapp_events(payload,'111'))
        self.message = self.hub.messages(self.actor)[0]
        self.hub.store_media(self.account['id'],self.message['id'],0,JPEG,'image/jpeg')

    def test_verified_snapshot_restores_database_and_scoped_blob_without_touching_source(self):
        self.assertIsNotNone(snapshot_hub,'operator backup/restore implementation is missing')
        source_rows = self.hub.messages(self.actor)
        report = snapshot_hub(self.hub.root,self.root/'backup')
        self.assertEqual(report['format'],'assimilis-hub-backup-v1')
        restore_hub(self.root/'backup',self.root/'restored')
        restored = HubStore(self.root/'restored',self.users.get)
        self.assertEqual(restored.messages(self.actor),source_rows)
        self.assertEqual(restored.media_blob(self.actor,self.message['id'],0),('image/jpeg',JPEG))
        self.assertEqual(restored.messages({'id':'two'}),[])
        self.assertEqual(self.hub.messages(self.actor),source_rows)
        self.assertEqual((self.root/'backup').stat().st_mode & 0o777,0o700)
        self.assertEqual((self.root/'restored'/'hub.sqlite3').stat().st_mode & 0o777,0o600)

    def test_restore_rejects_path_traversal_before_writing_anything(self):
        import json
        snapshot_hub(self.hub.root,self.root/'backup')
        data = b'not a backup file'
        (self.root/'payload').write_bytes(data)
        manifest_path = self.root/'backup'/'manifest.json'
        manifest = json.loads(manifest_path.read_text())
        manifest['files'].append(dict(path='../payload',size=len(data),sha256=hashlib.sha256(data).hexdigest()))
        manifest_path.write_text(json.dumps(manifest))
        target_parent = self.root/'restore-parent'
        target_parent.mkdir()
        with self.assertRaises(ValueError):
            restore_hub(self.root/'backup',target_parent/'restored')
        self.assertEqual(list(target_parent.iterdir()),[])

    def test_snapshot_refuses_symlink_blob_even_when_its_bytes_match(self):
        rows = list((self.hub.root/'media').rglob(hashlib.sha256(JPEG).hexdigest()))
        self.assertEqual(len(rows),1)
        outside = self.root/'outside-fixture'
        outside.write_bytes(JPEG)
        rows[0].unlink()
        rows[0].symlink_to(outside)
        with self.assertRaises(ValueError):
            snapshot_hub(self.hub.root,self.root/'backup')
        self.assertFalse((self.root/'backup').exists())
        self.assertTrue(rows[0].is_symlink())

    def test_restore_refuses_manifest_that_omits_database_referenced_media(self):
        import json
        snapshot_hub(self.hub.root,self.root/'backup')
        p = self.root/'backup'/'manifest.json'
        manifest = json.loads(p.read_text())
        manifest['files'] = [r for r in manifest['files'] if r['path'] == 'hub.sqlite3']
        p.write_text(json.dumps(manifest))
        with self.assertRaises(ValueError):
            restore_hub(self.root/'backup',self.root/'restored')
        self.assertFalse((self.root/'restored').exists())

    def test_resource_budget_fails_closed_before_a_snapshot_is_published(self):
        import inspect
        self.assertIn('max_bytes',inspect.signature(snapshot_hub).parameters)
        with self.assertRaises(ValueError):
            snapshot_hub(self.hub.root,self.root/'too-small',max_bytes=1)
        self.assertFalse((self.root/'too-small').exists())
        snapshot_hub(self.hub.root,self.root/'backup')
        with self.assertRaises(ValueError):
            restore_hub(self.root/'backup',self.root/'restored',max_bytes=1)
        self.assertFalse((self.root/'restored').exists())

    def test_uncertain_sends_and_preview_records_survive_without_replay(self):
        bot = self.hub.bots(self.actor)[0]
        message = self.hub.enqueue(self.actor,dict(account_id=self.account['id'],bot_id=bot['id'],
            conversation_id='outbound-fixture',event_id='outbound-fixture',text='Never contact a provider'))
        operation = self.hub.propose_send(self.actor,message['id'],'+'+'1555'+'5550199')
        self.hub.approve_send(self.actor,operation['id'])
        lease = self.hub.claim_send(self.actor,'fixture-worker')
        self.hub.mark_sending(self.actor,lease['lease_token'])
        self.hub.settle_send(self.actor,lease['lease_token'],outcome='delivery_unknown')
        snapshot_hub(self.hub.root,self.root/'backup')
        restore_hub(self.root/'backup',self.root/'restored')
        restored = HubStore(self.root/'restored',self.users.get)
        self.assertEqual(restored.deliveries(self.actor)[0]['status'],'delivery_unknown')
        self.assertEqual(restored.messages(self.actor),self.hub.messages(self.actor))
        self.assertIsNone(restored.claim_send(self.actor,'must-not-replay'))

    def test_writer_waits_for_blob_copy_and_is_not_in_the_snapshot(self):
        import concurrent.futures
        import threading
        from unittest.mock import patch
        import wahgwan_backup
        inside, release, started = threading.Event(), threading.Event(), threading.Event()
        original = wahgwan_backup._read
        def read(path,*args,**kwargs):
            if '/media/' in str(path):
                inside.set()
                if not release.wait(5):
                    raise RuntimeError('fixture barrier expired')
            return original(path,*args,**kwargs)
        def writer():
            started.set()
            return self.hub.enqueue(self.actor,dict(account_id=self.account['id'],bot_id=self.hub.bots(self.actor)[0]['id'],
                conversation_id='later',event_id='later',text='After the snapshot'))
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool, patch.object(wahgwan_backup,'_read',side_effect=read):
            backup = pool.submit(snapshot_hub,self.hub.root,self.root/'backup')
            self.assertTrue(inside.wait(5))
            change = pool.submit(writer)
            self.assertTrue(started.wait(5))
            try:
                with self.assertRaises(concurrent.futures.TimeoutError):
                    change.result(timeout=0.05)
            finally:
                release.set()
            backup.result(timeout=5)
            change.result(timeout=5)
        restore_hub(self.root/'backup',self.root/'restored')
        restored = HubStore(self.root/'restored',self.users.get)
        self.assertEqual(len(restored.messages(self.actor)),1)
        self.assertEqual(len(self.hub.messages(self.actor)),2)

    def test_operator_cli_executes_verified_backup_and_restore(self):
        import subprocess
        import json
        command = [sys.executable,'-B',str(ROOT/'controlplane/wahgwan_backup.py')]
        backup = subprocess.run(command+['backup','--source',str(self.hub.root),'--destination',str(self.root/'backup')],capture_output=True,text=True,timeout=10)
        self.assertEqual(backup.returncode,0,backup.stderr)
        self.assertTrue((self.root/'backup'/'manifest.json').exists(),'backup CLI did not produce its artifact')
        self.assertEqual(json.loads(backup.stdout)['status'],'snapshot_created')
        restored = subprocess.run(command+['restore','--source',str(self.root/'backup'),'--destination',str(self.root/'restored')],capture_output=True,text=True,timeout=10)
        self.assertEqual(restored.returncode,0,restored.stderr)
        self.assertTrue(json.loads(restored.stdout)['restored'])
        self.assertEqual(HubStore(self.root/'restored',self.users.get).messages(self.actor),self.hub.messages(self.actor))

    def test_publish_does_not_replace_a_destination_created_after_the_initial_check(self):
        import wahgwan_backup
        from unittest.mock import patch
        target = self.root/'backup'
        original = wahgwan_backup._read
        def competing_directory(path,*args,**kwargs):
            if not target.exists():
                target.mkdir()
            return original(path,*args,**kwargs)
        with patch.object(wahgwan_backup,'_read',side_effect=competing_directory):
            with self.assertRaises(FileExistsError):
                snapshot_hub(self.hub.root,target)
        self.assertEqual(list(target.iterdir()),[])


if __name__ == '__main__':
    unittest.main()
