"""Everyday farm requests understood without the language model, in 11 languages, several in one sentence."""

import re
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import date, timedelta

from app.agent import counting, words
from app.agent.lexicon import JOIN, LETTER, MONTHS, WEEKDAYS, has, pick, tables
from app.core.clock import today
from app.domain import crops, geo
from app.services import schemes
from app.store import Doc

LONGEST = 16
DIGITS = {ord(ch): str(n) for zero in (0x966, 0x9E6, 0xA66, 0xAE6, 0xB66, 0xBE6, 0xC66, 0xCE6, 0xD66)
          for n, ch in enumerate(map(chr, range(zero, zero + 10)))}  # fmt: skip
SCALE = [
    (100000, r"lakhs?|lacs?|लाख|লাখ|লক্ষ|லட்சம்|లక్ష|ಲಕ್ಷ|ലക്ഷം|લાખ|ਲੱਖ|ଲକ୍ଷ"),
    (1000, r"thousand|hazaa?r|hajaa?r|k|हज़ार|हजार|হাজার|ஆயிரம்|వేలు|వేల|ಸಾವಿರ|ആയിരം|હજાર|ਹਜ਼ਾਰ|ହଜାର"),
    (100, r"hundred|sau|सौ|शे|শো|শ|நூறு|వందలు|వందల|ನೂರು|നൂറ്|સો|ਸੌ|ଶହ"),
]
NUMBER = re.compile(
    rf"(?<![\d.])(\d+(?:\.\d+)?)(?:\s*({'|'.join(unit for _, unit in SCALE)})(?![{LETTER}]))?", re.I
)  # fmt: skip
CLAUSE = re.compile(rf"\s*[,;.।|?!]+(?!\d)\s*|\s+(?<![{LETTER}])(?:{'|'.join(JOIN.split())})(?![{LETTER}])\s+", re.I)
MONTH = re.compile("month|mahin|महीन|महिन|মাস|மாத|నెల|ತಿಂಗಳ|മാസ|મહિન|ਮਹੀਨ|ମାସ", re.I)
FORMS = {
    "income support": "pm_kisan",
    "loan": "kcc",
    "soil test": "soil_test",
    "solar pump": "solar_pump",
    "tractor": "machinery",
}
MOVE = {
    "top": r"(?:go|scroll|move)?\s*(?:back )?(?:to )?(?:the )?(?:very )?top(?: of (?:the |this )?page)?|सबसे ऊपर(?: जाओ| चलो)?|सर्वात वर(?: जा)?",
    "bottom": r"(?:go|scroll|move)?\s*(?:to )?(?:the )?(?:very )?bottom(?: of (?:the |this )?page)?|सबसे नीचे(?: जाओ| चलो)?|सर्वात खाली(?: जा)?",
    "down": r"(?:go|scroll|move) down(?: a (?:bit|little))?|(?:थोड़ा )?नीचे (?:जाओ|करो|चलो|स्क्रॉल करो)|खाली जा|নিচে যাও|கீழே போ|కిందికి వెళ్ళు|ಕೆಳಗೆ ಹೋಗು|താഴേക്ക് പോകൂ|નીચે જાઓ|ਹੇਠਾਂ ਜਾਓ|ତଳକୁ ଯାଅ",
    "up": r"(?:go|scroll|move) up(?: a (?:bit|little))?|(?:थोड़ा )?ऊपर (?:जाओ|करो|चलो|स्क्रॉल करो)|वर जा|উপরে যাও|மேலே போ|పైకి వెళ్ళు|ಮೇಲೆ ಹೋಗು|മുകളിലേക്ക് പോകൂ|ઉપર જાઓ|ਉੱਪਰ ਜਾਓ|ଉପରକୁ ଯାଅ",
}
UNDO = re.compile(
    r"^\s*(?:undo|undo (?:that|it)|(?:undo|remove|delete|cancel) (?:the |my )?last(?: (?:one|thing|entry|task|work|action))?|पिछला (?:वाला )?(?:हटाओ|हटा दो|रद्द करो)|आखिरी (?:वाला )?(?:हटाओ|हटा दो)|take (?:it|that|this) back|(?:इसे|यह|उसे|ये) (?:वापस )?(?:हटा दो|हटाओ|रद्द करो|वापस लो)|(?:हे|ते) (?:परत घ्या|काढून टाका|रद्द करा)|वापस लो|वापस करो|wapas lo|hatao|हटाओ|रद्द करो|काढून टाका|परत घ्या|"
    r"মুছে দাও|ফিরিয়ে নাও|திரும்ப எடு|நீக்கு|వెనక్కి తీసుకో|తీసేయ్|ಹಿಂದೆ ತೆಗೆದುಕೋ|ತೆಗೆದುಹಾಕು|തിരിച്ചെടുക്കൂ|പാછું લો|પાછું લો|ਵਾਪਸ ਲਓ|ਹਟਾਓ|ଫେରାଇ ନିଅ)\s*[.!।]*\s*$",
    re.I,
)
END = re.compile(
    r"^\s*(?:(?:ok(?:ay)? )?(?:bye|goodbye|good bye|stop|that's all|thats all)|bas|बस|बाय|थांब|থামো|பை|போதும்|நிறுத்து|ఆపు|చాలు|ನಿಲ್ಲಿಸು|ಸಾಕು|നിർത്തൂ|മതി|બસ|ਬੱਸ|ବନ୍ଦ)\s*[.!।]*\s*$",
    re.I,
)
THANKS = re.compile(
    r"^\s*(?:thanks?(?: you)?(?: (?:so|very) much)?|dhanyava+d|shukriya|धन्यवाद|शुक्रिया|आभारी? आहे|ধন্যবাদ|நன்றி|ధన్యవాదాలు|ಧನ್ಯವಾದಗಳು|നന്ദി|આભાર|ਧੰਨਵਾਦ|ଧନ୍ୟବାଦ)\s*[.!।]*\s*$",
    re.I,
)
FILL = re.compile(
    rf"(?<![{LETTER}])(?:please|me|my|to|for|the|a|an|on|at|of|zara|mujhe|muje|मुझे|मला|कृपया|आमाके|আমাকে|எனக்கு|నాకు|ನನಗೆ|എനിക്ക്|મને|ਮੈਨੂੰ|ମୋତେ|"
    rf"के लिए|ke liye|ko|को|कि|ki|a\.?m\.?|p\.?m\.?)(?![{LETTER}])",
    re.I,
)
THINK = re.compile(
    r"\b(?:how (?:does|do|to|can|should)|why|what is|what are|difference|benefits?|advantages?|kaise|kyon|kyu)\b|कैसे|क्यों|फायदे|फ़ायदे|अंतर|कसे|कसा करा|फायदा|कीভাবে|কেন|"
    r"எப்படி|ஏன்|ఎలా|ఎందుకు|ಹೇಗೆ|ಏಕೆ|ಯಾಕೆ|എങ്ങനെ|എന്തുകൊണ്ട്|કેવી રીતે|કેમ|ਕਿਵੇਂ|ਕਿਉਂ|କିପରି|କେମିତି|କାହିଁକି",
    re.I,
)
MEANING = re.compile(
    r"^\W*(?:please )?(?:what(?:'s| is| are)|define) (?!.*\b(?:the|my|our|price|rate|today|tomorrow|now|this|that)\b)|\bmeaning of\b|"
    r"\bwhat (?:does|do) .+ mean|\bwhat .+ means\b|\b(?:kya|kise) (?:hota|hoti|hote|kehte|kahte)|\bmatlab kya|\bmhanje kay|\bwhy\b|"
    r"क्या (?:होता|होती|होते)|मतलब|किसे कहते|क्यों|म्हणजे काय|म्हणजे नक्की|का असत|কাকে বলে|মানে কি|মানে কী|বলতে কি|বলতে কী|কেন|"
    r"என்றால் என்ன|ஏன்|అంటే ఏ|ఎందుకు|ಎಂದರೇನು|ಎಂದರೆ ಏ|ಅಂದ್ರೆ ಏ|ಅಂದರೆ ಏ|ಯಾಕೆ|ಏಕೆ|എന്നാൽ എന്ത|എന്തുകൊണ്ട്|એટલે શું|ਕੀ ਹੁੰਦ|ਕਿਉਂ|କାହାକୁ କୁହ|ମାନେ କ|କାହିଁକି",
    re.I,
)
# "How much profit can it give": the thing meant is in the talk before, which only the model has.
REFERS = re.compile(
    r"\b(?:it|its|them|those|these|they|that one|which one|which of|the other|he|she|him|her)\b|(?:^|\s)(?:उस|उन|इन|इसमें|इससे|इसका|त्या|त्यात|यातल|ওটা|সেটা|এর |அதில்|அது|அதன்|అందులో|దాని|అది|ಅದರ|ಅದು|അതി|അത|તેમા|તેનો|એનો|ਉਸ|ਇਸ ਵਿ|ତାହା|ସେଥି)",
    re.I,
)
LOOKS = {
    "show_money",
    "water_need",
    "show_price",
    "spray_time",
    "show_crop",
    "fertiliser_dose",
    "sell_advice",
    "what_to_grow",
}
PAID_BACK = re.compile(
    r"\b(?:paid|gave|given|returned|pays)\b.*\bback\b|\breturned\b|\bpaid (?:me|him|her|them)\b|लौटा|लौटाए|वापस (?:किए|कर|दि|दे)|परत (?:के|दि|दे|मिळ)|ফেরত|திருப்பி|తిరిగి ఇచ్చ|ಹಿಂತಿರುಗಿ|ವಾಪಸ್|തിരികെ|"
    r"પાછા|પાછો|પરત|ਵਾਪਸ|ਮੋੜ|ଫେରାଇ|ଫେରସ୍ତ",
    re.I,
)
AHEAD = re.compile(
    r"\bwill\b|going to|\bnext (?:week|month|year)\b|go(?:es)? up|go(?:es)? down|बढ़ेग|बढ़ेंगे|गिरेग|घटेग|होगा|अगले|वाढेल|उतरेल|होईल|बाढ़বে|বাড়বে|কমবে|ஏறுமா|குறையுமா|பெருகும்|పెరుగుతు|తగ్గుతు|ಹೆಚ್ಚುತ್ತ|ಏರುತ್ತ|ಕಡಿಮೆಯಾಗುತ್ತ|കൂടുമോ|കുറയുമോ|વધશે|ઘટશે|ਵਧੇਗ|ਘਟੇਗ|ବଢ଼ିବ|କମିବ",
    re.I,
)
BEST = re.compile(
    r"\b(?:best|highest|most|better)\b|सबसे (?:अच्छ|ज्यादा|ज़्यादा)|सगळ्यात|सर्वात|সবচেয়ে|அதிக|சிறந்த|ఎక్కువ|మంచి ధర|ಹೆಚ್ಚು|ഏറ്റവും|સૌથી|ਸਭ ਤੋਂ|ସବୁଠାରୁ",
    re.I,
)
PAST = re.compile(
    r"\b(?:did|have|has|was|were|had) (?:i|we)\b|\blast time\b|\bi (?:did|sprayed|gave)\b|(?:किया|डाला|दिया|छिड़का) था|कब (?:किया|डाला|दिया)|(?:केली|केलं|मारली|टाकल)|করেছিলাম|দিয়েছিলাম|செய்தேன்|அடித்தேன்|చేశాను|కొట్టాను|ಮಾಡಿದ್ದೆ|ಹೊಡೆದ|ചെയ്ത|અગાઉ|કર્યું હતું|ਕੀਤਾ ਸੀ|କରିଥିଲି",
    re.I,
)
COUNT = re.compile(
    r"\bhow many (?:\w+ )?(?:tasks?|works?|jobs?|reminders?)\b|कितने (?:काम|रिमाइंडर)|किती (?:काम|कामं|कामे|रिमाइंडर)|(?:কতগুলো|কয়টা|কত) (?:কাজ|রিমাইন্ডার)|எத்தனை (?:வேலை|நினைவூட்ட)|ఎన్ని (?:పనులు|రిమైండర్)|"
    r"ಎಷ್ಟು (?:ಕೆಲಸ|ರಿಮೈಂಡರ್)|എത്ര (?:ജോലി|റിമൈൻഡർ)|કેટલા(?:ં)? (?:કામ|રિમાઇન્ડર)|ਕਿੰਨੇ (?:ਕੰਮ|ਰਿਮਾਈਂਡਰ)|କେତେ(?:ଟି|ଟା)? (?:କାମ|ରିମାଇଣ୍ଡର)",
    re.I,
)
MINE = (
    (
        "age",
        r"\bhow old (?:am|are) (?:i|me)\b|\bmy age\b|मेरी (?:उम्र|उमर|आयु)|(?:माझं|माझे|माझा) वय|என் வயது|எனக்கு (?:என்ன|எத்தனை) வயது|నా వయ(?:సు|స్సు)|আমার বয়স|મારી (?:ઉંમર|ઉમર)|ನನ್ನ ವಯಸ್ಸು|എന്റെ വയസ്സ്|എന്റെ പ്രായം|ਮੇਰੀ ਉਮਰ|ମୋ(?:ର)? ବୟସ|मैं कितने साल",
    ),
    (
        "name",
        r"\bmy name\b|\bwho am i\b|मेरा नाम|(?:माझं|माझे) नाव|मी कोण आहे|मैं कौन हूँ|என் பெயர்|నా పేరు|আমার নাম|મારું નામ|ನನ್ನ ಹೆಸರ|എന്റെ പേര|ਮੇਰਾ ਨਾਮ|ਮੇਰਾ ਨਾਂ|ମୋ(?:ର)? ନା(?:ମ|ଁ)",
    ),
    (
        "village",
        r"\bmy village\b|\bwhere do i live\b|मेरा (?:गाँव|गांव)|(?:माझं|माझे) गाव|என் (?:ஊர்|கிராமம்)|నా (?:ఊరు|గ్రామం)|আমার গ্রাম|મારું ગામ|ನನ್ನ (?:ಊರು|ಹಳ್ಳಿ|ಗ್ರಾಮ)|എന്റെ (?:ഗ്രാമം|നാട്)|ਮੇਰਾ ਪਿੰਡ|ମୋ(?:ର)? ଗାଁ",
    ),
    (
        "land",
        r"\bhow much land (?:do )?i (?:have|own)?|\bhow much land do i|(?:मेरे पास|मेरी) (?:कितनी|कितना) (?:ज़मीन|जमीन)|माझ्याकडे किती (?:जमीन|शेती)|(?:என்னிடம்|எனக்கு) எவ்வளவு நிலம்|నా దగ్గర ఎంత (?:భూమి|పొలం)|আমার কত জমি|મારી પાસે કેટલી જમીન|ನನ್ನ ಬಳಿ ಎಷ್ಟು (?:ಜಮೀನು|ಭೂಮಿ)|എനിക്ക് എത്ര (?:ഭൂമി|സ്ഥലം)|ਮੇਰੇ ਕੋਲ ਕਿੰਨੀ ਜ਼ਮੀਨ|ମୋ(?:ର)? କେତେ ଜମି",
    ),
    (
        "time",
        r"\bwhat(?: is|'s)? (?:the )?time\b(?! (?:should|to|is good|do|will))|कितने बजे हैं|(?:समय|टाइम) क्या (?:है|हुआ)|किती वाजले|மணி என்ன|టైమ్ ఎంత|సమయం ఎంత|কয়টা বাজে|કેટલા વાગ્યા|ಸಮಯ ಎಷ್ಟು|സമയം എത്ര|ਕਿੰਨੇ ਵਜੇ ਹਨ|କେତେଟା ବାଜିଛି",
    ),
    (
        "date",
        r"\bwhat(?: is|'s)? (?:the |today'?s )?date\b(?! (?:of|for))|\bwhat day is (?:it|today)\b|आज (?:कौन सा दिन|क्या (?:तारीख|दिन)|कौन सी तारीख|तारीख क्या)|आज (?:कोणता वार|किती तारीख|तारीख काय)|இன்று என்ன (?:தேதி|கிழமை)|ఈరోజు (?:ఏ రోజు|తేదీ ఎంత|ఏ తేదీ)|আজ (?:কত তারিখ|কী বার|কি বার)|આજે (?:કઈ તારીખ|કયો વાર|શું તારીખ)|ಇಂದು (?:ಯಾವ ದಿನ|ದಿನಾಂಕ)|ഇന്ന് (?:എന്ത് ദിവസം|തീയതി|ഏത് ദിവസം)|ਅੱਜ (?:ਕੀ ਤਾਰੀਖ|ਕਿਹੜਾ ਦਿਨ|ਕਿਹੜੀ ਤਾਰੀਖ)|ଆଜି (?:କେତେ ତାରିଖ|କେଉଁ ଦିନ|କି ବାର)",
    ),
)
MINE_ASKED = tuple((what, re.compile(words, re.I)) for what, words in MINE)
# "My age is 22" tells it; only a question about it is answered.
ASKS_IT = re.compile(
    r"^\W*(?:(?:and|so|ok|mitra|hey|please)\W+)*(?:what|who|how|where|which|tell|say|do you|can you|now)\b|क्या|कितन|कौन|बताओ|बताइए|काय|किती|कोण|सांग|என்ன|எவ்வளவு|எத்தனை|சொல்|ఏమి|ఏంటి|ఎంత|ఏది|ఏ |చెప్ప|কী|কি|কত|কোন|কয়|বলো|"
    r"શું|કેટલ|કઈ|કયું|કયો|કહો|ಏನು|ಎಷ್ಟು|ಯಾವ|ಹೇಳ|ಹೆಸರೇನು|എന്ത|എത്ര|ഏത|പറ|ਕੀ|ਕਿੰਨ|ਕਿਹੜ|ਦੱਸ|କଣ|କ'ଣ|କେତେ|କେଉଁ|କି |କୁହ",
    re.I,
)
ASKED_PAST = re.compile(
    r"^(?:and |so )?(?:did|have|when did|what did|what have|which .* did) (?:i|we)\b|(?:कब|क्या|कौन सी).*(?:छिड़की|छिड़का|डाली|मारी)|(?:कधी|काय).*(?:फवारल|मारल|केली)",
    re.I,
)
RECALL = re.compile(
    r"\bremind me (?:what|which|when(?!.*\b(?:price|rate)\b)|of my|about my (?:work|tasks?|reminders?)\b)|"
    # "Do I have anything to do tomorrow", said without the word work or reminder.
    r"^(?:do|did|will|is|are|have|any).*\b(?:anything|something|nothing)\b(?! wrong| else to grow)(?: to do| planned| due| pending| left)?(?: (?:today|tomorrow|this week|on \w+day))?$|"
    r"कुछ (?:काम |भी )?करना (?:है|होगा|पड़ेगा)|काही (?:काम )?(?:करायच|करायचं|करायचे)|(?:किছু|কিছু) করতে হবে|ஏதாவது (?:வேலை|செய்ய)|ఏదైనా పని|ఏమైనా (?:పని|చేయాల)|"
    r"ಏನಾದರೂ (?:ಮಾಡಬೇಕ|ಕೆಲಸ)|എന്തെങ്കിലും (?:ചെയ്യണ|ജോലി)|(?:કંઈ|કાંઈ|કઈ) (?:કામ )?કરવાનું|ਕੁਝ (?:ਕੰਮ )?ਕਰਨਾ|କିଛି (?:କାମ )?କରିବାକୁ",
    re.I,
)
# "Reminder" alone is the thing already saved; one is made only when the sentence says so.
MAKING = re.compile(
    r"\b(?:set|add|make|create|put|new|schedule|start|keep|lagao|laga|bana|daal|rakh\w*)\b|\breminder (?:to|for (?!today|tomorrow|this|next|my))\b|"
    r"\bremind (?:me|us) (?!what|which|when|of my|about my)|\d\s*(?:am|pm|बजे|वाजता)|"
    r"लगा|बना|डाल|जोड़|सेट|रख|दिला|लाव|ठेव|जोड|টা দাও|সেট|যোগ|লাগা|বসা|করিয়ে|வை|சேர்|அமை|போடு|పెట్ట|సెట్|జోడ|చేర్చ|ಇಡು|ಹಾಕ|ಸೆಟ್|ಸೇರಿಸ|വെക്ക|വയ്ക്ക|സെറ്റ്|ചേർ|"
    r"મૂક|સેટ|ઉમેર|લગાવ|ਲਗਾ|ਲਾ ਦ|ਸੈੱਟ|ਜੋੜ|ਪਾ ਦ|ଲଗା|ସେଟ|ଯୋଡ|ରଖ",
    re.I,
)
QUESTION_WORDS = set(
    [
        "what",
        "which",
        "who",
        "whom",
        "whose",
        "why",
        "how",
        "when",
        "where",
        "huh",
        "tell",
        "show",
        "read",
        "say",
        "give",
        "me",
        "about",
        "my",
        "mine",
        "the",
        "a",
        "an",
        "is",
        "are",
        "do",
        "does",
        "did",
        "i",
        "you",
        "have",
        "any",
        "there",
        "of",
        "on",
        "it",
        "this",
        "that",
        "list",
        "all",
        "see",
        "check",
        "please",
        "क्या",
        "कौन",
        "कौनसा",
        "क्यों",
        "कब",
        "कहाँ",
        "कहां",
        "कैसे",
        "कितना",
        "बताओ",
        "बताइए",
        "दिखाओ",
        "मेरे",
        "मेरा",
        "मेरी",
        "के",
        "बारे",
        "में",
        "है",
        "हैं",
        "काय",
        "कोण",
        "का",
        "कधी",
        "कुठे",
        "कसे",
        "किती",
        "सांग",
        "सांगा",
        "दाखव",
        "माझे",
        "माझा",
        "माझी",
        "আমার",
        "কী",
        "কি",
        "কে",
        "কেন",
        "কখন",
        "বলো",
        "দেখাও",
        "என்ன",
        "யார்",
        "ஏன்",
        "எப்போது",
        "சொல்லு",
        "என்",
        "ఏమిటి",
        "ఏంటి",
        "ఎవరు",
        "ఎందుకు",
        "ఎప్పుడు",
        "చెప్పు",
        "నా",
        "ಏನು",
        "ಯಾರು",
        "ಯಾಕೆ",
        "ಯಾವಾಗ",
        "ಹೇಳು",
        "ನನ್ನ",
        "എന്ത്",
        "എന്താ",
        "ആര്",
        "എന്തുകൊണ്ട്",
        "എപ്പോൾ",
        "പറയൂ",
        "എന്റെ",
        "શું",
        "કોણ",
        "કેમ",
        "ક્યારે",
        "કહો",
        "મારા",
        "મારી",
        "ਕੀ",
        "ਕੌਣ",
        "ਕਿਉਂ",
        "ਕਦੋਂ",
        "ਦੱਸੋ",
        "ਮੇਰੇ",
        "ਮੇਰੀ",
        "କଣ",
        "କିଏ",
        "କାହିଁକି",
        "କେବେ",
        "କୁହ",
        "ମୋର",
    ]
)


ASKED_WHEN = re.compile(
    r"^\W*(?:and |so |ok )*(?:when|what|which|who)\b(?! if| about)(?!.*\bcan you\b).*\b(?:remind|reminding|reminded)\b|कब याद दिला|कधी आठवण|কখন মনে করি|எப்போது நினைவூட்ட|ఎప్పుడు గుర్తు చేస్త|"
    r"ಯಾವಾಗ ನೆನಪಿಸ|എപ്പോൾ ഓർമ്മിപ്പിക്ക|ક્યારે યાદ કરાવ|ਕਦੋਂ ਯਾਦ ਕਰਾ|କେବେ ମନେ ପକାଇ",
    re.I,
)


def heard_question(title: str) -> bool:
    """True for a title such as "Tell me about" or "What": words of a question, with no work in them."""
    said = re.findall(rf"[{LETTER}]+", title.casefold())
    if ASKED_WHEN.search(title):
        return True
    return all(word in QUESTION_WORDS for word in said)


HELPER = r"(?:\s+(?:देना|दीजिए|दो|दे|dena|do|de|dijiye|द्या|करा?|करून (?:दे|द्या)|দিও|দেবেন|દેજો|ਦੇਣਾ|ଦିଅ))?"
TIME = re.compile(r"(?<!\d)(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)", re.I)


@dataclass
class Match:
    kind: str
    actions: list[Doc] = field(default_factory=list)


def clean(text: str) -> str:
    text = text.translate(DIGITS).replace("₹", " ").replace("\u200c", "\u200c")
    return re.sub(r"\s+", " ", counting.digits(re.sub(r"(?<=\d),(?=\d)", "", text))).strip()


MANDI = re.compile(
    r"mandi|market|मंडी|बाजार|बाज़ार|বাজার|মান্ডি|சந்தை|மண்டி|మార్కెట్|మండి|ಮಾರುಕಟ್ಟೆ|ಮಂಡಿ|മാർക്കറ്റ്|ചന്ത|બજાર|મંડી|ਮੰਡੀ|ବଜାର|ମଣ୍ଡି", re.I
)


def _is(unit: str, rest: str) -> bool:
    return bool(tables()[0][unit].match(rest.lstrip()))


def rate(text: str) -> float | None:
    """The price in an offer such as "20 quintal at 1800": the largest number spoken."""
    found = numbers(clean(text))
    return max(value for value, *_ in found) if len(found) > 1 else None


def numbers(text: str) -> list[tuple[float, int, int]]:
    found: list[tuple[float, int, int]] = []
    below = 0
    for hit in NUMBER.finditer(text):
        scale = next((size for size, unit in SCALE if re.fullmatch(unit, hit.group(2), re.I)), 1) if hit.group(2) else 1
        value = float(hit.group(1)) * scale
        if found and below > value and scale < below and not text[found[-1][2] : hit.start()].strip():
            found[-1] = (found[-1][0] + value, found[-1][1], hit.end())
        else:
            found.append((value, hit.start(), hit.end()))
        below = scale if scale > 1 else 0
    return found


def _plain(text: str) -> str:
    return text.casefold().replace("\u0901", "\u0902").replace("\u200c", "").replace("\u200d", "")


ORDINALS = [
    "first",
    "second",
    "third",
    "fourth",
    "fifth",
    "sixth",
    "seventh",
    "eighth",
    "ninth",
    "tenth",
    "eleventh",
    "twelfth",
    "thirteenth",
    "fourteenth",
    "fifteenth",
    "sixteenth",
    "seventeenth",
    "eighteenth",
    "nineteenth",
    "twentieth",
]


def _nth(words: str) -> int:
    """The day of the month in words before the month: "third", "twenty first", "तीन"; 0 when there is none."""
    *before, last = words.split() or [""]
    tens = {"twenty": 20, "20": 20, "thirty": 30, "30": 30}.get(before[-1], 0) if before else 0
    if last in ORDINALS:
        return ORDINALS.index(last) + 1 + tens
    if last == "thirtieth":
        return 30
    # Tamil, Telugu and others join endings to the number: "மூன்றுக்கு" is "to three".
    reads = (counting._read(last[:cut]) for cut in range(len(last), max(2, len(last) - 5), -1))
    count = next((int(read[1]) for read in reads if read and read[0] == "unit"), 0)
    return count + tens if count < 10 else count


def named_day(text: str) -> date | None:
    """The one day a sentence names, today and weekdays included."""
    return _day(clean(text), past=False)


def dated_in(text: str) -> bool:
    return _day(text, past=True) is not None


def _day(text: str, past: bool) -> date | None:
    if has("overmorrow", text):
        return today() + timedelta(days=-2 if past else 2)
    if has("yesterday", text) and not (has("tomorrow", text) and not past):
        return today() - timedelta(days=1)
    if has("tomorrow", text):
        return today() + timedelta(days=-1 if past else 1)
    if has("today", text):
        return today()
    plain = _plain(text)
    for index, names in enumerate(MONTHS, 1):
        month = "|".join(re.escape(n) + (rf"(?![{LETTER}])" if len(n) < 4 else "") for n in _plain(names).split())
        hit = re.search(
            rf"(?<!\d)(\d{{1,2}})(?!\d)[^\d]{{0,6}}(?:{month})|(?:{month})[^\d]{{0,4}}(\d{{1,2}})(?!\d)", plain
        )
        spelt = None if hit else re.search(rf"((?:[{LETTER}\d]+ )?[{LETTER}]+)(?: of)? (?:{month})", plain)
        number = int(hit.group(1) or hit.group(2)) if hit else _nth(spelt.group(1)) if spelt else 0
        if not number and (after := re.search(rf"(?:{month})[{LETTER}]* ([{LETTER}]+)", plain)):
            number = _nth(after.group(1))
        if number:
            with suppress(ValueError):
                when = date(today().year, index, number)
                far = timedelta(days=60)
                if past and when > today():
                    when = when.replace(year=when.year - 1)
                if not past and when < today() - far:
                    when = when.replace(year=when.year + 1)
                return when
    for index, names in enumerate(WEEKDAYS):
        if any(re.search(rf"(?<![{LETTER}]){re.escape(name)}", plain) for name in _plain(names).split()):
            ahead = (index - today().weekday()) % 7
            return today() - timedelta(days=(7 - ahead) % 7) if past else today() + timedelta(days=ahead)
    return None


def _clock(text: str) -> tuple[str, str]:
    """The time asked for and the text without it."""
    hit = TIME.search(text)
    if hit:
        hour = int(hit.group(1)) % 12 + (12 if hit.group(3).lower().startswith("p") else 0)
        return f"{hour:02d}:{int(hit.group(2) or 0):02d}", text[: hit.start()] + " " + text[hit.end() :]
    part = next((name for name in ("morning", "noon", "evening", "night") if has(name, text)), "")
    clock = tables()[0]["oclock"].search(text)
    if clock:
        before = re.search(r"(\d{1,2})(?::(\d{2}))?\s*$", text[: clock.start()])
        if before and int(before.group(1)) < 24:
            hour = int(before.group(1))
            if (
                hour < 12
                and part in ("noon", "evening", "night")
                and not (part == "night" and hour < 4)
                or not part
                and hour < 5
            ):
                hour += 12
            rest = text[: before.start()] + " " + text[clock.end() :]
            return f"{hour:02d}:{int(before.group(2) or 0):02d}", rest
    at = re.search(r"\bat (\d{1,2})(?::(\d{2}))?(?!\d)(?!\s*(?:rs|rupee|per))", text, re.I)
    if at and int(at.group(1)) < 24:
        hour = int(at.group(1)) + (12 if part in ("noon", "evening", "night") and int(at.group(1)) < 12 else 0)
        return f"{hour % 24:02d}:{int(at.group(2) or 0):02d}", text[: at.start()] + " " + text[at.end() :]
    return {"morning": "07:00", "noon": "14:00", "evening": "18:00", "night": "20:00"}.get(part, ""), text


def undated(text: str) -> str:
    """The text without weekday names and dates such as "2 January"."""
    days = "|".join(re.escape(name) for names in WEEKDAYS for name in names.split())
    months = "|".join(re.escape(name) for names in MONTHS for name in names.split() if len(name) > 3)
    after = rf"[{LETTER}\u200c\u200d]*(?:\s+(?:को|ko|दिन|ਨੂੰ|ਦਿਨ|ଦିନ|দিন|రోజు|ದಿನ|के दिन))?"
    text = re.sub(rf"(?<![{LETTER}])(?:on |next |this )?(?:{days}){after}", " ", text, flags=re.I)
    return re.sub(
        rf"(?:on )?(?:the )?(?:\d{{1,2}}(?:st|nd|rd|th)?(?: of)?\s*(?:{months}){after}|(?:{months}){after}\s*\d{{1,2}})",
        " ",
        text,
        flags=re.I,
    )


def _title(text: str) -> str:
    for name in ("remind", "today", "tomorrow", "overmorrow", "daily", "morning", "noon", "evening", "night"):
        text = re.sub(
            rf"(?:{tables()[0][name].pattern})[{LETTER}]*{HELPER if name == 'remind' else ''}", " ", text, flags=re.I
        )
    text = re.sub(r"\s+", " ", text).strip(" ,.-।?!")
    before = None
    edge = re.compile(rf"^(?:{FILL.pattern})\s*|\s*(?:{FILL.pattern})$", re.I)
    while before != text:
        before, text = text, edge.sub("", text).strip(" ,.-।?!")
    text = re.sub(r"(?<=\S)\s+(?:की|का|के|को|ki|ka|ke|ko|for|of|to)$", "", text, flags=re.I)
    return text[:1].upper() + text[1:]


def _place(text: str) -> str:
    hit = re.search(r"\b(?:in|at|near|from)\s+([a-z]+(?:\s[a-z]+)?)", text, re.I)
    for name in (hit.group(1), hit.group(1).split()[0]) if hit else ():
        if geo.town(name):
            return name
    for word in re.findall(r"[A-Za-z]{4,}", text):
        if word[0].isupper() and geo.town(word) and not crops.resolve(word):
            return word
    return ""


def _money(text: str, amounts: list[tuple[float, int, int]], grown: list[str]) -> Doc | None:
    sold = has("sold", text)
    spent, got = has("spent", text), has("got", text)
    if (sold or spent or got) and has("ask", text):
        return None
    when = _day(text, past=True)
    day = {"day": when.isoformat()} if when else {}
    if sold and len(grown) == 1:
        weigh = [n for n in amounts if tables()[0]["quintal"].match(text[n[2] :].lstrip())]
        kilos = [n for n in amounts if tables()[0]["kg"].match(text[n[2] :].lstrip())]
        prices = [n for n in amounts if n not in weigh + kilos]
        if len(prices) != 1 or len(weigh) + len(kilos) > 1:
            return None
        price, quantity = prices[0][0], (weigh + kilos)[0][0] if weigh + kilos else None
        each = bool(quantity) and (has("each", text) or price < 15000 and quantity > 3 and price / quantity < 700)
        if not quantity or not each:
            return {"type": "add_money", "kind": "income", "amount": price, "category": "sale", "crop": grown[0], **day}
        unit = "quintal" if weigh else "kg"
        return {
            "type": "add_money", "kind": "income", "amount": round(price * quantity), "category": "sale", "crop": grown[0],
            "note": f"{quantity:g} {unit} × ₹{price:g}", **day,
        }  # fmt: skip
    if len(amounts) != 1 or amounts[0][0] < 10 or sold or spent == got and not spent:
        return None
    if spent:
        kinds = pick(1, text)
        if not kinds and not grown and len(text.split()) > 5:
            return None
        return {
            "type": "add_money", "kind": "expense", "amount": amounts[0][0], "category": kinds[0] if kinds else "other",
            **({"crop": grown[0]} if len(grown) == 1 else {}), **day,
        }  # fmt: skip
    return {
        "type": "add_money", "kind": "income", "amount": amounts[0][0], "category": "sale" if grown else "other",
        **({"crop": grown[0]} if len(grown) == 1 else {}), **day,
    }  # fmt: skip


def money(text: str) -> Doc | None:
    """The one income or expense in a sentence, when it is plain."""
    return _money(text, numbers(text), crops.mentioned(text))


def about_app(text: str) -> Doc | None:
    """A question about the app itself: what can be done here, what was pressed, which pages were open."""
    if len(text.split()) > 12 or has("price", text):
        return None
    kinds = (("canhere", "can"), ("lastpress", "press"), ("way", "way"))
    about = next((about for word, about in kinds if has(word, text)), None)
    return {"type": "where_am_i", "about": about} if about else None


def understand(text: str) -> list[Doc] | None:
    """Actions for one plain clause, or None when it needs real thought."""
    if ASKED_PAST.search(text) and has("spray", text) and not has("remind", text) and not numbers(text):
        # "Did I spray" is in the diary; the spray hours are for the work ahead.
        return [{"type": "show_list", "what": "diary"}]
    found = _understand(text)
    if not found or not {action["type"] for action in found} <= LOOKS:
        return found
    if PAST.search(text) and found[0]["type"] in ("spray_time", "water_need", "show_weather", "fertiliser_dose"):
        return None
    dummy = has("weather", text) or has("rain", text)
    return None if REFERS.search(text) and not crops.mentioned(text) and not dummy else found


def _understand(text: str) -> list[Doc] | None:
    size = len(text.split())
    if not size or size > LONGEST or has("listing", text) and not has("page", text):
        return None
    asked = about_app(text)
    if asked:
        return [asked]
    if size <= 8 and ASKS_IT.search(text) and not numbers(text):
        wanted = [what for what, words in MINE_ASKED if words.search(text)]
        if len(wanted) == 1:
            return [{"type": "tell", "what": wanted[0]}]
    if has("whereami", text) and size <= 12:
        return [{"type": "where_am_i"}]
    if (has("reminder", text) or RECALL.search(text) or COUNT.search(text)) and not (
        MAKING.search(text)
        or any(has(word, text) for word in ("unlock", "remove", "move", "share", "sample", "not"))
        or re.search(r"what is an? |what happens|\bhow\b(?! many| much| long)", text, re.I)
    ):
        when = _day(text, past=False)
        look = {"type": "show_list", "what": "tasks", **({"day": when.isoformat()} if when else {})}
        return [look] if size <= 10 else None
    scheme = schemes.called(text) or ("pm-kisan" if pick(3, text) == ["income support"] and not numbers(text) else "")
    if (
        scheme
        and size <= 12
        and not any(has(word, text) for word in ("form", "mark", "open", "remove", "not", "move", "whatsapp", "remind"))
    ):
        return [{"type": "find_scheme", "query": scheme}]
    if MEANING.search(text):
        return None
    if THINK.search(text) and not has("price", text) and not has("weather", text):
        return None
    grown, amounts = crops.mentioned(text), numbers(text)
    one = {"crop": grown[0]} if len(grown) == 1 else {}
    if (
        has("back", text)
        and size <= 5
        and not has("whereami", text)
        and not THINK.search(text)
        and not re.search(r"\bwhat\b|\bwhich\b|क्या|काय|কি|என்ன|ఏమి|ಏನು|എന്ത്|શું|ਕੀ|କଣ", text, re.I)
    ):
        return [{"type": "go_back"}]
    if has("trust", text) and size <= 14:
        return [{"type": "show_trust"}]
    if has("sample", text) and size <= 12:
        if has("remove", text):
            return [{"type": "clear_samples"}]
        kinds = [name for name in pick(2, text) if name in ("market", "calendar", "diary", "money", "crops", "alerts")]
        what = {"calendar": "tasks", "market": "market"}.get(kinds[0], kinds[0]) if len(kinds) == 1 else ""
        return [{"type": "add_samples", "what": what or "all", "count": int(amounts[0][0]) if amounts else 3}]
    if has("remove", text) or has("share", text) or has("move", text):
        return None
    if has("remind", text) and amounts and has("spent", text):
        return None
    if ASKED_WHEN.search(text):
        return None
    if has("remind", text) and (has("if", text) or has("not", text) and not re.search(r"forget|भूल|विसर", text, re.I)):
        return None
    if PAID_BACK.search(text) and amounts:
        return None
    if has("reminder", text) and not has("remind", text) and size <= 6:
        noun = tables()[0]["reminder"].pattern
        left = MAKING.sub(" ", re.sub(rf"(?:{noun})[{LETTER}]*", " ", _title(undated(text)), flags=re.I))
        if len(re.sub(r"\W", "", left)) < 5:
            when = _day(text, past=False)
            return [{"type": "add_task", "title": "reminder", **({"day": when.isoformat()} if when else {})}]
    if has("remind", text):
        clock, rest = _clock(text)
        title = _title(undated(rest))
        title = re.sub(
            r"^(?:(?:set|add|make|create|put|give|new|a|an|one|to|for|that)\b\s*)*(?:about\b\s*)?",
            "",
            title,
            flags=re.I,
        ).strip()
        title = title[:1].upper() + title[1:]
        later = re.search(r"\d+\s*(?:days?|din|दिन|weeks?|hours?|minutes?|घंटे|मिनट)", text, re.I)
        blank = len(title) < 3 or heard_question(title)
        if blank and size <= 9 and not later:
            when = _day(text, past=False)
            return [{"type": "add_task", "title": "reminder", **({"day": when.isoformat()} if when else {})}]
        if blank or later:
            return None
        when = _day(text, past=False) or today()
        repeat = {"repeat": "daily"} if has("daily", text) else {}
        return [{"type": "add_task", "title": title, "day": when.isoformat(), "time": clock or None, **repeat, **one}]
    if has("diary", text) and not (has("open", text) and size <= 5):
        return None
    if has("not", text) and not has("ask", text):
        return None
    tongues = pick(4, text)
    if len(tongues) == 1 and size <= 6 and not grown and not amounts:
        return [{"type": "set_language", "language": tongues[0]}]
    if has("camera", text) and size <= 8:
        return [{"type": "open_camera"}]
    if has("history", text) and not (grown and has("price", text)):
        return None
    if has("open", text) and size <= 7 and not amounts and pick(2, text) == ["money"] and len(pick(1, text)) == 1:
        return [{"type": "show_money", "category": pick(1, text)[0], **one}]
    if has("open", text) and not grown and size <= 7 and not amounts:
        found = pick(2, text)
        if found == ["land"] and size > 5 or found == ["tools"] and size > 3 or has("part", text):
            return None
        about = pick(3, text)
        if found == ["forms"] and len(about) == 1 and about[0] in FORMS:
            return [{"type": "fill_form", "form": FORMS[about[0]]}]
        if found == ["schemes"] or not found and has("scheme", text):
            name = schemes.named(text) or (
                schemes.named(about[0].replace("income support", "pm kisan")) if about else ""
            )
            return [{"type": "open_screen", "screen": "schemes", "part": name}]
        return [{"type": "open_screen", "screen": found[0]}] if len(found) == 1 else None
    if grown and amounts and (has("alert", text) or has("if", text)) and (has("above", text) or has("below", text)):
        side = "below" if has("below", text) else "above"
        if len(grown) == 1 and len(amounts) == 1 and amounts[0][0] >= 100:
            return [{"type": "price_alert", **one, "price": amounts[0][0], "direction": side}]
        return None
    if has("alert", text) and (has("above", text) or has("below", text)):
        return None
    if has("grow", text) and not grown and not amounts and size <= 10:
        return [{"type": "what_to_grow"}]
    if has("ledger", text) and not amounts and size <= 9 and not has("sell", text):
        spent = pick(1, text)
        only = {"category": spent[0]} if len(spent) == 1 else {}
        return [{"type": "show_money", **one, **only, **({"days": 30} if MONTH.search(text) else {})}]
    if amounts and (has("spent", text) or has("sold", text) or has("got", text)):
        entry = _money(text, amounts, grown)
        return [entry] if entry else None
    if amounts and len(grown) == 1 and has("harvested", text) and len(amounts) == 1:
        unit = "kg" if has("kg", text) else "quintal" if has("quintal", text) else ""
        when = _day(text, past=True) or today()
        return (
            [{"type": "add_harvest", **one, "quantity": amounts[0][0], "unit": unit, "day": when.isoformat()}]
            if unit
            else None
        )
    if (
        len(grown) == 1
        and has("sowed", text)
        and not has("ask", text)
        and not re.search(r"ago|पहले|आधी|before", text, re.I)
    ):
        when = _day(text, past=True)
        land = [n[0] for n in amounts if tables()[0]["acre"].match(text[n[2] :].lstrip())]
        dated = 1 if re.search(r"\d", text) and any(n in text.casefold() for m in MONTHS for n in m.split()) else 0
        if when and len(amounts) - dated == len(land):
            return [{"type": "start_crop", **one, "sown": when.isoformat(), **({"acres": land[0]} if land else {})}]
        return None
    if has("form", text) and not amounts and size <= 12:
        wanted = next((FORMS[name] for name in pick(3, text) if name in FORMS), None)
        return [{"type": "fill_form", "form": wanted}] if wanted else None
    if has("scheme", text) and has("mark", text):
        return None
    if has("scheme", text):
        needs = pick(3, text)
        return [{"type": "find_scheme", "query": needs[0] if needs else ""}] if len(needs) <= 1 and size <= 12 else None
    if amounts and not has("price", text) and (not has("sell", text) or has("ask", text)):
        return None
    if has("helpline", text) and not re.search(
        r"\bmy (?:phone|mobile|number|contact)|मेरा (?:नंबर|फोन|मोबाइल)|माझा (?:नंबर|फोन|मोबाईल)", text, re.I
    ):
        return [{"type": "helpline", "topic": text[:80]}] if size <= 8 else None
    if has("price", text) and (has("weather", text) or has("rain", text)):
        return None
    if amounts and has("sell", text) and not has("ask", text):
        sale = [(value, unit) for value, _, end in amounts for unit in ("quintal", "kg") if _is(unit, text[end:])]
        price = [value for value, *_ in amounts if value not in [amount for amount, _ in sale]]
        if one and len(sale) == 1 and len(price) == 1 and not has("where", text) and not has("if", text):
            quantity, unit = sale[0]
            goods = {"item": crops.BY_ID[one["crop"]]["name"].split(" (")[0], "quantity": quantity, "unit": unit}
            return [{"type": "post_listing", "kind": "sell", **goods, "price": price[0], "per": unit}]
        return None
    if len(grown) == 1 and has("price", text) and (AHEAD.search(text) or BEST.search(text) and MANDI.search(text)):
        return [{"type": "sell_advice", **one}]
    if has("price", text) and not has("if", text):
        if not grown or len(grown) > 4 or has("sell", text) and has("where", text):
            return [{"type": "sell_advice", **one}] if one else None
        place = _place(text)
        return [{"type": "show_price", "crop": crop, **({"place": place} if place else {})} for crop in grown]
    if one and has("where", text) and (has("sell", text) or MANDI.search(text) and not has("rain", text)):
        return [{"type": "sell_advice", **one}]
    if has("spray", text) and (has("ask", text) or has("where", text) or has("tomorrow", text)) and size <= 10:
        return [{"type": "spray_time"}]
    if (has("weather", text) or has("rain", text)) and size <= 10 and not grown and not has("where", text):
        return [{"type": "show_weather"}]
    if has("water", text) and has("ask", text) and size <= 11:
        return [{"type": "water_need", **one}]
    if has("fertiliser", text) and one and has("ask", text) and size <= 11:
        return [{"type": "fertiliser_dose", **one}]
    if has("stage", text) and size <= 9:
        return [{"type": "show_crop", **one}]
    return None


def _shared(clauses: list[str], found: list[list[Doc] | None]) -> list[list[Doc] | None]:
    """Let "wheat and onion price" and "500 on diesel" borrow the verb of the clause next to them."""
    for index, part in enumerate(clauses):
        if found[index] or len(part.split()) > 5:
            continue
        near = next((found[i][-1] for i in (index - 1, index + 1) if 0 <= i < len(found) and found[i]), None)
        grown, amounts, kinds = crops.mentioned(part), numbers(part), pick(1, part)
        if near and near["type"] == "show_price" and grown and not amounts:
            place = {"place": near["place"]} if near.get("place") else {}
            found[index] = [{"type": "show_price", "crop": crop, **place} for crop in grown]
        elif (
            near
            and near["type"] == "add_money"
            and near["kind"] == "expense"
            and len(amounts) == 1
            and amounts[0][0] >= 10
            and kinds
        ):
            found[index] = [{"type": "add_money", "kind": "expense", "amount": amounts[0][0], "category": kinds[0]}]
    return found


CALLED = re.compile(
    r"^\W*(?:(?:hey|ok|hello|hi|अरे|हे)\s+)?(?:mitra|मित्र|मित्रा|மித்ரா|మిత్ర|মিত্র|મિત્ર|ಮಿತ್ರ|മിത്ര|ਮਿੱਤਰ|ମିତ୍ର)\s*[,!.।]+\s*(?=\S)",
    re.I,
)


def match(text: str, waiting: bool) -> Match | None:
    text = CALLED.sub("", text)
    reply = words.answer(text)
    if waiting and reply is not None:
        return Match("yes" if reply else "no")
    for side, pattern in MOVE.items():
        if re.fullmatch(rf"\s*(?:please )?(?:{pattern})(?: please)?\s*[.!।]*\s*", text, re.I):
            return Match("work", [{"type": "scroll", "to": side}])
    if UNDO.match(text):
        return Match("undo", [{"type": "undo_last"}])
    if THANKS.match(text):
        return Match("welcome")
    if END.match(text):
        return Match("bye", [{"type": "end_talk"}])
    text = clean(text)
    clauses = [part for part in CLAUSE.split(text) if part and part.strip()]
    if len(clauses) > 1:
        found = _shared(clauses, [understand(part) for part in clauses])
        if all(found):
            return Match("work", [action for part in found for action in part or []])
        if any(found):
            return None
    actions = understand(text)
    if actions and {action["type"] for action in actions} == {"show_price"} and has("weather", text):
        actions = [*actions, {"type": "show_weather"}]
    return Match("work", actions) if actions else None


def several(text: str) -> bool:
    """More than one thing is asked in the sentence."""
    return len([part for part in CLAUSE.split(clean(text)) if part and part.strip()]) > 1


def rescue(text: str) -> list[Doc]:
    """The clauses that were clear, for when the model gives nothing."""
    parts = [part for part in CLAUSE.split(clean(text)) if part and part.strip()]
    found = [action for part in parts for action in understand(part) or []]
    grown = crops.mentioned(clean(text))
    if (
        len(grown) == 1
        and has("sowed", text)
        and not has("ask", text)
        and not any(a["type"] == "start_crop" for a in found)
    ):
        sown = _day(clean(text), past=True) or today()
        found.append({"type": "start_crop", "crop": grown[0], "sown": sown.isoformat()})
    if found:
        return found
    text = clean(text)
    return [{"type": "show_price", "crop": crop} for crop in crops.mentioned(text)[:3]] if has("price", text) else []
