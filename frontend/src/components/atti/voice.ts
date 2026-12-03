"use client";

import { useSyncExternalStore } from "react";
import { lineHash, type Line } from "@/lib/atti/lines";
import { useStore } from "@/lib/store";

/*
 * Atti's voice.
 *
 * 1. A recording in Atti's own voice, when one was made from exactly this text (see lines.ts).
 *    Recordings ship with the app: no request leaves the device to make speech.
 * 2. Otherwise the device's own speech engine, tuned a little brighter to sound like Atti.
 * 3. Otherwise silence: the words are always on screen as well.
 *
 * While Atti speaks, its mouth follows the real loudness of the recording (Web Audio analyser), or
 * a gentle talking rhythm for the device voice. The level is written straight to a CSS variable on
 * each registered mouth, so speaking never re-renders React.
 */

type Manifest = Record<string, { file: string; hash: string }>;

interface VoiceState {
  speaking: boolean;
  lineId: string | null;
}

let state: VoiceState = { speaking: false, lineId: null };
const listeners = new Set<() => void>();
const SERVER_STATE: VoiceState = { speaking: false, lineId: null };

function setState(next: VoiceState) {
  state = next;
  listeners.forEach((l) => l());
}

export function useVoice(): VoiceState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE,
  );
}

// ---- mouths ------------------------------------------------------------------------------------------

const mouths = new Set<HTMLElement>();

/** Lets an Atti's mouth follow the voice. Returns a function that stops it. */
export function registerMouth(el: HTMLElement): () => void {
  mouths.add(el);
  return () => {
    mouths.delete(el);
    el.style.removeProperty("--atti-mouth");
  };
}

function setMouth(level: number | null) {
  for (const el of mouths) {
    if (level === null) el.style.removeProperty("--atti-mouth");
    else el.style.setProperty("--atti-mouth", level.toFixed(2));
  }
}

// ---- recordings --------------------------------------------------------------------------------------

let manifest: Promise<Manifest> | null = null;
function loadManifest(): Promise<Manifest> {
  manifest ??= fetch("/atti/voice/manifest.json", { cache: "no-cache" })
    .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : {}))
    .catch(() => ({}));
  return manifest;
}

async function recordingFor(line: Line): Promise<string | null> {
  const m = await loadManifest();
  const entry = m[line.id];
  return entry && entry.hash === lineHash(line.text) ? `/atti/voice/${entry.file}` : null;
}

let audio: HTMLAudioElement | null = null;
let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let samples: Uint8Array<ArrayBuffer> | null = null;

function audioElement(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = "auto";
  try {
    // The analyser only reads the sound to move the mouth; the sound itself plays as normal.
    ctx = new AudioContext();
    const source = ctx.createMediaElementSource(audio);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    samples = new Uint8Array(new ArrayBuffer(analyser.fftSize));
    source.connect(analyser);
    analyser.connect(ctx.destination);
  } catch {
    ctx = null;
    analyser = null;
  }
  return audio;
}

// ---- the speaking loop ---------------------------------------------------------------------------------

let frame = 0;
let finish: (() => void) | null = null;

function animate(source: "audio" | "speech") {
  cancelAnimationFrame(frame);
  const t0 = performance.now();
  let smooth = 0;
  const tick = (t: number) => {
    let level: number;
    if (source === "audio" && analyser && samples && ctx?.state === "running") {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += (v - 128) ** 2;
      level = Math.min(1, Math.sqrt(sum / samples.length) / 28);
    } else {
      // A soft talking rhythm when the real loudness is not available.
      const s = (t - t0) / 1000;
      level = 0.35 + 0.3 * Math.abs(Math.sin(s * 9.5)) * (0.6 + 0.4 * Math.sin(s * 2.3));
    }
    smooth += (level - smooth) * 0.45;
    setMouth(0.35 + smooth * 1.6);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

function done() {
  cancelAnimationFrame(frame);
  setMouth(null);
  setState({ speaking: false, lineId: null });
  const f = finish;
  finish = null;
  f?.();
}

/** Stop speaking straight away. */
export function stopSpeaking() {
  if (audio) {
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  if (state.speaking || finish) done();
}

// ---- the device voice ----------------------------------------------------------------------------------

const PREFERRED = [/ava.*natural/i, /aria.*natural/i, /jenny.*natural/i, /natural/i, /google us english/i, /samantha/i, /google uk english female/i];

function deviceVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  for (const re of PREFERRED) {
    const v = voices.find((x) => re.test(x.name));
    if (v) return v;
  }
  return voices.find((v) => v.default) ?? voices[0] ?? null;
}

function speakWithDevice(text: string): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    const v = deviceVoice();
    if (v) u.voice = v;
    u.lang = v?.lang ?? "en-US";
    u.pitch = 1.25;
    u.rate = 1.02;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    synth.speak(u);
  });
}

// ---- public ----------------------------------------------------------------------------------------------

export function voiceOn(): boolean {
  return useStore.getState().settings.attiVoice;
}

/**
 * Say a line. Resolves when Atti has finished, was stopped, or has nothing to say it with.
 * Call it from a click or key press the first time: browsers only allow sound after one.
 */
export async function say(line: Line): Promise<void> {
  stopSpeaking();
  if (typeof window === "undefined" || !voiceOn()) return;
  setState({ speaking: true, lineId: line.id });
  const ended = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const src = await recordingFor(line);
  if (state.lineId !== line.id) return ended; // stopped or replaced while looking

  if (!src) {
    void fallback(line);
    return ended;
  }
  const el = audioElement();
  let fellBack = false;
  // Autoplay refused, or the file is missing or broken: use the device voice instead (once).
  const switchToDevice = () => {
    if (fellBack) return;
    fellBack = true;
    el.onerror = null;
    el.onended = null;
    void fallback(line);
  };
  el.onended = done;
  el.onerror = switchToDevice;
  el.src = src;
  try {
    if (ctx?.state === "suspended") await ctx.resume();
    await el.play();
    if (state.lineId === line.id && !fellBack) animate("audio");
  } catch {
    switchToDevice();
  }
  return ended;
}

async function fallback(line: Line) {
  if (state.lineId !== line.id) return;
  if (!("speechSynthesis" in window)) return done();
  animate("speech");
  await speakWithDevice(line.text);
  if (state.lineId === line.id) done();
}

/** Say any text (not from the script) with the device voice, e.g. "next up at 11:00 …". */
export function sayText(text: string): Promise<void> {
  return say({ id: `text:${lineHash(text)}`, text });
}
