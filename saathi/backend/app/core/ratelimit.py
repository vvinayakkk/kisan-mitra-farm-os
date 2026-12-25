import time
from dataclasses import dataclass, field


@dataclass
class TokenBucket:
    capacity: float
    refill_per_second: float
    _buckets: dict[str, tuple[float, float]] = field(default_factory=dict)

    def allow(self, key: str) -> bool:
        moment = time.monotonic()
        tokens, last = self._buckets.get(key, (self.capacity, moment))
        tokens = min(self.capacity, tokens + (moment - last) * self.refill_per_second)
        if tokens < 1:
            self._buckets[key] = (tokens, moment)
            return False
        self._buckets[key] = (tokens - 1, moment)
        if len(self._buckets) > 50_000:
            self._buckets.clear()
        return True
