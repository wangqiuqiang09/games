import { newProgress, restoreProgress } from './progress.js';

// The LAN preview uses browser services. The packaged entry supplies the same
// interface with native preferences, lifecycle events and Android's back key.
const key = 'bay-guardian.v1';
let host = {};
let writeQueue = Promise.resolve();
export function configureHost(services) {
  host = services;
}
export async function loadProgress() {
  try {
    const local = () => localStorage.getItem(key);
    const value = host.read ? ((await host.read(key)) ?? local()) : local();
    return restoreProgress(JSON.parse(value));
  } catch {
    /* A new profile starts on the first map. */
  }
  return newProgress();
}
export function saveProgress(data) {
  const value = JSON.stringify(data);
  if (!host.write) {
    try {
      localStorage.setItem(key, value);
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }
  // Each write captures its own snapshot. A slower write cannot roll progress back.
  writeQueue = writeQueue
    .then(() => host.write(key, value))
    .then(
      () => true,
      () => false,
    );
  return writeQueue;
}
let player, utterance, voiceTimer, narrationId = 0;
export function silence() {
  narrationId++;
  clearTimeout(voiceTimer);
  if (player) {
    player.onended = player.onerror = null;
    player.pause();
  }
  if (utterance) utterance.onstart = utterance.onend = utterance.onerror = null;
  utterance = null;
  window.speechSynthesis?.cancel();
}
export function narrate(text, lang, clip, unavailable, finished) {
  silence();
  const id = narrationId;
  const segments = Array.isArray(clip) ? clip : [{ text, clip }];
  let index = 0;
  function next() {
    if (id !== narrationId) return;
    const part = segments[index++];
    if (!part) { finished?.(); return; }
    const current = index;
    const live = () => id === narrationId && current === index;
    function playFile(url, failed) {
      player ||= new Audio();
      let handled = false;
      const once = fn => () => {
        if (handled || !live()) return;
        handled = true;
        player.onended = player.onerror = null;
        fn();
      };
      player.src = url;
      player.onended = once(next);
      const onError = once(failed);
      player.onerror = onError;
      player.play().catch(onError);
    }
    function systemVoice() {
      let handled = false;
      function fallback() {
        if (handled || !live()) return;
        handled = true;
        clearTimeout(voiceTimer);
        if (utterance) utterance.onstart = utterance.onend = utterance.onerror = null;
        utterance = null;
        if (part.fallback) {
          window.speechSynthesis?.cancel();
          playFile(part.fallback, unavailable);
        } else unavailable();
      }
      const engine = window.speechSynthesis;
      if (!engine || !window.SpeechSynthesisUtterance) { fallback(); return; }
      const voices = engine.getVoices?.() || [];
      const sameLanguage = v => v.lang.split(/[-_]/)[0].toLowerCase() === lang.split('-')[0].toLowerCase();
      const matches = voices.filter(sameLanguage);
      const exact = matches.filter(v => v.lang.replaceAll('_', '-').toLowerCase() === lang.toLowerCase());
      const candidates = exact.length ? exact : matches;
      const voice = candidates.find(v => v.localService && /natural|enhanced|premium|neural/i.test(v.name))
        || candidates.find(v => v.localService) || candidates[0];
      if (voices.length && !voice && part.fallback) { fallback(); return; }
      utterance = new SpeechSynthesisUtterance(part.text);
      utterance.lang = lang;
      if (voice) utterance.voice = voice;
      utterance.rate = part.rate ?? 0.85;
      if (part.pitch !== undefined) utterance.pitch = part.pitch;
      utterance.onstart = () => clearTimeout(voiceTimer);
      utterance.onend = () => {
        if (!live() || handled) return;
        handled = true;
        clearTimeout(voiceTimer);
        utterance = null;
        next();
      };
      utterance.onerror = fallback;
      if (part.fallback) voiceTimer = setTimeout(fallback, 3500);
      try { engine.speak(utterance); } catch { fallback(); }
    }
    if (part.recordedOnly) {
      const file = part.clip || part.fallback;
      if (file) playFile(file, unavailable);
      else unavailable();
    } else if (part.clip) playFile(part.clip, systemVoice);
    else systemVoice();
  }
  next();
}
export function connectControls({ back, activeChanged }) {
  let nativeActive = true,
    visible = !document.hidden,
    lastActive = true;
  const update = () => {
    const active = nativeActive && visible;
    if (lastActive !== active) {
      lastActive = active;
      activeChanged(active);
    }
  };
  document.addEventListener('visibilitychange', () => {
    visible = !document.hidden;
    update();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && back()) event.preventDefault();
  });
  host.onBack?.(back);
  host.onActive?.((active) => {
    nativeActive = active;
    update();
  });
  update();
}

let audio;
const tones = {
  transform: ['triangle', [280, 560, 1120]],
  beam: ['triangle', [320, 720, 1180]],
  star: ['sine', [659, 988, 1318]],
  shield: ['sine', [880, 660, 880]],
  win: ['triangle', [523, 659, 784, 1046, 1318]],
};
export function combatTone(effect) {
  if (tones[effect]) playNotes(...tones[effect], 0.06);
}
export function bookChime(step, earned) {
  const scale = [523, 587, 659, 784, 880];
  playNotes('sine', earned ? [659, 784, 988] : [scale[Math.max(0, Math.min(4, step - 1))]], 0.035);
}
function playNotes(type, notes, volume) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    audio ||= new Audio();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const oscillator = audio.createOscillator(),
      gain = audio.createGain();
    const start = audio.currentTime,
      end = start + notes.length * 0.1;
    oscillator.type = type;
    notes.forEach((note, i) =>
      oscillator.frequency.setValueAtTime(note, start + i * 0.1),
    );
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  } catch {
    /* Some WebViews only enable audio after another user gesture. */
  }
}
