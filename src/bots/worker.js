// Thinks away from the page, so the 3D view never stalls.
// In: { id, text, bot, seed }. Out: { id, move, ms } or { id, error }.
import { BOTS } from '../config.js';
import { Match } from '../game/match.js';
import { moveText } from '../rules/notation.js';
import { think } from './brain.js';

self.onmessage = ({ data: { id, text, bot, seed } }) => {
  const began = performance.now();
  try {
    const who = BOTS.find(b => b.id === bot), out = think(Match.fromText(text), { bot: who, seed, deadline: began + who.thinkMs });
    self.postMessage({ id, move: moveText(out.move), depth: out.depth, ms: performance.now() - began });
  } catch (e) {
    self.postMessage({ id, error: String(e) });
  }
};
