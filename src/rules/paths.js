// The route a legal move takes, for drawing it. Call before playing the move.
import { CELLS, isPlacement, isThrow, moveFrom, movePiece, moveTo, NEAR, PASS, TYPES } from './engine.js';

// { kind: 'place' | 'walk' | 'hop' | 'climb' | 'throw', cells: [{ q, r, level }] }, or null for a pass.
// `level` is how many bugs are under the mover at that point.
export function pathOf(e, m) {
  if (m === PASS) return null;
  const to = moveTo(m), out = (kind, cells) => ({ kind, cells: cells.map(c => ({ q: e.trueQ(c), r: e.trueR(c), level: e.height[c] })) });
  if (isPlacement(m)) return out('place', [to]);
  const from = moveFrom(m), p = movePiece(m), by = isThrow(m) ? e.throwersFor(m)[0] : -1;
  const powers = e.powers(p, from); // read before lifting: a mosquito on a stack is only a beetle
  e.lift(from);
  try {
    if (by >= 0) return out('throw', [from, by, to]);
    let best = null;
    for (let t = 0; t < 8; t++) {
      if (!(powers & (1 << t))) continue;
      const path = ROUTES[TYPES[t]](e, from, to);
      if (path && (!best || path.cells.length < best.cells.length)) best = path;
    }
    return best && out(best.kind, best.cells);
  } finally {
    e.put(p, from);
  }
}

const crawl = (e, a, i) => e.height[NEAR[a * 8 + i]] === 0 && e.canStep(a, i);
const oneStep = (e, a, b, test) => {
  for (let i = 0; i < 6; i++) if (NEAR[a * 8 + i] === b && test(e, a, i)) return [a, b];
  return null;
};
const walk = cells => cells && { kind: 'walk', cells };
const queen = (e, a, b) => walk(oneStep(e, a, b, crawl));

const ROUTES = {
  Q: queen,
  P: queen,
  B(e, a, b) {
    const cells = oneStep(e, a, b, (x, c, i) => x.canStep(c, i));
    return cells && { kind: e.height[a] || e.height[b] ? 'climb' : 'walk', cells };
  },
  A(e, a, b) { // shortest way round
    const prev = new Int16Array(CELLS).fill(-1), queue = [a];
    prev[a] = a;
    for (const c of queue) {
      if (c === b) break;
      for (let i = 0; i < 6; i++) {
        const n = NEAR[c * 8 + i];
        if (prev[n] < 0 && crawl(e, c, i)) { prev[n] = c; queue.push(n); }
      }
    }
    if (prev[b] < 0) return null;
    const cells = [b];
    while (cells[0] !== a) cells.unshift(prev[cells[0]]);
    return walk(cells);
  },
  S(e, a, b) {
    const go = cells => {
      const c = cells.at(-1);
      if (cells.length === 4) return c === b ? cells : null;
      for (let i = 0; i < 6; i++) {
        const n = NEAR[c * 8 + i];
        const found = !cells.includes(n) && crawl(e, c, i) && go([...cells, n]);
        if (found) return found;
      }
      return null;
    };
    return walk(go([a]));
  },
  G(e, a, b) {
    for (let i = 0; i < 6; i++) {
      const cells = [a];
      let c = NEAR[a * 8 + i];
      for (; e.height[c]; c = NEAR[c * 8 + i]) cells.push(c);
      if (c === b && cells.length > 1) return { kind: 'hop', cells: [...cells, b] };
    }
    return null;
  },
  L(e, a, b) {
    for (let i = 0; i < 6; i++) {
      const x = NEAR[a * 8 + i];
      if (!e.height[x] || !e.canStep(a, i)) continue;
      for (let j = 0; j < 6; j++) {
        const y = NEAR[x * 8 + j];
        if (!e.height[y] || !e.canStep(x, j)) continue;
        for (let k = 0; k < 6; k++) if (NEAR[y * 8 + k] === b && !e.height[b] && e.canStep(y, k)) return { kind: 'climb', cells: [a, x, y, b] };
      }
    }
    return null;
  },
  M: () => null,
};
