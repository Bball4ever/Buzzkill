// Picks a bot's move. Runs in the worker when playing, and directly in tests.
import { BOT, BOTS } from '../config.js';
import { fromPlan, OPENINGS, pickPlan } from './openings.js';
import { Search, sift } from './search.js';

export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

// match: a Match. seed: fixed for the whole game, so the opening plan stays the same.
// Give a deadline to play, or nodes (a fixed number of positions) for results that never vary.
export function think(match, { bot = BOTS[0], seed = 1, deadline = Infinity, nodes = Infinity, now }) {
  const { engine: e, seen } = match.forBot();
  const all = e.legalMoves().slice(), random = seeded(seed ^ Math.imul(e.ply + 1, 0x9e3779b1));
  if (!all.length) return null;
  const { win, moves } = sift(e, all, seen);
  let move = win ?? moves[0], info = { depth: 0, nodes: 0, score: 0 };
  if (win === null && moves.length > 1) {
    const plan = pickPlan(match.expansions, bot.openings ?? OPENINGS, seeded(seed)), fits = fromPlan(e, moves, plan);
    if (e.ply < 4 && fits.length < moves.length) move = fits[Math.floor(random() * fits.length)];
    else {
      const search = new Search(e, { weights: { ...BOT.weights, ...bot.weights }, seen, nodes, deadline, now, maxDepth: bot.maxDepth, late: bot.late, steep: bot.steep });
      for (let i = fits.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [fits[i], fits[j]] = [fits[j], fits[i]]; } // equal moves take turns
      info = search.run(fits);
      info.nodes = search.nodes;
      move = info.move;
      if (random() < (bot.slip?.chance ?? 0)) { // settle for something that looks okay at a glance
        const rated = new Search(e, { weights: search.weights, seen, deadline: deadline + 50, now }).rate(fits, 1), okay = rated.filter(x => x.score >= rated[0].score - bot.slip.margin);
        if (okay.length) move = okay[Math.floor(random() * okay.length)].move;
      }
    }
  }
  return { move: e.describe(move), depth: info.depth, score: info.score, nodes: info.nodes };
}
