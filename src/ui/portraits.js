// The six opponents' faces, drawn here in code.
const NS = 'http://www.w3.org/2000/svg';
const n = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
const oval = (x, y, rx, ry, fill, turn = 0, more = {}) => n('ellipse', { cx: x, cy: y, rx, ry, fill, transform: `rotate(${turn} ${x} ${y})`, ...more });
const path = (d, fill, stroke, width = 4) => n('path', { d, fill, ...(stroke ? { stroke, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } : {}) });
const line = (d, stroke, width = 4) => path(d, 'none', stroke, width);
const eye = (x, y, r = 7, look = [0, 0], lid = null) => [oval(x, y, r, r, '#fff'), oval(x + look[0], y + look[1], r * 0.5, r * 0.5, '#1d1512'), lid && path(`M${x - r - 1} ${y}A${r + 1} ${r + 1} 0 0 1 ${x + r + 1} ${y}Z`, lid)];
const INK = '#1d1512';

const DRAW = {
  doug: ['#b9cf9a', () => [ // heavy lids, eye stalks, a dopey smile
    line('M38 42 32 20M62 42 68 20', '#9a8f5a', 7),
    path('M14 100C14 62 30 38 50 38S86 62 86 100Z', '#b5a86b'), oval(50, 74, 20, 12, '#cbbf85'),
    ...eye(31, 19, 10, [2, 3], '#8a7f4c'), ...eye(69, 19, 10, [-1, 3], '#8a7f4c'),
    line('M36 70Q52 82 66 68', INK), oval(62, 75, 3, 5, '#d7e8c0')]],
  ant: ['#9fc4ec', () => [ // spectacles, hair bun, pearls
    line('M38 30Q28 12 18 16M62 30Q72 12 82 16', '#1f4f93', 4),
    oval(50, 22, 15, 12, '#dfe3ea'), oval(50, 54, 30, 32, '#2f7fe0'), path('M21 44Q50 12 79 44Q50 30 21 44Z', '#dfe3ea'),
    ...eye(38, 52, 8, [1, 1]), ...eye(62, 52, 8, [-1, 1]),
    ...[38, 62].map(x => oval(x, 52, 11, 11, 'none', 0, { stroke: '#f2b21b', 'stroke-width': 3 })), line('M49 52H51', '#f2b21b', 3),
    line('M40 72Q50 79 60 72', '#fff'), ...[26, 38, 50, 62, 74].map((x, i) => oval(x, 89 + [0, 4, 6, 4, 0][i], 5, 5, '#fff'))]],
  hops: ['#f3d9a4', () => [ // helmet with a plume, moustache
    path('M50 14C62 -4 84 2 88 20C76 12 64 16 54 22Z', '#dc3328'),
    oval(50, 58, 25, 34, '#4fae3a'), path('M23 52C22 24 36 16 50 16S78 24 77 52L66 46 50 52 34 46Z', '#b8c0c9'), line('M50 18V50', '#7f8994', 4),
    ...eye(39, 58, 7, [2, 0]), ...eye(61, 58, 7, [2, 0]),
    path('M50 72C42 66 32 70 26 80C36 80 44 80 50 75C56 80 64 80 74 80C68 70 58 66 50 72Z', '#2b5f1f')]],
  bailiff: ['#d6b6ee', () => [ // judge's collar, pincers, stern brow
    line('M36 26Q20 18 30 4M64 26Q80 18 70 4', '#4b2570', 7),
    oval(50, 54, 33, 32, '#8f4fc9'), line('M50 24V40', '#4b2570', 3),
    ...eye(37, 50, 8, [1, 2]), ...eye(63, 50, 8, [-1, 2]), line('M26 38 46 44M74 38 54 44', INK, 5), line('M40 69H60', INK),
    path('M30 80 50 86 70 80 66 100H34Z', '#fff'), line('M50 87V100', '#c9c3d2', 2)]],
  warden: ['#8e98a3', () => [ // peaked cap, one scar, bars behind
    ...[12, 32, 68, 88].map(x => line(`M${x} 0V100`, '#5d6670', 5)),
    oval(50, 62, 29, 30, '#a8622d'), path('M20 44C18 22 34 14 50 14S82 22 80 44Z', '#26364d'), path('M16 44H84L78 52H22Z', '#151f2e'), oval(50, 30, 7, 7, '#f2b21b'),
    ...eye(38, 63, 7, [0, 1], '#7c4519'), ...eye(62, 63, 7, [0, 1], '#7c4519'), line('M70 72 78 84', '#6d3a14', 3), line('M40 80H60', INK)]],
  mildred: ['#f0a9b8', () => [ // crown, lashes, one raised brow
    oval(18, 74, 12, 26, '#fff8e0', 24), oval(82, 74, 12, 26, '#fff8e0', -24),
    oval(50, 58, 29, 31, '#f2b21b'), path('M26 76Q50 92 74 76L70 82Q50 98 30 82Z', '#3b2a12'),
    path('M26 32 22 6 38 20 50 2 62 20 78 6 74 32Q50 24 26 32Z', '#ffd95a', '#b67a10', 2), oval(50, 20, 4, 5, '#dc3328'),
    ...eye(38, 53, 8, [0, 2], '#d8920f'), ...eye(62, 53, 8, [0, 2], '#d8920f'), line('M29 48 24 44M71 48 76 44', INK, 3), line('M54 38Q64 32 72 38', INK, 3),
    path('M42 70Q46 66 50 69Q54 66 58 70Q50 78 42 70Z', '#dc3328')]],
};
export function portrait(id) {
  const [back, draw] = DRAW[id], svg = n('svg', { viewBox: '0 0 100 100', class: 'portrait', 'aria-hidden': 'true' });
  svg.append(n('rect', { width: 100, height: 100, fill: back }), ...draw().filter(Boolean));
  return svg;
}
