import json
from contextlib import suppress

import orjson

MARK = "###"


class ReplySplitter:
    def __init__(self) -> None:
        self.text = ""
        self._emitted = 0
        self._split: int | None = None
        self._speech_only = False
        self._recovered_spoken = ""

    def feed(self, delta: str) -> str:
        self.text += delta
        if self._split is None and not self._speech_only:
            self._detect()
        if self._speech_only:
            return self._take(len(self.text.rstrip("#`")))
        if self._split is None:
            return ""
        return self._take(len(self.text.rstrip("#`")))

    def finish(self) -> str:
        if self._split is None and not self._speech_only:
            self._speech_only = not self.text.lstrip().startswith(("{", "`"))
            if not self._speech_only:
                start = self.text.find("{")
                if start >= 0:
                    try:
                        record, end = json.JSONDecoder().raw_decode(self.text[start:])
                    except ValueError:
                        return ""
                    tail = self.text[start + end :].strip().lstrip("`#").strip()
                    embedded = record.get("reply") if isinstance(record, dict) else None
                    self._recovered_spoken = tail or (embedded if isinstance(embedded, str) else "")
                    return self._recovered_spoken
        return (
            self._take(len(self.text), done=True)
            if self._split is not None or self._speech_only
            else self._recovered_spoken
        )

    @property
    def has_actions(self) -> bool:
        """The whole action part has arrived."""
        return self._split is not None

    @property
    def spoken(self) -> str:
        if self._speech_only:
            return self.text.strip().strip("#`").strip()
        return self.text[self._split + len(MARK) :].strip() if self._split is not None else self._recovered_spoken

    def actions(self) -> object:
        head = self.text[: self._split] if self._split is not None else ("" if self._speech_only else self.text)
        start, end = head.find("{"), head.rfind("}")
        if start < 0 or end <= start:
            return self._recover()
        try:
            return orjson.loads(head[start : end + 1])
        except orjson.JSONDecodeError:
            return self._recover()

    def _recover(self) -> object:
        """Read each action on its own, so one missing bracket does not lose the others."""
        found: list[object] = []
        at = self.text.find('"type"')
        while at >= 0:
            start = self.text.rfind("{", 0, at)
            end = at + 6
            if start >= 0:
                with suppress(ValueError):
                    record, size = json.JSONDecoder().raw_decode(self.text[start:])
                    found.append(record)
                    end = start + size
            at = self.text.find('"type"', max(end, at + 6))
        return found

    def _detect(self) -> None:
        stripped = self.text.lstrip()
        if not stripped:
            return
        if not stripped.startswith(("{", "`")):
            self._speech_only = True
            return
        index = self.text.find(MARK)
        if index >= 0:
            self._split = index
            self._emitted = index + len(MARK)

    def _take(self, until: int, done: bool = False) -> str:
        # Some replies start over with a second action block or mark; the first one is the answer.
        begun = self._split + len(MARK) if self._split is not None else 0
        spoken = self.text[begun:]
        first = len(spoken) - len(spoken.lstrip())
        again = [at for at in (spoken.find(MARK, first + 1), spoken.find('{"actions"', first + 1)) if at > first]
        # A "{" at the end may be the start of such a block, so it waits for the next piece.
        brace = spoken.rfind("{", first + 1)
        if not done and brace > first and '{"actions"'.startswith(spoken[brace:].rstrip()):
            again.append(brace)
        until = min([until, *(begun + at for at in again)])
        if until <= self._emitted:
            return ""
        chunk = self.text[self._emitted : until]
        self._emitted = until
        return chunk
