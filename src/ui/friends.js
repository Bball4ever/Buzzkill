// People you have played before. Both browsers remember each other, so the next game needs no link, only both of you here.
import { BUG_NAMES, LOBBY, TIMES } from '../config.js';
import { isPub, newIdentity } from '../net/identity.js';
import { openLobby } from '../net/lobby.js';
import { cleanName, isCode, randomCode } from '../net/protocol.js';
import { button } from './app.js';
import { ask, closeDialog } from './dialog.js';
import { el } from './dom.js';
import { readStore, writeStore } from './settings.js';

const ME = 'buzzkill.me', BOOK = 'buzzkill.friends';
const WHY = { // why a call didn't get through
  expired: ["isn't here", 'They need to have the game open. Ask them to open it, then try again.'],
  silent: ["isn't answering", 'Try again in a moment.'],
  server: ["can't be reached", 'Check your internet, then try again.'],
  blocked: ["can't be reached", "They are here, but your networks won't connect. Try a phone hotspot."],
  stranger: ["can't be reached", 'Both of you: refresh the page, then try again. If that fails, send a new link.'],
  old: ["can't be reached", 'This browser is too old for it.'],
};
const isMe = m => isCode(m?.room) && isPub(m.pub) && !!m.key;

export class Friends {
  constructor(app, port) {
    Object.assign(this, { app, port, lobby: null, asking: false });
    this.listen();
  }
  get book() { // [{ name, room, pub }], the latest first
    const b = readStore(BOOK);
    return Array.isArray(b) ? b.filter(f => isCode(f?.room) && isPub(f.pub)).map(f => ({ room: f.room, pub: f.pub, name: cleanName(f.name) })) : [];
  }
  async identity() { // made the first time it is needed
    const saved = readStore(ME);
    if (isMe(saved)) return saved;
    this.making ??= newIdentity().then(me => { writeStore(ME, me); return me; });
    return this.making;
  }
  async card() { // what a friend needs to call us, or null when this browser can't
    try { const { room, pub } = await this.identity(); return { room, pub }; } catch { return null; }
  }
  remember({ name, room, pub }) {
    const { book } = this, known = book.some(f => f.pub === pub);
    writeStore(BOOK, [{ name, room, pub }, ...book.filter(f => f.pub !== pub)].slice(0, LOBBY.book));
    if (!known) this.app.game.say(`${name} is now in your friends list. Next time, no link needed.`);
    this.listen();
  }
  async listen() { // only once there is somebody who could call
    if (this.lobby || !this.book.length) return;
    try {
      const me = await this.identity();
      this.lobby ??= openLobby({ me: { ...me, name: this.app.online.name }, port: this.port, on: { allow: pub => this.book.some(f => f.pub === pub), talk: talk => this.called(talk) } });
    } catch { /* this browser can't; links still work */ }
  }

  show() {
    const { app } = this, { book } = this;
    app.show(
      el('h1', {}, 'Play a Friend'),
      el('p', {}, 'Challenge someone you have played before. You both need to have the game open.'),
      el('div', { class: 'dailies' }, ...book.map(f => el('div', { class: 'daily' },
        el('button', { type: 'button', class: 'open', 'aria-label': `Play ${f.name}`, onclick: () => app.online.showSetup(f) }, el('strong', {}, f.name), el('span', { class: 'small' }, 'Challenge')),
        button('Remove', () => this.remove(f), { 'aria-label': `Remove ${f.name}` })))),
      el('div', { class: 'choices' }, button('Back', () => app.showMenu()), button('Invite someone new', () => app.online.showSetup(), { class: 'main' })));
  }
  async remove(f) {
    if (!await ask({ title: `Remove ${f.name}?`, text: "They won't be able to challenge you. To play again, one of you sends a new link.", buttons: [{ label: 'Keep', value: null }, { label: 'Remove them', value: true, main: true }] })) return;
    writeStore(BOOK, this.book.filter(x => x.pub !== f.pub));
    this.app.online.start();
  }

  // --- calling a friend ---
  async challenge(friend) {
    const { app } = this, { name } = friend, status = el('p', { role: 'status' }, 'Looking for them...'), here = () => status.isConnected; // until the page shows something else
    const setup = { expansions: app.expansions, hostColor: app.online.hostColor, time: app.setup.time }, code = randomCode();
    let talk = null;
    const sorry = (title, text) => app.show(el('h1', {}, title), el('p', { role: 'alert' }, text),
      el('div', { class: 'choices' }, button('Back', () => this.show()), button('Try again', () => this.challenge(friend), { class: 'main' })));
    app.show(el('h1', {}, `Calling ${name}`), status, el('div', { class: 'choices' }, button('Cancel', () => { talk?.close(); this.show(); })));
    await this.listen();
    const got = this.lobby ? await this.lobby.call(friend) : 'old';
    if (!here()) { if (typeof got !== 'string') got.close(); return; }
    if (typeof got === 'string') return sorry(`${name} ${WHY[got][0]}`, WHY[got][1]);
    talk = got;
    status.textContent = `Waiting for ${name} to answer...`;
    talk.onClose = () => { if (here()) sorry(`${name} left`, 'They closed the game before answering.'); };
    talk.listen(m => {
      if (!here() || m.type !== 'answer') return;
      if (!m.yes) { talk.onClose = null; talk.close(); return sorry(m.busy ? `${name} is busy` : `${name} said no`, m.busy ? 'They are in the middle of something. Try again later.' : 'Maybe another time.'); }
      app.online.waitForFriend({ code, key: randomCode(), setup, title: `Setting up the table with ${name}`, ready: () => { talk.send('go'); setTimeout(() => talk.close(), 3000); } });
    });
    talk.send('challenge', { code, expansions: setup.expansions, time: setup.time, color: setup.hostColor });
  }

  // --- being called ---
  called(talk) {
    const friend = this.book.find(f => f.pub === talk.friend.pub), { app } = this;
    if (!friend) return talk.close();
    let asked = false;
    setTimeout(() => talk.close(), LOBBY.longestMs);
    talk.listen(async m => {
      if (asked || m.type !== 'challenge') return;
      asked = true;
      if (app.online.inGame || this.asking) return talk.send('answer', { yes: false, busy: true });
      const yes = await this.decide(talk, friend, m);
      if (talk.closed) return;
      talk.send('answer', { yes, busy: false });
      if (!yes) return void setTimeout(() => talk.close(), 500);
      app.game.stop();
      app.online.leave();
      const note = el('p', { role: 'status' }, `Setting up the table with ${friend.name}.`);
      app.show(el('h1', {}, 'Connecting...'), note, el('div', { class: 'choices' }, button('Cancel', () => app.showMenu())));
      talk.onMessage = x => { if (x.type === 'go' && note.isConnected) app.online.accept(m.code); };
    });
  }
  async decide(talk, { name }, { expansions, time, color }) {
    const { game } = this.app, extras = [...expansions].map(t => BUG_NAMES[t]).join(', ') || 'none', { name: limit, minutes } = TIMES.find(t => t.id === time);
    const losing = game.match && !game.match.result() && !game.online?.keeps && !game.lesson;
    this.asking = true;
    talk.onClose = () => closeDialog(); // they gave up waiting
    const yes = await ask({
      title: `${name} challenges you!`,
      body: el('div', {}, el('p', {}, `You play ${color === 'w' ? 'Black' : 'White'}. ${minutes ? `${limit} each` : 'No time limit'}. Extra bugs: ${extras}.`), losing && el('p', {}, 'You will leave the game you are playing.')),
      buttons: [{ label: 'Play', value: true, main: true }, { label: 'Not now', value: null }],
    });
    this.asking = false;
    talk.onClose = null;
    return yes === true;
  }
}
