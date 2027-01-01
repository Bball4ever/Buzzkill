import { expect, it } from 'vitest';
import { Engine, isPlacement, isThrow, moveFrom, movePiece, moveTo, NEAR, PASS, TYPES, typeOf, cellOf } from '../../src/rules/engine.js';
import { pathOf } from '../../src/rules/paths.js';
import { rng } from './helpers.js';

const dirTo = (a, b) => { for (let i = 0; i < 6; i++) if (NEAR[a * 8 + i] === b) return i; return -1; };

// Does this route obey the movement rules of one bug type? Checked with the mover lifted.
function obeys(e, t, cells) {
  const n = cells.length - 1, dirs = cells.slice(1).map((c, i) => dirTo(cells[i], c));
  if (dirs.includes(-1)) return false;
  const steps = dirs.every((d, i) => e.canStep(cells[i], d)), h = cells.map(c => e.height[c]);
  switch (t) {
    case 'Q': case 'P': return n === 1 && steps && !h[1];
    case 'B': return n === 1 && steps;
    case 'S': return n === 3 && steps && h.slice(1).every(x => !x) && new Set(cells).size === 4;
    case 'A': return n >= 1 && steps && h.slice(1).every(x => !x) && new Set(cells).size === cells.length;
    case 'G': return n >= 2 && new Set(dirs).size === 1 && h.slice(1, -1).every(Boolean) && !h[n];
    case 'L': return n === 3 && steps && h[1] > 0 && h[2] > 0 && !h[3];
  }
  return false;
}
function check(e, m, seen) {
  const before = [e.hash, JSON.stringify(e.board())].join();
  const path = pathOf(e, m);
  expect([e.hash, JSON.stringify(e.board())].join()).toBe(before);
  if (m === PASS) return expect(path).toBe(null);
  const cells = path.cells.map(c => cellOf(c.q, c.r)), p = movePiece(m);
  seen[path.kind] = (seen[path.kind] || 0) + 1;
  if (cells.at(-1) !== moveTo(m)) throw new Error('wrong end');
  if (isPlacement(m)) return expect(cells.length).toBe(1);
  const from = moveFrom(m), powers = e.powers(p, from);
  if (cells[0] !== from) throw new Error('wrong start');
  if (isThrow(m)) {
    const by = e.top[cells[1]];
    expect([path.kind, cells.length, 'PM'.includes(TYPES[typeOf[by]])]).toEqual(['throw', 3, true]);
    expect([dirTo(cells[0], cells[1]) >= 0, dirTo(cells[1], cells[2]) >= 0, e.height[cells[2]]]).toEqual([true, true, 0]);
    return undefined;
  }
  e.lift(from);
  const ok = [...TYPES].some((t, i) => powers & (1 << i) && obeys(e, t, cells)), levels = cells.map(c => e.height[c]);
  e.put(p, from);
  if (!ok) throw new Error(`bad path ${path.kind} ${JSON.stringify(e.describe(m))} ${JSON.stringify(path)}`);
  expect(path.cells.map(c => c.level)).toEqual(levels);
  return undefined;
}

it('every legal move in random games has a route its bug could really take', () => {
  const seen = {};
  for (let g = 0; g < 25; g++) {
    const rand = rng(g + 40), e = new Engine('MLP');
    for (let i = 0; i < 120 && !e.result(); i++) {
      const ms = e.legalMoves().slice();
      for (const m of ms) check(e, m, seen);
      e.play(ms[Math.floor(rand() * ms.length)]);
    }
  }
  for (const k of ['place', 'walk', 'hop', 'climb', 'throw']) expect(seen[k]).toBeGreaterThan(100);
});

it('tall stacks, and mosquitoes that throw or sit on a stack', () => {
  const spots = [
    { '0,0': ['bA1', 'bB1', 'wB1', 'wM'], '1,0': ['bG1', 'wB2'], '2,0': ['wQ'], '3,0': ['bQ'] },
    { '0,0': ['wM'], '1,0': ['wP'], '0,1': ['bA1'], '1,1': ['wQ'], '2,0': ['bQ'] },
    { '0,0': ['wG1'], '1,0': ['wQ', 'bB1', 'wB1', 'bB2'], '2,0': ['bQ'] },
  ];
  for (const stacks of spots) {
    const e = Engine.load({ stacks, ply: 8, expansions: 'MLP' }), ms = e.legalMoves().slice();
    expect(ms.length).toBeGreaterThan(5);
    for (const m of ms) check(e, m, {});
  }
});
