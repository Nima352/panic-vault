import test from 'node:test';
import assert from 'node:assert/strict';
import {
  castRay,
  computeConeVisibilityPolygon,
  createVerletChain,
  hasLineOfSight,
  resolveCircleAABB,
  solveTwoBoneIK,
  stepVerletChain,
} from './math';
import { Segment } from './types';

test('castRay hits blocking wall segment accurately and misses beyond range', () => {
  const wall: Segment[] = [{ ax: 50, ay: -20, bx: 50, by: 20 }];
  const hit = castRay(0, 0, 0, 100, wall);
  assert.equal(hit.hit, true);
  assert.ok(Math.abs(hit.dist - 50) < 0.01);
  assert.ok(Math.abs(hit.x - 50) < 0.01);

  const shortMiss = castRay(0, 0, 0, 30, wall);
  assert.equal(shortMiss.hit, false);
  assert.ok(Math.abs(shortMiss.dist - 30) < 0.01);
});

test('hasLineOfSight detects pillar occlusion cleanly', () => {
  const pillar: Segment[] = [
    { ax: 40, ay: -10, bx: 60, by: -10 },
    { ax: 60, ay: -10, bx: 60, by: 10 },
    { ax: 60, ay: 10, bx: 40, by: 10 },
    { ax: 40, ay: 10, bx: 40, by: -10 },
  ];
  assert.equal(hasLineOfSight(0, 0, 100, 0, pillar), false);
  assert.equal(hasLineOfSight(0, 25, 100, 25, pillar), true);
});

test('computeConeVisibilityPolygon clamps rays behind an occluder', () => {
  const wall: Segment[] = [{ ax: 40, ay: -100, bx: 40, by: 100 }];
  const poly = computeConeVisibilityPolygon(0, 0, 0, 0.5, 120, wall, 12);
  assert.ok(poly.length >= 13);
  for (let i = 1; i < poly.length; i++) {
    assert.ok(poly[i].x <= 40.05, `Expected shadow ray clamped at x<=40, got ${poly[i].x}`);
  }
});

test('solveTwoBoneIK preserves bone lengths and reaches target within reach', () => {
  const res = solveTwoBoneIK(0, 0, 6, 0, 4, 4, 1);
  const d1 = Math.hypot(res.elbow.x, res.elbow.y);
  const d2 = Math.hypot(res.hand.x - res.elbow.x, res.hand.y - res.elbow.y);
  assert.ok(Math.abs(d1 - 4) < 0.05);
  assert.ok(Math.abs(d2 - 4) < 0.05);
  assert.ok(Math.abs(res.hand.x - 6) < 0.05);
});

test('Verlet chain stays anchored at root and converges segment lengths', () => {
  const chain = createVerletChain(0, 0, 6, 3);
  for (let i = 0; i < 15; i++) {
    stepVerletChain(chain, 10, 5, 3, 0.85, 0, 0.1, 4);
  }
  assert.equal(chain[0].x, 10);
  assert.equal(chain[0].y, 5);
  const seg0 = Math.hypot(chain[1].x - chain[0].x, chain[1].y - chain[0].y);
  assert.ok(Math.abs(seg0 - 3) < 0.4, `Expected segment length ~3, got ${seg0}`);
});

test('resolveCircleAABB pushes circle cleanly outside solid box', () => {
  const box = { x: 10, y: 10, w: 16, h: 16 };
  const hit = resolveCircleAABB(8, 18, 5, box);
  assert.equal(hit.collided, true);
  assert.ok(hit.pushX < -2.9);
  assert.equal(hit.pushY, 0);

  const miss = resolveCircleAABB(0, 0, 5, box);
  assert.equal(miss.collided, false);
});
