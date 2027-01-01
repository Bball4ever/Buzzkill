// The Play a Friend screens: make a link, wait, join, and what to say when it doesn't work out.
import { connect } from '../net/connection.js';
import { cleanName, codeFromLink, randomCode } from '../net/protocol.js';
import { Session } from '../net/session.js';
import { NET } from '../config.js';
import { localPlayer } from '../players/local.js';
import { remotePlayer } from '../players/remote.js';
import { button, pick } from './app.js';
import { ask } from './dialog.js';
import { el } from './dom.js';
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

// Tests may point at a matchmaking server on this computer: ?net=9100
const localPort = () => (['localhost', '127.0.0.1'].includes(location.hostname) ? Number(new URLSearchParams(location.search).get('net')) || 0 : 0);

export class Online {
  constructor(app) {
    this.app = app;
    this.white = 'random';
    this.session = this.line = null;
    addEventListener('hashchange', () => this.openLink());
  }
  get name() { return cleanName(readStore(NAME_KEY), ''); }
  nameBox() {
    return el('label', { class: 'field' }, el('span', {}, 'Your name'),
      el('input', { type: 'text', value: this.name, placeholder: 'Friend', maxLength: NET.maxName, autocomplete: 'nickname', onchange: e => writeStore(NAME_KEY, cleanName(e.target.value, '')) }));
  }
  hangUp() {
    this.session?.close();
    this.line?.close();
    this.session = this.line = null;
  }
  leave() { // and forget the link
    this.hangUp();
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  // --- the one who invites ---
  showSetup() {
    const { app } = this;
    app.show(
      el('h1', {}, 'Play a Friend'),
      el('p', {}, 'Pick the game, then send your friend a link.'),
      this.nameBox(),
      app.bugSwitches(),
      pick('Who plays White? White goes first.', 'white', [['random', 'Random'], ['me', 'You'], ['friend', 'Friend']], this.white, v => { this.white = v; }),
      el('div', { class: 'choices' }, button('Back', () => app.showMenu()), button('Make a link', () => this.invite(), { class: 'main' })));
  }
  invite() {
    const code = randomCode(), white = this.white === 'random' ? (Math.random() < 0.5 ? 'me' : 'friend') : this.white;
    const link = `${location.origin}${location.pathname}${location.search}#play=${code}`;
    const box = el('input', { type: 'text', readOnly: true, value: link, 'aria-label': 'Game link', onfocus: e => e.target.select() });
    const copy = button('Copy', async () => {
      try { await navigator.clipboard.writeText(link); } catch { box.select(); document.execCommand('copy'); }
      copy.textContent = 'Copied';
    }, { class: 'main' });
    const state = el('p', { role: 'status' }, 'Getting your link ready...'), note = el('p', { role: 'alert', class: 'note' });
    const tell = kind => note.replaceChildren(el('strong', {}, TROUBLE[kind][0]), ` ${TROUBLE[kind][1]}`);
    this.app.show(
      el('h1', {}, 'Send this link'),
      el('div', { class: 'link' }, box, copy, navigator.share && button('Share', () => navigator.share({ title: 'Buzzkill', text: 'Play me at Buzzkill', url: link }).catch(() => {}))),
      state, note,
      el('div', { class: 'choices' }, button('Cancel', () => this.app.showMenu())));
    this.open({
      host: true, code, setup: { expansions: this.app.expansions, hostColor: white === 'me' ? 'w' : 'b' },
      ready: () => { state.textContent = 'Waiting for your friend. Keep this page open.'; note.replaceChildren(); },
      trouble: kind => { if (kind !== 'gone') tell(kind); },
    });
  }

  // --- the one who is invited ---
  async openLink() { // true when the address holds a game link
    const code = codeFromLink(location.hash);
    if (code === null) return false;
    const { app } = this;
    if (app.game.match && !app.game.match.result() && !await ask({ title: 'Join a new game?', text: 'You will leave the one you are playing.', buttons: [{ label: 'Stay', value: null }, { label: 'Join', value: true, main: true }] })) return true;
    app.game.stop(); // whatever was going on
    this.hangUp();
    if (!code) this.fail('mangled');
    else app.show(el('h1', {}, 'Join the game'), el('p', {}, 'A friend wants to play you at Buzzkill.'), this.nameBox(),
      el('div', { class: 'choices' }, button('Main menu', () => app.showMenu()), button('Join', () => this.join(code), { class: 'main' })));
    return true;
  }
  join(code) {
    this.app.show(el('h1', {}, 'Connecting...'), el('p', { role: 'status' }, "Finding your friend's table."), el('div', { class: 'choices' }, button('Cancel', () => this.app.showMenu())));
    this.open({ host: false, code, trouble: kind => this.fail(kind, () => this.join(code)) });
  }
  fail(kind, again) {
    this.hangUp(); // the link stays in the address, so a refresh comes back to it
    this.app.show(el('h1', {}, TROUBLE[kind][0]), el('p', { role: 'alert' }, TROUBLE[kind][1].replace(' Still trying...', '')),
      el('div', { class: 'choices' }, button('Main menu', () => this.app.showMenu()), again && !['full', 'old', 'gone'].includes(kind) && button('Try again', again, { class: 'main' })));
  }

  // --- both ---
  open({ host, code, setup, ready, trouble }) {
    this.hangUp();
    const key = randomCode();
    const session = this.session = new Session({
      host, setup, key, name: this.name,
      on: {
        start: game => this.play(session, game),
        full: () => trouble('full'),
        version: () => trouble('version'),
        lost: () => { if (!session.round) trouble('gone'); }, // once playing, the game screen says it
      },
    });
    this.line = connect({
      code, id: randomCode(), host, port: localPort(),
      on: { ready, link: link => session.knock(link), trouble: kind => { if (!session.round) trouble(kind); } },
    });
  }
  play(session, { expansions, mine, name }) {
    const theirs = mine === 'w' ? 'b' : 'w', { app } = this;
    app.page.hidden = true;
    app.game.start({
      expansions, bottom: mine, again: false,
      names: { [mine]: 'You', [theirs]: name },
      players: { [mine]: localPlayer(), [theirs]: remotePlayer(session) },
    });
  }
}
