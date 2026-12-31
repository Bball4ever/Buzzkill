import * as ref from '../../src/rules/reference.js';
import { Engine, FULL, TYPES } from '../../src/rules/engine.js';

export const SETS = ['', 'M', 'L', 'P', 'ML', 'MP', 'LP', 'MLP'];
export const PERFT = { // PLAN.md section 6
  '': [4, 96, 1440, 21600, 516240],
  M: [5, 150, 2610, 45414, 1252800],
  L: [5, 150, 2610, 45414, 1252800],
  P: [5, 150, 2610, 45414, 1255932],
  ML: [6, 216, 4320, 86400, 2725920],
  MP: [6, 216, 4320, 86400, 2730888],
  LP: [6, 216, 4320, 86400, 2730240],
  MLP: [7, 294, 6678, 151686, 5427108],
};
export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
export const short = m => (m.pass ? 'pass' : `${m.id} ${m.from} ${m.to}`);
export const list = ms => ms.map(short).sort();

function loadReference({ stacks, ply, last = null, expansions = '' }) {
  const s = ref.newGame(expansions), used = {};
  for (const [k, ids] of Object.entries(stacks)) {
    s.board.set(k, ids.map(id => ({ id, c: id[0], t: id[1] })));
    for (const id of ids) {
      s.hands[id[0]][id[1]]--;
      (used[id.slice(0, 2)] ||= []).push(Number(id[2] || 1));
    }
  }
  for (const [k, ns] of Object.entries(used)) {
    ns.sort();
    if (ns.length > FULL[TYPES.indexOf(k[1])] || ns.some((n, i) => n !== i + 1)) throw new Error(`bad numbering for ${k}`);
  }
  s.ply = ply;
  s.last = last;
  return s;
}
// A position in both engines. Every query checks that they agree.
export function setup(desc) {
  const s = loadReference(desc), e = Engine.load(desc);
  const pos = {
    s, e,
    moves() {
      const a = list(ref.legalMoves(s)), b = list(e.legalMoves().map(m => e.describe(m)));
      if (a.join() !== b.join()) throw new Error(`engines differ\nreference: ${a}\nengine: ${b}`);
      return a;
    },
    dests: id => pos.moves().filter(m => m.startsWith(id + ' ') && !m.includes(' null ')).map(m => m.split(' ')[2]).sort(),
    play(id, to) {
      const packed = e.legalMoves().find(m => { const d = e.describe(m); return id === 'pass' ? d.pass : d.id === id && d.to === to; });
      if (packed === undefined) throw new Error('not legal');
      ref.play(s, e.describe(packed));
      e.play(packed);
    },
    result() {
      const a = ref.result(s), b = e.result();
      if (a !== b) throw new Error(`results differ ${a} ${b}`);
      return a;
    },
  };
  return pos;
}
