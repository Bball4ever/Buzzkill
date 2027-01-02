// One game: turn order, result and move list. The only place that applies moves to a live game.
import { Engine, TYPES } from '../rules/engine.js';
import { pathOf } from '../rules/paths.js';
import { whyStuck } from '../rules/stuck.js';
import { EXPANSIONS, gameText, moveText, parseGame, parseMove } from '../rules/notation.js';

const isMove = m => !!m && typeof m === 'object' && (m.pass === true || (typeof m.id === 'string' && typeof m.to === 'string' && (m.from === null || typeof m.from === 'string')));

export class Match {
  #engine;
  #counts = new Map(); // position hash -> times seen
  #end = null; // { winner: 'w' | 'b' | null, reason }
  #legal = null;
  #texts = null;
  #packed = []; // the same moves as history, in the engine's own form

  constructor(expansions = '') { // one of EXPANSIONS, letters in M, L, P order
    if (!EXPANSIONS.includes(expansions)) throw new Error(`unknown expansions ${expansions}`);
    this.expansions = expansions;
    this.history = []; // move texts
    this.#engine = new Engine(expansions);
    this.#count();
  }

  get ply() { return this.#engine.ply; }
  get turn() { return this.ply % 2 ? 'b' : 'w'; }
  get hash() { return this.#engine.hash; }
  get turnNumber() { return (this.ply >> 1) + 1; } // each player's 1st, 2nd, 3rd turn
  hands() { // { w: { Q: 1, B: 2, ... }, b: ... }, only the bugs in this game
    const side = c => Object.fromEntries([...TYPES].flatMap((t, i) => ('MLP'.includes(t) && !this.expansions.includes(t) ? [] : [[t, this.#engine.hands[c * 8 + i]]])));
    return { w: side(0), b: side(1) };
  }
  queenSides(color) { const n = this.#engine.queenSides(color === 'w' ? 0 : 1); return n < 0 ? null : n; }
  mustPlaceQueen() { return this.turnNumber === 4 && this.hands()[this.turn].Q === 1 && this.moves().every(m => m.id?.[1] === 'Q'); }
  board() { return this.#engine.board(); }

  // Legal moves as { id, from, to, by? }, [{ pass: true }] when stuck, [] once the game is over.
  moves() {
    if (this.#end) return [];
    if (!this.#legal) this.#refresh();
    return this.#legal.map(x => ({ ...x.move }));
  }
  // The route a legal move takes, for drawing it. Null for a pass or an illegal move. Ask before playing.
  path(move) {
    const hit = this.#find(move);
    return hit ? pathOf(this.#engine, hit.packed) : null;
  }
  // Why the top bug on a space ('q,r') can't move, see rules/stuck.js. Null when it can, or when it isn't its turn.
  why(cell) {
    if (this.#end || this.moves().some(m => m.from === cell)) return null;
    return whyStuck(this.#engine, ...cell.split(',').map(Number));
  }
  lastMove() { // { id, from, to } of the last bug that moved or was placed, or null
    const text = this.history.findLast(t => t !== 'pass');
    return text ? parseMove(text) : null;
  }
  // The game as it was before this side's last move, or null when it hasn't made one.
  before(color) {
    const at = this.history.findLastIndex((t, i) => t !== 'pass' && i % 2 === (color === 'w' ? 0 : 1));
    return at < 0 ? null : this.at(at);
  }
  at(n) { return Match.fromText(gameText(this.expansions, this.history.slice(0, n))); } // as it was after n moves
  // Takes a move object or its text. Returns false, changing nothing, unless it is legal right now.
  play(move) {
    const hit = this.#find(move);
    if (!hit) return false;
    this.#engine.play(hit.packed);
    this.#legal = this.#texts = null;
    this.#packed.push(hit.packed);
    this.history.push(moveText(hit.move));
    const times = this.#count(), won = this.#engine.result();
    if (won === 'draw') this.#end = { winner: null, reason: 'bothQueens' };
    else if (won) this.#end = { winner: won, reason: 'queen' };
    else if (times >= 3) this.#end = { winner: null, reason: 'repetition' };
    return true;
  }
  result() { return this.#end && { ...this.#end }; }
  // End it by something other than a move: { reason, by }. 'resign', 'left' (gone too long) and 'time' (ran out) lose the game for `by`.
  // With 'agreed', 'lost' (the connection) and 'broken' (the two boards stopped matching) nobody wins.
  // overrule: online, messages can cross, so an earlier ending may replace the one already shown. The session decides when.
  conclude({ reason, by } = {}, { overrule = false } = {}) {
    if (this.#end && !overrule) return false;
    if (['resign', 'left', 'time'].includes(reason)) {
      if (by !== 'w' && by !== 'b') return false;
      this.#end = { winner: by === 'w' ? 'b' : 'w', reason, by };
    } else if (['agreed', 'lost', 'broken'].includes(reason)) this.#end = { winner: null, reason };
    else return false;
    return true;
  }
  resign(color) { return this.conclude({ reason: 'resign', by: color }); }
  agreeDraw() { return this.conclude({ reason: 'agreed' }); }

  toText() {
    const e = this.#end;
    return gameText(this.expansions, this.history, e?.by ? `resign:${e.by}` : e?.reason === 'agreed' ? 'agreed' : '');
  }
  static fromText(text) { // null when the text is broken or any move in it is illegal
    const g = parseGame(text);
    if (!g) return null;
    const m = new Match(g.expansions);
    for (const t of g.moves) if (!m.play(t)) return null;
    if (g.end === 'agreed' && !m.agreeDraw()) return null;
    if (g.end.startsWith('resign:') && !m.resign(g.end[7])) return null;
    return m;
  }

  // A separate engine at this position, plus the hash of every position so far. For bots to think with.
  forBot() {
    const engine = new Engine(this.expansions), seen = [[engine.ha, engine.hb]];
    for (const m of this.#packed) { engine.play(m); seen.push([engine.ha, engine.hb]); }
    return { engine, seen };
  }
  #find(move) { // the matching legal move, or undefined
    if (this.#end) return undefined;
    const text = typeof move === 'string' ? move : isMove(move) ? moveText(move) : null;
    if (!parseMove(text)) return undefined;
    if (!this.#legal) this.#refresh();
    return this.#texts.get(text); // compared by true coordinates, so far-away aliases never match
  }
  #count() {
    const n = (this.#counts.get(this.hash) || 0) + 1;
    this.#counts.set(this.hash, n);
    return n;
  }
  #refresh() {
    this.#legal = this.#engine.legalMoves().map(packed => ({ packed, move: this.#engine.describe(packed) }));
    this.#texts = new Map(this.#legal.map(x => [moveText(x.move), x]));
  }
}
