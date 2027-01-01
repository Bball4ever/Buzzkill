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
const SOUNDS = {
  turn: () => { note(660, 0, 0.25, 0.12); note(880, 0.12, 0.35, 0.12); },
};
export function sound(name) {
  if (!ctx || ctx.state !== 'running' || !isOn()) return;
  played.push(name);
  if (played.length > 50) played.shift();
  SOUNDS[name]();
}
