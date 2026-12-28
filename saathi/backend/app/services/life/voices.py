"""Two shows made from the farmer's own facts: the morning radio, and the crop that speaks for itself."""

from datetime import date

from app.agent.spoken import day as day_word
from app.agent.spoken import farm_words, hour, mandi, money, say
from app.core.clock import now, today
from app.domain import crops
from app.services import weather
from app.services.market import Market
from app.store import Doc

TOPICS = ("hello", "need", "water", "cut", "fear")


def due(tasks: list[Doc]) -> list[Doc]:
    return [task for task in tasks if task["day"] <= today().isoformat()]


def radio(market: Market, user: Doc, snap: Doc, sky: Doc | None, near: Doc, language: str) -> list[Doc]:
    """The show in order; every part is one or two spoken sentences with the facts it came from."""

    def tell(key: str, **values: object) -> str:
        return say(language, key, **values)

    clock = now().hour
    greet = "rd_morning" if clock < 12 else "rd_day" if clock < 17 else "rd_evening"
    name = str(user.get("name") or "").split(" ")[0] or tell("rd_friend")
    parts: list[Doc] = [{"kind": "hello", "text": tell(greet, name=name, date=_date(language))}]
    if sky and sky["days"]:
        first = sky["days"][0]
        wet = next((d for d in sky["days"][:4] if d["rain"] >= 2 and (d["chance"] or 0) >= 50), None)
        text = tell("rd_sky", high=round(first["max"]), low=round(first["min"]))
        text += " " + (tell("rain_on", day=day_word(language, wet["day"])) if wet else tell("no_rain"))
        if sky["warnings"]:
            text += " " + tell(
                f"rd_warn_{sky['warnings'][0]['kind']}", day=day_word(language, sky["warnings"][0]["day"])
            )
        elif sky.get("spray"):
            slot = sky["spray"][0]
            text += " " + tell(
                "spray",
                day=day_word(language, slot["from"]),
                **{"from": hour(language, slot["from"][11:16]), "to": hour(language, slot["to"][11:16])},
            )
        parts.append(
            {"kind": "sky", "text": text, "sky": first["sky"], "high": round(first["max"]), "low": round(first["min"])}
        )
    work = due(snap["tasks"])
    if work:
        names = "; ".join(farm_words(language, row["title"]) for row in work[:3])
        parts.append(
            {
                "kind": "work",
                "text": tell("rd_work", count=len(work), items=names),
                "rows": [row["title"] for row in work[:3]],
            }
        )
    else:
        parts.append({"kind": "work", "text": tell("rd_free"), "rows": []})
    here = (user["lat"], user["lon"]) if user.get("lat") else None
    grown = list(dict.fromkeys([*(row["crop"] for row in snap["crops"]), *(user.get("crops") or [])]))[:2]
    for crop in grown:
        quote = next(iter(market.quotes(crop, near=here, state=user.get("state") or "", limit=1)), None)
        if not quote:
            continue
        text = tell("price", crop=crops.label(crop, language), market=mandi(quote["name"]), price=money(quote["modal"]))
        if quote["day"] < today().isoformat():
            text += " " + tell("price_day", day=_date(language, quote["day"]))
        if quote.get("week") is not None and abs(quote["week"]) >= 1:
            text += " " + tell("rd_up" if quote["week"] > 0 else "rd_down", percent=f"{abs(quote['week']):g}")
        parts.append(
            {
                "kind": "price",
                "text": text,
                "crop": crop,
                "price": quote["modal"],
                "market": quote["name"],
                "week": quote.get("week"),
                "day": quote["day"],
                "spark": quote["spark"],
            }
        )
    alarm = next((row for row in near["rows"] if row["level"] == "stop"), None)
    if alarm:
        text = tell(
            "rd_near",
            problem=farm_words(language, alarm["problem"]),
            km=alarm["km"],
            crop=crops.label(alarm["crop"], language),
        )
        parts.append(
            {"kind": "near", "text": text, "problem": alarm["problem"], "km": alarm["km"], "demo": alarm["demo"]}
        )
    if snap["crops"]:
        row = snap["crops"][0]
        stage = row["stages"][row["stage"]]
        tip = stage["work"][today().toordinal() % len(stage["work"])]
        parts.append(
            {
                "kind": "tip",
                "text": tell(
                    "rd_tip",
                    crop=crops.label(row["crop"], language),
                    stage=farm_words(language, stage["name"]),
                    work=farm_words(language, tip),
                ),
                "crop": row["crop"],
                "source": crops.BY_ID[row["crop"]]["source"],
            }
        )
    parts.append({"kind": "bye", "text": tell("rd_bye")})
    return parts


def _date(language: str, value: str = "") -> str:
    when = date.fromisoformat(value) if value else today()
    return f"{when.day} {say(language, f'm{when.month}')}"


def mood(crop: Doc, sky: Doc | None, near: Doc) -> str:
    """The strongest feeling first: ready to cut, cold, hot, storm, thirsty, worried, else happy."""
    kinds = (
        {
            row["kind"]
            for row in (sky or {}).get("warnings", [])
            if row["day"] <= (sky or {})["days"][min(2, len(sky["days"]) - 1)]["day"]
        }
        if sky
        else set()
    )
    if crop["percent"] >= 97:
        return "ready"
    for kind, feeling in (("frost", "cold"), ("heat", "hot"), ("heavy_rain", "storm"), ("wind", "storm")):
        if kind in kinds:
            return feeling
    if sky and weather.irrigation(sky, crop["kc"], float(crop.get("acres") or 1))["level"] == "now":
        return "thirsty"
    if any(row["crop"] == crop["crop"] and row["level"] == "stop" for row in near["rows"]):
        return "worried"
    return "happy"


def crop_says(crop: Doc, sky: Doc | None, near: Doc, tasks: list[Doc], language: str) -> Doc:
    """What the plant says for each question, in the first person, from its stage, the soil water and the sky."""

    def tell(key: str, **values: object) -> str:
        return say(language, key, **values)

    feeling = mood(crop, sky, near)
    stage = crop["stages"][crop["stage"]]
    label = crops.label(crop["crop"], language)
    water = weather.irrigation(sky, crop["kc"], float(crop.get("acres") or 1)) if sky else None
    mine = [row for row in due(tasks) if row.get("crop") == crop["crop"]]
    alarm = next((row for row in near["rows"] if row["crop"] == crop["crop"]), None)
    work = farm_words(language, mine[0]["title"] if mine else stage["work"][0])
    lines = {
        "hello": " ".join(
            [
                tell("tk_hello", crop=label, age=crop["age"], stage=farm_words(language, stage["name"])),
                tell(f"tk_{feeling}"),
            ]
        ),
        "need": tell("tk_need_late" if mine else "tk_need", work=work),
        "water": tell(f"tk_water_{water['level']}", mm=round(water["daily_mm"])) if water else tell("tk_water_blind"),
        "cut": tell("tk_cut_now")
        if crop["percent"] >= 100
        else tell("tk_cut", days=max(1, crop["days"] - crop["age"]), day=_date(language, crop["harvest"])),
        "fear": tell("tk_fear", problem=farm_words(language, alarm["problem"]), km=alarm["km"])
        if alarm
        else tell("tk_fear_none"),
    }
    return {
        "crop": crop["crop"],
        "id": crop["id"],
        "age": crop["age"],
        "days": crop["days"],
        "percent": crop["percent"],
        "stage": stage["name"],
        "mood": feeling,
        "lines": lines,
        "water": water,
        "source": crops.BY_ID[crop["crop"]]["source"],
    }
