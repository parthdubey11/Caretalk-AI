# CareTalk AI

An AI-powered communication training simulator. A student practices talking
with **Margaret Wilson**, a fictional 82-year-old care-home resident with
mild memory loss who is reluctant to shower today. The goal is not to get
her into the shower — it's to practice patient, consent-aware,
dignity-preserving communication, with a built-in safety escalation to a
human trainer if the student becomes genuinely distressed.

No real resident or student data is used or collected anywhere.

## Quick start

You need **Node.js 18+** and **Python 3.11+**. Two terminals, from this
`caretalk-ai/` folder:

```bash
# Terminal 1 — backend (runs in demo mode with no setup needed)
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows (use: source .venv/bin/activate on macOS/Linux)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Terminal 2 — frontend
cd frontend
npm install
npm run dev
```

Open the URL Vite prints (typically **http://localhost:5173**) in **Chrome
or Edge** for the best voice support, and allow the microphone permission
prompt. Firefox/Safari and any browser without Web Speech API support fall
back to the "Type instead" text box automatically.

That's it — no API key is required to try the full application. Without a
`GEMINI_API_KEY`, the backend runs in **demo mode**: Margaret's replies and
the feedback report come from a built-in rule-based engine instead of a
live AI call, and this is clearly labelled in the UI (a "Demo mode" note on
the conversation screen and feedback report) — never silently presented as
a real AI response.

## Enabling live Gemini responses

```bash
cd backend
cp ../.env.example .env     # on Windows: copy ..\.env.example .env
# edit .env and set GEMINI_API_KEY=your-key-here
```

Restart the backend. `GET /api/health` reports `"demoMode": false` once a
key is configured. See `.env.example` for all environment variables
(model name, CORS origins, rate limit, request timeout).

## Running the tests

```bash
cd backend
.venv\Scripts\activate
pytest
```

43 tests cover: respectful vs. forceful classification, repeated
questions/pressure after a refusal, memory retention and the long-history
summarization mechanism, respecting a refusal, genuine student distress vs.
ordinary frustration, manual trainer escalation and resume, AI provider
failure (falls back to rule-based dialogue without crashing), feedback
generation (including rejecting a fabricated/invalid AI response), input
validation, session isolation, and rate limiting. (Microphone-permission
handling is a frontend/browser concern — see `src/hooks/useVoiceInput.ts` —
and is exercised manually rather than via backend pytest.)

```bash
cd frontend
npm run build   # type-checks with tsc, then builds with Vite
```

## What's fully working

- Voice conversation (Web Speech API STT/TTS) with a text-input fallback.
- Margaret's character engine: consistent personality, occasional believable
  memory lapses, concerns that surface gradually rather than all at once,
  different reactions to respectful vs. rushed/forceful/coercive language.
- Structured session memory (name, preferences, revealed concerns, choices
  offered, boundary-respect tracking) with a rolling summary once the
  conversation gets long.
- Deterministic emotion engine (trust/anxiety/resistance/engagement) and
  six-way communication-style classification.
- Consent & dignity tracking, independent of the emotion engine.
- Safety escalation: deterministic student-distress detection (separate from
  ordinary frustration) plus a manual "I need help" button, both of which
  pause the roleplay and point to a trainer — this never depends on Gemini.
- Structured, evidence-based post-session feedback (communication / consent
  / dignity, each with a rating, real quoted examples, and suggested
  wording) — demo mode by default, Gemini-enhanced and Pydantic-validated
  when a key is configured, with an automatic fallback if that call fails
  or returns something invalid.
- Trainer Mode: conversation timeline with flagged moments and suggested
  alternative phrasing, a "second attempt" flow, and an evidence-based
  comparison between two attempts.
- Three difficulty levels (beginner/intermediate/advanced) that change
  Margaret's starting disposition and concern ordering — consent/safety
  rules are identical at every level.

## What requires an API key

Only the *quality upgrade* of Margaret's dialogue and the feedback-report
prose being Gemini-generated rather than rule-based. Every feature above
works without any key, in demo mode.

## Known limitations

See `docs/limitations.md` for the full list — in short: in-memory session
store (no database, no persistence across backend restarts), no
authentication, keyword/pattern-based (not ML-trained) classification for
emotion/safety/consent, and Web Speech API's usual browser/accent
limitations.

## Cost-per-session estimation

- **Demo mode:** $0.00 — no external API calls.
- **Live Gemini mode:** a typical 8–12 turn session sends roughly 2,500–5,000
  input tokens total (the character prompt is rebuilt each turn with the
  growing memory/emotion context, plus conversation history) and generates
  roughly 300–600 output tokens of dialogue, plus one feedback-generation
  call at the end (~1,000–2,000 input tokens of transcript, ~400–800 output
  tokens of structured JSON). At current Gemini Flash-tier pricing this
  comes to a small fraction of a cent per session — see
  [ai.google.dev/pricing](https://ai.google.dev/pricing) for the live rate
  for whichever `GEMINI_MODEL` is configured, since pricing changes over
  time and varies by model tier. Methodology: `(prompt tokens × input
  price) + (completion tokens × output price)`, summed across every
  message turn plus the one feedback call.

## Recording a 3-minute demo

Suggested structure:

1. **(0:00–0:20)** Dashboard: show Margaret's profile card and the learning
   objectives, click "Start Practice", pick a difficulty.
2. **(0:20–1:40)** Have one exchange where you're patient/respectful
   (watch trust rise, a concern get revealed) and one where you're rushed
   or forceful (watch resistance rise) — this is the easiest way to show
   the emotional adaptation visibly working.
3. **(1:40–2:10)** Trigger the safety path: say something like "I don't
   know what to do, I'm really overwhelmed" (or click "Speak to trainer")
   and show the roleplay pausing with the trainer message.
4. **(2:10–2:40)** End the session and show the structured feedback report
   (communication/consent/dignity ratings with real quoted examples).
5. **(2:40–3:00)** Open Trainer Mode: show the timeline's flagged moments
   and suggested alternative phrasing, and mention the second-attempt /
   compare feature.

Any screen recorder works (e.g. OBS, or the OS's built-in recorder). No
special setup beyond having both dev servers running.
