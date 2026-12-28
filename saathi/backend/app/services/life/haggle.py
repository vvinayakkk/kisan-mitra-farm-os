"""A practice trader. The numbers follow fixed rules from today's real price; only the wording is free."""

import random

from app.core.ids import new_id
from app.store import Doc

ROUNDS = 7
REASONS = {"quality": 0.16, "other_mandi": 0.2, "wait": 0.12, "bulk": 0.14, "none": 0.0}
LINES = {
    "open": "Ram Ram! For this lot I can give {price} a quintal.",
    "up": "All right, not {asked}. I will go up to {price}.",
    "firm": "{asked} is too much, my own costs are high. {price}, take it.",
    "angry": "{asked}? Nobody pays that here. {price} is my word.",
    "last": "Last price, {price}. Yes or no?",
    "deal": "Done, {price} a quintal. Load the truck!",
    "sure": "I already give {price}. Shall I load it?",
    "left": "Fine, take it to the mandi then. Ram Ram.",
    "walk": "Then keep your crop, I am going to the next cart.",
}


# Where each trader starts and ends as a share of the real price, his patience, and how fast he gives in.
TRADERS = {
    "kind": (0.84, 0.9, 1.0, 1.08, 80, 1.15),
    "sharp": (0.76, 0.83, 0.98, 1.05, 66, 0.95),
    "tough": (0.68, 0.75, 0.95, 1.02, 52, 0.8),
}


def start(crop: str, fair: float, market: str, day: str, qty: float = 20, who: str = "sharp") -> Doc:
    low, high, least, most, mood, _ = TRADERS.get(who, TRADERS["sharp"])
    dice = random.Random(new_id("hag"))
    return {
        "crop": crop,
        "who": who if who in TRADERS else "sharp",
        "qty": qty,
        "fair": round(fair),
        "market": market,
        "day": day,
        "top": _ten(fair * dice.uniform(least, most)),
        "offer": _ten(fair * dice.uniform(low, high)),
        "first": 0,
        "mood": mood,
        "round": 0,
        "used": [],
        "log": [],
        "done": "",
        "move": "open",
        "ask": _ten(fair * 1.06),
        "take": False,
    }


def advise(game: Doc) -> Doc:
    """What to ask next, and whether his offer is already worth taking."""
    fair, offer = game["fair"], game["offer"]
    left = max(0.0, 1 - game["round"] / (ROUNDS - 2))
    high = fair * 1.06
    game["ask"] = max(_ten(offer + 10), _ten(offer + (high - offer) * (0.25 + 0.75 * left)))
    game["take"] = offer >= fair * 0.985 or game["move"] == "last" and offer >= fair * 0.95
    return game


def _ten(value: float) -> int:
    return round(value / 10) * 10


def answer(state: Doc, asked: float | None, reason: str = "none", accept: bool = False) -> Doc:
    """The trader's next move. A fresh reason helps once; asking far too much costs patience."""
    game = {**state, "log": [*state["log"]], "used": [*state["used"]], "first": state["first"] or state["offer"]}
    if game["done"]:
        return game
    if accept:
        return _close(game, "deal", game["offer"])
    if asked and asked <= game["offer"]:
        return {**game, "move": "sure", "asked": _ten(asked), "take": True}
    asked = _ten(asked or game["offer"] * 1.12)
    fresh = reason in REASONS and reason != "none" and reason not in game["used"]
    if fresh:
        game["used"].append(reason)
    game["round"] += 1
    game["asked"] = asked
    far = asked > game["fair"] * 1.18
    game["mood"] = max(0, min(100, game["mood"] + (8 if fresh else -6) - (22 if far else 0)))
    if game["mood"] <= 12:
        return _close(game, "walk", 0)
    pull = 0.24 + (REASONS[reason] if fresh else 0) + game["mood"] / 600 - (0.2 if far else 0)
    goal = min(asked, game["top"])
    offer = _ten(
        game["offer"] + max(0, goal - game["offer"]) * max(0.05, pull) * TRADERS[game.get("who") or "sharp"][5]
    )
    if asked <= game["top"] and asked - offer <= game["fair"] * 0.015:
        return _close(game, "deal", asked)
    game["move"] = (
        "last" if game["round"] >= ROUNDS - 1 else "angry" if far else "up" if offer > game["offer"] else "firm"
    )
    game["offer"] = offer
    if game["round"] >= ROUNDS:
        return _close(game, "walk", 0)
    return advise(game)


def leave(state: Doc) -> Doc:
    """The farmer says no and goes. Refusing a price well below the market is a good move, so it scores."""
    game = {**state, "log": [*state["log"]], "first": state["first"] or state["offer"]}
    return game if game["done"] else _close(game, "left", 0)


def _close(game: Doc, how: str, price: float) -> Doc:
    game |= {"done": how, "move": how, "deal": round(price)}
    if how == "deal":
        # The market price earns 60, the most this trader would have paid 100, a fifth below the market nothing.
        fair, best = game["fair"], max(game["top"], game["fair"] * 1.01)
        share = 60 + 40 * (price - fair) / (best - fair) if price >= fair else 60 * (price / fair - 0.8) / 0.2
        game["offer"] = round(price)
        game["score"] = max(0, min(100, round(share)))
        game["gap"] = round((price - fair) * game["qty"])
    else:
        game["score"] = 60 if how == "left" and game["offer"] < game["fair"] * 0.95 else 0
    return game


def words(game: Doc) -> str:
    """The plain English line, used when the wording model is slow."""
    money = {key: f"₹{game.get(key) or 0:,.0f}" for key in ("offer", "asked")}
    return LINES[game["move"]].format(price=money["offer"], asked=money["asked"])
