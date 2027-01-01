// Plays a bot against Doug and counts the things that make up its style.
import { BOTS } from '../../src/config.js';
import { botSide, playGame } from './games.js';

const BUDGET = 3; // positions per millisecond of thinking time
export function measure(id, games) {
  const bot = BOTS.find(b => b.id === id), doug = BOTS[0], me = botSide(bot, bot.thinkMs * BUDGET), foe = botSide(doug, doug.thinkMs * BUDGET);
  const sum = { ants: 0, onQueen: 0, hoppers: 0, stuck: 0 };
  for (let g = 0; g < games; g++) {
    const c = 'wb'[g % 2], d = c === 'w' ? 'b' : 'w', placed = [];
    let sat = false, hoppers = 0, stuck = 0, looks = 0;
    const watch = (match, seed) => {
      const { engine: e } = match.forBot(), q = e.cell[d === 'w' ? 0 : 14], board = e.board();
      for (const { stack } of board) for (const id of stack) if (id.startsWith(c + 'A') && !placed.some(p => p[0] === id)) placed.push([id, match.turnNumber - 1]);
      if (q >= 0) {
        const on = board.find(x => x.stack.includes(d + 'Q'));
        if (/^.[BM]/.test(on.stack.at(-1)) && on.stack.at(-1)[0] === c) sat = true;
        hoppers = Math.max(hoppers, board.filter(x => x.stack.at(-1).startsWith(c + 'G') && (Math.abs(x.q - on.q) + Math.abs(x.r - on.r) + Math.abs(x.q + x.r - on.q - on.r)) / 2 === 1).length);
      }
      e.findPins();
      const theirs = board.flatMap(x => x.stack).filter(x => x[0] === d).length;
      let free = 0;
      for (let p = d === 'w' ? 0 : 14, end = p + 14; p < end; p++) if (e.cell[p] >= 0 && e.top[e.cell[p]] === p && e.canStir(p, e.cell[p])) free++;
      if (theirs > 2) { stuck += (theirs - free) / theirs; looks++; }
      return me(match, seed);
    };
    playGame(c === 'w' ? { w: watch, b: foe } : { w: foe, b: watch }, g + 1);
    sum.ants += (placed.reduce((a, p) => a + p[1], 0) + (3 - placed.length) * 20) / 3; // an ant never placed counts as turn 20
    sum.onQueen += sat;
    sum.hoppers += hoppers;
    sum.stuck += looks ? stuck / looks : 0;
  }
  return Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / games]));
}
