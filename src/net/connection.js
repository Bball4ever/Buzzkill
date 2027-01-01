// The only file that knows about PeerJS. Turns it into plain links: { send(text), close(), onMessage, onClose }.
import { NET } from '../config.js';

// on: { ready(), link(link), trouble(kind) }
//   ready     the server knows us (host: friends can join now)
//   trouble   'server'   can't reach the matchmaking server
//             'expired'  nobody is waiting under this code
//             'silent'   the friend's browser isn't answering
//             'blocked'  both are there, but their networks refuse a direct link
//             'old'      this browser can't do it
// port is for tests: a server on this computer, and no outside help.
// named: the code is always this browser's, so 'taken' means another tab has it.
export function connect({ code, id, host, port = 0, named = false, on }) {
  let peer = null, keep = false, calling = false, hangUp = null, gaps = 0, again = 0, dead = false, tries = 0, linked = false, known = false;
  const timers = new Set(), links = new Set(), conns = new Set(), knocking = new Map();
  const later = (ms, f) => { const t = setTimeout(() => { timers.delete(t); if (!dead) f(); }, ms); timers.add(t); return t; };
  const began = Date.now(), log = []; // what happened, for finding out why a game never started
  const note = what => { log.push(`${Date.now() - began} ${what}`); if (log.length > 40) log.shift(); };
  const trouble = kind => { note(`trouble ${kind}`); if (!dead) on.trouble?.(kind); };

  const wrap = conn => {
    const link = {
      send(text) { if (conn.open) try { conn.send(text); } catch { /* it just closed; onClose follows */ } },
      close() { // let the last words out first
        links.delete(link);
        link.onMessage = link.onClose = null;
        const until = Date.now() + 1000, tick = () => (conn.dataChannel?.bufferedAmount && Date.now() < until ? setTimeout(tick, 50) : setTimeout(() => conn.close(), 200));
        tick();
      },
      onMessage: null, onClose: null,
    };
    const over = () => { conns.delete(conn); if (links.delete(link)) link.onClose?.(); };
    note('link');
    links.add(link);
    conns.add(conn);
    conn.on('data', d => link.onMessage?.(d));
    conn.on('close', over);
    conn.on('error', over);
    return link;
  };
  const opened = conn => { linked = true; on.link?.(wrap(conn)); };

  const callFriend = () => {
    if (calling || linked || dead) return;
    calling = true;
    const conn = peer.connect(NET.idPrefix + code, { serialization: 'raw', reliable: true });
    if (!conn) { calling = false; return noLuck('server'); }
    let done = false;
    note('calling');
    const fail = hangUp = kind => { if (!done) { done = true; calling = false; conn.close(); noLuck(kind); } };
    conn.on('open', () => { if (!done) { done = true; calling = false; gaps = 0; opened(conn); } });
    conn.on('error', e => { note(`call ${e.type} ${e.message}`); fail('blocked'); });
    conn.on('iceStateChanged', s => note(`ice ${s}`));
    later(NET.joinMs, () => fail(conn.peerConnection?.remoteDescription ? 'blocked' : 'silent'));
  };
  const noLuck = kind => (keep ? redial() : trouble(kind));
  const redial = () => { // the game is under way: keep trying, with growing gaps
    clearTimeout(again);
    again = later(NET.retryMs[Math.min(gaps++, NET.retryMs.length - 1)], dial);
  };
  const dial = () => {
    if (peer?.open) callFriend();
    else if (peer?.disconnected && !peer.destroyed) peer.reconnect(); // and call once the server answers
  };
  const welcome = conn => { // anyone with the link. Who gets to stay is the session's business
    if (conn.serialization !== 'raw') return conn.close();
    on.ready?.(); // someone is at the door, so any earlier trouble is old news
    const fail = kind => { if (knocking.delete(conn)) { conn.close(); if (kind) trouble(kind); } };
    note('knock');
    knocking.set(conn, fail);
    conn.on('iceStateChanged', s => note(`ice ${s}`));
    conn.on('open', () => { if (knocking.delete(conn)) opened(conn); });
    conn.on('error', () => fail('blocked'));
    later(NET.joinMs, () => fail()); // they may just have closed the page
  };

  const retry = () => later(NET.retryMs[Math.min(tries++, NET.retryMs.length - 1)], () => {
    if (!peer || peer.destroyed) return start();
    if (peer.disconnected) peer.reconnect(); // same code, so the friend's link keeps working
  });
  const nudge = () => { // the page is back in view, or the internet is back
    if (dead || document.hidden) return;
    if (peer?.disconnected && !peer.destroyed) peer.reconnect();
    else if (!host && keep && !linked) dial();
  };

  async function start() {
    let Peer;
    try { ({ Peer } = await import('peerjs')); } catch { if (!known) trouble('server'); return retry(); }
    if (dead) return;
    const me = peer = new Peer(NET.idPrefix + (host ? code : id), {
      debug: 0,
      ...(port ? { host: '127.0.0.1', port, path: '/', secure: false } : NET.server),
      config: { iceServers: port ? [] : [...NET.iceServers, ...NET.relays] }, // always set, or PeerJS adds servers of its own
    });
    const slow = later(NET.serverMs, () => { if (me === peer && !me.open && !linked) trouble('server'); });
    me.on('open', () => {
      if (dead || me !== peer) return;
      clearTimeout(slow);
      tries = 0;
      const first = !known;
      known = true;
      on.ready?.();
      if (!host && (first || keep)) callFriend();
    });
    me.on('connection', conn => (host && !dead ? welcome(conn) : conn.close()));
    me.on('call', call => call.close());
    me.on('disconnected', () => { note('server gone'); if (!dead && me === peer && (host || !linked)) retry(); }); // only from the server: open links live on
    me.on('error', e => {
      note(`server ${e.type} ${e.message}`);
      if (dead || me !== peer) return;
      if (e.type === 'browser-incompatible') return trouble('old');
      if (e.type === 'peer-unavailable') {
        if (!host) return hangUp?.('expired');
        for (const [conn, fail] of knocking) if (e.message.includes(conn.peer)) fail(); // that friend left before we were through
        return;
      }
      if (e.type === 'webrtc') return; // one route was refused. Another may work, and if none does the call itself fails
      if (named && e.type === 'unavailable-id') return trouble('taken');
      if (!linked) trouble('server'); // network, server-error, socket-error, socket-closed, unavailable-id...
    });
  }
  const goodbye = () => { for (const c of conns) c.close(); }; // closing the tab: tell the friend now, not after a long silence
  addEventListener('pagehide', goodbye);
  document.addEventListener('visibilitychange', nudge);
  addEventListener('online', nudge);
  start();
  return {
    log: () => log,
    keep() { keep = true; }, // a game is under way, so from now on trouble only means trying again
    redial() { linked = false; if (!host && keep) redial(); },
    close() {
      if (dead) return;
      dead = true;
      for (const t of timers) clearTimeout(t);
      removeEventListener('pagehide', goodbye);
      document.removeEventListener('visibilitychange', nudge);
      removeEventListener('online', nudge);
      setTimeout(() => peer?.destroy(), 1300); // after the last words have gone out
    },
  };
}
