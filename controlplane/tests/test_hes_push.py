"""Web Push for HES: the RFC 8291 body decrypts for the subscriber and the VAPID token verifies."""
import base64
import json
import sys
import tempfile
import unittest
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

sys.path[:0] = [str(Path(__file__).resolve().parents[1])]
import hes_push  # noqa: E402


def b64d(text):
    return base64.urlsafe_b64decode(text + '=' * (-len(text) % 4))


class PushTests(unittest.TestCase):
    def test_body_decrypts_for_the_subscriber(self):
        ua = ec.generate_private_key(ec.SECP256R1())
        ua_public = ua.public_key().public_bytes(hes_push.X962, hes_push.UNCOMPRESSED)
        auth = b'0123456789abcdef'
        body = hes_push.encrypt(b'{"title":"HES reminder"}', ua_public, auth)
        salt, rs, idlen = body[:16], int.from_bytes(body[16:20], 'big'), body[20]
        as_public = body[21:21 + idlen]
        self.assertEqual(rs, 4096)
        secret = ua.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), as_public))
        ikm = hes_push._hkdf(auth, secret, b'WebPush: info\x00' + ua_public + as_public, 32)
        cek = hes_push._hkdf(salt, ikm, b'Content-Encoding: aes128gcm\x00', 16)
        nonce = hes_push._hkdf(salt, ikm, b'Content-Encoding: nonce\x00', 12)
        plain = AESGCM(cek).decrypt(nonce, body[21 + idlen:], None)
        self.assertEqual(plain, b'{"title":"HES reminder"}\x02')

    def test_string_payload_is_automatically_encoded(self):
        ua = ec.generate_private_key(ec.SECP256R1())
        ua_public = ua.public_key().public_bytes(hes_push.X962, hes_push.UNCOMPRESSED)
        body = hes_push.encrypt('{"title":"HES reminder"}', ua_public, b'0123456789abcdef')
        self.assertTrue(len(body) > 40)

    def test_vapid_token_is_signed_by_the_server_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            key = hes_push.load_or_create_key(Path(tmp) / 'vapid.pem')
            self.assertEqual(oct((Path(tmp) / 'vapid.pem').stat().st_mode & 0o777), '0o600')
            again = hes_push.load_or_create_key(Path(tmp) / 'vapid.pem')
        endpoint = 'https://push.example.test/send/abc'
        header = hes_push.vapid_authorization(endpoint, key, now=1000)
        token = header.split('t=')[1].split(',')[0]
        k = header.split('k=')[1]
        self.assertEqual(k, hes_push.public_key_b64(again))
        head, claims, sig = token.split('.')
        self.assertEqual(json.loads(b64d(claims))['aud'], 'https://push.example.test')
        self.assertEqual(json.loads(b64d(claims))['exp'], 1000 + 12 * 3600)
        raw = b64d(sig)
        der = encode_dss_signature(int.from_bytes(raw[:32], 'big'), int.from_bytes(raw[32:], 'big'))
        key.public_key().verify(der, ('%s.%s' % (head, claims)).encode(), ec.ECDSA(hashes.SHA256()))
        with self.assertRaises(InvalidSignature):
            key.public_key().verify(der, ('%s.tampered' % head).encode(), ec.ECDSA(hashes.SHA256()))
