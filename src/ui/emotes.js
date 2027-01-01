// Quick chat: eight set phrases and six bug faces, all drawn here in code. Players can't type anything else.
import { eye, line, oval, path, svg } from './draw.js';

export const PHRASES = ['Good luck!', 'Nice move', 'Ouch', 'Hmm...', 'Buzz off', 'Oops', 'Good game', 'One more?'];
const INK = '#1d1512';
const head = (color, feelers) => [line('M36 30Q30 14 22 12M64 30Q70 14 78 12', feelers, 5), oval(50, 56, 36, 34, color)];
const shut = (x, y, up) => line(`M${x - 8} ${y}Q${x} ${y + (up ? -9 : 9)} ${x + 8} ${y}`, INK, 4);

const FACES = [
  ['Happy bee', () => [...head('#f2b21b', '#6b4a10'), ...eye(37, 50), ...eye(63, 50), line('M34 66Q50 82 66 66', INK), oval(27, 64, 5, 4, '#f08a5d'), oval(73, 64, 5, 4, '#f08a5d')]],
  ['Laughing beetle', () => [...head('#8f4fc9', '#4b2570'), shut(37, 50, true), shut(63, 50, true), path('M32 62H68Q66 84 50 84T32 62Z', INK), oval(50, 79, 9, 5, '#dc3328'), oval(22, 60, 4, 6, '#8fd0ff'), oval(78, 60, 4, 6, '#8fd0ff')]],
  ['Crying ant', () => [...head('#2f7fe0', '#1f4f93'), ...eye(37, 50, 8, [0, 3]), ...eye(63, 50, 8, [0, 3]), line('M36 76Q50 64 64 76', INK), path('M30 60Q24 72 30 76T34 62Z', '#bfe6ff'), path('M70 60Q76 72 70 76T66 62Z', '#bfe6ff')]],
  ['Angry spider', () => [...head('#a8622d', '#6d3a14'), ...eye(37, 54), ...eye(63, 54), line('M24 38 44 47M76 38 56 47', INK, 6), path('M34 70H66L62 80H38Z', '#fff', INK, 3), line('M44 70V80M56 70V80', INK, 2)]],
  ['Sleepy ladybug', () => [...head('#dc3328', INK), oval(50, 28, 20, 9, INK), shut(37, 54), shut(63, 54), oval(50, 72, 5, 6, INK), line('M70 14H82L70 26H82', '#fff', 4)]],
  ['Shocked grasshopper', () => [...head('#4fae3a', '#2b5f1f'), ...eye(36, 48, 11), ...eye(64, 48, 11), oval(50, 76, 8, 10, INK)]],
];
export const CHAT_COUNT = PHRASES.length + FACES.length;
export const faceName = i => FACES[i - PHRASES.length]?.[0];
export function face(i) { return svg('emote', ...FACES[i - PHRASES.length][1]()); }
export const chatLabel = id => PHRASES[id] ?? faceName(id);
