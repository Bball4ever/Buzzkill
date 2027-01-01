import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { think } from '../../src/bots/brain.js';
import { Match } from '../../src/game/match.js';
import * as ref from '../../src/rules/reference.js';

const { win, stop } = JSON.parse(readFileSync('tests/fixtures/tactics.json', 'utf8'));
// The same position in the reference, which decides what the right answers are.
function replay(text) {
  const s = ref.newGame(text.split('|')[1]);
  for (const t of text.split('|')[2].split(';')) {
    const to = t.split(/[@>]/).at(-1), id = t.slice(0, t.search(/[@:]/));
    ref.play(s, t === 'pass' ? { pass: true } : ref.legalMoves(s).find(m => m.id === id && m.to === to));
  }
  return s;
}
const same = (a, b) => a.id === b.id && a.to === b.to;

describe('wins this turn when it can', () => {
  win.forEach(({ text, cause }, i) => it(`${i + 1}: ${cause}`, () => {
    const s = replay(text), me = ref.toMove(s), legal = ref.legalMoves(s);
    const wins = legal.filter(m => { ref.play(s, m); const r = ref.result(s); ref.undo(s); return r === me; });
    expect(wins.length).toBeGreaterThan(0);
    expect(wins.length).toBeLessThanOrEqual(legal.length * 0.1); // not something to hit by luck
    const { move } = think(Match.fromText(text), { nodes: 500 });
    expect(wins.some(m => same(m, move))).toBe(true);
  }));
});

describe('stops a loss next turn when it can', () => {
  stop.forEach(({ text, cause }, i) => it(`${i + 1}: ${cause}`, () => {
    const s = replay(text), foe = ref.toMove(s) === 'w' ? 'b' : 'w', legal = ref.legalMoves(s);
    const safe = legal.filter(m => {
      ref.play(s, m);
      let ok = ref.result(s) !== foe;
      if (ok && !ref.result(s)) for (const n of ref.legalMoves(s)) { ref.play(s, n); if (ref.result(s) === foe) ok = false; ref.undo(s); if (!ok) break; }
      ref.undo(s);
      return ok;
    });
    expect(safe.length).toBeGreaterThan(0);
    expect(safe.length).toBeLessThanOrEqual(legal.length * 0.25);
    for (const nodes of [1, 500, 3000]) expect(safe.some(m => same(m, think(Match.fromText(text), { nodes }).move))).toBe(true);
  }));
});
