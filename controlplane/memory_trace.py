from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from typing import Any


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@dataclass
class TraceEvent:
    stage: str
    action: str
    message: str
    details: dict[str, Any] = field(default_factory=dict)
    created_at: str = field(default_factory=_utc_now_iso)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class MemoryTrace:
    """Structured trace for showing when the memory system is working.

    This is the "proof of working" layer: every major step of the memory stack
    emits a stage/action log that can be shown to users or surfaced in UI.
    """

    def __init__(self, session_id: str = "default"):
        self.session_id = session_id
        self.events: list[TraceEvent] = []

    def record(self, *, stage: str, action: str, message: str, **details: Any) -> TraceEvent:
        event = TraceEvent(
            stage=stage,
            action=action,
            message=message,
            details=dict(details),
            created_at=_utc_now_iso(),
        )
        self.events.append(event)
        return event

    def thinking(self, *, message: str, **details: Any) -> TraceEvent:
        return self.record(stage="thinking", action="reason", message=message, **details)

    def compacting(self, *, message: str, **details: Any) -> TraceEvent:
        return self.record(stage="compacting", action="compact", message=message, **details)

    def merging(self, *, message: str, **details: Any) -> TraceEvent:
        return self.record(stage="merging", action="merge", message=message, **details)

    def assimilating(self, *, message: str, **details: Any) -> TraceEvent:
        return self.record(stage="assimilating", action="assimilate", message=message, **details)

    def verifying(self, *, message: str, **details: Any) -> TraceEvent:
        return self.record(stage="verification", action="verify", message=message, **details)

    def retrieving(self, *, message: str, **details: Any) -> TraceEvent:
        return self.record(stage="retrieval", action="retrieve", message=message, **details)

    def summary(self) -> dict[str, Any]:
        summary: dict[str, Any] = {
            "session_id": self.session_id,
            "total_events": len(self.events),
            "stages": {},
        }
        for event in self.events:
            summary["stages"].setdefault(event.stage, 0)
            summary["stages"][event.stage] += 1
        return summary

    def render(self) -> list[str]:
        lines: list[str] = []
        for event in self.events:
            details = ""
            if event.details:
                details = f" | {event.details}"
            lines.append(f"[{event.stage}] {event.action}: {event.message}{details}")
        return lines

    def export(self) -> list[dict[str, Any]]:
        return [event.to_dict() for event in self.events]


__all__ = ["MemoryTrace", "TraceEvent"]
