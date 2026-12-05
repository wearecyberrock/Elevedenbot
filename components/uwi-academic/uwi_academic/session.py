"""Moodle session management and authentication handler for UWI Mona VLE.
Maintains persistent session cookies, detects expired sessions, and raises HumanInterventionRequired when MFA or CAPTCHA is detected.
"""
from __future__ import annotations

import re
import time
from typing import Optional, Tuple
import requests

from .vault import UwiVault, UwiCredentials

DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36 (Assimilis Academic Intelligence; UWI Mona VLE)"
)


class HumanInterventionRequired(Exception):
    """Raised when Mona VLE demands human interaction (e.g. CAPTCHA, MFA, policy approval)."""
    pass


class AuthenticationFailed(Exception):
    """Raised when invalid credentials or login rejection occurs."""
    pass


class UwiSessionManager:
    def __init__(self, vault: Optional[UwiVault] = None):
        self.vault = vault or UwiVault()
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": DEFAULT_USER_AGENT})
        self.sesskey: Optional[str] = None
        self.current_user: Optional[str] = None

    def _extract_sesskey(self, html: str) -> Optional[str]:
        match = re.search(r'\"sesskey\":\s*\"([^\"]+)\"', html)
        if match:
            return match.group(1)
        match_form = re.search(r'name=\"sesskey\"\s+value=\"([^\"]+)\"', html)
        if match_form:
            return match_form.group(1)
        return None

    def check_human_intervention(self, html: str, url: str) -> None:
        """Inspects response for MFA, CAPTCHA, or mandatory policy agreements."""
        lower = html.lower()
        if "captcha" in lower or "recaptcha" in lower or "turnstile" in lower:
            raise HumanInterventionRequired("CAPTCHA challenge detected on UWI Mona VLE. Human assistance required.")
        if "multi-factor" in lower or "enter code" in lower or "verification code" in lower or "two-step" in lower:
            raise HumanInterventionRequired("Multi-Factor Authentication (MFA) challenge encountered on Mona VLE.")
        if "user must change password" in lower or "forced password change" in lower:
            raise HumanInterventionRequired("Account requires manual password change on Mona VLE.")
        if "user/policy.php" in url.lower() or "you must agree to this policy" in lower:
            raise HumanInterventionRequired("Moodle policy consent required before proceeding.")

    def is_session_valid(self) -> bool:
        """Verifies if current session is authenticated by testing my/courses.php."""
        if not self.session.cookies:
            return False
        try:
            r = self.session.get("https://vle.mona.uwi.edu/my/courses.php", allow_redirects=True, timeout=12)
            if r.status_code == 200 and "/login/index.php" not in r.url:
                sess = self._extract_sesskey(r.text)
                if sess:
                    self.sesskey = sess
                    return True
        except Exception:
            return False
        return False

    def authenticate(self, force_refresh: bool = False) -> Tuple[requests.Session, str]:
        """
        Authenticates against Mona VLE.
        First tries to reuse cached session cookies.
        If invalid or forced, performs full login handshake via Vault credentials.
        """
        creds = self.vault.load_credentials()

        if not force_refresh:
            cached = self.vault.load_session_cookies(max_age_seconds=14400)
            if cached:
                cookies, sess = cached
                self.session.cookies.update(cookies)
                if self.is_session_valid():
                    self.sesskey = sess or self.sesskey
                    return self.session, self.sesskey or ""

        # Fresh authentication flow
        self.session.cookies.clear()
        login_url = f"{creds.vle_base_url.rstrip('/')}/login/index.php"

        try:
            r_get = self.session.get(login_url, timeout=15)
        except requests.RequestException as e:
            raise ConnectionError(f"Failed to reach Mona VLE login page: {e}") from e

        self.check_human_intervention(r_get.text, r_get.url)

        # Extract CSRF login token
        token_match = re.search(r'name=\"logintoken\"\s+value=\"([^\"]+)\"', r_get.text)
        logintoken = token_match.group(1) if token_match else ""

        payload = {
            "username": creds.username,
            "password": creds.password,
            "logintoken": logintoken,
        }

        try:
            r_post = self.session.post(login_url, data=payload, allow_redirects=True, timeout=20)
        except requests.RequestException as e:
            raise ConnectionError(f"Failed to submit login credentials: {e}") from e

        self.check_human_intervention(r_post.text, r_post.url)

        # Verification check
        if "/login/index.php" in r_post.url:
            # Login failed or bounced back
            err_match = re.search(r'class=\"alert alert-danger[^>]*>(.*?)</div>', r_post.text, re.DOTALL)
            err_msg = re.sub(r'<[^>]+>', ' ', err_match.group(1)).strip() if err_match else "Invalid login credentials."
            raise AuthenticationFailed(f"Mona VLE authentication rejected: {err_msg}")

        # Extract sesskey
        sess = self._extract_sesskey(r_post.text)
        if not sess:
            # Try fetching my/courses.php to get sesskey
            r_courses = self.session.get(f"{creds.vle_base_url.rstrip('/')}/my/courses.php", timeout=15)
            sess = self._extract_sesskey(r_courses.text)

        if not sess:
            raise AuthenticationFailed("Authenticated but failed to retrieve Moodle session key (sesskey).")

        self.sesskey = sess
        # Cache cookies for reuse
        cookie_dict = requests.utils.dict_from_cookiejar(self.session.cookies)
        self.vault.save_session_cookies(cookie_dict, sess)

        return self.session, self.sesskey
