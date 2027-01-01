// Flat bug pictures for buttons, drawn from the same shapes as the 3D bugs.
import { VIEW } from '../config.js';
import { drawBug } from '../view/shapes.js';

const NS = 'http://www.w3.org/2000/svg';
const make = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const HEX = Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 6 + (i * Math.PI) / 3; return `${(0.9 * Math.cos(a)).toFixed(3)},${(0.9 * Math.sin(a)).toFixed(3)}`; }).join(' ');

export function bugIcon(type, side) {
  const svg = make('svg', { viewBox: '-1 -1 2 2', class: 'bug', 'aria-hidden': 'true' }), parts = [];
  svg.append(make('polygon', { points: HEX, fill: VIEW.colors[side], stroke: VIEW.colors[side], 'stroke-width': 0.16, 'stroke-linejoin': 'round' }));
  drawBug(type, side,
    (color, x, z, w, l, h, turn = 0, lift = 0) => parts.push([h + lift, make('ellipse', { cx: x, cy: -z, rx: w, ry: l, fill: color, transform: `rotate(${(turn * 180) / Math.PI} ${x} ${-z})` })]),
    (color, pts, r = 0.035, lift = 0.05) => parts.push([lift, make('polyline', { points: pts.map(([x, z]) => `${x},${-z}`).join(' '), fill: 'none', stroke: color, 'stroke-width': r * 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })]));
  parts.sort((a, b) => a[0] - b[0]);
  svg.append(...parts.map(p => p[1]));
  return svg;
}
