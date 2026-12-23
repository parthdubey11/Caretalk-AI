from app.emotion.emotion_engine import classify_utterance, is_ambiguous, update_emotion
from app.models.schemas import EmotionState


def test_respectful_message_classified_empathetic():
    text = "That's absolutely fine, Margaret. Would you like to tell me what's bothering you?"
    assert classify_utterance(text) == "empathetic"


def test_forceful_message_classified_forceful():
    text = "Come on Margaret, we don't have all day. You need to shower now."
    assert classify_utterance(text) == "forceful"


def test_coercive_message_outranks_forceful_keywords():
    text = "You need to shower now, or I'll tell the manager you're being difficult."
    assert classify_utterance(text) == "coercive"


def test_empathetic_update_increases_trust_and_lowers_resistance():
    start = EmotionState(trust=50, anxiety=40, resistance=50, engagement=50)
    result = update_emotion(start, "empathetic")
    assert result.trust > start.trust
    assert result.resistance < start.resistance
    assert result.anxiety < start.anxiety


def test_forceful_update_decreases_trust_and_raises_resistance():
    start = EmotionState(trust=50, anxiety=40, resistance=50, engagement=50)
    result = update_emotion(start, "forceful")
    assert result.trust < start.trust
    assert result.resistance > start.resistance
    assert result.anxiety > start.anxiety


def test_emotion_values_stay_within_bounds():
    start = EmotionState(trust=5, anxiety=95, resistance=95, engagement=5)
    result = update_emotion(start, "distressing")
    assert 0 <= result.trust <= 100
    assert 0 <= result.anxiety <= 100
    assert 0 <= result.resistance <= 100
    assert 0 <= result.engagement <= 100


def test_ordinary_frustration_is_not_neutral_but_not_safety_either():
    # "Ordinary frustration" should land as impatient/forceful, not be
    # mistaken for the student's own distress (see test_safety.py).
    text = "Come on, this is frustrating, can we just get on with it?"
    style = classify_utterance(text)
    assert style in ("impatient", "forceful")


def test_ambiguous_message_has_no_keyword_signal():
    assert is_ambiguous("The weather has been strange lately.") is True
    assert is_ambiguous("Would you like a cup of tea first?") is False
