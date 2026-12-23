# Design Note — Speak with Margaret

## Design choices

**All client-side, no backend.** The whole app is static HTML/CSS/JS served
from one folder. This keeps the prototype trivially runnable for a reviewer
(one `http.server` command, no deploy, no server costs, no data leaving the
browser) within a 5-day turnaround.

**Web Speech API for voice I/O**, not a cloud STT/TTS service. It's free,
needs no API key, and is built into Chrome/Edge. Trade-off: quality and
browser support are worse than e.g. Whisper + ElevenLabs (see Next steps).

**Rule-based dialogue engine as the default**, with an *optional* toggle to
route Margaret's lines through the Claude API instead. A take-home grader
should be able to try this without owning an API key, so the default path is
zero-cost and deterministic enough to demo reliably. The engine tracks:
- a 0–100 **trust/comfort score**, nudged each turn by pattern-matching the
  student's words for forceful/rushed language (urgency words, exclamation
  marks, interruptions, fast speech rate) vs. patient/validating language;
- **consent-seeking** (did the student ask permission / offer a choice);
- **dignity** cues (commanding or infantilising phrasing vs. affirming
  Margaret's autonomy);
- **memory**: the student's name (if given) and any bargains discussed
  ("after breakfast", "warm water", "later") — Margaret can call back to
  these or push back if the student contradicts an earlier one.

Trust level and phase (opening → negotiating → resolution/shutdown) select
from hand-written line banks, so the roleplay has a believable, repeatable
arc: consistently patient, consent-seeking talk leads to a negotiated
compromise ("a warm flannel wash, and you stay and talk to me"); rushed or
forceful talk leads Margaret to escalate resistance and eventually withdraw.

**Breaking character is always rule-based**, even in Claude-API mode. Student
distress ("I don't know what to do", "I can't do this") is detected locally
and immediately pauses the roleplay with an out-of-character message pointing
the student to their trainer — a manual "I need help" button is also always
available. This safety path intentionally does **not** depend on an LLM
correctly recognising distress, since that's the one behavior where a
heuristic miss is most costly.

**End-of-session feedback** is generated from the same counted signals
(forceful vs. patient turns, consent-asks, dignity flags, interruptions,
trainer breakouts) rather than asking an LLM to free-form judge the
transcript — more consistent and explainable for a formative tool.

## Limitations

- Tone/consent/dignity/distress detection are **keyword and pattern
  heuristics**, not a trained classifier — they will both miss real signal
  and occasionally misfire (sarcasm, unusual phrasing, non-English idiom).
  Distress detection in particular is a safety-relevant false-negative risk
  that real deployment would need clinical review, not just more keywords.
- Web Speech API quality/support varies by browser (best in Chrome/Edge) and
  by accent; no noise handling for a real care-home environment.
- Single scenario, English only, no persistence across sessions, no login —
  this is a single-session local prototype, not a multi-student platform.
- The trust/comfort meter is shown in this build for transparency during
  grading; a real training deployment would more likely hide it from the
  student (showing it only to a trainer, or only after the session).

## Cost per session

- **Default mode (rule-based + Web Speech API):** **$0.00** per session — no
  API calls at all.
- **Optional Claude API mode:** a typical 8–12 turn session sends roughly
  2,000–4,000 input tokens (system prompt + growing history) and generates
  maybe 400–600 output tokens total.
  - Claude Haiku: well under **$0.01 per session**.
  - Claude Sonnet: roughly **$0.02–0.05 per session**.
  (End-of-session feedback is computed locally, at no extra API cost, in
  both modes.)

## Next steps

1. Replace Web Speech API with a cloud STT/TTS pair (e.g. Whisper +
   ElevenLabs/Azure Neural TTS) for reliability across browsers/accents and
   a more convincing elderly voice.
2. Replace the keyword heuristics with a small classifier (or a constrained
   LLM call used *only* for scoring, kept separate from the generative
   reply) for tone/consent/dignity/distress, validated against real
   transcripts and reviewed by training staff before trusting the
   distress-detection path in production.
3. Add more scenarios/characters and a trainer-facing dashboard (session
   recordings, aggregate class feedback trends) with proper student auth and
   storage — this prototype deliberately has neither.
4. Accessibility pass (captions always-on option, keyboard-only flow,
   screen-reader labels) and basic automated tests for the dialogue engine
   against a bank of adversarial/edge-case phrasings.
