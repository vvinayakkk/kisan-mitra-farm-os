from dataclasses import dataclass


@dataclass(frozen=True)
class Language:
    code: str
    name: str
    native: str
    style: str


LANGUAGES: dict[str, Language] = {
    lang.code: lang
    for lang in (
        Language("en-IN", "English", "English", "simple Indian English"),
        Language(
            "hi-IN",
            "Hindi",
            "हिन्दी",
            "simple everyday Hindi written only in Devanagari script, even when the farmer types in Roman letters; "
            "common words like tractor, mandi, spray are fine in Devanagari",
        ),
        Language("mr-IN", "Marathi", "मराठी", "simple everyday Marathi written only in Devanagari script"),
        Language("bn-IN", "Bengali", "বাংলা", "simple everyday Bengali in Bengali script"),
        Language("ta-IN", "Tamil", "தமிழ்", "simple everyday Tamil in Tamil script"),
        Language("te-IN", "Telugu", "తెలుగు", "simple everyday Telugu in Telugu script"),
        Language("kn-IN", "Kannada", "ಕನ್ನಡ", "simple everyday Kannada in Kannada script"),
        Language("ml-IN", "Malayalam", "മലയാളം", "simple everyday Malayalam in Malayalam script"),
        Language("gu-IN", "Gujarati", "ગુજરાતી", "simple everyday Gujarati in Gujarati script"),
        Language("pa-IN", "Punjabi", "ਪੰਜਾਬੀ", "simple everyday Punjabi in Gurmukhi script"),
        Language("od-IN", "Odia", "ଓଡ଼ିଆ", "simple everyday Odia in Odia script"),
    )
}

DEFAULT_LANGUAGE = "en-IN"


def resolve(code: str | None) -> Language:
    return LANGUAGES.get(code or "", LANGUAGES[DEFAULT_LANGUAGE])
