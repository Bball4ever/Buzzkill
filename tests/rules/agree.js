import { expect } from 'vitest';
import * as ref from '../../src/rules/reference.js';
import { Engine, isThrow } from '../../src/rules/engine.js';
import { list, rng, short } from './helpers.js';

// Plays seeded random games in both engines and compares them every turn.
export function agree(first, count) {
  let turns = 0, throws = 0;
  for (let g = first; g < first + count; g++) {
    const rand = rng(g + 1), s = ref.newGame('MLP'), e = new Engine('MLP'), start = e.hash;
    for (let i = 0; i < 200; i++, turns++) {
      const a = ref.legalMoves(s), packed = e.legalMoves(), b = packed.map(m => e.describe(m));
      if (list(a).join() !== list(b).join()) throw new Error(`game ${g} turn ${i}: ${list(a)} / ${list(b)}`);
      if (e.scratchHash().join() !== [e.ha, e.hb].join()) throw new Error(`hash drifted in game ${g} turn ${i}`);
      // `by` depends on the reference's Map order when a bug could also walk there, so check it by meaning.
      const byText = new Map(packed.map((m, j) => [short(b[j]), m]));
      for (const m of a) {
        const mine = byText.get(short(m));
        if (m.by) {
          throws++;
          if (!e.throwersFor(mine).some(k => e.text(k) === m.by)) throw new Error(`unknown thrower ${JSON.stringify(m)}`);
        } else if (!m.pass && isThrow(mine)) throw new Error(`should be a normal move ${JSON.stringify(m)}`);
      }
      if (ref.result(s) !== e.result()) throw new Error('results differ');
      if (!b.length) break;
      const j = Math.floor(rand() * b.length);
      ref.play(s, b[j]);
      e.play(packed[j]);
    }
    while (e.ply) e.undo();
    expect(e.hash).toBe(start);
    expect(e.board()).toEqual([]);
    expect(list(e.legalMoves().map(m => e.describe(m)))).toEqual(list(ref.legalMoves(ref.newGame('MLP'))));
  }
  expect(turns).toBeGreaterThan(count * 100);
  expect(throws).toBeGreaterThan(count * 5);
}
