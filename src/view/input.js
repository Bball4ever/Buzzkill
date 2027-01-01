// Pointer handling: one finger or left drag turns, two fingers pinch and pan, right drag pans, wheel zooms.
// A tap is a single short press that never moved past the slop and never had a second finger.
import { CAMERA, INPUT } from '../config.js';

export function attachInput(canvas, camera, onTap) {
  const down = new Map();
  let tap = null, many = false;
  canvas.style.touchAction = 'none';
  const mid = () => {
    const [a, b] = [...down.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const on = {
    pointerdown(e) {
      canvas.setPointerCapture?.(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
      if (down.size === 1) { many = false; tap = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }
      else { many = true; tap = null; }
      camera.hold(true);
    },
    pointermove(e) {
      const p = down.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (many) {
        if (down.size !== 2) { p.x = e.clientX; p.y = e.clientY; return; } // wait for every finger to lift
        const a = mid();
        p.x = e.clientX;
        p.y = e.clientY;
        const b = mid();
        camera.pan(b.x - a.x, b.y - a.y);
        camera.zoom(a.d / b.d);
        return;
      }
      if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= INPUT.tapSlop) return;
      tap = null;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.button === 2 || p.button === 1) camera.pan(dx, dy);
      else camera.turn(dx, dy);
    },
    pointerup(e) { lift(e, true); },
    pointercancel(e) { lift(e, false); },
    wheel(e) {
      e.preventDefault(); // also stops a trackpad pinch from zooming the page
      camera.zoom(Math.exp(e.deltaY * (e.deltaMode ? 24 : 1) * (e.ctrlKey ? 5 : 1) * CAMERA.wheelStep));
    },
    contextmenu(e) { e.preventDefault(); },
  };
  function lift(e, ok) {
    if (!down.delete(e.pointerId)) return;
    if (!down.size) camera.hold(false);
    if (ok && tap && !many) onTap(e.clientX, e.clientY, e.pointerType);
    tap = null;
  }
  for (const [k, f] of Object.entries(on)) canvas.addEventListener(k, f, { passive: false });
  return () => { for (const [k, f] of Object.entries(on)) canvas.removeEventListener(k, f); };
}
