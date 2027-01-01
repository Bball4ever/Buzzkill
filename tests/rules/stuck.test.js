import { expect, it } from 'vitest';
import { Match } from '../../src/game/match.js';
import { rng } from './helpers.js';
import * as ref from '../../src/rules/reference.js';

const key = c => `${c.q},${c.r}`;
// One connected group once the bug on this space is gone?
function holds(board, cell) {
  const left = new Set(board.filter(c => key(c) !== cell || c.stack.length > 1).map(key)), todo = [[...left][0]];
  left.delete(todo[0]);
  for (const k of todo) {
    const [q, r] = k.split(',').map(Number);
    for (const [dq, dr] of ref.DIRS) { const n = `${q + dq},${r + dr}`; if (left.delete(n)) todo.push(n); }
  }
  return !left.size;
}

it('gives a true reason for every stuck bug, and none for the rest', () => {
  const seen = {};
  for (let g = 0; g < 60; g++) {
    const next = rng(g + 1), m = new Match('MLP');
    while (!m.result() && m.ply < 50) {
      const moves = m.moves(), board = m.board(), before = m.hash;
      for (const c of board) {
        const id = c.stack.at(-1), cell = key(c), why = m.why(cell);
        if (id[0] !== m.turn || moves.some(x => x.from === cell)) { expect(why).toBe(null); continue; }
        seen[why] = (seen[why] || 0) + 1;
        const down = m.hands()[m.turn].Q === 0, thrown = m.history.at(-1).startsWith(`${id}:`), whole = holds(board, cell);
        const expected = !down ? 'queen' : thrown ? 'thrown' : !whole ? 'group' : null;
        if (expected) expect(why).toBe(expected);
        else expect(['blocked', 'copycat']).toContain(why);
        if (why === 'copycat') expect(id[1]).toBe('M');
      }
      expect(m.hash).toBe(before);
      m.play(moves[Math.floor(next() * moves.length)]);
    }
  }
  expect(Object.keys(seen).sort()).toEqual(['blocked', 'copycat', 'group', 'queen', 'thrown']);
});

it('the last move, and the game before it', () => {
  const m = new Match('');
  expect([m.lastMove(), m.before('w'), m.why('0,0')]).toEqual([null, null, null]);
  for (const t of ['wA1@0,0', 'bA1@1,0', 'wQ@-1,0']) expect(m.play(t)).toBe(true);
  expect(m.lastMove()).toEqual({ id: 'wQ', from: null, to: '-1,0' });
  expect(m.before('w').history).toEqual(['wA1@0,0', 'bA1@1,0']);
  expect(m.before('b').history).toEqual(['wA1@0,0']);
  const stuck = Match.fromText('1||wB1@0,0;bB1@1,-1;wB2@-1,0;bQ@1,-2;wQ@-1,-1;bQ:1,-2>0,-1;wB1:0,0>1,-1|');
  expect(stuck.play('pass')).toBe(true);
  expect(stuck.lastMove()).toEqual({ id: 'wB1', from: '0,0', to: '1,-1' }); // a pass is not a move
  expect(stuck.before('b').history.at(-1)).toBe('wQ@-1,-1'); // nor is it one to take back
});
