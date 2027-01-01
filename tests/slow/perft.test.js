import { describe, expect, it } from 'vitest';
import * as ref from '../../src/rules/reference.js';
import { Engine, perft } from '../../src/rules/engine.js';
import { PERFT, SETS } from '../rules/helpers.js';

describe('move counts, depth 5', () => {
  for (const x of SETS) {
    it(x || 'base', () => {
      expect(perft(new Engine(x), 5)).toBe(PERFT[x][4]);
      expect(ref.perft(ref.newGame(x), 5)).toBe(PERFT[x][4]);
    });
  }
});
