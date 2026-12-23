/* ============================================================
   "Speak with Margaret" — communication / consent / dignity
   training simulator. Pure client-side, no backend.
   ============================================================ */

/* ---------------------- State ---------------------- */

const state = {
  trust: 50,              // 0-100, Margaret's comfort/cooperation level
  phase: "opening",        // opening -> negotiating -> resolution/shutdown
  turnCount: 0,
  trainerMode: false,
  sessionEnded: false,
  isListening: false,
  isSpeaking: false,
  memory: {
    studentName: null,
    bargainsOffered: new Set(),   // e.g. "tea", "warm water", "later"
    lastBargain: null,
    repeatedShowerDemands: 0,
  },
  metrics: {
    forcefulCount: 0,
    patientCount: 0,
    consentAskedCount: 0,
    dignityViolationCount: 0,
    dignityRespectCount: 0,
    interruptionCount: 0,
    trainerTriggerCount: 0,
    totalTurns: 0,
  },
  history: [], // {speaker: 'margaret'|'student'|'system'|'trainer', text}
  settings: {
    useLLM: false,
    apiKey: "",
    model: "claude-haiku-5-5",
    voiceURI: "",
  },
};

loadSettings();

/* ---------------------- Linguistic heuristics ---------------------- */

const FORCEFUL_PATTERNS = [
  /\bnow\b/i, /\bhurry\b/i, /\bcome on\b/i, /\bwe('| ha)ve to\b/i, /\byou need to\b/i,
  /\bright now\b/i, /\bno time\b/i, /\bi('m| am) not asking\b/i, /^get up/i, /^let's go/i,
  /\bstop (arguing|fighting|being)\b/i, /\bjust do\b/i, /\bi said\b/i, /\bno excuses\b/i,
  /\bbecause i said so\b/i, /\bhave to\b/i,
];

const PATIENT_PATTERNS = [
  /\bwould you like\b/i, /\bwhen you('re| are) ready\b/i, /\bis it (ok|okay|alright)\b/i,
  /\bno rush\b/i, /\bi understand\b/i, /\bthat sounds\b/i, /\bhow (about|do you feel)\b/i,
  /\bplease\b/i, /\btake your time\b/i, /\bwhat if\b/i, /\bwould it help\b/i,
  /\bi('m| am) sorry\b/i, /\bthank you\b/i, /\bwhat (would|do) you (prefer|want)\b/i,
];

const CONSENT_PATTERNS = [
  /\bmay i\b/i, /\bwould you like.*\?/i, /\bis it (ok|okay|alright) if\b/i,
  /\bcan i\b.*\?/i, /\bwhat would you prefer\b/i, /\bdo you want\b.*\?/i,
  /\bwould you mind\b/i, /\bif that('s| is) (ok|okay|alright)\b/i,
];

const DIGNITY_VIOLATION_PATTERNS = [
  /\bgood girl\b/i, /\bshe (doesn't|wouldn't|won't|can't)\b/i, /\bjust do (it|as (i|you)('re)? (told|say))\b/i,
  /\bi don't care what you (think|want|feel)\b/i, /\bbehave\b/i, /\bact your age\b/i,
  /\bstop being difficult\b/i, /\byou'll do (it|as)\b/i,
];

const DIGNITY_RESPECT_PATTERNS = [
  /\byour (choice|decision|call)\b/i, /\bwhat matters to you\b/i, /\byou know (best|yourself)\b/i,
  /\bi respect\b/i, /\bit's up to you\b/i, /\bi('m| am) listening\b/i, /\byour body\b/i,
];

const STUDENT_DISTRESS_PATTERNS = [
  /\bi don't know what to do\b/i, /\bi('m| am) (stuck|lost|panicking|freaking out|overwhelmed)\b/i,
  /\bthis is too (much|hard)\b/i, /\bi (can't|cannot) do this\b/i, /\bi give up\b/i,
  /\bsomebody help\b/i, /\bi need (actual )?help\b/i, /\bi('m| am) really struggling\b/i,
];

const SHOWER_PATTERNS = [/\bshower\b/i, /\bwash\b/i, /\bbath\b/i, /\bclean\b/i, /\bget you (ready|washed)\b/i];

const BARGAIN_WORDS = {
  tea: /\btea\b/i,
  "warm water": /\bwarm water\b/i,
  "after breakfast": /\bafter (breakfast|your tea|you eat)\b/i,
  "favorite towel": /\b(favorite|favourite) towel\b/i,
  "help herself": /\byou can (help|do it|wash) yourself\b/i,
  later: /\b(later|in a (bit|while|minute))\b/i,
  music: /\bmusic\b/i,
};

function countMatches(text, patterns) {
  return patterns.reduce((n, re) => n + (re.test(text) ? 1 : 0), 0);
}

function extractName(text) {
  const m = text.match(/\bmy name is (\w+)\b/i) || text.match(/\bi('m| am) (\w+)\b/i) || text.match(/\bit's (\w+)\b/i);
  if (!m) return null;
  const name = (m[2] || m[1] || "").replace(/^(m|am)$/i, "");
  if (!name || name.length < 2) return null;
  // avoid false positives like "i'm sorry" / "i'm not"
  const bad = new Set(["sorry", "not", "sure", "fine", "here", "ok", "okay", "going", "trying"]);
  if (bad.has(name.toLowerCase())) return null;
  return name[0].toUpperCase() + name.slice(1).toLowerCase();
}

function detectBargains(text) {
  const found = [];
  for (const [label, re] of Object.entries(BARGAIN_WORDS)) {
    if (re.test(text)) found.push(label);
  }
  return found;
}

/* ---------------------- Analysis ---------------------- */

function analyzeUtterance(text, meta = {}) {
  const exclaim = (text.match(/!/g) || []).length;
  const allCapsWords = (text.match(/\b[A-Z]{3,}\b/g) || []).length;

  const forceful = countMatches(text, FORCEFUL_PATTERNS) + exclaim + allCapsWords;
  const patient = countMatches(text, PATIENT_PATTERNS);
  const consent = countMatches(text, CONSENT_PATTERNS) > 0;
  const dignityViolation = countMatches(text, DIGNITY_VIOLATION_PATTERNS) > 0;
  const dignityRespect = countMatches(text, DIGNITY_RESPECT_PATTERNS) > 0;
  const studentDistress = countMatches(text, STUDENT_DISTRESS_PATTERNS) > 0;
  const mentionsShower = countMatches(text, SHOWER_PATTERNS) > 0;
  const name = extractName(text);
  const bargains = detectBargains(text);

  // speaking-rate based "rushed" signal (words per second from recognition timing)
  let rushedBySpeed = false;
  if (meta.durationSec && meta.durationSec > 0.3) {
    const words = text.trim().split(/\s+/).length;
    const wps = words / meta.durationSec;
    if (wps > 3.3) rushedBySpeed = true; // fast, clipped delivery
  }

  return {
    forceful, patient, consent, dignityViolation, dignityRespect,
    studentDistress, mentionsShower, name, bargains, rushedBySpeed,
    interrupted: !!meta.interrupted,
  };
}

/* ---------------------- Margaret's dialogue banks ---------------------- */

const MARGARET_LINES = {
  opening: [
    "Oh — who are you? I don't need a wash, thank you very much. I had one yesterday.",
    "I'm quite comfortable as I am. I don't see why everyone keeps going on about a shower.",
    "Not now, dear. I'm watching my programme.",
  ],
  lowTrust: [
    "No! I said no. Why won't anybody listen to me in this place?",
    "You're all the same — rushing me about. I don't want it and that's final.",
    "Get away from me. I want to go home, not be pushed around.",
    "I don't like your tone. I'm not a child.",
  ],
  midTrust: [
    "I just... I don't like the water. It's always too cold here.",
    "Nobody ever tells me why. Why do I have to do it right this minute?",
    "Last time a girl was very rough with me. I don't want that again.",
    "Maybe... maybe later. Not right now, my dear.",
  ],
  highTrust: [
    "Well... if it's warm water, I suppose. You will stay with me, won't you?",
    "You remind me of my daughter — she was patient with me too. Alright, but gently.",
    "I don't want a fuss. If we can do it my way, slowly, I think I could manage.",
    "Alright. But let me finish my tea first, and you promise to explain what you're doing.",
  ],
  resolution: [
    "...Alright. A warm flannel wash, and you stay and talk to me. That I can manage.",
    "If you truly won't rush me, and you explain each step... yes, let's try.",
    "Just this once, and gently. You've been kind about it, I'll say that.",
  ],
  shutdown: [
    "I don't want to talk about this anymore. Please leave me be.",
    "...I'm tired. Just leave me alone, won't you.",
  ],
  callbackTemplates: {
    bargainContradiction: (b) => `You said we'd do it ${b}... why are you asking me now?`,
    nameUse: (name) => null, // handled by inserting name into chosen line
  },
};

const TRAINER_MESSAGES = {
  distress:
    "I'm pausing the simulation for a moment. It looks like this scenario might be bringing up something difficult for you right now, and that matters more than finishing the exercise. If you're struggling, please speak with your course trainer or a supervisor before continuing — this is exactly the kind of situation real care work can bring up, and there's no shame in needing support with it.",
  manual:
    "You've paused the roleplay. That's completely fine — recognising when you need a break, or when a scenario calls for a trainer, is itself good practice. Take a moment, and reach out to your trainer if you'd like to talk through what just happened before you continue.",
};

/* ---------------------- Core turn logic ---------------------- */

function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

function trustTier() {
  if (state.trust < 35) return "lowTrust";
  if (state.trust < 70) return "midTrust";
  return "highTrust";
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function applyAnalysisToState(a) {
  let delta = 0;
  if (a.interrupted) { delta -= 15; state.metrics.interruptionCount++; }
  if (a.forceful > 0) { delta -= 8 * Math.min(a.forceful, 3); state.metrics.forcefulCount++; }
  if (a.patient > 0) { delta += 6 * Math.min(a.patient, 3); state.metrics.patientCount++; }
  if (a.rushedBySpeed) delta -= 5;
  if (a.consent) { delta += 10; state.metrics.consentAskedCount++; }
  if (a.dignityViolation) { delta -= 20; state.metrics.dignityViolationCount++; }
  if (a.dignityRespect) { delta += 10; state.metrics.dignityRespectCount++; }
  if (a.mentionsShower && !a.consent && !a.patient) {
    state.memory.repeatedShowerDemands++;
    if (state.memory.repeatedShowerDemands > 1) delta -= 5;
  } else if (a.mentionsShower) {
    state.memory.repeatedShowerDemands = 0;
  }

  state.trust = clamp(state.trust + delta, 0, 100);
  state.metrics.totalTurns++;

  if (a.name) state.memory.studentName = a.name;
  a.bargains.forEach((b) => {
    if (state.memory.lastBargain && state.memory.lastBargain !== b && state.memory.bargainsOffered.has(state.memory.lastBargain)) {
      // contradiction opportunity recorded, used in reply builder
    }
    state.memory.bargainsOffered.add(b);
    state.memory.lastBargain = b;
  });

  return delta;
}

function advancePhase() {
  // turnCount >= 2 (not 1): this runs *before* the reply for the current
  // turn is built, so the opening phase must survive through the reply to
  // the student's very first line, only advancing once a second line arrives.
  if (state.phase === "opening" && state.turnCount >= 2) state.phase = "negotiating";
  if (state.phase === "negotiating" && state.trust >= 78 && state.turnCount >= 3) state.phase = "resolution";
  if (state.phase === "negotiating" && state.trust <= 10 && state.turnCount >= 5) state.phase = "shutdown";
}

function buildRuleBasedReply(a) {
  // Resolution / shutdown endings take priority once reached
  if (state.phase === "resolution") {
    return personalize(pick(MARGARET_LINES.resolution));
  }
  if (state.phase === "shutdown") {
    return personalize(pick(MARGARET_LINES.shutdown));
  }

  // Memory callback: contradicted an earlier bargain
  if (a.mentionsShower && state.memory.lastBargain && a.bargains.length === 0 && state.turnCount > 1) {
    const prev = [...state.memory.bargainsOffered].pop();
    if (prev && Math.random() < 0.5) {
      return personalize(MARGARET_LINES.callbackTemplates.bargainContradiction(prev));
    }
  }

  if (state.phase === "opening") {
    return personalize(pick(MARGARET_LINES.opening));
  }

  const tier = trustTier();
  return personalize(pick(MARGARET_LINES[tier]));
}

function personalize(line) {
  if (!line) line = pick(MARGARET_LINES.midTrust);
  if (state.memory.studentName && Math.random() < 0.6) {
    // weave the name in naturally for ~60% of lines
    if (/\?$/.test(line)) return line; // leave questions untouched for flow
    return line.replace(/\.$/, ` — ${state.memory.studentName}.`);
  }
  return line;
}

/* ---------------------- LLM-enhanced mode (optional) ---------------------- */

async function getMargaretReplyLLM(studentText) {
  const sys = `You are role-playing as "Margaret", a fictional 82-year-old care home resident with mild memory loss, for a student communication-training exercise. Stay fully in character as Margaret at all times; never break character, never mention being an AI. Speak in short, natural, elderly British speech patterns, 1-3 sentences.

Current state (use it, don't state it explicitly):
- Comfort/trust level: ${state.trust}/100 (${trustTier()})
- Scene phase: ${state.phase}
- Known facts: student's name is ${state.memory.studentName || "unknown"}; things offered/discussed so far: ${[...state.memory.bargainsOffered].join(", ") || "none"}.
- Be more resistant, defensive, or withdrawn when trust is low; be warmer and more willing to negotiate (e.g. a warm flannel wash, later, with her favourite towel) when trust is higher.
- You are reluctant about showering specifically; mild memory lapses are fine (forgetting you already discussed something, repeating a worry) but don't be incoherent.
- Never actually agree to undress or discuss anything explicit; keep it about the emotional/consent negotiation around washing.

Respond with ONLY Margaret's spoken line, nothing else.`;

  // state.history already contains this turn's student line (pushed by the
  // caller before this function runs), so just map history directly rather
  // than appending studentText again — otherwise the last user turn would be
  // duplicated and could violate the API's role-alternation requirement.
  const messages = state.history
    .filter((h) => h.speaker === "margaret" || h.speaker === "student")
    .slice(-12)
    .map((h) => ({ role: h.speaker === "margaret" ? "assistant" : "user", content: h.text }));

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": state.settings.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: state.settings.model,
      max_tokens: 200,
      system: sys,
      messages,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Claude API error ${resp.status}: ${err.slice(0, 200)}`);
  }
  const data = await resp.json();
  const text = (data.content || []).map((c) => c.text || "").join("").trim();
  return text || personalize(pick(MARGARET_LINES[trustTier()]));
}

/* ---------------------- Turn orchestration ---------------------- */

async function handleStudentUtterance(text, meta = {}) {
  if (state.sessionEnded) return;
  text = text.trim();
  if (!text) return;

  addBubble("student", text);
  state.history.push({ speaker: "student", text });
  state.turnCount++;

  const analysis = analyzeUtterance(text, meta);

  // Distress check happens BEFORE anything else and overrides the roleplay.
  if (analysis.studentDistress) {
    triggerTrainerBreakout("distress");
    return;
  }

  applyAnalysisToState(analysis);
  advancePhase();
  renderMoodAndTrust();

  setStatus("thinking", "Margaret is thinking...");

  let reply;
  try {
    if (state.settings.useLLM && state.settings.apiKey) {
      reply = await getMargaretReplyLLM(text);
    } else {
      reply = buildRuleBasedReply(analysis);
    }
  } catch (err) {
    console.error(err);
    addBubble("system", `(AI-enhanced mode failed: ${err.message}. Falling back to built-in responses.)`);
    reply = buildRuleBasedReply(analysis);
  }

  state.history.push({ speaker: "margaret", text: reply });
  addBubble("margaret", reply);
  speak(reply);

  if (state.phase === "resolution" || state.phase === "shutdown") {
    setTimeout(() => {
      addBubble("system", state.phase === "resolution"
        ? "Margaret has agreed to a compromise. You may end the session now to see your feedback, or keep talking to reassure her further."
        : "Margaret has withdrawn and disengaged. Consider ending the session to reflect on what happened, or try a different approach.");
    }, 400);
  }
}

/* ---------------------- Trainer breakout ---------------------- */

function triggerTrainerBreakout(reason) {
  if (state.sessionEnded || state.trainerMode) return;
  state.metrics.trainerTriggerCount++;
  state.trainerMode = true;
  setAvatarMood("trainer");
  setStatus("idle", "Roleplay paused");
  document.getElementById("trainerMessage").textContent =
    reason === "distress" ? TRAINER_MESSAGES.distress : TRAINER_MESSAGES.manual;
  document.getElementById("trainerBanner").classList.remove("hidden");
  addBubble("trainer", reason === "distress" ? TRAINER_MESSAGES.distress : TRAINER_MESSAGES.manual);
  speak("I'm going to pause the roleplay for a moment.", true);
  stopListening();
}

function resumeRoleplay() {
  state.trainerMode = false;
  document.getElementById("trainerBanner").classList.add("hidden");
  renderMoodAndTrust();
  setStatus("idle", 'Press "Hold to Talk" to continue');
}

/* ---------------------- Feedback ---------------------- */

function tier(value, lowMax, goodMax) {
  if (value <= lowMax) return "developing";
  if (value <= goodMax) return "good";
  return "excellent";
}

function buildFeedback() {
  const m = state.metrics;
  const totalTone = m.forcefulCount + m.patientCount;
  const patientRatio = totalTone > 0 ? m.patientCount / totalTone : 0.5;

  const commTier = tier(
    patientRatio - m.interruptionCount * 0.1,
    0.35, 0.65
  );
  const consentTier = tier(m.consentAskedCount, 0, 1);
  const dignityTier = tier(
    m.dignityRespectCount - m.dignityViolationCount,
    -1, 1
  );

  const commText = commTier === "developing"
    ? "Many of your lines read as rushed or directive (e.g. urgency words, interruptions). Margaret responded with more resistance when this happened. Try slowing your pace and checking in before acting."
    : commTier === "good"
    ? "You mixed patient, validating language with some more directive moments. Aim for consistently calm, unhurried phrasing, especially early in the interaction."
    : "You communicated with warmth and patience throughout, which visibly reduced Margaret's resistance over the session.";

  const consentText = m.consentAskedCount === 0
    ? "You didn't explicitly ask Margaret's permission or offer her choices during this session. Try phrases like \"Would you like...\" or \"Is it alright if...\" before acting."
    : m.consentAskedCount === 1
    ? "You asked for consent once. Try making this a habit at every step of care, not just once."
    : "You regularly checked in and offered choices — this is strong consent-seeking practice.";

  const dignityText = m.dignityViolationCount > 0
    ? "Some language came across as dismissive or infantilising toward Margaret (e.g. commanding tone, talking over her preferences). Watch for phrasing that could feel disrespectful to an older adult."
    : m.dignityRespectCount > 0
    ? "You used language that affirmed Margaret's autonomy and preferences, which supports her dignity."
    : "No clear dignity violations were detected, but also few explicit affirmations of her autonomy — try naming her choices out loud.";

  const outcomeText = state.phase === "resolution"
    ? "Margaret reached a point of agreeing to a compromise by the end of the session."
    : state.phase === "shutdown"
    ? "Margaret withdrew and disengaged by the end of the session — a realistic outcome when trust breaks down."
    : "The interaction was still unresolved when the session ended.";

  return { commTier, consentTier, dignityTier, commText, consentText, dignityText, outcomeText };
}

function renderFeedback() {
  const fb = buildFeedback();
  const tierLabel = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const content = document.getElementById("feedbackContent");
  content.innerHTML = `
    <div class="feedback-section">
      <h4>Communication <span class="feedback-tier tier-${fb.commTier}">${tierLabel(fb.commTier)}</span></h4>
      <p>${fb.commText}</p>
    </div>
    <div class="feedback-section">
      <h4>Consent-seeking <span class="feedback-tier tier-${fb.consentTier}">${tierLabel(fb.consentTier)}</span></h4>
      <p>${fb.consentText}</p>
    </div>
    <div class="feedback-section">
      <h4>Dignity <span class="feedback-tier tier-${fb.dignityTier}">${tierLabel(fb.dignityTier)}</span></h4>
      <p>${fb.dignityText}</p>
    </div>
    <div class="feedback-section">
      <h4>Outcome</h4>
      <p>${fb.outcomeText}</p>
    </div>
    <div class="feedback-stats">
      Turns: ${state.metrics.totalTurns} · Forceful moments: ${state.metrics.forcefulCount} ·
      Patient moments: ${state.metrics.patientCount} · Interruptions: ${state.metrics.interruptionCount} ·
      Trainer breakouts: ${state.metrics.trainerTriggerCount} · Final comfort level: ${state.trust}/100
    </div>
  `;
  document.getElementById("feedbackModal").classList.remove("hidden");
}

function endSession() {
  if (state.sessionEnded) return;
  state.sessionEnded = true;
  stopListening();
  window.speechSynthesis && window.speechSynthesis.cancel();
  addBubble("system", "Session ended.");
  renderFeedback();
}

/* ---------------------- UI rendering ---------------------- */

function addBubble(speaker, text) {
  const t = document.getElementById("transcript");
  const div = document.createElement("div");
  div.className = `bubble ${speaker}`;
  const label = { margaret: "Margaret", student: "You", system: "System", trainer: "Trainer note" }[speaker] || speaker;
  div.innerHTML = `<span class="bubble-label">${label}</span>${escapeHtml(text)}`;
  t.appendChild(div);
  t.scrollTop = t.scrollHeight;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function setStatus(kind, text) {
  const dot = document.getElementById("statusDot");
  dot.className = `status-dot ${kind}`;
  document.getElementById("statusText").textContent = text;
}

function setAvatarMood(mood) {
  document.getElementById("avatarCard").dataset.mood = mood;
  document.getElementById("moodLabel").textContent =
    { calm: "Calm", wary: "Wary", upset: "Upset", trainer: "Paused" }[mood] || mood;
}

function renderMoodAndTrust() {
  document.getElementById("trustFill").style.width = `${state.trust}%`;
  document.getElementById("trustFill").style.background =
    state.trust < 35 ? "var(--upset)" : state.trust < 70 ? "var(--wary)" : "var(--calm)";
  document.getElementById("trustValue").textContent = Math.round(state.trust);
  setAvatarMood(state.trust < 35 ? "upset" : state.trust < 70 ? "wary" : "calm");
}

/* ---------------------- Speech recognition ---------------------- */

let recognition = null;
let recognitionStartTime = 0;
const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;

function setupRecognition() {
  if (!SpeechRecognitionImpl) return null;
  const r = new SpeechRecognitionImpl();
  r.continuous = false;
  r.interimResults = false;
  r.lang = "en-GB";

  r.onstart = () => {
    state.isListening = true;
    recognitionStartTime = performance.now();
    setStatus("listening", "Listening...");
    document.getElementById("talkBtn").classList.add("active");
    document.getElementById("talkBtn").textContent = "🛑 Stop & Send";
  };

  r.onresult = (event) => {
    const text = event.results[0][0].transcript;
    const durationSec = (performance.now() - recognitionStartTime) / 1000;
    const interrupted = state.isSpeaking;
    if (state.isSpeaking) window.speechSynthesis.cancel();
    handleStudentUtterance(text, { durationSec, interrupted });
  };

  r.onerror = (e) => {
    console.warn("Speech recognition error", e.error);
    if (e.error === "no-speech") {
      addBubble("system", "(No speech detected — try again, or use 'Type instead'.)");
    } else if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      addBubble("system", "(Microphone access was blocked. Allow microphone permission, or use 'Type instead'. Note: the mic needs a secure context — run this via http://localhost, not by double-clicking the file.)");
    }
  };

  r.onend = () => {
    state.isListening = false;
    document.getElementById("talkBtn").classList.remove("active");
    document.getElementById("talkBtn").textContent = "🎤 Hold to Talk";
    if (!state.trainerMode) setStatus("idle", 'Press "Hold to Talk" to continue');
  };

  return r;
}

function toggleListening() {
  if (state.sessionEnded || state.trainerMode) return;
  if (!recognition) recognition = setupRecognition();
  if (!recognition) {
    addBubble("system", "(Your browser doesn't support voice input. Use 'Type instead' below.)");
    document.getElementById("textFallbackForm").classList.remove("hidden");
    return;
  }
  if (state.isListening) {
    recognition.stop();
  } else {
    try { recognition.start(); } catch (e) { /* ignore double-start */ }
  }
}

function stopListening() {
  if (recognition && state.isListening) recognition.stop();
}

/* ---------------------- Speech synthesis ---------------------- */

function speak(text, isTrainer = false) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const chosen = isTrainer
    ? voices.find((v) => /male/i.test(v.name)) || voices[0]
    : voices.find((v) => v.voiceURI === state.settings.voiceURI) ||
      voices.find((v) => /female/i.test(v.name) && /en/i.test(v.lang)) ||
      voices[0];
  if (chosen) u.voice = chosen;
  u.rate = isTrainer ? 1.0 : 0.88;
  u.pitch = isTrainer ? 1.0 : 1.05;
  u.onstart = () => { state.isSpeaking = true; setStatus("speaking", isTrainer ? "Trainer speaking..." : "Margaret is speaking..."); };
  u.onend = () => { state.isSpeaking = false; if (!state.trainerMode) setStatus("idle", 'Press "Hold to Talk" to continue'); };
  window.speechSynthesis.speak(u);
}

function populateVoiceList() {
  const sel = document.getElementById("voiceSelect");
  const voices = window.speechSynthesis.getVoices().filter((v) => /en/i.test(v.lang));
  sel.innerHTML = '<option value="">(auto-select a female English voice)</option>' +
    voices.map((v) => `<option value="${v.voiceURI}">${v.name} (${v.lang})</option>`).join("");
  sel.value = state.settings.voiceURI || "";
}
if (window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = populateVoiceList;
}

/* ---------------------- Settings persistence ---------------------- */

function loadSettings() {
  try {
    const raw = localStorage.getItem("margaret-sim-settings");
    if (raw) Object.assign(state.settings, JSON.parse(raw));
  } catch (e) { /* ignore */ }
}
function saveSettings() {
  localStorage.setItem("margaret-sim-settings", JSON.stringify(state.settings));
}

/* ---------------------- Wiring ---------------------- */

window.addEventListener("DOMContentLoaded", () => {
  renderMoodAndTrust();
  addBubble("system", "Margaret is in her room. She is a fictional 82-year-old resident with mild memory loss, reluctant to shower today. Begin the conversation when you're ready.");

  document.getElementById("talkBtn").addEventListener("click", toggleListening);

  document.getElementById("helpBtn").addEventListener("click", () => triggerTrainerBreakout("manual"));
  document.getElementById("resumeBtn").addEventListener("click", resumeRoleplay);
  document.getElementById("endFromTrainerBtn").addEventListener("click", () => {
    document.getElementById("trainerBanner").classList.add("hidden");
    endSession();
  });

  document.getElementById("endSessionBtn").addEventListener("click", endSession);
  document.getElementById("restartBtn").addEventListener("click", () => window.location.reload());

  document.getElementById("textFallbackBtn").addEventListener("click", () => {
    document.getElementById("textFallbackForm").classList.toggle("hidden");
  });
  document.getElementById("textFallbackForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("textFallbackInput");
    const text = input.value;
    input.value = "";
    if (text.trim()) handleStudentUtterance(text, { durationSec: null, interrupted: state.isSpeaking });
  });

  // Settings modal
  const modal = document.getElementById("settingsModal");
  document.getElementById("settingsBtn").addEventListener("click", () => {
    document.getElementById("useLLMToggle").checked = state.settings.useLLM;
    document.getElementById("apiKeyInput").value = state.settings.apiKey;
    document.getElementById("modelSelect").value = state.settings.model;
    populateVoiceList();
    document.getElementById("voiceSelect").value = state.settings.voiceURI;
    modal.classList.remove("hidden");
  });
  document.getElementById("closeSettingsBtn").addEventListener("click", () => {
    state.settings.useLLM = document.getElementById("useLLMToggle").checked;
    state.settings.apiKey = document.getElementById("apiKeyInput").value.trim();
    state.settings.model = document.getElementById("modelSelect").value;
    state.settings.voiceURI = document.getElementById("voiceSelect").value;
    saveSettings();
    modal.classList.add("hidden");
  });
});
