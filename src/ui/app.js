// Moves between the menu, game setup and the game.
import { BOTS, BUG_NAMES, TIMES } from '../config.js';
import { botPlayer } from '../players/bot.js';
import { localPlayer } from '../players/local.js';
import { attachInput } from '../view/input.js';
import { watchSpeed } from '../view/fps.js';
import { Daily } from './daily.js';
import { ask } from './dialog.js';
import { el } from './dom.js';
import { Friends } from './friends.js';
import { GameScreen } from './gameScreen.js';
import { Library } from './library.js';
import { howToPlay } from './howTo.js';
import { bugIcon } from './icons.js';
import { Online, param } from './online.js';
import { attachKeys } from './keys.js';
import { LINES } from '../bots/lines.js';
import { portrait } from './portraits.js';
import { startTutorial } from './tutorial.js';
import { addResult, recordText } from './record.js';

export const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, label);
const toggle = (label, on, change, icon) => el('label', { class: 'switch' }, icon, el('span', {}, label), el('input', { type: 'checkbox', role: 'switch', checked: on, onchange: e => change(e.target.checked) }));
export const pick = (label, name, options, value, change) => el('fieldset', {}, el('legend', {}, label),
  el('div', { class: 'options' }, ...options.map(([v, text]) => el('label', {}, el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => change(v) }), el('span', {}, text)))));

export class App {
  constructor({ root, stage, camera, board, settings }) {
    Object.assign(this, { stage, board, camera, settings });
    this.setup = { bugs: { M: true, L: true, P: true }, white: 'random', time: 'none', bot: BOTS[0].id }; // remembered while the page is open
    this.page = el('main', { class: 'page' });
    root.append(this.page);
    this.game = new GameScreen({
      root, stage, camera, board, settings,
      hooks: { again: () => this.begin(), menu: () => this.showMenu(), settings: () => this.showSettings(), how: () => this.showRules(),
        ended: (end, players) => this.keepScore(end, players), keep: g => this.library.keep(g), library: () => this.library.show() },
    });
    this.library = new Library(this);
    this.online = new Online(this);
    this.daily = new Daily(this);
    this.friends = new Friends(this, param('net'));
    attachInput(stage.engine.getRenderingCanvas(), camera, (x, y, pointer) => this.game.tapAt(x, y, pointer));
    attachKeys(this);
    const apply = () => { stage.setLow(settings.get('graphics') === 'low'); const on = settings.get('reducedMotion'); board.setReducedMotion(on); camera.setReducedMotion(on); };
    settings.onChange(key => { apply(); if (key === 'confirm') this.game.clearSelection(); });
    apply();
  }
  watchSpeed() {
    const { settings } = this, tick = watchSpeed(() => this.tooSlow());
    this.stage.watch((now, drawn) => tick(now, drawn && !!this.game.match && settings.get('graphics') === 'high' && !settings.get('autoLow')));
  }
  tooSlow() { // once ever; after that it is the player's own choice
    const { settings } = this;
    if (settings.get('autoLow') || settings.get('graphics') === 'low') return;
    settings.set('autoLow', true);
    settings.set('graphics', 'low');
    this.game.say('The game was running slowly, so graphics are now on Low. You can change it back in Settings.');
  }
  show(...kids) {
    this.page.replaceChildren(el('div', { class: 'panel' }, ...kids));
    this.page.hidden = false;
  }
  showMenu() {
    this.game.stop();
    this.online.leave();
    const choices = el('div', { class: 'choices tall' }, button('Play a Bot', () => this.showBots(), { class: 'main' }), button('Play a Friend', () => this.online.start()), this.daily.menuButton(), button('Same Screen', () => this.showSetup('same')),
      el('div', { class: 'pair' }, button('How to Play', () => this.showHowTo()), button('Tutorial', () => startTutorial(this))), el('div', { class: 'pair' }, button('Game Library', () => this.library.show()), button('Settings', () => this.showSettings())));
    this.show(
      el('h1', {}, 'Buzzkill'),
      el('p', {}, "Trap the other queen before they trap yours."),
      choices);
    this.online.offerReturn(choices);
  }
  showHowTo() {
    this.show(el('h1', {}, 'How to Play'), howToPlay(),
      el('div', { class: 'choices stay' }, button('Back', () => this.showMenu()), button('Try the tutorial', () => startTutorial(this), { class: 'main' })));
    this.page.scrollTop = 0;
  }
  showRules() { return ask({ title: 'How to Play', body: howToPlay(), buttons: [{ label: 'Back to the game', value: true, main: true }] }); }
  showBots() {
    this.show(
      el('h1', {}, 'Pick an opponent'),
      el('div', { class: 'bots' }, ...BOTS.map(b => el('button', { type: 'button', class: 'bot', onclick: () => { this.setup.bot = b.id; this.showSetup('bot'); } },
        portrait(b.id),
        el('span', { class: 'about' }, el('strong', {}, b.name), el('span', { class: 'level' }, b.level), el('span', { class: 'intro' }, LINES[b.id].intro), el('span', { class: 'record' }, recordText(b.id)))))),
      el('div', { class: 'choices' }, button('Back', () => this.showMenu())));
  }
  keepScore(end, players) { // leaving a game early doesn't count; resigning does
    const c = ['w', 'b'].find(x => players[x].kind === 'bot');
    if (c) addResult(players[c].bot.id, !end.winner ? 'drawn' : end.winner === c ? 'lost' : 'won');
  }
  showSetup(mode) {
    const { setup } = this, [one, two] = this.seats(mode);
    this.mode = mode;
    this.show(
      mode === 'bot' ? el('div', { class: 'versus' }, portrait(this.bot.id), el('div', {}, el('h1', {}, this.bot.name), el('p', {}, `${this.bot.level}. ${recordText(this.bot.id)}.`))) : el('div', {}, el('h1', {}, 'Same Screen'), el('p', {}, 'Two players, one device.')),
      this.bugSwitches(),
      pick('Who plays White? White goes first.', 'white', [['random', 'Random'], ['1', one], ['2', two]], setup.white, v => { setup.white = v; }),
      this.timePicker(),
      el('div', { class: 'choices' }, button('Back', () => (mode === 'bot' ? this.showBots() : this.showMenu())), button('Start game', () => this.begin(), { class: 'main' })));
  }
  bugSwitches() {
    const { bugs } = this.setup;
    return el('fieldset', {}, el('legend', {}, 'Extra bugs'), ...['M', 'L', 'P'].map(t => toggle(BUG_NAMES[t], bugs[t], on => { bugs[t] = on; }, bugIcon(t, 'w'))));
  }
  timePicker() {
    const { setup } = this, note = el('p', { class: 'small', role: 'status' });
    const explain = () => { const t = TIMES.find(x => x.id === setup.time); note.textContent = t.minutes ? `${t.minutes} minutes each for the whole game, plus ${t.add} seconds back after every move. Run out and you lose.` : 'Take as long as you like.'; };
    explain();
    return el('div', { class: 'times' }, pick('Time limit', 'time', TIMES.map(t => [t.id, t.name]), setup.time, v => { setup.time = v; explain(); }), note);
  }
  get expansions() { return ['M', 'L', 'P'].filter(t => this.setup.bugs[t]).join(''); }
  get bot() { return BOTS.find(b => b.id === this.setup.bot); }
  seats(mode) { return mode === 'bot' ? ['You', this.bot.name] : ['Player 1', 'Player 2']; }
  begin() { // also "Play again": same choices, and a random colour is drawn afresh
    const { setup } = this, first = setup.white === 'random' ? (Math.random() < 0.5 ? '1' : '2') : setup.white;
    const { expansions } = this, [one, two] = this.seats(this.mode), mine = first === '1' ? 'w' : 'b';
    const second = this.mode === 'bot' ? botPlayer(this.bot) : localPlayer();
    this.page.hidden = true;
    this.game.start({
      expansions,
      record: { kind: this.mode },
      time: setup.time,
      bottom: this.mode === 'bot' ? mine : 'w',
      names: mine === 'w' ? { w: one, b: two } : { w: two, b: one },
      players: mine === 'w' ? { w: localPlayer(), b: second } : { w: second, b: localPlayer() },
    });
  }
  startSameScreen({ names = { w: 'Player 1', b: 'Player 2' }, ...rest }) {
    this.mode = 'same';
    this.page.hidden = true;
    this.game.start({ ...rest, names, players: { w: localPlayer(), b: localPlayer() } });
  }
  showSettings() {
    const { settings } = this, flip = (label, key) => toggle(label, settings.get(key) ?? matchMedia('(pointer: coarse)').matches, on => settings.set(key, on));
    return ask({
      title: 'Settings',
      body: el('div', {}, flip('Sound', 'sound'), flip('Confirm each move', 'confirm'), flip('Tips when you tap a bug', 'tips'), flip('Reduced motion', 'reducedMotion'),
        pick('Graphics', 'graphics', [['high', 'High'], ['low', 'Low']], settings.get('graphics'), v => settings.set('graphics', v))),
      buttons: [{ label: 'Done', value: true, main: true }],
    });
  }
}
