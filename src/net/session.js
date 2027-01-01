// The talk between two players: who is allowed in, whose move it is, and what to do when something doesn't add up.
// Knows nothing about how messages travel. A link is { send(text), close(), onMessage, onClose }.
import { NET } from '../config.js';
import { Match } from '../game/match.js';
import { gameText, parseGame } from '../rules/notation.js';
import { cleanName, parseMessage, writeMessage } from './protocol.js';

const other = c => (c === 'w' ? 'b' : 'w');

export class Session {
  // on: { start({ expansions, mine, name, round }), full(), version(), lost(why) }. why: 'gone' | 'junk'
  constructor({ host, name, key, setup = null, on }) {
    Object.assign(this, { host, name, key, setup, on });
    this.doors = new Set(); // links that haven't said a proper hello yet
    this.link = null;
    this.friend = null; // { name, key }
    this.round = 0;
    this.table = null; // the remote player in the game on screen, see players/remote.js
    this.closed = false;
  }

  // --- getting in ---
  knock(link) {
    if (this.closed || this.doors.size >= NET.doors) return link.close();
    this.doors.add(link);
    Object.assign(link, { strikes: 0, tokens: NET.rate.burst, filled: Date.now() });
    link.timer = setTimeout(() => this.giveUp(link), NET.helloMs);
    link.onMessage = raw => this.receive(link, raw);
    link.onClose = () => this.gone(link);
    link.send(writeMessage('hello', { v: NET.version, name: this.name, key: this.key }));
  }
  leaveDoor(link, close) {
    clearTimeout(link.timer);
    this.doors.delete(link);
    if (close) link.close();
  }
  giveUp(link) { // nothing sensible came through this door
    this.leaveDoor(link, true);
    if (!this.host) this.on.lost?.('gone');
  }
  atDoor(link, m) {
    if (m.type !== 'hello') return this.strike(link);
    if (m.other) { this.leaveDoor(link, true); return this.on.version?.(); }
    if (this.friend && this.friend.key !== m.key) { // someone else holds the seat
      if (this.host) link.send(writeMessage('full'));
      return this.leaveDoor(link, true);
    }
    this.leaveDoor(link, false);
    const old = this.link;
    this.link = link;
    old?.close();
    this.friend = { name: cleanName(m.name), key: m.key };
    clearInterval(this.pinger);
    this.heard = Date.now();
    this.pinger = setInterval(() => {
      if (Date.now() - this.heard > NET.silentMs) return this.drop('gone');
      this.send('ping');
    }, NET.pingMs);
    if (this.round) return;
    if (this.host) this.begin({ ...this.setup, round: 1 });
    else link.timer = setTimeout(() => this.drop('gone'), NET.helloMs); // said hello, but never set up a game
  }
  begin({ expansions, hostColor, round }) {
    this.round = round;
    clearTimeout(this.link.timer);
    if (this.host) this.send('setup', { expansions, hostColor, round });
    this.on.start?.({ expansions, mine: this.host ? hostColor : other(hostColor), name: this.friend.name, round });
  }

  // --- messages ---
  send(type, fields) { this.link?.send(writeMessage(type, fields)); }
  receive(link, raw) {
    if (this.closed || (link !== this.link && !this.doors.has(link))) return;
    const now = Date.now();
    link.tokens = Math.min(NET.rate.burst, link.tokens + ((now - link.filled) / 1000) * NET.rate.perSecond);
    link.filled = now;
    if (link.tokens < 1) return this.strike(link);
    link.tokens--;
    const m = parseMessage(raw);
    if (!m) return this.strike(link);
    if (m.type === 'full' && !this.host && !this.round) { this.close(); return this.on.full?.(); }
    if (link !== this.link) return this.atDoor(link, m);
    this.heard = now;
    const handler = { setup: 'onSetup', move: 'onMove', resign: 'onResign', sync: 'onSync' }[m.type];
    if (handler) this[handler](m);
    else if (m.type === 'hello' || m.type === 'full') this.strike(link); // too late for those
  }
  strike(link = this.link) {
    if (!link || ++link.strikes < NET.maxStrikes) return;
    if (link === this.link) this.drop('junk');
    else this.giveUp(link);
  }
  onSetup(m) {
    if (this.host || this.round) return this.strike();
    this.begin(m);
  }

  // --- a game ---
  seat(table) { // the remote player sits down: { match, color, submit, control }
    Object.assign(this, { table, waiting: false, queue: [], agreed: 0, mends: 0, mending: null, resignedAt: null });
  }
  unseat(table) {
    if (this.table !== table) return;
    this.stopMending();
    this.table = null;
  }
  // Which move number may come from them now? null when it is our turn.
  get expected() {
    const { match, color } = this.table;
    if (this.queue.length) return this.queue.at(-1).n + 2; // they moved, we had to pass, they moved again
    if (match.turn === color) return match.ply;
    return match.moves()[0]?.pass ? match.ply + 1 : null; // our pass is still on its way
  }
  onMove(m) {
    const t = this.table;
    if (m.round > this.round) return this.strike();
    if (!t || m.round < this.round || t.match.result() || this.mending) return; // late, no harm done
    if (m.n !== this.expected || this.queue.length >= NET.queue) {
      if (t.match.history[m.n] !== m.move) this.strike(); // the same move twice is harmless
      return;
    }
    this.queue.push(m);
    this.pump();
  }
  theirTurn() { this.waiting = true; this.pump(); }
  pump() {
    if (!this.queue.length) return this.settle();
    if (!this.waiting || this.mending) return;
    const { move, hash, n } = this.queue.shift(), { match, submit } = this.table;
    if (n !== match.ply || !submit(move)) { // illegal here. Cheating, or our boards differ
      this.queue = [];
      this.strike();
      return this.link ? this.mend() : this.settle();
    }
    this.waiting = false;
    if (match.hash === hash) this.agreed = match.ply; // vouches for everything before it too
    else {
      this.strike();
      if (this.link) this.mend();
    }
    this.settle();
  }
  // The line is gone. Moves that already reached us still count (a hidden tab may not have drawn them yet), then it's over.
  settle() { if (!this.link && !this.queue.length) this.table?.control.end('lost'); }
  ourMove(move, match) {
    this.send('move', { round: this.round, n: match.ply - 1, move, hash: match.hash });
  }
  ended(end, match) {
    this.stopMending(); // or a late sync would bring the game back to life
    this.queue = [];
    if (end.reason !== 'resign' || end.by === this.table.color) return;
    this.resignedAt = match.ply;
    this.send('resign', { round: this.round, n: match.ply });
  }
  // Messages can cross. Both sides settle it the same way: the earliest resignation counts, White's on a tie,
  // and it beats anything played after it.
  onResign(m) {
    const t = this.table;
    if (m.round > this.round) return this.strike();
    if (!t || m.round < this.round) return;
    const end = t.match.result();
    if (end?.reason === 'resign') {
      if (end.by === t.color || m.n > this.resignedAt || (m.n === this.resignedAt && t.color === 'b')) return;
    } else if (end && (m.n >= t.match.ply || ['lost', 'broken'].includes(end.reason))) return;
    t.control.resign(t.color);
  }

  // --- boards that differ: both send their whole game, and both go back to the part that matches ---
  sendGame(reply) {
    const { match } = this.table;
    this.send('sync', { round: this.round, text: gameText(match.expansions, match.history), hash: match.hash, reply });
  }
  mend(reply = false) {
    const { match, control } = this.table;
    this.queue = [];
    this.mending = { moves: [...match.history], hash: match.hash, timer: setTimeout(() => this.broken(), NET.mendMs) };
    control.freeze(true);
    this.sendGame(reply);
  }
  onSync(m) {
    const t = this.table;
    if (!t || m.round !== this.round) return this.strike();
    if (t.match.result()) return;
    const theirs = parseGame(m.text), same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    if (!this.mending) {
      if (m.reply) return this.strike(); // we never asked
      if (m.hash === t.match.hash && same(theirs.moves, t.match.history)) { // nothing is wrong here: say so
        this.sendGame(true);
        return this.strike();
      }
      this.mend(true);
    }
    const { moves, hash } = this.mending;
    this.stopMending();
    if (same(theirs.moves, moves)) {
      if (m.hash !== hash) return this.broken(); // same moves, different boards: can't be fixed
      this.agreed = Math.max(this.agreed, moves.length); // now both have vouched for all of it
      return t.control.freeze(false);
    }
    let n = 0;
    while (n < moves.length && moves[n] === theirs.moves[n]) n++;
    // Never further back than the last move both sides vouched for, or a bad sync would be an undo button.
    if (n < this.agreed || ++this.mends > NET.mends || theirs.expansions !== t.match.expansions) return this.broken();
    this.agreed = n;
    if (n === moves.length) return t.control.freeze(false); // they drop what we don't have
    this.waiting = false;
    t.match = Match.fromText(gameText(theirs.expansions, moves.slice(0, n)));
    t.control.replace(t.match);
  }
  stopMending() {
    clearTimeout(this.mending?.timer);
    this.mending = null;
  }
  broken() {
    this.stopMending();
    this.table?.control.end('broken');
    this.close();
  }

  // --- leaving ---
  gone(link) { // their side closed
    if (this.doors.has(link)) { this.leaveDoor(link, false); if (!this.host) this.on.lost?.('gone'); }
    else if (link === this.link) this.drop('gone');
  }
  drop(why) {
    const { link } = this;
    clearInterval(this.pinger);
    clearTimeout(link?.timer);
    this.link = null;
    link?.close();
    if (this.table) {
      this.stopMending();
      if (why === 'junk') this.queue = [];
      this.settle();
    }
    this.on.lost?.(why);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pinger);
    clearTimeout(this.link?.timer);
    this.stopMending();
    for (const d of [...this.doors]) this.leaveDoor(d, true);
    this.link?.close();
    this.link = null;
  }
}
