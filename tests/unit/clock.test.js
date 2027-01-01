// Clocks: on their own, and kept in step between two browsers.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CLOCK, NET } from '../../src/config.js';
import { Clock, clockText } from '../../src/game/clock.js';
import { writeMessage } from '../../src/net/protocol.js';
import { cut, pair, refresh, relink } from './online.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const wait = ms => vi.advanceTimersByTime(ms);
const TIMED = { host: { setup: { expansions: '', hostColor: 'w', time: '5' } } }; // 5 minutes, 5 seconds back per move
const MOVES = ['wS1@0,0', 'bS1@1,0', 'wQ@-1,0', 'bQ@2,0'];
function play(p, n) { // the first n moves, 1 second apart
  for (let i = 0; i < n; i++) { wait(1000); expect(p.both[i % 2].table.play(MOVES[i])).toBe(true); wait(100); }
}
const min = m => m * 60_000;

it('only the side to move loses time, and a move gives some back', () => {
  const c = new Clock({ minutes: 1, add: 5 });
  wait(5000);
  expect(c.snapshot()).toEqual({ w: 60_000, b: 60_000 });
  c.start('w');
  wait(10_000);
  expect(c.snapshot()).toEqual({ w: 50_000, b: 60_000 });
  c.hold(true);
  wait(10_000);
  c.hold(false);
  wait(1000);
  c.done('b'); // not theirs to press
  c.done('w');
  expect(c.snapshot()).toEqual({ w: 54_000, b: 60_000 });
  c.start('b');
  wait(20_000);
  c.refund('w', 5000);
  c.refund('b', 5000);
  expect(c.snapshot()).toEqual({ w: 54_000, b: 45_000 });
});
it('shows time the usual way', () => {
  expect([300_000, 61_000, 59_001, 10_000, 9_990, 500, 0, -5].map(clockText)).toEqual(['5:00', '1:01', '1:00', '0:10', '0:09.9', '0:00.5', '0:00', '0:00']);
});
it('both screens agree on both clocks', () => {
  const p = pair(TIMED);
  play(p, 2);
  wait(30_000);
  p.host.table.play(MOVES[2]);
  wait(200);
  const a = p.host.table.clock.snapshot(), b = p.friend.table.clock.snapshot();
  expect(Math.abs(a.w - b.w)).toBeLessThan(50);
  expect(Math.abs(a.b - b.b)).toBeLessThan(50);
  expect(a.w).toBeGreaterThan(min(5) - 26_000); // about 30 used, 5 back
  expect(a.w).toBeLessThan(min(5) - 24_000);
});
it('running out loses, on both screens, whoever it is', () => {
  for (const n of [2, 3]) {
    const p = pair(TIMED);
    play(p, n);
    wait(min(5) + 10_000);
    for (const x of p.both) expect(x.table.ends).toEqual([{ winner: n === 2 ? 'b' : 'w', reason: 'time', by: n === 2 ? 'w' : 'b' }]);
  }
});
it('a player who never admits it loses anyway, a little later', () => {
  const p = pair(TIMED);
  play(p, 2);
  clearInterval(p.host.table.ticker); // their page won't call time on itself
  wait(min(5) + CLOCK.graceMs + 2000);
  for (const x of p.both) expect(x.table.ends.at(-1)).toEqual({ winner: 'b', reason: 'time', by: 'w' });
});
it('nobody can say they have more time than we measured, or that our time is up when it is not', () => {
  const p = pair(TIMED);
  play(p, 2);
  wait(60_000);
  p.host.table.clock.set('w', min(50));
  p.host.table.play(MOVES[2]);
  wait(200);
  expect(p.friend.table.clock.read('w')).toBeLessThanOrEqual(min(4) + 5000 + CLOCK.lagMs + 200);
  p.host.link.send(writeMessage('over', { round: 1, reason: 'late' }));
  wait(100);
  expect(p.friend.table.ends).toEqual([{ winner: null, reason: 'lost' }]); // not a win for them
});
it('time stands still while the line is down, and a dead line is not held against anyone', () => {
  const p = pair(TIMED);
  play(p, 3);
  const before = p.host.table.clock.snapshot();
  cut(p);
  wait(100_000);
  for (const c of ['w', 'b']) expect(Math.abs(p.host.table.clock.read(c) - before[c])).toBeLessThan(100);
  relink(p);
  wait(500);
  for (const x of p.both) expect(Math.abs(x.table.clock.read('b') - before.b)).toBeLessThan(2000);
  expect(p.friend.table.play(MOVES[3])).toBe(true);
  // White's clock is nearly out when the line goes quiet without closing.
  wait(500);
  for (const x of p.both) x.table.clock.set('w', 20_000);
  p.host.link.onMessage = p.friend.link.onMessage = null;
  wait(NET.silentMs - 1000);
  expect(p.friend.table.ends).toEqual([]);
});
it('a refresh keeps the time', () => {
  const p = pair(TIMED);
  play(p, 3);
  wait(60_000);
  const before = p.host.table.clock.snapshot();
  refresh(p, 'host');
  relink(p);
  wait(500);
  const after = p.host.table.clock.snapshot();
  expect(Math.abs(after.w - before.w)).toBeLessThan(2000);
  expect(Math.abs(after.b - before.b)).toBeLessThan(NET.pingMs + 2000);
  expect(p.friend.table.play(MOVES[3])).toBe(true);
});
it('a rematch starts with full clocks', () => {
  const p = pair(TIMED);
  play(p, 2);
  wait(min(5) + 10_000);
  for (const x of p.both) x.session.rematch();
  wait(200);
  for (const x of p.both) expect(x.table.clock.snapshot()).toEqual({ w: min(5), b: min(5) });
  wait(min(6)); // and they wait for the first moves
  for (const x of p.both) expect(x.table.ends).toEqual([]);
});
