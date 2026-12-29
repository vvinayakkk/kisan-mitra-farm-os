# Kisan Mitra: feature guide

Read this before adding or changing any page, button or voice tool. Update it in the same change.
Folder: `/Users/vinayak.b/Desktop/kisan-mitra-farm-os/saathi`. This file is local (`.claude` is git-ignored).

## What belongs in the app (user rule, 28 December 2026)

- The farmer asks by voice and gets the answer by voice. Everything else serves that.
- Eight icons only on Home and Chat: market, doctor, crops, weather, schemes, money, exchange, calendar. A new helper becomes a row at the end of one of these pages (`INSIDE` in `FeatureHub.tsx`), not a ninth icon.
- Chat shows the eight features as pill chips with a small outlined icon (`FeatureChips`) in the middle of the screen, with a More chip that opens the other helpers. Home shows round icons (`FeatureHub`).
- No dark screens anywhere, also not behind the camera, the scanner, the map or the night sky: use the light theme colours.
- No teaching pages, games, stories, radio or decorative 3D scenes. The schemes page is the model for a good page.
- The talk stays on the open page. The screen changes only when the farmer says open or go to.
- A question never saves anything: `heard.only_asks` blocks every tool in `WRITES` (`turn.py`). Add a new saving tool there.
- Age, name, village, land, date, time (`tell`) and udhaar left (`show_list` dues) come from saved data, never from the model.
- A plain question ("what is a name") gets words only: no card, no picture. Pictures appear on the voice screen and only when the question needs one.
- Never answer a "what is", "what does it mean" or "why" question from a keyword (`MEANING` in `instant.py`).
- Camera talk stays in the camera call (`via: call`); it is never used as history elsewhere.
- Every page has a spoken tour in fixed words (`web/src/lib/tours.ts`). "Explain this page" starts it, so nothing is made up.
- The text sent to the model for each question must stay near 3,500 tokens. Keys allow 8,000 a minute, so a long prompt causes slow or "busy" replies.

## Rule

A feature is finished only when it works in five places, and all five use the same server code:

1. **Page**: `web/src/screens/**`, opened with `go('<route>')`.
2. **Menu**: `FEATURES` (the eight icons) or `INSIDE` (rows inside a page) in `web/src/components/FeatureHub.tsx`, and its tour in `web/src/lib/tours.ts`.
3. **Voice tool**: `@tool(...)` in `backend/app/agent/tools.py`, `manage.py`, `keep.py` or `life.py`.
4. **Voice card**: a picture and body on the live voice screen (`Cards.tsx`; life pages use `LifeCards.tsx`).
5. **11 languages**: `web/src/locales/*.json`, `backend/app/agent/phrases/*.json`, `backend/app/domain/words/*.json`.

`backend/tests/test_life.py::test_every_page_is_known_to_app_and_voice` fails when a page is missing in the app or the voice.

## Steps for a new page

1. `web/src/state.tsx`: add the route to `Route`.
2. `web/src/App.tsx`: add it to `areas` (lazy) and `SCREENS`.
3. `FeatureHub.tsx`: add the page to `INSIDE` under its parent and to `TITLES`; add its tour to `lib/tours.ts`.
4. `backend/app/agent/tools.py`: add it to `SCREENS` and `IN_VOICE`; `trail.py`: `PURPOSE` and `ASKS`.
5. Tabs: add them to `LABELS` in `backend/app/agent/parts.py`, read `place.view` in the page, then run `scripts/part_names.py`.
6. Tool: write it in `life.py`, return `_card(ctx, '<kind>', data, [spoken lines])`. Saving tools also go in `LIFE` in `turn.py`, tools with their own picture in `PICTURED` in `life.py`.
7. Card: `SCENES` and a `case` in `LifeCards.tsx`, the kind in `Cards.tsx` (`ICONS`, `case`, `SAVED` when it can be undone), and `card_<kind>` in `en.json`.
8. Follow-up words ("the second one", "I accept"): add the card to `GOING_ON` in `life.py`; the turn then sets `ctx.focus`. A follow-up rule starts with `_still(ctx, page)`; words about other work are listed in `ELSEWHERE`, so "I spent 500 on seed" is not taken as a bargaining offer.
9. Data the page keeps open: its path must match `OWN` in `web/src/lib/api.ts`, so a voice change shows at once.
10. New user data collection: add it to `OWNED` in `routes_farm.py`, or "delete my data" leaves it behind.
11. English text in `en.json`, then `scripts/translate.py <folder>`; farm facts also need `scripts/collect_words.py`.
12. Run the checks below, then add the page to the table here.

## A life page

- Build it on `LifePage` in `web/src/screens/life/Stage.tsx`: a title, one main action and short rows.
- Photos of paper or packets use `Scanner` from the same file. It takes the photo by itself when `/v1/call/look` names the wanted thing.
- Say in `PAGE_WORK` (`backend/app/agent/life.py`) which tools do the work of the page. Without it the model may say something is done when no tool ran.
- The words on a button, spoken alone, press that button before any general command is tried.

## Camera call

`screens/Call.tsx` opens a live line to Google (`lib/live.ts`): microphone and one picture a second go out, speech comes back. The server only hands out a pass for one call (`POST /v1/call/live`, `agent/live.py`), with the rules and the tool fixed inside it, so the key never reaches the phone. Google may talk about what it sees, but plant sickness, medicine, bills, prices, weather and any saved work go through the `farm` tool, which runs an ordinary turn with `sight` set. Never let it answer those from memory. The rules carry the crops only, no name, phone or village.

When the line is refused or lost, the call goes on the old way: `lib/eye.ts` picks the sharpest recent picture for each question and `agent/eyes.py` reads it. The line goes quiet after 2.5 minutes without talk and while the app is in the background. The model is `LIVE_MODEL`.

## Buttons

Every button, input, slider and chip needs readable text or an `aria-label`. Voice presses them through `readControls` and `use_screen`, so a control without a name cannot be used by voice. Anything touched only in 3D needs a normal button too.

## Facts that need care

- A banned or limited pesticide named in any script is answered from `domain/pesticides.json` before any other rule or the model (`labels.heard`).
- One mandi can report a wrong price for weeks. Use `bills.average` or `market.outlook`, not a single quote, before telling a farmer that money was lost or where to sell.

## Look

- One WebGL canvas on a page. A second 3D view goes in another tab.
- Line icons in outlined circles. No emoji, no coloured icon tiles, no "are you sure": act, then offer undo.
- Show the source of every fact, and say when a number is an estimate or a demo.

## Pages from December 2026

| Page | Route | Tools | Card | Data |
|---|---|---|---|---|
| Crop loss claim | `claim` | `report_loss`, `show_losses` | `loss` | `kept/claims`, `photos` |
| Bill checker | `bill` | `check_bill` | `bill` | `kept/bills` |
| Packet scanner | `label` | `check_label` | `label` | `kept/labels`, `domain/pesticides.json` |
| Field from the sky (`now`, `years`) | `health` | `field_health` | `health` | `satellite` (Sentinel-2) |
| Disease near you | `near` | `disease_near` | `warn` | `scans` of others, rough place only |
| Sell together | `truck` | `show_trucks`, `share_truck`, `join_truck` | `trucks` | `pools` |

Older pages (`market`, `land`, `doctor`, `exchange`, `schemes`, `weather`, `crops`, `calendar`, `forms`, `diary`, `money`, `alerts`, `tools`, `profile`): tools are in `tools.py`, `manage.py` and `keep.py`; `trail.py` lists what each page is for.

## Demo farmers

`backend/scripts/demo_farm.py` adds twelve made-up farmers (`demo: true`, ids `dmo_usr_01` to `12`, no phone numbers) and, with `DEMO_PHONE`, a sample season in one real profile. All records are `sample: true`. `--remove` takes everything out; "remove the sample data" by voice clears a profile. Dates count back from the day it runs, so run it again when the demo looks old.

## Checks

- `cd backend && PYTHONPATH=. .venv/bin/python -m pytest -q && .venv/bin/ruff check app tests scripts`
- `cd web && npx tsc -b && npx vitest run && npx vite build`
- Say one request for each new tool on the live voice screen, in English and Hindi, and one follow-up.
- Look at the page at 390 px and 1280 px wide.

## v34 (29 Dec 2026)

- Cut-in: `web/src/lib/cutin.ts` hears the farmer while Mitra talks (ordinary talk and live call). Mitra goes soft first; an echo goes soft with it, a person does not. The live call sends silence to Google until the cut is sure.
- "Explain this page": `explain_page` speaks in the talk's own voice and points at page parts (`points`). The fixed tour runs only from the ? button, the first visit, or the word "tour"; the mic stays off during it (`held`).
- `inside` (from `whatIsOpen()` in `screen.ts`): open box, its fields, chosen tab or day. Give new day buttons `data-day`.
- Calendar opens on a spoken day (`open_screen` with `day`, `part: add` for the box). `use_screen` never presses a button of another day.
