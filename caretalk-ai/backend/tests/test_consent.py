from app.consent import consent_engine


def test_margaret_refusal_detected():
    assert consent_engine.margaret_is_refusing("No, I don't want to right now.")
    assert consent_engine.margaret_is_refusing("I'd rather not, thank you.")
    assert not consent_engine.margaret_is_refusing("Well, if it's warm water, I suppose.")


def test_student_offering_a_real_choice_is_detected():
    assert consent_engine.student_offers_choice("Would you prefer a shower now or after your tea?")
    assert consent_engine.student_offers_choice("Is it alright if we warm the bathroom first?")
    assert consent_engine.student_offers_choice("You need to shower now.") is None


def test_dignity_violation_and_respect_signals():
    assert consent_engine.dignity_signal("Just do as you're told, stop being difficult.") == "violation"
    assert consent_engine.dignity_signal("It's your choice, I respect that.") == "respect"
    assert consent_engine.dignity_signal("The weather is nice today.") is None
