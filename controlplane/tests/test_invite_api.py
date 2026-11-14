"""HTTP invitation tests with disposable storage and fixture-only credentials."""
import unittest
import test_api as base

class InviteApiTests(unittest.TestCase):
    setUp=base.ApiTests.setUp
    tearDown=base.ApiTests.tearDown
    request=base.ApiTests.request

    def test_creator_issue_and_anonymous_registration_have_server_bound_scope(self):
        owner_token=self.store.session(self.owner['id'])
        self.assertEqual(self.request('POST','/v1/invites',{'role':'client','tenant_id':'business-a'},token=self.token)[0],403)
        status,body,_=self.request('POST','/v1/invites',{'role':'client','tenant_id':'business-a'},token=owner_token)
        self.assertEqual(status,201)
        token=body['invite']['token']
        self.assertEqual(self.request('GET','/v1/invites')[0],401)
        listed=self.request('GET','/v1/invites',token=owner_token)[1]['invites']
        self.assertNotIn('token',listed[0])
        payload={'token':token,'username':'new_client','password':'Disposable-http-password-123','accept_privacy':True}
        # The privacy notice and terms must be accepted before an account is created.
        self.assertEqual(self.request('POST','/v1/register',{k:v for k,v in payload.items() if k!='accept_privacy'})[0],400)
        self.app._login_attempts.clear()                     # that refusal counted against the per-address limit
        self.assertEqual(self.request('POST','/v1/register',dict(payload,role='developer',tenant_id='other'))[0],400)
        self.assertEqual(self.request('POST','/v1/register',payload,origin='https://evil.invalid')[0],403)
        status,body,headers=self.request('POST','/v1/register',payload)
        self.assertEqual(status,201)
        self.assertEqual(body,{'registered':True})
        self.assertNotIn('Set-Cookie',headers)
        self.assertEqual(self.request('POST','/v1/register',dict(payload,username='replay'))[0],403)
        logged=self.request('POST','/v1/login',{'username':'new_client','password':payload['password']})
        self.assertEqual(logged[0],200)
        user=self.store.authenticate('new_client',payload['password'])
        self.assertEqual((user['role'],user['tenant_id']),('client','business-a'))
        self.assertEqual(self.request('POST','/v1/register',{'username':'no_key','password':payload['password'],'accept_privacy':True})[0],403)

if __name__=='__main__':unittest.main()
