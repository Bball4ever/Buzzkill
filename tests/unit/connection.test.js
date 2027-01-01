// The PeerJS side, with a stand-in for PeerJS itself.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NET } from '../../src/config.js';

class Emitter { on(e, f) { ((this.h ??= {})[e] ??= []).push(f); return this; } emit(e, x) { for (const f of this.h?.[e] ?? []) f(x); } }
const peers = [];
class Peer extends Emitter {
  constructor(id, options) { super(); Object.assign(this, { id, options, open: false, destroyed: false, disconnected: false, calls: [], reconnects: 0 }); peers.push(this); }
  ready() { this.open = true; this.disconnected = false; this.emit('open', this.id); }
  connect(to, options) { const c = conn(to, options); this.calls.push(c); return c; }
  disconnect() { if (this.disconnected) return; this.disconnected = true; this.open = false; this.emit('disconnected'); }
  reconnect() { this.reconnects++; }
  destroy() { this.disconnect(); this.destroyed = true; }
  fail(type, message = '') { this.emit('error', Object.assign(new Error(message), { type })); if (type !== 'peer-unavailable') (this.everOpen ? this.disconnect() : this.destroy()); }
}
const conn = (peer, options = {}) => Object.assign(new Emitter(), { peer, serialization: options.serialization, options, open: false, closed: 0, sent: [], dataChannel: { bufferedAmount: 0 }, send(t) { this.sent.push(t); }, close() { this.closed++; this.open = false; } });
vi.mock('peerjs', () => ({ Peer }));
const { connect } = await import('../../src/net/connection.js');

let seen, line;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('removeEventListener', () => {});
  peers.length = 0;
  seen = [];
});
afterEach(() => { line.close(); vi.runOnlyPendingTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const wait = ms => vi.advanceTimersByTimeAsync(ms);
const start = async host => {
  line = connect({ code: 'C'.repeat(22), id: 'I'.repeat(22), host, on: { ready: () => seen.push('ready'), link: l => seen.push(l), trouble: k => seen.push(k) } });
  await vi.waitFor(() => { if (!peers.length) throw new Error('not yet'); });
};
const knock = (who, serialization = 'raw') => { const c = conn(who, { serialization }); peers.at(-1).emit('connection', c); return c; };

it('always says which helper servers to use, so PeerJS never adds its own', async () => {
  await start(true);
  expect(peers[0].id).toBe(NET.idPrefix + 'C'.repeat(22));
  expect(peers[0].options.config.iceServers).toEqual([...NET.iceServers, ...NET.relays]);
});
it('a friend who leaves before getting through worries nobody', async () => {
  await start(true);
  peers[0].ready();
  const gone = knock('peer-a');
  peers[0].fail('peer-unavailable', 'Could not connect to peer peer-a');
  gone.emit('error', new Error('failed')); // the direct line gives up later too
  await wait(NET.joinMs + 1000);
  expect(seen.filter(x => x !== 'ready')).toEqual([]);
  expect(gone.closed).toBe(1);
  const slow = knock('peer-b'); // one who simply never answers
  await wait(NET.joinMs + 1000);
  expect(slow.closed).toBe(1);
  expect(seen.filter(x => x !== 'ready')).toEqual([]);
  knock('peer-c').emit('error', new Error('failed')); // one who is there, but whose network refuses
  expect(seen.at(-1)).toBe('blocked');
  const back = knock('peer-d'); // the next try clears the message and gets in
  expect(seen.at(-1)).toBe('ready');
  back.emit('open');
  expect(typeof seen.at(-1).send).toBe('function');
});
it('only takes plain text lines', async () => {
  await start(true);
  peers[0].ready();
  const c = knock('peer-a', 'binary');
  c.emit('open');
  expect(c.closed).toBe(1);
  expect(seen).toEqual(['ready']);
});
it('a lost server is retried under the same code, and an old timer does not cry wolf', async () => {
  await start(true);
  peers[0].fail('server-error');
  expect(seen).toEqual(['server']);
  await wait(NET.retryMs[0] + 50);
  expect(peers.length).toBe(2);
  expect(peers[1].id).toBe(peers[0].id);
  peers[1].ready();
  await wait(NET.serverMs * 2);
  expect(seen).toEqual(['server', 'ready']);
  peers[1].disconnect(); // asleep for a moment
  await wait(NET.retryMs[0] + 50);
  expect(peers[1].reconnects).toBe(1);
});
it('the one who joins hears what went wrong', async () => {
  const cases = { expired: p => p.fail('peer-unavailable', 'x'), blocked: p => p.calls[0].emit('error', new Error('x')), silent: () => {} };
  for (const [kind, happen] of Object.entries(cases)) {
    peers.length = 0;
    seen = [];
    await start(false);
    peers[0].ready();
    expect(peers[0].calls[0].options).toEqual({ serialization: 'raw', reliable: true });
    happen(peers[0]);
    await wait(NET.joinMs + 100);
    expect(seen.find(x => x !== 'ready')).toBe(kind);
    line.close();
  }
});
it('with a game under way, the one who joined keeps calling with growing gaps, under the same link', async () => {
  await start(false);
  const [p] = peers;
  p.ready();
  p.calls[0].emit('open');
  line.keep();
  line.redial(); // the line dropped
  let at = 0;
  for (const gap of [...NET.retryMs, NET.retryMs.at(-1)]) {
    expect(p.calls.length).toBe(at + 1);
    await wait(gap - 50);
    expect(p.calls.length).toBe(at + 1);
    await wait(100);
    expect(p.calls.length).toBe(at + 2);
    p.fail('peer-unavailable', 'x'); // the host isn't back yet
    at++;
  }
  expect(seen.filter(x => typeof x === 'string')).toEqual(['ready']); // and nobody is bothered with it
  p.disconnect(); // the server goes away too
  await wait(20_000);
  expect(p.reconnects).toBeGreaterThan(0);
  const before = p.calls.length;
  p.ready();
  await wait(50);
  expect(p.calls.length).toBe(before + 1);
  p.calls.at(-1).emit('open');
  expect(typeof seen.at(-1).send).toBe('function');
});
it('one refused route does not end a call that gets through another way', async () => {
  await start(false);
  const [p] = peers;
  p.ready();
  p.emit('error', Object.assign(new Error('bad candidate'), { type: 'webrtc' })); // PeerJS stays open after this one
  expect(seen).toEqual(['ready']);
  p.calls[0].emit('open');
  expect(typeof seen.at(-1).send).toBe('function');
});
it('when no route works at all, you still hear about it', async () => {
  await start(false);
  peers[0].ready();
  seen = [];
  peers[0].emit('error', Object.assign(new Error('bad candidate'), { type: 'webrtc' }));
  await wait(NET.joinMs + 100);
  expect(seen).toEqual(['silent']);
});
