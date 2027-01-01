// A chess clock: each side has its own time, and only the side to move is losing any. Knows nothing about the game.
export class Clock {
  constructor({ minutes, add }, left = null, now = Date.now) {
    this.now = now;
    this.add = add * 1000;
    this.left = left ? { ...left } : { w: minutes * 60_000, b: minutes * 60_000 };
    this.running = null; // whose time is going
    this.held = false; // stopped for both, such as while a friend is disconnected
    this.since = now();
  }
  read(color) { return this.left[color] - (this.running === color && !this.held ? Math.max(0, this.now() - this.since) : 0); }
  #settle() {
    if (this.running) this.left[this.running] = this.read(this.running);
    this.since = this.now();
  }
  start(color) { this.#settle(); this.running = color; }
  stop() { this.#settle(); this.running = null; }
  hold(on) { this.#settle(); this.held = on; }
  done(color) { // they moved: their time stops, and they get a few seconds back
    if (this.running !== color) return;
    this.stop();
    this.left[color] = Math.max(0, this.left[color]) + this.add;
  }
  set(color, ms) { this.#settle(); this.left[color] = ms; }
  refund(color, ms) { if (this.running === color && !this.held) this.set(color, this.read(color) + Math.min(ms, this.now() - this.since)); }
  snapshot() { return { w: Math.round(this.read('w')), b: Math.round(this.read('b')) }; }
}
export function clockText(ms) { // 9:05, and tenths for the last ten seconds
  if (ms <= 0) return '0:00';
  if (ms < 10_000) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`;
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
