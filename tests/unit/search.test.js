import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { think } from '../../src/bots/brain.js';
import { evaluate } from '../../src/bots/evaluate.js';
import { Search, sift, WIN } from '../../src/bots/search.js';
import { BOT, BOTS } from '../../src/config.js';
import { Match } from '../../src/game/match.js';
import { Engine } from '../../src/rules/engine.js';
import { rng } from '../rules/helpers.js';

function randomMatch(seed, plies, expansions = 'MLP') {
  const m = new Match(expansions), r = rng(seed);
  while (!m.result() && m.ply < plies) { const ms = m.moves(); m.play(ms[Math.floor(r() * ms.length)]); }
  return m;
}
// The textbook version: no table, no shortcuts.
function plain(e, depth, ply = 0) {
  const r = e.result();
  if (r) return r === 'draw' ? 0 : (r === 'wb'[e.side] ? 1 : -1) * (WIN - ply);
  if (!depth) return evaluate(e, BOT.weights);
  let best = -Infinity;
  for (const m of e.legalMoves().slice()) { e.play(m); best = Math.max(best, -plain(e, depth - 1, ply + 1)); e.undo(); }
  return best;
}

it('finds the same score as a plain search', () => {
  const { stop, win } = JSON.parse(readFileSync('tests/fixtures/tactics.json', 'utf8'));
  const deep = Array.from({ length: 14 }, (_, i) => [randomMatch(i, 6 + i), 3]), wide = [...stop, ...win].map(x => [Match.fromText(x.text), 2]);
  let ends = 0;
  for (const [m, depth] of [...deep, ...wide]) {
    if (m.result()) continue;
    const { engine, seen } = m.forBot(), want = plain(engine, depth);
    const got = new Search(engine, { seen, maxDepth: depth, late: Infinity, alert: false }).run(engine.legalMoves().slice());
    expect(got.score).toBe(want);
    if (Math.abs(want) > WIN - 100) ends++;
  }
  expect(ends).toBeGreaterThan(5); // wins and losses are in there too
});

it('stopping anywhere leaves the position untouched and the move legal', () => {
  for (const nodes of [1, 2, 3, 7, 50, 51, 52, 333, 1000, 2500]) {
    const m = randomMatch(nodes, 30), { engine, seen } = m.forBot(), { hash, ply } = engine;
    const moves = sift(engine, engine.legalMoves().slice()).moves, out = new Search(engine, { seen, nodes }).run(moves);
    expect([engine.hash, engine.ply]).toEqual([hash, ply]);
    expect(moves).toContain(out.move);
    expect(engine.scratchHash()).toEqual([engine.ha, engine.hb]);
  }
});

it('stops when its time is up', () => {
  let t = 0;
  const { engine } = randomMatch(3, 30).forBot(), s = new Search(engine, { deadline: 100, now: () => (t += 10) });
  s.run(engine.legalMoves().slice());
  expect(t).toBe(100); // the clock is read every 256 positions, and the first late reading ends it
  expect(s.nodes).toBe(2560);
});

it('the same seed and budget always give the same move', () => {
  const m = randomMatch(5, 24), go = seed => think(m, { nodes: 800, seed }).move;
  expect(go(4)).toEqual(go(4));
  const starts = new Set(Array.from({ length: 30 }, (_, seed) => think(new Match('MLP'), { bot: BOTS.at(-1), nodes: 100, seed }).move.id));
  expect(starts.size).toBeGreaterThan(3); // but games don't all begin alike
});

it('scores are real numbers from the first turn on, and the same for both colours', () => {
  const swap = id => (id[0] === 'w' ? 'b' : 'w') + id.slice(1);
  for (let i = 0; i < 60; i++) {
    const { engine: e } = randomMatch(i, i).forBot(), score = evaluate(e, BOT.weights);
    expect(Number.isFinite(score)).toBe(true);
    const stacks = Object.fromEntries(e.board().map(c => [`${c.q},${c.r}`, c.stack.map(swap)]));
    expect(evaluate(Engine.load({ stacks, ply: e.ply + 1, expansions: 'MLP' }), BOT.weights)).toBe(score);
  }
});

it('scores a third visit to a position as a draw', () => {
  const m = new Match();
  for (const t of ['wS1@0,0', 'bS1@1,0', 'wQ@-1,0', 'bQ@2,0', 'wQ:-1,0>0,-1', 'bQ:2,0>1,1', 'wQ:0,-1>-1,0', 'bQ:1,1>2,0', 'wQ:-1,0>0,-1', 'bQ:2,0>1,1', 'wQ:0,-1>-1,0', 'bQ:1,1>2,0']) if (!m.play(t)) throw new Error(t);
  const { engine, seen } = m.forBot(), again = engine.legalMoves().find(x => { const d = engine.describe(x); return d.id === 'wQ' && d.to === '0,-1'; });
  const look = opts => { const x = new Search(engine, { maxDepth: 3, ...opts }); return [Math.abs(x.run([again, again]).score), x.nodes]; };
  const [score, nodes] = look({ seen }), [, without] = look({});
  expect(score).toBe(0);
  expect(nodes).toBeLessThan(10); // it looks no further: the game would be over
  expect(without).toBeGreaterThan(100);
});
