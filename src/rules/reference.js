// Pieces: Q queen, B beetle, S spider, G grasshopper, A ant, M mosquito, L ladybug, P pillbug
export const DIRS = [[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]]; // axial, in ring order
const key = (q, r) => q + ',' + r;
const parse = k => k.split(',').map(Number);
const near = k => { const [q, r] = parse(k); return DIRS.map(d => key(q + d[0], r + d[1])); };

export function newGame(expansions = '') { // e.g. 'MLP'
  const hand = () => { const h = { Q: 1, B: 2, S: 2, G: 3, A: 3 }; for (const x of expansions) h[x] = 1; return h; };
  // board: Map of cell -> stack, bottom first. Each piece is { id:'wA1', c:'w', t:'A' }
  return { board: new Map(), hands: { w: hand(), b: hand() }, ply: 0, last: null, log: [] };
}
export const toMove = s => (s.ply % 2 ? 'b' : 'w');
const H = (s, k) => s.board.get(k)?.length || 0;
const top = (s, k) => s.board.get(k)?.at(-1);

// Can a piece already lifted off `a` step to neighbor `b`? Handles gates at every height, and contact.
function canStep(s, a, b) {
  const n = near(a), i = n.indexOf(b), h1 = H(s, n[(i + 1) % 6]), h2 = H(s, n[(i + 5) % 6]);
  const level = Math.max(H(s, a), H(s, b));
  if (Math.min(h1, h2) > level) return false;          // gate too narrow
  return level > 0 || h1 > 0 || h2 > 0;                // must keep touching the hive
}
// Cells whose single piece holds the hive together (these cannot be lifted).
function pinned(s) {
  const out = new Set(), cells = [...s.board.keys()];
  for (const k of cells) {
    if (H(s, k) > 1 || cells.length < 3) continue;
    const start = cells[0] === k ? cells[1] : cells[0], seen = new Set([k, start]), q = [start];
    while (q.length) for (const n of near(q.pop())) if (s.board.has(n) && !seen.has(n)) { seen.add(n); q.push(n); }
    if (seen.size !== cells.length) out.add(k);
  }
  return out;
}
const walk = { // each takes the state with the moving piece lifted off `a`
  Q: (s, a) => near(a).filter(b => !H(s, b) && canStep(s, a, b)),
  B: (s, a) => near(a).filter(b => canStep(s, a, b)),
  A: (s, a) => { const seen = new Set([a]), q = [a]; while (q.length) for (const n of walk.Q(s, q.pop())) if (!seen.has(n)) { seen.add(n); q.push(n); } seen.delete(a); return [...seen]; },
  S: (s, a) => { const out = new Set(); const go = (k, path) => { if (path.length === 4) return void out.add(k); for (const n of walk.Q(s, k)) if (!path.includes(n)) go(n, [...path, n]); }; go(a, [a]); return [...out]; },
  G: (s, a) => { const [q, r] = parse(a), out = []; for (const [dq, dr] of DIRS) { let i = 1; while (H(s, key(q + dq * i, r + dr * i))) i++; if (i > 1) out.push(key(q + dq * i, r + dr * i)); } return out; },
  L: (s, a) => { const out = new Set(), up = k => near(k).filter(n => H(s, n) && canStep(s, k, n)); for (const x of up(a)) for (const y of up(x)) for (const z of near(y)) if (!H(s, z) && z !== a && canStep(s, y, z)) out.add(z); return [...out]; },
};
walk.P = walk.Q;

export function queenSurrounded(s, c) {
  for (const [k, st] of s.board) if (st.some(p => p.t === 'Q' && p.c === c)) return near(k).every(n => H(s, n));
  return false;
}
export function result(s) { // null while playing, else 'w', 'b' or 'draw'
  const w = queenSurrounded(s, 'w'), b = queenSurrounded(s, 'b');
  return w && b ? 'draw' : w ? 'b' : b ? 'w' : null;
}
export function legalMoves(s) { // [{ id, from|null, to, by? }] or [{ pass:true }]; `by` = cell of the thrower
  if (result(s)) return [];
  const c = toMove(s), hand = s.hands[c], turn = (s.ply >> 1) + 1, moves = [], seen = new Set();
  const add = m => { const k = m.id + '>' + m.to; if (!seen.has(k)) { seen.add(k); moves.push(m); } };
  // --- placing ---
  let spots;
  if (s.ply === 0) spots = ['0,0'];
  else if (s.ply === 1) spots = near('0,0');
  else {
    spots = new Set();
    for (const k of s.board.keys()) if (top(s, k).c === c) for (const n of near(k))
      if (!H(s, n) && near(n).every(x => !H(s, x) || top(s, x).c === c)) spots.add(n);
  }
  const full = { Q: 1, B: 2, S: 2, G: 3, A: 3, M: 1, L: 1, P: 1 };
  for (const t in hand) {
    if (!hand[t] || (t === 'Q' && turn === 1) || (turn === 4 && hand.Q && t !== 'Q')) continue;
    const id = c + t + (full[t] > 1 ? full[t] - hand[t] + 1 : '');
    for (const to of spots) add({ id, from: null, to });
  }
  // --- moving (only once your queen is down) ---
  if (!hand.Q) {
    const pins = pinned(s);
    for (const [k, st] of [...s.board]) {
      const p = st.at(-1);
      if (p.c !== c || p.id === s.last) continue;      // the piece moved last turn is frozen
      const onTop = st.length > 1;
      const copies = p.t !== 'M' ? [p.t] : onTop ? ['B'] : [...new Set(near(k).map(n => top(s, n)?.t).filter(t => t && t !== 'M'))];
      if (!pins.has(k)) {
        st.pop(); if (!st.length) s.board.delete(k);
        const dests = copies.flatMap(t => walk[t](s, k));
        if (st.length) st.push(p); else s.board.set(k, [p]);
        for (const to of dests) add({ id: p.id, from: k, to });
      }
      if (copies.includes('P') && !onTop) for (const a of near(k)) { // throw a neighbor over the pillbug
        if (H(s, a) !== 1 || pins.has(a) || top(s, a).id === s.last) continue;
        const v = s.board.get(a); s.board.delete(a);
        if (canStep(s, a, k)) for (const b of near(k)) if (!H(s, b) && b !== a && canStep(s, k, b)) add({ id: v[0].id, from: a, to: b, by: k });
        s.board.set(a, v);
      }
    }
  }
  return moves.length ? moves : [{ pass: true }];
}
export function play(s, m) { // mutates; undo(s) reverses it
  s.log.push({ m, last: s.last });
  if (!m.pass) {
    let p;
    if (m.from === null) { p = { id: m.id, c: m.id[0], t: m.id[1] }; s.hands[p.c][p.t]--; }
    else { const st = s.board.get(m.from); p = st.pop(); if (!st.length) s.board.delete(m.from); }
    if (s.board.has(m.to)) s.board.get(m.to).push(p); else s.board.set(m.to, [p]);
  }
  s.last = m.pass || m.from === null ? null : m.id;
  s.ply++;
}
export function undo(s) {
  const { m, last } = s.log.pop(); s.ply--; s.last = last;
  if (m.pass) return;
  const st = s.board.get(m.to), p = st.pop(); if (!st.length) s.board.delete(m.to);
  if (m.from === null) s.hands[p.c][p.t]++;
  else if (s.board.has(m.from)) s.board.get(m.from).push(p); else s.board.set(m.from, [p]);
}
export function perft(s, d) {
  if (!d) return 1;
  const ms = legalMoves(s); if (d === 1) return ms.length;
  let n = 0; for (const m of ms) { play(s, m); n += perft(s, d - 1); undo(s); } return n;
}
