// Every tunable number.
export const VIEW = {
  maxPixelRatio: 2,
  tile: { radius: 0.95, corner: 0.2, height: 0.5, bevel: 0.08, gap: 0.015 },
  colors: { w: '#f3e6c8', b: '#34363c', background: '#2a1a12' },
  bugs: { Q: '#f2b21b', B: '#8f4fc9', S: '#a8622d', G: '#4fae3a', A: '#2f7fe0', M: '#98a1ab', L: '#dc3328', P: '#14a79b' },
  limbs: { w: '#4a3a2c', b: '#d9d2c4' }, // legs contrast with the tile
  mark: { walk: '#5dffa0', throw: '#ff4fb0', ring: '#ff3b30', cursor: '#ffffff', last: '#ff8a1f', trail: '#ffb454', alpha: 0.78, soft: 0.9, lift: 0.03 },
  ghost: 0.55,
  liftHeight: 0.45,
  shadowMap: 1024,
  table: 90,
  lowScale: 0.6, // how sharp Low graphics are, next to High
  slowFps: 29, // just under 30, so a screen that only does 30 isn't called slow. Under this for slowSeconds in a row, graphics go to Low by themselves, once
  slowSeconds: 5,
};
export const CAMERA = {
  fov: 0.8,
  start: { alpha: -Math.PI / 2, beta: 0.62, radius: 13 },
  beta: [0.05, 1.35], // straight above .. never under the table
  radius: [5, 160],
  turnSpeed: 0.006,
  wheelStep: 0.0012,
  easeMs: 600,
  framePadding: 2.8, // table units kept in view around every bug: one whole space on all sides, and a bit
  room: { top: 86, bottom: 66, most: 0.22 }, // pixels left free for the speech bubble and for Confirm or Chat, but never more than this share of the table
  minFrameRadius: 11,
};
export const WIN = { swingMs: 1400, turn: 0.6, view: 3.2, confetti: 110, confettiMs: 2200 }; // the winning moment
export const INPUT = { tapSlop: 10 };
export const MOTION = { maxMs: 800, baseMs: 260, stepMs: 110, hopHeight: 0.7, settleMs: 160 };
export const LIBRARY = { keep: 200 }; // finished games remembered in this browser
export const UI = { replayMs: 700, passDelayMs: 900, toastMs: 3500, talkEvery: 3, talkMs: 4500 };
// Time limits. Each player gets `minutes` for the whole game, and `add` seconds back after every move.
export const TIMES = [
  { id: 'none', name: 'No limit' },
  { id: '5', name: '5 min', minutes: 5, add: 5 },
  { id: '10', name: '10 min', minutes: 10, add: 10 },
  { id: '20', name: '20 min', minutes: 20, add: 10 },
];
export const CLOCK = {
  tickMs: 100,
  lowMs: 20_000, // turns red
  freeMoves: 2, // clocks wait until each side has made its first move
  lagMs: 1500, // how much more time than we measured a friend may say they have left, for a slow line
  graceMs: 3000, // how long past zero a friend's clock goes here before they lose, in case their move is on its way
  quietMs: 12_000, // nothing heard for this long: the line may be down, so don't call time on them yet
};
// Daily games, sent back and forth as links.
export const DAILY = {
  format: '1', // raise when links change, or when the rules do
  days: [{ id: 1, name: '1 day' }, { id: 3, name: '3 days' }, { id: 7, name: '7 days' }, { id: 0, name: 'No limit' }],
  maxLink: 4000, // characters
  keepMs: 60 * 86_400_000, // a finished game older than this is forgotten
};
// Calling friends you have played before, without a link.
export const LOBBY = {
  version: 1, // raise when these messages change
  callers: 4, // people who may be introducing themselves at once
  open: 12, // calls at once
  longestMs: 180_000, // a call may last this long
  most: 40, // messages in one call
  maxMessage: 1000, // characters
  book: 50, // friends remembered
};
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
// The strongest balanced set found by playing hundreds of random sets against each other.
const STRONG = {
  queenSides: [0, 7, 78, 149, 313, 486, 639],
  mobile: [22, 47, 11, 10, 47, 37, 14, 13],
  hand: [0, 7, 7, 9, 19, 16, 10, 5],
  covered: [0, 24, 3, 4, 34, 6, 8, 19],
  onQueen: 296,
  guard: 18,
  nearQueen: [2, 63, 2, 6, 5, 50, 3, 6],
  chase: [3, 17, 3, 1, 1, 4, 3, 4],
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
    weights: { ...STRONG, mobile: [68, 105, 42, 42, 128, 87, 51, 51], hand: [0, 36, 27, 30, 75, 51, 36, 30], covered: [15, 60, 12, 12, 68, 24, 27, 36], onQueen: 180 },
    openings: ['SQA', 'GQA', 'SGQ', 'LQA'],
  },
  {
    id: 'mildred', name: 'Queen Mildred', level: 'Hardest', thinkMs: 4000, maxDepth: 20, slip: { chance: 0, margin: 0 },
    weights: STRONG,
    openings: ['SQA', 'GQA', 'SGQ', 'BQA', 'LQA', 'PQA', 'PSQ', 'MQA', 'GSQ'],
  },
];

// Playing a friend. Two browsers talk directly; a matchmaking server only introduces them.
export const NET = {
  version: '4', // raise this whenever the rules or the messages change, so mixed versions are told to refresh
  idPrefix: 'buzzkill-',
  server: {}, // empty = the free PeerJS cloud server. Or { host, port, path, secure } for your own
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }], // helps the two browsers find each other
  relays: [], // optional paid or self-hosted TURN servers, for networks that refuse direct links: { urls, username, credential }
  maxName: 16,
  maxMessage: 32_768, // characters
  maxMoves: 5000,
  maxStrikes: 20, // bad messages before we hang up
  rate: { burst: 40, perSecond: 10 }, // messages over this count as bad ones
  queue: 8, // moves we hold while the board is still busy
  mends: 3, // times a game may be put back together before giving up
  doors: 4, // people who may be knocking at once
  helloMs: 10_000,
  helloAgainMs: 1500, // the one who joins says hello this often until the host answers, in case one got lost
  hellos: 12, // more than this many is a nuisance
  mendMs: 15_000,
  pingMs: 5000,
  silentMs: 60_000, // no word for this long means they're gone. Generous, because phones pause hidden tabs
  serverMs: 12_000, // reaching the matchmaking server
  joinMs: 20_000, // reaching the friend
  chatMs: 2000, // one quick chat this often
  chatGapMs: 1500, // theirs are dropped when closer together than this
  claimMs: 180_000, // how long a friend may be gone before you can claim the win
  drawEvery: 3, // turns between two draw offers
  keepMs: 24 * 3600_000, // a saved game older than this is forgotten
  retryMs: [1000, 2000, 4000, 8000, 15_000], // growing gaps between tries
};
