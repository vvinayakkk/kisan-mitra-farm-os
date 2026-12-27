import pytest

from app.domain import crops


@pytest.mark.parametrize(
    ("said", "crop"),
    [("തെങ്ങിന് വളം", "coconut"), ("നെല്ലിന് വളം", "rice"), ("കരിമ്പിന് വെള്ളം", "sugarcane"), ("ತೆಂಗಿನ ಮರ", "coconut"),
     ("ਝੋਨੇ ਨੂੰ ਪਾਣੀ", "rice"), ("बाजरे में खाद", "bajra"), ("തേങ്ങ വില", "coconut"), ("मिर्च में खाद", "chilli"), ("मिर्ची की खाद", "chilli"), ("केले का भाव", "banana"), ("मैंने केले बेचे", "banana"), ("केळीचा भाव", "banana"), ("চালের দাম", "rice"), ("হলুদের দাম", "turmeric"), ("आम का भाव", "mango"),
     ("তুলার দাম", "cotton")],
)  # fmt: skip
def test_crop_names_with_case_endings(said, crop):
    assert crops.mentioned(said) == [crop]


@pytest.mark.parametrize(
    "said",
    [
        "मुझे अपना खेत दिखाओ",
        "என் வயலைக் காட்டு",
        "എന്റെ കൃഷിയിടം കാണിക്കൂ",
        "ನನ್ನ ಜಮೀನು ತೋರಿಸಿ",
        "ਮੇਰਾ ਖੇਤ ਦਿਖਾਓ",
        "मी डिझेलसाठी ५०० रुपये खर्च केले",
        "ಹತ್ತಿರದ ಮಾರುಕಟ್ಟೆ",
        "ছবি তুলুন",
        "ট্রাক্টর চালাচ্ছে",
        "இலை மஞ்சள் நிறம்",
        "यह आम समस्या है",
    ],
)
def test_plain_words_are_not_crops(said):
    assert crops.mentioned(said) == []
