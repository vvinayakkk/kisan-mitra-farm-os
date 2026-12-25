"""Where each kind of information comes from, how fresh it is and what it cannot tell."""

from app.core.clock import today
from app.domain import crops
from app.store import Doc

OFFICIAL = "https://www.pmkisan.gov.in/"
IMAGERY = "https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9"


def _row(name: str, url: str, kind: str, proof: str = "") -> Doc:
    return {"name": name, "url": url, "type": kind, "proof": proof}


TOPICS: dict[str, list[Doc]] = {
    "prices": [_row("AGMARKNET, data.gov.in", "https://agmarknet.gov.in/", "official", "proofs/agmarknet.webp")],
    "weather": [_row("Open-Meteo", "https://open-meteo.com/", "forecast")],
    "land": [
        _row("Esri World Imagery", IMAGERY, "measured"),
        _row("ISRIC SoilGrids", "https://soilgrids.org/", "estimate"),
    ],
    "schemes": [_row("Official scheme websites", OFFICIAL, "official", "schemes/pmfby.webp")],
    "advice": [_row("ICAR and state farm university guides", "https://icar.org.in/", "general")],
    "market": [_row("Other farmers on this app", "", "people")],
}
PAGES = {
    "market": "prices", "price": "prices", "alerts": "prices", "weather": "weather", "land": "land",
    "schemes": "schemes", "forms": "schemes", "doctor": "advice", "crops": "advice", "tools": "advice",
    "exchange": "market",
}  # fmt: skip


def describe(market: object, topic: str) -> Doc:
    row: Doc = {"topic": topic, "sources": TOPICS[topic]}
    if topic == "prices":
        fresh = market.freshness()  # type: ignore[attr-defined]
        row |= {"as_of": fresh["as_of"], "count": int(fresh["rows"] or 0), "crops": len(crops.CROPS)}
    if topic == "weather":
        row["as_of"] = today().isoformat()
    return row
