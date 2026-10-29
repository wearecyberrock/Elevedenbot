"""Credential-free local WhatsApp speech service. No network or retained audio."""
import base64
import json
import os
from pathlib import Path
import pwd
import socket
import socketserver
import struct
import sys
import tempfile
import time

RELEASE=Path('/opt/assimilis/components/local-stt/releases/1.0.0')
SOCKET='/run/assimilis-speech/speech.sock'
MAX_FRAME=2_000_000
MAX_AUDIO=1_400_000
MAX_SECONDS=120


def validate(request):
 if not isinstance(request,dict) or set(request)!={'kind','mimetype','data'} or request.get('kind')!='voice':raise ValueError('Voice payload required')
 mime=str(request.get('mimetype','')).split(';')[0]
 if mime not in ('audio/ogg','audio/opus','audio/mpeg','audio/mp4','audio/wav','audio/x-wav','audio/webm','video/webm'):raise ValueError('Unsupported audio type')
 encoded=request.get('data')
 if not isinstance(encoded,str) or len(encoded)>MAX_AUDIO:raise ValueError('Voice note too large')
 try:data=base64.b64decode(encoded,validate=True)
 except Exception:raise ValueError('Invalid audio encoding') from None
 if not data:raise ValueError('Empty audio')
 return data


def check_duration(path):
 import av
 with av.open(path) as source:
  seconds=0
  for frame in source.decode(audio=0):
   if not frame.sample_rate:raise ValueError('Invalid sample rate')
   seconds+=frame.samples/frame.sample_rate
   if seconds>MAX_SECONDS:raise ValueError('Voice notes are limited to two minutes')
  if seconds<=0:raise ValueError('No audio frames')


def transcribe(request,*,model,tmpdir=None,check_audio=check_duration):
 data=validate(request)
 with tempfile.TemporaryDirectory(dir=tmpdir,prefix='voice-') as folder:
  path=Path(folder)/'input.audio';path.write_bytes(data)
  check_audio(str(path))
  segments,info=model.transcribe(str(path),language='en',beam_size=3,vad_filter=True,condition_on_previous_text=False)
  if info.duration>MAX_SECONDS:raise ValueError('Voice notes are limited to two minutes')
  text=' '.join(segment.text.strip() for segment in segments).strip()
  if not text:raise ValueError('No speech detected')
  return {'ok':True,'text':text[:8000],'engine':'local-whisper'}


def exact(stream,n,deadline):
 data=bytearray()
 while len(data)<n:
  remaining=deadline-time.monotonic()
  if remaining<=0:raise TimeoutError('Frame expired')
  stream.settimeout(remaining);chunk=stream.recv(n-len(data))
  if not chunk:raise ConnectionError('Incomplete frame')
  data.extend(chunk)
 return bytes(data)


def serve(model):
 allowed={0,pwd.getpwnam('assimilis-link').pw_uid}
 class Handler(socketserver.BaseRequestHandler):
  def handle(self):
   try:
    _,uid,_=struct.unpack('3i',self.request.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))
    if uid not in allowed:return
    deadline=time.monotonic()+5;n=struct.unpack('!I',exact(self.request,4,deadline))[0]
    if not 0<n<=MAX_FRAME:raise ValueError('Invalid frame')
    request=json.loads(exact(self.request,n,deadline));result=transcribe(request,model=model,tmpdir=os.environ.get('TMPDIR'))
   except ValueError as e:result={'ok':False,'error':str(e)[:100]}
   except Exception:result={'ok':False,'error':'Local speech unavailable'}
   try:
    raw=json.dumps(result).encode();self.request.settimeout(5);self.request.sendall(struct.pack('!I',len(raw))+raw)
   except OSError:pass
 class Server(socketserver.UnixStreamServer):
  request_queue_size=4
  def handle_error(self,request,client_address):pass
 Path(SOCKET).unlink(missing_ok=True)
 with Server(SOCKET,Handler) as server:
  os.chmod(SOCKET,0o666);server.serve_forever()

if __name__=='__main__':
 sys.path.insert(0,str(RELEASE/'site-packages'))
 from faster_whisper import WhisperModel
 model=WhisperModel(str(RELEASE/'model'),device='cpu',compute_type='int8',cpu_threads=2,num_workers=1,local_files_only=True)
 serve(model)
