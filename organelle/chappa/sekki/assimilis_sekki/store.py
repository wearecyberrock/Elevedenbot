"""Sekki's store: Vigil SOC's own SQLAlchemy models (findings, MITRE predictions, cases) on SQLite.

Vigil is written for Postgres. Rather than editing its models, adapt() swaps the few Postgres-only column
types for portable ones before any table is used: JSONB and ARRAY become JSON, UUID becomes Uuid, and
Postgres defaults (now(), '...'::jsonb casts) become SQLite ones. Lists stored in JSON columns lose
in-place change tracking, so Sekki always assigns a new list instead of appending in place.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg
from sqlalchemy.orm import Session

from . import ENGINE  # noqa: F401  (puts the Vigil engine on sys.path)

STATE_DIR = Path(os.environ.get('ASSIMILIS_SEKKI_STATE_DIR', '/var/lib/assimilis-sekki'))
VIGIL_TABLES = ('findings', 'finding_mitre_predictions', 'cases', 'case_findings')

sekki_meta = sa.MetaData()
settings_table = sa.Table(
    'sekki_settings', sekki_meta,
    sa.Column('key', sa.String(64), primary_key=True),
    sa.Column('value', sa.Text, nullable=False),
)
actions_table = sa.Table(
    'sekki_actions', sekki_meta,
    sa.Column('id', sa.Integer, primary_key=True, autoincrement=True),
    sa.Column('case_id', sa.String(50), nullable=False, index=True),
    sa.Column('finding_id', sa.String(50), nullable=True),
    sa.Column('kind', sa.String(40), nullable=False),
    sa.Column('label', sa.Text, nullable=False),
    sa.Column('commands', sa.JSON, nullable=False),
    sa.Column('status', sa.String(20), nullable=False, default='proposed'),  # proposed, applied, failed, dismissed
    sa.Column('created_at', sa.DateTime, nullable=False),
    sa.Column('decided_at', sa.DateTime, nullable=True),
    sa.Column('result', sa.Text, nullable=True),
)

_adapted = False


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def adapt():
    """Make Vigil's models portable to SQLite (idempotent)."""
    global _adapted
    if _adapted:
        return
    import core.storage.models  # noqa: F401  registers every Vigil model
    from core.storage.models.base import Base
    for table in Base.metadata.tables.values():
        for column in table.columns:
            if isinstance(column.type, (sa.ARRAY, pg.ARRAY, pg.JSONB)):
                column.type = sa.JSON()
            elif isinstance(column.type, pg.UUID):
                column.type = sa.Uuid(as_uuid=getattr(column.type, 'as_uuid', True))
            default = column.server_default
            arg = getattr(default, 'arg', None)
            text = str(getattr(arg, 'text', arg)) if arg is not None else ''
            if text.strip().lower() == 'now()':
                column.server_default = sa.DefaultClause(sa.text('CURRENT_TIMESTAMP'))
            elif '::' in text:
                column.server_default = sa.DefaultClause(sa.text(text.split('::')[0]))
    _adapted = True


def models():
    adapt()
    from core.storage.models.case import Case
    from core.storage.models.finding import Finding, FindingMitrePrediction
    from core.storage.models.base import case_findings
    return Finding, FindingMitrePrediction, Case, case_findings


def open_db(path: Path | None = None) -> sa.Engine:
    adapt()
    from core.storage.models.base import Base
    path = Path(path or STATE_DIR / 'sekki.sqlite')
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    engine = sa.create_engine('sqlite:///%s' % path, future=True)
    with engine.begin() as conn:
        conn.exec_driver_sql('PRAGMA journal_mode=WAL')
    Base.metadata.create_all(engine, tables=[Base.metadata.tables[n] for n in VIGIL_TABLES])
    from . import control  # noqa: F401  registers Sekki's request log table
    sekki_meta.create_all(engine)
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass
    return engine


def get_setting(engine: sa.Engine, key: str, default=None):
    with engine.connect() as conn:
        row = conn.execute(sa.select(settings_table.c.value).where(settings_table.c.key == key)).first()
    return json.loads(row[0]) if row else default


def set_setting(engine: sa.Engine, key: str, value) -> None:
    with engine.begin() as conn:
        conn.execute(settings_table.delete().where(settings_table.c.key == key))
        conn.execute(settings_table.insert().values(key=key, value=json.dumps(value)))


def session(engine: sa.Engine) -> Session:
    return Session(engine, expire_on_commit=False)
