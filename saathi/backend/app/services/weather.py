"""Forecast from Open-Meteo plus farm readings worked out from it (spray hours, water need, rain warnings)."""

import time

import httpx

from app.core.clock import now
from app.core.http import client
from app.store import Doc

URL = "https://api.open-meteo.com/v1/forecast"
SOURCE = {"name": "Open-Meteo forecast", "url": "https://open-meteo.com/"}
CACHE_SECONDS = 1800
_cache: dict[tuple[float, float], tuple[float, Doc]] = {}

CONDITIONS = {
    0: "clear", 1: "clear", 2: "cloudy", 3: "cloudy", 45: "fog", 48: "fog", 51: "drizzle", 53: "drizzle",
    55: "drizzle", 61: "rain", 63: "rain", 65: "heavy_rain", 66: "rain", 67: "heavy_rain", 71: "snow", 73: "snow",
    75: "snow", 77: "snow", 80: "rain", 81: "rain", 82: "heavy_rain", 85: "snow", 86: "snow", 95: "storm",
    96: "storm", 99: "storm",
}  # fmt: skip


async def forecast(lat: float, lon: float) -> Doc | None:
    key = (round(lat, 2), round(lon, 2))
    held = _cache.get(key)
    if held and time.time() - held[0] < CACHE_SECONDS:
        return held[1]
    query = {
        "latitude": key[0],
        "longitude": key[1],
        "timezone": "Asia/Kolkata",
        "forecast_days": 7,
        "past_days": 5,
        "current": "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,"
        "weather_code,soil_moisture_3_to_9cm,soil_temperature_6cm",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,"
        "precipitation_probability_max,et0_fao_evapotranspiration,wind_speed_10m_max,sunrise,sunset",
    }
    try:
        response = await client().get(URL, params=query, timeout=6)
        response.raise_for_status()
        data = _shape(response.json())
    except (httpx.HTTPError, ValueError, KeyError):
        return held[1] if held else None
    if len(_cache) > 2000:
        _cache.clear()
    _cache[key] = (time.time(), data)
    return data


def _shape(raw: Doc) -> Doc:
    moment = now()
    today = moment.date().isoformat()
    hour_key = moment.strftime("%Y-%m-%dT%H:00")
    h, d = raw["hourly"], raw["daily"]
    start = h["time"].index(hour_key) if hour_key in h["time"] else 0
    hours = [
        {
            "time": h["time"][i], "temp": h["temperature_2m"][i], "humidity": h["relative_humidity_2m"][i],
            "chance": h["precipitation_probability"][i] or 0, "rain": h["precipitation"][i] or 0,
            "wind": h["wind_speed_10m"][i], "sky": CONDITIONS.get(h["weather_code"][i], "cloudy"),
        }
        for i in range(start, min(start + 72, len(h["time"])))
    ]  # fmt: skip
    days = [
        {
            "day": d["time"][i], "max": d["temperature_2m_max"][i], "min": d["temperature_2m_min"][i],
            "rain": d["precipitation_sum"][i] or 0, "chance": d["precipitation_probability_max"][i] or 0,
            "et0": d["et0_fao_evapotranspiration"][i] or 0, "wind": d["wind_speed_10m_max"][i],
            "sky": CONDITIONS.get(d["weather_code"][i], "cloudy"),
        }
        for i in range(len(d["time"]))
    ]  # fmt: skip
    ahead = [day for day in days if day["day"] >= today]
    past = [day for day in days if day["day"] < today]
    current = raw["current"]
    return {
        "now": {
            "temp": current["temperature_2m"],
            "humidity": current["relative_humidity_2m"],
            "wind": current["wind_speed_10m"],
            "rain": current["precipitation"],
            "sky": CONDITIONS.get(current["weather_code"], "cloudy"),
            "day": bool(current["is_day"]),
        },
        "hours": hours,
        "days": ahead,
        "past": past,
        "soil_moisture": h["soil_moisture_3_to_9cm"][start],
        "soil_temp": h["soil_temperature_6cm"][start],
        "sunrise": d["sunrise"][days.index(ahead[0])][11:16] if ahead else None,
        "sunset": d["sunset"][days.index(ahead[0])][11:16] if ahead else None,
        "spray": spray_windows(hours),
        "work": work_plan(hours, ahead),
        "warnings": warnings(ahead),
        "source": SOURCE,
        "as_of": moment.isoformat(timespec="minutes"),
    }


def spray_windows(hours: list[Doc]) -> list[Doc]:
    """Daylight stretches with light wind, mild heat and no rain for the next four hours."""
    good = [_hinder("spray", hours, index) == "g" for index in range(len(hours[:48]))]
    windows, begin = [], None
    for index, fine in enumerate([*good, False]):
        if fine and begin is None:
            begin = index
        if not fine and begin is not None:
            if index - begin >= 2:
                windows.append({"from": hours[begin]["time"], "to": hours[min(index, len(hours) - 1)]["time"]})
            begin = None
    return windows[:4]


# Rules of thumb for common work. `clock` hours of the day, `dry` hours ahead without rain, `soak` most mm next day.
WET = ("drizzle", "rain", "heavy_rain", "storm")
WORK: dict[str, Doc] = {
    "spray": {"clock": (6, 7, 8, 9, 10, 16, 17, 18), "wind": 14, "calm": 2, "temp": 32, "dry": 5},
    "water": {"clock": (5, 6, 7, 8, 9, 10, 16, 17, 18, 19), "wind": 20, "temp": 32, "soak": 5},
    "harvest": {"clock": range(8, 19), "wind": 30, "temp": 38, "humidity": 85, "dry": 5},
    "sow": {"clock": range(6, 19), "wind": 25, "temp": 38, "soak": 20},
    "dry": {"clock": range(9, 17), "wind": 30, "temp": 45, "humidity": 65, "dry": 4},
    "feed": {"clock": range(6, 19), "wind": 20, "temp": 32, "soak": 10},
}


def _hinder(job: str, hours: list[Doc], index: int) -> str:
    """One letter for an hour: g good, n wrong time of day, r rain, w wind, c too still, h hot, d damp air."""
    rule, hour = WORK[job], hours[index]
    if int(hour["time"][11:13]) not in rule["clock"]:
        return "n"
    ahead = hours[index : index + rule.get("dry", 0)]
    if any(item["chance"] >= 35 or item["rain"] >= 0.2 or item.get("sky") in WET for item in ahead):
        return "r"
    if sum(item["rain"] for item in hours[index : index + 24]) > rule.get("soak", 999):
        return "r"
    if hour["wind"] > rule["wind"]:
        return "w"
    if hour["wind"] < rule.get("calm", 0):
        return "c"
    if hour["temp"] > rule["temp"]:
        return "h"
    return "d" if hour["humidity"] > rule.get("humidity", 100) else "g"


def _day_letter(job: str, letters: str, day: Doc) -> str:
    """Two good hours in a row make a good day. Days past the hourly forecast are read from the day's rain and wind."""
    seen = letters.replace("n", "")
    if "gg" in letters:
        return "g"
    if seen:
        return max(sorted(set(seen)), key=seen.count) if set(seen) != {"g"} else "n"
    if letters:
        return "n"
    rule = WORK[job]
    if day["rain"] > rule.get("soak", 1) or (rule.get("dry") and day["chance"] >= 35):
        return "r"
    return "w" if day["wind"] > rule["wind"] + 8 else "g"


def work_plan(hours: list[Doc], days: list[Doc]) -> dict[str, dict[str, str]]:
    plan = {}
    for job in WORK:
        line = "".join(_hinder(job, hours, index) for index in range(len(hours)))
        by_day: dict[str, str] = {}
        for letter, hour in zip(line, hours, strict=True):
            by_day[hour["time"][:10]] = by_day.get(hour["time"][:10], "") + letter
        if len(by_day) > 1 and len(by_day[max(by_day)]) < 24:
            del by_day[max(by_day)]
        plan[job] = {"hours": line, "days": "".join(_day_letter(job, by_day.get(d["day"], ""), d) for d in days)}
    return plan


def warnings(days: list[Doc]) -> list[Doc]:
    found = []
    for day in days[:5]:
        if day["rain"] >= 50 or day["sky"] == "storm":
            found.append({"kind": "heavy_rain", "day": day["day"], "value": round(day["rain"])})
        if day["max"] >= 41:
            found.append({"kind": "heat", "day": day["day"], "value": round(day["max"])})
        if day["min"] <= 4:
            found.append({"kind": "frost", "day": day["day"], "value": round(day["min"])})
        if day["wind"] >= 45:
            found.append({"kind": "wind", "day": day["day"], "value": round(day["wind"])})
    return found[:4]


def irrigation(data: Doc, kc: float, acres: float, water_mm: float = 60.0) -> Doc:
    """Soil-water balance: crop water use less rain, over the last five days and the next three."""
    used = sum(day["et0"] * kc for day in data["past"][-5:])
    rained = sum(min(day["rain"], 40) * 0.8 for day in data["past"][-5:])
    next_use = sum(day["et0"] * kc for day in data["days"][:3])
    next_rain = sum(day["rain"] * 0.7 for day in data["days"][:3] if day["chance"] >= 60)
    need = max(0.0, used - rained + next_use - next_rain)
    level = "skip" if need < 8 or next_rain > next_use else "soon" if need < 25 else "now"
    litres = round(min(need, water_mm) * 4046.86 * max(acres, 0.1))
    return {
        "level": level, "need_mm": round(need, 1), "used_mm": round(used, 1), "rain_mm": round(rained, 1),
        "next_rain_mm": round(next_rain, 1), "litres": litres, "pump_hours": round(litres / 25000, 1),
        "daily_mm": round((data["days"][0]["et0"] if data["days"] else 4) * kc, 1),
    }  # fmt: skip
