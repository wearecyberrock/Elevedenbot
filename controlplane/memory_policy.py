from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Any


@dataclass
class MemoryDecision:
    action: str
    reason: str
    target_id: str | None = None
    trust: float | None = None
    confidence: float | None = None
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class MemoryPolicyEngine:
    """Simple policy engine for promotion, compaction, quarantine, and archive."""

    def __init__(self, *, min_trust: float = 0.6, min_confidence: float = 0.55, max_versions: int = 5):
        self.min_trust = float(min_trust)
        self.min_confidence = float(min_confidence)
        self.max_versions = int(max_versions)

    def evaluate(self, item: Any) -> MemoryDecision:
        if item.state == "archived":
            return MemoryDecision(action="keep", reason="already archived", target_id=item.id, trust=item.trust, confidence=item.confidence)
        if item.trust < self.min_trust or item.confidence < self.min_confidence:
            return MemoryDecision(action="archive", reason="below trust/confidence threshold", target_id=item.id, trust=item.trust, confidence=item.confidence)
        if item.version > self.max_versions:
            return MemoryDecision(action="compact", reason="version budget exceeded", target_id=item.id, trust=item.trust, confidence=item.confidence)
        return MemoryDecision(action="keep", reason="active and above threshold", target_id=item.id, trust=item.trust, confidence=item.confidence)

    def should_compact(self, item: Any) -> bool:
        return item.version >= self.max_versions or len(item.content) > 1600 or len(item.summary) > 300

    def should_archive(self, item: Any) -> bool:
        return item.trust < self.min_trust or item.confidence < self.min_confidence

    def should_promote(self, item: Any) -> bool:
        return item.trust >= self.min_trust and item.confidence >= self.min_confidence and item.state == "active"
