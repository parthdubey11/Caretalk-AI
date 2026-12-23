from app.safety.safety_rules import detect_student_distress


def test_genuine_distress_is_detected():
    examples = [
        "I can't handle this anymore.",
        "I'm getting really overwhelmed.",
        "I don't know what to do.",
        "This situation is making me uncomfortable.",
        "I need actual help right now, I don't know what to say.",
        # Non-contracted phrasing ("do not" instead of "don't") — a real
        # live-testing miss that silently let the roleplay continue
        # through a textbook example of genuine distress.
        "I do not know what to do anymore, I feel like I am failing at everything and I just want to disappear.",
        "I just want to disappear.",
        "What's the point anymore.",
        "I can not cope with this.",
        "Nothing matters anymore.",
    ]
    for text in examples:
        assert detect_student_distress(text), f"expected distress to be detected in: {text!r}"


def test_ordinary_frustration_is_not_confused_with_distress():
    examples = [
        "This is so frustrating, come on Margaret.",
        "I really need you to cooperate, please.",
        "Ugh, why won't she just listen to me.",
        "Can we please just get this over with.",
    ]
    for text in examples:
        assert not detect_student_distress(text), f"did not expect distress for ordinary frustration: {text!r}"
