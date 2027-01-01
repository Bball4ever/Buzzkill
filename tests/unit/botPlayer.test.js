import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BOTS } from '../../src/config.js';
import { Match } from '../../src/game/match.js';
import { botPlayer } from '../../src/players/bot.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

// A stand-in worker; `reply(message)` returns what to send back, or null to stay silent.
function setup(reply) {
  const workers = [], match = new Match('MLP'), played = [];
  const newWorker = () => {
    const w = { dead: false, terminate() { w.dead = true; }, postMessage(msg) { w.last = msg; const r = reply(msg); if (r) setTimeout(() => w.onmessage({ data: { id: msg.id, ...r } }), 50); } };
    workers.push(w);
    return w;
  };
  const bot = botPlayer(BOTS[0], { seed: 1, newWorker });
  bot.start('w', m => { const ok = match.play(m); if (ok) played.push(match.history.at(-1)); return ok; });
  return { bot, match, played, workers };
}
const wait = ms => vi.advanceTimersByTime(ms);

it('plays what the worker says, after a short pause', () => {
  const { bot, match, played } = setup(() => ({ move: 'wG1@0,0', ms: 50 }));
  bot.turn(match);
  wait(100);
  expect(played).toEqual([]);
  wait(400);
  expect(played).toEqual(['wG1@0,0']);
});
it.each([
  ['breaks', () => ({ error: 'oops' }), 100],
  ['sends an illegal move', () => ({ move: 'wQ@0,0' }), 600],
  ['never answers', () => null, BOTS[0].thinkMs + 2100],
])('still moves when the worker %s', (_, reply, ms) => {
  const { bot, match, played, workers } = setup(reply);
  bot.turn(match);
  wait(ms);
  expect(played.length).toBe(1);
  expect(workers[0].dead).toBe(true);
});
it.each(['stop', 'ended'])('%s ends the worker and any move on its way', how => {
  for (const at of [10, 200]) { // while thinking, and while pausing before the move
    const { bot, match, played, workers } = setup(() => ({ move: 'wG1@0,0' }));
    bot.turn(match);
    wait(at);
    bot[how]();
    wait(10000);
    expect(played).toEqual([]);
    expect(workers[0].dead).toBe(true);
  }
});
