import { expect, it } from 'vitest';
import * as ref from '../../src/rules/reference.js';
import { Engine } from '../../src/rules/engine.js';
import { rng } from '../rules/helpers.js';

it('the fast engine is at least 5 times faster on the same positions', () => {
  let slow = 0, fast = 0, turns = 0;
  for (let g = 0; g < 60; g++) { // the first 10 games only warm up
    const rand = rng(g + 500), s = ref.newGame('MLP'), e = new Engine('MLP');
    for (let i = 0; i < 200 && !e.result(); i++) {
      const t0 = performance.now();
      ref.legalMoves(s);
      const t1 = performance.now();
      const packed = e.legalMoves();
      const t2 = performance.now();
      if (g >= 10) { slow += t1 - t0; fast += t2 - t1; turns++; }
      const m = packed[Math.floor(rand() * packed.length)];
      ref.play(s, e.describe(m));
      e.play(m);
    }
  }
  process.stdout.write(`speed over ${turns} positions: ${(slow / fast).toFixed(1)}x\n`);
  expect(slow / fast).toBeGreaterThanOrEqual(5);
});
