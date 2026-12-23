# Speak with Margaret — Communication Training Simulator

A browser-based voice roleplay where a student practices talking to **Margaret**, a
fictional 82-year-old care-home resident with mild memory loss who doesn't want to
shower. No real resident or student data is used anywhere.

## Run it

This needs a **secure context** for the microphone (Chrome blocks mic access on
plain `file://` pages), so serve it over localhost instead of double-clicking
`index.html`:

```bash
cd "gemini assignment"
python -m http.server 8731   # or: npx serve .
```

Then open **http://localhost:8731** in **Chrome or Edge** (Web Speech API support
is best there; Firefox/Safari fall back to the "Type instead" text box).

Allow the microphone permission prompt when it appears.

## Using it

1. Click **🎤 Hold to Talk**, speak your line to Margaret, click the button again
   (or just stop talking) to send it.
2. Margaret replies in character, out loud, and the transcript updates.
3. The **trust/comfort meter** (visible here for grading/demo purposes — in a real
   deployment this would usually be hidden from the student, or only shown to the
   trainer) moves depending on how you spoke: patient, consent-seeking phrasing
   raises it; rushed, forceful, or dignity-violating phrasing lowers it.
4. If you sound genuinely distressed as the *student* (e.g. "I don't know what to
   do", "I can't do this"), or you click **🆘 I need help / pause this** yourself,
   the roleplay pauses and a trainer-style message appears, pointing you to your
   actual course trainer.
5. Click **End Session & Get Feedback** any time to get a short, structured
   reflection on your communication, consent-seeking, and dignity-preserving
   language during that session.

## Two response modes

- **Built-in (default, free, offline):** a rule-based dialogue engine tracks
  Margaret's trust level, remembers your name and any bargains you've offered
  (e.g. "after breakfast", "warm water"), and picks from hand-written lines
  accordingly. Works with zero setup and zero cost.
- **Optional Claude API mode:** open Settings (⚙) and paste your own Anthropic
  API key to have Margaret's lines generated live by Claude instead, using the
  same trust/memory state as context. The key is stored only in your browser
  (`localStorage`) and sent directly from your browser to `api.anthropic.com` —
  it never touches any other server. The distress-detection / trainer-breakout
  safety behavior always uses the local rule-based check, regardless of this
  toggle, so it doesn't depend on the LLM behaving itself.

## Files

- `index.html` — page structure
- `css/style.css` — styling
- `js/app.js` — speech I/O, dialogue engine, state tracking, feedback generation
- `DESIGN_NOTE.md` — one-page write-up: design choices, limitations, cost per
  session, next steps

## Known constraints

- Web Speech API works best in Chrome/Edge; it's flaky or unsupported in
  Firefox/Safari (use "Type instead" there).
- Tone/consent/dignity/distress detection are keyword- and pattern-based
  heuristics, not a trained NLU or sentiment model — see `DESIGN_NOTE.md`.
