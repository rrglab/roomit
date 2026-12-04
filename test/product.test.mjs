import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("product shell exposes the complete coach surface", async () => {
  const html = await readFile("index.html", "utf8");
  for (const screen of ["welcome", "home", "coach", "interview", "debrief", "learn", "sleep", "morning", "settings"]) {
    assert.match(html, new RegExp(`data-screen=\\"${screen}\\"`));
  }
});

test("ambient coach keeps secondary session detail collapsed", async () => {
  const html = await readFile("index.html", "utf8");
  assert.match(html, /<details class="coach-details">/);
  assert.match(html, /<summary>Session details<\/summary>/);
  assert.match(html, /id="listenButton" disabled>Live microphone unavailable<\/button>/);
  assert.match(html, /id="cueCard"/);
  assert.doesNotMatch(html, /bottom-actions stacked coach-actions/);
});

test("privacy controls are explicit and default to local-first behavior", async () => {
  const html = await readFile("index.html", "utf8");
  assert.match(html, /Microphone sessions/);
  assert.match(html, /Save transcripts/);
  assert.match(html, /Delete local data/);
  assert.match(html, /No account required/);
});

test("privacy controls govern runtime behavior, not only settings UI", async () => {
  const runtime = await readFile("ear-output.js", "utf8");
  assert.match(runtime, /phase-shift\.consent\.mic-v1/);
  assert.match(runtime, /phase-shift\.consent\.transcript-v1/);
  assert.match(runtime, /phase-shift\.consent\.audio-v1/);
  assert.match(runtime, /stopImmediatePropagation/);
  assert.match(runtime, /Microphone sessions disabled/);
  assert.match(runtime, /TRANSCRIPT_STORAGE_KEY/);
  assert.match(runtime, /retainedTranscript/);
  assert.match(runtime, /startsWith\("phase-shift\."\)/);
});

test("private cue audio is opt-in on new installs", async () => {
  const runtime = await readFile("ear-output.js", "utf8");
  assert.match(runtime, /localStorage\.setItem\(AUDIO_KEY, "false"\)/);
  assert.doesNotMatch(runtime, /speechSynthesis\.speak|SpeechSynthesisUtterance|roomit-advisor/);
});

test("deployment includes offline shell and security headers", async () => {
  const manifest = JSON.parse(await readFile("manifest.webmanifest", "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.match(await readFile("sw.js", "utf8"), /caches\.open/);
  assert.match(await readFile("_headers", "utf8"), /Content-Security-Policy/);
});

test("public practice edition does not capture microphones or invoke external advisers",async()=>{
 const app=await readFile("app.js","utf8");
 const output=await readFile("ear-output.js","utf8");
 assert.doesNotMatch(app,/getUserMedia|webkitSpeechRecognition|new SpeechRecognition|speechSynthesis\.speak/);
 assert.doesNotMatch(output,/roomit-advisor|fetch\(/);
});
