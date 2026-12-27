# Kisan Mitra: voice-first farm app

A farmer speaks in one of 11 languages. Mitra, the assistant, answers from real data and does the work: prices, reminders,
accounts, diary, crop plans, scheme forms, disease checks and offers to other farmers. Every answer comes with a picture card.

- App: https://kisanmitra-344920654513.asia-south1.run.app/app/
- Android: https://storage.googleapis.com/kisanmitra-releases/kisanmitra-latest.apk

## Layout

| Folder | What it holds |
|---|---|
| `backend/app/agent` | Voice turn: instant commands, model tools, spoken answers, phrases in 11 languages |
| `backend/app/services` | Prices, weather, land, schemes, forms, exchange, disease check, sources |
| `backend/app/domain` | Crop, disease and minimum support price data |
| `backend/scripts` | Price archive builder, translation helpers |
| `web/src` | React app: screens, cards, charts, 3D farm |
| `web/android` | Android shell that loads the live app |

## Data sources

| Data | Source | Freshness |
|---|---|---|
| Mandi prices | AGMARKNET through data.gov.in | Archive of 402 days in the image, refreshed from the API while running |
| Mandi towns | GeoNames (CC BY 4.0) | Placed by `backend/scripts/locate_mandis.py` |
| Weather | Open-Meteo | Fetched when asked |
| Satellite picture | Esri World Imagery | Provider's latest |
| Soil | ISRIC SoilGrids (250 m estimate) | Static |
| Place names | OpenStreetMap Nominatim | Fetched when asked |
| Schemes | Official scheme websites, with a saved picture of each page | Checked December 2026 |

Crop stages, doses and disease advice are general guide values, not advice for one field.

## Run locally

1. `cp .env.example .env` and fill in the keys you have. Without keys the app still starts; voice and live prices stay off.
2. `cd backend && python3.12 -m venv .venv && .venv/bin/pip install -e ".[dev]"`
3. `PYTHONPATH=. .venv/bin/python scripts/build_market_db.py` builds `app/data/market.db` from downloaded day files.
4. `.venv/bin/uvicorn app.main:app --port 8010`
5. `cd web && npm ci && npm run dev`

## Test

- `cd backend && .venv/bin/ruff check app tests && .venv/bin/pytest -q`
- `cd web && npx tsc -b && npx vite build`

## How a voice turn works

1. Speech becomes text.
2. Common requests in all 11 languages are matched without the model and run at once.
3. Anything else goes to the model together with the open page, the words visible on it, the farm record and recent talk.
4. The model returns actions. Each one runs at once; every saved item can be undone.
5. The reply is spoken from the real result, so the number heard is the number on the card.

## Deploy

The Dockerfile builds the web app and the API into one image. Production runs on Cloud Run with Firestore
(`STORE_BACKEND=firestore`) and keys from Secret Manager. `POST /v1/internal/daily` with the scheduler token refreshes prices
and sends price alerts. Web changes reach installed phones without a new APK.

data.gov.in refuses requests from the Mumbai region, so a Cloud Run job in Delhi (`asia-south2`) runs
`python -m app.services.price_days` six times a day and saves each day's prices to the bucket in `PRICE_BUCKET`. The app reads
new days from there every 15 minutes.
