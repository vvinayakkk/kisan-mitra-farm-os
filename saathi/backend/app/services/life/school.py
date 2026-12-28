"""Short lessons for the crop in the field, made only from the sourced crop, disease and rule data."""

import random
import re

from app.agent.spoken import farm_words, money, say
from app.domain import crops
from app.services import doctor, farm
from app.services.life import labels
from app.store import Doc

COLOURS = ("red", "yellow", "blue", "green")
PASS = 0.6


def _quiz(dice: random.Random, ask: str, right: str, wrong: list[str]) -> Doc | None:
    options = [right, *[text for text in dict.fromkeys(wrong) if text != right and not _same(text, right)][:2]]
    if len(options) < 2:
        return None
    dice.shuffle(options)
    return {"ask": ask, "options": options, "answer": options.index(right)}


def _same(one: str, other: str) -> bool:
    """Two answers that share a main word, such as "weed" and "weed by 30 days", cannot both be offered."""
    a, b = ({word for word in re.findall(r"\w+", text.casefold()) if len(word) > 3} for text in (one, other))
    return bool(a & b) and not any(char.isdigit() for char in one + other)


def _near(value: float, *shares: float) -> list[float]:
    return [round(value * share, 1) for share in shares]


def _prevent(row: Doc, crop: str) -> str:
    """A disease shared by two crops must not teach the other crop's work."""
    fits = [
        text for text in row["prevent"] if crop in ("potato", "ginger", "turmeric") or "tuber" not in text.casefold()
    ]
    return (fits or row["prevent"])[0]


def lessons(crop: str, stage: int, language: str) -> list[Doc]:
    """The lessons for one crop, the one for today's stage first."""
    info, label = crops.BY_ID[crop], crops.label(crop, language)

    def tell(key: str, **values: object) -> str:
        return say(language, key, crop=label, **values)

    def words(text: str) -> str:
        return farm_words(language, text)

    dice = random.Random(f"{crop}{stage}")
    now = info["stages"][min(stage, len(info["stages"]) - 1)]
    elsewhere = [
        work
        for row in info["stages"]
        if row is not now
        for work in row["work"]
        if not any(_same(work, mine) or work == mine for mine in now["work"])
    ]
    dice.shuffle(elsewhere)
    after = info["stages"][stage + 1]["name"] if stage + 1 < len(info["stages"]) else ""
    rows: list[Doc] = [
        {
            "id": f"{crop}_stage_{stage}",
            "art": "stage",
            "title": tell("sl_stage", stage=words(now["name"])),
            "cards": [
                tell("sl_stage_now", stage=words(now["name"]), days=now["days"]),
                *([tell("sl_stage_work", work=", ".join(words(work) for work in now["work"]))] if now["work"] else []),
            ],
            "quiz": [
                _quiz(
                    dice,
                    tell("sl_stage_q", stage=words(now["name"])),
                    words(now["work"][0]),
                    [words(work) for work in elsewhere],
                ),
                _quiz(
                    dice,
                    tell("sl_next_q", stage=words(now["name"])),
                    words(after),
                    [words(row["name"]) for row in info["stages"] if row["name"] not in (after, now["name"])],
                )
                if after
                else None,
            ],
            "source": info["source"],
        }
    ]
    bags = {row["name"]: row["bags"] for row in farm.fertiliser(crop, 1)["items"]}
    # Pulses need almost no urea, so their question is about DAP.
    main = "Urea" if bags["Urea"] >= 0.5 else "DAP"
    dose = tell("sl_food_dose", urea=f"{bags['Urea']:g}", dap=f"{bags['DAP']:g}", mop=f"{bags['MOP']:g}")
    rows.append(
        {
            "id": f"{crop}_food",
            "art": "food",
            "title": tell("sl_food"),
            "cards": [
                tell("sl_food_npk", n=info["npk_kg_acre"][0], p=info["npk_kg_acre"][1], k=info["npk_kg_acre"][2]),
                dose,
                tell("sl_food_test"),
            ],
            "quiz": [
                _quiz(
                    dice,
                    tell("sl_food_q" if main == "Urea" else "sl_dap_q"),
                    f"{bags[main]:g}",
                    [f"{value:g}" for value in _near(bags[main], 2.5, 0.3)],
                )
            ],
            "source": info["source"],
        }
    )
    rows.append(
        {
            "id": f"{crop}_water",
            "art": "water",
            "title": tell("sl_water"),
            "cards": [
                tell("sl_water_all", mm=info["water_mm"]),
                tell("sl_water_mm"),
                tell("sl_water_soil", soil=words(info["soil"])),
            ],
            "quiz": [
                _quiz(
                    dice,
                    tell("sl_water_q"),
                    f"{info['water_mm']} mm",
                    [f"{round(info['water_mm'] * share, -1):.0f} mm" for share in (0.35, 2.4)],
                ),
                _quiz(dice, tell("sl_mm_q"), money(4047), [money(400), money(40000)]),
            ],
            "source": info["source"],
        }
    )
    mine = [row for row in doctor.DISEASES if crop in row["crops"]]
    rest = [row for row in doctor.DISEASES if crop not in row["crops"]]
    for row in mine[:4]:
        others = dice.sample(rest, 2)
        rows.append(
            {
                "id": f"{crop}_{row['id']}",
                "art": "enemy",
                "title": words(row["name"]),
                "kind": row["kind"],
                "care": row["id"],
                "cards": [
                    tell("sl_signs", signs=", ".join(words(text) for text in row["symptoms"][:2])),
                    tell("sl_spread", how=words(row["spread"])),
                    tell("sl_do", work=words(row["now"][0])),
                    tell("sl_later", work=words(_prevent(row, crop))),
                ],
                "quiz": [
                    _quiz(
                        dice,
                        tell("sl_sign_q", problem=words(row["name"])),
                        words(row["symptoms"][0]),
                        [words(other["symptoms"][0]) for other in others],
                    ),
                    _quiz(
                        dice, tell("sl_first_q"), words(row["now"][0]), [tell("sl_wrong_wait"), tell("sl_wrong_dose")]
                    ),
                ],
                "source": doctor.cited(row, crop)["source"],
            }
        )
    limited = [row for row in labels.LAW["restricted"] if crop in row["crops"] or "*" in row["crops"]]
    rows.append(
        {
            "id": "spray_safe",
            "art": "spray",
            "title": tell("sl_spray"),
            "cards": [
                tell("sl_spray_colour"),
                tell("sl_spray_wear"),
                tell("sl_spray_law", name=limited[0]["name"], rule=words(limited[0]["rule"]))
                if limited
                else tell("sl_spray_label"),
            ],
            "quiz": [
                _quiz(dice, tell("sl_spray_q"), tell("co_red"), [tell("co_blue"), tell("co_green")]),
                _quiz(dice, tell("sl_wind_q"), tell("sl_wind_yes"), [tell("sl_wind_no"), tell("sl_wind_rain")]),
            ],
            "source": labels.LAW["source"],
        }
    )
    rows.append(
        {
            "id": "insured",
            "art": "cover",
            "title": tell("sl_cover"),
            "cards": [tell("sl_cover_72"), tell("sl_cover_how"), tell("sl_cover_photo")],
            "quiz": [
                _quiz(dice, tell("sl_cover_q"), tell("sl_hours", n=72), [tell("sl_days", n=15), tell("sl_days", n=30)])
            ],
            "source": {"name": "Pradhan Mantri Fasal Bima Yojana", "url": "https://pmfby.gov.in/"},
        }
    )
    if minimum := crops.msp(crop):
        rows.append(
            {
                "id": f"{crop}_price",
                "art": "price",
                "title": tell("sl_price"),
                "cards": [
                    tell("sl_price_msp", price=money(minimum["price"])),
                    tell("sl_price_cuts"),
                    tell("sl_price_day"),
                ],
                "quiz": [
                    _quiz(
                        dice,
                        tell("sl_price_q"),
                        f"₹{money(minimum['price'])}",
                        [f"₹{money(round(minimum['price'] * share, -1))}" for share in (0.6, 1.5)],
                    )
                ],
                "source": {
                    "name": "Cabinet Committee on Economic Affairs, MSP",
                    "url": minimum["url"] or "https://pib.gov.in/",
                },
            }
        )
    for row in rows:
        row["quiz"] = [quiz for quiz in row["quiz"] if quiz]
    return rows


def progress(rows: list[Doc], done: list[Doc]) -> list[Doc]:
    """Marks each lesson with its best score and whether its badge was earned."""
    best = {row["key"]: row for row in done}
    for row in rows:
        mark = best.get(row["id"]) or {}
        row["score"], row["badge"] = mark.get("score"), bool(mark.get("badge"))
    return rows


def judge(lesson: Doc, answers: list[int]) -> Doc:
    right = sum(quiz["answer"] == answer for quiz, answer in zip(lesson["quiz"], answers, strict=False))
    return {"score": right, "total": len(lesson["quiz"]), "badge": right >= PASS * len(lesson["quiz"])}
