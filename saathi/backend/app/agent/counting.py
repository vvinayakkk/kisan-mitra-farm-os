"""Numbers said in words, in 11 languages, turned into digits: "बाराशे", "ಐನೂರು", "साढ़े तीन हज़ार", "fifteen hundred"."""

import re
import unicodedata

from app.agent.lexicon import LETTER

# One to twenty, then the tens and the odd ones that are said often. A count that is not here is left to the model.
COUNTS = {
    "hi": "एक दो तीन चार पांच|पाँच छह|छः|छे|छ: सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह|पन्द्रह सोलह सत्रह अठारह उन्नीस बीस "
    "इक्कीस बाईस|बाइस तेईस|तेइस चौबीस पच्चीस छब्बीस सत्ताईस|सत्ताइस अट्ठाईस|अठ्ठाईस|अट्ठाइस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस "
    "छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन "
    "तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर "
    "तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी "
    "नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे",
    "mr": "एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस "
    "एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस तीस",
    "gu": "એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ|દશ અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ વીસ",
    "pa": "ਇੱਕ|ਇਕ ਦੋ ਤਿੰਨ ਚਾਰ ਪੰਜ ਛੇ ਸੱਤ ਅੱਠ ਨੌਂ|ਨੌ ਦਸ ਗਿਆਰਾਂ ਬਾਰਾਂ ਤੇਰਾਂ ਚੌਦਾਂ ਪੰਦਰਾਂ ਸੋਲਾਂ ਸਤਾਰਾਂ ਅਠਾਰਾਂ ਉੱਨੀ|ਉਨੀ ਵੀਹ",
    "bn": "এক দুই|দু তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো|এগার বারো তেরো চোদ্দ|চৌদ্দ|চোদ্দো পনেরো|পনের ষোলো|ষোল সতেরো|সতের আঠারো|আঠার উনিশ কুড়ি|বিশ",
    "od": "ଏକ ଦୁଇ ତିନି ଚାରି|ଚାର ପାଞ୍ଚ ଛଅ ସାତ ଆଠ ନଅ ଦଶ ଏଗାର ବାର ତେର ଚଉଦ ପନ୍ଦର ଷୋଳ ସତର ଅଠର ଊଣେଇଶ କୋଡ଼ିଏ|କୋଡିଏ",
    "ta": "ஒன்று|ஒரு இரண்டு|ரெண்டு மூன்று|மூணு நான்கு|நாலு ஐந்து|அஞ்சு ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று|பதினொரு பன்னிரண்டு "
    "பதிமூன்று பதினான்கு|பதினாலு பதினைந்து|பதினஞ்சு பதினாறு பதினேழு பதினெட்டு பத்தொன்பது இருபது|இருபத்தி|இருபத்து",
    "te": "ఒకటి|ఒక రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది పదకొండు పన్నెండు పదమూడు పద్నాలుగు|పధ్నాలుగు పదిహేను పదహారు "
    "పదిహేడు పద్దెనిమిది పంతొమ్మిది|పందొమ్మిది ఇరవై",
    "kn": "ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು|ಒಂಭತ್ತು ಹತ್ತು ಹನ್ನೊಂದು ಹನ್ನೆರಡು ಹದಿಮೂರು ಹದಿನಾಲ್ಕು ಹದಿನೈದು ಹದಿನಾರು ಹದಿನೇಳು "
    "ಹದಿನೆಂಟು ಹತ್ತೊಂಬತ್ತು ಇಪ್ಪತ್ತು",
    "ml": "ഒന്ന്|ഒരു രണ്ട് മൂന്ന് നാല് അഞ്ച് ആറ് ഏഴ് എട്ട് ഒമ്പത്|ഒൻപത് പത്ത് പതിനൊന്ന് പന്ത്രണ്ട് പതിമൂന്ന് പതിനാല് പതിനഞ്ച് പതിനാറ് "
    "പതിനേഴ് പതിനെട്ട് പത്തൊമ്പത് ഇരുപത്|ഇരുപത്തി",
    "en": "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen "
    "nineteen twenty",
    "latin": "ek do teen|tin char|chaar paanch|panch chhe|chhah saat aath nau das gyarah barah|baarah terah chaudah pandrah "
    "solah satrah atharah|athrah unnis bees",
}
MORE = {
    25: "पंचवीस પચીસ પચ્ચીસ ਪੱਚੀ ਪੰਝੀ পঁচিশ ପଚିଶ இருபத்தைந்து ఇరవైఐదు ಇಪ್ಪತ್ತೈದು ഇരുപത്തിയഞ്ച് ഇരുപത്തഞ്ച് pachees pachis",
    30: "ત્રીસ ਤੀਹ ত্রিশ তিরিশ ତିରିଶ முப்பது முப்பத்தி முப்பத்து ముప్పై ముప్ఫై ಮೂವತ್ತು മുപ്പത് മുപ്പത്തി thirty tees",
    35: "पस्तीस પાંત્રીસ ਪੈਂਤੀ পঁয়ত্রিশ முப்பத்தைந்து ಮೂವತ್ತೈದು",
    40: "चाळीस ચાલીસ ચાળીસ ਚਾਲੀ চল্লিশ ଚାଳିଶ நாற்பது நாற்பத்தி நாற்பத்து నలభై ನಲವತ್ತು നാൽപത് നാൽപ്പത് നാല്പത് forty chalis chaalis",
    45: "पंचेचाळीस પિસ્તાલીસ પિસ્તાળીસ ਪੰਤਾਲੀ পঁয়তাল্লিশ நாற்பத்தைந்து ನಲವತ್ತೈದು",
    50: "पन्नास પચાસ ਪੰਜਾਹ পঞ্চাশ ପଚାଶ ஐம்பது ஐம்பத்தி ஐம்பத்து యాభై ಐವತ್ತು അമ്പത് അൻപത് fifty pachas pachaas",
    55: "पंचावन्न પંચાવન ਪਚਵੰਜਾ পঞ্চান্ন ஐம்பத்தைந்து",
    60: "સાઠ ਸੱਠ ষাট ଷାଠିଏ அறுபது அறுபத்தி అరవై ಅರವತ್ತು അറുപത് sixty",
    65: "पासष्ट પાંસઠ ਪੈਂਹਠ পঁয়ষট্টি",
    70: "સિત્તેર ਸੱਤਰ সত্তর ସତୁରି எழுபது எழுபத்தி డెబ్బై ಎಪ್ಪತ್ತು എഴുപത് seventy sattar",
    75: "पंच्याहत्तर પંચોતેર ਪਚੱਤਰ ਪੰਝੱਤਰ পঁচাত্তর ପଞ୍ଚସ୍ତରି",
    80: "ऐंशी એંસી એંશી ਅੱਸੀ আশি ଅଶୀ எண்பது எண்பத்தி ఎనభై ಎಂಬತ್ತು എൺപത് eighty assi",
    85: "पंच्याऐंशी પંચ્યાસી পঁচাশি",
    90: "नव्वद નેવું ਨੱਬੇ নব্বই ନବେ தொண்ணூறு தொண்ணூற்றி తొంభై ತೊಂಬತ್ತು തൊണ്ണൂറ് ninety nabbe",
    95: "पंच्याण्णव પંચાણું পঁচানব্বই",
    200: "બસો இருநூறு இருநூற்று ಇನ್ನೂರು ಇನ್ನೂರ ഇരുനൂറ് ഇരുന്നൂറ് ഇരുന്നൂറ്റി",
    300: "முந்நூறு முன்னூறு முந்நூற்று முன்னூற்று ಮುನ್ನೂರು ಮುನ್ನೂರ മുന്നൂറ് മുന്നൂറ്റി",
    400: "நானூறு நானூற்று ನಾನೂರು ನಾನೂರ നാനൂറ് നാന്നൂറ് നാനൂറ്റി",
    500: "ஐநூறு ஐந்நூறு ஐநூற்று ಐನೂರು ಐನೂರ അഞ്ഞൂറ് അഞ്ഞൂറ്റി",
    600: "அறுநூறு அறுநூற்று ಆರುನೂರು ಆರ್ನೂರು അറുനൂറ് അറുന്നൂറ് അറുന്നൂറ്റി",
    700: "எழுநூறு எழுநூற்று ಏಳುನೂರು ಏಳ್ನೂರು എഴുനൂറ് എഴുന്നൂറ് എഴുന്നൂറ്റി",
    800: "எண்ணூறு எண்ணூற்று ಎಂಟುನೂರು ಎಂಟ್ನೂರು എണ്ണൂറ് എണ്ണൂറ്റി",
    900: "தொள்ளாயிரம் தொள்ளாயிரத்து ಒಂಬೈನೂರು ಒಂಬೈನೂರ തൊള്ളായിരം തൊള്ളായിരത്തി",
    2000: "இரண்டாயிரம் இரண்டாயிரத்து ரெண்டாயிரம் രണ്ടായിരം രണ്ടായിരത്തി",
    3000: "மூவாயிரம் மூவாயிரத்து மூணாயிரம் മൂവായിരം മൂവായിരത്തി",
    4000: "நாலாயிரம் நாலாயிரத்து நான்காயிரம் നാലായിരം നാലായിരത്തി",
    5000: "ஐயாயிரம் ஐயாயிரத்து அஞ்சாயிரம் അയ്യായിരം അയ്യായിരത്തി",
    6000: "ஆறாயிரம் ஆறாயிரத்து ആറായിരം ആറായിരത്തി",
    7000: "ஏழாயிரம் ஏழாயிரத்து ഏഴായിരം ഏഴായിരത്തി",
    8000: "எட்டாயிரம் எட்டாயிரத்து എട്ടായിരം എട്ടായിരത്തി",
    9000: "ஒன்பதாயிரம் ஒன்பதாயிரத்து ഒമ്പതിനായിരം",
    10000: "பத்தாயிரம் பத்தாயிரத்து പതിനായിരം പതിനായിരത്തി",
}
SCALES = {
    100: "hundred sau सौ शे शंभर সো શો সো শো শ শত સો ਸੌ ଶହ நூறு நூற்று వంద వందల వందలు నూట నూరు ನೂರು ನೂರ നൂറ് നൂറ്റി",
    1000: "thousand hazar hazaar hajar hajaar हज़ार हजार হাজার હજાર ਹਜ਼ਾਰ ହଜାର ஆயிரம் ஆயிரத்து ஆயிரத்தி వెయ్యి వేయి వేల వేలు ಸಾವಿರ ಸಾವಿರದ ആയിരം ആയിരത്തി",
    100000: "lakh lakhs lac lacs लाख লাখ লক্ষ લાખ ਲੱਖ ଲକ୍ଷ லட்சம் லட்சத்து లక్ష లక్షల ಲಕ್ಷ ലക്ഷം ലക്ഷത്തി",
}
HALVES = {
    1.5: "डेढ़ दीड દોઢ ਡੇਢ দেড় ଦେଢ଼ dedh ஒன்றரை ఒకటిన్నర ಒಂದೂವರೆ ഒന്നര",
    2.5: "ढाई अढ़ाई अडीच અઢી ਢਾਈ আড়াই ଅଢ଼େଇ dhai adhai இரண்டரை రెండున్నర ಎರಡೂವರೆ രണ്ടര",
    3.5: "మూడున్నర ಮೂರೂವರೆ മൂന്നര மூன்றரை",
}
SHIFTS = {
    0.5: "साढ़े साडे સાડા ਸਾਢੇ সাড়ে ସାଢ଼େ sadhe saadhe",
    0.25: "सवा सव्वा સવા ਸਵਾ সওয়া sava",
    -0.25: "पौने पावणे પોણા ਪੌਣੇ পৌনে paune",
}
# Words that mean something else on their own; they count only before a scale or a measure.
GIVE = {"दो", "do"}
ELSE = {"तेरा", "ବାର", "બાર", "সত্তর", "das", "tees", "satrah"}
MEASURE = re.compile(
    r"\s*(?:-\s*)?(?:₹|%|rs\b|rup|percent|per cent|quintal|kwintal|kg\b|kilo|acre|ekad|ekar|bigha|bag|bori|crate|litre|liter|ton|day|din\b|"
    r"baje|o'?clock|रुप|रूप|प्रतिशत|टक्के|क्विंटल|क्विण्टल|किलो|एकड़|एकर|बीघ|बोर|बोरी|लीटर|टन|दिन|दिव|बजे|वाजता|मण|"
    r"টাকা|শতাংশ|কুইন্টাল|কেজি|কিলো|একর|বিঘা|বস্তা|লিটার|দিন|টায়|টার|ரூபா|சதவீத|குவிண்டால்|கிலோ|ஏக்கர்|மூட்டை|லிட்டர்|நாள்|மணி|"
    r"రూపా|శాతం|క్వింటా|కిలో|ఎకర|బస్తా|లీటర్|రోజు|గంట|ರೂಪಾ|ರೂ|ಶೇಕಡಾ|ಕ್ವಿಂಟ|ಕಿಲೋ|ಕೆಜಿ|ಎಕರೆ|ಚೀಲ|ಲೀಟರ್|ದಿನ|ಗಂಟೆ|"
    r"രൂപ|ശതമാനം|ക്വിന്റ|കിലോ|ഏക്ക|ചാക്ക|ലിറ്റർ|ദിവസ|മണി|રૂપિ|ટકા|ક્વિન્ટલ|કિલો|એકર|વીઘ|બોરી|ગુણ|લિટર|દિવસ|વાગ્યે|મણ|"
    r"ਰੁਪ|ਫੀਸਦੀ|ਕੁਇੰਟਲ|ਕਿਲੋ|ਏਕੜ|ਬੋਰੀ|ਲੀਟਰ|ਦਿਨ|ਵਜੇ|ଟଙ୍କା|ପ୍ରତିଶତ|କ୍ୱିଣ୍ଟାଲ|କୁଇଣ୍ଟାଲ|କିଲୋ|ଏକର|ବସ୍ତା|ଲିଟର|ଦିନ|ଟା)",
    re.I,
)
WORD = re.compile(rf"\d+(?:\.\d+)?(?![{LETTER}])|[{LETTER}\u200c\u200d]+")


def _plain(text: str) -> str:
    return unicodedata.normalize("NFC", text.casefold()).replace("\u200c", "").replace("\u200d", "").replace("ँ", "ं")


UNIT = {_plain(w): n for text in COUNTS.values() for n, words in enumerate(text.split(), 1) for w in words.split("|")}
UNIT |= {_plain(word): n for n, words in MORE.items() for word in words.split()}
SCALE = {_plain(word): n for n, words in SCALES.items() for word in words.split()}
HALF = {_plain(word): n for n, words in HALVES.items() for word in words.split()}
SHIFT = {_plain(word): n for n, words in SHIFTS.items() for word in words.split()}
OTHER = {_plain(word) for word in ELSE}
LONG = sorted((w for w in {**UNIT, **SCALE} if len(w) > 3 and ({**UNIT, **SCALE})[w] >= 100), key=len, reverse=True)


def _read(word: str) -> tuple[str, float] | None:
    """What one word is: a unit, a scale, a half such as "डेढ़", or a shift such as "साढ़े"."""
    if re.fullmatch(r"\d+(?:\.\d+)?", word):
        return "digit", float(word)
    word = _plain(word)
    for kind, table in (("unit", UNIT), ("scale", SCALE), ("half", HALF), ("shift", SHIFT)):
        if word in table:
            return kind, table[word]
    for cut in range(len(word) - 1, 0, -1):
        many, scale = {**UNIT, **HALF}.get(word[:cut]), SCALE.get(word[cut:])
        if many and many < 100 and scale:
            return "unit", many * scale
    stem = next((w for w in LONG if word.startswith(w) and len(word) - len(w) <= 5), "")
    if stem:
        return ("unit", UNIT[stem]) if stem in UNIT else ("scale", SCALE[stem])
    return None


def digits(text: str) -> str:
    """The same sentence with every number said in words written in digits."""
    out, at, run = [], 0, []

    def flush() -> None:
        nonlocal at, run
        for start, end, value, sure in _values(run):
            if sure or MEASURE.match(text[end:]):
                out.append(text[at:start] + f"{value:.10g}")
                at = end
        run = []

    for hit in WORD.finditer(text):
        read = _read(hit[0])
        gap = text[run[-1][1] : hit.start()] if run else ""
        if run and (not read or gap.strip(" -")):
            flush()
        if read:
            run.append((hit.start(), hit.end(), *read, _plain(hit[0])))
    flush()
    return "".join(out) + text[at:]


def _values(run: list[tuple]) -> list[tuple[int, int, float, bool]]:
    """Every number in a run of number words, and whether it is one for sure."""
    found, parts, total, now, last, shift, spoken = [], [], 0.0, None, 10**9, None, False

    def close() -> None:
        nonlocal parts, total, now, last, shift, spoken
        value = total + (now or 0)
        if parts and shift is None and value:
            words = [part for part in parts if part[2] != "digit"]
            scaled = any(part[2] == "scale" or part[3] >= 100 for part in words)
            plain = len(parts) == 1 and parts[0][4] in OTHER
            if words:
                found.append((parts[0][0], parts[-1][1], value, scaled or value >= 10 and not plain))
        parts, total, now, last, shift, spoken = [], 0.0, None, 10**9, None, False

    for place, part in enumerate(run):
        _, _, kind, value, _ = part
        if kind == "shift":
            close()
            shift = value
        elif kind == "scale":
            if shift is not None and now is None:
                now, shift = 1 + shift, None
            if value == 100 and now is not None and now >= 100 or value >= last:
                close()
            many = 1 if now is None else now
            if value == 100:
                now = many * 100
            else:
                total, now, last = total + many * value, None, value
        elif value >= 1000:
            if now is not None or value >= last:
                close()
            total, last = total + value, 1000
        else:
            joins = now is None or now >= 100 and now % 100 == 0 and value < 100
            before_scale = place + 1 < len(run) and run[place + 1][2] == "scale"
            if part[4] in GIVE and not before_scale and (now is not None and now >= 100 or total):
                close()
                continue
            joins = joins or 20 <= now < 100 and now % 10 == 0 and value < 10 and kind == "unit"
            if not joins or value >= last:
                close()
            now = (now or 0) + value + (shift or 0)
            shift = None
        parts.append(part)
    close()
    return found
