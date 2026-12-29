"""What the farmer's own words settle, whatever the model filled in: amounts, days, causes, and what may be deleted."""

import re
from datetime import timedelta

from app.agent import instant
from app.agent.lexicon import LETTER, WEEKDAYS, has, pick, tables
from app.core.clock import now, today
from app.domain import crops
from app.store import Doc

ALL = re.compile(
    r"\ball\b|\bevery|\bboth\b|\bsaare?\b|\bsab\b|सब|सारे|सारी|सभी|दोनों|सगळ|सर्व|সব|সমস্ত|எல்லா|அனைத்து|అన్ని|అన్నీ|మొత్తం|ಎಲ್ಲ|എല്ലാ|മുഴുവൻ|"
    r"બધ|ਸਾਰ|ਸਭ|ସବୁ|ସମସ୍ତ",
    re.I,
)
CANCEL = (
    r"cancel|undo|take (?:it|that|this) (?:out|off|back|down)|take out|drop|radd?|रद्द|हटा|निकाल|काढ|বাদ|বাতিল|রদ|ரத்து|எடுத்துவிடு|எடுத்து விடு|"
    r"రద్దు|తీసేయ|తీసివేయ|ರದ್ದು|ತೆಗೆ|റദ്ദ|എടുത്തുകള|ഒഴിവാക്ക|રદ|કાઢ|ਰੱਦ|ਕੱਢ|ବାତିଲ|ରଦ୍ଦ|ବାଦ"
)
IT = re.compile(
    rf"(?<![{LETTER}])(?:it|that|this|the|one|thing|last|just|now|please|you|added|saved|wrote|entry|out|off|down|back|again|and|ok(?:ay)?|"
    r"isko|usko|ise|use|yeh?|woh?|wala|do|de|kar|karo|dena|aakhri|"
    r"इसे|उसे|इसको|उसको|यह|ये|वह|वो|वाला|वाली|आखिरी|आख़िरी|पिछला|पिछली|अभी|दो|दे|कर|करो|करें|दीजिए|देना|को|"
    r"हे|ते|तो|ती|ही|हा|शेवटचा|शेवटची|शेवटचे|टाक|टाका|करा|द्या|"
    r"এটা|ওটা|সেটা|এইটা|ওইটা|শেষ|শেষের|টা|দাও|দিন|দে|করো|কর|করে|"
    r"அது|இது|அதை|இதை|கடைசி|செய்|பண்ணு|விடு|அந்த|"
    r"అది|ఇది|దాన్ని|దీన్ని|చివరి|చివరిది|చెయ్యి|చేయి|చేయండి|"
    r"ಅದು|ಇದು|ಅದನ್ನು|ಇದನ್ನು|ಕೊನೆಯ|ಕೊನೆಯದು|ಮಾಡು|ಮಾಡಿ|"
    r"അത്|ഇത്|അതു|ഇതു|അവസാന|അവസാനത്തെ|ചെയ്യൂ|ചെയ്യ്|"
    r"એ|આ|તે|એને|આને|તેને|છેલ્લું|છેલ્લી|છેલ્લો|કરો|કર|નાખો|નાખ|દો|"
    r"ਇਹ|ਉਹ|ਇਸਨੂੰ|ਉਸਨੂੰ|ਇਸ|ਉਸ|ਨੂੰ|ਆਖਰੀ|ਕਰੋ|ਕਰ|ਦਿਓ|ਦੇ|"
    rf"ଏହା|ଏଇଟା|ସେଇଟା|ତାହା|ଶେଷ|କର|କରନ୍ତୁ|ଦିଅ|ଟା|କୁ)(?![{LETTER}])",
    re.I,
)
ASKING = re.compile(
    r"\?\s*$|^\W*(?:what|which|did|do|does|why|who|when|how|have|has|is|are|was|can you tell)\b|क्या |कौन|क्यों|कब |कितन|काय |कोण|কি |কোন|என்ன|எப்ப|"
    r"ఏమి|ఏం |ఎప్పు|ಏನು|ಯಾವ|എന്ത|ഏത|શું|કયું|ਕੀ |ਕਿਹ|କଣ|କେଉଁ",
    re.I,
)
SOON = re.compile(
    r"\b(?:will|going to|have to|must|plan to)\b|(?:ूंगा|ूंगी|ूँगा|ूँगी|ेंगे|ना है|नी है|ने हैं)|णार|ায়চ|বো(?![\u0980-\u09ff])|கப் ?போ|வேன்|బోతు|ತ್ತೇನೆ|ಬೇಕು|ും(?![\u0d00-\u0d7f])|ીશ|વાનું|ਾਂਗਾ|ਾਂਗੇ|ିବି",
    re.I,
)
CAUSES = {
    "drought": re.compile(
        r"drought|no rain|did ?n.t rain|dried up|has dried|सूखा पड़|सूखे से|बारिश नहीं|पानी की कमी|दुष्काळ|पाऊस नाही|খরা|বৃষ্টি হয়নি|வறட்சி|மழை இல்ல|"
        r"కరువు|వర్షం లేక|ಬರಗಾಲ|ಮಳೆ ಇಲ್ಲ|വരൾച്ച|മഴയില്ല|દુષ્કાળ|દુકાળ|વરસાદ નથી|ਸੋਕਾ|ਮੀਂਹ ਨਹੀਂ|ମରୁଡ଼ି|ବର୍ଷା ହୋଇନି",
        re.I,
    ),
    "pest": re.compile(
        r"insect|pest|worm|locust|disease|fung|कीड़|कीट|इल्ली|टिड्डी|रोग|बीमारी|कीड|किडी|अळी|পোকা|রোগ|பூச்சி|புழு|நோய்|పురుగు|తెగులు|ಹುಳ|ಕೀಟ|ರೋಗ|"
        r"പുഴു|കീട|രോഗ|જીવાત|ઈયળ|રોગ|ਕੀੜ|ਰੋਗ|ପୋକ|ରୋଗ",
        re.I,
    ),
    "hail": re.compile(r"\bhail|ओले|ओला|गारपीट|गारा |শিলা|ஆலங்கட்டி|వడగళ్|వడగండ్|ಆಲಿಕಲ್ಲು|ആലിപ്പഴ|કરા |ਗੜੇ|କୁଆପଥର", re.I),
    "flood": re.compile(
        r"flood|under water|standing water|बाढ़|डूब|पानी भर|पूर आ|पाण्यात|বন্যা|ডুবে|வெள்ள|மூழ்க|వరద|మునిగ|ಪ್ರವಾಹ|ಮುಳುಗ|വെള്ളപ്പൊക്ക|മുങ്ങി|પૂર |ડૂબ|ਹੜ੍ਹ|ਡੁੱਬ|ବନ୍ୟା|ବୁଡ଼ି",
        re.I,
    ),
    "animals": re.compile(
        r"animal|\bboar|nilgai|elephant|monkey|\bdeer|cattle|stray|नीलगाय|सूअर|जानवर|हाथी|बंदर|मवेशी|डुक्कर|रानडुक्कर|जनावर|হাতি|শূকর|পশু|জন্তু|பன்றி|யானை|விலங்கு|"
        r"పంది|ఏనుగు|జంతువు|ಹಂದಿ|ಆನೆ|ಪ್ರಾಣಿ|പന്നി|ആന |മൃഗ|ભૂંડ|નીલગાય|રોઝ|પશુ|ਸੂਰ|ਜਾਨਵਰ|ହାତୀ|ଜନ୍ତୁ|ଘୁଷୁରି",
        re.I,
    ),
    "lightning_fire": re.compile(
        r"\bfire\b|burn|lightning|आग |जल गई|बिजली गिर|वीज पड|আগুন|বাজ পড়|தீ |மின்னல்|మంట|అగ్ని|పిడుగు|ಬೆಂಕಿ|ಸಿಡಿಲು|തീ |ഇടിമിന്നൽ|આગ |વીજળી પડ|ਅੱਗ|ନିଆଁ|ବଜ୍ର",
        re.I,
    ),
    "cloudburst": re.compile(
        r"cloud ?burst|बादल फट|ढगफुटी|মেঘ ভাঙ|மேக வெடிப்பு|క్లౌడ్ ?బరస్ట్|ಮೇಘ ಸ್ಫೋಟ|മേഘ ?വിസ്ഫോടന|વાદળ ફાટ|ਬੱਦਲ ਫਟ|ମେଘ ଫଟା", re.I
    ),
    "landslide": re.compile(
        r"land ?slide|भूस्खलन|दरड|ভূমিধস|மண்சரிவு|நிலச்சரிவு|కొండచరియ|ಭೂಕುಸಿತ|ഉരുൾപൊട്ട|മണ്ണിടിച്ച|ભૂસ્ખલન|ਜ਼ਮੀਨ ਖਿਸਕ|ଭୂସ୍ଖଳନ", re.I
    ),
}
HALF = re.compile(r"\bhalf\b|\badhi\b|\baadhi\b|आधी|आधा|आधे|अर्ध|অর্ধেক|আধা|பாதி|సగం|ಅರ್ಧ|പകുതി|અડધ|અર્ધ|ਅੱਧ|ଅଧା", re.I)
WHOLE = re.compile(
    r"\b(?:whole|all|entire|complete|completely|everything)\b|पूरी|पूरा|सारी|सारा|सगळ|संपूर्ण|পুরো|সব|முழு|மொத்த|అంతా|మొత్తం|ಪೂರ್ತಿ|ಎಲ್ಲ|മുഴുവ|આખ|બધ|ਸਾਰ|ਪੂਰ|ପୂରା|ସବୁ",
    re.I,
)
PERCENT = re.compile(r"\s*(?:%|per ?cent|प्रतिशत|फीसदी|टक्के|শতাংশ|சதவீத|శాతం|ಶೇಕಡಾ|ಪ್ರತಿಶತ|ശതമാനം|ટકા|ਫੀਸਦੀ|ପ୍ରତିଶତ)", re.I)
HOURS = re.compile(r"\s*(?:hours?|hrs?|घंट|घण्ट|तास|ঘণ্টা|মণি|மணி நேர|గంట|ಗಂಟೆ|മണിക്കൂ|કલાક|ਘੰਟ|ଘଣ୍ଟା)", re.I)
DAYS = re.compile(r"\s*(?:days?|दिन|दिवस|দিন|நாள்|నாட்கள்|రోజు|ದಿನ|ദിവസ|દિવસ|ਦਿਨ|ଦିନ)", re.I)
MONEY = re.compile(
    r"money|account|income|khata|paisa|पैस|हिसाब|खात|खाता|টাকা|হিসাব|பணம்|கணக்கு|డబ్బు|లెక్క|ఖాతా|ಹಣ|ದುಡ್ಡು|ಲೆಕ್ಕ|പണം|കണക്ക|પૈસા|હિસાબ|ખાત|ਪੈਸ|ਹਿਸਾਬ|ଟଙ୍କା|ହିସାବ",
    re.I,
)
EXCHANGE = re.compile(
    r"post|listing|exchange|advert|farmers.? market|पोस्ट|लिस्ट|बाज़ार में डाल|जाहिरात|পোস্ট|பதிவு|పోస్ట్|ಪೋಸ್ಟ್|പോസ്റ്റ്|પોસ્ટ|ਪੋਸਟ|ପୋଷ୍ଟ",
    re.I,
)
MAUND = re.compile(r"\d\s*(?:maunds?|manns?|मण|मन|মণ|મણ|ਮਣ|ମହଣ)(?!\w)", re.I)
TRUCK = re.compile(
    r"truck|lorry|tempo|gaa?di|ट्रक|गाड़ी|गाडी|ট্রাক|গাড়ি|லாரி|வண்டி|లారీ|ట్రక్|ಲಾರಿ|ಟ್ರಕ್|ലോറി|ട്രക്ക്|ટ્રક|ગાડી|ਟਰੱਕ|ਗੱਡੀ|ଟ୍ରକ|ଗାଡ଼ି", re.I
)


PUZZLED = re.compile(
    r"^\W*(?:(?:sorry|oh|ok(?:ay)?|wait|mitra)\W+)?(?:what|what what|huh|hm+ what|pardon|sorry|excuse me|come again|say what|what was that|what did you say|what do you mean|"
    r"i (?:did ?n.?t|do ?n.?t|could ?n.?t) (?:get|understand|hear|follow)(?: (?:it|that|you|this))?|not clear|kya|kay|"
    r"क्या|क्या बोला|क्या बोले|क्या कहा|समझ नहीं आया|समझा नहीं|नहीं समझा|मतलब|काय|काय म्हणालास|काय म्हणालात|समजलं नाही|समजले नाही|कळलं नाही|কী|কি|কী বললে|বুঝিনি|বুঝলাম না|"
    r"என்ன|என்ன சொன்ன|புரியல|புரியவில்லை|ఏమిటి|ఏంటి|ఏమన్నావు|అర్థం కాలేదు|ಏನು|ಏನಂದೆ|ಅರ್ಥ ಆಗಲಿಲ್ಲ|ಅರ್ಥವಾಗಲಿಲ್ಲ|എന്ത്|എന്താ|മനസ്സിലായില്ല|શું|શું કહ્યું|સમજાયું નહીં|ਕੀ|ਕੀ ਕਿਹਾ|ਸਮਝ ਨਹੀਂ ਆਈ|କଣ|କ'ଣ|ବୁଝିଲି ନାହିଁ)\W*$",
    re.I,
)
QUESTION = re.compile(
    r"^\W*(?:(?:and|so|ok(?:ay)?|mitra|hey|please)\W+)*(?:what|which|who|whom|whose|why|how|where|when (?:is|are|do|does|did|will|should|can|was|am)|do i|did i|have i|am i|is|are|was|does|will|"
    r"tell me (?:about|my|what|which|who|how|when|if)|show|read|any)\b|क्या |कौन|क्यों|कब |कितन|कहाँ|कहां|काय |कोण|किती|कधी|কি |কী |কোন|কত|কখন|என்ன|எப்ப|எத்தனை|எவ்வளவு|யார்|"
    r"ఏమి|ఏం |ఎప్పు|ఎంత|ఎవరు|ಏನು|ಯಾವ|ಎಷ್ಟು|ಯಾರು|എന്ത|ഏത|എത്ര|ആര|શું|કયું|કેટલ|ક્યારે|કોણ|ਕੀ |ਕਿਹ|ਕਿੰਨ|ਕਦੋਂ|ਕੌਣ|କଣ|କେଉଁ|କେତେ|କେବେ",
    re.I,
)
MIGHT = re.compile(
    r"\b(?:if|suppose|after)\b.*\b(?:how|what|which|will i|would i|can i|should i)\b|\b(?:how|what|which|will i|would i|can i|should i)\b.*\bif\b|"
    r"(?:अगर|यदि).*(?:कितन|क्या|कौन)|\bतो (?:कितन|क्या)|(?:तर|जर).*(?:किती|काय)|যদি.*(?:কত|কি)|(?:ால்|ல்) எவ்வளவு|(?:ితే|తే) ఎంత|ರೆ ಎಷ್ಟು|ാൽ എത്ര|તો કેટલ|ਤਾਂ ਕਿੰਨ|ତେବେ କେତେ",
    re.I,
)
TELLS = ("remind", "spent", "sold", "got", "diary", "alert", "harvested", "sowed", "mark", "move")


def puzzled(said: str) -> bool:
    """ "What?" on its own: the farmer did not catch the last answer."""
    return bool(PUZZLED.match(said.replace("’", "'")))


def only_asks(said: str) -> bool:
    """A question that tells nothing new, so nothing may be saved from it."""
    if puzzled(said) or instant.heard_question(said):
        return True
    if MIGHT.search(said) and not has("remind", said) and not has("alert", said):
        # "If I sell my onion today, how much will I get" sells nothing.
        return True
    return bool(QUESTION.search(said)) and not instant.several(said) and not any(has(word, said) for word in TELLS)


CLAIM = re.compile(
    r"\b(?:i(?:'ve| have)?|has been|have been|is|are) (?:now |just )?(?:saved|added|set|noted|recorded|updated|changed|removed|deleted|scheduled|written|created)\b|"
    r"(?:सेव|दर्ज|नोट|सेट|अपडेट|जोड़|लिख|हटा|बदल) ?(?:कर)? ?(?:दिया|दी|लिया|ली|दिए)|(?:नोंदव|जोड|सेव्ह|काढ|बदल|लाव)\S* ?(?:केल|आहे|ला|ली|ले)|"
    r"(?:সেভ|যোগ|নোট|লিখে|মুছে) (?:করেছি|করা হয়েছে|রেখেছি|দিয়েছি)|சேர்த்துவிட்டேன்|சேமித்த|பதிவு செய்த|చేర్చాను|జోడించాను|సేవ్ చేశా|నమోదు చేశా|ಸೇರಿಸಿದ|ಉಳಿಸಿದ|ದಾಖಲಿಸಿದ|ചേർത്തു|സേവ് ചെയ്|"
    r"ઉમેર્યું|સેવ કર્ય|નોંધ્ય|ਜੋੜ ਦਿੱਤ|ਸੇਵ ਕਰ ਦਿੱਤ|ਲਿਖ ਦਿੱਤ|ଯୋଡ଼ି ଦେ|ସେଭ କ",
    re.I,
)


def _word(name: str) -> str:
    return tables()[0][name].pattern


def refused(said: str) -> bool:
    """ "Delete all? No no, don't": the farmer takes the request back in the same breath."""
    if not (has("remove", said) or re.search(CANCEL, said, re.I)) or not has("not", said):
        return False
    more = rf"[{LETTER}]*"
    out = rf"(?:{_word('remove')}|{CANCEL}){more}"
    return bool(re.search(rf"{_word('not')}\s+{out}|{out}\s+{_word('not')}\W*$|{_word('not')}\W*$", said, re.I))


def bare_removal(said: str) -> bool:
    """ "Remove that", "cancel the last one": a removal that names nothing means the thing saved last."""
    if len(said.split()) > 7 or not (has("remove", said) or re.search(CANCEL, said, re.I)) or has("not", said):
        return False
    rest = re.sub(rf"(?:{_word('remove')}|{CANCEL})[{LETTER}]*", " ", said, flags=re.I)
    return not re.search(rf"[{LETTER}]", IT.sub(" ", rest))


def looks_back(said: str) -> bool:
    """A question about what was done, not a request to do it."""
    return bool(ASKING.search(said))


def _acres(text: str) -> float | None:
    return next((v for v, _, end in instant.numbers(text) if tables()[0]["acre"].match(text[end:].lstrip())), None)


def hours_ago(text: str) -> float | None:
    """How long ago something happened, from "last night", "5 days ago" or "3 hours back"."""
    for value, _, end in instant.numbers(text):
        if HOURS.match(text[end:]):
            return value
        if DAYS.match(text[end:]):
            return value * 24
    moment = now()
    if day := instant._day(text, past=True):
        back = (today() - day).days
        clock = 22 if has("night", text) else 8 if has("morning", text) else 18 if has("evening", text) else 12
        if back or clock <= moment.hour:
            return max(1, back * 24 + moment.hour - clock)
    return None


def loss(said: str, action: Doc) -> Doc:
    """Cause, share and time of a loss go on an insurance paper, so only spoken ones count."""
    text = instant.clean(said)
    cause = next((name for name, words in CAUSES.items() if words.search(text)), None)
    share = next((v for v, _, end in instant.numbers(text) if PERCENT.match(text[end:]) and 1 <= v <= 100), None)
    share = share or (50 if HALF.search(text) else 100 if WHOLE.search(text) else None)
    ago, acres = hours_ago(text), _acres(text)
    found = {key: value for key, value in action.items() if key not in ("share", "hours_ago")}
    if cause and not (cause == "flood" and str(action.get("cause", "")).startswith("cut_")):
        found["cause"] = cause
    for key, value in (("share", share), ("hours_ago", ago), ("acres", acres)):
        if value:
            found[key] = value
    return found


def entry(said: str, action: Doc) -> Doc:
    """Money: the day, the kind of cost and the amount that were spoken. A cost still to come is work, not money spent."""
    text = instant.clean(said)
    ahead = has("tomorrow", text) and not has("yesterday", text) and SOON.search(text)
    if ahead and not has("sold", text):
        when = today() + timedelta(days=1)
        return {"type": "add_task", "title": said.strip()[:100], "day": when.isoformat(), "time": "09:00"}
    day = instant._day(text, past=True)
    kinds = pick(1, text)
    found = {**action, **({"day": day.isoformat()} if day else {})}
    if action.get("kind") == "expense" and len(kinds) == 1:
        found["category"] = kinds[0]
    return found


def weekday(said: str) -> str:
    """The date of the one weekday that was named; the model often miscounts it."""
    text = instant._plain(instant.clean(said))
    named = [
        names
        for names in WEEKDAYS
        if any(re.search(rf"(?<![{LETTER}]){re.escape(n)}", text) for n in instant._plain(names).split())
    ]
    day = (
        instant._day(said, past=False)
        if len(named) == 1 and not any(has(w, said) for w in ("today", "tomorrow"))
        else None
    )
    return day.isoformat() if day and not EVERYDAY.search(said) else ""


EVERYDAY = re.compile(r"\bevery|\bhar\b|हर |प्रत्येक|दर |প্রতি|ஒவ்வொரு|ప్రతి|ಪ್ರತಿ|എല്ലാ|દર |ਹਰ |ପ୍ରତି", re.I)


def settle(said: str, page: str, action: Doc) -> Doc:
    kind = action.get("type")
    if kind == "add_money":
        return entry(said, action)
    if kind == "report_loss":
        return loss(said, action)
    if kind in ("add_task", "change_task") and (day := weekday(said)):
        return {**action, "day": day}
    if kind == "start_crop" and (acres := _acres(instant.clean(said))):
        return {**action, "acres": acres}
    if kind == "post_listing" and MAUND.search(instant.clean(said)):
        # A maund is 20 kg in Gujarat and 40 kg in the north, so it is kept as it was said.
        return {**action, "unit": "mann", "per": "mann"}
    if kind == "show_list" and page == "truck" and TRUCK.search(said):
        return {"type": "show_trucks"}
    return action


# ---- a mandi slip told aloud

PARTS = {
    "commission": re.compile(r"commission|aa?dhat|dalali|कमीशन|कमिशन|आढ़त|आडत|दलाली|কমিশন|কমিসন|கமிஷன்|కమీషన్|ಕಮಿಷನ್|കമ്മീഷൻ|കമ്മിഷൻ|કમિશન|ਕਮਿਸ਼ਨ|ਆੜ੍ਹਤ|କମିଶନ", re.I),
    "loading": re.compile(r"loading|hamali|labou?r|लोडिंग|हमाली|मज़दूरी|मजदूरी|हम्माली|লোডিং|মজুরি|ஏற்றுக்கூலி|கூலி|హమాలీ|కూలీ|ಹಮಾಲಿ|ಕೂಲಿ|കൂലി|હમાલી|મજૂરી|ਮਜ਼ਦੂਰੀ|ਲੋਡਿੰਗ|ମଜୁରି", re.I),
    "weighing": re.compile(r"weigh|tolai|तुलाई|तोलाई|तौल|तोलाई|ওজন|எடை|తూకం|ತೂಕ|തൂക്ക|તોલાઈ|ਤੁਲਾਈ|ଓଜନ", re.I),
    "paid": re.compile(
        r"\bgot\b|\bpaid\b|receiv|gave me|in hand|\bmile\b|मिले|मिला|मिली|दिए|दिये|मिळाले|दिले|পেয়েছি|পেলাম|দিয়েছে|கிடைத்த|வந்தது|கொடுத்த|వచ్చింది|వచ్చాయి|ఇచ్చా|"
        r"ಸಿಕ್ಕಿ|ಬಂತು|ಕೊಟ್ಟ|കിട്ടി|തന്നു|મળ્યા|આપ્યા|ਮਿਲੇ|ਦਿੱਤੇ|ମିଳିଲା|ପାଇଲି|ଦେଲେ",
        re.I,
    ),
}  # fmt: skip


def slip(said: str) -> Doc | None:
    """Each figure of a sale told on the bill page in its place; None when it is not a whole slip."""
    text = instant.clean(said)
    crop = next(iter(crops.mentioned(text)), None)
    found: Doc = {}
    kilos, units, free = False, tables()[0], []
    for value, start, end in instant.numbers(text):
        after = text[end:].lstrip()
        if "quantity" not in found and units["quintal"].match(after):
            found["quantity"] = value
        elif "quantity" not in found and units["kg"].match(after):
            found["quantity"], kilos = value / 100, True
        else:
            free.append((value, start, end))
    if len(free) == 1 and PARTS["paid"].search(text):
        # Only the money received was told; the rate has to be asked.
        return None
    for name, words in PARTS.items():
        if not (hit := words.search(text)) or not free:
            continue

        def far(number: tuple[float, int, int], hit: re.Match[str] = hit) -> int:
            """The figure beside the word is meant, and a pause between them counts against it."""
            between = text[hit.end() : number[1]] if number[1] >= hit.end() else text[number[2] : hit.start()]
            return len(between) + 20 * len(re.findall(r"[,;.]|\band\b", between)) + (number[1] < hit.start())

        best = max(free) if name == "paid" else min(free, key=far)
        if name != "paid" or best[0] > 5 * min(free)[0]:
            found[name] = best[0]
            free.remove(best)
    if free:
        found["rate"] = free[0][0]
    if not crop or "quantity" not in found or "rate" not in found:
        return None
    if kilos and found["rate"] < 300:
        found["rate"] *= 100
    gross = found["quantity"] * found["rate"]
    if not 0.3 * gross <= found.get("paid", gross) <= 1.1 * gross:
        found.pop("paid")
    return {"type": "check_bill", "crop": crop, **found}
