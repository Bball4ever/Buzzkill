import { expect, it } from 'vitest';
import { Match } from '../../src/game/match.js';
import { nearest, steer } from '../../src/ui/steer.js';
import { hexToWorld } from '../../src/view/hex.js';
import { GAME } from '../e2e/helpers.js';

const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const spot = turn => cell => { // seen from above, with the view turned
  const [q, r] = cell.split(',').map(Number), { x, z } = hexToWorld(q, r), c = Math.cos(turn), s = Math.sin(turn);
  return { cell, x: (x * c - z * s) * 60, y: -(x * s + z * c) * 50 };
};
it('the arrows can reach every space of every choice in a whole game, however the view is turned', () => {
  let checked = 0;
  for (let ply = 0; ply <= GAME.length - 1; ply++) {
    const match = Match.fromText(`1|MLP|${GAME.slice(0, ply).join(';')}|`), groups = new Map();
    for (const m of match.moves()) { const k = m.from ? m.id : 'hand'; groups.set(k, [...(groups.get(k) ?? []), m.to]); }
    groups.set('bugs', match.board().map(c => `${c.q},${c.r}`));
    for (const cells of groups.values()) for (const turn of [0, 0.3, 0.7, 1.3, 2.4, 4]) {
      const spots = [...new Set(cells)].map(spot(turn)), by = new Map(spots.map(s => [s.cell, s]));
      if (!spots.length) continue;
      const seen = new Set([nearest({ x: 0, y: 0 }, spots)]);
      for (const c of seen) for (const k of KEYS) { const n = steer(by.get(c), k, spots); if (n) seen.add(n); }
      expect(seen.size, `${ply} ${turn} ${cells}`).toBe(spots.length);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(300);
});
it('goes the way it is told', () => {
  const spots = ['0,0', '1,0', '-1,0', '0,1', '0,-1'].map(spot(0)), from = spots[0];
  expect(steer(from, 'ArrowRight', spots)).toBe('1,0');
  expect(steer(from, 'ArrowLeft', spots)).toBe('-1,0');
  expect(steer(from, 'ArrowDown', spots)).toBe('0,1');
  expect(steer(from, 'ArrowUp', spots)).toBe('0,-1');
  expect(steer(spots[1], 'ArrowRight', spots)).toBe(null);
});
