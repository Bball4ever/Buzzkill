// Playing a friend: making a link, joining, staying in the game through a dropped line, chat, draws and rematches.
import { NET } from '../config.js';
import { connect } from '../net/connection.js';
import { cleanName, codeFromLink, randomCode } from '../net/protocol.js';
import { Session } from '../net/session.js';
import { localPlayer } from '../players/local.js';
import { remotePlayer } from '../players/remote.js';
import { button, pick } from './app.js';
import { chatBubble, createChat } from './chat.js';
import { ask, closeDialog } from './dialog.js';
import { el } from './dom.js';
import { linkBox, linkTo } from './linkBox.js';
import { forget, isLocked, load, lock, save, thisTab, unfinished } from './saved.js';
import { readStore, writeStore } from './settings.js';

const NAME_KEY = 'buzzkill.name';
const TROUBLE = {
  server: ["Can't reach the matchmaking server", 'It introduces you to your friend. Check your internet. Still trying...'],
  expired: ['Nobody is waiting here', 'The link may have expired. Ask your friend to open the game on their screen, or to send a new link.'],
  mangled: ["This link isn't complete", 'Copy the whole link, or ask your friend for a new one.'],
  silent: ["Your friend isn't answering", 'Ask them to open the game on their screen, then try again.'],
  blocked: ["Your networks won't connect directly", 'Some networks block this. Try a different one, or a phone hotspot, on either side.'],
  old: ["This browser can't play online", 'Try a newer one.'],
  full: ['This game is full', 'Two people are already playing.'],
  version: ['You have different versions of the game', 'Both of you: refresh the page, then try again.'],
  gone: ['Your friend left', 'Ask them for a new link.'],
};

// For tests, on this computer only: ?net=9100 picks a local matchmaking server, ?claim=ms shortens the wait for a claim.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const param = name => (local ? Number(new URLSearchParams(location.search).get(name)) || 0 : 0);

export class Online {
  constructor(app) {
    this.app = app;
    this.white = 'random';
    this.visit = 0; // changes with every hang-up, so anything still on its way knows to quit
    this.session = this.line = this.letGo = this.seat = null;
    if (param('claim')) NET.claimMs = param('claim');
    this.chat = createChat(id => { this.session.chat(id); this.chat.add('You', id); });
    app.game.bottom.prepend(this.chat.root);
    addEventListener('hashchange', () => this.openLink());
  }
  get name() { return cleanName(readStore(NAME_KEY), ''); }
  get friend() { return this.session.friend.name; }
  nameBox() {
    return el('label', { class: 'field' }, el('span', {}, 'Your name'),
      el('input', { type: 'text', value: this.name, placeholder: 'Friend', maxLength: NET.maxName, autocomplete: 'nickname', onchange: e => writeStore(NAME_KEY, cleanName(e.target.value, '')) }));
  }
  hangUp() {
    this.visit++;
    this.session?.close();
    this.line?.close();
    this.letGo?.();
    this.session = this.line = this.letGo = this.again = null;
    this.calm();
    this.chat.reset(false);
  }
  leave() { // on purpose: say so, and forget the game and its link
    this.session?.goodbye();
    this.hangUp();
    if (this.seat) forget(this.seat.code, this.seat.host);
    this.seat = null;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  // --- the one who invites ---
  get inGame() { return !!this.session?.round && !this.session.result; }
  get hostColor() { return (this.white === 'random' ? Math.random() < 0.5 : this.white === 'me') ? 'w' : 'b'; }
  start() { // people played before don't need a link
    const { friends } = this.app;
    if (friends.book.length) friends.show();
    else this.showSetup();
  }
  showSetup(friend = null) { // friend: someone from the list, called without a link
    const { app } = this;
    app.show(
      el('h1', {}, friend ? `Play ${friend.name}` : 'Play a Friend'),
      el('p', {}, friend ? 'Pick the game, then challenge them. They need to have the game open.' : 'Pick the game, then send your friend a link. Next time you can challenge them without one.'),
      this.nameBox(),
      app.bugSwitches(),
      pick('Who plays White? White goes first.', 'white', [['random', 'Random'], ['me', 'You'], ['friend', 'Friend']], this.white, v => { this.white = v; }),
      app.timePicker(),
      el('div', { class: 'choices' }, button('Back', () => (app.friends.book.length ? app.friends.show() : app.showMenu())), friend ? button('Challenge', () => app.friends.challenge(friend), { class: 'main' }) : button('Make a link', () => this.invite(), { class: 'main' })));
  }
  invite() {
    this.waitForFriend({ code: randomCode(), key: randomCode(), setup: { expansions: this.app.expansions, hostColor: this.hostColor, time: this.app.setup.time } });
  }
  waitForFriend({ code, key, setup, title = 'Send this link', ready = () => {} }) {
    const state = el('p', { role: 'status' }, 'Getting your link ready...'), note = el('p', { role: 'alert', class: 'note' });
    this.app.show(
      el('h1', {}, title),
      linkBox(linkTo(`play=${code}`)),
      state, note,
      el('div', { class: 'choices' }, button('Cancel', () => this.app.showMenu())));
    history.replaceState(null, '', `#play=${code}`); // so a refresh comes back here
    this.open({
      host: true, code, key, setup,
      ready: () => { state.textContent = 'Waiting for your friend. Keep this page open.'; note.replaceChildren(); ready(); },
      trouble: kind => { if (kind !== 'gone') note.replaceChildren(el('strong', {}, TROUBLE[kind][0]), ` ${TROUBLE[kind][1]}`); },
    });
  }

  // --- the one who is invited, and anyone coming back ---
  async openLink() {
    const code = codeFromLink(location.hash), { app } = this;
    if (code === null) return;
    if (app.game.match && !app.game.match.result() && !await ask({ title: 'Join a new game?', text: 'You will leave the one you are playing.', buttons: [{ label: 'Stay', value: null }, { label: 'Join', value: true, main: true }] })) return;
    app.game.stop(); // whatever was going on
    this.hangUp();
    if (!code) return this.fail('mangled');
    app.show(el('p', { role: 'status' }, 'Opening the game...'));
    const { visit } = this, before = thisTab(code);
    for (const host of before === false ? [false, true] : [true, false]) {
      const saved = load(code, host);
      if (!saved || (!saved.round && !host)) continue;
      const letGo = await lock(code, host, host === before ? 3000 : 300); // after a refresh the old page may need a moment to let go
      if (visit !== this.visit) return letGo?.();
      if (!letGo) continue; // another tab is playing that seat
      letGo();
      if (!saved.round) return this.waitForFriend(saved);
      return this.open({ ...saved, saved, ready() {}, trouble() {} });
    }
    app.show(el('h1', {}, 'Join the game'), el('p', {}, 'A friend wants to play you at Buzzkill.'), this.nameBox(),
      el('div', { class: 'choices' }, button('Main menu', () => app.showMenu()), button('Join', () => this.join(code), { class: 'main' })));
  }
  accept(code) { // a friend's challenge, and we said yes
    history.replaceState(null, '', `#play=${code}`);
    this.join(code);
  }
  join(code) {
    this.app.show(el('h1', {}, 'Connecting...'), el('p', { role: 'status' }, "Finding your friend's table."), el('div', { class: 'choices' }, button('Cancel', () => this.app.showMenu())));
    // The same key every time, so a second try isn't taken for a third person. Unless another tab here is that friend.
    this.open({ host: false, code, key: load(code, false)?.key ?? randomCode(), ready() {}, trouble: kind => this.fail(kind, () => this.join(code)) });
  }
  fail(kind, again) {
    this.app.game.stop();
    this.hangUp(); // the link stays in the address, so a refresh comes back to it
    this.app.show(el('h1', {}, TROUBLE[kind][0]), el('p', { role: 'alert' }, TROUBLE[kind][1].replace(' Still trying...', '')),
      el('div', { class: 'choices' }, button('Main menu', () => this.app.showMenu()), again && !['full', 'old', 'gone'].includes(kind) && button('Try again', again, { class: 'main' })));
  }
  async offerReturn(box) { // on the main menu: a way back into a game that was closed
    for (const g of unfinished()) {
      if (await isLocked(g) || !box.isConnected) continue;
      box.prepend(button(`Return to your game with ${g.friend.name}`, () => { location.hash = `#play=${g.code}`; }, { class: 'main' }));
      return;
    }
  }

  // --- both ---
  async open({ host, code, key, setup, saved, ready, trouble }) {
    this.hangUp();
    const { visit } = this, [letGo, card] = await Promise.all([lock(code, host, 1000), this.app.friends.card()]);
    if (visit !== this.visit) return letGo?.();
    this.letGo = letGo;
    this.seat = { code, host };
    const live = f => (...args) => { if (visit === this.visit) f(...args); };
    const session = this.session = new Session({
      host, setup, saved, card, key: letGo ? key : randomCode(), name: this.name,
      on: {
        start: live(game => this.play(game)),
        full: live(() => this.fail('full')),
        version: live(() => (session.round ? this.app.game.say(`${TROUBLE.version[0]}. ${TROUBLE.version[1]}`) : trouble('version'))),
        lost: live(() => (session.round ? this.line.redial() : trouble('gone'))),
        save: live(() => letGo && save(code, session.snapshot())),
        away: live(() => this.away()),
        back: live(() => { this.app.game.holdClock(false); this.calm(); this.showRematch(); }),
        offer: live(open => this.showOffer(open)),
        declined: live(() => this.app.game.say(`${this.friend} turned down the draw.`)),
        friend: live(f => this.app.friends.remember(f)),
        rematch: live(() => this.showRematch()),
        left: live(() => { this.calm(); this.showRematch(); }),
        chat: live(id => { if (this.chat.muted) return; this.chat.add(this.friend, id); this.app.game.speak(this.mine === 'w' ? 'b' : 'w', chatBubble(id)); }),
      },
    });
    this.line = connect({
      code, id: randomCode(), host, port: param('net'),
      on: { ready, link: link => session.knock(link), trouble: kind => { if (!session.round) trouble(kind); } },
    });
    if (saved) session.resume();
    else session.save();
  }
  play({ expansions, mine, name, match, time, clock }) { // also every rematch
    const theirs = mine === 'w' ? 'b' : 'w', { app, session } = this;
    this.mine = mine;
    this.again = null;
    this.line.keep();
    this.calm();
    this.chat.reset(true, this.chat.muted);
    app.page.hidden = true;
    app.game.start({
      expansions, match, time, clock, bottom: mine, record: { id: `${this.seat.code.slice(0, 8)}.${session.round}`, kind: 'friend' },
      names: { [mine]: 'You', [theirs]: name },
      players: { [mine]: localPlayer(), [theirs]: remotePlayer(session) },
      online: {
        leaving: `${name} wins if you leave.`,
        winner: () => this.winnerParts(),
        menu: () => (app.game.match.result() ? [] : [{ label: 'Offer a draw', value: 'draw' }]),
        chose: value => { if (value === 'draw') this.offerDraw(); },
      },
    });
  }

  // --- the friend's line dropped ---
  calm() { // back to normal: no notice, no countdown
    clearTimeout(this.claimTimer);
    this.app.game.setNotice(null);
  }
  away() {
    this.app.game.holdClock(true);
    this.line.redial();
    this.showRematch();
    if (this.app.game.match.result() || this.session.friendLeft) return;
    this.app.game.setNotice(el('p', {}, `${this.friend} is disconnected. Waiting for them to come back...`));
    this.askLater(NET.claimMs - this.session.awayFor);
  }
  askLater(ms) {
    clearTimeout(this.claimTimer);
    this.claimTimer = setTimeout(() => this.app.game.setNotice(
      el('p', {}, `${this.friend} has been gone a while.`),
      el('div', { class: 'choices' },
        button('Keep waiting', () => { this.away(); this.askLater(NET.claimMs); }),
        button('Claim the win', () => this.session.claim(), { class: 'main' }))), Math.max(0, ms));
  }

  // --- the end, and another round ---
  winnerParts() {
    this.calm();
    this.again = button('Rematch', () => { this.session.rematch(); this.showRematch(); }, { class: 'main' });
    this.againNote = el('p', { role: 'status' });
    this.scoreLine = el('p', { class: 'score' });
    this.showRematch();
    return [this.scoreLine, this.againNote, el('div', { class: 'choices' }, this.again)];
  }
  showRematch() {
    const { session } = this;
    if (!session?.result || !this.again) return;
    const { mine, theirs } = session.total;
    this.scoreLine.textContent = `You ${mine}, ${this.friend} ${theirs}`;
    this.again.hidden = session.friendLeft;
    this.again.disabled = session.wish;
    this.againNote.textContent = session.friendLeft ? `${this.friend} has left.` : !session.link ? `${this.friend} is disconnected. Waiting for them to come back...` : session.wish ? `Waiting for ${this.friend} to say yes...` : session.theirWish ? `${this.friend} wants a rematch!` : '';
  }

  // --- draws ---
  async offerDraw() {
    const { session } = this, { game } = this.app;
    if (!session.canOffer) return game.say(`You can offer a draw while it is ${this.friend}'s turn, once every ${NET.drawEvery} turns.`);
    if (await ask({ title: 'Offer a draw?', text: `If ${this.friend} accepts, nobody wins.`, buttons: [{ label: 'Keep playing', value: null }, { label: 'Offer', value: true, main: true }] }) && session === this.session) game.say(session.offerDraw() ? 'Draw offered.' : "Too late: it's no longer their turn.");
  }
  async showOffer(open) {
    if (!open) { if (this.offerOpen) closeDialog(); return; }
    const { session } = this;
    this.offerOpen = true;
    const yes = await ask({ title: `${this.friend} offers a draw`, text: 'If you accept, nobody wins.', buttons: [{ label: 'Decline', value: null }, { label: 'Accept', value: true, main: true }] });
    this.offerOpen = false;
    session.answerDraw(!!yes);
  }
}
