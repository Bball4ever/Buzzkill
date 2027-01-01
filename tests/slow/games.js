import { think } from '../../src/bots/brain.js';
import { Match } from '../../src/game/match.js';
import * as ref from '../../src/rules/reference.js';
import { rng, short } from '../rules/helpers.js';

export const CAP = 300; // turns, counting each side's
// Plays one game. sides: { w, b }, each (match, seed) => move. Every move is checked against the reference.
// Returns 'w', 'b', 'draw' or 'cap'.
export function playGame(sides, seed, onEnd) {
  const m = new Match('MLP'), s = ref.newGame('MLP');
  while (!m.result() && m.ply < CAP) {
    const move = sides[m.turn](m, seed), legal = ref.legalMoves(s).find(x => short(x) === short(move));
    if (!legal || !m.play(move)) throw new Error(`illegal move ${JSON.stringify(move)} in ${m.toText()}`);
    ref.play(s, legal);
  }
  onEnd?.(m);
  return m.result() ? m.result().winner ?? 'draw' : 'cap';
}
export const botSide = (bot, nodes) => (m, seed) => think(m, { bot, seed, nodes }).move;
export function randomSide(seed) {
  const r = rng(seed);
  return m => { const ms = m.moves(); return ms[Math.floor(r() * ms.length)]; };
}
