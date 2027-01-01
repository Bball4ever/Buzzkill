// Daily games: the link must carry a game exactly, and nothing in a link may cheat.
import { expect, it } from 'vitest';
import { DAILY } from '../../src/config.js';
import { compare, isLate, newId, readDaily, writeDaily } from '../../src/game/daily.js';
import { Match } from '../../src/game/match.js';
import { EXPANSIONS } from '../../src/rules/notation.js';

const DAY = 86_400_000, T = 1_800_000_000_000;
let seed = 7;
const random = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
function playOn(match, n) { for (let i = 0; i < n && !match.result(); i++) { const all = match.moves(); match.play(all[random(all.length)]); } return match; }
const game = (match, more = {}) => ({ id: 'abcdefghij', days: 3, at: T, names: { w: 'Hana', b: 'Finn 🐝' }, match, ...more });
const text = (moves, end = '') => Match.fromText(`1|MLP|${moves.join(';')}|${end}`);
const MOVES = ['wS1@0,0', 'bS1@1,0', 'wQ@-1,0', 'bQ@2,0'];
const through = g => readDaily(writeDaily(g));

it('carries any game exactly, passes included, in a short link', () => {
  for (let i = 0; i < 60; i++) {
    const match = playOn(new Match(EXPANSIONS[i % 8]), i * 2), g = game(match, { id: newId(), days: DAILY.days[i % 4].id });
    while (match.moves()[0]?.pass) match.play({ pass: true }); // a forced pass is played by itself
    const link = writeDaily(g), back = readDaily(link);
    expect(back.match.toText()).toBe(match.toText());
    expect(back.match.hash).toBe(match.hash);
    expect({ ...back, match: 0 }).toEqual({ ...g, match: 0 });
    expect(link.length).toBeLessThan(80 + match.ply * 2);
  }
  for (const end of ['resign:w', 'resign:b']) expect(through(game(text(MOVES, end))).match.result()).toEqual(text(MOVES, end).result());
});
it('a link that was cut, changed or made up gives nothing, and never throws', () => {
  const link = writeDaily(game(text(MOVES)));
  for (let i = 0; i < link.length; i++) {
    expect(readDaily(link.slice(0, i))).toBe(null);
    expect(readDaily(link.slice(0, i) + (link[i] === 'A' ? 'B' : 'A') + link.slice(i + 1))).toBe(null);
  }
  for (const bad of [undefined, null, 5, {}, '', '.', '........', '<img src=x>', 'x'.repeat(DAILY.maxLink + 1), `${link}x`]) expect(readDaily(bad)).toBe(null);
});
it('takes their next move, and nothing that rewrites ours', () => {
  const mine = game(text(MOVES.slice(0, 3))), next = game(text(MOVES)); // White is us, and it is Black's move
  expect(compare(next, mine, 'w')).toBe('new');
  expect(compare(mine, mine, 'w')).toBe('same');
  expect(compare(mine, next, 'w')).toBe('old');
  expect(compare(game(text(['wS1@0,0', 'bS1@1,0', 'wA1@-1,0', 'bQ@2,0'])), mine, 'w')).toBe('wrong'); // our last move swapped
  const more = playOn(text(MOVES), 1);
  expect(compare(game(more), mine, 'w')).toBe('wrong'); // a move of ours we never made
  expect(compare(game(text(MOVES), { days: 1 }), mine, 'w')).toBe('wrong');
  expect(compare(game(text(MOVES.slice(0, 3), 'resign:w')), mine, 'w')).toBe('wrong'); // we never resigned
  expect(compare(game(text(MOVES.slice(0, 3), 'resign:b')), mine, 'w')).toBe('new');
  expect(compare(game(text(MOVES.slice(0, 3))), game(text(MOVES.slice(0, 3), 'resign:b')), 'w')).toBe('same'); // over here already, and nothing new
});
it('time can be claimed only when it really ran out', () => {
  const ours = game(text(MOVES)), claim = at => { const g = game(text(MOVES), { at }); g.match.conclude({ reason: 'time', by: 'w' }); return through(g); }; // White's move
  expect(compare(claim(T + 3 * DAY + 5000), ours, 'w')).toBe('new');
  expect(compare(claim(T + 2 * DAY), ours, 'w')).toBe('wrong');
  expect(compare(claim(T + 9 * DAY), { ...ours, days: 0 }, 'w')).toBe('wrong');
  const other = game(text(MOVES), { at: T + 9 * DAY });
  other.match.conclude({ reason: 'time', by: 'b' });
  expect(compare(other, ours, 'w')).toBe('wrong'); // they can't be late on our turn
  expect(isLate(ours, T + 2 * DAY)).toBe(false);
  expect(isLate(ours, T + 4 * DAY)).toBe(true);
  expect(isLate({ ...ours, days: 0 }, T + 400 * DAY)).toBe(false);
  expect(isLate(game(new Match('MLP')), T + 400 * DAY)).toBe(false); // not before the first move
});
