// The How to Play page. The pictures ask the rules module where each bug can go.
import { BUG_NAMES, VIEW } from '../config.js';
import { Match } from '../game/match.js';
import { el } from './dom.js';
import { n } from './draw.js';
import { bugIcon } from './icons.js';
import { BUGS, RULES, SPOTS, THROWING } from './lessons.js';

const place = (q, r) => [Math.sqrt(3) * (q + r / 2), 1.5 * r];
const hex = (x, y, size) => Array.from({ length: 6 }, (_, i) => { const a = (i + 0.5) * Math.PI / 3; return `${(x + size * Math.cos(a)).toFixed(2)},${(y + size * Math.sin(a)).toFixed(2)}`; }).join(' ');

// Which spaces a picture marks: [{ cell, thrown }], each once.
export function marksFor({ spot, show, throwing }) {
  const match = Match.fromText(SPOTS[spot]), thrower = throwing && match.board().find(c => c.stack.at(-1) === throwing);
  const moves = match.moves().filter(m => (throwing ? m.by === `${thrower.q},${thrower.r}` : show === 'hand' ? m.from === null : m.id === show && m.from !== null && !m.by));
  return [...new Set(moves.map(m => m.to))].map(cell => ({ cell, thrown: !!throwing }));
}
function picture(what) {
  const board = Match.fromText(SPOTS[what.spot]).board(), marks = marksFor(what), mover = what.show ?? what.throwing;
  const all = [...board.map(c => [c.q, c.r]), ...marks.map(m => m.cell.split(',').map(Number))].map(([q, r]) => place(q, r));
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]), x0 = Math.min(...xs) - 1.1, y0 = Math.min(...ys) - 1.2, w = Math.max(...xs) + 1.1 - x0, h = Math.max(...ys) + 1.2 - y0;
  const count = marks.length, name = BUG_NAMES[mover?.[1]];
  const label = what.show === 'hand' ? `A new bug has ${count} possible spaces here` : what.throwing ? `The pillbug can throw to ${count} spaces here` : count ? `The ${name.toLowerCase()} can move to ${count} ${count === 1 ? 'space' : 'spaces'} here` : `The ${name.toLowerCase()} can't move here`;
  const svg = n('svg', { viewBox: `${x0} ${y0} ${w} ${h}`, class: 'how-picture', role: 'img', 'aria-label': label });
  svg.style.maxWidth = `${Math.round(w * 26)}px`; // every picture at the same scale
  for (const c of board) {
    const [x, y] = place(c.q, c.r), top = c.stack.at(-1), icon = bugIcon(top[1], top[0]);
    for (const [k, v] of Object.entries({ x: x - 1, y: y - 1, width: 2, height: 2 })) icon.setAttribute(k, v);
    svg.append(icon);
    if (top === mover) svg.append(n('polygon', { points: hex(x, y, 0.96), fill: 'none', stroke: '#ffd95a', 'stroke-width': 0.16, 'stroke-linejoin': 'round' }));
  }
  for (const { cell, thrown } of marks) {
    const [x, y] = place(...cell.split(',').map(Number)), color = thrown ? VIEW.mark.throw : VIEW.mark.walk, taken = board.some(c => `${c.q},${c.r}` === cell);
    svg.append(n('polygon', { points: hex(x, y, 0.84), fill: color, 'fill-opacity': taken ? 0.25 : 0.6, stroke: color, 'stroke-width': 0.12, 'stroke-linejoin': 'round' }));
  }
  return svg;
}
const words = text => [text].flat().map(t => el('p', {}, t));
const bug = b => el('section', { class: 'how-bug' }, el('h3', {}, bugIcon(b.type, 'w'), BUG_NAMES[b.type]), ...words(b.text), picture(b), ...(b.type === 'P' ? [...words(THROWING.text), picture(THROWING)] : []));

export function howToPlay() { // everything below the page's own title
  return el('div', { class: 'how' },
    ...RULES.map(r => el('section', {}, el('h2', {}, r.title), ...words(r.text), r.spot && picture(r))),
    el('h2', {}, 'The bugs'),
    el('p', {}, 'In each picture, the bug with the gold edge can go to the green spaces.'),
    ...BUGS.filter(b => !b.extra).map(bug),
    el('h2', {}, 'The extra bugs'),
    el('p', {}, 'You can switch each of these on or off before a game.'),
    ...BUGS.filter(b => b.extra).map(bug),
    el('h2', {}, 'Looking around'),
    el('p', {}, 'Drag to turn the view. Pinch or scroll to zoom. Move it with two fingers or a right-drag. Re-center puts everything back in view.'),
    el('p', {}, 'On a keyboard: Tab reaches your bugs, the arrow keys move between spaces, Enter picks and Escape cancels.'));
}
