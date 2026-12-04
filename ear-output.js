(() => {
  const AUDIO_KEY = "phase-shift.consent.audio-v1";
  const LEGACY_AUDIO_KEY = "phase-shift.ear-cues-v1";
  const MIC_KEY = "phase-shift.consent.mic-v1";
  const TRANSCRIPT_KEY = "phase-shift.consent.transcript-v1";
  const TRANSCRIPT_STORAGE_KEY = "phase-shift.transcript.current-v1";

  const liveCue = document.getElementById("liveCue");
  const interviewCue = document.getElementById("interviewCue");
  const coachCard = document.getElementById("coachLiveCard");
  const interviewIntro = document.querySelector(".interview-intro");
  const listenButton = document.getElementById("listenButton");
  const transcript = document.getElementById("transcript");
  const transcriptState = document.getElementById("transcriptState");
  const contextSummary = document.getElementById("contextSummary");
  const micConsent = document.getElementById("micConsent");
  const transcriptConsent = document.getElementById("transcriptConsent");
  const audioConsent = document.getElementById("audioConsent");
  const exportData = document.getElementById("exportData");
  const clearData = document.getElementById("clearData");

  if (!liveCue || !interviewCue || !coachCard || !interviewIntro) return;

  function readBool(key, fallback) {
    const value = localStorage.getItem(key);
    if (value === null) return fallback;
    return value === "true" || value === "on";
  }

  function safeJson(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  }

  if (localStorage.getItem(AUDIO_KEY) === null) {
    const legacy = localStorage.getItem(LEGACY_AUDIO_KEY);
    localStorage.setItem(AUDIO_KEY, "false");
  }
  localStorage.removeItem(LEGACY_AUDIO_KEY);

  let enabled = false;

  const style = document.createElement("style");
  style.textContent = `
    .ear-output-control{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;padding-top:13px;border-top:1px solid var(--line)}
    .ear-output-control span{font-size:11px;color:var(--muted);line-height:1.25}
    .ear-output-toggle{width:auto;border:1px solid var(--line);background:rgba(255,255,255,.78);color:var(--muted);border-radius:999px;padding:8px 11px;font-size:11px;font-weight:750;white-space:nowrap}
    .ear-output-toggle.on{background:#eeeafe;color:var(--purple);border-color:rgba(91,76,240,.16)}
    .interview-ear-control{margin:12px 0 0}
  `;
  document.head.appendChild(style);

  function syncSettingsToggle(button, value) {
    if (!button) return;
    button.classList.toggle("is-on", value);
    button.setAttribute("aria-checked", String(value));
    const label = button.querySelector("em");
    if (label) label.textContent = value ? "On" : "Off";
  }

  function makeControl(extraClass = "") {
    const wrap = document.createElement("div");
    wrap.className = `ear-output-control ${extraClass}`.trim();
    const label = document.createElement("span");
    label.textContent = "Route private cues to the current audio output.";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ear-output-toggle";
    wrap.append(label, button);
    button.addEventListener("click", () => {
      enabled = !enabled;
      localStorage.setItem(AUDIO_KEY, String(enabled));
      if (!enabled && "speechSynthesis" in window) speechSynthesis.cancel();
      updateButtons();
      syncSettingsToggle(audioConsent, enabled);
      if (enabled) speak("Ear cues on.");
    });
    return { wrap, button };
  }

  const coachControl = makeControl();
  const interviewControl = makeControl("interview-ear-control");


  const buttons = [coachControl.button, interviewControl.button];

  function updateButtons() {
    buttons.forEach(button => {
      button.textContent = enabled ? "Ear cues on" : "Ear cues off";
      button.classList.toggle("on", enabled);
      button.setAttribute("aria-pressed", String(enabled));
    });
  }

  function speak(text) { /* Visual-only public edition. */ }

  function observeCue(node) {
    let previous = node.textContent.trim();
    new MutationObserver(() => {
      const next = node.textContent.trim();
      if (!next || next === previous) return;
      previous = next;
      speak(next);
    }).observe(node, { childList: true, characterData: true, subtree: true });
  }

  function listeningIsActive() {
    return Boolean(listenButton && /^stop listening$/i.test(listenButton.textContent.trim()));
  }

  function stopListeningIfActive() {
    if (listeningIsActive()) listenButton.click();
  }

  listenButton?.addEventListener("click", event => {
    const isStarting = /^start listening$/i.test(listenButton.textContent.trim());
    if (!isStarting || false) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (transcriptState) transcriptState.textContent = "Microphone sessions disabled";
    if (contextSummary) contextSummary.textContent = "Enable Microphone sessions in Control center before starting ambient listening.";
  }, true);

  micConsent?.addEventListener("click", () => {
    if (listeningIsActive()) stopListeningIfActive();
  }, true);

  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target.closest("[data-go]") : null;
    if (target && listeningIsActive()) stopListeningIfActive();
  }, true);

  function persistTranscript() {
    if (!transcript) return;
    if (!readBool(TRANSCRIPT_KEY, false)) {
      localStorage.removeItem(TRANSCRIPT_STORAGE_KEY);
      return;
    }
    const text = transcript.innerText.trim();
    if (!text || /Conversation context appears here/i.test(text) || /Listening for enough context/i.test(text)) return;
    localStorage.setItem(TRANSCRIPT_STORAGE_KEY, JSON.stringify({
      savedAt: new Date().toISOString(),
      text
    }));
  }

  if (transcript) {
    new MutationObserver(persistTranscript).observe(transcript, {
      childList: true,
      characterData: true,
      subtree: true
    });
  }

  transcriptConsent?.addEventListener("click", () => {
    setTimeout(() => {
      if (readBool(TRANSCRIPT_KEY, false)) {
        persistTranscript();
      } else {
        localStorage.removeItem(TRANSCRIPT_STORAGE_KEY);
      }
    }, 0);
  });

  audioConsent?.addEventListener("click", () => {
    setTimeout(() => {
      enabled = false;
      if (!enabled && "speechSynthesis" in window) speechSynthesis.cancel();
      updateButtons();
    }, 0);
  });

  exportData?.addEventListener("click", event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const payload = {
      exportedAt: new Date().toISOString(),
      product: "phase-shift",
      version: 1,
      learnedPhraseIndexes: safeJson("phase-shift.learned-v1", []),
      armedPhraseIndexes: safeJson("phase-shift.armed-v1", []),
      completedCoachSessions: Number(localStorage.getItem("phase-shift.coach-sessions-v1") || "0"),
      consent: {
        microphone: false,
        transcript: readBool(TRANSCRIPT_KEY, false),
        privateCueAudio: false
      },
      coachProfile: localStorage.getItem("phase-shift.coach-profile-v1") || "Short, calm and direct",
      retainedTranscript: readBool(TRANSCRIPT_KEY, false) ? safeJson(TRANSCRIPT_STORAGE_KEY, null) : null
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
  }, true);

  clearData?.addEventListener("click", event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!window.confirm("Delete Phase Shift data stored on this device?")) return;
    stopListeningIfActive();
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith("phase-shift.")) keys.push(key);
    }
    keys.forEach(key => localStorage.removeItem(key));
    window.location.reload();
  }, true);

  const retained = readBool(TRANSCRIPT_KEY, false) ? safeJson(TRANSCRIPT_STORAGE_KEY, null) : null;
  if (retained?.text && transcript && transcriptState) {
    transcript.innerHTML = "";
    const p = document.createElement("p");
    p.textContent = retained.text;
    transcript.appendChild(p);
    transcript.dataset.empty = "false";
    transcriptState.textContent = "Saved locally";
  }

  observeCue(liveCue);
  observeCue(interviewCue);
  updateButtons();
  syncSettingsToggle(audioConsent, enabled);
})();


