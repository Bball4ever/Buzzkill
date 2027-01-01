// Online games you are in, kept in this browser so a refresh, a dropped line or a closed tab doesn't lose them.
import { NET, TIMES } from '../config.js';
import { Match } from '../game/match.js';
import { cleanName, isCode } from '../net/protocol.js';
import { EXPANSIONS } from '../rules/notation.js';

const TAB = 'buzzkill.tab', START = 'buzzkill.online.';
const keyOf = (code, host) => `${START}${code}.${host ? 'host' : 'friend'}`; // both can be on one computer
const count = (v, or = 0) => (Number.isSafeInteger(v) && v >= 0 && v <= 99_999 ? v : or);
const timeOf = v => (TIMES.some(t => t.id === v) ? v : 'none');
const clockOf = c => (Number.isFinite(c?.w) && Number.isFinite(c?.b) ? { w: c.w, b: c.b } : null);
const isColor = c => c === 'w' || c === 'b';

// A usable saved game, or null for anything damaged or too old.
function check(text, code, host) {
  let g;
  try { g = JSON.parse(text); } catch { return null; }
  if (!g || typeof g !== 'object' || !isCode(code) || !isCode(g.key) || g.host !== host || !(Date.now() - g.at < NET.keepMs)) return null;
  const base = { code, host, key: g.key, name: cleanName(g.name, ''), round: count(g.round), setup: null };
  if (host) {
    if (!EXPANSIONS.includes(g.setup?.expansions) || !isColor(g.setup.hostColor)) return null;
    base.setup = { expansions: g.setup.expansions, hostColor: g.setup.hostColor, time: timeOf(g.setup.time) };
  }
  if (!base.round) return base; // not started yet
  const match = Match.fromText(g.text), s = g.score ?? {}, o = g.game ?? {};
  if (!match || !isColor(g.hostColor) || !isCode(g.friend?.key)) return null;
  if (g.end && !match.conclude(g.end, { overrule: true })) return null;
  return {
    ...base, match, expansions: match.expansions, hostColor: g.hostColor, time: timeOf(g.time), clock: clockOf(g.clock),
    friend: { key: g.friend.key, name: cleanName(g.friend.name) },
    score: { mine: count(s.mine), theirs: count(s.theirs) },
    heard: Number.isFinite(g.heard) ? Math.min(g.heard, Date.now()) : g.at,
    game: {
      mends: count(o.mends), nextOffer: count(o.nextOffer), wish: o.wish === true,
      resignedAt: count(o.resignedAt, null), offer: count(o.offer, null), answered: count(o.answered, null),
      over: ['left', 'none', 'broken', 'flag', 'late'].includes(o.over) ? o.over : null,
    },
  };
}
const get = (store, key) => { try { return store().getItem(key); } catch { return null; } };
const local = () => localStorage, tab = () => sessionStorage;

export const load = (code, host) => check(get(local, keyOf(code, host)), code, host);
export function save(code, game) {
  try {
    localStorage.setItem(keyOf(code, game.host), JSON.stringify({ ...game, at: Date.now() }));
    sessionStorage.setItem(TAB, `${code}.${game.host}`);
  } catch { /* storage full or blocked: a refresh will lose the game, nothing else */ }
}
export function forget(code, host) {
  try { localStorage.removeItem(keyOf(code, host)); sessionStorage.removeItem(TAB); } catch { /* nothing to forget */ }
}
// Was this tab in that game before the refresh? true as host, false as friend, null for neither.
export function thisTab(code) {
  const t = get(tab, TAB);
  return t === `${code}.true` ? true : t === `${code}.false` ? false : null;
}
export function unfinished() { // games to offer on the menu. Clears out old ones on the way
  const out = [];
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(START)) continue;
      const [code, role] = k.slice(START.length).split('.'), g = check(localStorage.getItem(k), code, role === 'host');
      if (!g) localStorage.removeItem(k);
      else if (g.round && !g.match.result()) out.push(g);
    }
  } catch { /* storage blocked */ }
  return out;
}

// Only one tab may play a seat. lock() waits up to ms and gives a function that lets go, or null when it's taken.
const lockName = (code, host) => `buzzkill-${code}-${host ? 'host' : 'friend'}`;
export function lock(code, host, ms) {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise(done => {
    navigator.locks.request(lockName(code, host), { signal: AbortSignal.timeout(ms) }, () => new Promise(release => done(release))).catch(() => done(null));
  });
}
export async function isLocked({ code, host }) {
  const { held = [] } = await navigator.locks?.query() ?? {};
  return held.some(l => l.name === lockName(code, host));
}
