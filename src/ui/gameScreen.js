// One game on screen: turns taps into moves for the match, and shows what the match says.
import { BUG_NAMES, CAMERA, UI } from '../config.js';
import { Match } from '../game/match.js';
import { attachInput } from '../view/input.js';
import { el } from './dom.js';

const SIDE = { w: 'White', b: 'Black' };
const REASON = { queen: 'the queen is surrounded', resign: 'the other side resigned', bothQueens: 'both queens are surrounded', repetition: 'the same position came up 3 times', agreed: 'both players agreed' };

export class GameScreen {
  constructor(root, stage, camera, board) {
    Object.assign(this, { stage, camera, board });
    this.token = 0; // changes with every new game, so late callbacks know to stop
    this.status = el('div', { class: 'status', role: 'status' });
    this.toast = el('div', { class: 'toast', role: 'alert', hidden: true });
    this.stack = el('div', { class: 'stack', hidden: true });
    this.tray = el('div', { class: 'tray' });
    this.tools = el('div', { class: 'tools' },
      el('button', { type: 'button', onclick: () => this.recenter() }, 'Re-center'),
      el('button', { type: 'button', onclick: () => this.newGame() }, 'New game'));
    this.root = el('div', { class: 'hud' }, el('div', { class: 'top' }, this.status, this.tools), this.toast, this.stack, this.tray);
    root.append(this.root);
    attachInput(stage.engine.getRenderingCanvas(), camera, (x, y) => this.tapAt(x, y));
  }

  newGame(match = new Match('MLP')) {
    this.token++;
    clearTimeout(this.passTimer);
    clearTimeout(this.toastTimer);
    this.match = match;
    this.busy = false;
    this.toast.hidden = true;
    this.clearSelection();
    this.board.sync(match.board());
    this.refresh();
    this.camera.reset();
    this.recenter(true);
    this.next();
  }

  // --- choosing ---
  clearSelection() {
    this.picked = null; // { id, cell } for a bug on the table, { type } for one in hand
    this.targets = new Map(); // cell -> move
    this.board.lift(null);
    this.board.mark([]);
    this.stack.hidden = true;
    for (const b of this.tray.children) b.setAttribute('aria-pressed', 'false');
  }
  choose(picked, moves) {
    this.clearSelection();
    this.picked = picked;
    this.targets = new Map(moves.map(m => [m.to, m]));
    if (picked.id) this.board.lift(picked.id);
    this.board.mark(moves.map(m => ({ cell: m.to, kind: m.by ? 'throw' : 'walk' })));
  }
  pickFromHand(type) {
    if (this.busy) return;
    if (this.picked?.type === type) return this.clearSelection();
    this.choose({ type }, this.match.moves().filter(m => m.from === null && m.id[1] === type));
    for (const b of this.tray.children) b.setAttribute('aria-pressed', String(b.dataset.type === type));
  }
  tapAt(x, y) {
    if (this.busy) return;
    const cell = this.board.cellAt(x, y), move = this.targets.get(cell);
    if (move) return this.submit(move);
    const stack = this.match.board().find(c => `${c.q},${c.r}` === cell)?.stack, id = stack?.at(-1);
    const again = id && this.picked?.id === id;
    const moves = id && !again ? this.match.moves().filter(m => m.from === cell && m.id === id) : [];
    if (moves.length) this.choose({ id, cell }, moves);
    else this.clearSelection();
    if (stack?.length > 1 && !again) this.showStack(stack);
  }
  showStack(stack) {
    this.stack.replaceChildren(el('strong', {}, 'Top to bottom'), el('ol', {}, ...stack.toReversed().map(id => el('li', {}, `${SIDE[id[0]]} ${BUG_NAMES[id[1]]}`))));
    this.stack.hidden = false;
  }

  // --- playing ---
  async submit(move) {
    const token = this.token, path = this.match.path(move);
    if (!this.match.play(move)) return false;
    this.clearSelection();
    this.busy = true;
    this.refresh();
    if (path) await this.board.animate(move.id, path);
    if (token !== this.token) return true;
    this.busy = false;
    this.board.sync(this.match.board());
    this.camera.frameIfNeeded(this.corners(), this.insets());
    this.refresh();
    this.next();
    return true;
  }
  next() { // pass by itself when the side to move is stuck
    if (this.match.result() || !this.match.moves()[0].pass) return;
    this.busy = true;
    this.say(`${SIDE[this.match.turn]} has no legal move. Turn passed.`);
    this.passTimer = setTimeout(() => {
      this.match.play({ pass: true });
      this.busy = false;
      this.refresh();
      this.next();
    }, UI.passDelayMs);
  }
  say(text) {
    this.toast.textContent = text;
    this.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { this.toast.hidden = true; }, UI.toastMs);
  }

  // --- drawing ---
  refresh() {
    const { match } = this, end = match.result();
    this.status.textContent = !end ? `${SIDE[match.turn]} to move` : end.winner ? `${SIDE[end.winner]} wins: ${REASON[end.reason]}` : `Draw: ${REASON[end.reason]}`;
    const types = this.busy ? [] : [...new Set(match.moves().filter(m => m.from === null).map(m => m.id[1]))];
    if (this.busy && !end) { for (const b of this.tray.children) b.disabled = true; return; } // keep its size while a bug moves
    this.tray.replaceChildren(...types.map(t => el('button', { type: 'button', 'data-type': t, 'aria-pressed': 'false', onclick: () => this.pickFromHand(t) }, BUG_NAMES[t])));
  }
  corners() { return this.board.corners(CAMERA.framePadding); }
  insets() { // the part of the screen the controls cover
    const box = this.root.getBoundingClientRect(), top = this.root.querySelector('.top').getBoundingClientRect(), tray = this.tray.getBoundingClientRect();
    return { top: top.bottom - box.top, bottom: box.bottom - Math.min(tray.top, box.bottom), left: 0, right: 0 };
  }
  recenter(instant = false) { this.camera.frame(this.corners(), this.insets(), { instant }); }
}
