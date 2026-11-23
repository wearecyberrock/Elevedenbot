"""Canonical issuance fixtures. No live stores, credentials or public route."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'organelle/channels/wahgwan'))
from storage import Store
from hub import HubStore
from hub.credentials import ConnectorVault


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR'));self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.store = Store(root/'accounts','fixture-owner')
        self.users = [self.store.create_user(self.store.developer(),dict(username=n,role='client',tenant_id=n,
            password='Fixture-password-only')) for n in ('alice','bob')]
        self.tokens = [self.store.session(u['id']) for u in self.users]
        self.contexts = [self.store.create_context(u) for u in self.users]
        self.hub = HubStore(root/'hub',self.store.user)
        self.accounts = [self.hub.create_account(u,dict(label='same',channel='whatsapp',connection_mode='cloud')) for u in self.users]
        def account(actor, aid):
            return next(a for a in self.hub.accounts(actor) if a['id']==aid)
        self.vault = ConnectorVault(root/'vault',self.store.user,account)
        self.calls = []
        def sender(*args):
            self.calls.append(args)
            return 200,'application/json',b'{}'
        try:
            from egress_policy import ScopedEgress
        except ImportError:
            self.fail('canonical broker issuance seam missing')
        self.policy = ScopedEgress(self.store,self.hub,self.vault,models={'openai':{'fixture'}},sender=sender)

    def issue(self, user=0, **changes):
        values = dict(session=self.tokens[user],account_id=self.accounts[user]['id'],
            context_id=self.contexts[user]['id'],request_id='same-request',provider='openai',model='fixture',
            context_text='approved-'+str(user),history=[],prompt='hello')
        values.update(changes)
        return self.policy.inference(**values)

    def payload(self):
        return {'model':'fixture','messages':[{'role':'system','content':'approved'},
            {'role':'user','content':'hello'}], 'max_tokens':512,'stream':False}

    def test_canonical_issuance_over_accepted_connection(self):
        import threading
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'runtime'))
        from authority_ipc import AccountListener, BrokerConnection
        from egress_policy import ScopedEgress
        listener = AccountListener(str(Path(self.temp.name)/'authority.sock'), broker_uid=os.getuid(),
                                   check=lambda scope: self.policy.current(scope))
        self.addCleanup(listener.close)
        accepted = []
        thread = threading.Thread(target=lambda: accepted.append(listener.accept()))
        thread.start()
        connection = BrokerConnection(listener.path, account_uid=os.getuid(), sender=self.policy.broker.sender)
        self.addCleanup(connection.close)
        thread.join(2)
        self.policy = ScopedEgress(self.store, self.hub, self.vault, models={'openai':{'fixture'}},
                                  authority=accepted[0])
        self.store.save_credential(self.users[0], 'openai', 'fixture-alice-key')
        grant, scope = self.issue()
        connection.authority.exchange(grant, self.payload())
        self.assertEqual(self.calls[-1][3]['Authorization'], 'Bearer fixture-alice-key')
        account = self.accounts[0]['id']
        self.vault.put(self.users[0], account, dict(access_token='fixture-connector-key',
                       phone_number_id='12345', graph_version='v23.0'))
        profile, _ = self.policy.profile(session=self.tokens[0], account_id=account,
            context_id=self.contexts[0]['id'], request_id='profile-over-ipc')
        connection.authority.exchange(profile, {'method':'GET','host':'graph.facebook.com',
            'path':'/v23.0/12345?fields=verified_name,display_phone_number,id','body':None})
        self.assertEqual(self.calls[-1][3]['Authorization'], 'Bearer fixture-connector-key')
        grant, scope = self.issue()
        self.store.logout(self.tokens[0])
        with self.assertRaises(Exception):
            connection.authority.exchange(grant, self.payload())
        self.assertEqual(len(self.calls), 2)

    def test_connector_profile_binds_vault_revision_and_selected_account(self):
        user = self.users[0];account = self.accounts[0]['id']
        self.vault.put(user,account,dict(access_token='fixture-user-token',phone_number_id='12345',graph_version='v23.0'))
        grant,scope = self.policy.profile(session=self.tokens[0],account_id=account,
            context_id=self.contexts[0]['id'],request_id='profile')
        payload = {'method':'GET','host':'graph.facebook.com',
            'path':'/v23.0/12345?fields=verified_name,display_phone_number,id','body':None}
        self.policy.broker.exchange(grant,payload)
        self.assertEqual(self.calls[-1][3]['Authorization'],'Bearer fixture-user-token')
        grant,scope = self.policy.profile(session=self.tokens[0],account_id=account,
            context_id=self.contexts[0]['id'],request_id='profile-2')
        self.vault.delete(user,account)
        with self.assertRaises(Exception):self.policy.broker.exchange(grant,payload)
        self.assertEqual(len(self.calls),1)

    def test_logout_key_rotation_and_tenant_move_revoke_issued_authority(self):
        self.store.save_credential(self.users[0],'openai','fixture-alice-key')
        for action in ('rotation','tenant','logout'):
            grant,scope = self.issue()
            if action=='rotation':self.store.save_credential(self.users[0],'openai','fixture-rotated-key')
            elif action=='tenant':
                with self.store.db() as db:db.execute('UPDATE users SET tenant_id=? WHERE id=?',('moved',self.users[0]['id']))
            else:self.store.logout(self.tokens[0])
            with self.assertRaises(Exception):self.policy.broker.exchange(grant,self.payload())
            if action=='tenant':
                with self.store.db() as db:db.execute('UPDATE users SET tenant_id=? WHERE id=?',('alice',self.users[0]['id']))
        self.assertEqual(self.calls,[])

    def test_inflight_logout_interrupts_sender_and_discards_response(self):
        import threading
        self.store.save_credential(self.users[0],'openai','fixture-alice-key')
        started = threading.Event();stopped = []
        def sender(method,host,path,headers,body,stop):
            started.set();stopped.append(stop.wait(1))
            return 200,'application/json',b'{}'
        self.policy.broker.sender = sender
        grant,scope = self.issue()
        denied = []
        def turn():
            try:self.policy.broker.exchange(grant,self.payload())
            except Exception:denied.append(True)
        thread = threading.Thread(target=turn);thread.start()
        self.assertTrue(started.wait(2));self.store.logout(self.tokens[0]);thread.join(3)
        self.assertEqual(stopped,[True])
        self.assertEqual(denied,[True])

    def test_canonical_issue_selected_key_and_foreign_context_denial(self):
        self.store.save_credential(self.users[0],'openai','fixture-alice-key')
        self.store.save_credential(self.users[1],'openai','fixture-bob-key')
        grant,scope = self.issue()
        self.assertEqual(scope['user_id'],self.users[0]['id'])
        self.assertEqual(scope['tenant_id'],'alice')
        self.policy.broker.exchange(grant,self.payload())
        self.assertEqual(self.calls[-1][3]['Authorization'],'Bearer fixture-alice-key')
        for changed in ({'account_id':self.accounts[1]['id']},{'context_id':self.contexts[1]['id']},
                        {'provider':'evil'},{'model':'arbitrary'},{'session':'forged'}):
            with self.assertRaises(PermissionError):self.issue(**changed)
        self.store.delete_credential(self.users[1],'openai')
        with self.assertRaises(PermissionError):self.issue(1)


if __name__=='__main__':unittest.main()
