// The talk between two players: who is allowed in, whose move it is, and what to do when something doesn't add up.
// Knows nothing about how messages travel. A link is { send(text), close(), onMessage, onClose }.
// Lines drop. The game, its round and its seats live here and outlast any one link.
import { CLOCK, NET } from '../config.js';
import { Match } from '../game/match.js';
import { gameText, parseGame } from '../rules/notation.js';
import { cleanName, parseMessage, writeMessage } from './protocol.js';

const other = c => (c === 'w' ? 'b' : 'w');
const isPass = m => m === 'pass';
const real = moves => moves.filter(m => !isPass(m)); // passes are forced, so the real moves say it all
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const NEW_GAME = { mends: 0, resignedAt: null, offer: null, answered: null, nextOffer: 0, wish: false, over: null };
const FINAL = ['agreed', 'left', 'lost', 'broken', 'time'];

export class Session {
  // on: { start(game), full(), version(), lost(why), away(), back(), save(),
  //       offer(open), declined(), rematch(), left(), chat(id) }. All optional but start.
  // card: { room, pub }, how the friend can call us next time. They hear it at the start of a game.
  // saved: what snapshot() gave, to pick up an old game. Then call resume() once `on` is ready for it.
  constructor({ host, name, key, setup = null, on, saved = null, card = null }) {
    Object.assign(this, { host, name, key, setup, on, card });
    this.doors = new Set(); // links that haven't said a proper hello yet
    this.link = null;
    this.friend = null; // { name, key }
    this.round = 0;
    this.score = { mine: 0, theirs: 0 }; // from the rounds before this one
    this.table = null; // the remote player in the game on screen, see players/remote.js
    this.heard = Date.now(); // when the friend last said anything
    this.closed = this.banned = false;
    this.newGame();
    this.saved = saved;
  }
  newGame() {
    clearTimeout(this.resuming?.timer);
    clearTimeout(this.mending?.timer);
    Object.assign(this, NEW_GAME, { waiting: false, queue: [], agreed: 0, mending: null, resuming: null, theirOffer: null, theirWish: false, friendLeft: false });
  }
  // Everything needed to carry on after a refresh.
  snapshot() {
    const { host, key, name, friend, round, setup, hostColor, expansions, time, score, heard, table } = this;
    const game = Object.fromEntries(Object.keys(NEW_GAME).map(k => [k, this[k]]));
    const match = table?.match, end = match?.result();
    return { host, key, name, friend, round, setup, hostColor, expansions, time, clock: table?.control.clock?.() ?? null, score, heard, game, text: match ? gameText(match.expansions, match.history) : null, end: end && (end.by || !['queen', 'bothQueens', 'repetition'].includes(end.reason)) ? end : null };
  }
  resume() {
    const { friend, round, hostColor, expansions, time, clock, score, heard, game, match } = this.saved;
    Object.assign(this, { friend, round, hostColor, expansions, time, score, heard }, game);
    this.saved = null;
    // The friend's last move vouched for everything before it, so nobody can wind the game back past that.
    const theirs = this.host ? other(hostColor) : hostColor;
    this.agreed = match.history.findLastIndex((m, i) => !isPass(m) && (i % 2 ? 'b' : 'w') === theirs) + 1;
    this.on.start({ expansions, mine: other(theirs), name: friend.name, round, match, time, clock });
    this.on.away?.();
  }
  save() { if (!this.closed) this.on.save?.(); }

  // --- getting in ---
  knock(link) {
    if (this.closed || this.banned || this.doors.size >= NET.doors) return link.close();
    this.doors.add(link);
    Object.assign(link, { strikes: 0, tokens: NET.rate.burst, filled: Date.now() });
    link.timer = setTimeout(() => this.giveUp(link), NET.helloMs);
    link.onMessage = raw => this.receive(link, raw);
    link.onClose = () => this.gone(link);
    // The one who joins speaks first, and again until the game is set up: a message sent while the line is
    // still opening can get lost. The host only talks to someone it has already heard.
    if (this.host) return;
    this.hello(link);
    link.again = setInterval(() => {
      if (link.ready || this.closed || (link !== this.link && !this.doors.has(link))) clearInterval(link.again);
      else this.hello(link);
    }, NET.helloAgainMs);
  }
  hello(link) { link.send(writeMessage('hello', { v: NET.version, name: this.name, key: this.key })); }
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
    if (m.other) { if (this.host) this.hello(link); this.leaveDoor(link, true); return this.on.version?.(); }
    if (this.friend && this.friend.key !== m.key) { // someone else holds the seat
      if (this.host) link.send(writeMessage('full'));
      return this.leaveDoor(link, true);
    }
    if (this.host) this.hello(link);
    this.leaveDoor(link, false);
    const old = this.link;
    clearTimeout(old?.timer);
    this.link = link;
    old?.close();
    this.friend = { name: cleanName(m.name), key: m.key };
    clearInterval(this.pinger);
    this.cutFor = Date.now() - this.heard;
    this.heard = Date.now();
    this.pinger = setInterval(() => {
      if (Date.now() - this.heard > NET.silentMs) return this.drop('gone');
      this.send('ping');
    }, NET.pingMs);
    if (this.over) return this.tellOver();
    if (!this.host) link.timer = setTimeout(() => this.drop('gone'), NET.helloMs); // until the host sets up the game
    else if (!this.round) this.begin({ ...this.setup, round: 1 });
    else this.setUpAgain();
  }
  setUpAgain() {
    this.sendSetup(true);
    this.startResume();
  }
  onHello(m, link) { // they haven't heard our answer yet
    if (!this.host) return; // ours to them crossed theirs
    if (m.key !== this.friend.key || (link.hellos = (link.hellos ?? 0) + 1) > NET.hellos) return this.strike();
    this.hello(link);
    if (this.over) this.tellOver();
    else this.setUpAgain();
  }
  sendSetup(resume) { this.send('setup', { expansions: this.expansions, hostColor: this.hostColor, round: this.round, resume, time: this.time }); this.sendCard(); }
  sendCard() { if (this.card) this.send('friend', this.card); }
  onFriend({ room, pub }) { if (pub !== this.card?.pub) this.on.friend?.({ room, pub, name: this.friend.name }); }
  begin({ expansions, hostColor, round, time = 'none' }) {
    if (round > 1) this.score = this.total;
    this.newGame();
    Object.assign(this, { round, expansions, hostColor, time });
    this.on.start({ expansions, mine: this.host ? hostColor : other(hostColor), name: this.friend.name, round, time });
    this.save();
    if (this.host) this.sendSetup(false);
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
    if (m.type === 'full' && !this.host && !link.ready) { this.close(); return this.on.full?.(); }
    if (link !== this.link) return this.atDoor(link, m);
    this.heard = now;
    const handler = { hello: 'onHello', setup: 'onSetup', move: 'onMove', resign: 'onResign', sync: 'onSync', drawOffer: 'onDrawOffer', drawAnswer: 'onDrawAnswer', rematch: 'onRematch', over: 'onOver', chat: 'onChat', friend: 'onFriend', ping: 'save' }[m.type];
    if (handler) this[handler](m, link);
    else this.strike(link); // full comes too late now
  }
  strike(link = this.link) {
    if (!link || ++link.strikes < NET.maxStrikes) return;
    if (link === this.link) this.drop('junk');
    else this.giveUp(link);
  }
  onSetup(m) {
    if (this.host) return this.strike();
    this.link.ready = true;
    if (this.over && m.round <= this.round) return; // ours is on its way to them
    clearTimeout(this.link.timer);
    if (m.round === this.round) { if (!m.resume) return this.strike(); }
    else if (!this.round || (m.round === this.round + 1 && this.wish && this.result && m.hostColor !== this.hostColor && m.expansions === this.expansions && m.time === this.time)) this.begin(m);
    else return this.strike();
    this.sendCard();
    if (m.resume) this.startResume();
  }

  // --- a game ---
  seat(table) { this.table = table; } // the remote player sits down: { match, color, submit, control }
  unseat(table) { if (this.table === table) this.table = null; }
  get result() { return this.table?.match.result() ?? null; }
  get total() { // rounds won, this one included
    const { winner } = this.result ?? {}, { mine, theirs } = this.score;
    return { mine: mine + (winner === other(this.table?.color) ? 1 : 0), theirs: theirs + (winner === this.table?.color ? 1 : 0) };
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
    if (!t || m.round < this.round || this.result || this.mending || this.resuming) return; // late, no harm done
    if (m.n !== this.expected || this.queue.length >= NET.queue) {
      if (t.match.history[m.n] !== m.move) this.strike(); // the same move twice is harmless
      return;
    }
    this.queue.push(m);
    this.pump();
  }
  theirTurn() { this.waiting = true; this.pump(); }
  pump() {
    if (!this.waiting || this.mending || this.resuming || !this.queue.length) return;
    const { move, hash, n, left } = this.queue.shift(), { match, submit } = this.table;
    this.waiting = false;
    if (n !== match.ply || !submit(move)) { // illegal here. Cheating, or our boards differ
      this.waiting = true;
      this.queue = [];
      this.strike();
      if (this.link) this.mend('mend');
      return;
    }
    this.hearClock(left);
    if (match.hash === hash) this.agreed = match.ply; // vouches for everything before it too
    else {
      this.strike();
      if (this.link) this.mend('mend');
    }
  }
  // Each side keeps its own clock, and says what it shows. We believe it, up to a little more than we measured.
  hearClock(left) {
    const { control, color } = this.table, measured = control.left?.(color) ?? null;
    if (left !== null && measured !== null) control.setLeft(color, Math.min(left, measured + CLOCK.lagMs));
  }
  get myTime() { const t = this.table; return t.control.left?.(other(t.color)) ?? null; }
  get quiet() { return !this.link || Date.now() - this.heard > CLOCK.quietMs; }
  moved(text, match) { // any move on our board, theirs and passes included
    const byThem = (match.ply % 2 ? 'w' : 'b') === this.table.color; // after the move, so odd means White just played
    if (!isPass(text)) {
      if (byThem && this.offer) { this.offer = null; this.on.declined?.(); } // playing on is a no
      if (!byThem) this.closeTheirOffer();
    }
    this.save(); // before telling them, so a refresh can't forget what they already know
    if (!byThem && !isPass(text)) this.send('move', { round: this.round, n: match.ply - 1, move: text, hash: match.hash, left: this.myTime });
    this.showOffer();
  }
  ended(end, match) {
    this.stopMending(); // or a late sync would bring the game back to life
    this.queue = [];
    this.closeTheirOffer();
    const timed = end.reason === 'time' && !this.over;
    if (timed) this.over = end.by === this.table.color ? 'late' : 'flag';
    const mine = end.reason === 'resign' && end.by !== this.table.color;
    if (mine) this.resignedAt ??= match.ply;
    this.save();
    if (mine) this.send('resign', { round: this.round, n: this.resignedAt });
    if (timed) this.send('over', { round: this.round, reason: this.over });
  }
  end(reason, by) { this.table?.control.end({ reason, by }); } // overrules what was there: only call it when that is right
  // Messages can cross. Both sides settle it the same way: the earliest resignation counts, White's on a tie,
  // and it beats anything played after it.
  onResign(m) {
    const t = this.table, end = this.result;
    if (m.round > this.round) return this.strike();
    if (!t || m.round < this.round) return;
    if (end?.reason === 'resign') {
      if (end.by === t.color || m.n > this.resignedAt || (m.n === this.resignedAt && t.color === 'b')) return;
    } else if (end && (m.n >= t.match.ply || FINAL.includes(end.reason))) return;
    this.end('resign', t.color);
  }

  // --- boards that differ: both send their whole game, and both go back to the part that matches ---
  sendGame(why) {
    const { match } = this.table;
    this.send('sync', { round: this.round, text: gameText(match.expansions, match.history), hash: match.hash, why, left: this.myTime });
  }
  mend(why) {
    const { match, control } = this.table;
    this.queue = [];
    this.mending = { moves: [...match.history], hash: match.hash, timer: setTimeout(() => this.broken(), NET.mendMs) };
    control.freeze(true);
    this.sendGame(why);
  }
  onSync(m) {
    const t = this.table;
    if (this.over) return;
    if (!t || m.round !== this.round) return this.strike();
    const theirs = parseGame(m.text);
    if (theirs.expansions !== t.match.expansions) return this.strike();
    if (m.why === 'resume') return this.resuming ? this.finishResume(theirs.moves, m.left) : this.strike();
    if (this.result || this.resuming) return;
    if (!this.mending) {
      if (m.why === 'reply') return this.strike(); // we never asked
      if (m.hash === t.match.hash && same(theirs.moves, t.match.history)) { // nothing is wrong here: say so
        this.sendGame('reply');
        return this.strike();
      }
      this.mend('reply');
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
    this.goBackTo(n, moves);
  }
  goBackTo(n, moves) {
    const t = this.table;
    // Never further back than the last move both sides vouched for, or a bad sync would be an undo button.
    if (n < this.agreed || ++this.mends > NET.mends) return this.broken();
    this.agreed = n;
    if (n === moves.length) return t.control.freeze(false); // they drop what we don't have
    this.waiting = false;
    t.match = Match.fromText(gameText(t.match.expansions, moves.slice(0, n)));
    t.control.replace(t.match);
    this.save();
  }
  stopMending() {
    clearTimeout(this.mending?.timer);
    this.mending = null;
  }
  broken() {
    this.stopMending();
    this.stopResuming();
    if (this.result) return; // nobody can spoil a finished game
    this.finish('broken', 'broken');
  }

  // --- picking up after a dropped line ---
  // Both send their whole game. Nobody takes moves from it: whoever is ahead plays their own last moves again,
  // as ordinary checked moves, and repeats anything else the other may have missed.
  startResume() {
    this.stopMending();
    this.stopResuming();
    this.queue = []; // they will send those again
    this.resuming = { timer: setTimeout(() => this.drop('gone'), NET.mendMs) };
    this.table.control.freeze(true);
    this.sendGame('resume');
  }
  stopResuming() {
    clearTimeout(this.resuming?.timer);
    this.resuming = null;
  }
  finishResume(theirMoves, left = null) {
    const t = this.table, { match } = t, mine = match.history, a = real(mine), b = real(theirMoves);
    this.stopResuming();
    this.hearClock(left);
    let n = 0;
    while (n < a.length && a[n] === b[n]) n++;
    const at = k => { let i = 0; for (let seen = 0; i < mine.length && seen < k; i++) if (!isPass(mine[i])) seen++; return i; }; // where our list has had k real moves
    if (n < a.length && n < b.length) { // not just one being ahead: really different
      if (this.result) return;
      this.goBackTo(at(n), mine);
    } else {
      const ahead = a.length > b.length ? other(t.color) : t.color, extra = (a.length > b.length ? a : b).slice(n);
      if (extra.some(m => m[0] !== ahead)) return this.broken(); // one side has lost, or made up, a move of the other's
      this.agreed = Math.max(this.agreed, at(n));
      t.control.freeze(false);
      if (a.length > b.length) this.sendAgain(at(n));
    }
    if (this.over || !this.link) return;
    if (this.resignedAt !== null) this.send('resign', { round: this.round, n: this.resignedAt });
    if (this.answered !== null) this.send('drawAnswer', { round: this.round, n: this.answered, yes: true });
    if (this.offer !== null) this.send('drawOffer', { round: this.round, n: this.offer });
    this.sayWish();
    this.on.back?.();
  }
  sendAgain(from) { // our own moves from there on, with the board as it was after each
    const { match } = this.table, replay = new Match(match.expansions);
    match.history.forEach((move, n) => {
      replay.play(move);
      if (n >= from && !isPass(move)) this.send('move', { round: this.round, n, move, hash: replay.hash, left: this.myTime });
    });
  }

  // --- endings the other side can't work out by itself ---
  finish(over, reason, by) { // tell them now, and again whenever they come back
    this.over = over;
    this.end(reason, by);
    this.save();
    if (this.link) this.tellOver();
  }
  tellOver() {
    this.send('over', { round: this.round, reason: this.over });
    this.sayWish();
    this.on.back?.();
  }
  get awayFor() { return this.link ? 0 : Date.now() - this.heard; }
  claim() { // the friend has been gone too long
    if (!this.link && !this.result && this.awayFor >= NET.claimMs) this.finish('left', 'left', this.table.color);
  }
  onOver(m) {
    this.link.ready = true;
    const t = this.table, end = this.result;
    if (!t || m.round !== this.round) return this.strike();
    this.stopMending();
    this.stopResuming();
    clearTimeout(this.link.timer);
    t.control.freeze(false);
    const nobody = () => { this.over = 'none'; this.end('lost'); };
    if (m.reason === 'broken') { if (!end) this.end('broken'); }
    else if (m.reason === 'flag') { // they say their own time ran out
      if (!end || end.reason === 'resign') { this.over = 'late'; this.end('time', t.color); }
    } else if (m.reason === 'late') { // they say ours did. Only if our clock agrees
      if (!end && this.myTime !== null && this.myTime <= CLOCK.lagMs) { this.over = 'flag'; this.end('time', other(t.color)); }
      else if (!(end?.reason === 'time' && end.by !== t.color) && end?.winner !== t.color && end?.reason !== 'lost') {
        nobody();
        this.send('over', { round: this.round, reason: 'none' });
      }
    }
    else if (this.over === 'left' || this.over === 'late') nobody(); // they don't agree, or both of us claimed it
    else if (m.reason === 'left' && end?.winner !== t.color && end?.reason !== 'lost') { // they claimed the win
      if (!end && this.cutFor >= NET.claimMs * 0.6) this.end('left', other(t.color)); // fair: we really were gone
      else {
        nobody();
        this.send('over', { round: this.round, reason: 'none' });
      }
    }
    this.save();
    this.sayWish();
    this.on.back?.();
  }

  // --- draws: only offered while it is the friend's turn, so no move of ours can cross the answer ---
  get canOffer() {
    const m = this.table?.match;
    return !!this.link && !!m && !this.result && !this.offer && !this.resuming && !this.mending && !this.queue.length && m.turn === this.table.color && !m.moves()[0].pass && m.turnNumber >= this.nextOffer;
  }
  offerDraw() {
    if (!this.canOffer) return false;
    const { match } = this.table;
    this.offer = match.ply;
    this.nextOffer = match.turnNumber + NET.drawEvery;
    this.save();
    this.send('drawOffer', { round: this.round, n: this.offer });
    return true;
  }
  onDrawOffer(m) {
    if (m.round !== this.round || this.result || !this.table || m.n < this.table.match.ply) return; // too late to matter
    this.theirOffer = m.n;
    this.showOffer();
  }
  showOffer() { // their move may still be sliding in
    const m = this.table?.match;
    if (this.theirOffer !== null && m && this.theirOffer === m.ply && m.turn !== this.table.color && !this.result) this.on.offer?.(true);
  }
  closeTheirOffer() {
    if (this.theirOffer === null) return;
    this.theirOffer = null;
    this.on.offer?.(false);
  }
  answerDraw(yes) {
    const n = this.theirOffer;
    this.theirOffer = null;
    if (n === null || this.result || n !== this.table.match.ply) return;
    if (yes) this.answered = n;
    this.save();
    this.send('drawAnswer', { round: this.round, n, yes });
    if (yes) this.end('agreed');
  }
  onDrawAnswer(m) {
    if (m.round !== this.round || this.offer === null || m.n !== this.offer) return;
    this.offer = null;
    const end = this.result;
    if (!m.yes) { if (!end) this.on.declined?.(); }
    else if (!end || (end.reason === 'resign' && end.by !== this.table.color)) this.end('agreed'); // they said yes before hearing us resign
  }

  // --- another round ---
  rematch() {
    if (!this.result || this.wish || this.friendLeft) return;
    this.wish = true;
    this.save();
    this.sayWish();
    this.nextRound();
  }
  sayWish() { if (this.wish) this.send('rematch', { round: this.round + 1, yes: true }); }
  onRematch(m) {
    if (m.round !== this.round + 1) return m.round > this.round + 1 ? this.strike() : undefined;
    if (!m.yes) { this.friendLeft = true; this.theirWish = false; return this.on.left?.(); }
    this.theirWish = true;
    this.on.rematch?.();
    this.nextRound();
  }
  nextRound() { // the host deals
    if (this.host && this.wish && this.theirWish && this.result) this.begin({ expansions: this.expansions, hostColor: other(this.hostColor), round: this.round + 1, time: this.time });
  }

  // --- quick chat ---
  chat(id) { this.send('chat', { id }); }
  onChat({ id }) {
    const now = Date.now();
    if (now - (this.lastChat ?? 0) < NET.chatGapMs) return;
    this.lastChat = now;
    this.on.chat?.(id);
  }

  // --- leaving ---
  gone(link) { // their side closed
    if (this.doors.has(link)) { this.leaveDoor(link, false); if (!this.host) this.on.lost?.('gone'); }
    else if (link === this.link) this.drop('gone');
  }
  drop(why) {
    const { link } = this;
    if (link) this.table?.control.refund?.(this.table.color, Date.now() - this.heard); // the line was dead for a while before we noticed: not their fault
    clearInterval(this.pinger);
    clearTimeout(link?.timer);
    this.link = null;
    link?.close();
    this.stopMending();
    this.stopResuming();
    if (!this.table) return this.on.lost?.(why);
    this.table.control.freeze(false);
    if (why === 'junk') {
      this.banned = true; // no way back in, and no way to dodge a loss by getting thrown out
      this.queue = [];
      if (!this.result) this.finish('left', 'left', this.table.color);
      this.friendLeft = true;
      return this.on.left?.();
    }
    this.save();
    this.on.away?.();
  }
  goodbye() { // leaving on purpose
    if (this.round) this.send('rematch', { round: this.round + 1, yes: false });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pinger);
    clearTimeout(this.link?.timer);
    this.stopMending();
    this.stopResuming();
    for (const d of [...this.doors]) this.leaveDoor(d, true);
    this.link?.close();
    this.link = null;
  }
}
