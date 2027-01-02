// Daily games: the list, starting one, opening a link somebody sent, and sending your move back as a link.
import { BUG_NAMES, DAILY } from '../config.js';
import { compare, dueAt, isLate, newId, other, readDaily, writeDaily } from '../game/daily.js';
import { Match } from '../game/match.js';
import { cleanName } from '../net/protocol.js';
import { localPlayer } from '../players/local.js';
import { gameText } from '../rules/notation.js';
import { button, pick } from './app.js';
import { ask } from './dialog.js';
import { el } from './dom.js';
import { linkBox, linkTo } from './linkBox.js';
import { readStore, writeStore } from './settings.js';

const START = 'buzzkill.daily.', HASH = '#daily=', REPLAY_MS = 600;
const SIDE = { w: 'White', b: 'Black' };
const isColor = c => c === 'w' || c === 'b';
const daysName = d => DAILY.days.find(x => x.id === d).name;
const lastMover = m => { const i = m.history.findLastIndex(x => x !== 'pass'); return i < 0 ? null : i % 2 ? 'b' : 'w'; };

// --- kept in this browser, as the link itself, so it is checked again every time it is read ---
function load(id) { // { ...game, color, sent } or null
  const s = readStore(START + id), g = s && readDaily(s.link);
  return g && g.id === id && isColor(s.color) ? { ...g, color: s.color, sent: s.sent === true } : null;
}
const save = g => writeStore(START + g.id, { link: writeDaily(g), color: g.color, sent: g.sent });
const forget = id => { try { localStorage.removeItem(START + id); } catch { /* storage blocked */ } };
function all() {
  let keys = [];
  try { keys = Object.keys(localStorage).filter(k => k.startsWith(START)); } catch { /* storage blocked */ }
  const games = [];
  for (const k of keys) {
    const g = load(k.slice(START.length));
    if (!g || (g.match.result() && Date.now() - g.at > DAILY.keepMs)) forget(k.slice(START.length));
    else games.push(g);
  }
  const rank = g => (g.match.result() ? 2 : g.match.turn === g.color ? 0 : 1);
  return games.sort((a, b) => rank(a) - rank(b) || b.at - a.at);
}
function timeLeft(g) {
  if (!g.days || !g.match.ply) return '';
  const h = Math.floor((dueAt(g) - Date.now()) / 3600_000);
  return h < 0 ? 'Time is up' : h < 1 ? 'Under an hour left' : h < 48 ? `${h} ${h === 1 ? 'hour' : 'hours'} left` : `${Math.floor(h / 24)} days left`;
}

export class Daily {
  constructor(app) {
    this.app = app;
    this.white = 'random';
    this.days = 3;
    addEventListener('hashchange', () => this.openLink());
  }
  friend(g) { return cleanName(g.names[other(g.color)]); }
  menuButton() {
    const n = all().filter(g => !g.match.result() && g.match.turn === g.color).length;
    return button(n ? `Daily Games (${n} waiting for you)` : 'Daily Games', () => this.showList());
  }

  // --- the list, and a new game ---
  showList() {
    const { app } = this, games = all();
    app.show(
      el('h1', {}, 'Daily Games'),
      el('p', {}, 'Play over days. Make your move, then send it to your friend as a link.'),
      el('div', { class: 'dailies' }, ...games.map(g => this.row(g))),
      el('div', { class: 'choices' }, button('Back', () => app.showMenu()), button('New daily game', () => this.showSetup(), { class: 'main' })));
  }
  row(g) {
    const name = this.friend(g), end = g.match.result(), mine = g.match.turn === g.color;
    const state = end ? (end.winner ? (end.winner === g.color ? 'You won' : 'You lost') : 'Draw') : mine ? 'Your turn' : g.sent ? `Waiting for ${name}` : 'Not sent yet';
    return el('div', { class: 'daily' },
      el('button', { type: 'button', class: !end && mine ? 'open main' : 'open', onclick: () => this.open(g) }, el('strong', {}, name), el('span', {}, state), !end && el('span', { class: 'small' }, timeLeft(g))),
      button('Remove', async () => {
        if (!await ask({ title: 'Remove this game?', text: 'It will be gone from this device.', buttons: [{ label: 'Keep it', value: null }, { label: 'Remove it', value: true, main: true }] })) return;
        forget(g.id);
        this.showList();
      }, { 'aria-label': `Remove the game with ${name}` }));
  }
  showSetup() {
    const { app } = this;
    app.show(
      el('h1', {}, 'New daily game'),
      app.online.nameBox(),
      app.bugSwitches(),
      pick('Who plays White? White goes first.', 'white', [['random', 'Random'], ['w', 'You'], ['b', 'Friend']], this.white, v => { this.white = v; }),
      pick('Time for each move', 'days', DAILY.days.map(d => [String(d.id), d.name]), String(this.days), v => { this.days = Number(v); }),
      el('p', { class: 'small' }, 'Games are kept on this device. Clearing your browser removes them.'),
      el('div', { class: 'choices' }, button('Back', () => this.showList()), button('Start', () => this.create(), { class: 'main' })));
  }
  create() {
    const color = this.white === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : this.white;
    const g = { id: newId(), days: this.days, at: Date.now(), names: { w: '', b: '' }, match: new Match(this.app.expansions), color, sent: false };
    save(g);
    this.open(g);
  }

  // --- a link somebody sent ---
  async openLink() {
    if (!location.hash.startsWith(HASH)) return;
    const { app } = this, theirs = readDaily(location.hash.slice(HASH.length));
    history.replaceState(null, '', location.pathname + location.search); // it is used up
    if (app.game.match && !app.game.match.result() && !this.playing && !await ask({ title: 'Open your daily game?', text: 'You will leave the one you are playing.', buttons: [{ label: 'Stay', value: null }, { label: 'Open it', value: true, main: true }] })) return;
    app.game.stop();
    app.online.leave();
    if (!theirs) return this.sorry("This link isn't complete", 'Copy the whole link, or ask your friend to send it again.');
    theirs.at = Math.min(theirs.at, Date.now()); // their clock may be ahead
    const mine = load(theirs.id);
    if (!mine) return this.welcome(theirs);
    const what = compare(theirs, mine, mine.color);
    if (what === 'wrong') return this.sorry("This link doesn't match your game", 'Something in it changed since your last move. Your own copy is safe.', mine);
    const names = { ...mine.names, [other(mine.color)]: theirs.names[other(mine.color)] || mine.names[other(mine.color)] };
    const g = what === 'new' ? { ...mine, match: theirs.match, at: theirs.at, names, sent: false } : { ...mine, names };
    save(g);
    this.open(g);
    if (what === 'old') app.game.say('That link was an old one. Here is the newest move.');
    else if (what === 'same' && g.match.turn !== g.color && !g.match.result()) app.game.say(`This link is for ${this.friend(g)}. It's their turn.`);
  }
  welcome(theirs) { // the first time we see this game: the link was sent to whoever moves next
    const { match, days } = theirs, end = match.result();
    const color = end?.by ? (end.reason === 'resign' ? other(end.by) : end.by) : end ? other(lastMover(match)) : match.turn;
    const g = { ...theirs, color, sent: false }, extras = [...match.expansions].map(t => BUG_NAMES[t]);
    this.app.show(
      el('h1', {}, 'Daily game'),
      el('p', {}, `${this.friend(g)} wants to play you at Buzzkill, one move at a time. You are ${SIDE[color]}.`),
      el('p', {}, days ? `You each get ${daysName(days)} for every move.` : 'There is no time limit.', extras.length ? ` Extra bugs: ${extras.join(', ')}.` : ' No extra bugs.'),
      this.app.online.nameBox(),
      el('div', { class: 'choices' }, button('Main menu', () => this.app.showMenu()), button('Play', () => { save(g); this.open(g); }, { class: 'main' })));
  }
  sorry(title, text, mine) {
    this.app.show(el('h1', {}, title), el('p', { role: 'alert' }, text),
      el('div', { class: 'choices' }, button('Main menu', () => this.app.showMenu()), mine && button('Open my copy', () => this.open(mine), { class: 'main' })));
  }

  // --- at the table ---
  get playing() { return !!this.app.game.online?.keeps && !!this.app.game.match; }
  open(g) {
    const { app } = this, { game } = app, mine = g.color, theirs = other(mine), name = this.friend(g);
    g.names = { ...g.names, [mine]: app.online.name || g.names[mine] };
    // Start just before their last move, and let it play, so you see what they did.
    const full = g.match, wasOver = !!full.result(), history = [...full.history], coming = [];
    let at = history.length;
    if (!full.result()?.by && lastMover(full) === theirs) {
      while (at && (history[at - 1] === 'pass' || (at % 2 ? 'w' : 'b') === theirs)) { at--; if (history[at] !== 'pass') coming.unshift(history[at]); }
    }
    const match = coming.length ? Match.fromText(gameText(full.expansions, history.slice(0, at))) : full;
    const current = () => ({ ...g, match: game.match.ply < full.ply ? full : game.match }); // never without the move still being shown
    const keep = () => { g.at = Date.now(); g.sent = false; save(current()); };
    const box = () => linkBox(linkTo(`daily=${writeDaily(current())}`), { label: 'Link to send', text: `Your move, ${name}!`, sent: () => { g.sent = true; save(current()); } });
    let own = false; // did the game end through something we did just now, or last time?
    const mail = {
      kind: 'mail', stop() {},
      start(color, submit) { this.submit = submit; },
      turn: () => {
        if (coming.length) return void setTimeout(() => mail.submit(coming.shift()), REPLAY_MS);
        const late = isLate(current());
        game.setNotice(
          el('p', {}, late ? `${name} has run out of time.` : `Now send this link to ${name}.`), box(),
          el('div', { class: 'choices' }, late && button('Claim the win', () => game.conclude({ reason: 'time', by: theirs }), { class: 'main' }), button('Done', () => { app.showMenu(); this.showList(); })));
        game.camera.frameIfNeeded(game.corners(), game.insets());
      },
      moved: (text, m) => { if (text !== 'pass' && (m.ply % 2 ? 'w' : 'b') === mine) keep(); },
      ended: (end, m) => {
        own = end.by ? (end.reason === 'resign') === (end.by === mine) : lastMover(m) === mine;
        game.setNotice(null);
        if (!end.by || wasOver) return;
        if (m.ply < full.ply) full.conclude(end);
        keep();
      },
    };
    app.page.hidden = true;
    game.start({
      match, bottom: mine, record: { id: g.id, kind: 'daily' }, names: { [mine]: 'You', [theirs]: name }, players: { [mine]: localPlayer(), [theirs]: mail },
      online: {
        keeps: true,
        winner: () => (own ? [el('p', {}, `Send ${name} the last link, so they see it too.`), box()] : []),
        menu: () => [], chose() {},
      },
    });
    if (isLate(g) && full.turn === mine) game.say(`You took longer than ${daysName(g.days)}, so ${name} may claim the win. You can still move.`);
  }
}
