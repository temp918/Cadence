// Alarm sounds: gentle recordings from Wikimedia Commons (credits in assets/sounds/CREDITS.md
// and Settings) plus the original synthesized tones.
import { settings } from './store.js';

/** `every` = how often the sound repeats while an alarm keeps ringing (ms). */
export const SOUNDS = [
  { id: 'bowl', label: 'Singing bowl', group: 'gentle', file: 'singing-bowl.ogg', every: 19000,
    credit: { title: "Nepalese Full Moon singing bowl", by: "JAMBATI eu", license: "CC BY 4.0", url: "https://commons.wikimedia.org/wiki/File:Sound_recording_of_a_hand-forged_Nepalese_Full_Moon_singing_bowl_(346.3_Hz,_F4).wav" } },
  { id: 'humbowl', label: 'Humming bowl', group: 'gentle', file: 'humming-bowl.ogg', every: 15000,
    credit: { title: "Singing Bowl", by: "BambooBeast", license: "Public domain", url: "https://commons.wikimedia.org/wiki/File:SingingBowl1.ogg" } },
  { id: 'rin', label: 'Rin bell', group: 'gentle', file: 'rin-bell.ogg', every: 17000,
    credit: { title: "Japanese rin played as struck idiophone", by: "MichaelMaggs", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Japanese_rin_played_as_struck_idiophone.ogg" } },
  { id: 'windchimes', label: 'Wind chimes', group: 'gentle', file: 'wind-chimes.ogg', every: 18000,
    credit: { title: "Windglockenspiel (Koshi)", by: "Membeth", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Windglockenspiel.Koshi.ogg" } },
  { id: 'lightchimes', label: 'Light chimes', group: 'gentle', file: 'light-chimes.ogg', every: 8000,
    credit: { title: "Windchimes", by: "Esc861", license: "Public domain", url: "https://commons.wikimedia.org/wiki/File:Windchimes.ogg" } },
  { id: 'musicbox', label: 'Music box', group: 'gentle', file: 'music-box.ogg', every: 10000,
    credit: { title: "Music box notes 1", by: "Luisalvaz", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Music_box_notes_1.ogg" } },
  { id: 'chime', label: 'Chime', group: 'classic', every: 2600 },
  { id: 'bell', label: 'Bell', group: 'classic', every: 2600 },
  { id: 'digital', label: 'Digital', group: 'classic', every: 2600 },
];
export const soundInfo = (id) => SOUNDS.find((s) => s.id === id) || SOUNDS.find((s) => s.id === 'chime');
export const repeatEvery = (id = settings().sound) => soundInfo(id).every;

// ---------- recordings ----------
let current = null; // the HTMLAudioElement playing now
let fadeTimer = null;

/** Stop an audio element and drop its decoded media. */
function release(a) {
  a.pause();
  a.removeAttribute('src');
  a.load();
}

export function stopSound({ fade = 400 } = {}) {
  const a = current;
  current = null;
  clearInterval(fadeTimer);
  if (!a) return;
  if (!fade) { release(a); return; }
  const start = a.volume;
  const t0 = performance.now();
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / fade);
    a.volume = Math.max(0, start * (1 - k));
    if (k >= 1) { clearInterval(fadeTimer); release(a); }
  }, 30);
}
export const isPlaying = () => !!(current && !current.paused && !current.ended);

// ---------- synthesized tones ----------
let ctx = null;
let ctxCloseTimer = null;
/** The AudioContext lives only while tones play; an open one keeps an audio stream running. */
function audio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  clearTimeout(ctxCloseTimer);
  const ac = ctx;
  ctxCloseTimer = setTimeout(() => { if (ctx === ac) ctx = null; ac.close().catch(() => {}); }, 5000);
  return ctx;
}
function tone(ac, out, { freq, type = 'sine', start, dur, gain = 0.3, attack = 0.005 }) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(out);
  o.start(start);
  o.stop(start + dur + 0.05);
}
function synth(kind, volume) {
  const ac = audio();
  const out = ac.createGain();
  out.gain.value = volume;
  out.connect(ac.destination);
  const t = ac.currentTime + 0.02;
  if (kind === 'digital') {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3000;
    lp.connect(out);
    for (let i = 0; i < 4; i++) tone(ac, lp, { freq: 1760, type: 'square', start: t + i * 0.16, dur: 0.09, gain: 0.12 });
  } else if (kind === 'bell') {
    for (const [mult, g] of [[1, 0.35], [2.76, 0.12], [5.4, 0.06]]) tone(ac, out, { freq: 523.25 * mult, start: t, dur: 2.2, gain: g });
  } else {
    [1046.5, 1318.5, 1568].forEach((f, i) => {
      tone(ac, out, { freq: f, start: t + i * 0.16, dur: 1.1, gain: 0.26 });
      tone(ac, out, { freq: f * 2, start: t + i * 0.16, dur: 0.5, gain: 0.05 });
    });
  }
}

/** Play one round of a sound. Returns the sound id actually played (or null when silent). */
export function playSound(kind = settings().sound, volume = settings().volume) {
  if (kind === 'none' || volume <= 0) return null;
  const s = soundInfo(kind);
  volume = Math.min(1, Math.max(0, volume));
  if (!s.file) { synth(s.id, volume); return s.id; }
  stopSound({ fade: 0 });
  const a = new Audio(`../assets/sounds/${s.file}`);
  a.volume = volume;
  current = a;
  a.addEventListener('ended', () => { if (current === a) current = null; release(a); }, { once: true });
  a.play().catch(() => { if (current === a) current = null; });
  return s.id;
}
