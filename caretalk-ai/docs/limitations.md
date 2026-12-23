# Limitations

- **No database, no persistence across backend restarts.** Sessions live in
  an in-memory Python dict. Restarting `uvicorn` loses every session. This
  is appropriate for a prototype/demo but not for a real multi-student
  deployment.
- **No authentication / no real multi-user isolation.** Any client that
  knows a session id can read or act on it. "Session isolation" here means
  sessions don't leak data into each other automatically (verified by
  `tests/test_api.py::test_sessions_are_isolated_from_each_other`), not that
  there's access control.
- **Keyword/pattern-based classification, not a trained model.** The
  emotion engine, safety detector, and consent/dignity engine all use
  regex/keyword heuristics. They will miss unusual phrasing, sarcasm, or
  non-English idiom, and can occasionally misfire. Distress detection in
  particular carries a real false-negative risk that a production deployment
  would need clinical/training-staff review for, not just more keywords.
- **The AI-assisted "nuanced case" classifier and the live Gemini dialogue
  path are best-effort.** If Gemini is slow, rate-limited, or returns
  something unexpected, the system falls back to rule-based behavior for
  that call (see `design-decisions.md`) rather than failing the session —
  but that also means live-mode responses are not guaranteed to all come
  from the LLM.
- **Web Speech API quality/support varies by browser** (best in Chrome/
  Edge; not supported in all browsers) and by accent/background noise.
  There is no server-side audio pipeline for speech-to-text, so STT quality
  is whatever the browser provides.
- **The elderly-sounding voice depends on an optional, separately-paid
  third-party service (ElevenLabs).** Without `ELEVENLABS_API_KEY` and
  `ELEVENLABS_VOICE_ID` configured, Margaret's voice falls back to whatever
  the browser bundles, which is noticeably more robotic. Even with it
  configured, `POST /api/tts` adds network latency per Margaret line and a
  per-character cost (see the README's cost section) that demo mode alone
  does not have, and a transient ElevenLabs outage silently degrades to the
  browser voice for that turn rather than failing the session.
- **Single scenario, English only.** Margaret Wilson and the shower scenario
  only; no other characters or situations.
- **`GEMINI_MODEL` is pinned to a specific stable model id, not an
  auto-updating alias.** Google retires model ids over time (this project
  originally defaulted to `gemini-2.0-flash`, which Google has since
  retired entirely — a live call to it now returns 404, which this app
  silently treats like any other provider failure and falls back to
  rule-based dialogue for that turn, only visible via the one-time
  "provider degraded" notice). Using `gemini-flash-latest` would avoid ever
  going stale, at the cost of behavior changing without warning on Google's
  schedule (if you choose it, see
  [ai.google.dev's model docs](https://ai.google.dev/gemini-api/docs/models)
  for current notice periods) — pinning a dated stable id was chosen as the
  more predictable default for a training tool, but it does mean the model
  id in `.env.example`/`config.py` needs occasional manual updating as
  Google retires older models.
- **The emotion meters are shown to the student in this build**, for
  transparency during grading/demoing. A real training deployment would
  more likely hide them from the student (trainer-only, or revealed only
  after the session).
- **Rate limiting and "session isolation" are prototype-grade**, not
  production security controls — see `app/core/rate_limit.py`'s own
  docstring.
- **Trainer Mode's "second attempt" session linkage lives in the browser's
  `localStorage`**, not the backend, since there's no login. Clearing
  browser storage loses the link between attempts (the sessions themselves,
  and their feedback, are unaffected — only the convenience link is lost).
