// Alpha-beta search that goes one move deeper at a time until its time or its budget of positions runs out.
import { BOT } from '../config.js';
import { CELLS, NEAR, PASS, colorOf, isPlacement, moveFrom, movePiece, moveTo, TYPES, typeOf } from '../rules/engine.js';
import { evaluate, touching } from './evaluate.js';

export const WIN = 1_000_000; // minus how many moves away it is
const SURE = WIN - 1000;
const [EXACT, LOWER, UPPER] = [1, 2, 3];
const LATE = 10; // moves after this many, in an ordered list, are first tried less deeply

const posKey = (a, b) => (a >>> 0) * 2097152 + (b >>> 11);
export function countSeen(seen) { // positions of the real game -> how often each came up
  const times = new Map();
  for (const [a, b] of seen) times.set(posKey(a, b), (times.get(posKey(a, b)) || 0) + 1);
  return times;
}

// Could the side to move surround colour c's queen right away? Two ways to do it: fill her last open side,
// or throw her into a gap that is already closed in on every side.
function canTrap(e, c, replies) {
  const q = e.cell[c * 14], sides = e.queenSides(c);
  if (q < 0) return false;
  let thrower = false;
  for (let i = q * 8, f = i + 6; i < f; i++) { const t = e.top[NEAR[i]]; if (t >= 0 && colorOf[t] !== c && 'MP'.includes(TYPES[typeOf[t]])) thrower = true; }
  if (sides < 5 && !thrower) return false;
  const foe = 'wb'[1 - c];
  for (const m of e.legalMoves(replies)) {
    if (m === PASS || (sides < 5 && movePiece(m) !== c * 14)) continue;
    e.play(m);
    const won = e.result() === foe;
    e.undo();
    if (won) return true;
  }
  return false;
}

// A move that wins on the spot; otherwise the moves that don't lose by the next turn, if there are any;
// otherwise at least the ones that don't lose right now.
// Runs in full whatever the clock says, so no bot ever misses either.
export function sift(e, moves, seen = []) {
  const me = e.side, winner = 'wb'[me], times = countSeen(seen), safe = [], later = [], replies = [];
  for (const m of moves) {
    e.play(m);
    const r = e.result(), draw = r === 'draw' || (!r && times.get(posKey(e.ha, e.hb)) >= 2); // a third visit ends the game
    const now = !draw && r !== null && r !== winner, soon = !draw && !r && canTrap(e, me, replies);
    e.undo();
    if (r === winner) return { win: m, moves: [m] };
    if (now) continue;
    (soon ? later : safe).push(m);
  }
  return { win: null, moves: safe.length ? safe : later.length ? later : moves };
}

export class Search {
  // seen: [ha, hb] of every position of the real game, the current one last
  constructor(engine, { weights = BOT.weights, seen = [], nodes = Infinity, deadline = Infinity, maxDepth = BOT.maxDepth, now = () => performance.now(), late = LATE, alert = true } = {}) {
    Object.assign(this, { e: engine, weights, budget: nodes, deadline, maxDepth, now, late, alert });
    const size = 1 << BOT.tableBits;
    this.mask = size - 1;
    this.keyA = new Int32Array(size);
    this.keyB = new Int32Array(size);
    this.info = new Int8Array(size * 2); // depth, bound
    this.value = new Int32Array(size);
    this.best = new Int32Array(size);
    this.history = new Int32Array(28 * CELLS);
    this.lists = [];
    this.nodes = 0;
    this.stopped = false;
    this.times = countSeen(seen);
    this.path = [];
  }

  // -> { move, score, depth, ranked: [{ move, score }] } over the given root moves
  run(rootMoves) {
    const { e } = this;
    let order = rootMoves.map(move => ({ move, score: -Infinity })), done = { move: order[0].move, score: 0, depth: 0 };
    if (order.length === 1) return { ...done, ranked: order };
    for (let depth = 1; depth <= this.maxDepth && !this.stopped; depth++) {
      let alpha = -Infinity, best = null, looked = 0;
      for (const item of order) {
        e.play(item.move);
        let s = best ? -this.look(depth - 1, -alpha - 1, -alpha, 1) : -this.look(depth - 1, -Infinity, Infinity, 1);
        if (best && s > alpha && !this.stopped) s = -this.look(depth - 1, -Infinity, -alpha, 1);
        e.undo();
        if (this.stopped) break;
        item.score = s;
        looked++;
        if (!best || s > alpha) { best = item; alpha = s; }
      }
      // A half-finished depth still counts: its first move was the best one so far, and anything that beat it is better.
      if (best && this.stopped && best.score < -SURE && looked < order.length) {
        best = order[looked]; // out of time with everything tried so far losing: take the next, which at least isn't known to
        best.score = 0;
      }
      if (best) {
        done = { move: best.move, score: best.score, depth };
        order = [best, ...order.filter(x => x !== best)];
      }
      if (Math.abs(done.score) > SURE) break; // the end is in sight
    }
    return { ...done, ranked: order };
  }

  // Every root move's true score at a fixed depth, best first. Slower than run(), which only proves the best one.
  rate(rootMoves, depth) {
    const list = [];
    for (const move of rootMoves) {
      this.e.play(move);
      const score = -this.look(depth - 1, -Infinity, Infinity, 1);
      this.e.undo();
      if (this.stopped) break;
      list.push({ move, score });
    }
    return list.sort((a, b) => b.score - a.score);
  }

  look(depth, alpha, beta, ply) {
    const { e } = this;
    if (++this.nodes >= this.budget || (!(this.nodes & 255) && this.now() >= this.deadline)) { this.stopped = true; return 0; }
    const r = e.result();
    if (r) return r === 'draw' ? 0 : (r === 'wb'[e.side] ? 1 : -1) * (WIN - ply);
    const key = posKey(e.ha, e.hb);
    if ((this.times.get(key) || 0) >= 2 || this.path.includes(key)) return 0; // going round in circles
    if (depth <= 0) {
      if (this.alert && e.queenSides(1 - e.side) === 5 && this.winsNow(ply)) return WIN - ply - 1;
      return evaluate(e, this.weights);
    }

    const slot = e.ha & this.mask, hit = this.info[slot * 2 + 1] && this.keyA[slot] === e.ha && this.keyB[slot] === e.hb;
    let first = 0; // no packed move is 0: every one names a bug or a cell
    if (hit) {
      first = this.best[slot];
      if (this.info[slot * 2] >= depth) {
        const raw = this.value[slot], v = raw > SURE ? raw - ply : raw < -SURE ? raw + ply : raw, bound = this.info[slot * 2 + 1];
        if (bound === EXACT || (bound === LOWER && v >= beta) || (bound === UPPER && v <= alpha)) return v;
      }
    }
    const moves = this.sorted(ply, hit ? first : null), start = alpha;
    let top = -Infinity, bestMove = moves[0];
    this.path.push(key);
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      e.play(m);
      let s;
      if (!i) s = -this.look(depth - 1, -beta, -alpha, ply + 1);
      else {
        const less = depth > 2 && i >= this.late ? 1 : 0;
        s = -this.look(depth - 1 - less, -alpha - 1, -alpha, ply + 1);
        if (s > alpha && (less || s < beta) && !this.stopped) s = -this.look(depth - 1, -beta, -alpha, ply + 1);
      }
      e.undo();
      if (this.stopped) break;
      if (s > top) { top = s; bestMove = m; }
      if (s > alpha) alpha = s;
      if (alpha >= beta) {
        if (m !== PASS) this.history[movePiece(m) * CELLS + moveTo(m)] += depth * depth;
        break;
      }
    }
    this.path.pop();
    if (this.stopped) return 0;
    this.keyA[slot] = e.ha;
    this.keyB[slot] = e.hb;
    this.info[slot * 2] = depth;
    this.info[slot * 2 + 1] = top <= start ? UPPER : top >= beta ? LOWER : EXACT;
    this.value[slot] = top > SURE ? top + ply : top < -SURE ? top - ply : top; // wins are stored as distance from here
    this.best[slot] = bestMove;
    return top;
  }

  // Can the side to move fill the enemy queen's last side right now?
  winsNow(ply) {
    const { e } = this, me = 'wb'[e.side], q = e.cell[(1 - e.side) * 14];
    let gap = -1;
    for (let i = q * 8, f = i + 6; i < f; i++) if (!e.height[NEAR[i]]) gap = NEAR[i];
    for (const m of e.legalMoves(this.lists[ply] ||= [])) {
      if (m === PASS || moveTo(m) !== gap) continue;
      e.play(m);
      const won = e.result() === me;
      e.undo();
      if (won) return true;
    }
    return false;
  }

  // Promising moves first: last time's best, filling the enemy queen's sides, freeing your own, pinning.
  sorted(ply, first) {
    const { e, history } = this, out = e.legalMoves(this.lists[ply] ||= []);
    if (out.length < 2) return out;
    const me = e.side, own = e.cell[me * 14], foe = e.cell[(1 - me) * 14], rank = [];
    for (const m of out) {
      const to = moveTo(m), p = movePiece(m), from = moveFrom(m);
      let s = Math.min(900, history[p * CELLS + to]);
      if (m === first) s = 1e9;
      else {
        if (foe >= 0 && to !== foe && !e.height[to] && touching(to, foe) && !(from >= 0 && touching(from, foe))) s += 3000;
        if (to === foe) s += 2500;
        if (own >= 0 && from >= 0 && e.height[from] === 1 && touching(from, own)) s += 1500;
        if (own >= 0 && !e.height[to] && touching(to, own)) s -= 1500;
        let near = 0, last = -1;
        for (let i = to * 8, f = i + 6; i < f; i++) if (NEAR[i] !== from && e.top[NEAR[i]] >= 0) { near++; last = e.top[NEAR[i]]; }
        if (near === 1 && colorOf[last] !== me) s += 800; // hangs off one enemy bug, pinning it
        if (isPlacement(m)) s += 100;
      }
      rank.push(s);
    }
    const order = out.map((_, i) => i).sort((a, b) => rank[b] - rank[a] || a - b), copy = order.map(i => out[i]);
    for (let i = 0; i < copy.length; i++) out[i] = copy[i];
    return out;
  }
}
