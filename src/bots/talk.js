// Decides when a bot says something. Never more than once every UI.talkEvery turns, apart from a last word at the end.
import { UI } from '../config.js';
import { LINES } from './lines.js';

export function createTalk(id, color, random = Math.random) {
  const lines = LINES[id], foe = color === 'w' ? 'b' : 'w', last = {};
  let quietUntil = 0, before = { w: 0, b: 0 };
  const pick = mood => {
    let i = Math.floor(random() * lines[mood].length);
    if (i === last[mood]) i = (i + 1) % lines[mood].length; // not the same one twice running
    last[mood] = i;
    return lines[mood][i];
  };
  return {
    // Call after every move. Returns a line, or null.
    moved(match) {
      const now = { w: match.queenSides('w') ?? 0, b: match.queenSides('b') ?? 0 }, own = match.turn !== color; // whose move was it?
      const mood = match.result() ? null : own && now[foe] > before[foe] && now[foe] >= 3 ? 'good' : !own && now[color] > before[color] && now[color] >= 3 ? 'trouble' : null;
      before = now;
      if (!mood || match.turnNumber < quietUntil) return null;
      quietUntil = match.turnNumber + UI.talkEvery;
      return pick(mood);
    },
    lastWord: end => (end.winner ? pick(end.winner === color ? 'win' : 'lose') : null),
  };
}
