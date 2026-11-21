"""Apache Superset (the real app, Apache-2.0) as Assimilis runs it: installed natively, no Docker (owner, 2026-11-21).

Its state lives in SUPERSET_HOME (/var/lib/assimilis-superset): the metadata database and the secret key, which
install.sh creates once and never prints. nginx in front (nginx-superset-8446.conf) gates it to the owner and sets
the security headers, including the frame-ancestors that let the Assimilis navbar show it.
"""
import os
from pathlib import Path

STATE = Path(os.environ.get("SUPERSET_HOME", "/var/lib/assimilis-superset"))

SECRET_KEY = (STATE / "secret_key").read_text(encoding="utf-8").strip()
SQLALCHEMY_DATABASE_URI = "sqlite:///" + str(STATE / "superset.db")

# Behind nginx on https://<host>:8446: trust its X-Forwarded-* headers.
ENABLE_PROXY_FIX = True
# Talisman would send X-Frame-Options: SAMEORIGIN, which stops the navbar (another port) from showing Superset.
# nginx sends Content-Security-Policy frame-ancestors and the other headers instead.
TALISMAN_ENABLED = False
WTF_CSRF_ENABLED = True
SESSION_COOKIE_SECURE = os.environ.get("SUPERSET_COOKIE_SECURE", "1") == "1"
SESSION_COOKIE_SAMESITE = "Lax"

# Small server: no Celery, a local cache.
CACHE_CONFIG = {"CACHE_TYPE": "SimpleCache", "CACHE_DEFAULT_TIMEOUT": 300}
DATA_CACHE_CONFIG = CACHE_CONFIG
ROW_LIMIT = 5000
