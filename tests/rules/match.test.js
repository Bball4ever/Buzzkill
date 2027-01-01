import { describe, expect, it } from 'vitest';
import { Match } from '../../src/game/match.js';
import { parseGame, parseMove } from '../../src/rules/notation.js';
import { rng } from './helpers.js';

const OPEN = ['wS1@0,0', 'bS1@1,0', 'wQ@-1,0', 'bQ@2,0'];
const LOOP = ['wQ:-1,0>0,-1', 'bQ:2,0>1,1', 'wQ:0,-1>-1,0', 'bQ:1,1>2,0'];
const playAll = (m, moves) => moves.forEach(t => { if (!m.play(t)) throw new Error('illegal ' + t); });
const randomGame = (seed, cap = 400) => {
  const m = new Match('MLP'), rand = rng(seed);
  while (!m.result() && m.ply < cap) { const ms = m.moves(); m.play(ms[Math.floor(rand() * ms.length)]); }
  return m;
};

describe('repetition', () => {
  it('needs the same frozen bug too', () => {
    const m = new Match();
    playAll(m, [...OPEN, ...LOOP, ...LOOP]);
    // Turns 4, 8 and 12 share a board and a player to move, but at turn 4 nothing was frozen.
    expect(m.ply).toBe(12);
    expect(m.result()).toBe(null);
    // Turn 13 repeats turns 5 and 9 exactly.
    m.play(LOOP[0]);
    expect(m.result()).toEqual({ winner: null, reason: 'repetition' });
    expect(m.moves()).toEqual([]);
    expect(m.play(LOOP[1])).toBe(false);
  });
});

describe('match', () => {
  it('refuses illegal, junk and far-away-alias moves without changing anything', () => {
    const m = new Match('MLP'), before = m.toText();
    const junk = ['{"id":{"toString":1},"from":null,"to":"0,0"}', '{"id":"wA1","from":null,"to":{"toString":null}}', '{"id":["wA1"],"from":null,"to":["0,0"]}'].map(t => JSON.parse(t));
    for (const x of ['wQ@0,0', 'bA1@0,0', 'wA2@0,0', 'wA1@64,0', 'wA1@0,-64', 'pass', '', '<b>', null, undefined, 7, {}, { id: 'wA1' }, { pass: 1 }, ...junk]) expect(m.play(x)).toBe(false);
    expect(m.toText()).toBe(before);
    expect(m.play('wA1@0,0')).toBe(true);
  });
  it('resigning and agreed draws end the game once', () => {
    const m = new Match();
    expect(m.resign('x')).toBe(false);
    expect(m.resign('w')).toBe(true);
    expect(m.result()).toEqual({ winner: 'b', reason: 'resign', by: 'w' });
    expect(m.resign('b')).toBe(false);
    expect(m.agreeDraw()).toBe(false);
    expect(m.play('wA1@0,0')).toBe(false);
  });
  it('saves and reloads games however they ended', () => {
    const games = [], over = new Set();
    for (let i = 0; i < 25; i++) games.push(randomGame(i));
    const resigned = randomGame(99, 20), agreed = randomGame(98, 21), repeated = new Match();
    resigned.resign('b');
    agreed.agreeDraw();
    playAll(repeated, [...OPEN, ...LOOP, ...LOOP, LOOP[0]]);
    for (const m of [...games, resigned, agreed, repeated, new Match('P')]) {
      const back = Match.fromText(m.toText());
      expect([back.hash, back.result(), back.toText()]).toEqual([m.hash, m.result(), m.toText()]);
      over.add(m.result()?.reason);
    }
    for (const r of ['queen', 'resign', 'agreed', 'repetition']) expect(over.has(r)).toBe(true);
  });
  it('rejects broken saved games', () => {
    const over = [...OPEN, ...LOOP, ...LOOP, LOOP[0]].join(';');
    for (const t of [null, '', '1||', '2|||', '1|LM||', '1|MM||', '1|X||', '1|||lost', '1||wA1@64,0|', '1||wA1@0,0;|', '1||wQ@0,0|', `1||${over};${LOOP[1]}|`, `1||${over}|agreed`]) expect(Match.fromText(t)).toBe(null);
    expect(Match.fromText(`1||${over}|`)).not.toBe(null);
  });
  it('refuses expansion strings it could not reload', () => {
    for (const x of ['LM', 'PLM', 'X', 'MM']) expect(() => new Match(x)).toThrow();
  });
  it('reloading gives the same board', () => {
    const m = randomGame(7, 300);
    expect(Match.fromText(m.toText()).board()).toEqual(m.board());
  });
});

describe('move text', () => {
  it('parses only the exact form', () => {
    expect(parseMove('wA1@0,-3')).toEqual({ id: 'wA1', from: null, to: '0,-3' });
    expect(parseMove('bP:1,2>-3,4')).toEqual({ id: 'bP', from: '1,2', to: '-3,4' });
    for (const t of ['wA@0,0', 'wA4@0,0', 'wQ1@0,0', 'wB3@0,0', 'wA1@-0,0', 'wA1@01,0', 'wA1@1e3,0', 'wA1@99999,0', ' pass', 'wA1@0,0\n', 'wA1:0,0']) expect(parseMove(t)).toBe(null);
    expect(parseGame('1|MLP|pass|agreed')).toEqual({ expansions: 'MLP', moves: ['pass'], end: 'agreed' });
  });
});
