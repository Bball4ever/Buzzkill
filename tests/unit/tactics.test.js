import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { think } from '../../src/bots/brain.js';
import { Search, sift, WIN } from '../../src/bots/search.js';
import { BOTS } from '../../src/config.js';
import { Match } from '../../src/game/match.js';
import * as ref from '../../src/rules/reference.js';
import { short } from '../rules/helpers.js';

const { win, stop, thrown } = JSON.parse(readFileSync('tests/fixtures/tactics.json', 'utf8'));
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
    for (const bot of BOTS) for (const seed of [1, 2, 3]) expect(wins.some(m => same(m, think(Match.fromText(text), { bot, seed, nodes: 500 }).move)), bot.name).toBe(true);
  }));
});

// The moves that don't lose by the other side's next turn, according to the reference.
function safeMoves(s) {
  const foe = ref.toMove(s) === 'w' ? 'b' : 'w';
  return ref.legalMoves(s).filter(m => {
    ref.play(s, m);
    let ok = ref.result(s) !== foe;
    if (ok && !ref.result(s)) for (const n of ref.legalMoves(s)) { ref.play(s, n); if (ref.result(s) === foe) ok = false; ref.undo(s); if (!ok) break; }
    ref.undo(s);
    return ok;
  });
}

describe('stops a loss next turn when it can', () => {
  stop.forEach(({ text, cause }, i) => it(`${i + 1}: ${cause}`, () => {
    const s = replay(text), legal = ref.legalMoves(s), safe = safeMoves(s);
    expect(safe.length).toBeGreaterThan(0);
    expect(safe.length).toBeLessThanOrEqual(legal.length * 0.25);
    for (const bot of BOTS) for (const nodes of [1, 500, 2000]) expect(safe.some(m => same(m, think(Match.fromText(text), { bot, seed: nodes, nodes }).move)), bot.name).toBe(true);
  }));
});

it('the safe list is exactly right, even when a queen could be thrown to her doom', () => {
  for (const { text } of [...thrown, ...stop]) {
    const s = replay(text), want = safeMoves(s).map(short).sort(), { engine, seen } = Match.fromText(text).forBot();
    expect(want.length).toBeLessThan(ref.legalMoves(s).length);
    expect(sift(engine, engine.legalMoves().slice(), seen).moves.map(m => short(engine.describe(m))).sort()).toEqual(want);
  }
});

it('out of time, it does not play a move it just proved lost while others are untried', () => {
  const { engine } = new Match('MLP').forBot(), moves = engine.legalMoves().slice();
  // Depth 1 likes the first move. Depth 2 finds it loses, then time runs out after `tried` moves.
  const run = tried => {
    const s = new Search(engine);
    let calls = 0;
    s.look = depth => {
      if (!depth) return calls++ ? 50 : -50;
      if (++calls > moves.length + tried) { s.stopped = true; return 0; }
      return WIN - 2; // good for the other side
    };
    return s.run(moves.slice()).move;
  };
  expect(run(0)).toBe(moves[0]); // nothing learned yet
  expect(run(1)).toBe(moves[1]);
  expect(run(3)).toBe(moves[3]);
});
