// Moves and whole games as short strings.
//   wA1@2,-1        place       wA1:2,-1>0,3   move or throw       pass
//   1|MLP|wA1@0,0;bG1@1,0;...|resign:w      last field: '', 'resign:w', 'resign:b' or 'agreed'
const ID = '[wb](?:[QMLP]|[BS][12]|[GA][123])';
const NUM = '(?:0|-?[1-9]\\d{0,3})';
const MOVE = new RegExp(`^(${ID})(?:@|:(${NUM},${NUM})>)(${NUM},${NUM})$`);
export const EXPANSIONS = ['', 'M', 'L', 'P', 'ML', 'MP', 'LP', 'MLP'];
const ENDS = ['', 'resign:w', 'resign:b', 'agreed'];
const MAX_TEXT = 1_000_000;

export function moveText(m) {
  if (m.pass) return 'pass';
  return m.from === null ? `${m.id}@${m.to}` : `${m.id}:${m.from}>${m.to}`;
}
export function parseMove(text) { // null when badly formed
  if (typeof text !== 'string' || text.length > 40) return null;
  if (text === 'pass') return { pass: true };
  const x = MOVE.exec(text);
  return x && { id: x[1], from: x[2] ?? null, to: x[3] };
}
export const gameText = (expansions, moves, end = '') => `1|${expansions}|${moves.join(';')}|${end}`;
export function parseGame(text) { // { expansions, moves: [text], end } or null
  if (typeof text !== 'string' || text.length > MAX_TEXT) return null;
  const f = text.split('|');
  if (f.length !== 4 || f[0] !== '1' || !EXPANSIONS.includes(f[1]) || !ENDS.includes(f[3])) return null;
  const moves = f[2] ? f[2].split(';') : [];
  return moves.every(parseMove) ? { expansions: f[1], moves, end: f[3] } : null;
}
