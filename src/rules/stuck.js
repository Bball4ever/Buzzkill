// Why the bug on top of a space can't move by itself. Only for the side to move, and only when it has no legal move.
import { cellOf, colorOf } from './engine.js';

// -> 'queen'   its own queen isn't down yet
//    'thrown'  a pillbug threw it last turn
//    'group'   it holds the group together
//    'copycat' a mosquito with nobody to copy
//    'blocked' nowhere it can reach
//    null      no bug there, or not this side's turn
export function whyStuck(e, q, r) {
  const c = cellOf(q, r), p = e.top[c];
  if (p < 0 || colorOf[p] !== e.side) return null;
  if (e.hands[e.side * 8]) return 'queen';
  if (p === e.last) return 'thrown';
  e.findPins();
  if (e.isPinned(c)) return 'group';
  return e.powers(p, c) ? 'blocked' : 'copycat';
}
