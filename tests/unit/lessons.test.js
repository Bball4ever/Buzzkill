// What How to Play and the tutorial say must be true of the real rules.
import { expect, it, vi } from 'vitest';
import { Match } from '../../src/game/match.js';
import { BUGS, LESSONS, RULES, SPOTS, THROWING } from '../../src/ui/lessons.js';

vi.mock('../../src/ui/icons.js', () => ({ bugIcon: () => null }));
const { marksFor } = await import('../../src/ui/howTo.js');
const cells = x => marksFor(x).map(m => m.cell).sort();
const bug = type => BUGS.find(b => b.type === type);

it('every position is a real game with White to move', () => {
  for (const [name, text] of Object.entries(SPOTS)) expect(Match.fromText(text)?.turn, name).toBe('w');
});
it('every bug is explained, and the pictures show what the words say', () => {
  expect(BUGS.map(b => b.type).sort().join('')).toBe('ABGLMPQS');
  // Counted by hand from each position.
  expect(cells(bug('Q'))).toEqual(['-2,1', '0,1']);
  expect(cells(bug('S'))).toEqual(['0,-2', '2,1']); // 3 steps one way, 3 the other
  expect(cells(bug('G'))).toEqual(['1,-2', '3,0']); // over the row of three, and over the queen
  expect(cells(bug('B'))).toEqual(['-1,0', '-2,1', '0,0', '0,1']); // two of them on top of bugs
  expect(cells(bug('A')).length).toBe(12); // all the way round
  expect(cells(bug('M'))).toEqual(['-1,-1', '-1,1', '1,-2', '3,0']); // the queen's steps and the grasshopper's jumps
  expect(cells(bug('P'))).toEqual(['-2,1', '0,1']);
  expect(cells(THROWING)).toEqual(['-1,2', '-2,2', '0,1']);
  expect(cells(RULES.find(r => r.spot === 'pinned'))).toEqual([]);
  const free = cells(RULES.find(r => r.spot === 'placing')); // beside White's bug only
  expect(free).toEqual(['-1,0', '-1,1', '0,-1']);
});
it('the ladybug lands 1 down from a walk over the top, never on a bug', () => {
  const taken = new Set(Match.fromText(SPOTS.ladybug).board().map(c => `${c.q},${c.r}`)), to = cells(bug('L'));
  expect(to.length).toBe(7);
  for (const c of to) expect(taken.has(c)).toBe(false);
});
it('every lesson can be done, and the only ones without a wrong answer are about placing', () => {
  for (const l of LESSONS) {
    const match = Match.fromText(SPOTS[l.spot]), good = [], bad = [];
    for (const move of match.moves()) {
      const after = Match.fromText(SPOTS[l.spot]);
      after.play(move);
      (l.goal?.(move, after) ? good : bad).push(move);
    }
    if (l.tap) expect(match.moves().some(m => m.id === l.tap && m.from), l.title).toBe(false); // nothing lights up, as promised
    else expect(good.length, l.title).toBeGreaterThan(0);
    if (bad.length) expect(l.miss, l.title).toBeTruthy();
    expect(l.done || l.spot === 'win', l.title).toBeTruthy();
  }
});
