import { AABB, Segment, Vec2 } from './types';

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.hypot(dx, dy);
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function normalize(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: x / len, y: y / len };
}

export function normalizeAngle(a: number): number {
  let res = a % (Math.PI * 2);
  if (res > Math.PI) res -= Math.PI * 2;
  if (res < -Math.PI) res += Math.PI * 2;
  return res;
}

export function angleDiff(from: number, to: number): number {
  return normalizeAngle(to - from);
}

export function lerpAngle(from: number, to: number, t: number): number {
  return from + angleDiff(from, to) * t;
}

export function pointInCone(
  px: number,
  py: number,
  ox: number,
  oy: number,
  dirAngle: number,
  halfFov: number,
  maxRange: number
): boolean {
  const dx = px - ox;
  const dy = py - oy;
  const d2 = dx * dx + dy * dy;
  if (d2 > maxRange * maxRange) return false;
  if (d2 < 1e-4) return true;
  const ang = Math.atan2(dy, dx);
  return Math.abs(angleDiff(dirAngle, ang)) <= halfFov;
}

/**
 * Ray-Segment intersection.
 * Returns parametric distance t along unit ray (dx, dy) if hit within [0, maxDist], else null.
 */
export function raySegmentIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  seg: Segment,
  maxDist: number
): number | null {
  const sx = seg.bx - seg.ax;
  const sy = seg.by - seg.ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-7) return null;

  const qpx = seg.ax - ox;
  const qpy = seg.ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  if (t < 0 || t > maxDist) return null;

  const u = (qpx * dy - qpy * dx) / denom;
  if (u < -1e-4 || u > 1 + 1e-4) return null;

  return t;
}

/**
 * Cast a single ray against an array of segments, returning closest hit point and distance.
 */
export function castRay(
  ox: number,
  oy: number,
  angle: number,
  maxDist: number,
  segments: Segment[]
): { x: number; y: number; dist: number; hit: boolean } {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let bestT = maxDist;
  let hit = false;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    // Fast AABB rejection around ray origin + maxDist
    const minX = seg.ax < seg.bx ? seg.ax : seg.bx;
    const maxX = seg.ax > seg.bx ? seg.ax : seg.bx;
    const minY = seg.ay < seg.by ? seg.ay : seg.by;
    const maxY = seg.ay > seg.by ? seg.ay : seg.by;
    if (
      maxX < ox - bestT ||
      minX > ox + bestT ||
      maxY < oy - bestT ||
      minY > oy + bestT
    ) {
      continue;
    }

    const t = raySegmentIntersect(ox, oy, dx, dy, seg, bestT);
    if (t !== null && t < bestT) {
      bestT = t;
      hit = true;
    }
  }

  return {
    x: ox + dx * bestT,
    y: oy + dy * bestT,
    dist: bestT,
    hit,
  };
}

/**
 * Check clear line of sight between two points against occluder segments.
 */
export function hasLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  segments: Segment[]
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy);
  if (d < 1e-4) return true;
  const ux = dx / d;
  const uy = dy / d;
  const maxT = d - 1.5;
  if (maxT <= 0) return true;

  for (let i = 0; i < segments.length; i++) {
    const t = raySegmentIntersect(ax, ay, ux, uy, segments[i], maxT);
    if (t !== null && t > 1.5) return false;
  }
  return true;
}

/**
 * Compute a real-time 2D raycasted cone visibility polygon (flashlight, guard cone, CCTV, strobe).
 * Uses hybrid uniform angular fan + exact segment-endpoint corner rays inside the cone for razor-sharp shadows!
 */
export function computeConeVisibilityPolygon(
  ox: number,
  oy: number,
  dirAngle: number,
  halfFov: number,
  maxDist: number,
  segments: Segment[],
  fanSteps = 22
): Vec2[] {
  const angles: number[] = [];
  const startA = dirAngle - halfFov;
  const endA = dirAngle + halfFov;

  // Uniform fan rays for smooth circular arc edge
  for (let i = 0; i <= fanSteps; i++) {
    angles.push(startA + (i / fanSteps) * (halfFov * 2));
  }

  // Pre-filter segments intersecting light bounding box (10x speedup!)
  const minBx = ox - maxDist - 2;
  const maxBx = ox + maxDist + 2;
  const minBy = oy - maxDist - 2;
  const maxBy = oy + maxDist + 2;
  const localSegs: Segment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (
      (s.ax < minBx && s.bx < minBx) ||
      (s.ax > maxBx && s.bx > maxBx) ||
      (s.ay < minBy && s.by < minBy) ||
      (s.ay > maxBy && s.by > maxBy)
    ) {
      continue;
    }
    localSegs.push(s);
  }

  // Exact corner rays for sharp shadow edges behind pillars & walls
  const r2 = (maxDist + 8) * (maxDist + 8);
  for (let i = 0; i < localSegs.length; i++) {
    const s = localSegs[i];
    const pts = [
      [s.ax, s.ay],
      [s.bx, s.by],
    ];
    for (let k = 0; k < 2; k++) {
      const px = pts[k][0];
      const py = pts[k][1];
      const dx = px - ox;
      const dy = py - oy;
      if (dx * dx + dy * dy > r2) continue;
      const a = Math.atan2(dy, dx);
      const diff = angleDiff(dirAngle, a);
      if (Math.abs(diff) <= halfFov - 0.002) {
        const rel = dirAngle + diff;
        angles.push(rel - 0.0009, rel + 0.0009);
      }
    }
  }

  angles.sort((a, b) => a - b);

  // Filter nearby duplicate angles & cast rays against local segments only
  const poly: Vec2[] = [{ x: ox, y: oy }];
  let lastA = -999;
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    if (a < startA - 0.001 || a > endA + 0.001) continue;
    if (Math.abs(a - lastA) < 0.0006) continue;
    lastA = a;
    const hit = castRay(ox, oy, a, maxDist, localSegs);
    poly.push({ x: hit.x, y: hit.y });
  }

  return poly;
}

/**
 * 2-bone analytical Inverse Kinematics solver for procedural thief arms.
 * Returns elbow joint position given shoulder, target hand, bone lengths, and bend direction (+1 or -1).
 */
export function solveTwoBoneIK(
  shoulderX: number,
  shoulderY: number,
  targetX: number,
  targetY: number,
  len1: number,
  len2: number,
  bendDir: 1 | -1
): { elbow: Vec2; hand: Vec2 } {
  const dx = targetX - shoulderX;
  const dy = targetY - shoulderY;
  const rawDist = Math.hypot(dx, dy);
  const maxReach = Math.max(0.01, len1 + len2 - 0.05);
  const minReach = Math.abs(len1 - len2) + 0.05;
  const d = clamp(rawDist, minReach, maxReach);

  const baseAngle = Math.atan2(dy, dx);
  const cosAngle1 = clamp(
    (len1 * len1 + d * d - len2 * len2) / (2 * len1 * d),
    -1,
    1
  );
  const angle1 = baseAngle + bendDir * Math.acos(cosAngle1);

  const elbowX = shoulderX + Math.cos(angle1) * len1;
  const elbowY = shoulderY + Math.sin(angle1) * len1;

  let handX = targetX;
  let handY = targetY;
  if (rawDist > maxReach && rawDist > 1e-4) {
    handX = shoulderX + (dx / rawDist) * maxReach;
    handY = shoulderY + (dy / rawDist) * maxReach;
  }

  return {
    elbow: { x: elbowX, y: elbowY },
    hand: { x: handX, y: handY },
  };
}

/**
 * 6-node Verlet chain (for thief trailing bandana/scarf/tie or grapple tether).
 */
export interface VerletNode {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
}

export function createVerletChain(
  startX: number,
  startY: number,
  nodeCount: number,
  segLen: number
): VerletNode[] {
  const nodes: VerletNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    nodes.push({
      x: startX - i * segLen,
      y: startY,
      oldX: startX - i * segLen,
      oldY: startY,
    });
  }
  return nodes;
}

export function stepVerletChain(
  nodes: VerletNode[],
  anchorX: number,
  anchorY: number,
  segLen: number,
  drag = 0.88,
  windX = 0,
  windY = 0,
  iterations = 4,
  endAnchor?: Vec2 | null
): void {
  if (nodes.length === 0) return;

  nodes[0].x = anchorX;
  nodes[0].y = anchorY;
  nodes[0].oldX = anchorX;
  nodes[0].oldY = anchorY;

  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    const vx = (n.x - n.oldX) * drag + windX;
    const vy = (n.y - n.oldY) * drag + windY;
    n.oldX = n.x;
    n.oldY = n.y;
    n.x += vx;
    n.y += vy;
  }

  for (let iter = 0; iter < iterations; iter++) {
    nodes[0].x = anchorX;
    nodes[0].y = anchorY;
    if (endAnchor) {
      const last = nodes[nodes.length - 1];
      last.x = endAnchor.x;
      last.y = endAnchor.y;
    }

    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d < 1e-5) continue;
      const diff = (d - segLen) / d;
      if (i === 0) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (endAnchor && i + 1 === nodes.length - 1) {
        a.x += dx * diff;
        a.y += dy * diff;
      } else {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      }
    }
  }
}

/**
 * Spring damper step (second-order spring).
 */
export function stepSpring(
  value: number,
  velocity: number,
  target: number,
  stiffness: number,
  damping: number,
  dt: number
): { value: number; velocity: number } {
  const force = (target - value) * stiffness - velocity * damping;
  const nextVel = velocity + force * dt;
  const nextVal = value + nextVel * dt;
  return { value: nextVal, velocity: nextVel };
}

/**
 * Circle vs AABB collision resolution with sliding response.
 * Returns push vector and whether a collision occurred.
 */
export function resolveCircleAABB(
  cx: number,
  cy: number,
  radius: number,
  box: AABB
): { collided: boolean; pushX: number; pushY: number; nx: number; ny: number } {
  const closestX = clamp(cx, box.x, box.x + box.w);
  const closestY = clamp(cy, box.y, box.y + box.h);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const d2 = dx * dx + dy * dy;

  if (d2 >= radius * radius) {
    return { collided: false, pushX: 0, pushY: 0, nx: 0, ny: 0 };
  }

  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    const pen = radius - d;
    const nx = dx / d;
    const ny = dy / d;
    return {
      collided: true,
      pushX: nx * pen,
      pushY: ny * pen,
      nx,
      ny,
    };
  }

  // Center is inside the box; push out along shortest axis
  const left = cx - box.x;
  const right = box.x + box.w - cx;
  const top = cy - box.y;
  const bottom = box.y + box.h - cy;
  const minPen = Math.min(left, right, top, bottom);

  if (minPen === left) {
    return { collided: true, pushX: -(left + radius), pushY: 0, nx: -1, ny: 0 };
  }
  if (minPen === right) {
    return { collided: true, pushX: right + radius, pushY: 0, nx: 1, ny: 0 };
  }
  if (minPen === top) {
    return { collided: true, pushX: 0, pushY: -(top + radius), nx: 0, ny: -1 };
  }
  return { collided: true, pushX: 0, pushY: bottom + radius, nx: 0, ny: 1 };
}

/**
 * Distance from point P to segment AB.
 */
export function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / abLenSq, 0, 1);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return Math.hypot(px - cx, py - cy);
}
