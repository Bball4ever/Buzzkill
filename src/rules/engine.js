// Fast rules engine. Must always agree with reference.js, which is the authority.
//
// Cells are ints on a 64x64 wrapping grid. At most 28 bugs in one connected group span fewer than 32
// cells, so wrapping never creates a false neighbour. True coordinates are recovered from the cell's
// offset to the last bug that landed (cq, cr), so a group that wanders keeps correct coordinates.
import { DIRS } from './reference.js';

export const CELLS = 4096;
export const PASS = -1;
export const TYPES = 'QBSGAMLP';
export const FULL = [1, 2, 2, 3, 3, 1, 1, 1];
export const PIECES = 28; // 14 per side, white first
const [Q, B, S, G, A, M, L, P] = [0, 1, 2, 3, 4, 5, 6, 7];
const PLACE = 1 << 29;
const THROW = 1 << 30;

const BASE = []; // first piece index of each type within a side
export const typeOf = new Int8Array(PIECES);
export const colorOf = new Int8Array(PIECES); // 0 white, 1 black
export const idOf = [];
const indexOf = {};
{
  let i = 0;
  for (let c = 0; c < 2; c++) {
    for (let t = 0; t < 8; t++) {
      if (c === 0) BASE[t] = i;
      for (let n = 1; n <= FULL[t]; n++, i++) {
        typeOf[i] = t;
        colorOf[i] = c;
        idOf[i] = 'wb'[c] + TYPES[t] + (FULL[t] > 1 ? n : '');
        indexOf[idOf[i]] = i;
      }
    }
  }
}

export const cellOf = (q, r) => ((r & 63) << 6) | (q & 63);
// Neighbour table, 8 slots per cell: the six in ring order, then the first two again so i+1 needs no modulo.
export const NEAR = new Int16Array(CELLS * 8);
for (let r = 0; r < 64; r++) {
  for (let q = 0; q < 64; q++) {
    for (let i = 0; i < 8; i++) NEAR[cellOf(q, r) * 8 + i] = cellOf(q + DIRS[i % 6][0], r + DIRS[i % 6][1]);
  }
}
const PREV = [5, 0, 1, 2, 3, 4];

// Fixed-seed keys, so two browsers compute the same hash for the same position.
let seed = 0x9e3779b9;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) | 0;
};
const table = n => Int32Array.from({ length: n }, rnd);
const cellA = table(CELLS), cellB = table(CELLS);
const kindA = table(17 * 8), kindB = table(17 * 8); // (colour, type) x level; row 16 is the frozen mark
const sideA = rnd(), sideB = rnd();
const FROZEN = 16 * 8;
const mix = x => {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return x ^ (x >>> 16);
};

export const movePiece = m => m & 31;
export const moveTo = m => (m >> 5) & 4095;
export const moveFrom = m => (m & PLACE ? -1 : (m >> 17) & 4095);
export const isPlacement = m => m !== PASS && (m & PLACE) !== 0;
export const isThrow = m => m !== PASS && (m & THROW) !== 0;

export class Engine {
  constructor(expansions = '') {
    this.expansions = expansions;
    this.height = new Uint8Array(CELLS);
    this.top = new Int8Array(CELLS).fill(-1); // piece index on top of each cell
    this.cell = new Int16Array(PIECES).fill(-1); // where each piece is, -1 in hand
    this.level = new Int8Array(PIECES);
    this.below = new Int8Array(PIECES).fill(-1);
    this.hands = new Int8Array(16);
    for (let c = 0; c < 2; c++) {
      for (let t = 0; t < 8; t++) this.hands[c * 8 + t] = t < 5 || expansions.includes(TYPES[t]) ? FULL[t] : 0;
    }
    this.ply = 0;
    this.last = -1; // frozen piece
    this.cq = 0;
    this.cr = 0;
    this.ha = 0;
    this.hb = 0;
    this.log = [];
    // scratch
    this.stamp = new Int32Array(CELLS);
    this.tick = 0;
    this.seen = new Int32Array(PIECES * CELLS);
    this.seenTick = 0;
    this.pin = new Uint8Array(CELLS);
    this.disc = new Uint8Array(CELLS);
    this.counter = 0;
    this.queue = new Int16Array(CELLS);
    this.out = null;
  }

  // Build a position by hand: { stacks: { 'q,r': ['wQ','bB1'] }, ply, last, expansions }.
  static load({ stacks, ply, last = null, expansions = '' }) {
    const e = new Engine(expansions);
    for (const [k, ids] of Object.entries(stacks)) {
      const [q, r] = k.split(',').map(Number);
      for (const id of ids) {
        const p = indexOf[id];
        e.put(p, cellOf(q, r));
        e.hands[colorOf[p] * 8 + typeOf[p]]--;
      }
      e.cq = q;
      e.cr = r;
    }
    e.ply = ply;
    e.last = last ? indexOf[last] : -1;
    [e.ha, e.hb] = e.scratchHash();
    return e;
  }

  get side() { return this.ply & 1; }
  get hash() { return (this.ha >>> 0).toString(16).padStart(8, '0') + (this.hb >>> 0).toString(16).padStart(8, '0'); }

  toggle(p, cell, level) {
    const k = (colorOf[p] * 8 + typeOf[p]) * 8 + level;
    this.ha ^= mix(cellA[cell] + kindA[k]);
    this.hb ^= mix(cellB[cell] + kindB[k]);
  }
  toggleFrozen() {
    if (this.last < 0) return;
    const c = this.cell[this.last];
    this.ha ^= mix(cellA[c] + kindA[FROZEN]);
    this.hb ^= mix(cellB[c] + kindB[FROZEN]);
  }
  scratchHash() {
    const keep = [this.ha, this.hb];
    this.ha = this.hb = 0;
    for (let p = 0; p < PIECES; p++) if (this.cell[p] >= 0) this.toggle(p, this.cell[p], this.level[p]);
    this.toggleFrozen();
    if (this.ply & 1) { this.ha ^= sideA; this.hb ^= sideB; }
    const out = [this.ha, this.hb];
    [this.ha, this.hb] = keep;
    return out;
  }

  put(p, c) {
    this.below[p] = this.top[c];
    this.level[p] = this.height[c]++;
    this.top[c] = p;
    this.cell[p] = c;
  }
  lift(c) {
    const p = this.top[c];
    this.top[c] = this.below[p];
    this.height[c]--;
    return p;
  }

  play(m) {
    this.log.push(m, this.last, this.ha, this.hb, this.cq, this.cr);
    this.toggleFrozen();
    if (m === PASS) this.last = -1;
    else {
      const p = m & 31, to = (m >> 5) & 4095;
      if (m & PLACE) {
        this.hands[colorOf[p] * 8 + typeOf[p]]--;
        this.last = -1;
      } else {
        this.toggle(p, this.cell[p], this.level[p]);
        this.lift(this.cell[p]);
        this.last = p;
      }
      this.put(p, to);
      this.toggle(p, to, this.level[p]);
      const q = this.trueQ(to), r = this.trueR(to);
      this.cq = q;
      this.cr = r;
      this.toggleFrozen();
    }
    this.ha ^= sideA;
    this.hb ^= sideB;
    this.ply++;
  }
  undo() {
    const log = this.log;
    this.cr = log.pop();
    this.cq = log.pop();
    this.hb = log.pop();
    this.ha = log.pop();
    this.last = log.pop();
    const m = log.pop();
    this.ply--;
    if (m === PASS) return;
    const p = this.lift((m >> 5) & 4095);
    if (m & PLACE) {
      this.cell[p] = -1;
      this.hands[colorOf[p] * 8 + typeOf[p]]++;
    } else this.put(p, (m >> 17) & 4095);
  }

  trueQ(cell) { return this.cq + ((((cell & 63) - this.cq + 32) & 63) - 32); }
  trueR(cell) { return this.cr + ((((cell >> 6) - this.cr + 32) & 63) - 32); }
  text(cell) { return this.trueQ(cell) + ',' + this.trueR(cell); }

  surrounded(c) { // is colour c's queen fully surrounded?
    const k = this.cell[c * 14];
    if (k < 0) return false;
    const h = this.height, n = k * 8;
    return h[NEAR[n]] > 0 && h[NEAR[n + 1]] > 0 && h[NEAR[n + 2]] > 0 && h[NEAR[n + 3]] > 0 && h[NEAR[n + 4]] > 0 && h[NEAR[n + 5]] > 0;
  }
  queenSides(c) { // filled sides of colour c's queen, -1 while she is in hand
    const k = this.cell[c * 14];
    if (k < 0) return -1;
    let n = 0;
    for (let i = k * 8, e = i + 6; i < e; i++) if (this.height[NEAR[i]]) n++;
    return n;
  }
  result() {
    const w = this.surrounded(0), b = this.surrounded(1);
    return w && b ? 'draw' : w ? 'b' : b ? 'w' : null;
  }

  // Mark every cell whose single bug holds the group together. One depth-first pass.
  findPins() {
    const { cell, pin, disc } = this;
    let root = -1;
    for (let p = 0; p < PIECES; p++) {
      const c = cell[p];
      if (c < 0) continue;
      root = c;
      pin[c] = 0;
      disc[c] = 0;
    }
    this.counter = 0;
    if (root >= 0) this.dfs(root, -1);
  }
  dfs(c, parent) {
    const { disc, height } = this;
    const mine = disc[c] = ++this.counter;
    let low = mine, kids = 0, cut = false;
    for (let i = c * 8, e = i + 6; i < e; i++) {
      const n = NEAR[i];
      if (n === parent || height[n] === 0) continue;
      if (disc[n]) { if (disc[n] < low) low = disc[n]; continue; }
      kids++;
      const l = this.dfs(n, c);
      if (l < low) low = l;
      if (l >= mine) cut = true;
    }
    if ((parent < 0 ? kids > 1 : cut) && height[c] === 1) this.pin[c] = 1;
    return low;
  }

  // Can a lifted bug step from cell a in direction i? Gates at every height, and contact.
  canStep(a, i) {
    const h = this.height, n = a * 8, h1 = h[NEAR[n + i + 1]], h2 = h[NEAR[n + PREV[i]]];
    const ha = h[a], hb = h[NEAR[n + i]], level = ha > hb ? ha : hb;
    if ((h1 < h2 ? h1 : h2) > level) return false;
    return level > 0 || h1 > 0 || h2 > 0;
  }

  emit(p, from, to, flag) {
    const k = p * CELLS + to;
    if (this.seen[k] === this.seenTick) return;
    this.seen[k] = this.seenTick;
    this.out.push(p | (to << 5) | (from << 17) | flag);
  }

  walkQueen(p, a) {
    const h = this.height, n = a * 8;
    for (let i = 0; i < 6; i++) {
      const b = NEAR[n + i];
      if (h[b] === 0 && (h[NEAR[n + i + 1]] === 0) !== (h[NEAR[n + PREV[i]]] === 0)) this.emit(p, a, b, 0);
    }
  }
  walkBeetle(p, a) {
    for (let i = 0; i < 6; i++) if (this.canStep(a, i)) this.emit(p, a, NEAR[a * 8 + i], 0);
  }
  walkAnt(p, a) {
    const { height: h, stamp, queue } = this, t = ++this.tick;
    let head = 0, tail = 0;
    stamp[a] = t;
    queue[tail++] = a;
    while (head < tail) {
      const n = queue[head++] * 8;
      for (let i = 0; i < 6; i++) {
        const b = NEAR[n + i];
        if (h[b] !== 0 || stamp[b] === t || (h[NEAR[n + i + 1]] === 0) === (h[NEAR[n + PREV[i]]] === 0)) continue;
        stamp[b] = t;
        queue[tail++] = b;
        this.emit(p, a, b, 0);
      }
    }
  }
  walkSpider(p, a, c, p1, p2, depth) { // p1, p2: earlier cells on the path
    const h = this.height, n = c * 8;
    for (let i = 0; i < 6; i++) {
      const b = NEAR[n + i];
      if (h[b] !== 0 || b === a || b === p1 || b === p2 || (h[NEAR[n + i + 1]] === 0) === (h[NEAR[n + PREV[i]]] === 0)) continue;
      if (depth === 3) this.emit(p, a, b, 0);
      else this.walkSpider(p, a, b, b, p1, depth + 1);
    }
  }
  walkHopper(p, a) {
    const h = this.height;
    for (let i = 0; i < 6; i++) {
      let b = NEAR[a * 8 + i];
      if (h[b] === 0) continue;
      while (h[b] !== 0) b = NEAR[b * 8 + i];
      this.emit(p, a, b, 0);
    }
  }
  walkLadybug(p, a) {
    const h = this.height;
    for (let i = 0; i < 6; i++) {
      const x = NEAR[a * 8 + i];
      if (h[x] === 0 || !this.canStep(a, i)) continue;
      for (let j = 0; j < 6; j++) {
        const y = NEAR[x * 8 + j];
        if (h[y] === 0 || !this.canStep(x, j)) continue;
        for (let k = 0; k < 6; k++) {
          const z = NEAR[y * 8 + k];
          if (h[z] === 0 && z !== a && this.canStep(y, k)) this.emit(p, a, z, 0);
        }
      }
    }
  }
  walk(t, p, a) {
    if (t === A) this.walkAnt(p, a);
    else if (t === Q || t === P) this.walkQueen(p, a);
    else if (t === B) this.walkBeetle(p, a);
    else if (t === G) this.walkHopper(p, a);
    else if (t === S) this.walkSpider(p, a, a, -1, -1, 1);
    else if (t === L) this.walkLadybug(p, a);
  }
  // Bit set of the types the bug on top of cell k moves as.
  powers(p, k) {
    if (typeOf[p] !== M) return 1 << typeOf[p];
    if (this.height[k] > 1) return 1 << B;
    let bits = 0;
    for (let i = k * 8, e = i + 6; i < e; i++) if (this.top[NEAR[i]] >= 0) bits |= 1 << typeOf[this.top[NEAR[i]]];
    return bits & ~(1 << M);
  }
  // Quick test for judging positions: could the top bug on this cell go somewhere, ignoring who moved last
  // and pillbug throws? Needs findPins() first.
  canStir(p, c) {
    const h = this.height, n = c * 8;
    if (h[c] > 1) return true;
    if (this.pin[c]) return false;
    const powers = this.powers(p, c);
    if (powers & ((1 << B) | (1 << G) | (1 << L))) return true; // these leave over the top
    if (!powers) return false;
    for (let i = 0; i < 6; i++) if (h[NEAR[n + i]] === 0 && (h[NEAR[n + i + 1]] === 0) !== (h[NEAR[n + PREV[i]]] === 0)) return true;
    return false;
  }
  isPinned(c) { return this.pin[c] === 1; } // valid only right after findPins()

  throwsFrom(k, visit) { // the bug on k is a free, uncovered, unfrozen thrower on the ground
    const { height: h, top, pin } = this;
    for (let i = 0; i < 6; i++) {
      const a = NEAR[k * 8 + i];
      if (h[a] !== 1 || pin[a] || top[a] === this.last) continue;
      const v = this.lift(a);
      if (this.canStep(a, (i + 3) % 6)) {
        for (let j = 0; j < 6; j++) {
          const b = NEAR[k * 8 + j];
          if (b !== a && h[b] === 0 && this.canStep(k, j)) visit(v, a, b);
        }
      }
      this.put(v, a);
    }
  }
  throwerCells(visit) {
    const { cell, top } = this, first = this.side * 14;
    for (let p = first + BASE[M]; p < first + 14; p++) {
      const k = cell[p];
      if (k >= 0 && top[k] === p && p !== this.last && this.height[k] === 1 && this.powers(p, k) & (1 << P)) visit(k);
    }
  }

  // Packed moves; [PASS] when stuck, [] when a queen is surrounded.
  // A move that a bug could make itself or be thrown into is listed once, as its own move.
  legalMoves(out = []) {
    out.length = 0;
    if (this.surrounded(0) || this.surrounded(1)) return out;
    this.out = out;
    this.seenTick++;
    this.placements(out);
    const { cell, top, hands } = this, c = this.side, first = c * 14;
    if (!hands[c * 8]) {
      this.findPins();
      for (let p = first; p < first + 14; p++) {
        const k = cell[p];
        if (k < 0 || top[k] !== p || p === this.last || this.pin[k]) continue;
        let bits = this.powers(p, k);
        this.lift(k);
        for (let t = 0; bits; t++, bits >>= 1) if (bits & 1) this.walk(t, p, k);
        this.put(p, k);
      }
      if (this.expansions.includes('P')) this.throwerCells(k => this.throwsFrom(k, (v, a, b) => this.emit(v, a, b, THROW)));
    }
    if (!out.length) out.push(PASS);
    return out;
  }
  placements(out) {
    const { hands, height: h, top, cell, stamp } = this, c = this.side, row = c * 8, turn = (this.ply >> 1) + 1;
    const spots = this.queue;
    let n = 0;
    if (this.ply === 0) spots[n++] = 0;
    else if (this.ply === 1) for (let i = 0; i < 6; i++) spots[n++] = NEAR[i];
    else {
      const t = ++this.tick;
      for (let p = c * 14, e = p + 14; p < e; p++) {
        const k = cell[p];
        if (k < 0 || top[k] !== p) continue;
        next: for (let i = k * 8, f = i + 6; i < f; i++) {
          const b = NEAR[i];
          if (h[b] !== 0 || stamp[b] === t) continue;
          stamp[b] = t;
          for (let j = b * 8, g = j + 6; j < g; j++) { const x = top[NEAR[j]]; if (x >= 0 && colorOf[x] !== c) continue next; }
          spots[n++] = b;
        }
      }
    }
    for (let t = 0; t < 8; t++) {
      if (!hands[row + t] || (t === Q && turn === 1) || (turn === 4 && hands[row] && t !== Q)) continue;
      const p = c * 14 + BASE[t] + FULL[t] - hands[row + t];
      for (let i = 0; i < n; i++) out.push(p | (spots[i] << 5) | PLACE);
    }
  }

  // Which cells hold a bug that could throw piece m to its destination right now?
  throwersFor(m) {
    const found = [], p = movePiece(m), to = moveTo(m);
    this.findPins();
    this.throwerCells(k => this.throwsFrom(k, (v, a, b) => { if (v === p && b === to) found.push(k); }));
    return found;
  }
  // Same shape as the reference: { id, from, to, by? } with true coordinates.
  describe(m) {
    if (m === PASS) return { pass: true };
    const from = moveFrom(m), out = { id: idOf[movePiece(m)], from: from < 0 ? null : this.text(from), to: this.text(moveTo(m)) };
    if (isThrow(m)) out.by = this.text(this.throwersFor(m)[0]);
    return out;
  }
  // [{ q, r, stack: ['wQ', ...] }], bottom first.
  board() {
    const cells = new Map();
    for (let p = 0; p < PIECES; p++) {
      const c = this.cell[p];
      if (c < 0) continue;
      if (!cells.has(c)) cells.set(c, { q: this.trueQ(c), r: this.trueR(c), stack: [] });
      cells.get(c).stack[this.level[p]] = idOf[p];
    }
    return [...cells.values()];
  }
}

export function perft(e, d) {
  if (!d) return 1;
  const ms = e.legalMoves();
  if (d === 1) return ms.length;
  let n = 0;
  for (const m of ms) { e.play(m); n += perft(e, d - 1); e.undo(); }
  return n;
}
