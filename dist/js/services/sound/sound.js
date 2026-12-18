// مؤثرات صوتية مولّدة عبر WebAudio (بدون ملفات صوت خارجية)
import { Settings } from '../storage/local-storage.js';

let ctx = null;
let muted = !Settings.all().sound;
let volume = typeof Settings.all().volume === 'number' ? Settings.all().volume : 0.7;

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

function tone(freq, duration, type = 'sine', gain = 0.08, delay = 0) {
  const c = ensureCtx();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * volume), t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

function noise(duration = 0.18, gain = 0.05) {
  const c = ensureCtx();
  if (!c || muted) return;
  const buffer = c.createBuffer(1, Math.floor(c.sampleRate * duration), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = c.createBufferSource();
  const g = c.createGain();
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1200;
  g.gain.value = gain;
  src.buffer = buffer;
  src.connect(filter).connect(g).connect(c.destination);
  src.start();
}

export const Sound = {
  get muted() { return muted; },
  setMuted(value) {
    muted = !!value;
    Settings.set({ sound: !muted });
  },
  get volume() { return volume; },
  setVolume(value) {
    volume = Math.max(0, Math.min(1, Number(value) || 0));
    Settings.set({ volume });
  },
  // مدة الحركة حسب إعداد سرعة الحركة
  speedFactor() {
    const speed = Settings.all().animationSpeed;
    if (speed === 'fast') return 0.5;
    if (speed === 'slow') return 1.8;
    return 1;
  },
  unlock() {
    const c = ensureCtx();
    if (c && c.state === 'suspended') c.resume();
  },
  dice() { noise(0.22, 0.06); tone(220, 0.08, 'triangle', 0.05); tone(160, 0.1, 'triangle', 0.04, 0.09); },
  move() { tone(520, 0.06, 'square', 0.03); },
  card() { tone(440, 0.09, 'sine', 0.06); tone(660, 0.11, 'sine', 0.05, 0.08); },
  moneyIn() { tone(660, 0.08, 'sine', 0.07); tone(880, 0.12, 'sine', 0.06, 0.07); },
  moneyOut() { tone(320, 0.1, 'sawtooth', 0.05); tone(220, 0.14, 'sawtooth', 0.04, 0.08); },
  buy() { tone(523, 0.08, 'triangle', 0.07); tone(784, 0.1, 'triangle', 0.06, 0.08); tone(1046, 0.12, 'triangle', 0.05, 0.16); },
  build() { tone(300, 0.07, 'square', 0.05); tone(420, 0.09, 'square', 0.05, 0.07); },
  eliminated() { tone(300, 0.2, 'sawtooth', 0.07); tone(200, 0.3, 'sawtooth', 0.06, 0.18); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.07, i * 0.13)); },
  error() { tone(180, 0.16, 'square', 0.05); }
};
