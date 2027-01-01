// One merged, coloured mesh per kind of piece: the tile with its bug on top.
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { VIEW } from '../config.js';
import { drawBug } from './shapes.js';
import { tileMesh } from './tiles.js';

const TOP = VIEW.tile.height - VIEW.tile.gap;

function paint(mesh, hex) {
  const c = Color3.FromHexString(hex), n = mesh.getTotalVertices(), data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b, 1], i * 4);
  mesh.removeVerticesData(VertexBuffer.UVKind);
  mesh.setVerticesData(VertexBuffer.ColorKind, data);
  return mesh;
}
export function pieceMesh(type, side, scene) {
  const parts = [paint(tileMesh(scene), VIEW.colors[side])];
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
  drawBug(type, side, ball, rod);
  const mesh = Mesh.MergeMeshes(parts, true, true);
  mesh.name = side + type;
  return mesh;
}
