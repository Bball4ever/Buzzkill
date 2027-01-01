// Calling a friend without a link: both sides prove who they are, and nothing odd gets through.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { LOBBY, NET } from '../../src/config.js';
import { isPub, newIdentity, sign, signedBy } from '../../src/net/identity.js';
import { greet, parseLobby } from '../../src/net/lobby.js';
import { isCode, randomCode } from '../../src/net/protocol.js';
import { wire } from './online.js';

let ann, bob, eve;
beforeAll(async () => { [ann, bob, eve] = await Promise.all(['Ann', 'Bob', 'Eve'].map(async name => ({ ...await newIdentity(), name }))); });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); });
afterEach(() => { vi.useRealTimers(); });
const real = setTimeout;
async function wait(ms = 400) { for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(ms / 20); await new Promise(f => real(f, 2)); } } // signing takes real time
function meet(a, b, { wanted = b.pub, known = a.pub, touch } = {}) {
  const [x, y] = wire(), out = {};
  touch?.(x, y);
  greet(x, a, { caller: true, allow: p => p === wanted }).then(t => { out.caller = t; });
  greet(y, b, { caller: false, allow: p => p === known }).then(t => { out.host = t; });
  return { x, y, out };
}

it('keys', async () => {
  expect(isPub(ann.pub) && isCode(ann.room)).toBe(true);
  const sig = await sign(ann, 'hello');
  expect(await signedBy(ann.pub, sig, 'hello')).toBe(true);
  expect(await signedBy(ann.pub, sig, 'hullo')).toBe(false);
  expect(await signedBy(bob.pub, sig, 'hello')).toBe(false);
  expect(await signedBy('junk', sig, 'hello')).toBe(false);
});
it('two people meet, then talk', async () => {
  const { out } = meet(ann, bob), heard = [];
  await wait();
  expect(out.caller.friend).toEqual({ name: bob.name, pub: bob.pub });
  expect(out.host.friend).toEqual({ name: ann.name, pub: ann.pub });
  out.caller.send('challenge', { code: randomCode(), expansions: 'ML', time: '10', color: 'w' });
  await wait(100);
  out.host.listen(m => heard.push(m.type)); // kept until somebody listens
  expect(heard).toEqual(['challenge']);
  let gone = false;
  out.host.onClose = () => { gone = true; };
  out.caller.close();
  await wait(100);
  expect(gone).toBe(true);
});
it('still meets when the first words are lost', async () => {
  const { out } = meet(ann, bob, { touch: x => { const { send } = x; let n = 0; x.send = t => { if (n++) send(t); }; } });
  await wait(NET.helloAgainMs + 400);
  expect(out.caller?.friend.name).toBe(bob.name);
  expect(out.host?.friend.name).toBe(ann.name);
});
it('nobody can use somebody else\'s key, and strangers are not heard', async () => {
  const both = async m => { await wait(); return m.out; };
  expect((await both(meet(ann, { ...eve, pub: bob.pub }))).caller).toBe(null); // says they are Bob, without Bob's secret
  expect((await both(meet({ ...eve, pub: ann.pub }, bob))).host).toBe(null);
  expect((await both(meet(ann, eve, { wanted: bob.pub }))).caller).toBe(null); // somebody else answers
  expect((await both(meet(eve, bob, { known: ann.pub }))).host).toBe(null); // never played them
});
it('junk, silence and floods end the call', async () => {
  let m = meet(ann, bob, { touch: x => { x.send = () => {}; } });
  await wait(NET.helloMs + 200);
  expect(m.out).toEqual({ caller: null, host: null });
  m = meet(ann, bob);
  await wait();
  for (let i = 0; i < LOBBY.most + 1; i++) m.out.caller.send('go');
  await wait(100);
  expect(m.out.host.closed).toBe(true);
  for (const bad of [null, '', '{', '[]', '7', '{"type":"toString"}', '{"type":"go","x":1}', '{"type":"challenge"}', '{"type":"answer","yes":1,"busy":false}', `{"type":"go"${' '.repeat(9000)}}`]) expect(parseLobby(bad)).toBe(null);
  expect(parseLobby('{"type":"go"}')).toEqual({ type: 'go' });
});
