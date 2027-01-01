// Small helpers for drawing faces in code.
const NS = 'http://www.w3.org/2000/svg';
export const n = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
export const oval = (x, y, rx, ry, fill, turn = 0, more = {}) => n('ellipse', { cx: x, cy: y, rx, ry, fill, transform: `rotate(${turn} ${x} ${y})`, ...more });
export const path = (d, fill, stroke, width = 4) => n('path', { d, fill, ...(stroke ? { stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } : {}) });
export const line = (d, stroke, width = 4) => path(d, 'none', stroke, width);
export const eye = (x, y, r = 7, look = [0, 0], lid = null) => [oval(x, y, r, r, '#fff'), oval(x + look[0], y + look[1], r * 0.5, r * 0.5, '#1d1512'), lid && path(`M${x - r - 1} ${y}A${r + 1} ${r + 1} 0 0 1 ${x + r + 1} ${y}Z`, lid)];
export function svg(name, ...parts) {
  const s = n('svg', { viewBox: '0 0 100 100', class: name, 'aria-hidden': 'true' });
  s.append(...parts.flat().filter(Boolean));
  return s;
}
