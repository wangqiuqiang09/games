import { newProgress } from './progress.js';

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
    const data = JSON.parse(value);
    if (data?.version === 1 && data.records && typeof data.records === 'object')
      return data;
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
export function silence() {
  window.speechSynthesis?.cancel();
}
export function narrate(text, lang) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return false;
  silence();
  const voice = new SpeechSynthesisUtterance(text);
  voice.lang = lang;
  voice.rate = 0.85;
  window.speechSynthesis.speak(voice);
  return true;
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
  shield: ['sine', [880, 660, 880]],
  win: ['triangle', [523, 659, 784, 1046, 1318]],
};
export function combatTone(effect) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    audio ||= new Audio();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const [type, notes] = tones[effect];
    const oscillator = audio.createOscillator(),
      gain = audio.createGain();
    const start = audio.currentTime,
      end = start + notes.length * 0.1;
    oscillator.type = type;
    notes.forEach((note, i) =>
      oscillator.frequency.setValueAtTime(note, start + i * 0.1),
    );
    gain.gain.setValueAtTime(0.06, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(end);
  } catch {
    /* Some WebViews only enable audio after another user gesture. */
  }
}
