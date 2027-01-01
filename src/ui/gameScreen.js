// One game on screen: turns taps into moves for the match, and shows what the match says.
import { BUG_NAMES, CAMERA, UI } from '../config.js';
import { Match } from '../game/match.js';
import { ask, closeDialog } from './dialog.js';
import { el } from './dom.js';
import { bugIcon } from './icons.js';
import { sound } from './sound.js';
import { portrait } from './portraits.js';

const SIDE = { w: 'White', b: 'Black' };
const other = c => (c === 'w' ? 'b' : 'w');
const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, label);

export class GameScreen {
  // hooks: { again(), menu(), settings() }
  constructor({ root, stage, camera, board, settings, hooks }) {
    Object.assign(this, { stage, camera, board, settings, hooks });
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
    this.winner = el('div', { class: 'winner', hidden: true });
    this.topTray = el('div', { class: 'side' });
    this.bottomTray = el('div', { class: 'side' });
    this.top = el('div', { class: 'top' },
      el('div', { class: 'bar' },
        el('div', { class: 'where' }, this.status, this.turnNo),
        button('Re-center', () => this.recenter()),
        button('Menu', () => this.openMenu())),
      this.topTray);
    this.bottom = el('div', { class: 'bottom' }, this.bottomTray, this.winner);
    this.mid = el('div', { class: 'mid' }, this.notice, this.speech, this.toast, this.stack, this.confirmBar);
    this.root = el('div', { class: 'hud', hidden: true }, this.top, this.mid, this.bottom);
    root.append(this.root);
  }

  // players: { w, b } (see players/local.js), names: { w, b }, bottom: colour whose tray sits at the bottom,
  // online: extras for playing a friend. { winner(end): nodes for the winner screen, menu(): more buttons for the menu,
  //   chose(value), leaving: what to ask before walking out }
  start({ expansions = 'MLP', players, names, bottom = 'w', match = new Match(expansions), online = null }) {
    this.stop();
    Object.assign(this, { players, names, match, online });
    this.root.hidden = false;
    this.winner.hidden = true;
    this.bottomTray.hidden = false;
    this.trays = {};
    this.buildTray(bottom, this.bottomTray);
    this.buildTray(other(bottom), this.topTray);
    this.board.sync(match.board());
    this.refresh();
    this.camera.reset();
    this.recenter(true);
    // What players are handed dies with this game, so a late answer can't land in the next one.
    const live = f => (...args) => this.players === players && f(...args);
    const control = {
      match: live(() => this.match),
      end: live(end => this.conclude(end, { overrule: true })),
      freeze: live(on => { this.frozen = on; if (on) this.clearSelection(); this.refresh(); }),
      replace: live(next => this.replace(next)),
    };
    for (const c of ['w', 'b']) players[c].start?.(c, live(move => this.submit(c, move)), live(text => this.speak(c, text)), control);
    this.next();
  }
  stop() { // leave nothing behind
    this.token++;
    clearTimeout(this.passTimer);
    clearTimeout(this.toastTimer);
    this.hush();
    if (this.players) for (const p of new Set(Object.values(this.players))) p.stop();
    this.players = this.match = null;
    this.busy = this.frozen = false;
    this.toast.hidden = true;
    this.setNotice(null);
    this.winner.replaceChildren();
    document.title = 'Buzzkill';
    this.clearSelection();
    closeDialog();
    this.board.sync([]);
    this.root.hidden = true;
  }
  get myTurn() { return !!this.match && !this.busy && !this.frozen && !this.match.result() && this.players[this.match.turn].kind === 'local'; }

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
    this.showPressed(type);
  }
  tapAt(x, y, pointer) {
    if (!this.match || this.busy) return;
    const cell = this.board.cellAt(x, y), move = this.targets.get(cell);
    if (move && this.myTurn) return this.settings.get('confirm') ?? pointer !== 'mouse' ? this.hold(move) : this.submit(this.match.turn, move); // on for touch, off for a mouse
    const stack = this.match.board().find(c => `${c.q},${c.r}` === cell)?.stack, id = stack?.at(-1);
    const again = id && this.picked?.id === id;
    const moves = id && !again && this.myTurn ? this.match.moves().filter(m => m.from === cell && m.id === id) : [];
    if (moves.length) this.choose({ id }, moves);
    else if (this.match.result()) this.stack.hidden = true; // keep the ring around the trapped queen
    else this.clearSelection();
    if (stack?.length > 1 && !again) this.showStack(stack);
  }
  showStack(stack) {
    this.stack.replaceChildren(el('strong', {}, 'Top to bottom'), el('ol', {}, ...stack.toReversed().map(id => el('li', {}, `${SIDE[id[0]]} ${BUG_NAMES[id[1]]}`))));
    this.stack.hidden = false;
  }
  hold(move) { // show it, but wait for Confirm
    this.waiting = move;
    this.board.preview(move.id, move.to);
    this.confirmBar.hidden = false;
  }
  confirm() {
    const move = this.waiting;
    if (move && this.myTurn) this.submit(this.match.turn, move);
  }

  // --- playing ---
  // The one way in for every kind of player. False when it is not their turn or the move is illegal.
  submit(color, move) {
    if (!this.match || this.busy || color !== this.match.turn) return false;
    const path = this.match.path(move);
    if (!path || !this.match.play(move)) return false;
    this.tell('moved', this.match.history.at(-1));
    this.after(move, path);
    return true;
  }
  tell(event, ...args) { for (const p of new Set(Object.values(this.players))) p[event]?.(...args, this.match); }
  async after(move, path) {
    const token = this.token, id = typeof move === 'string' ? move.slice(0, move.search(/[@:]/)) : move.id;
    this.clearSelection();
    this.busy = true;
    this.refresh();
    await this.board.animate(id, path);
    if (token !== this.token) return;
    this.busy = false;
    this.board.sync(this.match.board());
    this.camera.frameIfNeeded(this.corners(), this.insets());
    this.refresh();
    this.next();
  }
  next() {
    const { match, token } = this;
    if (match.result()) return this.finish();
    const color = match.turn;
    if (match.moves()[0].pass) { // stuck: pass by itself
      this.busy = true;
      this.say(`${this.names[color]} (${SIDE[color]}) ${color === this.mine ? 'have' : 'has'} no legal move. Turn passed.`);
      this.passTimer = setTimeout(() => {
        match.play({ pass: true });
        this.tell('moved', 'pass');
        this.busy = false;
        this.refresh();
        this.next();
      }, UI.passDelayMs);
      return;
    }
    if (match.mustPlaceQueen() && this.players[color].kind === 'local') this.say(`${this.names[color]} (${SIDE[color]}) must place the queen now.`);
    if (color === this.mine && match.ply && this.players[other(color)].kind === 'remote') sound('turn');
    if (token === this.token) this.players[color].turn(match);
  }
  finish() {
    this.clearSelection();
    closeDialog();
    const end = this.match.result(), { winner, reason } = end;
    this.tell('ended', end);
    this.hooks.ended?.(end, this.players);
    this.hush();
    const talker = Object.values(this.players).find(p => p.lastWord), word = talker?.lastWord(end);
    const stopped = reason === 'lost' || reason === 'broken', friend = this.names[other(this.mine ?? 'w')];
    const why = {
      lost: () => 'You were cut off from each other, so nobody wins this one.',
      left: () => (end.by === this.mine ? `You were gone too long, so ${friend} took the win.` : `${friend} was gone too long.`),
      broken: () => 'The two boards stopped matching, so nobody wins this one.',
      queen: () => `${SIDE[other(winner)]}'s queen is surrounded.`,
      resign: () => `${this.names[end.by]} (${SIDE[end.by]}) resigned.`,
      bothQueens: () => 'Both queens were surrounded at once.',
      repetition: () => 'The same position came up 3 times.',
      agreed: () => 'Both players agreed to a draw.',
    }[reason]();
    this.winner.replaceChildren(...[
      el('h2', {}, winner ? `${this.names[winner]} ${winner === this.mine ? 'win' : 'wins'}!` : stopped ? 'Game stopped' : "It's a draw"),
      el('p', {}, why),
      word && el('div', { class: 'last-word' }, portrait(talker.bot.id), el('p', {}, word)),
      ...(this.online?.winner(end) ?? []),
      el('div', { class: 'choices' }, !this.online && button('Play again', () => this.hooks.again(), { class: 'main' }), button('Main menu', () => this.hooks.menu()))].filter(Boolean));
    this.winner.hidden = false;
    this.bottomTray.hidden = true;
    this.refresh();
    const queens = this.match.board().filter(c => c.stack.some(id => id[1] === 'Q' && this.match.queenSides(id[0]) === 6));
    this.board.mark(queens.map(c => ({ cell: `${c.q},${c.r}`, kind: 'ring' })));
    this.camera.frameIfNeeded(this.corners(), this.insets());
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
    const choice = await ask({ title: 'Menu', buttons: [{ label: 'Keep playing', value: null, main: true }, ...(this.online?.menu() ?? []), !over && { label: 'Resign', value: 'resign' }, { label: 'Settings', value: 'settings' }, { label: 'Leave game', value: 'leave' }].filter(Boolean) });
    if (choice === 'settings') return this.hooks.settings();
    if (choice === 'leave') {
      if (over || await ask({ title: 'Leave this game?', text: this.online?.leaving ?? 'It will not be saved.', buttons: [{ label: 'Stay', value: null }, { label: 'Leave', value: true, main: true }] })) {
        if (this.online && !this.match.result()) this.resign(this.mine);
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
  replace(match) { // the same game, put back to an agreed position
    clearTimeout(this.passTimer);
    this.token++;
    this.busy = this.frozen = false;
    this.match = match;
    closeDialog();
    this.clearSelection();
    this.winner.hidden = true;
    this.bottomTray.hidden = false;
    this.board.sync(match.board());
    this.say('The two boards got out of step, so the last move was taken back.');
    this.refresh();
    this.next();
  }
  cutShort() { // over, though nobody just moved
    clearTimeout(this.passTimer);
    this.token++; // any move still in the air stops here
    this.busy = this.frozen = false;
    this.board.sync(this.match.board());
    this.finish();
  }

  // --- drawing ---
  buildTray(color, box) {
    const buttons = new Map(), sides = el('span', { class: 'queen' });
    for (const type of Object.keys(this.match.hands()[color])) {
      buttons.set(type, el('button', { type: 'button', class: 'bug-button', 'aria-pressed': 'false', onclick: () => this.pickFromHand(color, type) }, bugIcon(type, color), el('span', { class: 'count' })));
    }
    box.replaceChildren(
      el('div', { class: 'who' }, el('span', { class: 'name' }, `${this.names[color]} (${SIDE[color]})`), sides),
      el('div', { class: 'tray', role: 'group', 'aria-label': `${SIDE[color]} bugs in hand` }, ...buttons.values()));
    this.trays[color] = { box, buttons, sides };
  }
  refresh() {
    const { match } = this, end = match.result(), hands = match.hands();
    const name = this.names[match.turn], side = SIDE[match.turn], kind = this.players[match.turn].kind;
    this.status.textContent = end ? 'Game over' : kind === 'bot' ? `${name} is thinking` : this.frozen ? 'Checking the board' : match.turn === this.mine ? `Your turn (${side})` : `${name} (${side}) to move`;
    const online = Object.values(this.players).some(p => p.kind === 'remote');
    document.title = online && !end && match.turn === this.mine ? 'Your turn - Buzzkill' : 'Buzzkill';
    this.turnNo.textContent = `Turn ${match.turnNumber}`;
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
  insets() { return { top: this.top.offsetHeight, bottom: this.bottom.offsetHeight, left: 0, right: 0 }; } // what the controls cover
  recenter(instant = false) { this.camera.frame(this.corners(), this.insets(), { instant }); }
}
