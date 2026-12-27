"""Signs read from the problem book, and the plain work rules behind the weather planner."""

from datetime import datetime, timedelta

from app.services import doctor, weather


def hours(count: int = 72, **change: float) -> list[dict]:
    begin = datetime(2026, 7, 1)
    usual = {"temp": 26, "humidity": 55, "chance": 0, "rain": 0, "wind": 8, "sky": "clear", **change}
    return [{"time": (begin + timedelta(hours=n)).strftime("%Y-%m-%dT%H:00"), **usual} for n in range(count)]


def day(n: int, **change: float) -> dict:
    return {"day": f"2026-07-{n + 1:02d}", "max": 30, "min": 20, "rain": 0, "chance": 0, "wind": 10, **change}


def test_every_sign_can_be_pointed_at() -> None:
    for disease in doctor.DISEASES:
        assert {mark["sign"] for mark in disease["marks"]} == set(range(len(disease["symptoms"]))), disease["id"]
        assert all(mark["part"] in doctor.PARTS and mark["look"] in doctor.LOOKS for mark in disease["marks"])


def test_signs_land_on_the_right_part() -> None:
    def seen(problem: str) -> set[tuple[str, str]]:
        return {(mark["part"], mark["look"]) for mark in doctor.BY_ID[problem]["marks"]}

    assert ("leaf", "rings") in seen("potato_early_blight")
    assert ("under", "mould") in seen("potato_late_blight") and ("leaf", "mould") not in seen("potato_late_blight")
    assert ("fruit", "holes") in seen("tomato_fruit_borer")
    assert ("root", "rot") in seen("ginger_soft_rot")
    assert doctor.BY_ID["rice_blast"]["wet"] and not doctor.BY_ID["onion_thrips"]["wet"]
    assert "marks" not in doctor.cited(doctor.BY_ID["rice_blast"], "rice")


def test_spray_letters_agree_with_spray_windows() -> None:
    rows = hours()
    for row in rows[30:33]:
        row["rain"] = 2
    letters = weather.work_plan(rows, [day(n) for n in range(7)])["spray"]["hours"]
    for window in weather.spray_windows(rows):
        inside = [c for c, row in zip(letters, rows, strict=True) if window["from"] <= row["time"] < window["to"]]
        assert inside and set(inside) == {"g"}
    assert letters[30] == "r" and letters[2] == "n"


def test_days_follow_rain_and_wind() -> None:
    days = [day(n) for n in range(7)]
    days[5] = day(5, rain=30, chance=90)
    days[6] = day(6, wind=60)
    plan = weather.work_plan(hours(), days)
    assert plan["harvest"]["days"] == "gggggrw"
    assert weather.work_plan(hours(74), days)["dry"]["days"][3] == "g"
    assert weather.work_plan(hours(wind=20), days)["spray"]["days"][:3] == "www"
    assert weather.work_plan(hours(humidity=90), days)["dry"]["days"][0] == "d"
