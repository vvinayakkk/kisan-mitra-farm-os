from datetime import date, datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


def now() -> datetime:
    return datetime.now(IST)


def today() -> date:
    return now().date()


def iso_now() -> str:
    return now().isoformat(timespec="seconds")


def next_revision(candidate: str, previous: str | None) -> str:
    if previous is None:
        return candidate
    latest = datetime.fromisoformat(previous)
    if datetime.fromisoformat(candidate) > latest:
        return candidate
    return (latest + timedelta(microseconds=1)).isoformat(timespec="microseconds")
