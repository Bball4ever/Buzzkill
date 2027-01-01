// Every tunable number.
export const VIEW = {
  maxPixelRatio: 2,
  tile: { radius: 0.95, corner: 0.2, height: 0.5, bevel: 0.08, gap: 0.015 },
  colors: { w: '#f3e6c8', b: '#34363c', background: '#2a1a12' },
  bugs: { Q: '#f2b21b', B: '#8f4fc9', S: '#a8622d', G: '#4fae3a', A: '#2f7fe0', M: '#98a1ab', L: '#dc3328', P: '#14a79b' },
  limbs: { w: '#4a3a2c', b: '#d9d2c4' }, // legs contrast with the tile
  mark: { walk: '#5dffa0', throw: '#ff4fb0', ring: '#ff3b30', alpha: 0.78, lift: 0.03 },
  ghost: 0.55,
  liftHeight: 0.45,
  shadowMap: 1024,
  table: 90,
};
export const CAMERA = {
  fov: 0.8,
  start: { alpha: -Math.PI / 2, beta: 0.62, radius: 13 },
  beta: [0.05, 1.35], // straight above .. never under the table
  radius: [5, 160],
  turnSpeed: 0.006,
  wheelStep: 0.0012,
  easeMs: 600,
  framePadding: 1.3, // hex sizes kept clear around the group
  minFrameRadius: 11,
};
export const INPUT = { tapSlop: 10 };
export const MOTION = { maxMs: 800, baseMs: 260, stepMs: 110, hopHeight: 0.7, settleMs: 160 };
export const UI = { passDelayMs: 900, toastMs: 3500 };
export const BUG_NAMES = { Q: 'Queen', B: 'Beetle', S: 'Spider', G: 'Grasshopper', A: 'Ant', M: 'Mosquito', L: 'Ladybug', P: 'Pillbug' };
export const BOT = {
  minThinkMs: 400, // never snap back faster than this
  graceMs: 2000, // how long past its time a silent bot gets before it is restarted
  maxDepth: 20,
  tableBits: 18,
  // Worth of things on the board, from the point of view of their owner. Order: Q B S G A M L P
  weights: {
    queenSides: [0, 15, 40, 80, 150, 300, 600], // cost of having this many sides of your own queen filled
    mobile: [20, 34, 14, 18, 44, 30, 22, 22], // a bug on the table that can move
    hand: [0, 26, 10, 13, 36, 24, 17, 17], // a bug still in hand
    covered: [0, 24, 4, 6, 24, 12, 8, 8], // extra cost when something sits on it
    onQueen: 90, // your bug on top of the enemy queen
    guard: 30, // your free pillbug beside your own queen
    nearQueen: [0, 0, 0, 0, 0, 0, 0, 0], // your bug touching the enemy queen, beyond the side it fills
    chase: [0, 3, 0, 0, 0, 0, 0, 0], // cost per space between this bug and the enemy queen
  },
};
// Six opponents. Style comes from weights and openings, which replace the ones above piece by piece. Level comes
// from thinking time, depth, and `slip`: how often a bot settles for any move scored within `margin` of its best.
// Nobody sees anything you can't, and nobody ever passes up a win in front of them.
export const BOTS = [
  {
    id: 'doug', name: 'Doug the Slug', level: 'Easiest', thinkMs: 300, maxDepth: 1, slip: { chance: 0.6, margin: 60 },
    weights: {},
    openings: ['SQA', 'GQA', 'BQS', 'GSQ', 'SGQ'],
  },
  {
    id: 'ant', name: 'Auntie Ant', level: 'Easy', thinkMs: 600, maxDepth: 2, slip: { chance: 0.25, margin: 35 },
    weights: { mobile: [20, 30, 12, 15, 80, 24, 18, 18], hand: [0, 26, 12, 15, 0, 24, 17, 17], nearQueen: [0, 0, 0, 0, 12, 0, 0, 0] },
    openings: ['AQA', 'SQA', 'AQA', 'GQA'],
  },
  {
    id: 'hops', name: 'Sir Hopsalot', level: 'Medium', thinkMs: 1000, maxDepth: 3, slip: { chance: 0.1, margin: 20 },
    weights: { mobile: [20, 30, 12, 40, 40, 26, 20, 20], hand: [0, 26, 12, 4, 36, 24, 17, 17], nearQueen: [0, 0, 0, 45, 0, 0, 0, 0], chase: [0, 1, 0, 3, 0, 0, 0, 0] },
    openings: ['GQG', 'GGQ', 'GQA', 'SQG'],
  },
  {
    id: 'bailiff', name: 'Beetle Bailiff', level: 'Medium', thinkMs: 1500, maxDepth: 20, slip: { chance: 0, margin: 0 },
    weights: { mobile: [20, 44, 12, 16, 40, 34, 20, 20], hand: [0, 20, 10, 13, 36, 22, 17, 17], onQueen: 320, nearQueen: [0, 40, 0, 0, 0, 20, 0, 0], chase: [0, 14, 0, 0, 0, 5, 0, 0] },
    openings: ['BQB', 'SQB', 'BQA', 'GQB'],
  },
  {
    id: 'warden', name: 'The Warden', level: 'Hard', thinkMs: 2000, maxDepth: 20, slip: { chance: 0, margin: 0 },
    weights: { mobile: [45, 60, 30, 38, 85, 56, 44, 44], hand: [0, 46, 20, 26, 66, 44, 32, 32], covered: [10, 40, 12, 16, 45, 24, 18, 18], onQueen: 130 },
    openings: ['SQA', 'GQA', 'SGQ', 'LQA'],
  },
  {
    id: 'mildred', name: 'Queen Mildred', level: 'Hardest', thinkMs: 4000, maxDepth: 20, slip: { chance: 0, margin: 0 },
    weights: {},
    openings: ['SQA', 'GQA', 'SGQ', 'BQA', 'LQA', 'PQA', 'PSQ', 'MQA', 'GSQ'],
  },
];
