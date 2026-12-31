import { expect, it } from 'vitest';
import * as ref from '../../src/rules/reference.js';
import { Engine } from '../../src/rules/engine.js';
import { list, rng } from './helpers.js';

it('coordinates stay right after the group walks past the edge of the 64-cell grid', () => {
  const s = ref.newGame(), e = new Engine(), rand = rng(8);
  let far = 0;
  for (let i = 0; i < 1200 && far <= 70; i++) {
    const packed = e.legalMoves(), all = packed.map(m => e.describe(m));
    expect(list(all)).toEqual(list(ref.legalMoves(s)));
    // Mostly take the move that leaps furthest east (a little noise avoids gridlock); only place ants and queens.
    const x = m => Number(m.to.split(',')[0]);
    const score = m => (m.pass ? -1e9 : m.from === null ? (e.ply < 8 && 'QA'.includes(m.id[1]) ? 1e6 + (m.id[1] === 'Q' ? 1 : 0) : -1e6) : x(m) - Number(m.from.split(',')[0]) + rand() * 4);
    const scores = all.map(score), best = scores.indexOf(Math.max(...scores));
    ref.play(s, all[best]);
    e.play(packed[best]);
    if (!all[best].pass) far = Math.max(far, x(all[best]));
    if (e.result()) break;
  }
  expect(far).toBeGreaterThan(70);
});
