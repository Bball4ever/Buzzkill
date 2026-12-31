// One game: turn order, result and move list. The only place that applies moves to a live game.
import { Engine } from '../rules/engine.js';
import { EXPANSIONS, gameText, moveText, parseGame, parseMove } from '../rules/notation.js';

const isMove = m => !!m && typeof m === 'object' && (m.pass === true || (typeof m.id === 'string' && typeof m.to === 'string' && (m.from === null || typeof m.from === 'string')));

export class Match {
  #engine;
  #counts = new Map(); // position hash -> times seen
  #end = null; // { winner: 'w' | 'b' | null, reason }
  #legal = null;
  #texts = null;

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
  board() { return this.#engine.board(); }

  // Legal moves as { id, from, to, by? }, [{ pass: true }] when stuck, [] once the game is over.
  moves() {
    if (this.#end) return [];
    if (!this.#legal) this.#refresh();
    return this.#legal.map(x => ({ ...x.move }));
  }
  // Takes a move object or its text. Returns false, changing nothing, unless it is legal right now.
  play(move) {
    if (this.#end) return false;
    const text = typeof move === 'string' ? move : isMove(move) ? moveText(move) : null;
    if (!parseMove(text)) return false;
    if (!this.#legal) this.#refresh();
    const hit = this.#texts.get(text); // compared by true coordinates, so far-away aliases never match
    if (!hit) return false;
    this.#engine.play(hit.packed);
    this.#legal = this.#texts = null;
    this.history.push(text);
    const times = this.#count(), won = this.#engine.result();
    if (won === 'draw') this.#end = { winner: null, reason: 'bothQueens' };
    else if (won) this.#end = { winner: won, reason: 'queen' };
    else if (times >= 3) this.#end = { winner: null, reason: 'repetition' };
    return true;
  }
  result() { return this.#end && { ...this.#end }; }
  resign(color) {
    if (this.#end || (color !== 'w' && color !== 'b')) return false;
    this.#end = { winner: color === 'w' ? 'b' : 'w', reason: 'resign', by: color };
    return true;
  }
  agreeDraw() {
    if (this.#end) return false;
    this.#end = { winner: null, reason: 'agreed' };
    return true;
  }

  toText() {
    const e = this.#end;
    return gameText(this.expansions, this.history, e?.reason === 'resign' ? `resign:${e.by}` : e?.reason === 'agreed' ? 'agreed' : '');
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
