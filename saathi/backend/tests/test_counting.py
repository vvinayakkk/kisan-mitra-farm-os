import pytest

from app.agent import instant

SAID = {
    "बाराशे रुपये": 1200, "दोन हजार ला": 2000, "दीडशे रुपये": 150, "अडीच हजार": 2500, "साडे तीन हजार": 3500,
    "आठ सौ": 800, "साढ़े तीन हज़ार": 3500, "डेढ़ लाख": 150000, "दो हज़ार पांच सौ": 2500, "साढ़े 3 हजार": 3500,
    "2 हजार 500": 2500, "सवा दो सौ": 225, "पच्चीस हजार": 25000, "दो एकड़": 2, "बारह बजे": 12,
    "ਪੰਜ ਸੌ": 500, "ਸਾਢੇ ਤਿੰਨ ਹਜ਼ਾਰ": 3500, "ਬਾਰਾਂ ਸੌ ਰੁਪਏ": 1200,
    "પંદરસો રૂપિયા": 1500, "પાંચસો": 500, "બસો": 200, "છ વાગ્યે": 6, "અઢી હજાર": 2500, "વીસ મણ": 20,
    "পনেরোশো টাকা": 1500, "সাড়ে তিন হাজার": 3500, "আট শো": 800, "দশ কুইন্টাল": 10,
    "ବାର ଶହ ଟଙ୍କା": 1200, "ପାଞ୍ଚ ଶହ": 500, "ଦୁଇ ହଜାର": 2000,
    "ஆயிரத்து இருநூறு ரூபாய்": 1200, "ஐநூறு": 500, "இரண்டாயிரத்து ஐநூறு": 2500, "பத்து குவிண்டால்": 10, "இருபத்தி ஐந்து கிலோ": 25,
    "పద్దెనిమిది వందలకు": 1800, "పది క్వింటాళ్లు": 10, "ఐదు వందలు": 500, "రెండు వేల ఐదు వందలు": 2500, "రెండువందలు": 200,
    "ಐನೂರು ರೂಪಾಯಿ": 500, "ಸಾವಿರದ ಇನ್ನೂರು": 1200, "ಎರಡು ಸಾವಿರ": 2000,
    "എഴുന്നൂറ് രൂപ": 700, "ആയിരത്തി അഞ്ഞൂറ് രൂപ": 1500, "രണ്ടായിരത്തി അഞ്ഞൂറ്": 2500,
    "fifteen hundred": 1500, "two thousand five hundred": 2500, "dedh hazaar": 1500, "twenty five quintal": 25,
    "two acres": 2, "1,250 rupees": 1250, "18k": 18000, "do hazar": 2000, "ek hazaar do sau": 1200,
}  # fmt: skip


@pytest.mark.parametrize("said, value", SAID.items())
def test_a_number_in_words_is_that_number(said, value):
    assert [found for found, *_ in instant.numbers(instant.clean(said))] == [value]


@pytest.mark.parametrize(
    "said, values",
    [
        ("टमाटर दस क्विंटल अठारह सौ में बेचा", [10, 1800]),
        ("20 quintal at 1500, got 27000", [20, 1500, 27000]),
        ("లు పది క్వింటాళ్లు పద్దెనిమిది వందలకు", [10, 1800]),
        ("नहीं आठ सौ नहीं नौ सौ", [800, 900]),
        ("5 लाख 20 हजार", [520000]),
    ],
)
def test_several_numbers_stay_apart(said, values):
    assert [found for found, *_ in instant.numbers(instant.clean(said))] == values


@pytest.mark.parametrize(
    "said", ["लिख दो", "यह तेरा खेत है", "एक बार बताओ", "that one is good", "do it", "রবি বার", "ରବି ବାର"]
)
def test_words_that_only_look_like_numbers_stay(said):
    assert instant.numbers(instant.clean(said)) == []
