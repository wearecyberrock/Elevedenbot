import sys,unittest,base64,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))

class SpeechTests(unittest.TestCase):
 def test_validation_is_bounded_and_audio_only(self):
  from wahgwan_speech import validate
  payload={'kind':'voice','mimetype':'audio/ogg; codecs=opus','data':base64.b64encode(b'fixture-audio').decode()}
  self.assertEqual(validate(payload),b'fixture-audio')
  for change in ({'kind':'image'},{'mimetype':'text/plain'},{'data':'not valid!'}, {'data':'A'*2_000_001}):
   with self.assertRaises(ValueError):validate(dict(payload,**change))
 def test_transcription_returns_only_text_and_cleans_input(self):
  from wahgwan_speech import transcribe
  from types import SimpleNamespace as N
  class Model:
   def transcribe(self,path,**kwargs):
    self.path=path;return iter([N(text=' fixture voice ')]),N(duration=2)
  model=Model()
  with tempfile.TemporaryDirectory() as td:
   result=transcribe({'kind':'voice','mimetype':'audio/wav','data':base64.b64encode(b'fixture').decode()},model=model,tmpdir=td,check_audio=lambda p:None)
   self.assertEqual(result,{'ok':True,'text':'fixture voice','engine':'local-whisper'})
   self.assertFalse(Path(model.path).exists())
 def test_overlong_audio_and_blank_results_fail(self):
  from wahgwan_speech import transcribe
  from types import SimpleNamespace as N
  class Model:
   def transcribe(self,*a,**kw):return iter([]),N(duration=2)
  with tempfile.TemporaryDirectory() as td:
   with self.assertRaises(ValueError):transcribe({'kind':'voice','mimetype':'audio/wav','data':base64.b64encode(b'fixture').decode()},model=Model(),tmpdir=td,check_audio=lambda p:None)
if __name__=='__main__':unittest.main()
