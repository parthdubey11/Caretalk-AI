# Design choices

**Rule-based engines first, Gemini as an enhancement, not a dependency.**
Every engine that decides something safety- or scoring-relevant (distress
detection, emotion classification, consent/dignity tracking, feedback
ratings) has a deterministic implementation that needs no API key and is
unit-tested without network access. Gemini is used to make Margaret's
*dialogue* more natural and to optionally write richer feedback prose — but
if it's unavailable or fails mid-session, the simulator keeps working
end-to-end in demo mode. This was the single biggest design decision: a
take-home grader without a Gemini key should still be able to run the whole
thing.

**Safety escalation is never AI-dependent.** `app/safety/safety_rules.py`
is deterministic and is checked before the character engine runs, every
time, regardless of whether Gemini is configured. The project brief asked
not to "rely solely on AI emotion detection" for safety — this goes further
and doesn't rely on it *at all* for the actual interrupt decision, since a
missed detection here is the costliest kind of miss. An AI-assisted
classifier is used only for the *emotion engine's* nuanced, ambiguous cases
(not safety), and only as a secondary pass after the deterministic rules
find no signal.

**Structured memory, not "resend the whole transcript."** `SessionMemory`
tracks stable facts, preferences, revealed concerns (from an ordered pool —
Margaret doesn't reveal everything at once), choices offered, emotional
moments, and boundary-respect counters as distinct fields, separate from the
raw turn history. Once the raw history passes 16 turns, the oldest turns are
folded into a short rolling summary string rather than growing the prompt
unboundedly — a simple, visible implementation of "memory summary
mechanism."

**Emotion as four tracked variables + six-way classification**, exactly as
specified: trust/anxiety/resistance/engagement are nudged by deltas per
classification (`app/emotion/emotion_engine.py`), not randomly. Classifying
"come on, we don't have all day" as `forceful` and "would you like to tell
me what's bothering you?" as `empathetic` are both deterministic keyword
matches — this was deliberately kept inspectable and testable rather than
an opaque always-AI classifier.

**Consent/dignity tracking is turn-scoped, not just a running tally.** Every
student turn gets tagged (`empathetic` / `missed_opportunity` /
`consent_concern` / `neutral`) at the moment it's processed, with a note and
a suggested alternative phrasing when relevant. This is what makes Trainer
Mode's timeline and "suggested alternative responses" possible without a
second AI pass over the transcript after the fact.

**Feedback: deterministic by default, Gemini-validated-JSON as an
enhancement.** `rule_based_feedback()` always runs and is the thing actually
tested, since it needs no network. In live mode, Gemini is asked to return
JSON matching the `FeedbackReport` schema exactly (quotes must be copied
verbatim from the transcript); if that call fails or the JSON doesn't
validate against the Pydantic model, the rule-based report is used instead
— the session never crashes and feedback never shows fabricated evidence.

**Web Speech API for voice, behind a `SpeechProvider` interface.** Free, no
API key, built into Chrome/Edge. A text-input fallback exists for
unsupported browsers or blocked microphone permissions. The interface
exists specifically so a different provider (cloud STT/TTS) can be swapped
in later — see `limitations.md` and the README's "Next steps."

**Difficulty changes Margaret's starting point, not the rules.** Beginner /
intermediate / advanced only change the baseline trust/anxiety/resistance/
engagement and the order concerns surface in — not the consent/safety logic,
per the brief ("keep all consent and safety principles identical across
levels").

**Second attempt = new session with linked memory of the attempt number,
not a shared session.** A retry creates a fresh `SessionRecord` with
`attempt_number` incremented and a slightly jittered starting emotional
state (seeded, so difficulty-appropriate but not identical). Comparison
between two attempts (`/compare`) is built entirely from each session's own
already-computed final emotion state and cached feedback — never an
arbitrary score invented for the comparison.

**camelCase on the wire, snake_case in Python.** All Pydantic models use an
alias generator so backend JSON matches the frontend's TypeScript types
field-for-field, without either side doing manual key translation.
