// Dropped lines, refreshes, claims, draws, rematches and chat.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { think } from '../../src/bots/brain.js';
import { NET } from '../../src/config.js';
import { Match } from '../../src/game/match.js';
import { writeMessage } from '../../src/net/protocol.js';
import { load, unfinished } from '../../src/ui/saved.js';
import { GAME, PASS } from '../e2e/helpers.js';
import { cut, pair, person, refresh, relink, wire } from './online.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const wait = (ms = 200) => vi.advanceTimersByTime(ms);
const H = '0'.repeat(16);
const mover = p => p.both.find(x => x.table.mine === p.host.table.match.turn);
const play = (p, moves) => { for (const m of moves) { expect(mover(p).table.play(m), m).toBe(true); wait(); } };
const same = p => { expect(p.friend.table.match.toText()).toBe(p.host.table.match.toText()); expect(p.friend.table.match.hash).toBe(p.host.table.match.hash); };
const ends = p => p.both.map(x => x.table.match.result());
const say = (p, type, fields) => p.friend.link.send(writeMessage(type, fields));

const drops = {
  'line only': () => {},
  'host refreshes': p => refresh(p, 'host'),
  'friend refreshes': p => refresh(p, 'friend'),
  'both refresh': p => { refresh(p, 'host'); refresh(p, 'friend'); },
};
for (const [name, after] of Object.entries(drops)) {
  it(`${name}: a drop after any move, with the last message lost or not, picks up where it was`, () => {
    for (let at = 1; at <= GAME.length; at++) for (const when of ['lost', 'sliding', 'settled']) {
      const p = pair();
      play(p, GAME.slice(0, at - 1));
      mover(p).table.play(GAME[at - 1]);
      wait({ lost: 5, sliding: 25, settled: 300 }[when]); // 20 ms on the wire, then 50 ms of sliding
      cut(p);
      after(p);
      wait(500);
      relink(p);
      wait(1000);
      same(p);
      expect(p.host.table.match.history, `${at} ${when}`).toEqual(GAME.slice(0, at));
      play(p, GAME.slice(at));
      same(p);
      expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'queen' }));
      expect(p.host.link.strikes + p.friend.link.strikes).toBe(0);
    }
  });
}
it('drops in the middle of games with passes never leave the sides apart', () => {
  let passes = 0;
  for (let seed = 0; seed < 8; seed++) {
    const p = pair({ host: { slide: seed % 2 ? 10 : 900, setup: { expansions: '', hostColor: seed % 3 ? 'w' : 'b' } }, friend: { slide: seed % 2 ? 1200 : 30 } });
    const script = Match.fromText(PASS).history;
    for (let i = 0; i < 160 && !p.host.table.match.result(); i++) {
      for (const x of p.both) if (x.table.canMove) { const { match } = x.table; x.table.play(script[match.ply] ?? think(match, { seed, nodes: 40 }).move); }
      wait(90 + ((i * 7 + seed) % 11) * 70);
      if (i % 9 === seed) {
        cut(p);
        if (i % 2) refresh(p, i % 4 === 1 ? 'host' : 'friend', { slide: 200 });
        wait(300);
        relink(p);
      }
    }
    wait(20_000);
    same(p);
    passes += p.host.table.match.history.filter(m => m === 'pass').length;
    expect(p.host.link.strikes + p.friend.link.strikes).toBe(0);
  }
  expect(passes).toBeGreaterThan(5);
});
it('you can move while the friend is away', () => {
  const p = pair();
  play(p, GAME.slice(0, 4));
  cut(p);
  expect(p.host.table.play(GAME[4])).toBe(true);
  wait(5000);
  relink(p);
  wait();
  same(p);
  expect(p.friend.table.match.history).toEqual(GAME.slice(0, 5));
});
it('a resignation that got lost is said again, and crossing ones still settle the same way', () => {
  for (const after of Object.values(drops)) {
    let p = pair();
    play(p, GAME.slice(0, 4));
    p.friend.table.resign();
    cut(p);
    after(p);
    relink(p);
    wait(500);
    expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'resign', by: 'b' }));
    p = pair();
    play(p, GAME.slice(0, 4));
    cut(p);
    p.friend.table.resign();
    p.host.table.resign();
    after(p);
    relink(p);
    wait(500);
    expect(ends(p)).toEqual(Array(2).fill({ winner: 'b', reason: 'resign', by: 'w' }));
  }
});
it('reconnecting is no undo button, and made-up moves of ours are refused', () => {
  const back = (p, moves, why = 'resume') => say(p, 'sync', { round: 1, text: `1|MLP|${moves.join(';')}|`, hash: H, why, left: null });
  for (const refreshed of [false, true]) {
    const start = () => {
      const p = pair();
      play(p, GAME.slice(0, 12)); // the friend (black) moved last
      cut(p);
      if (refreshed) refresh(p, 'host');
      p.friend.session.table.control.freeze = () => {};
      p.friend.session.sendGame = () => {}; // this friend writes their own answers
      relink(p);
      wait(50);
      return p;
    };
    let p = start();
    back(p, GAME.slice(0, 4)); // "we only got this far"
    wait(300);
    expect(p.host.table.match.history.slice(0, 12)).toEqual(GAME.slice(0, 12));
    p = start();
    back(p, GAME.slice(0, 12));
    wait(100);
    back(p, GAME.slice(0, 4), 'mend'); // and the other kind of sync
    wait(300);
    expect(p.host.table.match.history).toEqual(GAME.slice(0, 12));
    p = start();
    back(p, GAME.slice(0, 13)); // a move for us that we never made
    wait(300);
    expect(p.host.table.match.history).toEqual(GAME.slice(0, 12));
    expect(p.host.table.match.result()).toEqual({ winner: null, reason: 'broken' });
  }
  const p = pair(); // a finished game can't be spoiled
  play(p, GAME);
  cut(p);
  p.friend.session.sendGame = () => {};
  relink(p);
  wait(50);
  back(p, [...GAME.slice(0, 5), 'bS1@3,0']);
  wait(300);
  expect(p.host.table.match.result()).toEqual({ winner: 'w', reason: 'queen' });
});
it('the win can be claimed after 3 minutes, not before, and both sides agree on it', () => {
  for (const after of Object.values(drops)) {
    const p = pair();
    play(p, GAME.slice(0, 4));
    cut(p);
    wait(NET.claimMs - 5000);
    p.host.session.claim();
    expect(p.host.table.match.result()).toBe(null);
    wait(6000);
    p.host.session.claim();
    expect(p.host.table.match.result()).toEqual({ winner: 'w', reason: 'left', by: 'b' });
    after(p);
    relink(p);
    wait(500);
    expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'left', by: 'b' }));
    cut(p); // once more changes nothing
    relink(p);
    wait(500);
    expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'left', by: 'b' }));
  }
});
it('when both claim, or the claim is false, nobody wins on either side', () => {
  const nobody = Array(2).fill({ winner: null, reason: 'lost' });
  let p = pair();
  play(p, GAME.slice(0, 4));
  cut(p);
  wait(NET.claimMs + 1000);
  for (const x of p.both) x.session.claim();
  relink(p);
  wait(500);
  expect(ends(p)).toEqual(nobody);
  p = pair();
  play(p, GAME.slice(0, 4));
  cut(p);
  wait(2000);
  p.friend.session.finish('left', 'left', 'w'); // after 2 seconds
  relink(p);
  wait(500);
  expect(ends(p)).toEqual(nobody);
});
it('draws: accepted, declined, and played on', () => {
  let p = pair();
  play(p, GAME.slice(0, 3)); // black to move, so White may offer
  expect(p.friend.session.offerDraw()).toBe(false); // not on your own turn
  expect(p.host.session.offerDraw()).toBe(true);
  expect(p.host.session.offerDraw()).toBe(false); // one at a time
  wait();
  expect(p.friend.events).toEqual(['offer']);
  p.friend.session.answerDraw(true);
  wait();
  expect(ends(p)).toEqual(Array(2).fill({ winner: null, reason: 'agreed' }));
  p = pair();
  play(p, GAME.slice(0, 3));
  p.host.session.offerDraw();
  wait();
  p.friend.session.answerDraw(false);
  wait();
  expect(p.host.events).toEqual(['declined']);
  play(p, GAME.slice(3, 5));
  expect(p.host.session.offerDraw()).toBe(false); // not again so soon
  p = pair();
  play(p, GAME.slice(0, 3));
  p.host.session.offerDraw();
  wait();
  play(p, [GAME[3]]); // moving is an answer too
  expect(p.friend.events).toEqual(['offer', 'offer gone']);
  expect(p.host.events).toEqual(['declined']);
  say(p, 'drawAnswer', { round: 1, n: 3, yes: true }); // changing their mind later does nothing
  play(p, GAME.slice(4));
  say(p, 'drawAnswer', { round: 1, n: 3, yes: true });
  wait();
  expect(p.host.table.match.result()).toEqual({ winner: 'w', reason: 'queen' });
});
it('a yes to a draw survives a drop, and crossing with a resignation settles one way', () => {
  for (const after of Object.values(drops)) {
    const p = pair();
    play(p, GAME.slice(0, 3));
    p.host.session.offerDraw();
    wait();
    p.friend.session.answerDraw(true);
    cut(p);
    after(p);
    relink(p);
    wait(500);
    expect(ends(p)).toEqual(Array(2).fill({ winner: null, reason: 'agreed' }));
  }
  const p = pair();
  play(p, GAME.slice(0, 3));
  p.host.session.offerDraw();
  wait();
  p.friend.session.answerDraw(true);
  p.host.table.resign();
  wait(500);
  expect(ends(p)).toEqual(Array(2).fill({ winner: null, reason: 'agreed' }));
});
it('two rematches: both must agree, colours swap, the score adds up, and nothing carries over', () => {
  const p = pair();
  play(p, GAME.slice(0, 3));
  p.host.session.offerDraw();
  wait();
  play(p, GAME.slice(3));
  p.host.session.rematch();
  wait();
  expect(p.friend.events.at(-1)).toBe('rematch');
  expect(p.host.session.round).toBe(1); // not until both want it
  p.friend.session.rematch();
  wait();
  expect([p.host.session.round, p.friend.session.round, p.host.table.mine, p.friend.table.mine]).toEqual([2, 2, 'b', 'w']);
  expect(p.host.table.match.toText()).toBe('1|MLP||');
  for (const x of p.both) for (const [k, v] of Object.entries({ mends: 0, resignedAt: null, offer: null, answered: null, nextOffer: 0, wish: false, over: null, theirOffer: null, theirWish: false, mending: null, resuming: null })) expect(x.session[k], k).toEqual(v);
  expect([p.host.session.total, p.friend.session.total]).toEqual([{ mine: 1, theirs: 0 }, { mine: 0, theirs: 1 }]);
  play(p, GAME); // now the friend is White, and wins
  same(p);
  expect(p.host.session.total).toEqual({ mine: 1, theirs: 1 });
  for (const x of p.both) x.session.rematch();
  wait();
  play(p, GAME.slice(0, 2));
  p.friend.table.resign();
  wait();
  same(p);
  expect([p.host.session.total, p.friend.session.total]).toEqual([{ mine: 2, theirs: 1 }, { mine: 1, theirs: 2 }]);
  p.friend.session.goodbye();
  wait();
  expect(p.host.events.at(-1)).toBe('left');
});
it('a drop anywhere in agreeing to a rematch still ends with both in the next round', () => {
  for (const after of Object.values(drops)) for (const ms of [0, 10, 25, 45, 65]) for (const first of ['host', 'friend']) {
    const p = pair(), second = first === 'host' ? 'friend' : 'host';
    play(p, GAME);
    p[first].session.rematch();
    wait(ms);
    p[second].session.rematch();
    wait(ms);
    cut(p);
    after(p);
    relink(p);
    wait(500);
    expect([p.host.session.round, p.friend.session.round], `${first} ${ms}`).toEqual([2, 2]);
    expect([p.host.table.mine, p.friend.table.mine]).toEqual(['b', 'w']);
    play(p, GAME);
    same(p);
    expect(p.host.session.total).toEqual({ mine: 1, theirs: 1 });
  }
});
it('a friend cannot start a new round alone', () => {
  const p = pair();
  play(p, GAME.slice(0, 5));
  for (const round of [1, 2, 3]) say(p, 'rematch', { round, yes: true });
  wait();
  expect(p.host.session.round).toBe(1);
  p.host.link.send(writeMessage('setup', { expansions: '', hostColor: 'b', round: 2, resume: false, time: 'none' }));
  wait();
  expect(p.friend.session.round).toBe(1);
  expect(p.friend.link.strikes).toBe(1);
});
it('chat comes through, and a flood of it does not', () => {
  const p = pair();
  p.friend.session.chat(3);
  wait();
  expect(p.host.events).toEqual(['chat:3']);
  for (let i = 0; i < 10; i++) p.friend.session.chat(i);
  wait(NET.chatGapMs);
  expect(p.host.events.length).toBe(1);
  p.friend.session.chat(13);
  wait();
  expect(p.host.events).toEqual(['chat:3', 'chat:13']);
});
it('a friend whose first try broke off gets the seat on the next one', () => {
  const p = pair();
  cut(p); // the host has started; suppose the friend never heard
  const key = p.friend.session.key;
  p.friend.session.close();
  expect(p.host.session.friend.key).toBe(key);
  p.friend = pair({ friend: { key } }).friend;
  p.friend.session.link.close();
  Object.assign(p.friend.session, { link: null, round: 0, friend: null, table: null });
  p.friend.table = null;
  p.both = [p.host, p.friend];
  relink(p);
  wait(500);
  play(p, GAME.slice(0, 3));
  same(p);
});
it('damaged or old saves count as nothing', () => {
  const code = 'Q'.repeat(22), name = `buzzkill.online.${code}.host`, p = pair();
  play(p, GAME.slice(0, 5));
  const good = JSON.parse(p.host.disk), store = new Map();
  vi.stubGlobal('localStorage', new Proxy({ getItem: k => store.get(k) ?? null, removeItem: k => store.delete(k) }, { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
  const read = x => { store.set(name, typeof x === 'string' ? x : JSON.stringify(x)); return load(code, true); };
  expect(read(good).match.history).toEqual(GAME.slice(0, 5));
  expect(unfinished().length).toBe(1);
  for (const bad of ['', '{', 'null', '[]', '7', { ...good, at: 0 }, { ...good, key: '<b>' }, { ...good, text: '1|MLP|wA1@9,9|' }, { ...good, friend: null }, { ...good, hostColor: 'x' }, { ...good, setup: null }, { ...good, end: { reason: 'queen', winner: 'w' } }, { ...good, host: false }]) {
    expect(read(bad), JSON.stringify(bad)).toBe(null);
    expect(unfinished()).toEqual([]);
    expect(store.size).toBe(0);
  }
  const odd = read({ ...good, score: { mine: 'x', theirs: -3 }, game: { mends: '9', over: '<b>', wish: 1, offer: {} }, friend: { ...good.friend, name: '\u202E'.repeat(50) } });
  expect([odd.score, odd.game.mends, odd.game.over, odd.game.wish, odd.game.offer, odd.friend.name]).toEqual([{ mine: 0, theirs: 0 }, 0, null, false, null, 'Friend']);
  vi.unstubAllGlobals();
});
it('messages lost while the line is still opening never keep a game from starting, or from picking up again', () => {
  // Nothing one side sends gets through for the first `ms`. Seen for real on a busy computer.
  const deaf = (link, ms) => { const { send } = link, until = Date.now() + ms; link.send = t => { if (Date.now() >= until) send(t); }; };
  for (const who of ['host', 'friend', 'both']) for (const ms of [1, 30, 1000, 4000]) {
    const mute = (a, b) => { if (who !== 'friend') deaf(a, ms); if (who !== 'host') deaf(b, ms); };
    const a = person(true), b = person(false), p = { host: a, friend: b, both: [a, b] };
    [a.link, b.link] = wire(20);
    mute(a.link, b.link);
    a.session.knock(a.link);
    b.session.knock(b.link);
    wait(7000);
    expect(b.table, `${who} ${ms}`).not.toBe(null);
    play(p, GAME.slice(0, 5));
    same(p);
    cut(p);
    [a.link, b.link] = wire(20);
    mute(a.link, b.link);
    a.session.knock(a.link);
    b.session.knock(b.link);
    wait(7000);
    play(p, GAME.slice(5));
    same(p);
    expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'queen' }));
    expect(a.link.strikes + b.link.strikes, `${who} ${ms}`).toBeLessThan(4);
  }
});
