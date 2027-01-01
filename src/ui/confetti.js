// A short burst of paper for the winner, drawn on its own see-through layer.
import { VIEW, WIN } from '../config.js';
import { el } from './dom.js';

export function createConfetti() {
  const layer = el('canvas', { class: 'confetti', hidden: true, 'aria-hidden': 'true' }), g = layer.getContext('2d');
  let frame = 0;
  const stop = () => { cancelAnimationFrame(frame); frame = 0; layer.hidden = true; };
  return {
    layer, stop,
    get running() { return !!frame; },
    start() {
      stop();
      layer.hidden = false;
      const w = layer.width = layer.clientWidth, h = layer.height = layer.clientHeight, colors = Object.values(VIEW.bugs), began = performance.now();
      const bits = Array.from({ length: WIN.confetti }, (_, i) => ({ x: Math.random() * w, y: -Math.random() * h * 0.6 - 10, vx: (Math.random() - 0.5) * 80, vy: h * (0.45 + Math.random() * 0.4), turn: Math.random() * 7, spin: (Math.random() - 0.5) * 12, size: 5 + Math.random() * 6, color: colors[i % colors.length] }));
      const draw = now => {
        const t = (now - began) / 1000;
        if (t * 1000 > WIN.confettiMs) return stop();
        g.clearRect(0, 0, w, h);
        g.globalAlpha = Math.min(1, (WIN.confettiMs / 1000 - t) * 2); // fade out at the end
        for (const b of bits) {
          g.save();
          g.translate(b.x + b.vx * t, b.y + b.vy * t);
          g.rotate(b.turn + b.spin * t);
          g.fillStyle = b.color;
          g.fillRect(-b.size / 2, -b.size / 4, b.size, (b.size / 2) * Math.abs(Math.cos(b.turn + b.spin * t)) + 1);
          g.restore();
        }
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    },
  };
}
