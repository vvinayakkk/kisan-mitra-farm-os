"""Applications the farmer can fill by voice. Secret numbers are never asked for: those boxes stay blank to write by hand."""

from app.core.clock import today
from app.domain import crops
from app.store import Doc

HAND = "hand"


def _f(key: str, label: str, source: str = "", kind: str = "text") -> Doc:
    return {"key": key, "label": label, "source": source, "kind": kind}


PERSON = [
    _f("name", "Name of applicant", "name"), _f("father", "Father's / husband's name"), _f("age", "Age", "age"),
    _f("gender", "Gender", "gender"), _f("phone", "Mobile number", "phone"),
    _f("village", "Village", "village"), _f("taluka", "Tehsil / Taluka"), _f("district", "District", "district"),
    _f("state", "State", "state"),
]  # fmt: skip
LAND = [_f("survey_no", "Survey / Gat / Khasra number"), _f("acres", "Land area (acres)", "land_acres")]
SIGN = [_f("aadhaar", "Aadhaar number", kind=HAND), _f("bank", "Bank account and IFSC", kind=HAND)]

FORMS: dict[str, Doc] = {
    "pm_kisan": {
        "title": "PM-KISAN registration details", "to": "The Agriculture Officer", "scheme": "pm-kisan",
        "fields": [*PERSON, *LAND, _f("owner_since", "Land owned since (year)"), *SIGN],
        "attach": ["Aadhaar card", "Land record (7/12, Khatauni or RTC)", "Bank passbook first page"],
        "declare": "I am a landholding farmer and none of the exclusion rules of the scheme apply to my family.",
        "url": "https://pmkisan.gov.in/RegistrationFormnew.aspx",
    },
    "crop_loss": {
        "title": "Crop loss intimation (PMFBY)", "to": "The Branch Manager / Insurance Company", "scheme": "pmfby",
        "fields": [*PERSON, *LAND, _f("crop", "Insured crop", "crop"), _f("sown_on", "Sowing date", "sown"),
                   _f("loss_date", "Date of loss"), _f("cause", "Cause of loss"), _f("loss_percent", "Estimated loss (%)"),
                   _f("policy_no", "Policy / application number"), *SIGN],
        "attach": ["Photos of the damaged crop", "Insurance receipt", "Land record"],
        "declare": "I request a survey of my field. Local calamity losses must be reported within 72 hours.",
        "url": "https://pmfby.gov.in/",
    },
    "kcc": {
        "title": "Kisan Credit Card application", "to": "The Branch Manager", "scheme": "kcc",
        "fields": [*PERSON, *LAND, _f("crops", "Crops grown", "crops"), _f("limit", "Credit limit needed (Rs)"),
                   _f("loans", "Existing loans"), _f("bank_branch", "Bank and branch"), *SIGN],
        "attach": ["Aadhaar card and PAN / Form 60", "Land record", "Two photographs"],
        "declare": "The details are true and I agree to the bank's checks and conditions.",
        "url": "https://www.pmkisan.gov.in/Documents/KCC.pdf",
    },
    "soil_test": {
        "title": "Soil test request", "to": "The Soil Testing Laboratory", "scheme": "soil-health-card",
        "fields": [*PERSON, *LAND, _f("crop", "Crop planned", "crop"), _f("irrigation", "Irrigation source", "irrigation"),
                   _f("sample_date", "Sample collected on")],
        "attach": ["Half kilogram soil sample taken 15 cm deep from several spots"],
        "declare": "Please test the enclosed sample and issue a Soil Health Card.",
        "url": "https://soilhealth.dac.gov.in/",
    },
    "machinery": {
        "title": "Farm machinery subsidy application", "to": "The District Agriculture Officer", "scheme": "smam",
        "fields": [*PERSON, *LAND, _f("machine", "Machine needed"), _f("dealer", "Dealer and price quoted"), *SIGN],
        "attach": ["Aadhaar card", "Land record", "Dealer quotation", "Bank passbook first page"],
        "declare": "I have not taken subsidy for the same machine in the period stated in the rules.",
        "url": "https://agrimachinery.nic.in/",
    },
    "solar_pump": {
        "title": "Solar pump application (PM-KUSUM)", "to": "The State Nodal Agency", "scheme": "pm-kusum",
        "fields": [*PERSON, *LAND, _f("water", "Water source and depth"), _f("pump_hp", "Pump size needed (HP)"),
                   _f("present_pump", "Present pump, if any"), *SIGN],
        "attach": ["Aadhaar card", "Land record", "Water source proof"],
        "declare": "I will pay the farmer share stated by the state agency.",
        "url": "https://pmkusum.mnre.gov.in/",
    },
    "letter": {
        "title": "Application letter", "to": "",
        "fields": [*PERSON[:1], *PERSON[4:], _f("office", "To (officer and office)"), _f("subject", "Subject"),
                   _f("matter", "Matter", kind="long")],
        "attach": [], "declare": "I request you to look into this matter and take early action.", "url": "",
    },
    "sale_note": {
        "title": "Sale agreement note", "to": "",
        "fields": [_f("name", "Seller", "name"), _f("village", "Seller's village", "village"), _f("buyer", "Buyer"),
                   _f("buyer_place", "Buyer's place"), _f("crop", "Produce", "crop"), _f("quantity", "Quantity"),
                   _f("price", "Agreed price"), _f("advance", "Advance paid"), _f("delivery", "Delivery date"),
                   _f("payment", "Balance payment date")],
        "attach": [], "declare": "Both sides agree to the quantity, price and dates written above.", "url": "",
    },
}  # fmt: skip


def prefill(form_id: str, user: Doc, farm: Doc) -> Doc:
    grown = [crop["crop"] for crop in farm["crops"]] or list(user.get("crops") or [])
    facts = {
        **user,
        "crop": crops.label(grown[0]) if grown else "",
        "crops": ", ".join(crops.label(crop) for crop in grown),
        "sown": farm["crops"][0]["sown"] if farm["crops"] else "",
        "land_acres": user.get("land_acres") or (farm["fields"][0]["acres"] if farm["fields"] else ""),
    }
    values = {}
    for field in FORMS[form_id]["fields"]:
        value = facts.get(field["source"]) if field["source"] else None
        if value not in (None, "", []):
            values[field["key"]] = str(value)
    return values


def fill(form_id: str, before: Doc, spoken: Doc) -> Doc:
    allowed = {field["key"]: field for field in FORMS[form_id]["fields"] if field["kind"] != HAND}
    clean = {k: str(v).strip()[:600] for k, v in spoken.items() if k in allowed and str(v or "").strip()}
    return {**before, **clean}


def view(form_id: str, values: Doc) -> Doc:
    form = FORMS[form_id]
    fields = [{**field, "value": values.get(field["key"], "")} for field in form["fields"]]
    return {
        "form": form_id, "title": form["title"], "to": form["to"], "fields": fields, "attach": form["attach"],
        "declare": form["declare"], "url": form["url"], "date": today().isoformat(),
        "missing": [f["key"] for f in fields if not f["value"] and f["kind"] != HAND],
    }  # fmt: skip
