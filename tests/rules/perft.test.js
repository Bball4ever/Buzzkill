import { describe, expect, it } from 'vitest';
import * as ref from '../../src/rules/reference.js';
import { Engine, perft } from '../../src/rules/engine.js';
import { PERFT, SETS } from './helpers.js';

describe('move counts, depth 1 to 4', () => {
  for (const x of SETS) {
    it(x || 'base', () => {
      const want = PERFT[x].slice(0, 4);
      expect([1, 2, 3, 4].map(d => perft(new Engine(x), d))).toEqual(want);
      expect([1, 2, 3, 4].map(d => ref.perft(ref.newGame(x), d))).toEqual(want);
    });
  }
});
