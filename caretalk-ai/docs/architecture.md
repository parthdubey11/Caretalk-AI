# Architecture

## Overview

CareTalk AI is a two-process, single-session-store prototype:

```
caretalk-ai/
  frontend/   React + Vite + TypeScript + Tailwind + Framer Motion + Lucide
  backend/    FastAPI + Pydantic, in-memory session store, Gemini integration
```

There is no database. Every session lives in a single process-wide Python
dict (`app/memory/memory_store.py::_STORE`), keyed by a UUID session id. This
is deliberate for a prototype (see `limitations.md`) — restarting the backend
loses all sessions.

## Request flow

1. Frontend calls `POST /api/sessions` with a difficulty → backend creates a
   `SessionRecord`, generates Margaret's opening line, returns the session
   state as JSON (camelCase, matching the frontend's TypeScript types
   exactly via a Pydantic alias generator).
2. Frontend speaks the opening line (Web Speech API `speechSynthesis`),
   listens for the student's reply (Web Speech API `SpeechRecognition`, or a
   text fallback), and `POST`s the transcript to
   `/api/sessions/{id}/message`.
3. Backend's `app/services/session_service.py::handle_message` runs, in
   order:
   - **Safety check** (`app/safety/safety_rules.py`) — deterministic, always
     runs first, independent of everything else. If the student's own
     message reads as genuine distress, the roleplay is paused immediately
     and nothing below this step runs for that turn.
   - **Emotion classification** (`app/emotion/emotion_engine.py`) —
     deterministic keyword rules classify the message into one of six
     styles (empathetic / neutral / impatient / forceful / coercive /
     distressing) and update four tracked variables (trust, anxiety,
     resistance, engagement). When the deterministic rules find literally no
     signal, the caller may escalate to an AI classification call if a
     Gemini key is configured.
   - **Consent & dignity tracking** (`app/consent/consent_engine.py`) — was
     Margaret's last line a refusal? Did the student repeat the request
     without addressing it (a boundary violation), offer a real choice, or
     use dismissive/infantilising language?
   - **Memory update** (`app/memory/memory_store.py`) — student's name,
     concerns Margaret has revealed so far, choices offered, emotional
     moments; raw history is folded into a rolling summary once it gets
     long.
   - **Character reply generation** — either the Gemini API, guided by the
     dedicated prompt in `app/prompts/margaret_character.py` (built fresh
     each turn from the current trust/anxiety/resistance/engagement, phase,
     and memory), or the built-in rule-based line bank in
     `app/prompts/demo_dialogue.py` when no API key is configured or the
     live call fails.
4. On `POST /api/sessions/{id}/end`, `app/feedback/feedback_engine.py`
   generates a structured `FeedbackReport` (Pydantic-validated), cached on
   the session so repeat calls are idempotent.
5. `GET /api/sessions/{id}/timeline` and `GET /api/sessions/{a}/compare/{b}`
   power Trainer Mode, reading the same stored turn-level tags and cached
   feedback — no separate AI call needed for the timeline, so it's fast and
   fully evidence-based.

## Why these module boundaries

- **`safety/` is independent of `prompts/`** on purpose: whether the roleplay
  gets interrupted must never depend on an LLM behaving itself, so it's a
  small synchronous, dependency-free module checked before the character
  engine ever runs.
- **`consent/` is its own module**, not folded into the emotion engine,
  because it answers a different question (did the student respect a
  boundary / offer real choices?) that directly drives the Consent and
  Dignity feedback categories, independent of tone.
- **`memory/` doubles as the session store** because this is a
  single-process prototype with no database — see `limitations.md`.
- **The Gemini client is a thin, isolated wrapper**
  (`app/services/gemini_client.py`) so nothing else imports the SDK
  directly, and tests substitute a duck-typed fake instead of needing
  network access or a real key.

## Frontend structure

- `src/pages` — Dashboard, Conversation (difficulty select → voice/text
  conversation → feedback), Trainer Mode (list → timeline/feedback/compare).
- `src/components` — presentational pieces (avatar, emotion meters, mic
  button, transcript, trainer safety banner, feedback/timeline/comparison
  views).
- `src/hooks` — `useSession` (talks to the backend), `useVoiceInput` (wraps
  the speech provider for the mic button).
- `src/services/speech.ts` — the `SpeechProvider` interface, implemented
  today by the Web Speech API, so a different STT/TTS provider can be
  swapped in without touching any component (see `design-decisions.md`).
- `src/services/sessionHistory.ts` — a small `localStorage` list of this
  browser's own session ids, purely so Trainer Mode has something to list
  and so "second attempt" can find its original attempt. The backend has no
  concept of "my sessions" (no auth in this prototype).
