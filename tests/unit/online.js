// Two players joined by a pretend link, with no screen. Needs fake timers.
import { vi } from 'vitest';
import { UI } from '../../src/config.js';
import { Match } from '../../src/game/match.js';
import { parseMessage, randomCode } from '../../src/net/protocol.js';
import { Session } from '../../src/net/session.js';
import { remotePlayer } from '../../src/players/remote.js';

export function wire(delay = 20) { // two ends, messages arrive in order after a delay
  const end = () => ({ onMessage: null, onClose: null, open: true, sent: [], hold: false });
  const a = end(), b = end();
  for (const [x, y] of [[a, b], [b, a]]) {
    x.send = text => { if (x.open) { x.sent.push(text); setTimeout(() => y.onMessage?.(text), delay); } };
    x.close = () => { if (!x.open) return; x.open = y.open = false; x.onMessage = x.onClose = null; setTimeout(() => y.onClose?.(), delay); };
  }
  return [a, b];
}
// Does what the game screen does: applies moves, waits for the slide, passes for a stuck player.
export class Table {
  constructor({ expansions, mine, name }, session, { slide = 50 } = {}) {
    const color = mine === 'w' ? 'b' : 'w', live = f => (...a) => (this.gone ? undefined : f(...a));
    Object.assign(this, { mine, name, slide, match: new Match(expansions), frozen: false, busy: false, token: 0, ends: [], replaced: 0 });
    this.remote = remotePlayer(session);
    this.remote.start(color, live(m => this.submit(color, m)), () => {}, {
      match: () => this.match,
      resign: live(c => { if (this.match.resign(c, { overrule: true })) this.finish(); }),
      end: live(r => { if (this.match.abandon(r)) this.finish(); }),
      freeze: live(on => { this.frozen = on; }),
      replace: live(m => { this.match = m; this.token++; this.busy = this.frozen = false; this.replaced++; this.next(); }),
    });
    this.next();
  }
  submit(color, move) {
    if (this.busy || color !== this.match.turn || !this.match.play(move)) return false;
    this.remote.moved(this.match.history.at(-1), this.match);
    this.busy = true;
    this.after(this.slide, () => { this.busy = false; this.next(); });
    return true;
  }
  after(ms, f) { const t = ++this.token; setTimeout(() => t === this.token && !this.gone && f(), ms); }
  next() {
    if (this.match.result()) return this.finish();
    if (this.match.moves()[0].pass) {
      this.busy = true;
      return this.after(UI.passDelayMs, () => { this.match.play({ pass: true }); this.remote.moved('pass', this.match); this.busy = false; this.next(); });
    }
    if (this.match.turn !== this.mine) this.remote.turn(this.match);
  }
  get canMove() { return !this.busy && !this.frozen && !this.match.result() && this.match.turn === this.mine && !this.match.moves()[0].pass; }
  play(move) { return this.canMove && this.submit(this.mine, move); }
  resign() { if (this.match.resign(this.mine)) this.finish(); }
  finish() { this.token++; this.busy = this.frozen = false; this.ends.push(this.match.result()); this.remote.ended(this.match.result(), this.match); }
}
export function person(host, { setup = { expansions: 'MLP', hostColor: 'w' }, slide, name = host ? 'Hana' : 'Finn', key = randomCode() } = {}) {
  const p = { events: [], table: null };
  const note = type => x => p.events.push(x ? `${type}:${x}` : type);
  p.session = new Session({ host, name, key, setup: host ? setup : null, on: { start: g => { p.table = new Table(g, p.session, { slide }); }, full: note('full'), version: note('version'), lost: note('lost') } });
  return p;
}
export function pair(options = {}) {
  const host = person(true, options.host), friend = person(false, options.friend), [a, b] = wire(options.delay);
  host.link = a;
  friend.link = b;
  host.session.knock(a);
  friend.session.knock(b);
  vi.advanceTimersByTime(200);
  return { host, friend, both: [host, friend] };
}
export const sentTypes = p => p.link.sent.map(t => parseMessage(t)?.type);
