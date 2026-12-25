import re

_BOUNDARY = re.compile(r"(?<=[.!?।॥])\s+|\n+")
_SOFT = re.compile(r"[,;:]\s+")


class SentenceBuffer:
    def __init__(self, min_chars: int = 10, first_limit: int = 70, limit: int = 240) -> None:
        self._pending = ""
        self._min_chars = min_chars
        self._first_limit = first_limit
        self._limit = limit
        self._emitted = 0

    def feed(self, text: str) -> list[str]:
        self._pending += text
        parts = _BOUNDARY.split(self._pending)
        self._pending = parts.pop()
        ready = self._chop(self._merge(parts))
        if not ready:
            ready = self._chop_pending()
        self._emitted += len(ready)
        return ready

    def flush(self) -> list[str]:
        rest, self._pending = self._pending.strip(), ""
        chunks = self._chop([rest]) if rest else []
        self._emitted += len(chunks)
        return chunks

    def _limit_for(self, position: int) -> int:
        return self._first_limit if self._emitted + position == 0 else self._limit

    def _cut(self, text: str) -> int | None:
        return next((m.end() for m in _SOFT.finditer(text) if m.start() >= self._min_chars), None)

    def _chop(self, sentences: list[str]) -> list[str]:
        chunks: list[str] = []
        for sentence in sentences:
            cut = self._cut(sentence) if len(sentence) > self._limit_for(len(chunks)) else None
            if cut and len(sentence) - cut >= self._min_chars:
                chunks += [sentence[:cut].strip(), sentence[cut:].strip()]
            else:
                chunks.append(sentence)
        return chunks

    def _chop_pending(self) -> list[str]:
        if len(self._pending) <= self._limit_for(0):
            return []
        cut = self._cut(self._pending)
        if not cut:
            return []
        head, self._pending = self._pending[:cut].strip(), self._pending[cut:]
        return [head]

    def _merge(self, parts: list[str]) -> list[str]:
        ready: list[str] = []
        carry = ""
        for part in (piece.strip() for piece in parts):
            if not part:
                continue
            carry = f"{carry} {part}".strip()
            if len(carry) >= self._min_chars:
                ready.append(carry)
                carry = ""
        if carry:
            self._pending = f"{carry} {self._pending.lstrip()}"
        return ready
