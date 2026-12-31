// Hex coordinates <-> table positions. Pointy-top hexes of size 1; x is right, z is away from the player.
const W = Math.sqrt(3);
export const cellKey = (q, r) => `${q},${r}`;
export const parseCell = key => { const [q, r] = key.split(',').map(Number); return { q, r }; };
export const hexToWorld = (q, r) => ({ x: W * (q + r / 2), z: -1.5 * r });
export function worldToHex(x, z) {
  const fr = z / -1.5, fq = x / W - fr / 2, fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr);
  const s = Math.round(fs), dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q: q + 0, r: r + 0 };
}
