import { expect, it } from 'vitest';
import { NET } from '../../src/config.js';
import { cleanName, codeFromLink, isCode, parseMessage, randomCode, writeMessage } from '../../src/net/protocol.js';

const H = '0123456789abcdef', KEY = 'A'.repeat(22);
const GOOD = {
  hello: { v: NET.version, name: 'Ann', key: KEY }, setup: { expansions: 'ML', hostColor: 'b', round: 1, resume: false, time: '10' }, full: {},
  move: { round: 1, n: 3, move: 'wA1@0,0', hash: H, left: 5000 }, resign: { round: 1, n: 4 }, drawOffer: { round: 1, n: 4 }, drawAnswer: { round: 1, n: 4, yes: true },
  chat: { id: 2 }, rematch: { round: 1, yes: true }, sync: { round: 1, text: '1|MLP|wA1@0,0|', hash: H, why: 'mend', left: null }, over: { round: 1, reason: 'left' }, friend: { room: KEY, pub: 'B'.repeat(87) }, ping: {},
};
const JUNK = [null, undefined, true, 0, -1, 1.5, 1e9, NaN, '', 'x', '<img src=x onerror=alert(1)>', [], ['w'], {}, { length: 3 }, 'x'.repeat(300)];

it('takes every good message, and none with a missing, extra or wrong field', () => {
  for (const [type, fields] of Object.entries(GOOD)) {
    expect(parseMessage(writeMessage(type, fields)), type).toEqual({ type, ...fields });
    expect(parseMessage(writeMessage(type, { ...fields, extra: 1 })), type).toBe(null);
    for (const k in fields) {
      const rest = { ...fields };
      delete rest[k];
      expect(parseMessage(writeMessage(type, rest)), `${type} without ${k}`).toBe(null);
      for (const bad of JUNK) if (!(k === 'name' && typeof bad === 'string' && bad.length <= 200) && !(k === 'expansions' && bad === '') && !((k === 'yes' || k === 'resume') && bad === true) && !(k === 'n' && bad === 0) && !(k === 'id' && bad === 0) && !(k === 'left' && (bad === null || bad === 0 || bad === -1 || Number.isNaN(bad))) && !(type === 'hello' && k === 'v' && typeof bad === 'string')) {
        expect(parseMessage(JSON.stringify({ type, ...fields, [k]: bad })), `${type}.${k} = ${String(bad)}`).toBe(null);
      }
    }
  }
});
it('never throws on rubbish', () => {
  for (const raw of [...JUNK, '{', '[]', 'null', '"hello"', '{"type":"__proto__"}', '{"type":"toString"}', '{"type":["ping"]}', '{"type":"ping","__proto__":{}}', '[['.repeat(9000), new ArrayBuffer(8)]) expect(parseMessage(raw)).toBe(null);
  expect(parseMessage(`{"type":"ping"${' '.repeat(NET.maxMessage)}}`)).toBe(null); // too long
  expect(parseMessage(writeMessage('move', { ...GOOD.move, move: 'pass' }))).toBe(null);
});
it('knows a hello from another version, whatever else is in it', () => {
  expect(parseMessage('{"type":"hello","v":"99","new":[1]}')).toEqual({ type: 'hello', other: true });
});
it('names come out short, plain and never empty', () => {
  expect(cleanName('  Bo\n  Bee ')).toBe('Bo Bee');
  expect(cleanName('<b>Bo</b>')).toBe('<b>Bo</b>'); // shown as text, so this is safe
  expect(cleanName('\u202Eevil\u200B\u0007')).toBe('evil');
  expect([...cleanName('🐝'.repeat(40))].length).toBe(NET.maxName);
  for (const bad of ['', '   ', '\u200B', null, 5, {}, 'You', ' yOU ']) expect(cleanName(bad)).toBe('Friend');
});
it('codes are long, different, and ones the matchmaking server accepts', () => {
  const codes = Array.from({ length: 3000 }, randomCode);
  expect(new Set(codes).size).toBe(3000);
  for (const c of codes) expect(isCode(c) && /^[A-Za-z0-9]+(?:[ _-][A-Za-z0-9]+)*$/.test(NET.idPrefix + c)).toBe(true);
  expect(codeFromLink(`#play=${codes[0]}`)).toBe(codes[0]);
  expect(codeFromLink('#play=<b>')).toBe('');
  expect(codeFromLink('#other')).toBe(null);
});
