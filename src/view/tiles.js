// Rounded hex shapes, built point by point.
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { VIEW } from '../config.js';

const T = VIEW.tile;

// Outline of a hexagon with rounded corners, counter-clockwise from above.
function outline(radius, corner, steps = 4) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const mid = Math.PI / 6 + (i * Math.PI) / 3, d = radius - corner / Math.cos(Math.PI / 6);
    for (let s = 0; s <= steps; s++) {
      const a = mid - Math.PI / 6 + (s / steps) * (Math.PI / 3);
      pts.push([d * Math.cos(mid) + corner * Math.cos(a), d * Math.sin(mid) + corner * Math.sin(a)]);
    }
  }
  return pts;
}
function build(name, scene, rings, capped = true) { // rings: [{ pts, y }] bottom to top
  const positions = [], indices = [], normals = [], n = rings[0].pts.length;
  for (const { pts, y } of rings) for (const [x, z] of pts) positions.push(x, y, z);
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = k * n + i, b = k * n + j, c = a + n, d = b + n;
      indices.push(a, b, c, b, d, c);
    }
  }
  if (capped) {
    const { pts, y } = rings.at(-1), base = positions.length / 3;
    positions.push(0, y, 0);
    for (const [x, z] of pts) positions.push(x, y, z);
    for (let i = 0; i < n; i++) indices.push(base, base + 1 + i, base + 1 + ((i + 1) % n));
  }
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData(), mesh = new Mesh(name, scene);
  Object.assign(data, { positions, indices, normals });
  data.applyToMesh(mesh);
  return mesh;
}
export function tileMesh(scene) {
  const h = T.height - T.gap, b = T.bevel, rings = [{ pts: outline(T.radius - 0.04, T.corner), y: 0 }, { pts: outline(T.radius, T.corner), y: 0.04 }];
  for (let i = 0; i <= 3; i++) {
    const a = (i / 3) * (Math.PI / 2);
    rings.push({ pts: outline(T.radius - b * (1 - Math.cos(a)), T.corner), y: h - b + b * Math.sin(a) });
  }
  return build('tile', scene, rings);
}
export function ringMark(scene) { // a hex outline, for the trapped queen
  const outer = outline(1.02, 0.22), inner = outline(0.82, 0.18);
  return build('ring', scene, [{ pts: outer, y: 0 }, { pts: outer, y: 0.12 }, { pts: inner, y: 0.12 }, { pts: inner, y: 0 }], false);
}
const flat = pts => [{ pts, y: 0 }, { pts, y: 0.02 }];
export const walkMark = scene => build('walk', scene, flat(outline(0.78, 0.18)));
const round = r => Array.from({ length: 36 }, (_, i) => [r * Math.cos((i * Math.PI) / 18), r * Math.sin((i * Math.PI) / 18)]);
export const dotMark = scene => build('trail', scene, flat(round(0.24)));
export function circleMark(scene) {
  const outer = round(0.79), inner = round(0.7);
  return build('last', scene, [{ pts: outer, y: 0 }, { pts: outer, y: 0.03 }, { pts: inner, y: 0.03 }, { pts: inner, y: 0 }], false);
}
export function throwMark(scene) { // a six-pointed star
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6, d = i % 2 ? 0.4 : 0.86;
    pts.push([d * Math.cos(a), d * Math.sin(a)]);
  }
  return build('throw', scene, flat(pts));
}
