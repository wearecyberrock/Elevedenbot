"""Owner-worker bridge for authorized Nose cases. No actor, socket, URL or command comes from the body."""
from __future__ import annotations
import http.client
import json
import socket

SOCKET='/run/assimilis-chappa/http.sock'
ACTIONS=frozenset(('case','scan','investigate','investigateMany','batch','upload','report','revoke','cancel'))
MAX_RESPONSE=16_000_000

class UnixConnection(http.client.HTTPConnection):
    def connect(self):
        self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(SOCKET)

def _request(method,path,body=None):
    connection=UnixConnection('owner-worker',timeout=10)
    try:
        payload=json.dumps(body).encode() if body is not None else None
        if payload and len(payload)>3_000_000:
            return {'ok':False,'error':'Request exceeds the photo/body limit.'}
        connection.request(method,path,body=payload,headers={'Content-Type':'application/json'})
        response=connection.getresponse()
        raw=response.read(MAX_RESPONSE+1)
        if len(raw)>MAX_RESPONSE:
            return {'ok':False,'error':'Report exceeds the response limit; export a smaller case.'}
        result=json.loads(raw)
        if not isinstance(result,dict):raise ValueError('Invalid worker response')
        if response.status>=400 and result.get('ok') is not False:
            return {'ok':False,'error':'Worker refused the request.'}
        return result
    except (OSError,ValueError,http.client.HTTPException):
        return {'ok':False,'available':False,'error':'Nose worker is unavailable. No lookup was confirmed.'}
    finally:
        connection.close()

def overview():
    return _request('GET','/overview')

def post(action,body):
    if action not in ACTIONS or not isinstance(body,dict):
        return {'ok':False,'error':'Unknown investigation action.'}
    return _request('POST','/'+action,body)
