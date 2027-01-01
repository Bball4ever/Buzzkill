// Which space an arrow key goes to: the nearest one that way, judged by what is on screen.
const WAYS = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
export const isArrow = key => key in WAYS;

// from: { x, y }, spots: [{ cell, x, y }]. Null when there is nothing that way.
export function steer(from, key, spots) {
  const [dx, dy] = WAYS[key];
  let best = null, least = Infinity;
  for (const s of spots) {
    const x = s.x - from.x, y = s.y - from.y, ahead = x * dx + y * dy, aside = Math.abs(x * dy) + Math.abs(y * dx);
    if (ahead <= 1) continue;
    const far = ahead + 2 * aside;
    if (far < least) { least = far; best = s.cell; }
  }
  return best;
}
export function nearest(to, spots) {
  let best = null, least = Infinity;
  for (const s of spots) { const d = Math.hypot(s.x - to.x, s.y - to.y); if (d < least) { least = d; best = s.cell; } }
  return best;
}
