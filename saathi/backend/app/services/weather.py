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
        "warnings": warnings(ahead),
        "source": SOURCE,
        "as_of": moment.isoformat(timespec="minutes"),
    }


def spray_windows(hours: list[Doc]) -> list[Doc]:
    """Daylight stretches with light wind, mild heat and no rain for the next four hours."""
    good = []
    for index, hour in enumerate(hours[:48]):
        clock = int(hour["time"][11:13])
        dry = all(item["chance"] < 35 and item["rain"] < 0.2 for item in hours[index : index + 5])
        good.append(6 <= clock <= 18 and 2 <= hour["wind"] <= 14 and hour["temp"] <= 32 and dry)
    windows, begin = [], None
    for index, fine in enumerate([*good, False]):
        if fine and begin is None:
            begin = index
        if not fine and begin is not None:
            if index - begin >= 2:
                windows.append({"from": hours[begin]["time"], "to": hours[min(index, len(hours) - 1)]["time"]})
            begin = None
    return windows[:4]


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
