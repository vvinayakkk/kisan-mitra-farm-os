import time
from collections.abc import Sequence


class KeyPool:
    def __init__(self, keys: Sequence[str], cooldown: float = 20.0) -> None:
        self._keys = list(dict.fromkeys(key for key in keys if key))
        self._cooldown = cooldown
        self._cursor = 0
        self._resting: dict[str, float] = {}

    def __len__(self) -> int:
        return len(self._keys)

    def order(self) -> list[str]:
        if not self._keys:
            return []
        start = self._cursor % len(self._keys)
        self._cursor += 1
        rotated = self._keys[start:] + self._keys[:start]
        moment = time.monotonic()
        ready = [key for key in rotated if self._resting.get(key, 0) <= moment]
        resting = sorted((key for key in rotated if key not in ready), key=lambda key: self._resting[key])
        return ready or resting[:2]

    def rest(self, key: str, seconds: float | None = None) -> None:
        self._resting[key] = time.monotonic() + (seconds if seconds is not None else self._cooldown)

    def healthy(self) -> int:
        moment = time.monotonic()
        return sum(1 for key in self._keys if self._resting.get(key, 0) <= moment)
