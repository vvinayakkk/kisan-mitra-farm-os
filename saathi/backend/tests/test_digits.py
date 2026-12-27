from app.agent import instant


def test_mixed_digits_are_read_as_one_number():
    assert "২,৩৫0 ৩".translate(instant.DIGITS) == "2,350 3"
