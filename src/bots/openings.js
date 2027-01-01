// A few ways to begin, so games don't all start alike. Each is the kind of bug to place on turns 1, 2, 3.
import { isPlacement, movePiece, TYPES, typeOf } from '../rules/engine.js';

export const OPENINGS = ['SQA', 'SGQ', 'GQA', 'BQA', 'SQB', 'GSQ', 'LQA', 'PQA', 'PSQ', 'MQA'];

// Narrows the legal moves to the plan, or returns them all when the plan can't be followed.
export function fromPlan(e, moves, plan) {
  const want = TYPES.indexOf(plan?.[e.ply >> 1] ?? '?');
  const fits = want < 0 ? [] : moves.filter(m => isPlacement(m) && typeOf[movePiece(m)] === want);
  return fits.length ? fits : moves;
}
export function pickPlan(expansions, list, random) {
  const ok = list.filter(plan => [...plan].every(t => !'MLP'.includes(t) || expansions.includes(t)));
  return ok[Math.floor(random() * ok.length)];
}
