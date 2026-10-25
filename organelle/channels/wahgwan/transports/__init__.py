"""Production-oriented narrow WhatsAppCloud and Gmail API transport clients."""
import base64
import email.message
import email.policy
import email.utils
import hashlib
import hmac
import http.client
import json
import re
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple

GRAPH_API_VERSION = "v23.0"
FACEBOOK_GRAPH_HOST = "graph.facebook.com"
GMAIL_API_HOST = "gmail.googleapis.com"
# Meta serves Cloud API media downloads only from this host.
WHATSAPP_MEDIA_HOST = "lookaside.fbsbx.com"
GOOGLE_OAUTH_AUTH_HOST = "accounts.google.com"
GOOGLE_OAUTH_TOKEN_HOST = "oauth2.googleapis.com"
GOOGLE_TOKEN_URL = f"https://{GOOGLE_OAUTH_TOKEN_HOST}/token"
GOOGLE_AUTH_URL = f"https://{GOOGLE_OAUTH_AUTH_HOST}/o/oauth2/v2/auth"
GMAIL_MINIMAL_SCOPES = ("https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send")

E164_REGEX = re.compile(r"^\+[1-9]\d{6,14}$")
GRAPH_VERSION_REGEX = re.compile(r"^v\d+\.\d+$")
EMAIL_REGEX = re.compile(r"^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$")

DEFAULT_TIMEOUT_SECONDS = 15.0
MAX_RESPONSE_BYTES = 512 * 1024  # 512 KiB
MAX_WA_TEXT_LENGTH = 4096

class TransportError(Exception):
    """Sanitized transport error that suppresses provider raw bodies and tokens."""
    def __init__(self, message: str, *, status_code: Optional[int] = None, is_uncertain: bool = False):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.is_uncertain = is_uncertain

class HTTPClient:
    """Strict standard library HTTP client enforcing pinned hosts and no redirects."""
    def _connection(self, host: str, timeout: float) -> http.client.HTTPConnection:
        # Pinned production hosts only over HTTPS
        allowed = (FACEBOOK_GRAPH_HOST, GMAIL_API_HOST, GOOGLE_OAUTH_TOKEN_HOST, WHATSAPP_MEDIA_HOST)
        if host not in allowed:
            raise TransportError(f"Prohibited host: {host}")
        return http.client.HTTPSConnection(host, timeout=timeout)

    def request(self, method: str, host: str, path: str, headers: Dict[str, str], body: Optional[bytes] = None, timeout: float = DEFAULT_TIMEOUT_SECONDS, max_bytes: int = MAX_RESPONSE_BYTES) -> Tuple[int, bytes]:
        conn = None
        try:
            conn = self._connection(host, timeout)
            conn.request(method, path, body=body, headers=headers)
            resp = conn.getresponse()
            if 300 <= resp.status < 400:
                raise TransportError("HTTP redirect forbidden", is_uncertain=method=="POST")
            data = resp.read(max_bytes + 1)
            if len(data) > max_bytes:
                raise TransportError("Response size exceeded safe limit")
            return resp.status, data
        except TransportError:
            raise
        except (TimeoutError, http.client.RemoteDisconnected) as e:
            raise TransportError("Network timeout or connection drop", is_uncertain=True) from e
        except Exception as e:
            raise TransportError(f"Transport network failure: {type(e).__name__}", is_uncertain=True) from e
        finally:
            if conn:
                conn.close()

def parse_json_response(status_code: int, raw_bytes: bytes) -> Dict[str, Any]:
    if not (200 <= status_code < 300):
        # Explicitly sanitize error: do not expose raw response or tokens
        raise TransportError(f"Provider rejected request with HTTP status {status_code}", status_code=status_code, is_uncertain=status_code>=500 or status_code==408)
    try:
        parsed = json.loads(raw_bytes.decode("utf-8"))
        if not isinstance(parsed, dict):
            raise TransportError("Malformed JSON response from provider", is_uncertain=True)
        return parsed
    except Exception as e:
        if isinstance(e, TransportError):
            raise
        raise TransportError("Failed to parse JSON response", is_uncertain=True) from None

def verify_whatsapp_webhook(raw_body: bytes, signature_header: str, app_secret: str) -> bool:
    if not isinstance(raw_body, bytes) or not isinstance(signature_header, str) or not isinstance(app_secret, str):
        return False
    if not app_secret or not signature_header.startswith("sha256="):
        return False
    expected_hex = signature_header[len("sha256="):]
    computed = hmac.new(app_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(computed, expected_hex)

def parse_whatsapp_events(payload: Dict[str, Any], expected_phone_number_id: str) -> List[Dict[str, Any]]:
    if not isinstance(payload, dict) or not isinstance(expected_phone_number_id, str):
        raise ValueError("Invalid payload or expected phone number id")
    events = []
    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            if change.get("field") != "messages":
                continue
            value = change.get("value", {})
            phone_metadata = value.get("metadata", {})
            claimed_id = str(phone_metadata.get("phone_number_id", ""))
            if claimed_id != expected_phone_number_id:
                # Reject cross-phone injection/events
                continue
            # Messages (inbound)
            for msg in value.get("messages", []):
                kind = msg.get("type")
                context = msg.get("context") if isinstance(msg.get("context"), dict) else {}
                body = msg.get(kind) if kind in ("image", "document", "audio", "video", "sticker") else None
                events.append({
                    "event_type": "inbound_message",
                    "phone_number_id": claimed_id,
                    "message_id": msg.get("id"),
                    "from": msg.get("from"),
                    "timestamp": msg.get("timestamp"),
                    "type": msg.get("type"),
                    "text": msg.get("text", {}).get("body") if msg.get("type") == "text" else None,
                    # Provider metadata only; content is fetched and verified separately.
                    "media": {key: body.get(key) for key in ("id", "mime_type", "sha256", "caption", "filename")} if isinstance(body, dict) else None,
                    # Forwarded content is someone else's words: never a command.
                    "forwarded": context.get("forwarded") is True or context.get("frequently_forwarded") is True
                })
            # Statuses (receipts)
            for st in value.get("statuses", []):
                events.append({
                    "event_type": "receipt",
                    "phone_number_id": claimed_id,
                    "message_id": st.get("id"),
                    "recipient_id": st.get("recipient_id"),
                    "status": st.get("status"),  # sent, delivered, read, failed
                    "timestamp": st.get("timestamp")
                })
    return events

def checked_text(value, maximum=8192):
    if not isinstance(value, str) or not 1 <= len(value) <= maximum or not value.isascii() or any(ord(c) <= 32 or ord(c) == 127 for c in value):
        raise ValueError('Invalid bounded credential text')
    return value

class WhatsAppCloudTransport:
    def __init__(self, credential: Dict[str, Any], *, http_client: Optional[HTTPClient] = None):
        if not isinstance(credential, dict):
            raise ValueError("Credential must be a dictionary")
        # Field allowlist check
        allowed_keys = {"access_token", "phone_number_id", "graph_version"}
        if set(credential) != allowed_keys:
            raise ValueError("Explicit Cloud credential fields required")
        self.access_token = checked_text(credential['access_token'])
        self.phone_number_id = checked_text(credential['phone_number_id'], 32)
        self.graph_version = checked_text(credential['graph_version'], 16)
        if not re.fullmatch(r'[0-9]{1,32}', self.phone_number_id):
            raise ValueError('Invalid phone number identity')
        if not re.fullmatch(r'v[1-9][0-9]{0,2}\.[0-9]{1,2}', self.graph_version):
            raise ValueError('Invalid Graph version')
        self.http_client = http_client or HTTPClient()

    def verify_connection(self) -> Dict[str, Any]:
        path = f"/{self.graph_version}/{urllib.parse.quote(self.phone_number_id)}?fields=verified_name,display_phone_number,id"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json"
        }
        status, body = self.http_client.request("GET", FACEBOOK_GRAPH_HOST, path, headers)
        data = parse_json_response(status, body)
        verified_id = data.get('id')
        if type(verified_id) is not str or verified_id != self.phone_number_id:
            raise TransportError('Cloud phone identity mismatch')
        return {
            "status": "verified",
            "phone_number_id": self.phone_number_id
        }

    def send(self, operation: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(operation, dict):
            raise ValueError("Operation must be a dictionary")
        recipient = str(operation.get("recipient", "")).strip()
        text = str(operation.get("text", ""))
        if not E164_REGEX.match(recipient):
            raise ValueError("Recipient must be valid E.164 formatted phone number")
        if not (1 <= len(text) <= MAX_WA_TEXT_LENGTH):
            raise ValueError(f"Message text length must be between 1 and {MAX_WA_TEXT_LENGTH} chars")
        # E.164 without leading plus for Graph API
        e164_digits = recipient.lstrip("+")
        path = f"/{self.graph_version}/{urllib.parse.quote(self.phone_number_id)}/messages"
        payload = {
            "messaging_product": "whatsapp",
            "to": e164_digits,
            "type": "text",
            "text": {"body": text}
        }
        body_bytes = json.dumps(payload).encode("utf-8")
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json"
        }
        status, body = self.http_client.request("POST", FACEBOOK_GRAPH_HOST, path, headers, body=body_bytes)
        data = parse_json_response(status, body)
        messages = data.get("messages", [])
        if not messages or not isinstance(messages, list) or not messages[0].get("id"):
            raise TransportError("Missing message ID in WhatsApp response", is_uncertain=True)
        return {
            "status": "provider_accepted",
            "message_id": str(messages[0]["id"])
        }

class GmailTransport:
    def __init__(self, credential: Dict[str, Any], *, http_client: Optional[HTTPClient] = None):
        if not isinstance(credential, dict):
            raise ValueError("Credential must be a dictionary")
        allowed_keys = {"access_token", "email"}
        if set(credential) != allowed_keys:
            raise ValueError('Explicit Gmail credential fields required')
        self.access_token = checked_text(credential['access_token'])
        self.email = checked_text(credential['email'], 254).lower()
        if not EMAIL_REGEX.fullmatch(self.email):
            raise ValueError('Valid email required')
        self.http_client = http_client or HTTPClient()
        self.verified_email = None

    def verify_connection(self) -> Dict[str, Any]:
        self.verified_email = None
        path = "/gmail/v1/users/me/profile"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Accept": "application/json"
        }
        status, body = self.http_client.request("GET", GMAIL_API_HOST, path, headers)
        data = parse_json_response(status, body)
        try:
            verified_email = checked_text(data.get('emailAddress'), 254).lower()
        except ValueError:
            raise TransportError('Malformed Gmail profile') from None
        if verified_email != self.email:
            raise TransportError('Gmail identity mismatch')
        self.verified_email = verified_email
        return {
            "status": "verified",
            "email": self.email
        }

    def send(self, operation: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(operation, dict):
            raise ValueError("Operation must be a dictionary")
        if self.verified_email is None:
            raise TransportError('Gmail profile must be verified before sending')
        recipient = str(operation.get("recipient", "")).strip()
        subject = str(operation.get("subject", "")).strip()
        text = str(operation.get("text", ""))

        if not EMAIL_REGEX.match(recipient):
            raise ValueError("Invalid recipient email address")
        # Prevent header injection: no newlines in subject
        if "\r" in subject or "\n" in subject:
            raise ValueError("Subject contains disallowed newline characters (header injection check)")
        if not text:
            raise ValueError("Message body cannot be empty")

        msg = email.message.EmailMessage(policy=email.policy.default)
        msg["From"] = self.verified_email
        msg["To"] = recipient
        msg["Subject"] = subject
        msg.set_content(text)

        raw_bytes = msg.as_bytes()
        encoded = base64.urlsafe_b64encode(raw_bytes).decode("ascii").rstrip("=")
        body_bytes = json.dumps({"raw": encoded}).encode("utf-8")
        path = "/gmail/v1/users/me/messages/send"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
            "Accept": "application/json"
        }
        status, body = self.http_client.request("POST", GMAIL_API_HOST, path, headers, body=body_bytes)
        data = parse_json_response(status, body)
        msg_id = data.get("id")
        if not msg_id:
            raise TransportError("Missing message ID in Gmail send response")
        return {
            "status": "provider_accepted",
            "message_id": str(msg_id)
        }

def validate_redirect_uri(redirect_uri: str) -> None:
    checked_text(redirect_uri, 2048)
    parsed = urllib.parse.urlsplit(redirect_uri)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.username is not None
            or parsed.password is not None or parsed.query or parsed.fragment
            or '?' in redirect_uri or '#' in redirect_uri
            or '\\' in redirect_uri or '%' in redirect_uri
            or not parsed.path.startswith('/') or parsed.path.startswith('//')):
        raise ValueError('Exact HTTPS callback without credentials, query or fragment required')
    try:
        port = parsed.port
    except ValueError:
        raise ValueError('Invalid callback port') from None
    if port is not None and not 1 <= port <= 65535:
        raise ValueError('Invalid callback port')

def google_oauth_authorization_url(client_id: str, redirect_uri: str, state: str) -> str:
    validate_redirect_uri(redirect_uri)
    checked_text(client_id, 1024)
    checked_text(state, 256)
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(GMAIL_MINIMAL_SCOPES),
        "access_type": "offline",
        "prompt": "consent",
        "state": state
    }
    return f"{GOOGLE_AUTH_URL}?{urllib.parse.urlencode(params)}"

def google_oauth_exchange_code(client_id: str, client_secret: str, redirect_uri: str, code: str, *, http_client: Optional[HTTPClient] = None) -> Dict[str, Any]:
    validate_redirect_uri(redirect_uri)
    checked_text(client_id, 1024)
    checked_text(client_secret, 8192)
    checked_text(code, 8192)
    payload = {
        "client_id": client_id,
        "client_secret": client_secret,
        "redirect_uri": redirect_uri,
        "code": code,
        "grant_type": "authorization_code"
    }
    body_bytes = urllib.parse.urlencode(payload).encode("utf-8")
    headers = {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json"
    }
    client = http_client or HTTPClient()
    status, body = client.request("POST", GOOGLE_OAUTH_TOKEN_HOST, "/token", headers, body=body_bytes)
    data = parse_json_response(status, body)
    try:
        checked_text(data.get('access_token'))
        checked_text(data.get('refresh_token'), 16384)
        if (data.get('token_type') != 'Bearer' or type(data.get('expires_in')) is not int
                or not 1 <= data['expires_in'] <= 86400
                or type(data.get('scope')) is not str
                or len(data['scope']) > 2048
                or set(data['scope'].split(' ')) != set(GMAIL_MINIMAL_SCOPES)):
            raise ValueError('Invalid OAuth grant')
    except ValueError:
        # Missing refresh token requires fresh consent; never invent or borrow it.
        raise TransportError('OAuth grant invalid; fresh consent required') from None
    return {
        "access_token": data["access_token"],
        "token_type": data.get("token_type", "Bearer"),
        "expires_in": data.get("expires_in"),
        "refresh_token": data.get("refresh_token"),
        "scope": data.get("scope")
    }

def google_oauth_refresh_access(client_id: str, client_secret: str, refresh_token: str, *, http_client: Optional[HTTPClient] = None) -> Dict[str, Any]:
    if not client_id or not client_secret or not refresh_token:
        raise ValueError("client_id, client_secret, and refresh_token are required")
    payload = {
        "client_id": client_id,
        "client_secret": client_secret,
        "refresh_token": refresh_token,
        "grant_type": "refresh_token"
    }
    body_bytes = urllib.parse.urlencode(payload).encode("utf-8")
    headers = {
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json"
    }
    client = http_client or HTTPClient()
    status, body = client.request("POST", GOOGLE_OAUTH_TOKEN_HOST, "/token", headers, body=body_bytes)
    data = parse_json_response(status, body)
    if "access_token" not in data:
        raise TransportError("OAuth refresh did not return access_token")
    return {
        "access_token": data["access_token"],
        "token_type": data.get("token_type", "Bearer"),
        "expires_in": data.get("expires_in"),
        "scope": data.get("scope")
    }
