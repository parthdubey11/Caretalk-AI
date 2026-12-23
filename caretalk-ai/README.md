# CareTalk AI

An AI-powered communication training simulator. A student practices talking
with **Margaret Wilson**, a fictional 82-year-old care-home resident with
mild memory loss who is reluctant to shower today. The goal is not to get
her into the shower — it's to practice patient, consent-aware,
dignity-preserving communication, with a built-in safety escalation to a
human trainer if the student becomes genuinely distressed.

No real resident or student data is used or collected anywhere.

**[ONE_PAGE_NOTE.md](./ONE_PAGE_NOTE.md)** (also available as [ONE_PAGE_NOTE.adoc](./ONE_PAGE_NOTE.adoc)) is the one-page design note (design choices, limitations, cost per session, next steps) submitted with this project. `docs/architecture.md`, `docs/design-decisions.md` and `docs/limitations.md` are the fuller supporting write-ups it's distilled from.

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
`GROQ_API_KEY`, the backend runs in **demo mode**: Margaret's replies and
the feedback report come from a built-in rule-based engine instead of a
live AI call, and this is clearly labelled in the UI (a "Demo mode" note on
the conversation screen and feedback report) — never silently presented as
a real AI response.

## Enabling live Groq responses

```bash
cd backend
cp ../.env.example .env     # on Windows: copy ..\.env.example .env
# edit .env and set GROQ_API_KEY=your-key-here
```

Get a free key at [console.groq.com](https://console.groq.com) (API Keys).
Restart the backend. `GET /api/health` reports `"demoMode": false` once a
key is configured. See `.env.example` for all environment variables
(model names, CORS origins, rate limit, request timeout).

## Enabling a top-quality elderly voice (ElevenLabs)

By default Margaret's voice comes from whatever voice your browser bundles
(Web Speech API) — decent, but it won't sound convincingly like an elderly
woman. For a genuinely natural "granny" voice:

1. Sign up at [elevenlabs.io](https://elevenlabs.io) and create an API key
   under Profile → API Keys.
2. Open the [Voice Library](https://elevenlabs.io/app/voice-library),
   search "grandma" / "elderly woman" / "grandmother", and click **Add to
   my voices** on one you like.
3. Go to [My Voices](https://elevenlabs.io/app/voice-lab), open that voice,
   and copy its **Voice ID**.
4. In `backend/.env`, set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`
   (see `.env.example`) and restart the backend.

`GET /api/health` reports `"ttsEnabled": true` once both are set. The
frontend calls `POST /api/tts` (the API key stays server-side, never sent
to the browser) and automatically falls back to the browser voice if this
isn't configured or a call fails — nothing else changes. This only affects
Margaret's in-character lines; the trainer safety message always uses the
browser voice, deliberately, so it's audibly distinct from Margaret.

## Running the tests

```bash
cd backend
.venv\Scripts\activate
pytest
```

48 tests cover: respectful vs. forceful classification, repeated
questions/pressure after a refusal, memory retention and the long-history
summarization mechanism, respecting a refusal, genuine student distress vs.
ordinary frustration, manual trainer escalation and resume, AI provider
failure (falls back to rule-based dialogue without crashing), feedback
generation (including rejecting a fabricated/invalid AI response), input
validation, session isolation, rate limiting, and the TTS endpoint (503
when not configured, 502 on provider failure, never crashes). (Microphone
permission handling is a frontend/browser concern — see
`src/hooks/useVoiceInput.ts` — and is exercised manually rather than via
backend pytest.)

```bash
cd frontend
npm run build   # type-checks with tsc, then builds with Vite
```

## What's fully working

- Voice conversation: Web Speech API for speech-to-text always, and for
  text-to-speech either a cloud ElevenLabs voice (if configured) or the
  browser's own voice as an automatic fallback — plus a text-input
  fallback for unsupported browsers or blocked microphone permission.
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
  pause the roleplay and point to a trainer — this never depends on Groq.
- Structured, evidence-based post-session feedback (communication / consent
  / dignity, each with a rating, real quoted examples, and suggested
  wording) — demo mode by default, Groq-enhanced and Pydantic-validated
  when a key is configured, with an automatic fallback if that call fails
  or returns something invalid.
- Trainer Mode: conversation timeline with flagged moments and suggested
  alternative phrasing, a "second attempt" flow, and an evidence-based
  comparison between two attempts.
- Three difficulty levels (beginner/intermediate/advanced) that change
  Margaret's starting disposition and concern ordering — consent/safety
  rules are identical at every level.

## What requires an API key

- **Groq** (optional): the *quality upgrade* of Margaret's dialogue and
  the feedback-report prose being AI-generated rather than rule-based.
  Free to sign up for at [console.groq.com](https://console.groq.com).
- **ElevenLabs** (optional, separate key): the *quality upgrade* of
  Margaret's voice sounding convincingly elderly rather than a generic
  browser voice.

Every feature works without either key, using the built-in rule-based
dialogue/feedback engine and the browser's own voice.

## Known limitations

See `docs/limitations.md` for the full list — in short: in-memory session
store (no database, no persistence across backend restarts), no
authentication, keyword/pattern-based (not ML-trained) classification for
emotion/safety/consent, and Web Speech API's usual browser/accent
limitations.

## Cost-per-session estimation

- **Demo mode, no ElevenLabs:** $0.00 — no external API calls at all.
- **Live Groq mode:** a typical 8–12 turn session sends roughly 2,500–5,000
  input tokens total (the character prompt is rebuilt each turn with the
  growing memory/emotion context, plus conversation history) and generates
  roughly 300–600 output tokens of dialogue, plus one feedback-generation
  call at the end (~1,000–2,000 input tokens of transcript, ~400–800 output
  tokens of structured JSON), plus one Whisper transcription call per
  voice turn if cloud STT is used. Groq's free tier comfortably covers
  this for development/demo use; see
  [groq.com/pricing](https://groq.com/pricing) for paid-tier rates
  for whichever `GROQ_MODEL`/`GROQ_STT_MODEL` are configured, since
  pricing changes over time and varies by model tier. Methodology:
  `(prompt tokens × input price) + (completion tokens × output price)`,
  summed across every message turn plus the one feedback call.
- **ElevenLabs voice (if enabled):** billed per character of text sent to
  `/api/tts`, one call per Margaret line (not per sentence). A session with
  8–12 Margaret replies averaging ~120 characters each is roughly 1,000–1,500
  characters total. See [elevenlabs.io/pricing](https://elevenlabs.io/pricing)
  for the current rate on whichever plan/model you're on — the free tier
  covers a meaningful number of characters per month before any cost kicks
  in. Methodology: `characters sent × per-character rate for the configured
  plan`, summed across every Margaret turn in the session (trainer messages
  use the free browser voice, not ElevenLabs).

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
