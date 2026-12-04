const coachStyles = document.createElement("link");
coachStyles.rel = "stylesheet";
coachStyles.href = "coach.css";
document.head.appendChild(coachStyles);

const screens = [...document.querySelectorAll(".screen")];

const phrases = [
  ["¿A qué hora abre?", "What time does it open?"],
  ["Tengo una reserva.", "I have a reservation."],
  ["¿Dónde está la estación?", "Where is the station?"],
  ["La cuenta, por favor.", "The bill, please."]
];

const STORAGE_KEY = "phase-shift.learned-v1";
const ARMED_KEY = "phase-shift.armed-v1";
const COACH_SESSIONS_KEY = "phase-shift.coach-sessions-v1";

function readIndexes(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(raw.filter(i => Number.isInteger(i) && i >= 0 && i < phrases.length));
  } catch {
    return new Set();
  }
}

function writeIndexes(key, values) {
  localStorage.setItem(key, JSON.stringify([...values].sort((a, b) => a - b)));
}

function readNumber(key) {
  const value = Number(localStorage.getItem(key) || "0");
  return Number.isFinite(value) ? value : 0;
}

let learned = readIndexes(STORAGE_KEY);
let armed = readIndexes(ARMED_KEY);
let index = 0;
let recallIndex = null;
let coachMode = "social";
let mediaStream = null;
let recognition = null;
let listening = false;
let demoTimer = null;
let interviewStep = 0;
let lastSessionType = "social";

const targetPhrase = document.getElementById("targetPhrase");
const translation = document.getElementById("translation");
const progress = document.querySelector(".lesson-progress span");
const stepCount = document.querySelector(".step-count");
const eligibleCount = document.getElementById("eligibleCount");
const homeEligibleCount = document.getElementById("homeEligibleCount");
const armSleep = document.getElementById("armSleep");
const sleepStatus = document.getElementById("sleepStatus");
const recallAnswer = document.getElementById("recallAnswer");
const recallResult = document.getElementById("recallResult");
const recallPrompt = document.querySelector(".prompt-card p");
const checkRecall = document.getElementById("checkRecall");

const listenButton = document.getElementById("listenButton");
const demoCoachButton = document.getElementById("demoCoachButton");
const finishCoachButton = document.getElementById("finishCoachButton");
const coachLiveCard = document.getElementById("coachLiveCard");
const earPulse = document.getElementById("earPulse");
const listenLabel = document.getElementById("listenLabel");
const listenTitle = document.getElementById("listenTitle");
const contextSummary = document.getElementById("contextSummary");
const signalRow = document.getElementById("signalRow");
const liveCue = document.getElementById("liveCue");
const cueReason = document.getElementById("cueReason");
const cueCard = document.getElementById("cueCard");
const transcript = document.getElementById("transcript");
const transcriptState = document.getElementById("transcriptState");
const coachModeButton = document.getElementById("coachModeButton");

const interviewDemoButton = document.getElementById("interviewDemoButton");
const finishInterviewButton = document.getElementById("finishInterviewButton");
const interviewCue = document.getElementById("interviewCue");
const interviewReason = document.getElementById("interviewReason");
const answerLength = document.getElementById("answerLength");
const questionCoverage = document.getElementById("questionCoverage");
const talkRatio = document.getElementById("talkRatio");

function refreshEligibility() {
  const count = learned.size;
  eligibleCount.textContent = count;
  homeEligibleCount.textContent = count;
  armSleep.disabled = count === 0;

  if (count === 0) {
    armSleep.textContent = "Learn something first";
    sleepStatus.textContent = "No eligible cues · new instruction stays off";
  } else if (armed.size === 0) {
    armSleep.textContent = "Arm sleep mode";
    sleepStatus.textContent = `${count} learned cue${count === 1 ? "" : "s"} eligible`;
  }
}

function prepareMorning() {
  const pool = armed.size ? [...armed] : [...learned];
  recallIndex = pool[0] ?? null;
  recallAnswer.value = "";
  recallResult.className = "result";
  recallResult.textContent = "";

  if (recallIndex === null) {
    recallPrompt.textContent = "No learned item is eligible yet.";
    recallAnswer.disabled = true;
    checkRecall.disabled = true;
    return;
  }

  recallPrompt.textContent = phrases[recallIndex][1];
  recallAnswer.disabled = false;
  checkRecall.disabled = false;
}

function go(name) {
  screens.forEach(s => s.classList.toggle("active", s.dataset.screen === name));
  if (name === "home" || name === "sleep") refreshEligibility();
  if (name === "morning") prepareMorning();
  if (name === "settings") refreshSettings();
  if (name !== "welcome" && window.history?.replaceState) window.history.replaceState({}, "", `#${name}`);
  window.scrollTo(0, 0);
}

document.querySelectorAll("[data-go]").forEach(el => {
  el.addEventListener("click", () => {
    if (el.dataset.mode) setCoachMode(el.dataset.mode);
    if (el.dataset.go !== "welcome") localStorage.setItem("phase-shift.onboarded-v1", "1");
    go(el.dataset.go);
  });
});

function renderPhrase() {
  targetPhrase.textContent = phrases[index][0];
  translation.textContent = phrases[index][1];
  stepCount.textContent = `${index + 1} / ${phrases.length}`;
  progress.style.width = `${((index + 1) / phrases.length) * 100}%`;
}

function nextPhrase(known) {
  if (known) {
    learned.add(index);
    writeIndexes(STORAGE_KEY, learned);
  }

  if (index < phrases.length - 1) {
    index += 1;
    renderPhrase();
  } else {
    refreshEligibility();
    go("sleep");
  }
}

document.getElementById("knowButton").addEventListener("click", () => nextPhrase(true));
document.getElementById("againButton").addEventListener("click", () => {
  const card = document.querySelector(".phrase-card");
  card.animate(
    [{ transform: "scale(1)" }, { transform: "scale(.985)" }, { transform: "scale(1)" }],
    { duration: 300 }
  );
});

document.getElementById("playPhrase").disabled = true;

armSleep.addEventListener("click", e => {
  if (learned.size === 0) return;
  armed = new Set(learned);
  writeIndexes(ARMED_KEY, armed);
  e.currentTarget.textContent = "Sleep mode armed";
  sleepStatus.textContent = `Replay set locked · ${armed.size} learned cue${armed.size === 1 ? "" : "s"} · sleep-first policy armed`;
});

function normalize(value) {
  return value.trim().toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,]/g, "")
    .replace(/\s+/g, " ");
}

checkRecall.addEventListener("click", () => {
  if (recallIndex === null) return;

  const raw = normalize(recallAnswer.value);
  const expected = normalize(phrases[recallIndex][0]);

  if (raw === expected) {
    recallResult.className = "result good";
    recallResult.textContent = "Recalled. This item can stay in spaced reinforcement.";
  } else {
    learned.delete(recallIndex);
    armed.delete(recallIndex);
    writeIndexes(STORAGE_KEY, learned);
    writeIndexes(ARMED_KEY, armed);
    refreshEligibility();
    recallResult.className = "result retry";
    recallResult.textContent = `Not yet. Correct answer: ${phrases[recallIndex][0]} It returns to active learning before any future sleep replay.`;
  }
});

function setCoachMode(mode) {
  coachMode = mode === "networking" ? "networking" : "social";
  coachModeButton.textContent = coachMode === "networking" ? "Network" : "Social";
}

coachModeButton.addEventListener("click", () => {
  setCoachMode(coachMode === "social" ? "networking" : "social");
});

function setSignal(topic, tone, opening) {
  signalRow.innerHTML = `
    <span>Topic <b>${topic}</b></span>
    <span>Tone <b>${tone}</b></span>
    <span>Opening <b>${opening}</b></span>
  `;
}

function setCue(cue, reason) {
  liveCue.textContent = cue;
  cueReason.textContent = reason;
  cueCard.classList.remove("fresh");
  void cueCard.offsetWidth;
  cueCard.classList.add("fresh");
}

function appendTranscript(speaker, text) {
  if (transcript.dataset.empty !== "false") {
    transcript.innerHTML = "";
    transcript.dataset.empty = "false";
  }
  const p = document.createElement("p");
  const who = document.createElement("span");
  who.className = "speaker";
  who.textContent = speaker ? `${speaker}: ` : "";
  p.appendChild(who);
  p.appendChild(document.createTextNode(text));
  transcript.appendChild(p);
  transcript.scrollTop = transcript.scrollHeight;
}

function inferCueFromText(text) {
  const value = text.toLowerCase();
  if (value.includes("barcelona")) {
    contextSummary.textContent = "Travel story, relaxed tone. One speaker is describing Barcelona; the group is engaged and there is no need to interrupt.";
    setSignal("Barcelona", "Warm", "Soon");
    setCue("Wait for the pause. Ask what surprised them about Barcelona.", "Relevant follow-up beats turning it into your own travel story.");
  } else if (value.includes("padel")) {
    contextSummary.textContent = "The topic has moved to padel. This is a clean, low-risk opening if you want to join.";
    setSignal("Padel", "Playful", "Now");
    setCue("Join now. Ask where they play.", "A short question enters the conversation without hijacking it.");
  } else if (value.includes("moved") || value.includes("moving")) {
    setSignal("Moving", "Personal", "Wait");
    setCue("Stay with their story. Ask one follow-up.", "Do not switch to your own experience yet.");
  } else {
    setSignal("Detecting", "Neutral", "Wait");
    setCue("Keep listening.", "Not enough context yet for a useful interruption.");
  }
  finishCoachButton.disabled = false;
}

function stopListening() {
  listening = false;
  listenButton.textContent = "Start listening";
  listenLabel.textContent = "PAUSED";
  earPulse.classList.remove("live");
  coachLiveCard.classList.remove("listening");
  if (recognition) {
    try { recognition.stop(); } catch {}
    recognition = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach(track => track.stop());
    mediaStream = null;
  }
}

function startListening() {
  transcriptState.textContent = "Live microphone not included in this edition";
  contextSummary.textContent = "Use the synthetic conversation demo.";
}

listenButton.addEventListener("click", startListening);

const coachDemo = [
  ["Marta", "We just got back from Barcelona. I expected it to be crowded, but the neighborhood we stayed in was surprisingly quiet."],
  ["Leo", "That sounds perfect. We keep saying we should go, but we always end up somewhere else."],
  ["Marta", "The best part was probably how easy it was to just walk everywhere."],
  ["Leo", "And apparently everyone there plays padel now. Even my brother has started."],
  ["Marta", "Yes, we played twice. There is a club right by the beach."]
];

demoCoachButton.addEventListener("click", () => {
  stopListening();
  if (demoTimer) clearInterval(demoTimer);
  transcript.innerHTML = "";
  transcript.dataset.empty = "false";
  transcriptState.textContent = "Demo · not recorded";
  listenLabel.textContent = "CONTEXT FOUND";
  listenTitle.textContent = "Stay outside for a beat.";
  earPulse.classList.add("live");
  coachLiveCard.classList.add("listening");
  let i = 0;
  const playLine = () => {
    const [speaker, text] = coachDemo[i];
    appendTranscript(speaker, text);
    inferCueFromText(text);
    i += 1;
    if (i >= coachDemo.length) {
      clearInterval(demoTimer);
      demoTimer = null;
      earPulse.classList.remove("live");
      coachLiveCard.classList.remove("listening");
      listenLabel.textContent = "READY TO JOIN";
      listenTitle.textContent = "You have the context.";
      finishCoachButton.disabled = false;
    }
  };
  playLine();
  demoTimer = setInterval(playLine, 1150);
});

function recordCoachSession(type) {
  const sessions = readNumber(COACH_SESSIONS_KEY) + 1;
  localStorage.setItem(COACH_SESSIONS_KEY, String(sessions));
  const dependence = Math.max(12, 48 - sessions * 4);
  document.getElementById("dependenceScore").textContent = `${dependence}%`;
  document.querySelector(".independence-bar span").style.width = `${dependence}%`;
  lastSessionType = type;
}

function prepareDebrief(type) {
  recordCoachSession(type);
  if (type === "interview") {
    document.getElementById("keepSkill").textContent = "You answered directly before adding context.";
    document.getElementById("workSkill").textContent = "End examples on the outcome instead of adding another detail.";
    document.getElementById("fadeSkill").textContent = "Answer-structure cues — reduce them next interview.";
  } else {
    document.getElementById("keepSkill").textContent = "You waited for a natural opening instead of forcing one.";
    document.getElementById("workSkill").textContent = "Ask one follow-up before sharing your own related story.";
    document.getElementById("fadeSkill").textContent = "Opening cues — start fading these as you recognize the timing yourself.";
  }
}

finishCoachButton.addEventListener("click", () => {
  stopListening();
  if (demoTimer) clearInterval(demoTimer);
  prepareDebrief(coachMode);
  go("debrief");
});

const interviewMoments = [
  {
    cue: "Answer the question first.",
    reason: "One sentence, then the example.",
    length: "Good",
    coverage: "Direct",
    ratio: "42 / 58"
  },
  {
    cue: "Give the concrete example now.",
    reason: "Situation is clear. Move to what you actually did.",
    length: "Good",
    coverage: "Strong",
    ratio: "47 / 53"
  },
  {
    cue: "Land the result. Then stop.",
    reason: "You have answered it. Extra explanation will weaken the point.",
    length: "Long",
    coverage: "Strong",
    ratio: "54 / 46"
  },
  {
    cue: "Your turn: ask about the team.",
    reason: "Shift from performing to understanding whether the role fits you.",
    length: "Good",
    coverage: "Complete",
    ratio: "49 / 51"
  }
];

interviewDemoButton.addEventListener("click", () => {
  const moment = interviewMoments[interviewStep % interviewMoments.length];
  interviewCue.textContent = moment.cue;
  interviewReason.textContent = moment.reason;
  answerLength.textContent = moment.length;
  questionCoverage.textContent = moment.coverage;
  talkRatio.textContent = moment.ratio;
  interviewStep += 1;
  interviewDemoButton.textContent = interviewStep < interviewMoments.length ? "Next interview moment" : "Run another moment";
  finishInterviewButton.disabled = false;
});

finishInterviewButton.addEventListener("click", () => {
  prepareDebrief("interview");
  go("debrief");
});

// Product controls: local-first profile, consent and portable user data.
const SETTINGS = {
  mic: "phase-shift.consent.mic-v1",
  transcript: "phase-shift.consent.transcript-v1",
  audio: "phase-shift.consent.audio-v1",
  fade: "phase-shift.fade-sensitivity-v1",
  profile: "phase-shift.coach-profile-v1"
};

function readSetting(key, fallback) {
  const value = localStorage.getItem(key);
  return value === null ? fallback : value;
}

function setToggle(button, enabled) {
  if (!button) return;
  button.classList.toggle("is-on", enabled);
  button.setAttribute("aria-checked", String(enabled));
  const label = button.querySelector("em");
  if (label) label.textContent = enabled ? "On" : "Off";
}

function refreshSettings() {
  setToggle(document.getElementById("micConsent"), false);
  setToggle(document.getElementById("transcriptConsent"), readSetting(SETTINGS.transcript, "false") === "true");
  setToggle(document.getElementById("audioConsent"), false);
  const fade = document.getElementById("fadeSensitivity");
  if (fade) fade.value = readSetting(SETTINGS.fade, "3");
  const profile = document.getElementById("profileSummary");
  if (profile) profile.textContent = readSetting(SETTINGS.profile, "Short, calm and direct");
  const sessions = document.getElementById("sessionCount");
  if (sessions) sessions.textContent = readNumber(COACH_SESSIONS_KEY);
  const skills = document.getElementById("skillCount");
  if (skills) skills.textContent = learned.size;
}

function bindToggle(id, key) {
  const button = document.getElementById(id);
  if (!button) return;
  button.addEventListener("click", () => {
    const enabled = button.getAttribute("aria-checked") !== "true";
    localStorage.setItem(key, String(enabled));
    setToggle(button, enabled);
    const message = document.getElementById("settingsMessage");
    if (message) message.textContent = enabled ? "Setting enabled on this device." : "Setting disabled on this device.";
  });
}


bindToggle("transcriptConsent", SETTINGS.transcript);


document.getElementById("fadeSensitivity")?.addEventListener("input", event => {
  localStorage.setItem(SETTINGS.fade, event.target.value);
});

document.getElementById("profileButton")?.addEventListener("click", () => {
  const profiles = ["Short, calm and direct", "Warm and encouraging", "Minimal prompts", "Detailed debriefs"];
  const current = readSetting(SETTINGS.profile, profiles[0]);
  const next = profiles[(profiles.indexOf(current) + 1) % profiles.length];
  localStorage.setItem(SETTINGS.profile, next);
  refreshSettings();
});

document.getElementById("exportData")?.addEventListener("click", () => {
  const payload = {
    exportedAt: new Date().toISOString(),
    product: "phase-shift",
    version: 1,
    learnedPhraseIndexes: [...learned],
    armedPhraseIndexes: [...armed],
    completedCoachSessions: readNumber(COACH_SESSIONS_KEY),
    consent: {
      microphone: false,
      transcript: readSetting(SETTINGS.transcript, "false") === "true",
      privateCueAudio: false
    },
    coachProfile: readSetting(SETTINGS.profile, "Short, calm and direct")
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `phase-shift-data-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
  const message = document.getElementById("settingsMessage");
  if (message) message.textContent = "Your portable data export is ready.";
});

document.getElementById("clearData")?.addEventListener("click", () => {
  if (!window.confirm("Delete Phase Shift data stored on this device?")) return;
  Object.values(SETTINGS).forEach(key => localStorage.removeItem(key));
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(ARMED_KEY);
  localStorage.removeItem(COACH_SESSIONS_KEY);
  learned = new Set();
  armed = new Set();
  refreshEligibility();
  refreshSettings();
  const message = document.getElementById("settingsMessage");
  if (message) message.textContent = "Local coach data deleted.";
});

// Deep links make the same product surface usable on mobile, desktop and PWA launch.
const initialRoute = window.location.hash.slice(1);
if (localStorage.getItem("phase-shift.onboarded-v1") === "1") {
  go(screens.some(screen => screen.dataset.screen === initialRoute) ? initialRoute : "home");
} else {
  go("welcome");
}

window.addEventListener("hashchange", () => {
  const route = window.location.hash.slice(1);
  if (screens.some(screen => screen.dataset.screen === route)) go(route);
});

document.querySelectorAll(".chip").forEach(chip => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach(item => item.classList.remove("active"));
    chip.classList.add("active");
  });
});

renderPhrase();
refreshEligibility();
setCoachMode("social");
