// Sounds made in code. Nothing plays before the first tap, because browsers don't allow it.
let ctx = null, isOn = () => true;
export function setupSound(enabled) {
  isOn = enabled;
  const wake = () => {
    try { ctx ??= new AudioContext(); ctx.resume?.(); } catch { /* no sound on this device */ }
  };
  for (const e of ['pointerup', 'keydown']) addEventListener(e, wake, { passive: true });
}
const played = []; // for tests
export const soundsPlayed = () => [...played];

// One soft note: pitch (Hz), start and length (s), loudness 0 to 1.
function note(pitch, at, length, loud, type = 'sine', slideTo = pitch) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(pitch, t);
  o.frequency.exponentialRampToValueAtTime(slideTo, t + length);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(loud, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + length);
}
// A short burst of hiss through a filter: wood on wood when brief and low, a whoosh when long.
function hiss(at, length, loud, pitch, slideTo = pitch) {
  const t = ctx.currentTime + at, n = Math.ceil(ctx.sampleRate * length), buffer = ctx.createBuffer(1, n, ctx.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buffer;
  f.type = 'bandpass';
  f.frequency.setValueAtTime(pitch, t);
  f.frequency.exponentialRampToValueAtTime(slideTo, t + length);
  g.gain.setValueAtTime(loud, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  s.connect(f).connect(g).connect(ctx.destination);
  s.start(t);
}
const clack = (at, pitch, loud = 0.5) => { hiss(at, 0.06, loud, pitch * 6); note(pitch, at, 0.09, loud * 0.5, 'triangle', pitch * 0.6); };
const SOUNDS = {
  clack: () => clack(0, 260),
  climb: () => { clack(0, 330, 0.35); clack(0.09, 420); },
  hop: () => { note(240, 0, 0.16, 0.16, 'sine', 620); clack(0.15, 260); },
  throw: () => { hiss(0, 0.28, 0.25, 500, 2200); clack(0.24, 220); },
  win: () => [523, 659, 784, 1047].forEach((p, i) => note(p, i * 0.13, i === 3 ? 0.7 : 0.22, 0.14, 'triangle')),
  lose: () => [392, 349, 294].forEach((p, i) => note(p, i * 0.2, i === 2 ? 0.7 : 0.28, 0.13, 'triangle')),
  turn: () => { note(660, 0, 0.25, 0.12); note(880, 0.12, 0.35, 0.12); },
};
export function sound(name) {
  if (!ctx || ctx.state !== 'running' || !isOn()) return;
  played.push(name);
  if (played.length > 50) played.shift();
  SOUNDS[name]();
}
