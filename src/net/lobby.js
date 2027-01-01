// Calling a friend without a link. While the game is open, people you have played can call; a call starts with both sides proving who they are.
import { LOBBY, NET, TIMES } from '../config.js';
import { EXPANSIONS } from '../rules/notation.js';
import { connect } from './connection.js';
import { isPub, isSig, nonce, sign, signedBy } from './identity.js';
import { isCode, randomCode } from './protocol.js';

const isColor = c => c === 'w' || c === 'b', bool = v => typeof v === 'boolean';
const isNonce = v => typeof v === 'string' && /^[\w-]{22}$/.test(v);
const SHAPES = {
  hi: { v: v => v === LOBBY.version, name: v => typeof v === 'string' && v.length <= 200, pub: isPub, nonce: isNonce },
  proof: { sig: isSig },
  challenge: { code: isCode, expansions: v => EXPANSIONS.includes(v), time: v => TIMES.some(t => t.id === v), color: isColor }, // color: the challenger's
  answer: { yes: bool, busy: bool },
  go: {}, // the challenger's table is ready
};
export function parseLobby(raw) { // -> { type, ... } or null. Never throws
  if (typeof raw !== 'string' || raw.length > LOBBY.maxMessage) return null;
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object' || typeof m.type !== 'string' || !Object.hasOwn(SHAPES, m.type)) return null;
  const shape = SHAPES[m.type];
  return Object.keys(m).length === Object.keys(shape).length + 1 && Object.keys(shape).every(k => Object.hasOwn(m, k) && shape[k](m[k])) ? m : null;
}

// Both say hi, then both sign what was said. allow(pub): is this someone we want to hear from?
// -> a talk: { friend: { name, pub }, send(type, fields), close(), onMessage, onClose }, or null.
export function greet(link, me, { caller, allow }) {
  return new Promise(done => {
    const mine = { v: LOBBY.version, name: me.name ?? '', pub: me.pub, nonce: nonce() }, talk = { friend: null, onMessage: null, onClose: null, closed: false, waiting: [] };
    let theirs = null, again = 0, open = false, count = 0, proof = null;
    const send = (type, fields = {}) => link.send(JSON.stringify({ type, ...fields }));
    const words = (from, a, b) => ['buzzkill', from, a.nonce, b.nonce, a.pub, b.pub].join('|'); // a called b
    const said = from => (caller ? words(from, mine, theirs) : words(from, theirs, mine));
    const end = () => {
      if (talk.closed) return;
      talk.closed = true;
      clearInterval(again);
      clearTimeout(limit);
      link.close();
      if (!open) done(null);
      else talk.onClose?.();
    };
    const limit = setTimeout(end, NET.helloMs);
    talk.send = send;
    talk.close = end;
    talk.listen = f => { talk.onMessage = f; for (const m of talk.waiting.splice(0)) f(m); };
    link.onClose = end;
    link.onMessage = async raw => {
      const m = parseLobby(raw);
      if (talk.closed) return;
      if (!m || ++count > LOBBY.most) return end();
      if (m.type === 'hi') {
        if (theirs) { if (m.nonce !== theirs.nonce) end(); else if (!caller) { send('hi', mine); if (proof) send('proof', proof); } return; } // ours got lost: say it again
        if (!allow(m.pub)) return end();
        theirs = m;
        clearInterval(again);
        if (!caller) send('hi', mine);
        proof = { sig: await sign(me, said(caller ? 'caller' : 'host')) };
        return send('proof', proof);
      }
      if (m.type === 'proof') {
        if (!theirs) return end();
        if (talk.friend) return; // said twice
        talk.friend = { name: theirs.name, pub: theirs.pub };
        if (!await signedBy(theirs.pub, m.sig, said(caller ? 'host' : 'caller'))) return end();
        if (talk.closed) return;
        clearTimeout(limit);
        open = true;
        return done(talk);
      }
      if (!talk.friend) return end();
      if (talk.onMessage) talk.onMessage(m);
      else talk.waiting.push(m);
    };
    if (caller) { // speaks first, and again until answered, in case the line was still opening
      send('hi', mine);
      again = setInterval(() => send('hi', mine), NET.helloAgainMs);
    }
  });
}

// on: { allow(pub), talk(talk) }
export function openLobby({ me, port, on }) {
  const lines = new Set();
  let closed = false, talks = 0, open = [];
  const home = connect({ host: true, named: true, code: me.room, port, on: {
    async link(link) {
      open = open.filter(t => !t.closed);
      if (talks >= LOBBY.callers || open.length >= LOBBY.open) return link.close();
      talks++;
      const talk = await greet(link, me, { caller: false, allow: on.allow });
      talks--;
      if (talk && !closed) { open.push(talk); on.talk(talk); }
      else talk?.close();
    },
  } });
  return {
    call(friend) { // friend: { room, pub } -> a talk, or why not: 'expired' (not here), 'silent', 'blocked', 'server', 'old', 'stranger'
      return new Promise(done => {
        let settled = false;
        const over = result => { if (settled) return; settled = true; if (typeof result === 'string') hangUp(); done(result); };
        const line = connect({ host: false, id: randomCode(), code: friend.room, port, on: {
          trouble: over,
          async link(link) {
            const talk = await greet(link, me, { caller: true, allow: pub => pub === friend.pub });
            if (!talk) return over('stranger');
            const close = talk.close;
            talk.close = () => { close(); hangUp(); };
            over(talk);
          },
        } });
        const hangUp = () => { lines.delete(line); setTimeout(() => line.close(), 300); };
        lines.add(line);
      });
    },
    close() { closed = true; home.close(); for (const l of lines) l.close(); },
  };
}
