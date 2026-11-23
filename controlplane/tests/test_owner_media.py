import sys,unittest,base64
from pathlib import Path
from types import SimpleNamespace as N
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
class OwnerMediaTests(unittest.TestCase):
 def test_image_uses_configured_subscription_without_tools(self):
  import owner_media
  calls=[]
  client=N(chat=N(completions=N(create=lambda **kw:calls.append(kw) or N(choices=[N(message=N(content='A screenshot with MCP settings'))]))))
  result=owner_media.describe({'mimetype':'image/png','data':base64.b64encode(b'\x89PNG\r\n\x1a\nfixture').decode()},config={'provider':'openai-codex','default':'fixture-model'},factory=lambda p,**kw:(client,kw['model']))
  self.assertTrue(result['ok']);self.assertEqual(calls[0]['model'],'fixture-model');self.assertNotIn('tools',calls[0]);self.assertEqual(calls[0]['messages'][0]['content'][1]['type'],'image_url')
 def test_foreign_mime_and_paid_provider_do_not_dispatch(self):
  import owner_media
  def forbidden(*a,**kw):self.fail('must not dispatch')
  for payload,config in [({'mimetype':'text/plain','data':'aGk='},{'provider':'openai-codex','default':'m'}),({'mimetype':'image/png','data':'aGk='},{'provider':'openrouter','default':'m'})]:
   self.assertFalse(owner_media.describe(payload,config=config,factory=forbidden)['ok'])
if __name__=='__main__':unittest.main()
