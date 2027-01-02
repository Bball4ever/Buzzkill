// The bugs and markers on the table. Draws what it is told; knows nothing about what is legal.
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { MOTION, VIEW } from '../config.js';
import { pieceMesh } from './bugs.js';
import { cellKey, hexToWorld, worldToHex } from './hex.js';
import { circleMark, dotMark, ringMark, throwMark, walkMark } from './tiles.js';

const H = VIEW.tile.height;
const smooth = t => t * t * (3 - 2 * t);
const at = ({ q, r, level }) => ({ ...hexToWorld(q, r), y: level * H });

export function createBoard(stage) {
  const { scene, shadows } = stage;
  const skin = new StandardMaterial('bug', scene);
  skin.specularColor = new Color3(0.16, 0.15, 0.13);
  skin.specularPower = 40;
  skin.maxSimultaneousLights = 2;
  const markSkin = kind => {
    const m = new StandardMaterial(kind, scene);
    m.disableLighting = true;
    m.emissiveColor = Color3.FromHexString(VIEW.mark[kind]);
    m.alpha = kind === 'last' || kind === 'trail' ? VIEW.mark.soft : VIEW.mark.alpha;
    return m;
  };
  const markBase = { walk: walkMark(scene), throw: throwMark(scene), ring: ringMark(scene), cursor: ringMark(scene), last: circleMark(scene), trail: dotMark(scene) };
  for (const kind of Object.keys(markBase)) {
    markBase[kind].material = markSkin(kind);
    markBase[kind].setEnabled(false);
  }
  const models = new Map(); // 'wQ' -> hidden original
  const pieces = new Map(); // id -> { mesh, q, r, level }
  const heights = new Map();
  let cursor = null, marks = [], last = [], run = null, lifted = null, ghost = null, reduced = false;

  function model(id) {
    const kind = id.slice(0, 2);
    if (!models.has(kind)) {
      const m = pieceMesh(kind[1], kind[0], scene);
      m.material = skin;
      m.setEnabled(false);
      models.set(kind, m);
    }
    return models.get(kind);
  }
  function piece(id) {
    if (!pieces.has(id)) {
      const mesh = model(id).clone(id);
      mesh.setEnabled(true);
      mesh.receiveShadows = true;
      mesh.metadata = { id };
      shadows.addShadowCaster(mesh);
      pieces.set(id, { mesh, q: 0, r: 0, level: 0 });
    }
    return pieces.get(id);
  }
  const drop = id => {
    const { mesh } = pieces.get(id);
    shadows.removeShadowCaster(mesh);
    mesh.dispose();
    pieces.delete(id);
  };
  const settle = p => { const w = at(p); p.mesh.position.set(w.x, w.y + (lifted === p.mesh.name ? VIEW.liftHeight : 0), w.z); };

  function onPage(x, y, z) { // where a point on the table is on the page
    const e = stage.engine, box = e.getRenderingCanvas().getBoundingClientRect();
    scene.activeCamera.getViewMatrix(true);
    scene.updateTransformMatrix(true);
    const p = Vector3.Project(new Vector3(x, y, z), Matrix.Identity(), scene.getTransformMatrix(), scene.activeCamera.viewport.toGlobal(box.width, box.height));
    return { x: box.left + p.x, y: box.top + p.y };
  }
  // Position along a path at time t (0..1). Rises before going sideways and drops only after.
  function along(path, t) {
    const pts = path.cells.map(at), n = pts.length - 1;
    if (path.kind === 'place') return { ...pts[0], y: pts[0].y + (1 - smooth(t)) * 2.2 };
    if (path.kind === 'hop' || path.kind === 'throw') {
      const a = pts[0], b = pts[n], k = smooth(t), ground = a.y + (b.y - a.y) * k;
      const mid = path.kind === 'throw' ? pts[1] : null;
      const peak = Math.max(...pts.map(p => p.y)) + MOTION.hopHeight;
      // A throw bends over the thrower. The high, flat arc clears the tallest stack on the way.
      const x = mid ? (1 - k) ** 2 * a.x + 2 * k * (1 - k) * mid.x + k * k * b.x : a.x + (b.x - a.x) * k;
      const z = mid ? (1 - k) ** 2 * a.z + 2 * k * (1 - k) * mid.z + k * k * b.z : a.z + (b.z - a.z) * k;
      return { x, z, y: ground + (peak - ground) * Math.min(1, 1.6 * Math.sin(Math.PI * k)) };
    }
    const s = Math.min(n - 1e-6, t * n), i = Math.floor(s), f = s - i, a = pts[i], b = pts[i + 1];
    if (a.y === b.y && !a.y) return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: 0.03 };
    const top = Math.max(a.y, b.y) + 0.08, side = smooth(Math.min(1, Math.max(0, (f - 0.3) / 0.4)));
    const y = f < 0.3 ? a.y + (top - a.y) * smooth(f / 0.3) : f > 0.7 ? top + (b.y - top) * smooth((f - 0.7) / 0.3) : top;
    return { x: a.x + (b.x - a.x) * side, z: a.z + (b.z - a.z) * side, y };
  }
  stage.onTick(now => {
    if (!run) return;
    const t = Math.min(1, (now - run.start) / run.ms), w = along(run.path, t);
    run.mesh.position.set(w.x, w.y, w.z);
    stage.draw();
    if (t === 1) { const { done } = run; run = null; done(true); }
  });
  document.addEventListener('visibilitychange', () => { // a hidden page draws nothing, so don't wait for the slide: the game goes on
    if (document.hidden && run) { const { done } = run; run = null; done(true); }
  });
  function stop() { if (run) { const { done } = run; run = null; done(false); } }

  const board = {
    // Make the table match exactly: [{ q, r, stack: ids }]
    sync(cells) {
      stop();
      board.preview(null);
      const keep = new Set();
      heights.clear();
      for (const { q, r, stack } of cells) {
        heights.set(cellKey(q, r), stack.length);
        stack.forEach((id, level) => {
          keep.add(id);
          const p = piece(id);
          Object.assign(p, { q, r, level });
          settle(p);
        });
      }
      const spots = cells.map(c => hexToWorld(c.q, c.r)), n = spots.length || 1;
      stage.follow(spots.reduce((a, p) => a + p.x, 0) / n, spots.reduce((a, p) => a + p.z, 0) / n);
      for (const id of [...pieces.keys()]) if (!keep.has(id)) drop(id);
      stage.draw();
    },
    // Resolves true when finished, false when cut short.
    animate(id, path) {
      stop();
      const { mesh } = piece(id), steps = path.cells.length - 1;
      if (reduced || document.hidden) return Promise.resolve(true); // the next sync puts it in place
      const ms = Math.min(MOTION.maxMs, MOTION.baseMs + MOTION.stepMs * steps);
      return new Promise(done => { run = { mesh, path, ms, start: performance.now(), done }; });
    },
    stop,
    lift(id) {
      const old = lifted;
      lifted = id;
      for (const x of [old, id]) if (x && pieces.has(x)) settle(pieces.get(x));
      stage.draw();
    },
    setReducedMotion(on) { reduced = on; },
    // Show a bug see-through at a cell, before the move is confirmed. null puts it back.
    preview(id, cell) {
      if (ghost) {
        const { mesh } = pieces.get(ghost.id);
        mesh.visibility = 1;
        mesh.isPickable = true;
        if (ghost.fresh) drop(ghost.id); else settle(pieces.get(ghost.id));
        ghost = null;
      }
      if (id) {
        ghost = { id, cell, fresh: !pieces.has(id) };
        const { mesh } = piece(id), [q, r] = cell.split(',').map(Number), w = hexToWorld(q, r);
        mesh.position.set(w.x, (heights.get(cell) || 0) * H + 0.05, w.z);
        mesh.visibility = VIEW.ghost;
        mesh.isPickable = false; // taps go to the space under it
      }
      stage.draw();
    },
    // [{ cell: 'q,r', kind: 'walk' | 'throw' | 'ring' }]
    mark(list) {
      for (const m of marks) m.dispose();
      marks = list.map(({ cell, kind }) => {
        const [q, r] = cell.split(',').map(Number), m = markBase[kind].clone(kind), w = hexToWorld(q, r), h = heights.get(cell) || 0;
        m.setEnabled(true);
        m.position.set(w.x, h * H + (h ? 0.3 : VIEW.mark.lift), w.z); // on a stack, float over the bug's back
        m.metadata = { mark: cell };
        return m;
      });
      stage.draw();
    },
    // Where the last move went from (a dot) and to (a circle). Round, so they never look like a space to move to. null takes it away.
    setLast(move) {
      for (const m of last) m.dispose();
      last = [['trail', move?.from], ['last', move?.to]].filter(([, cell]) => cell).map(([kind, cell]) => {
        const [q, r] = cell.split(',').map(Number), m = markBase[kind].clone(kind), w = hexToWorld(q, r), h = heights.get(cell) || 0;
        m.setEnabled(true);
        m.isPickable = false;
        m.position.set(w.x, h * H + (kind === 'last' ? 0.02 : h ? 0.3 : VIEW.mark.lift / 2), w.z);
        m.metadata = { last: cell };
        return m;
      });
      stage.draw();
    },
    lastShown: () => last.map(m => ({ cell: m.metadata.last, kind: m.name })),
    // Where the arrow keys are: a white ring, apart from the marks. null takes it away.
    setCursor(cell) {
      cursor?.mesh.dispose();
      cursor = null;
      if (cell) {
        const [q, r] = cell.split(',').map(Number), w = hexToWorld(q, r), h = heights.get(cell) || 0, mesh = markBase.cursor.clone('cursor');
        mesh.setEnabled(true);
        mesh.isPickable = false;
        mesh.position.set(w.x, h * H + (h ? 0.34 : VIEW.mark.lift * 2), w.z);
        cursor = { cell, mesh };
      }
      stage.draw();
    },
    cursorShown: () => cursor?.cell ?? null,
    prepare() { for (const c of 'wb') for (const t of Object.keys(VIEW.bugs)) model(c + t); }, // so no bug is slow to appear
    // What is really on the table, read back from the meshes.
    marksShown: () => marks.filter(m => m.isEnabled() && m.isVisible).map(m => { const { q, r } = worldToHex(m.position.x, m.position.z); return { cell: cellKey(q, r), kind: m.name }; }),
    piecesShown: () => [...pieces.keys()].filter(id => id !== ghost?.id).sort(),
    ghostShown: () => { if (!ghost) return null; const { mesh } = pieces.get(ghost.id), { q, r } = worldToHex(mesh.position.x, mesh.position.z); return { id: ghost.id, cell: cellKey(q, r), alpha: mesh.visibility }; },
    liftedShown: () => [...pieces].filter(([id, p]) => id !== ghost?.id && p.mesh.position.y > p.level * H + 0.1).map(([id]) => id),
    get moving() { return !!run; },
    // The cell under a point on the page, or null when it is far off the table.
    cellAt(x, y) {
      const box = stage.engine.getRenderingCanvas().getBoundingClientRect(), hit = scene.pick(x - box.left, y - box.top);
      if (hit?.hit) {
        const { mark, id } = hit.pickedMesh.metadata || {};
        if (mark) return mark;
        if (id) return cellKey(pieces.get(id).q, pieces.get(id).r);
      }
      const ray = scene.createPickingRay(x - box.left, y - box.top, Matrix.Identity(), scene.activeCamera);
      if (ray.direction.y >= -0.01) return null;
      const k = -ray.origin.y / ray.direction.y, c = worldToHex(ray.origin.x + ray.direction.x * k, ray.origin.z + ray.direction.z * k);
      return cellKey(c.q, c.r);
    },
    // Page positions of a cell's six corners, flat on the table.
    outline(cell) {
      const [q, r] = cell.split(',').map(Number), w = hexToWorld(q, r);
      return Array.from({ length: 6 }, (_, i) => onPage(w.x + Math.sin(i * Math.PI / 3), 0, w.z + Math.cos(i * Math.PI / 3)));
    },
    // Page position of the middle of a cell's upper face.
    screenPoint(cell) {
      const [q, r] = cell.split(',').map(Number), w = hexToWorld(q, r);
      return onPage(w.x, (heights.get(cell) || 0) * H, w.z);
    },
    cornersOf(q, r, pad) { const w = hexToWorld(q, r); return [[pad, 0], [-pad, 0], [0, pad], [0, -pad]].map(([dx, dz]) => ({ x: w.x + dx, z: w.z + dz, y: H })); },
    // Points the camera should keep in view: a ring on the table around every bug, and the top of every stack.
    corners(pad) {
      const out = [];
      for (const [cell, h] of heights.size ? heights : [['0,0', 0]]) {
        const [q, r] = cell.split(',').map(Number), { x, z } = hexToWorld(q, r);
        for (let i = 0; i < 8; i++) {
          const dx = Math.cos(i * Math.PI / 4), dz = Math.sin(i * Math.PI / 4);
          out.push({ x: x + dx * pad, z: z + dz * pad, y: 0 }, { x: x + dx, z: z + dz, y: h * H });
        }
      }
      return out;
    },
  };
  return board;
}
