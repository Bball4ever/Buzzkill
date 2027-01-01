// Our own camera control: turn, pan, zoom, and framing the group.
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CAMERA } from '../config.js';

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const smooth = t => t * t * (3 - 2 * t);

export function createCamera(stage) {
  const { scene, engine } = stage, s = CAMERA.start;
  const cam = new ArcRotateCamera('camera', s.alpha, s.beta, s.radius, Vector3.Zero(), scene);
  cam.fov = CAMERA.fov;
  cam.minZ = 0.5;
  cam.maxZ = 500;
  cam.lowerBetaLimit = null;
  let ease = null, held = false, reduced = false;
  const size = () => ({ w: engine.getRenderingCanvas().clientWidth || 1, h: engine.getRenderingCanvas().clientHeight || 1 });

  // Directions on the table for "right" and "up the screen".
  const axes = () => {
    const fx = -Math.cos(cam.alpha), fz = -Math.sin(cam.alpha);
    return { fx, fz, rx: fz, rz: -fx };
  };
  // Where a point lands: x and y in units of the view's half height, from the middle of the screen.
  function flatten(p, tx, tz, radius) {
    const { fx, fz, rx, rz } = axes(), sb = Math.sin(cam.beta), cb = Math.cos(cam.beta), T = Math.tan(CAMERA.fov / 2);
    const x = p.x - tx, z = p.z - tz, depth = radius - (-(x * fx + z * fz) * sb + p.y * cb);
    return { x: (x * rx + z * rz) / (depth * T), y: ((x * fx + z * fz) * cb + p.y * sb) / (depth * T) };
  }
  function freeArea(insets) {
    const { w, h } = size();
    return { left: (-w + 2 * insets.left) / h, right: (w - 2 * insets.right) / h, bottom: -1 + (2 * insets.bottom) / h, top: 1 - (2 * insets.top) / h };
  }
  function fit(points, insets) {
    const area = freeArea(insets), T = Math.tan(CAMERA.fov / 2), { fx, fz, rx, rz } = axes(), cb = Math.max(0.2, Math.cos(cam.beta));
    let tx = 0, tz = 0, radius = 30;
    for (const p of points) { tx += p.x / points.length; tz += p.z / points.length; }
    for (let i = 0; i < 14; i++) {
      const f = points.map(p => flatten(p, tx, tz, radius)), xs = f.map(p => p.x), ys = f.map(p => p.y);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const dx = ((x0 + x1 - area.left - area.right) / 2) * T * radius, dy = (((y0 + y1 - area.bottom - area.top) / 2) * T * radius) / cb;
      tx += rx * dx + fx * dy;
      tz += rz * dx + fz * dy;
      const need = Math.max((x1 - x0) / Math.max(0.2, area.right - area.left), (y1 - y0) / Math.max(0.2, area.top - area.bottom));
      radius = clamp(radius * need, [CAMERA.minFrameRadius, CAMERA.radius[1]]);
    }
    return { x: tx, z: tz, radius };
  }
  const apply = (x, z, radius) => {
    cam.target.x = x;
    cam.target.z = z;
    cam.radius = radius;
    stage.draw();
  };
  function goTo(goal, instant) {
    if (instant || reduced) { ease = null; return apply(goal.x, goal.z, goal.radius); }
    begin(goal, CAMERA.easeMs);
  }
  function begin(goal, ms) {
    const from = { x: cam.target.x, z: cam.target.z, radius: cam.radius, alpha: cam.alpha };
    ease = { from, goal: { alpha: cam.alpha, ...goal }, ms, start: performance.now() };
  }
  stage.onTick(now => {
    if (!ease) return;
    const t = Math.min(1, (now - ease.start) / ease.ms), k = smooth(t), { from, goal } = ease;
    cam.alpha = from.alpha + (goal.alpha - from.alpha) * k;
    apply(from.x + (goal.x - from.x) * k, from.z + (goal.z - from.z) * k, from.radius + (goal.radius - from.radius) * k);
    if (t === 1) ease = null;
  });

  return {
    cam,
    get easing() { return !!ease; },
    setReducedMotion(on) { reduced = on; },
    hold(on) { held = on; if (on) ease = null; }, // the player's hand is on the view
    turn(dx, dy) {
      cam.alpha -= dx * CAMERA.turnSpeed;
      cam.beta = clamp(cam.beta - dy * CAMERA.turnSpeed, CAMERA.beta);
      stage.draw();
    },
    pan(dx, dy) {
      const k = (2 * cam.radius * Math.tan(CAMERA.fov / 2)) / size().h, { fx, fz, rx, rz } = axes(), up = dy / Math.max(0.35, Math.cos(cam.beta));
      apply(cam.target.x + (-rx * dx + fx * up) * k, cam.target.z + (-rz * dx + fz * up) * k, cam.radius);
    },
    zoom(factor) {
      ease = null;
      apply(cam.target.x, cam.target.z, clamp(cam.radius * factor, CAMERA.radius));
    },
    frame(points, insets, { instant = false } = {}) { goTo(fit(points, insets), instant); },
    // Swing round to look at these points.
    swing(points, insets, { turn, ms }) {
      const { alpha } = cam;
      cam.alpha = alpha + turn; // measure as if already there
      const goal = { ...fit(points, insets), alpha: cam.alpha };
      cam.alpha = alpha;
      begin(goal, ms);
    },
    finish() { // be there now
      if (!ease) return;
      const { goal } = ease;
      ease = null;
      cam.alpha = goal.alpha;
      apply(goal.x, goal.z, goal.radius);
    },
    // Ease outward when any point is hidden; never zoom in, never while a finger is down.
    frameIfNeeded(points, insets) {
      if (held) return;
      const area = freeArea(insets), at = ease ? ease.goal : { x: cam.target.x, z: cam.target.z, radius: cam.radius };
      const hidden = points.some(p => { const f = flatten(p, at.x, at.z, at.radius); return f.x < area.left || f.x > area.right || f.y < area.bottom || f.y > area.top; });
      if (!hidden) return;
      const goal = fit(points, insets);
      goTo({ ...goal, radius: Math.max(goal.radius, cam.radius) });
    },
    reset() { ease = null; cam.alpha = s.alpha; cam.beta = s.beta; apply(0, 0, s.radius); },
  };
}
