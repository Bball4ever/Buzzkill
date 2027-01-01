import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { think } from '../../src/bots/brain.js';
import { NET } from '../../src/config.js';
import { parseMessage, writeMessage } from '../../src/net/protocol.js';
import { Match } from '../../src/game/match.js';
import { GAME, PASS } from '../e2e/helpers.js';
import { pair, person, sentTypes, wire } from './online.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const wait = (ms = 200) => vi.advanceTimersByTime(ms);
const same = ({ host, friend }) => { expect(friend.table.match.toText()).toBe(host.table.match.toText()); expect(friend.table.match.hash).toBe(host.table.match.hash); };
const play = (p, moves) => { for (const m of moves) { const who = p.both.find(x => x.table.mine === p.host.table.match.turn); expect(who.table.play(m), m).toBe(true); wait(); } };
const say = (p, type, fields) => p.link.send(typeof type === 'string' && fields ? writeMessage(type, fields) : type);
const H = '0'.repeat(16);

it('a whole game goes through, and both sides agree at every move', () => {
  const p = pair();
  expect([p.host.table.mine, p.friend.table.mine, p.host.table.name, p.friend.table.name]).toEqual(['w', 'b', 'Finn', 'Hana']);
  for (const m of GAME) { play(p, [m]); same(p); }
  expect(p.host.table.ends).toEqual([{ winner: 'w', reason: 'queen' }]);
  expect(p.friend.table.ends).toEqual(p.host.table.ends);
  expect(sentTypes(p.host).concat(sentTypes(p.friend))).not.toContain('sync');
});
it('games with passes agree too, even when one side is much slower to draw them', () => {
  let passes = 0;
  for (const [slow, hostColor] of [[1500, 'w'], [0, 'b'], [2500, 'b'], [700, 'w']]) {
    const p = pair({ host: { slide: 10, setup: { expansions: '', hostColor } }, friend: { slide: slow } });
    const script = Match.fromText(PASS).history;
    for (let i = 0; i < 400 && !p.host.table.match.result(); i++) {
      for (const x of p.both) if (x.table.canMove) { const { match } = x.table; x.table.play(script[match.ply] ?? think(match, { seed: slow, nodes: 60 }).move); }
      wait(100 + (i % 7) * 60);
    }
    wait(20_000);
    same(p);
    passes += p.host.table.match.history.filter(m => m === 'pass').length;
    expect(sentTypes(p.host).concat(sentTypes(p.friend))).not.toContain('sync');
    expect(p.host.link.strikes + p.friend.link.strikes).toBe(0);
  }
  expect(passes).toBeGreaterThan(0);
});
it('ignores an illegal move, an out-of-turn move and junk, and the game goes on', () => {
  const p = pair();
  play(p, GAME.slice(0, 3)); // black (the friend) to move
  say(p.friend, 'move', { round: 1, n: 3, move: 'bA1@40,40', hash: H }); // illegal
  wait();
  expect(p.host.link.strikes).toBe(1);
  play(p, [GAME[3]]); // white to move
  for (const bad of [writeMessage('move', { round: 1, n: 4, move: GAME[4], hash: H }), writeMessage('move', { round: 1, n: 5, move: 'bA1@3,-1', hash: H }), writeMessage('move', { round: 2, n: 4, move: GAME[4], hash: H }), 'junk', '{}', writeMessage('setup', { expansions: '', hostColor: 'b', round: 1 }), new Uint8Array(4)]) say(p.friend, bad);
  say(p.friend, 'move', { round: 1, n: 3, move: GAME[3], hash: H }); // the last move again: harmless
  wait();
  expect(p.host.link.strikes).toBe(8);
  expect(p.host.table.match.history).toEqual(GAME.slice(0, 4));
  play(p, GAME.slice(4));
  same(p);
  expect(p.host.table.match.result().winner).toBe('w');
});
it('hangs up after 20 bad messages, or a flood of good ones', () => {
  const p = pair();
  for (let i = 0; i < NET.maxStrikes - 1; i++) say(p.friend, 'junk');
  wait();
  expect(p.host.table.match.result()).toBe(null);
  say(p.friend, 'junk');
  wait();
  expect(p.host.table.match.result()).toEqual({ winner: null, reason: 'lost' });
  expect(p.host.events).toEqual(['lost:junk']);
  expect(p.friend.table.match.result()).toEqual({ winner: null, reason: 'lost' }); // the other side sees the line drop
  for (const [type, fields] of [['ping', {}], ['sync', { round: 1, text: '1|MLP||', hash: new Match('MLP').hash, reply: false }], ['chat', { id: 1 }]]) {
    const q = pair();
    for (let i = 0; i < 300; i++) say(q.friend, type, fields);
    wait();
    expect(q.host.events, type).toEqual(['lost:junk']);
  }
});
it('different versions are told, and nobody starts', () => {
  const host = person(true), [a, b] = wire();
  host.session.knock(a);
  b.send('{"type":"hello","v":"0","name":"Old"}');
  wait();
  expect(host.events).toEqual(['version']);
  expect(host.table).toBe(null);
  const friend = person(false), [c, d] = wire(); // the host still has a seat free for a refreshed friend
  host.session.knock(c);
  friend.session.knock(d);
  wait();
  expect(host.table.name).toBe('Finn');
});
it('a third person is told the game is full, and the two players notice nothing', () => {
  const p = pair(), third = person(false, { name: 'Third' }), [a, b] = wire();
  p.host.session.knock(a);
  third.session.knock(b);
  wait();
  expect(third.events[0]).toBe('full');
  expect(third.table).toBe(null);
  play(p, GAME);
  same(p);
});
it('someone who never says hello does not hold the seat', () => {
  const host = person(true), links = Array.from({ length: NET.doors + 2 }, () => wire());
  for (const [a] of links) host.session.knock(a);
  expect(links.filter(([a]) => a.open).length).toBe(NET.doors);
  wait(NET.helloMs + 100);
  expect(links.filter(([a]) => a.open).length).toBe(0);
});
it('boards that drift apart go back to the part that matches', () => {
  const p = pair();
  play(p, GAME.slice(0, 5));
  // The friend's board goes wrong: it holds a different last move than the host's.
  const wrong = Match.fromText(`1|MLP|${GAME.slice(0, 4).join(';')};wS1@-1,0|`);
  p.friend.table.match = wrong;
  p.friend.session.table.match = wrong;
  p.friend.session.agreed = 4;
  expect(p.friend.table.play(GAME[5])).toBe(true);
  wait(1000);
  same(p);
  expect(p.host.table.match.history).toEqual(GAME.slice(0, 4));
  expect([p.host.table.replaced, p.friend.table.replaced]).toEqual([1, 1]);
  play(p, GAME.slice(4));
  same(p);
  expect(p.host.table.match.result().winner).toBe('w');
});
it('drift that shows up as an illegal move is mended too', () => {
  const p = pair();
  play(p, GAME.slice(0, 13));
  let wrong, illegal; // some other 13th move that allows a reply the host's board doesn't
  for (const m of Match.fromText(`1|MLP|${GAME.slice(0, 12).join(';')}|`).moves()) {
    wrong = Match.fromText(`1|MLP|${GAME.slice(0, 12).join(';')}|`);
    wrong.play(m);
    illegal = wrong.moves().find(x => !x.pass && !p.host.table.match.path(x));
    if (illegal) break;
  }
  p.friend.table.match = wrong;
  p.friend.session.table.match = wrong;
  p.friend.session.agreed = 12;
  expect(p.friend.table.play(illegal)).toBe(true);
  wait(1000);
  same(p);
  expect(p.host.table.match.history).toEqual(GAME.slice(0, 12));
});
it('a sync is no undo button', () => {
  const p = pair();
  play(p, GAME.slice(0, 11));
  say(p.friend, 'sync', { round: 1, text: `1|MLP|${GAME.slice(0, 2).join(';')}|`, hash: H, reply: false }); // "let's go back to move 2"
  wait(1000);
  expect(p.host.table.match.history).toEqual(GAME.slice(0, 11));
  expect(p.host.table.match.result()).toEqual({ winner: null, reason: 'broken' });
  const q = pair();
  play(q, GAME.slice(0, 4));
  for (let i = 0; i < 3; i++) say(q.friend, 'sync', { round: 1, text: q.host.table.match.toText(), hash: q.host.table.match.hash, reply: false }); // nothing was wrong
  wait(1000);
  expect(q.host.link.strikes).toBe(3);
  play(q, GAME.slice(4));
  same(q);
});
it('a friend who never answers a sync ends the game with no winner', () => {
  const p = pair();
  play(p, GAME.slice(0, 3));
  p.friend.session.close = () => {};
  p.friend.link.onMessage = null;
  say(p.friend, 'move', { round: 1, n: 3, move: GAME[3], hash: H }); // right move, wrong hash
  wait(NET.mendMs + 500);
  expect(p.host.table.match.result()).toEqual({ winner: null, reason: 'broken' });
});
it('resigning reaches the other side, and crossing messages settle the same way', () => {
  const ends = p => p.both.map(x => x.table.match.result());
  let p = pair();
  play(p, GAME.slice(0, 4));
  p.friend.table.resign();
  wait();
  expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'resign', by: 'b' }));
  p = pair(); // both at once
  play(p, GAME.slice(0, 4));
  p.friend.table.resign();
  p.host.table.resign();
  wait();
  expect(ends(p)).toEqual(Array(2).fill({ winner: 'b', reason: 'resign', by: 'w' }));
  p = pair(); // the friend resigns just as the winning move is on its way
  play(p, GAME.slice(0, -1));
  p.host.table.play(GAME.at(-1));
  p.friend.table.resign();
  wait(1000);
  expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'resign', by: 'b' }));
  p = pair(); // after the game it changes nothing
  play(p, GAME);
  say(p.friend, 'resign', { round: 1, n: GAME.length });
  wait();
  expect(ends(p)).toEqual(Array(2).fill({ winner: 'w', reason: 'queen' }));
});
it('a dropped line or a long silence ends the game; a pause does not', () => {
  const p = pair();
  play(p, GAME.slice(0, 4));
  p.friend.link.close();
  wait();
  expect(p.host.table.match.result()).toEqual({ winner: null, reason: 'lost' });
  const q = pair();
  wait(10 * 60_000); // both just thinking
  expect(q.host.table.match.result()).toBe(null);
  q.friend.link.send = () => {};
  wait(NET.silentMs - 10_000);
  expect(q.host.table.match.result()).toBe(null);
  wait(20_000);
  expect(q.host.table.match.result()).toEqual({ winner: null, reason: 'lost' });
});
it('a line that drops after the game leaves the result alone', () => {
  const p = pair();
  play(p, GAME);
  p.friend.link.close();
  wait();
  expect(p.host.table.match.result()).toEqual({ winner: 'w', reason: 'queen' });
});
it('random messages never throw and never change the board by themselves', () => {
  const p = pair(), types = ['hello', 'setup', 'move', 'resign', 'chat', 'sync', 'full', 'rematch', 'drawAnswer'];
  play(p, GAME.slice(0, 4));
  for (let i = 0; i < 15; i++) say(p.friend, JSON.stringify({ type: types[i % types.length], round: i % 3, n: i, id: -i, text: '1|MLP|x|', yes: 1, move: GAME[i], hash: H }));
  wait();
  expect(p.host.table.match.history).toEqual(GAME.slice(0, 4));
  expect(parseMessage(p.host.link.sent[0]).type).toBe('hello');
});
it('wrong hashes on a right board do not open a way back', () => {
  const p = pair();
  for (const m of GAME.slice(0, 12)) {
    if (p.host.table.match.turn === 'w') { play(p, [m]); continue; }
    const real = p.friend.link.send; // the friend's moves all carry a wrong hash
    p.friend.link.send = t => real(t.includes('"move"') ? t.replace(/"hash":"\w+"/, `"hash":"${H}"`) : t);
    play(p, [m]);
    p.friend.link.send = real;
  }
  expect(p.host.link.strikes).toBe(6); // one for each
  same(p);
  say(p.friend, 'sync', { round: 1, text: `1|MLP|${GAME[0]}|`, hash: H, reply: false });
  wait(1000);
  expect(p.host.table.match.history.length).toBe(12); // not rolled back
});
it('a sync that comes in after a resignation does not bring the game back', () => {
  for (const quitter of ['host', 'friend']) {
    const p = pair();
    play(p, GAME.slice(0, 5));
    p.friend.session.receive = () => {}; // the friend's answer is written by hand
    say(p.friend, 'move', { round: 1, n: 5, move: GAME[5], hash: H });
    wait(100);
    if (quitter === 'host') p.host.table.resign();
    else say(p.friend, 'resign', { round: 1, n: 6 });
    wait(100);
    const { ...end } = p.host.table.match.result();
    say(p.friend, 'sync', { round: 1, text: `1|MLP|${GAME.slice(0, 5).join(';')}|`, hash: H, reply: true });
    wait(NET.mendMs * 2);
    expect(p.host.table.match.result()).toEqual(end);
    expect(end.reason).toBe('resign');
    expect(p.host.table.replaced).toBe(0);
  }
});
it('a winning move that arrived before the line dropped still counts', () => {
  const p = pair({ host: { slide: 10, setup: { expansions: 'MLP', hostColor: 'b' } } });
  play(p, GAME.slice(0, 15));
  p.host.table.slide = 60_000; // a hidden tab: its own move never finishes sliding
  expect(p.host.table.play(GAME[15])).toBe(true);
  wait();
  expect(p.friend.table.play(GAME[16])).toBe(true);
  wait();
  p.friend.link.close();
  wait();
  expect(p.host.table.match.result()).toBe(null);
  wait(70_000);
  expect(p.host.table.match.result()).toEqual({ winner: 'w', reason: 'queen' });
  const q = pair(); // and with nothing waiting, it ends at once
  play(q, GAME.slice(0, 3));
  q.friend.link.close();
  wait();
  expect(q.host.table.match.result()).toEqual({ winner: null, reason: 'lost' });
});
it('a host that connects but never gets going is given up on', () => {
  for (const words of [[], Array(NET.maxStrikes).fill('junk'), [writeMessage('hello', { v: NET.version, name: 'x', key: 'B'.repeat(22) })]]) {
    const friend = person(false), [a, b] = wire();
    friend.session.knock(b);
    for (const w of words) a.send(w);
    const beat = setInterval(() => a.send(writeMessage('ping')), 1000);
    wait(NET.helloMs * 2 + 1000);
    clearInterval(beat);
    expect(friend.events).toEqual(['lost:gone']);
    expect(b.open).toBe(false);
  }
});
