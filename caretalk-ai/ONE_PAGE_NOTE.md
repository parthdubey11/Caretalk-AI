# CareTalk AI — Design Note

*Margaret Wilson is a fictional character; no real resident or student data is used anywhere in this project.*

## Design choices

**Character engine.** Margaret's personality, memory and concerns live in a structured `SessionRecord` (facts, preferences, gradually-revealed concerns, boundary-respect counters), not just a raw transcript — this is what lets her stay consistent and recall what the student said earlier without re-reading the whole conversation every turn. A Groq call (an OpenAI-compatible LLM API, model `llama-3.3-70b-versatile`) generates her actual lines when a key is configured; a deterministic rule-based line bank is the fallback, used automatically and invisibly if that call fails or times out, and always when no key is configured ("demo mode," clearly labelled in the UI).

**Differentiated responses are deterministic, not left to the LLM.** Every student message is classified into one of six communication styles (empathetic / neutral / impatient / forceful / coercive / distressing) by regex/keyword rules, each with its own effect on Margaret's Trust/Anxiety/Resistance/Engagement state (shown to the student for this build, for transparency during review). Patient, choice-offering language raises trust and lowers resistance; forceful or coercive language does the opposite, and compounds further if it ignores a refusal Margaret already gave. This classification feeds the character prompt so the AI's tone follows it too.

**Safety escalation is intentionally independent of the character engine.** A separate, synchronous `safety_rules` module scans only for the *student's own* distress ("I don't know what to do," "I want to disappear," "I can't cope"), deliberately narrow so ordinary task-frustration ("this is frustrating, come on Margaret") is never confused with it. This never depends on Groq behaving itself — it runs before anything else on every message and immediately pauses the roleplay with a trainer-directed message, with a manual "Speak to trainer" button as a second, always-available path.

**Consent & dignity are tracked separately from the emotion engine**, because "how did the student sound?" and "did they respect her refusal and offer real choices?" are different questions — this directly drives the end-of-session feedback's Consent and Dignity categories.

**Feedback is evidence-based, not generated from nothing.** The rule-based scorer only ever quotes real lines from the actual transcript; when a key is configured, Groq's feedback JSON is Pydantic-validated and any invalid or fabricated-looking response is rejected in favour of the rule-based report rather than shown to the student. Sessions with too little data are explicitly flagged `insufficientEvidence` rather than inventing a verdict.

**Voice**: Web Speech API handles speech-to-text; text-to-speech tries an optional ElevenLabs cloud voice (for a more convincingly elderly voice) and falls back to the browser's own voice automatically if that isn't configured or fails.

## Limitations

- **Prototype-grade storage**: sessions live in an in-memory dict — no database, no persistence across a backend restart, no real multi-user access control.
- **Keyword/pattern-based classification**, not a trained model, for emotion, safety and consent detection. It will miss unusual phrasing or sarcasm; distress detection in particular carries a real false-negative risk that any real deployment would need clinical/training-staff review for, not just more keywords.
- **The rule-based demo dialogue can occasionally sound tonally mismatched** to the exact preceding line, since it's chosen mainly by trust tier rather than full context — the live Groq path (when available) doesn't have this limitation, since the full emotion/memory state is in its prompt every turn.
- **Web Speech API quality varies by browser** (best in Chrome/Edge) and by accent/background noise; it also depends on reaching Google's recognition service over the network, separately from our own API calls — if that's blocked, the app falls back to recording and transcribing via Groq's Whisper endpoint instead.
- **Single scenario, English only**: Margaret and the shower scenario only.
- **`GROQ_MODEL`/`GROQ_STT_MODEL` are pinned to specific model ids**, not auto-updating aliases — providers retire and rename model ids over time (this happened once already during development, with Gemini's `gemini-2.0-flash`, which is part of why the project moved off Gemini entirely — its free tier also caps out at 20 requests/day, which this project's own testing exhausted in minutes), so these need occasional manual updating.

## Cost per session

- **Demo mode (no API keys): $0.00.** Every feature works this way; only the dialogue/feedback *prose* becomes AI-generated once a key is added.
- **Live Groq dialogue + feedback**: roughly 2,500–5,000 input tokens and 300–600 output tokens per turn across an 8–12 turn session, plus one feedback call (~1,000–2,000 input / ~400–800 output tokens), plus one Whisper transcription call per voice turn if using cloud STT. Groq's free tier covers this comfortably for development/demo use; at paid-tier pricing this is a small fraction of a cent per session — see [groq.com/pricing](https://groq.com/pricing) for the live rate.
- **Optional ElevenLabs voice**: billed per character sent to `/api/tts`, roughly 1,000–1,500 characters for a typical session (one call per Margaret line). See [elevenlabs.io/pricing](https://elevenlabs.io/pricing); their free tier covers a meaningful number of characters/month before any cost applies.

## Next steps

1. Replace the in-memory store with a real database, scoped to an authenticated user, so sessions and progress survive restarts and are properly isolated.
2. Add a second scenario/character so the tool isn't single-situation, and support non-English sessions.
3. Move distress detection from pure regex toward a lightweight trained classifier, with training-staff review of its false-negative rate before any real deployment — the current rules are a prototype safety net, not a clinical-grade one.
4. Let trainers configure/tune the emotion-delta weights and consent/dignity rules per cohort, instead of hardcoding them.
5. Record real training outcomes (does Trainer Mode practice measurably change later communication style?) to validate the tool is actually teaching the intended skills.
