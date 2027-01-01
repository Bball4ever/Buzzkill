// Daily games: no server and nobody online at the same time. The whole game travels inside a link.
// Each move is its number in the rules module's own list of legal moves, so a link is short and can't hold an illegal one.
import { DAILY } from '../config.js';
import { EXPANSIONS, moveText } from '../rules/notation.js';
import { Match } from './match.js';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const other = c => (c === 'w' ? 'b' : 'w');
const ends = ['', 'rw', 'rb', 'tw', 'tb']; // resigned or out of time, and who
const textsOf = match => match.moves().map(moveText).sort();
const passes = match => { while (match.moves()[0]?.pass) match.play({ pass: true }); }; // forced, so never written down

function check(text) { // notices a link that got cut short or changed on the way
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return Array.from({ length: 5 }, (_, i) => ABC[(h >>> (i * 6)) & 63]).join('');
}
const pack = name => btoa(String.fromCharCode(...new TextEncoder().encode(name))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
function unpack(text) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))); } catch { return null; }
}
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => ABC[b & 63]).join('');

// game: { id, days, at, names: { w, b }, match }. at: when the last move was made, in ms.
export function writeDaily({ id, days, at, names, match }) {
  const replay = new Match(match.expansions);
  let moves = '';
  for (const move of match.history) {
    if (move !== 'pass') {
      const n = textsOf(replay).indexOf(move);
      moves += ABC[n >> 6] + ABC[n & 63];
    }
    replay.play(move);
  }
  const end = match.result(), over = end?.by ? `${end.reason[0]}${end.by}` : '';
  const body = [DAILY.format, id, EXPANSIONS.indexOf(match.expansions), days, Math.floor(at / 1000).toString(36), pack(names.w), pack(names.b), over, moves].join('.');
  return `${body}.${check(body)}`;
}
// -> the game, or null for anything damaged. Never throws. Names come back as they were sent: clean them before use.
export function readDaily(text) {
  if (typeof text !== 'string' || text.length > DAILY.maxLink || !/^[\w.-]+$/.test(text)) return null;
  const cut = text.lastIndexOf('.'), body = text.slice(0, cut), f = body.split('.');
  if (check(body) !== text.slice(cut + 1) || f.length !== 9) return null;
  const [version, id, set, days, at, w, b, over, moves] = f, names = { w: unpack(w), b: unpack(b) };
  if (version !== DAILY.format || !/^[\w-]{10}$/.test(id) || !/^\d$/.test(set) || !(set in EXPANSIONS) || !DAILY.days.some(d => String(d.id) === days)
    || !/^[0-9a-z]{1,8}$/.test(at) || names.w === null || names.b === null || !ends.includes(over) || moves.length % 2) return null;
  const match = new Match(EXPANSIONS[set]);
  for (let i = 0; i < moves.length; i += 2) {
    passes(match);
    const move = textsOf(match)[ABC.indexOf(moves[i]) * 64 + ABC.indexOf(moves[i + 1])];
    if (!move || !match.play(move)) return null;
  }
  passes(match);
  if (over && !match.conclude({ reason: over[0] === 'r' ? 'resign' : 'time', by: over[1] })) return null;
  return { id, days: Number(days), at: parseInt(at, 36) * 1000, names, match };
}

export const dueAt = ({ days, at }) => (days ? at + days * 86_400_000 : Infinity);
// The side to move has used up its days. Nobody is hurried before the first move.
export const isLate = (game, now = Date.now()) => !game.match.result() && game.match.ply > 0 && now > dueAt(game);

// A link arrives. mine: our own copy of that game, or null. color: our side in it.
// -> 'new' take the link's game, 'same' nothing new in it, 'old' ours is further along, 'wrong' it doesn't follow from ours
export function compare(theirs, mine, color) {
  const a = mine.match, b = theirs.match, end = b.result(), had = a.result();
  const starts = (long, short) => short.every((m, i) => long[i] === m);
  if (a.expansions !== b.expansions || mine.days !== theirs.days) return 'wrong';
  if (!starts(b.history, a.history)) return starts(a.history, b.history) && !end?.by ? 'old' : 'wrong';
  const extra = b.history.slice(a.history.length), before = a.history.length;
  if (had) return extra.length || (end && (end.by !== had.by || end.reason !== had.reason)) ? 'wrong' : 'same';
  if (extra.some((m, i) => m !== 'pass' && ((before + i) % 2 ? 'b' : 'w') === color)) return 'wrong'; // a move of ours that we never made
  if (end?.reason === 'resign' && end.by === color) return 'wrong';
  if (end?.reason === 'time' && (end.by !== color || extra.length || a.turn !== color || theirs.at <= dueAt(mine))) return 'wrong';
  return extra.length || end ? 'new' : 'same';
}
export { other };
