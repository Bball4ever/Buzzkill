// Finished games, kept in this browser to watch again.
import { LIBRARY } from '../config.js';
import { Match } from '../game/match.js';
import { cleanName } from '../net/protocol.js';
import { localPlayer } from '../players/local.js';
import { button } from './app.js';
import { ask } from './dialog.js';
import { el } from './dom.js';
import { readStore, writeStore } from './settings.js';

const KEY = 'buzzkill.library', KINDS = { bot: 'Bot', same: 'Same screen', friend: 'Friend', daily: 'Daily' };
const isColor = c => c === 'w' || c === 'b';
const pastPlayer = () => ({ kind: 'past', turn() {}, stop() {} });

// Only the shape is checked here, so a long list opens fast. The moves are checked when a game is opened.
function check(g) {
  if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !Object.hasOwn(KINDS, g.kind) || typeof g.text !== 'string' || !Number.isFinite(g.at) || !g.end || typeof g.end !== 'object') return null;
  const mine = isColor(g.mine) ? g.mine : null, name = c => (c === mine ? 'You' : cleanName(g.names?.[c]));
  return { id: g.id, kind: g.kind, at: g.at, text: g.text, mine, end: g.end, names: { w: name('w'), b: name('b') } };
}
const load = () => { const all = readStore(KEY); return Array.isArray(all) ? all.map(check).filter(Boolean) : []; };
function open(g) { // the match, over in the same way, or null when damaged
  const match = Match.fromText(g.text);
  if (!match) return null;
  if (!match.result()) match.conclude(g.end);
  return match.result() && match.ply ? match : null;
}
const day = at => { const d = new Date(at); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };

export class Library {
  constructor(app) { this.app = app; }
  keep(game) { // { id, kind, names, mine, text, end }. The same game again only replaces its ending
    const all = load(), old = all.find(g => g.id === game.id);
    if (old) writeStore(KEY, all.map(g => (g === old ? { ...game, at: old.at } : g)));
    else writeStore(KEY, [{ ...game, at: Date.now() }, ...all].slice(0, LIBRARY.keep));
  }
  show() {
    const { app } = this, games = load();
    app.game.stop();
    app.online.leave();
    app.show(
      el('h1', {}, 'Game Library'),
      el('p', {}, games.length ? 'Pick a game to watch it again.' : 'Games you finish are kept here, so you can watch them again.'),
      el('div', { class: 'dailies library' }, ...games.map(g => this.row(g))),
      games.length > 0 && el('p', { class: 'small' }, `Kept on this device, up to ${LIBRARY.keep} games. Clearing your browser removes them.`),
      el('div', { class: 'choices stay' }, button('Back', () => app.showMenu())));
  }
  row(g) {
    const { winner } = g.end, title = g.mine ? g.names[g.mine === 'w' ? 'b' : 'w'] : `${g.names.w} and ${g.names.b}`, moves = g.text.split('|')[2]?.split(';').length ?? 0;
    const state = !isColor(winner) ? (['lost', 'broken'].includes(g.end.reason) ? 'Stopped' : 'Draw') : g.mine ? (winner === g.mine ? 'You won' : 'You lost') : `${g.names[winner]} won`;
    return el('div', { class: 'daily' },
      el('button', { type: 'button', class: 'open', onclick: () => this.watch(g) }, el('strong', {}, title), el('span', {}, state), el('span', { class: 'small' }, `${KINDS[g.kind]}, ${day(g.at)}, ${moves} ${moves === 1 ? 'move' : 'moves'}`)),
      button('Remove', () => this.remove(g), { 'aria-label': `Remove the game with ${title}` }));
  }
  async remove(g) {
    if (!await ask({ title: 'Remove this game?', text: 'It will be gone from this device.', buttons: [{ label: 'Keep it', value: null }, { label: 'Remove it', value: true, main: true }] })) return;
    writeStore(KEY, load().filter(x => x.id !== g.id));
    this.show();
  }
  watch(g) {
    const { app } = this, match = open(g);
    if (!match) return void ask({ title: "This game can't be opened", text: 'Its moves are damaged. You can remove it from the list.', buttons: [{ label: 'OK', value: true, main: true }] });
    const seat = c => (!g.mine || g.mine === c ? localPlayer() : pastPlayer());
    app.page.hidden = true;
    app.game.start({ match, names: g.names, bottom: g.mine ?? 'w', players: { w: seat('w'), b: seat('b') }, past: true });
    app.game.startReview();
  }
}
