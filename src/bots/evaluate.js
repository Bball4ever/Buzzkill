// How good is a position? Positive is good for the side to move. All weights come from config.js.
import { colorOf, NEAR, PIECES, typeOf } from '../rules/engine.js';

const P = 7;
const wrap = d => ((d + 32) & 63) - 32;
export function distance(a, b) {
  const dq = wrap((a & 63) - (b & 63)), dr = wrap((a >> 6) - (b >> 6));
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}
export function touching(a, b) {
  for (let i = a * 8, e = i + 6; i < e; i++) if (NEAR[i] === b) return true;
  return false;
}

export function evaluate(e, w) {
  const { cell, top } = e, queens = [cell[0], cell[14]], score = [0, 0];
  e.findPins();
  for (let p = 0; p < PIECES; p++) {
    const c = cell[p], side = colorOf[p], t = typeOf[p];
    if (c < 0) continue;
    const foe = queens[1 - side], own = queens[side];
    let s = 0;
    if (top[c] !== p) s -= w.covered[t];
    else {
      if (e.canStir(p, c)) s += w.mobile[t];
      if (c === foe) s += w.onQueen;
      if (t === P && own >= 0 && touching(c, own)) s += w.guard;
    }
    if (foe >= 0) {
      const d = distance(c, foe);
      if (d === 1) s += w.nearQueen[t];
      s -= w.chase[t] * d;
    }
    score[side] += s;
  }
  for (let side = 0; side < 2; side++) {
    for (let t = 0; t < 8; t++) score[side] += w.hand[t] * e.hands[side * 8 + t];
    const n = e.queenSides(side);
    if (n > 0) score[side] -= w.queenSides[n];
  }
  return score[e.ply & 1] - score[1 - (e.ply & 1)];
}
