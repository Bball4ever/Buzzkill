// Wins, losses and draws against each bot, kept in this browser.
import { readStore, writeStore } from './settings.js';

const KEY = 'buzzkill.record', count = v => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
export function recordOf(id) {
  const all = readStore(KEY), r = all && typeof all === 'object' && Object.hasOwn(all, id) ? all[id] : null;
  return { won: count(r?.won), lost: count(r?.lost), drawn: count(r?.drawn) };
}
export function addResult(id, outcome) { // 'won' | 'lost' | 'drawn', from the player's side
  const all = readStore(KEY), r = recordOf(id);
  r[outcome]++;
  writeStore(KEY, { ...(all && typeof all === 'object' && !Array.isArray(all) ? all : {}), [id]: r });
}
export function recordText(id) {
  const { won, lost, drawn } = recordOf(id);
  return won + lost + drawn ? `Won ${won}, lost ${lost}${drawn ? `, drew ${drawn}` : ''}` : 'Not played yet';
}
