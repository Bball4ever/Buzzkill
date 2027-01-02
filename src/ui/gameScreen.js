// One game on screen: turns taps into moves for the match, and shows what the match says.
import { BUG_NAMES, CAMERA, CLOCK, TIMES, UI, WIN } from '../config.js';
import { Clock, clockText } from '../game/clock.js';
import { Match } from '../game/match.js';
import { createConfetti } from './confetti.js';
import { ask, closeDialog } from './dialog.js';
import { el } from './dom.js';
import { bugIcon } from './icons.js';
import { STUCK, TIPS } from './lessons.js';
import { sound } from './sound.js';
import { isArrow, nearest, steer } from './steer.js';
import { portrait } from './portraits.js';

const LANDS = { place: 'clack', walk: 'clack', climb: 'climb', hop: 'hop', throw: 'throw' };
const SIDE = { w: 'White', b: 'Black' };
const other = c => (c === 'w' ? 'b' : 'w');
const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, label);

export class GameScreen {
  // hooks: { again(), menu(), settings() }
  constructor({ root, stage, camera, board, settings, hooks }) {
    Object.assign(this, { stage, camera, board, settings, hooks });
    this.partying = false;
    this.token = 0; // changes with every start and stop, so late callbacks know to quit
    this.match = null;
    this.status = el('div', { class: 'status', role: 'status' });
    this.turnNo = el('div', { class: 'turn-no' });
    this.toast = el('div', { class: 'toast', role: 'alert', hidden: true });
    this.speech = el('div', { class: 'speech', role: 'status', hidden: true });
    this.notice = el('div', { class: 'notice', role: 'status', hidden: true });
    this.stack = el('div', { class: 'stack', hidden: true });
    this.confirmBar = el('div', { class: 'confirm', hidden: true },
      button('Cancel', () => this.clearSelection()),
      button('Confirm', () => this.confirm(), { class: 'main' }));
    this.tip = el('div', { class: 'tip', role: 'status', hidden: true });
    this.replayNote = el('p', { class: 'replay-note', role: 'status' });
    this.playButton = button('Play', () => this.autoPlay(!this.review.playing), { class: 'main' });
    const go = (label, sign, to) => button(sign, () => { this.autoPlay(false); this.showMove(to()); }, { 'aria-label': label });
    this.replayBar = el('div', { class: 'replay', role: 'group', 'aria-label': 'Replay', hidden: true },
      el('div', { class: 'replay-top' }, this.replayNote, button('Done', () => this.leaveReview())),
      el('div', { class: 'replay-moves' }, go('First move', '«', () => 0), go('Back one move', '‹', () => this.review.at - 1), this.playButton, go('Next move', '›', () => this.review.at + 1), go('Last move', '»', () => this.review.texts.length)));
    this.winner = el('div', { class: 'winner', hidden: true });
    this.topTray = el('div', { class: 'side' });
    this.bottomTray = el('div', { class: 'side' });
    this.top = el('div', { class: 'top' },
      el('div', { class: 'bar' },
        el('div', { class: 'where' }, this.status, this.turnNo),
        button('Re-center', () => this.recenter()),
        button('Menu', () => this.openMenu())),
      this.topTray);
    this.bottom = el('div', { class: 'bottom' }, this.replayBar, this.bottomTray, this.winner);
    this.mid = el('div', { class: 'mid' }, this.notice, this.speech, this.toast, this.stack, this.tip, this.confirmBar);
    this.root = el('div', { class: 'hud', hidden: true }, this.top, this.mid, this.bottom);
    this.confetti = createConfetti();
    root.append(this.root, this.confetti.layer);
  }

  // players: { w, b } (see players/local.js), names: { w, b }, bottom: colour whose tray sits at the bottom,
  // time: an id from TIMES, clock: what was left on it if this game is being picked up again,
  // online: extras for playing a friend. { winner(end): nodes for the winner screen, menu(): more buttons for the menu,
  //   chose(value), leaving: what to ask before walking out, keeps: the game is saved, so walking out is fine }
  // record: { id, kind } to keep the game in the library when it ends, null not to
  // past: this is a game from the library, shown move by move
  // lesson: for the tutorial. { title, tapped(id): a bug was tapped, ended(), winner() and buttons(): for the winner screen }
  start({ expansions = 'MLP', players, names, bottom = 'w', match = new Match(expansions), online = null, lesson = null, time = 'none', clock = null, record = null, past = false }) {
    this.stop();
    Object.assign(this, { players, names, match, online, lesson, past, record: record && { id: crypto.randomUUID(), ...record } });
    const limit = TIMES.find(t => t.id === time);
    this.clock = limit?.minutes ? new Clock(limit, clock) : null;
    if (this.clock) this.ticker = setInterval(() => this.tick(), CLOCK.tickMs);
    this.root.hidden = false;
    this.winner.hidden = true;
    this.bottomTray.hidden = false;
    this.trays = {};
    this.buildTray(bottom, this.bottomTray);
    this.buildTray(other(bottom), this.topTray);
    this.board.sync(match.board());
    this.showLast();
    this.refresh();
    this.camera.reset();
    this.recenter(true);
    // What players are handed dies with this game, so a late answer can't land in the next one.
    const live = f => (...args) => this.players === players && f(...args);
    const control = {
      match: live(() => this.match),
      end: live(end => this.conclude(end, { overrule: true })),
      freeze: live(on => { this.frozen = on; this.holdClock(); if (on) this.clearSelection(); this.refresh(); }),
      replace: live(next => this.replace(next)),
      left: live(c => (this.clock ? Math.round(this.clock.read(c)) : null)),
      setLeft: live((c, ms) => this.clock?.set(c, ms)),
      refund: live((c, ms) => this.clock?.refund(c, ms)),
      clock: live(() => this.clock?.snapshot() ?? null),
    };
    for (const c of ['w', 'b']) players[c].start?.(c, live(move => this.submit(c, move)), live(text => this.speak(c, text)), control);
    this.next();
  }
  stop() { // leave nothing behind
    this.endReview(true);
    this.endParty();
    this.board.setCursor(null);
    this.token++;
    this.tune = null;
    clearTimeout(this.passTimer);
    clearTimeout(this.toastTimer);
    this.hush();
    if (this.players) for (const p of new Set(Object.values(this.players))) p.stop();
    this.players = this.match = this.lesson = this.online = this.record = null;
    clearInterval(this.ticker);
    this.clock = null;
    this.busy = this.frozen = this.away = false;
    this.toast.hidden = true;
    this.setNotice(null);
    this.winner.replaceChildren();
    document.title = 'Buzzkill';
    this.clearSelection();
    closeDialog();
    this.board.setLast(null);
    this.board.sync([]);
    this.root.hidden = true;
  }
  get myTurn() { return !!this.match && !this.review && !this.busy && !this.frozen && !this.match.result() && this.players[this.match.turn].kind === 'local'; }

  // --- choosing ---
  clearSelection() {
    this.picked = null; // { id } for a bug on the table, { type } for one in hand
    this.targets = new Map(); // cell -> move
    this.waiting = null; // the move shown see-through, not yet confirmed
    this.board.preview(null);
    this.board.lift(null);
    this.board.mark([]);
    this.stack.hidden = true;
    this.confirmBar.hidden = true;
    this.tip.hidden = true;
    this.showPressed(null);
  }
  choose(picked, moves) {
    this.clearSelection();
    this.picked = picked;
    this.targets = new Map(moves.map(m => [m.to, m]));
    if (picked.id) this.board.lift(picked.id);
    this.board.mark(moves.map(m => ({ cell: m.to, kind: m.by ? 'throw' : 'walk' })));
  }
  showPressed(type) {
    if (!this.match || !this.trays) return;
    for (const c of ['w', 'b']) for (const [t, b] of this.trays[c].buttons) b.setAttribute('aria-pressed', String(t === type && c === this.match.turn));
  }
  pickFromHand(color, type) {
    if (!this.myTurn || color !== this.match.turn) return;
    if (this.picked?.type === type) return this.clearSelection();
    const moves = this.match.moves().filter(m => m.from === null && m.id[1] === type);
    if (!moves.length) return this.clearSelection();
    this.choose({ type }, moves);
    this.showTip(type);
    this.showPressed(type);
  }
  tapAt(x, y, pointer) {
    if (!this.match) return;
    this.board.setCursor(null);
    this.tapCell(this.board.cellAt(x, y), pointer);
  }
  tapCell(cell, pointer) {
    if (!this.match || this.busy) return;
    if (this.review) return this.lookAt(cell);
    const move = this.targets.get(cell);
    if (move && this.myTurn) return this.settings.get('confirm') ?? (pointer === 'keys' ? matchMedia('(pointer: coarse)').matches : pointer !== 'mouse') ? this.hold(move) : this.submit(this.match.turn, move); // on for touch, off for a mouse
    const stack = this.match.board().find(c => `${c.q},${c.r}` === cell)?.stack, id = stack?.at(-1);
    const again = id && this.picked?.id === id;
    const moves = id && !again && this.myTurn ? this.match.moves().filter(m => m.from === cell && m.id === id) : [];
    if (moves.length) this.choose({ id }, moves);
    else if (this.match.result()) this.stack.hidden = true; // keep the ring around the trapped queen
    else this.clearSelection();
    if (stack?.length > 1 && !again) this.showStack(stack);
    if (id && !again) this.showTip(id[1], this.myTurn && !moves.length ? this.match.why(cell) : null);
    if (id) this.lesson?.tapped(id);
  }
  showTip(type, stuck = null) { // how this bug moves, or why it can't. The tutorial does its own talking
    if (this.lesson || (this.match.result() && !this.review) || !(stuck || this.settings.get('tips'))) return;
    this.tip.replaceChildren(el('strong', {}, `${BUG_NAMES[type]}${stuck ? " can't move" : ''}: `), stuck ? STUCK[stuck] : TIPS[type]);
    this.tip.hidden = false;
  }
  showLast() { this.board.setLast(this.lesson ? null : this.shown.lastMove()); }
  lookAt(cell) { // in a replay, bugs can be looked at but not moved
    const stack = this.shown.board().find(c => `${c.q},${c.r}` === cell)?.stack;
    this.stack.hidden = this.tip.hidden = true;
    if (stack?.length > 1) this.showStack(stack);
    if (stack) this.showTip(stack.at(-1)[1]);
  }
  showStack(stack) {
    this.stack.replaceChildren(el('strong', {}, 'Top to bottom'), el('ol', {}, ...stack.toReversed().map(id => el('li', {}, `${SIDE[id[0]]} ${BUG_NAMES[id[1]]}`))));
    this.stack.hidden = false;
  }
  hold(move) { // show it, but wait for Confirm
    this.waiting = move;
    this.board.preview(move.id, move.to);
    this.confirmBar.hidden = false;
    this.tip.hidden = true; // they share a spot
  }
  confirm() {
    const move = this.waiting;
    if (move && this.myTurn) this.submit(this.match.turn, move);
  }

  // Keys: arrows go from space to space (or bug to bug when none is picked), Enter taps, Escape lets go.
  key(key) { // true when the key was used
    if (!this.match) return false;
    if (this.review) {
      if (key === 'Escape') this.leaveReview();
      else if (key === 'ArrowLeft' || key === 'ArrowRight') { this.autoPlay(false); this.showMove(this.review.at + (key === 'ArrowLeft' ? -1 : 1)); } else return false;
      return true;
    }
    const at = this.board.cursorShown();
    if (key === 'Escape') {
      if (this.picked) this.clearSelection();
      else { this.board.setCursor(null); this.stack.hidden = true; }
      return true;
    }
    if (key === 'Enter') {
      if (this.waiting && (!at || at === this.waiting.to)) this.confirm();
      else if (at) this.tapCell(at, 'keys');
      else return false;
      return true;
    }
    if (!isArrow(key)) return false;
    if (this.busy) return true;
    const cells = this.targets.size ? [...this.targets.keys()] : this.match.board().map(c => `${c.q},${c.r}`);
    if (!cells.length) this.say('Press Tab to reach your bugs, then Enter to pick one up.');
    else {
      const spots = cells.map(cell => ({ cell, ...this.board.screenPoint(cell) })), { top, bottom } = this.insets();
      const next = at ? steer(this.board.screenPoint(at), key, spots) : nearest({ x: innerWidth / 2, y: (top + innerHeight - bottom) / 2 }, spots);
      if (next) this.board.setCursor(next);
    }
    return true;
  }

  // --- playing ---
  // The one way in for every kind of player. False when it is not their turn or the move is illegal.
  submit(color, move) {
    if (!this.match || this.busy || color !== this.match.turn) return false;
    if (this.outOfTime(color)) { this.tick(); return false; }
    const path = this.match.path(move);
    if (!path) return false;
    if (this.review) { // back to now, to see it happen
      this.endReview();
      this.say(`${this.names[color]} (${SIDE[color]}) moved, so you are back in the game.`);
    }
    if (!this.match.play(move)) return false;
    this.clock?.done(color);
    this.tell('moved', this.match.history.at(-1), typeof move === 'string' ? null : move);
    this.after(move, path);
    return true;
  }
  tell(event, ...args) { for (const p of new Set(Object.values(this.players))) p[event]?.(args[0], this.match, ...args.slice(1)); }
  async after(move, path) {
    const token = this.token, id = typeof move === 'string' ? move.slice(0, move.search(/[@:]/)) : move.id;
    this.clearSelection();
    this.board.setCursor(null);
    this.board.setLast(null);
    this.busy = true;
    document.activeElement?.closest('.tray button')?.blur(); // it is about to be switched off, and would swallow the next key
    this.refresh();
    await this.board.animate(id, path);
    if (token !== this.token) return;
    this.busy = false;
    this.board.sync(this.match.board());
    this.showLast();
    sound(LANDS[path.kind]);
    this.camera.frameIfNeeded(this.corners(), this.insets());
    this.refresh();
    this.next(true);
  }
  next(moved = false) { // moved: somebody just did, so this isn't a game being picked up again
    const { match, token } = this;
    if (match.result()) return this.finish(moved, moved);
    const color = match.turn;
    if (match.moves()[0].pass) { // stuck: pass by itself
      this.busy = true;
      this.say(`${this.names[color]} (${SIDE[color]}) ${color === this.mine ? 'have' : 'has'} no legal move. Turn passed.`);
      this.passTimer = setTimeout(() => {
        match.play({ pass: true });
        this.tell('moved', 'pass');
        this.busy = false;
        this.refresh();
        this.next(true);
      }, UI.passDelayMs);
      return;
    }
    if (match.ply >= CLOCK.freeMoves) this.clock?.start(color);
    if (!this.lesson && match.mustPlaceQueen() && this.players[color].kind === 'local') this.say(`${this.names[color]} (${SIDE[color]}) must place the queen now.`);
    if (moved && color === this.mine) sound('turn');
    if (token === this.token) this.players[color].turn(match);
  }
  // --- looking back ---
  get shown() { return this.review?.match ?? this.match; } // what is on the table: now, or an earlier moment
  get canReview() { return !!this.match?.history.length && !this.busy && !this.lesson && !this.review; }
  startReview(at = 0) { // the game itself goes on underneath: a move by the other side ends this
    if (!this.canReview) return;
    this.endParty();
    this.clearSelection();
    this.board.setCursor(null);
    this.hush();
    this.toast.hidden = true;
    this.review = { texts: [...this.match.history], at: -1, match: null, run: 0, playing: false, timer: 0 };
    this.replayBar.hidden = this.bottomTray.hidden = false;
    this.winner.hidden = true;
    this.autoPlay(false);
    this.showMove(at);
  }
  async showMove(n) {
    const r = this.review, to = Math.min(Math.max(n, 0), r.texts.length), next = r.match && to === r.at + 1 ? r.texts[r.at] : null, run = ++r.run;
    if (to === r.at) return;
    this.stack.hidden = this.tip.hidden = true;
    if (next) {
      this.board.sync(r.match.board()); // in case the last one is still sliding
      const path = r.match.path(next);
      r.match.play(next);
      r.at = to;
      this.noteMove();
      this.refresh();
      if (path) {
        this.board.setLast(null);
        await this.board.animate(next.slice(0, next.search(/[@:]/)), path);
        if (this.review !== r || r.run !== run) return;
        sound(LANDS[path.kind]);
      }
    } else {
      r.match = this.match.at(to);
      r.at = to;
      this.noteMove();
    }
    this.board.sync(r.match.board());
    this.showLast();
    this.refresh();
    if (r.at) this.camera.frameIfNeeded(this.corners(), this.insets());
    if (r.playing) {
      if (r.at === r.texts.length) this.autoPlay(false);
      else r.timer = setTimeout(() => this.showMove(r.at + 1), UI.replayMs);
    }
  }
  noteMove() {
    const { at, texts } = this.review, side = at % 2 ? 'w' : 'b', text = texts[at - 1], bug = text && BUG_NAMES[text[1]];
    const what = !at ? 'The start' : text === 'pass' ? `${SIDE[side]} had to pass` : text.includes('@') ? `${SIDE[side]} placed: ${bug}` : text[0] === side ? `${SIDE[side]} moved: ${bug}` : `${SIDE[side]} threw: ${SIDE[text[0]]} ${bug}`;
    this.replayNote.replaceChildren(el('strong', {}, `Move ${at} of ${texts.length}`), ` ${what}`);
    const [first, back, , next, last] = this.replayBar.lastChild.children;
    first.disabled = back.disabled = !at;
    next.disabled = last.disabled = at === texts.length;
  }
  autoPlay(on) {
    const r = this.review;
    clearTimeout(r.timer);
    r.playing = on;
    this.playButton.textContent = on ? 'Pause' : 'Play';
    if (on) this.showMove(r.at === r.texts.length ? 0 : r.at + 1);
  }
  leaveReview() {
    if (this.past) this.hooks.library();
    else this.endReview();
  }
  endReview(closing = false) { // the table as it is now
    if (!this.review) return;
    clearTimeout(this.review.timer);
    this.review = null;
    this.replayBar.hidden = true;
    if (closing) return;
    this.clearSelection();
    this.board.sync(this.match.board());
    this.showLast();
    if (this.match.result()) {
      this.winner.hidden = false;
      this.bottomTray.hidden = true;
      this.ringQueens();
    }
    this.refresh();
    this.camera.frameIfNeeded(this.corners(), this.insets());
  }
  ringQueens() {
    const queens = this.match.board().filter(c => c.stack.some(id => id[1] === 'Q' && this.match.queenSides(id[0]) === 6));
    this.board.mark(queens.map(c => ({ cell: `${c.q},${c.r}`, kind: 'ring' })));
    return queens;
  }
  // --- time ---
  outOfTime(color) { // a friend's last move may still be on its way, so they get a little longer here
    const p = this.players[color];
    return !!this.clock && this.clock.read(color) <= (p.kind === 'remote' ? -CLOCK.graceMs : 0) && !p.quiet?.();
  }
  tick() {
    if (!this.match || !this.clock) return;
    const color = this.clock.running;
    if (color && !this.clock.held && !this.match.result() && this.outOfTime(color)) this.conclude({ reason: 'time', by: color });
    this.showClocks();
  }
  holdClock(away = this.away) { // nobody loses time while the two screens can't talk
    this.away = away;
    this.clock?.hold(this.frozen || away);
  }
  showClocks() {
    for (const c of ['w', 'b']) {
      const { time } = this.trays[c], ms = this.clock?.read(c);
      time.hidden = !this.clock;
      if (!this.clock) continue;
      const text = clockText(ms);
      if (time.textContent !== text) time.textContent = text;
      time.classList.toggle('danger', ms < CLOCK.lowMs);
    }
  }

  finish(fresh = true, party = false) { // fresh: it ended just now. party: with a bug landing
    this.endReview();
    this.endParty(); // an online ending can be overruled while the last one is still being celebrated
    this.clearSelection();
    this.board.setCursor(null);
    closeDialog();
    this.clock?.stop();
    const end = this.match.result(), { winner, reason } = end;
    this.tell('ended', end);
    this.hooks.ended?.(end, this.players);
    if (this.record && this.match.ply) this.hooks.keep?.({ ...this.record, names: this.names, mine: this.mine, text: this.match.toText(), end });
    this.lesson?.ended();
    this.hush();
    const talker = Object.values(this.players).find(p => p.lastWord), word = talker?.lastWord(end);
    const stopped = reason === 'lost' || reason === 'broken', friend = this.names[other(this.mine ?? 'w')];
    const why = {
      lost: () => 'You were cut off from each other, so nobody wins this one.',
      left: () => (end.by === this.mine ? `You were gone too long, so ${friend} took the win.` : `${friend} was gone too long.`),
      broken: () => 'The two boards stopped matching, so nobody wins this one.',
      queen: () => `${SIDE[other(winner)]}'s queen is surrounded.`,
      time: () => `${this.names[end.by]} (${SIDE[end.by]}) ran out of time.`,
      resign: () => `${this.names[end.by]} (${SIDE[end.by]}) resigned.`,
      bothQueens: () => 'Both queens were surrounded at once.',
      repetition: () => 'The same position came up 3 times.',
      agreed: () => 'Both players agreed to a draw.',
    }[reason]();
    this.winner.replaceChildren(...[
      el('h2', {}, winner ? `${this.names[winner]} ${winner === this.mine ? 'win' : 'wins'}!` : stopped ? 'Game stopped' : "It's a draw"),
      el('p', {}, why),
      word && el('div', { class: 'last-word' }, portrait(talker.bot.id), el('p', {}, word)),
      ...((this.online ?? this.lesson)?.winner(end) ?? []),
      el('div', { class: 'choices' }, ...(this.lesson?.buttons() ?? [this.match.ply > 0 && button('Watch replay', () => this.startReview()), !this.online && button('Play again', () => this.hooks.again(), { class: 'main' }), button('Main menu', () => this.hooks.menu())]))].filter(Boolean));
    this.winner.hidden = false;
    this.bottomTray.hidden = true;
    this.refresh();
    const queens = this.ringQueens();
    const won = winner && (this.mine ?? winner) === winner;
    const tune = winner ? (won ? 'win' : 'lose') : null;
    if (fresh && tune && tune !== this.tune) sound(tune);
    this.tune = tune;
    if (party && reason === 'queen' && !this.settings.get('reducedMotion') && !document.hidden) this.party(queens[0], won);
    else this.camera.frameIfNeeded(this.corners(), this.insets());
  }
  party({ q, r }, won) { // swing round to the trapped queen, with confetti for the winner
    this.partying = true;
    this.camera.swing(this.board.cornersOf(q, r, WIN.view), this.insets(), { turn: WIN.turn, ms: WIN.swingMs });
    if (won) this.confetti.start();
    this.partyTimer = setTimeout(() => this.endParty(), Math.max(WIN.swingMs, WIN.confettiMs));
  }
  endParty() { // by itself, or skipped with any tap or key
    if (!this.partying) return;
    this.partying = false;
    clearTimeout(this.partyTimer);
    this.confetti.stop();
    this.camera.finish();
  }
  setNotice(...kids) { // a box that stays until it is taken away
    this.notice.replaceChildren(...kids.filter(Boolean));
    this.notice.hidden = !this.notice.childNodes.length;
  }
  speak(color, text) { // text, or something drawn
    clearTimeout(this.speechTimer);
    const { bot } = this.players[color], words = typeof text === 'string' ? el('p', {}, text) : text;
    this.speech.replaceChildren(...[bot ? portrait(bot.id) : el('strong', {}, `${this.names[color]}:`), words].filter(Boolean));
    this.speech.hidden = false;
    this.speechTimer = setTimeout(() => this.hush(), UI.talkMs);
  }
  hush() { clearTimeout(this.speechTimer); this.speech.hidden = true; }
  say(text) {
    this.toast.textContent = text;
    this.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { this.toast.hidden = true; }, UI.toastMs);
  }
  // Whose seat is this screen's? null when two people share it.
  get mine() {
    const locals = ['w', 'b'].filter(c => this.players[c].kind === 'local');
    return locals.length === 1 ? locals[0] : null;
  }
  async openMenu() {
    const over = !!this.match.result(), token = this.token, color = this.mine ?? this.match.turn; // whoever opened it
    const choice = await ask({ title: 'Menu', buttons: [{ label: 'Keep playing', value: null, main: true }, this.canTakeBack && { label: 'Take back my move', value: 'back' }, this.canReview && { label: over ? 'Watch replay' : 'Look back', value: 'review' }, ...(this.online?.menu() ?? []), !over && !this.lesson && { label: 'Resign', value: 'resign' }, { label: 'How to Play', value: 'how' }, { label: 'Settings', value: 'settings' }, { label: this.lesson ? 'Leave tutorial' : this.online?.keeps || this.past ? 'Main menu' : 'Leave game', value: 'leave' }].filter(Boolean) });
    if (choice === 'settings') return this.hooks.settings();
    if (choice === 'back') return token === this.token ? this.takeBack() : undefined;
    if (choice === 'review') return this.match ? this.startReview(over ? 0 : this.match.ply) : undefined;
    if (choice === 'how') return this.hooks.how();
    if (choice === 'leave') {
      if (over || this.lesson || this.online?.keeps || await ask({ title: 'Leave this game?', text: this.online?.leaving ?? 'It will not be saved.', buttons: [{ label: 'Stay', value: null }, { label: 'Leave', value: true, main: true }] })) {
        if (this.online && !this.online.keeps && !this.match.result()) this.resign(this.mine);
        this.hooks.menu();
      }
      return;
    }
    if (choice !== 'resign') return this.online?.chose(choice);
    const sure = await ask({ title: 'Resign?', text: `${this.names[color]} (${SIDE[color]}) will lose this game.`, buttons: [{ label: 'Keep playing', value: null }, { label: 'Resign', value: true, main: true }] });
    if (sure && token === this.token) // not a game that has since been replaced
      this.resign(color);
  }
  resign(color) { this.conclude({ reason: 'resign', by: color }); }
  conclude(end, how) { if (this.match?.conclude(end, how)) this.cutShort(); }
  get canTakeBack() { return this.myTurn && Object.values(this.players).some(p => p.kind === 'bot') && !!this.match.before(this.mine); }
  takeBack() { if (this.canTakeBack) this.replace(this.match.before(this.mine), 'Your last move was taken back.'); } // only against bots
  replace(match, why = 'The two boards got out of step, so the last move was taken back.') { // the same game, put back to an earlier position
    this.endReview();
    this.endParty();
    this.board.setCursor(null);
    clearTimeout(this.passTimer);
    this.token++;
    this.busy = this.frozen = false;
    this.match = match;
    this.clock?.stop();
    this.holdClock();
    closeDialog();
    this.clearSelection();
    this.winner.hidden = true;
    this.bottomTray.hidden = false;
    this.board.sync(match.board());
    this.showLast();
    this.hush();
    this.say(why);
    this.refresh();
    this.next();
  }
  cutShort() { // over, though nobody just moved
    clearTimeout(this.passTimer);
    this.token++; // any move still in the air stops here
    this.busy = this.frozen = false;
    this.board.sync(this.match.board());
    this.showLast();
    this.finish();
  }

  // --- drawing ---
  buildTray(color, box) {
    const buttons = new Map(), sides = el('span', { class: 'queen' }), time = el('span', { class: 'clock', role: 'timer', 'aria-label': `${SIDE[color]}'s time`, hidden: true });
    for (const type of Object.keys(this.match.hands()[color])) {
      buttons.set(type, el('button', { type: 'button', class: 'bug-button', 'aria-pressed': 'false', onclick: () => this.pickFromHand(color, type) }, bugIcon(type, color), el('span', { class: 'count' })));
    }
    box.replaceChildren(
      el('div', { class: 'who' }, el('span', { class: 'name' }, `${this.names[color]} (${SIDE[color]})`), time, sides),
      el('div', { class: 'tray', role: 'group', 'aria-label': `${SIDE[color]} bugs in hand` }, ...buttons.values()));
    this.trays[color] = { box, buttons, sides, time };
  }
  refresh() {
    this.showClocks();
    const match = this.shown, end = match.result(), hands = match.hands();
    const name = this.names[match.turn], side = SIDE[match.turn], kind = this.players[match.turn].kind;
    this.status.textContent = this.lesson ? this.lesson.title : this.review ? (this.match.result() ? 'Replay' : 'Looking back') : end ? 'Game over' : kind === 'bot' ? `${name} is thinking` : this.frozen ? 'Checking the board' : match.turn === this.mine ? `Your turn (${side})` : `${name} (${side}) to move`;
    const online = Object.values(this.players).some(p => p.kind === 'remote' || p.kind === 'mail');
    document.title = online && !this.match.result() && this.match.turn === this.mine ? 'Your turn - Buzzkill' : 'Buzzkill';
    this.turnNo.textContent = this.lesson ? 'Tutorial' : `Turn ${match.turnNumber}`;
    const ready = this.myTurn ? new Set(match.moves().filter(m => m.from === null).map(m => m.id[1])) : new Set();
    for (const c of ['w', 'b']) {
      const { box, buttons, sides } = this.trays[c], n = match.queenSides(c);
      box.classList.toggle('active', !end && match.turn === c);
      sides.textContent = n === null ? 'Queen in hand' : `Queen ${n}/6`;
      sides.classList.toggle('danger', n >= 5);
      for (const [type, b] of buttons) {
        const left = hands[c][type];
        b.lastChild.textContent = left;
        b.setAttribute('aria-label', `${SIDE[c]} ${BUG_NAMES[type]}, ${left} left`);
        b.disabled = match.turn !== c || !ready.has(type);
        b.classList.toggle('empty', !left);
      }
    }
  }
  corners() { return this.board.corners(CAMERA.framePadding); }
  insets() { // what the controls cover, and what can pop up over the table while playing
    const { room } = CAMERA, most = this.match.result() ? 0 : this.mid.offsetHeight * room.most;
    const top = Math.max(Math.min(room.top, most), Math.min(this.notice.offsetHeight + 16, this.mid.offsetHeight / 2)); // a message in the way counts in full
    return { top: this.top.offsetHeight + top, bottom: this.bottom.offsetHeight + Math.min(room.bottom, most), left: 0, right: 0 };
  }
  recenter(instant = false) { this.camera.frame(this.corners(), this.insets(), { instant }); }
}
