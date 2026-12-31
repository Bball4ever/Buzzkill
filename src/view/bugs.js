// Eight low-relief bugs built from basic shapes. Each has its own colour and its own outline from above.
// They face +z. Relief stays under one tile's height, so the tile above hides it in a stack.
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { VIEW } from '../config.js';
import { tileMesh } from './tiles.js';

const TOP = VIEW.tile.height - VIEW.tile.gap;

function paint(mesh, hex) {
  const c = Color3.FromHexString(hex), n = mesh.getTotalVertices(), data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b, 1], i * 4);
  mesh.removeVerticesData(VertexBuffer.UVKind);
  mesh.setVerticesData(VertexBuffer.ColorKind, data);
  return mesh;
}
const shade = (hex, f) => {
  const c = Color3.FromHexString(hex);
  return new Color3(...[c.r, c.g, c.b].map(v => Math.min(1, f > 1 ? 1 - (1 - v) / f : v * f))).toHexString();
};

export function pieceMesh(type, side, scene) {
  const parts = [paint(tileMesh(scene), VIEW.colors[side])];
  const main = VIEW.bugs[type], dark = shade(main, 0.55), light = shade(main, 1.7), limb = VIEW.limbs[side];
  // Squashed ball: centre x,z; half sizes w (x), l (z), h (up); turned by `turn`.
  const ball = (color, x, z, w, l, h, turn = 0, y = 0) => {
    const m = CreateSphere('p', { diameter: 2, segments: 8 }, scene);
    m.scaling.set(w, h, l);
    m.rotation.y = turn;
    m.position.set(x, TOP + y, z);
    m.bakeCurrentTransformIntoVertices();
    parts.push(paint(m, color));
  };
  // Leg or feeler: thin rods through the given points.
  const rod = (color, pts, r = 0.035, y = 0.05) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      const m = CreateCylinder('p', { height: len + r, diameter: r * 2, tessellation: 6 }, scene);
      m.rotation.x = Math.PI / 2;
      m.bakeCurrentTransformIntoVertices();
      m.rotation.set(0, Math.atan2(bx - ax, bz - az), 0);
      m.position.set((ax + bx) / 2, TOP + y, (az + bz) / 2);
      m.bakeCurrentTransformIntoVertices();
      parts.push(paint(m, color));
    }
  };
  const both = f => { f(1); f(-1); };

  if (type === 'Q') { // fat striped bee with wide wings and a crown
    both(s => { ball('#fff8e0', s * 0.4, 0.08, 0.17, 0.34, 0.05, s * -0.95, 0.12); });
    ball(main, 0, -0.17, 0.27, 0.42, 0.24);
    for (const [z, w] of [[-0.42, 0.21], [-0.2, 0.275], [0.02, 0.255]]) ball('#3b2a12', 0, z, w, 0.05, 0.235, 0, 0.012);
    ball(main, 0, 0.32, 0.18, 0.17, 0.2);
    for (const x of [-0.13, 0, 0.13]) ball('#ffd95a', x, 0.55 + (x ? 0 : 0.05), 0.045, 0.1, 0.1, 0, 0.06);
    ball('#ffd95a', 0, 0.45, 0.18, 0.05, 0.12, 0, 0.06);
  } else if (type === 'B') { // wide shell with a split, and big pincers
    both(s => {
      for (const z of [0.12, -0.12, -0.36]) rod(limb, [[s * 0.3, z], [s * 0.6, z + (z > 0 ? 0.12 : -0.08)]], 0.045);
      ball(main, s * 0.16, -0.12, 0.25, 0.42, 0.25, s * -0.06);
      rod(dark, [[s * 0.1, 0.42], [s * 0.26, 0.56], [s * 0.1, 0.7]], 0.05, 0.08);
    });
    ball(dark, 0, 0.32, 0.25, 0.15, 0.18);
  } else if (type === 'S') { // small body, eight long legs
    both(s => { for (const a of [0.45, 1.15, 1.9, 2.6]) rod(limb, [[0, 0], [s * Math.sin(a) * 0.45, Math.cos(a) * 0.4], [s * Math.sin(a) * 0.72, Math.cos(a) * 0.72 - 0.06]], 0.04, 0.09); });
    ball(main, 0, -0.14, 0.24, 0.27, 0.25);
    ball(dark, 0, 0.18, 0.15, 0.15, 0.18);
    ball(light, 0, -0.16, 0.07, 0.14, 0.26, 0, 0.01);
  } else if (type === 'G') { // long thin body, big folded back legs
    both(s => {
      rod(dark, [[s * 0.1, 0.0], [s * 0.5, 0.2], [s * 0.42, -0.62]], 0.055, 0.1);
      rod(limb, [[s * 0.08, 0.3], [s * 0.36, 0.48]], 0.035);
      rod(limb, [[s * 0.05, 0.6], [s * 0.2, 0.76]], 0.025, 0.1);
    });
    ball(main, 0, -0.12, 0.14, 0.52, 0.22);
    ball(light, 0, -0.2, 0.06, 0.4, 0.24);
    ball(main, 0, 0.48, 0.14, 0.17, 0.2);
  } else if (type === 'A') { // three beads in a row
    both(s => {
      rod(limb, [[0, 0.06], [s * 0.36, 0.2], [s * 0.48, 0.42]]);
      rod(limb, [[0, 0.0], [s * 0.42, 0.0], [s * 0.58, -0.08]]);
      rod(limb, [[0, -0.05], [s * 0.36, -0.22], [s * 0.48, -0.5]]);
      rod(limb, [[0, 0.45], [s * 0.18, 0.62], [s * 0.3, 0.64]], 0.03);
    });
    ball(main, 0, -0.38, 0.21, 0.27, 0.24);
    ball(main, 0, 0.02, 0.13, 0.17, 0.18);
    ball(main, 0, 0.36, 0.18, 0.17, 0.2);
  } else if (type === 'M') { // needle nose and swept wings
    both(s => {
      ball(side === 'w' ? '#c9d3dc' : '#e6edf3', s * 0.36, -0.16, 0.11, 0.42, 0.05, s * -0.85, 0.1);
      rod(limb, [[0, 0.1], [s * 0.3, 0.3], [s * 0.34, 0.56]], 0.022);
      rod(limb, [[0, -0.1], [s * 0.2, -0.4], [s * 0.26, -0.7]], 0.022);
    });
    ball(main, 0, -0.22, 0.09, 0.42, 0.17);
    ball(dark, 0, 0.18, 0.14, 0.15, 0.22);
    rod(dark, [[0, 0.25], [0, 0.78]], 0.035, 0.09);
  } else if (type === 'L') { // spotted dome
    ball('#26201e', 0, 0.36, 0.2, 0.17, 0.16);
    both(s => {
      for (const z of [0.2, -0.08, -0.36]) rod(limb, [[s * 0.35, z], [s * 0.56, z + 0.03]], 0.04);
      rod(limb, [[s * 0.08, 0.48], [s * 0.17, 0.64]], 0.028);
    });
    ball(main, 0, -0.08, 0.43, 0.45, 0.27);
    ball('#26201e', 0, -0.08, 0.028, 0.44, 0.275);
    both(s => { for (const [x, z, h] of [[0.18, 0.12, 0.225], [0.25, -0.14, 0.205], [0.14, -0.34, 0.2]]) ball('#26201e', s * x, z, 0.075, 0.075, 0.035, 0, h); });
  } else { // pillbug: armoured bands with a fringe of short legs
    both(s => {
      for (let i = 0; i < 6; i++) rod(limb, [[s * 0.25, 0.34 - i * 0.15], [s * 0.46, 0.36 - i * 0.16]], 0.03);
      rod(limb, [[s * 0.08, 0.52], [s * 0.2, 0.68]], 0.028);
    });
    for (let i = 0; i < 7; i++) {
      const z = 0.45 - i * 0.155, w = 0.34 * Math.sqrt(1 - ((i - 3) / 4.4) ** 2);
      ball(i % 2 ? light : main, 0, z, w, 0.115, 0.23 - Math.abs(i - 3) * 0.02);
    }
  }
  const mesh = Mesh.MergeMeshes(parts, true, true);
  mesh.name = side + type;
  return mesh;
}
