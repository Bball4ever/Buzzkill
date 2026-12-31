import { expect, it } from 'vitest';
import { hexToWorld, worldToHex } from '../../src/view/hex.js';

it('hexes survive the trip to the table and back, even off centre', () => {
  for (let q = -20; q <= 20; q++) {
    for (let r = -20; r <= 20; r++) {
      const { x, z } = hexToWorld(q, r);
      for (const [dx, dz] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.9], [0.5, -0.6]]) expect(worldToHex(x + dx, z + dz)).toEqual({ q, r });
    }
  }
});
