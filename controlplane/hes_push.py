"""HES alarm popups over Web Push: VAPID keys, RFC 8291 aes128gcm payloads, one POST per subscription."""
import base64
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

SUBJECT = 'https://elevedenbot.tech'
X962 = serialization.Encoding.X962
UNCOMPRESSED = serialization.PublicFormat.UncompressedPoint


def b64e(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b'=').decode()


def b64d(text):
    return base64.urlsafe_b64decode(text + '=' * (-len(text) % 4))


def load_or_create_key(path):
    path = Path(path)
    if path.exists():
        return serialization.load_pem_private_key(path.read_bytes(), None)
    key = ec.generate_private_key(ec.SECP256R1())
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'wb') as handle:
        handle.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                       serialization.NoEncryption()))
    return key


def public_key_b64(key):
    return b64e(key.public_key().public_bytes(X962, UNCOMPRESSED))


def vapid_authorization(endpoint, key, now=None, subject=SUBJECT):
    parts = urlsplit(endpoint)
    now = int(time.time() if now is None else now)
    head = b64e(json.dumps({'typ': 'JWT', 'alg': 'ES256'}, separators=(',', ':')).encode())
    body = b64e(json.dumps({'aud': '%s://%s' % (parts.scheme, parts.netloc), 'exp': now + 12 * 3600, 'sub': subject},
                           separators=(',', ':')).encode())
    r, s = decode_dss_signature(key.sign(('%s.%s' % (head, body)).encode(), ec.ECDSA(hashes.SHA256())))
    token = '%s.%s.%s' % (head, body, b64e(r.to_bytes(32, 'big') + s.to_bytes(32, 'big')))
    return 'vapid t=%s, k=%s' % (token, public_key_b64(key))


def _hkdf(salt, ikm, info, length):
    return HKDF(algorithm=hashes.SHA256(), length=length, salt=salt, info=info).derive(ikm)


def encrypt(payload, ua_public, auth, salt=None, as_private=None):
    """RFC 8291 body: salt | record size | key id length | ephemeral public key | ciphertext."""
    if isinstance(payload, str):
        payload = payload.encode('utf-8')
    as_private = as_private or ec.generate_private_key(ec.SECP256R1())
    as_public = as_private.public_key().public_bytes(X962, UNCOMPRESSED)
    secret = as_private.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_public))
    ikm = _hkdf(auth, secret, b'WebPush: info\x00' + ua_public + as_public, 32)
    salt = salt or os.urandom(16)
    cek = _hkdf(salt, ikm, b'Content-Encoding: aes128gcm\x00', 16)
    nonce = _hkdf(salt, ikm, b'Content-Encoding: nonce\x00', 12)
    sealed = AESGCM(cek).encrypt(nonce, payload + b'\x02', None)
    return salt + (4096).to_bytes(4, 'big') + bytes([len(as_public)]) + as_public + sealed


def prepare(subscription, payload, key, now=None):
    """(endpoint, headers, encrypted body) for one push; whoever may open connections posts it."""
    body = encrypt(payload, b64d(subscription['p256dh']), b64d(subscription['auth']))
    return subscription['endpoint'], {
        'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'TTL': '3600', 'Urgency': 'high',
        'Authorization': vapid_authorization(subscription['endpoint'], key, now)}, body


def post(endpoint, headers, body, timeout=20):
    """HTTP status from the push service; 404 and 410 mean the subscription is gone."""
    request = urllib.request.Request(endpoint, data=body, method='POST', headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


def send(subscription, payload, key, now=None, timeout=20):
    return post(*prepare(subscription, payload, key, now), timeout=timeout)
