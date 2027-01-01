// What two browsers may say to each other. Everything from the other side goes through parseMessage first.
import { NET, TIMES } from '../config.js';
import { EXPANSIONS, parseGame, parseMove } from '../rules/notation.js';

const whole = (lo, hi) => v => Number.isSafeInteger(v) && v >= lo && v <= hi;
const bool = v => typeof v === 'boolean';
const round = whole(1, 9999), ply = whole(0, NET.maxMoves);
const hash = v => typeof v === 'string' && /^[0-9a-f]{16}$/.test(v);
const left = v => v === null || whole(-3600_000, 24 * 3600_000)(v); // the sender's own clock, null without one
const code = v => typeof v === 'string' && /^[A-Za-z0-9]{22}$/.test(v);

// Every message type with every field it must have. Anything missing or extra makes the message bad.
const SHAPES = {
  hello: { v: v => v === NET.version, name: v => typeof v === 'string' && v.length <= 200, key: code },
  setup: { expansions: v => EXPANSIONS.includes(v), hostColor: v => v === 'w' || v === 'b', round, resume: bool, time: v => TIMES.some(t => t.id === v) },
  full: {},
  move: { round, n: ply, move: v => v !== 'pass' && !!parseMove(v), hash, left }, // passes are never sent: both sides work them out
  resign: { round, n: ply },
  drawOffer: { round, n: ply },
  drawAnswer: { round, n: ply, yes: bool },
  chat: { id: whole(0, 13) }, // 8 phrases and 6 faces
  rematch: { round, yes: bool },
  sync: { round, text: v => !!parseGame(v), hash, why: v => ['mend', 'reply', 'resume'].includes(v), left },
  over: { round, reason: v => ['left', 'none', 'broken', 'flag', 'late'].includes(v) }, // an ending the other side can't work out by itself. flag: my time ran out. late: yours did
  ping: {},
};

// -> { type, ... } or null. Never throws. A hello from another version comes back as { type: 'hello', other: true }.
export function parseMessage(raw) {
  if (typeof raw !== 'string' || raw.length > NET.maxMessage) return null;
  let m;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.type !== 'string' || !Object.hasOwn(SHAPES, m.type)) return null;
  if (m.type === 'hello' && typeof m.v === 'string' && m.v !== NET.version) return { type: 'hello', other: true }; // its other fields may have changed
  const shape = SHAPES[m.type];
  if (Object.keys(m).length !== Object.keys(shape).length + 1) return null;
  for (const k in shape) if (!Object.hasOwn(m, k) || !shape[k](m[k])) return null;
  return m;
}
export const writeMessage = (type, fields = {}) => JSON.stringify({ type, ...fields });

// Names: no control, invisible or direction-flipping characters, 16 at most. "You" would be confusing.
export function cleanName(name, fallback = 'Friend') {
  const plain = typeof name === 'string' ? name.replace(/\s+/g, ' ').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim() : '';
  const short = [...plain].slice(0, NET.maxName).join('').trim();
  return !short || /^you$/i.test(short) ? fallback : short;
}

// 22 random letters and digits (about 130 bits). Only those: the matchmaking server refuses some other characters.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function randomCode() {
  let out = '';
  while (out.length < 22) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && out.length < 22) out += ALPHABET[b % 62]; // 248 = 4 x 62, so no letter is likelier
  return out;
}
export const isCode = code;
export function codeFromLink(hash) { // '#play=...' -> the code, null when the link is for something else, '' when it is broken
  if (!hash.startsWith('#play=')) return null;
  const c = hash.slice(6);
  return isCode(c) ? c : '';
}
