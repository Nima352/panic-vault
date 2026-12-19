import {
  angleDiff,
  clamp,
  dist,
  hasLineOfSight,
  lerpAngle,
  normalize,
  pointInCone,
  pointToSegmentDist,
  resolveCircleAABB,
} from '../math';
import { Segment, TileType, Vec2 } from '../types';
import { HeistMap } from '../world/HeistMap';

export type GuardAIState = 'patrol' | 'investigate' | 'chase' | 'windup' | 'stunned' | 'slipping';

export class SecurityGuard {
  public id: string;
  public role: 'patrol' | 'tactical' | 'roomba';
  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public radius: number;
  public facing = 0;
  public state: GuardAIState = 'patrol';
  public waypoints: Vec2[];
  public wpIndex = 0;
  public waitTimer = 0;

  public suspicion = 0; // 0..1
  public alertTarget: Vec2 | null = null;
  public targetThiefId: string | null = null;
  public stunTimer = 0;
  public slipTimer = 0;
  public slipSpin = 0;
  public empTimer = 0;

  // Telegraphed taser/baton attack windup (0.38s visual + audio windup!)
  public attackWindup = 0;
  public attackCooldown = 0;
  public stepDist = 0;
  public hitFlash = 0;

  constructor(
    id: string,
    role: 'patrol' | 'tactical' | 'roomba',
    waypoints: Vec2[]
  ) {
    this.id = id;
    this.role = role;
    this.waypoints = waypoints.length > 0 ? waypoints : [{ x: 100, y: 100 }];
    this.x = this.waypoints[0].x;
    this.y = this.waypoints[0].y;
    this.radius = role === 'roomba' ? 6.5 : 6.2;
    if (this.waypoints.length > 1) {
      this.facing = Math.atan2(
        this.waypoints[1].y - this.y,
        this.waypoints[1].x - this.x
      );
    }
  }

  public get visionRange(): number {
    if (this.role === 'roomba') return 58;
    return this.role === 'tactical' ? 118 : 102;
  }

  public get visionHalfFov(): number {
    if (this.role === 'roomba') return Math.PI; // 360 proximity sensor
    return this.state === 'chase' ? 0.65 : 0.48;
  }

  public get moveSpeed(): number {
    if (this.role === 'roomba') return this.state === 'chase' ? 84 : 42;
    if (this.role === 'tactical') return this.state === 'chase' ? 88 : 52;
    if (this.state === 'chase') return 74;
    if (this.state === 'investigate') return 50;
    return 36;
  }

  public knockOut(duration: number, impulseX: number, impulseY: number): void {
    if (this.state === 'stunned' && this.stunTimer > duration) return;
    this.state = 'stunned';
    this.stunTimer = duration;
    this.vx += impulseX;
    this.vy += impulseY;
    this.hitFlash = 0.12;
    this.attackWindup = 0;
  }

  public triggerSlip(duration: number, dirX: number, dirY: number): void {
    if (this.state === 'stunned') return;
    this.state = 'slipping';
    this.slipTimer = duration;
    this.vx = dirX * 110;
    this.vy = dirY * 110;
    this.attackWindup = 0;
  }

  public hearNoise(nx: number, ny: number, radius: number): void {
    if (this.state === 'stunned' || this.state === 'slipping' || this.empTimer > 0) return;
    const d = dist(this.x, this.y, nx, ny);
    if (d <= radius) {
      if (this.state !== 'chase' && this.state !== 'windup') {
        this.state = 'investigate';
        this.alertTarget = { x: nx, y: ny };
        this.waitTimer = 0;
      }
    }
  }

  public update(
    dt: number,
    map: HeistMap,
    occluders: Segment[],
    thieves: Array<{
      id: string;
      x: number;
      y: number;
      extracted: boolean;
      diving: boolean;
      tased: boolean;
    }>,
    alarmTripped: boolean,
    callbacks: {
      onSpotAlarm: (thiefId: string, x: number, y: number) => void;
      onTaserFire: (guard: SecurityGuard, thiefId: string) => void;
      onWindupStart: (guard: SecurityGuard) => void;
      onSlipWet: (guard: SecurityGuard) => void;
    }
  ): void {
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    if (this.empTimer > 0) {
      this.empTimer = Math.max(0, this.empTimer - dt);
      this.vx *= Math.exp(-8 * dt);
      this.vy *= Math.exp(-8 * dt);
      this.integrateAndCollide(dt, map);
      return;
    }

    if (this.state === 'stunned') {
      this.stunTimer -= dt;
      this.vx *= Math.exp(-7 * dt);
      this.vy *= Math.exp(-7 * dt);
      this.integrateAndCollide(dt, map);
      if (this.stunTimer <= 0) {
        this.state = alarmTripped ? 'investigate' : 'patrol';
        this.suspicion = 0;
      }
      return;
    }

    if (this.state === 'slipping') {
      this.slipTimer -= dt;
      this.slipSpin += dt * 16;
      this.vx *= Math.exp(-2.8 * dt);
      this.vy *= Math.exp(-2.8 * dt);
      this.integrateAndCollide(dt, map);
      if (this.slipTimer <= 0) {
        this.state = 'stunned';
        this.stunTimer = 1.6;
      }
      return;
    }

    // 1. Vision Check against active thieves
    let seenThief: (typeof thieves)[number] | null = null;
    let bestD = Infinity;
    for (const th of thieves) {
      if (th.extracted) continue;
      const d = dist(this.x, this.y, th.x, th.y);
      if (d > this.visionRange) continue;
      const inCone =
        this.role === 'roomba' ||
        d < 18 ||
        pointInCone(th.x, th.y, this.x, this.y, this.facing, this.visionHalfFov, this.visionRange);
      if (!inCone) continue;
      if (hasLineOfSight(this.x, this.y, th.x, th.y, occluders)) {
        if (d < bestD) {
          bestD = d;
          seenThief = th;
        }
      }
    }

    if (seenThief) {
      this.alertTarget = { x: seenThief.x, y: seenThief.y };
      this.targetThiefId = seenThief.id;
      const buildRate = alarmTripped ? 3.5 : bestD < 48 ? 2.4 : 1.7;
      this.suspicion = clamp(this.suspicion + buildRate * dt, 0, 1);

      if (this.suspicion >= 1 || alarmTripped) {
        if (this.state !== 'windup') {
          this.state = 'chase';
        }
        if (!alarmTripped && this.suspicion >= 1) {
          callbacks.onSpotAlarm(seenThief.id, seenThief.x, seenThief.y);
        }
      } else {
        this.state = 'investigate';
      }
    } else {
      this.suspicion = Math.max(0, this.suspicion - 0.45 * dt);
    }

    // 2. Telegraphed Taser Windup Phase
    if (this.state === 'windup') {
      this.vx *= Math.exp(-10 * dt);
      this.vy *= Math.exp(-10 * dt);
      this.attackWindup -= dt;
      if (seenThief) {
        this.facing = lerpAngle(
          this.facing,
          Math.atan2(seenThief.y - this.y, seenThief.x - this.x),
          12 * dt
        );
      }
      if (this.attackWindup <= 0) {
        const target = thieves.find((t) => t.id === this.targetThiefId && !t.extracted);
        const reach = this.role === 'roomba' ? 22 : 44;
        if (
          target &&
          dist(this.x, this.y, target.x, target.y) <= reach &&
          hasLineOfSight(this.x, this.y, target.x, target.y, occluders)
        ) {
          callbacks.onTaserFire(this, target.id);
        }
        this.attackCooldown = this.role === 'roomba' ? 1.4 : 1.65;
        this.state = 'chase';
      }
      this.integrateAndCollide(dt, map);
      return;
    }

    // 3. Movement Steering by State
    let desiredVx = 0;
    let desiredVy = 0;

    if (this.state === 'chase' && this.alertTarget) {
      const dToTarget = dist(this.x, this.y, this.alertTarget.x, this.alertTarget.y);
      const attackRange = this.role === 'roomba' ? 18 : 36;
      if (seenThief && dToTarget <= attackRange && this.attackCooldown <= 0 && !seenThief.tased) {
        this.state = 'windup';
        this.attackWindup = this.role === 'tactical' ? 0.34 : 0.42;
        callbacks.onWindupStart(this);
      } else if (dToTarget > 6) {
        const dir = normalize(this.alertTarget.x - this.x, this.alertTarget.y - this.y);
        desiredVx = dir.x * this.moveSpeed;
        desiredVy = dir.y * this.moveSpeed;
        this.facing = lerpAngle(this.facing, Math.atan2(dir.y, dir.x), 10 * dt);
      } else if (!seenThief) {
        this.state = 'investigate';
        this.waitTimer = 1.6;
      }
    } else if (this.state === 'investigate' && this.alertTarget) {
      const d = dist(this.x, this.y, this.alertTarget.x, this.alertTarget.y);
      if (d > 8) {
        const dir = normalize(this.alertTarget.x - this.x, this.alertTarget.y - this.y);
        desiredVx = dir.x * this.moveSpeed;
        desiredVy = dir.y * this.moveSpeed;
        this.facing = lerpAngle(this.facing, Math.atan2(dir.y, dir.x), 7 * dt);
      } else {
        this.waitTimer += dt;
        this.facing += Math.sin(this.waitTimer * 3.5) * 2.2 * dt;
        if (this.waitTimer > 2.4) {
          this.state = 'patrol';
          this.alertTarget = null;
          this.waitTimer = 0;
        }
      }
    } else {
      // Patrol waypoints
      const wp = this.waypoints[this.wpIndex];
      const d = dist(this.x, this.y, wp.x, wp.y);
      if (d < 8) {
        this.waitTimer += dt;
        if (this.waitTimer > (this.role === 'roomba' ? 0.25 : 0.9)) {
          this.waitTimer = 0;
          this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
        }
      } else {
        const dir = normalize(wp.x - this.x, wp.y - this.y);
        desiredVx = dir.x * this.moveSpeed;
        desiredVy = dir.y * this.moveSpeed;
        this.facing = lerpAngle(this.facing, Math.atan2(dir.y, dir.x), 6 * dt);
      }
    }

    this.vx += (desiredVx - this.vx) * Math.min(1, 10 * dt);
    this.vy += (desiredVy - this.vy) * Math.min(1, 10 * dt);
    this.stepDist += Math.hypot(this.vx, this.vy) * dt;

    // Wet floor slip while sprinting in chase!
    if (
      this.role !== 'roomba' &&
      this.state === 'chase' &&
      Math.hypot(this.vx, this.vy) > 55 &&
      map.getTileAtWorld(this.x, this.y) === TileType.FLOOR_WET
    ) {
      const dir = normalize(this.vx, this.vy);
      this.triggerSlip(0.85, dir.x, dir.y);
      callbacks.onSlipWet(this);
      return;
    }

    this.integrateAndCollide(dt, map);
  }

  private integrateAndCollide(dt: number, map: HeistMap): void {
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    const solids = map.getNearbySolidAABBs(this.x, this.y, this.radius + 4);
    for (const box of solids) {
      const res = resolveCircleAABB(this.x, this.y, this.radius, box);
      if (res.collided) {
        this.x += res.pushX;
        this.y += res.pushY;
        // Slide along walls so guards never snag
        const dot = this.vx * res.nx + this.vy * res.ny;
        if (dot < 0) {
          this.vx -= dot * res.nx;
          this.vy -= dot * res.ny;
        }
      }
    }
    this.x = clamp(this.x, 18, map.width - 18);
    this.y = clamp(this.y, 18, map.height - 18);
  }

  public render(ctx: CanvasRenderingContext2D, time: number): void {
    const px = Math.round(this.x);
    const py = Math.round(this.y);

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(px - 6, py + 3, 12, 4);

    if (this.role === 'roomba') {
      // Robotic Taser-Roomba!
      const bob = this.empTimer > 0 ? 0 : Math.sin(time * 12) * 0.6;
      ctx.save();
      ctx.translate(px, Math.round(py + bob));
      ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.empTimer > 0 ? '#38bdf8' : this.state === 'chase' || this.state === 'windup' ? '#ef4444' : '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Spinning top taser dome
      const spin = this.empTimer > 0 ? 0 : time * (this.state === 'chase' ? 14 : 4);
      ctx.fillStyle = this.empTimer > 0 ? '#38bdf8' : this.state === 'windup' ? '#fef08a' : '#f43f5e';
      ctx.fillRect(Math.round(Math.cos(spin) * 3) - 1, Math.round(Math.sin(spin) * 3) - 1, 2, 2);
      ctx.fillRect(-2, -2, 4, 4);

      // Telegraph zap ring
      if (this.state === 'windup') {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 14 + Math.sin(time * 40) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // Human Security Guard (Patrol or Tactical)
    ctx.save();
    ctx.translate(px, py);

    if (this.state === 'slipping') {
      ctx.rotate(this.slipSpin);
    } else if (this.state === 'stunned') {
      ctx.rotate(Math.PI * 0.45);
    }

    const speed = Math.hypot(this.vx, this.vy);
    const stride = speed > 6 ? Math.sin(this.stepDist * 0.35) * 2.5 : 0;
    const fx = Math.cos(this.facing);
    const fy = Math.sin(this.facing);
    const rx = -fy;
    const ry = fx;

    // Alternating stepping shoes
    ctx.fillStyle = '#090b10';
    ctx.fillRect(Math.round(rx * 2.5 + fx * stride) - 1, Math.round(ry * 2.5 + fy * stride + 3), 3, 2);
    ctx.fillRect(Math.round(-rx * 2.5 - fx * stride) - 1, Math.round(-ry * 2.5 - fy * stride + 3), 3, 2);

    // Uniform torso
    const uniform = this.hitFlash > 0 ? '#ffffff' : this.role === 'tactical' ? '#1e293b' : '#1d4ed8';
    const trim = this.role === 'tactical' ? '#ef4444' : '#93c5fd';
    ctx.fillStyle = uniform;
    ctx.fillRect(-5, -6, 10, 9);
    // Badge & belt
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-5, 1, 10, 2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(1, -4, 2, 2);

    // Head & security peaked cap
    ctx.fillStyle = this.hitFlash > 0 ? '#ffffff' : '#f1c29b';
    ctx.fillRect(-4, -12, 8, 6);
    // Cap
    ctx.fillStyle = this.role === 'tactical' ? '#0f172a' : '#1e3a8a';
    ctx.fillRect(-5, -14, 10, 4);
    ctx.fillStyle = trim;
    ctx.fillRect(-4, -11, 8, 1);

    // Eyes tracking facing
    ctx.fillStyle = '#0f172a';
    const ex = Math.round(fx * 1.5);
    ctx.fillRect(-2 + ex, -9, 1, 2);
    ctx.fillRect(1 + ex, -9, 1, 2);

    // Taser / Flashlight in hand
    const hx = Math.round(fx * 6);
    const hy = Math.round(fy * 4 - 3);
    ctx.fillStyle = this.state === 'windup' ? '#facc15' : '#64748b';
    ctx.fillRect(hx - 1, hy - 1, 4, 2);

    ctx.restore();

    // Telegraphed Taser Aim Laser Sight during Windup!
    if (this.state === 'windup') {
      ctx.save();
      ctx.strokeStyle = Math.floor(time * 30) % 2 === 0 ? '#facc15' : '#ef4444';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.moveTo(px, py - 4);
      ctx.lineTo(px + Math.cos(this.facing) * 42, py - 4 + Math.sin(this.facing) * 42);
      ctx.stroke();
      ctx.restore();
    }

    // Orbiting dizzy stars when knocked out!
    if (this.state === 'stunned') {
      for (let i = 0; i < 3; i++) {
        const a = time * 6 + (i * Math.PI * 2) / 3;
        const sx = Math.round(px + Math.cos(a) * 6);
        const sy = Math.round(py - 12 + Math.sin(a) * 2.5);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(sx, sy, 2, 2);
      }
    } else if (this.suspicion > 0.1 || this.state === 'chase') {
      // Alert "!" or "?" floating indicator
      const alerted = this.state === 'chase' || this.state === 'windup';
      ctx.fillStyle = alerted ? '#ef4444' : '#facc15';
      ctx.fillRect(px - 1, py - 21, 2, 5);
      ctx.fillRect(px - 1, py - 15, 2, 2);
    }
  }
}

export class SecurityCamera {
  public id: string;
  public x: number;
  public y: number;
  public baseAngle: number;
  public sweepArc: number;
  public sweepSpeed: number;
  public range: number;
  public angle: number;
  public halfFov = 0.36;
  public lockOn = 0; // 0..0.6s
  public locked = false;
  public empTimer = 0;

  constructor(def: {
    id: string;
    x: number;
    y: number;
    baseAngle: number;
    sweepArc: number;
    sweepSpeed: number;
    range: number;
  }) {
    this.id = def.id;
    this.x = def.x;
    this.y = def.y;
    this.baseAngle = def.baseAngle;
    this.sweepArc = def.sweepArc;
    this.sweepSpeed = def.sweepSpeed;
    this.range = def.range;
    this.angle = def.baseAngle;
  }

  public update(
    dt: number,
    time: number,
    occluders: Segment[],
    thieves: Array<{ id: string; x: number; y: number; extracted: boolean }>,
    onTripAlarm: (thiefId: string, x: number, y: number) => void
  ): void {
    if (this.empTimer > 0) {
      this.empTimer = Math.max(0, this.empTimer - dt);
      this.locked = false;
      this.lockOn = 0;
      return;
    }

    let spotted: { id: string; x: number; y: number } | null = null;
    for (const th of thieves) {
      if (th.extracted) continue;
      if (
        pointInCone(th.x, th.y, this.x, this.y, this.angle, this.halfFov, this.range) &&
        hasLineOfSight(this.x, this.y, th.x, th.y, occluders)
      ) {
        spotted = th;
        break;
      }
    }

    if (spotted) {
      const targetAngle = Math.atan2(spotted.y - this.y, spotted.x - this.x);
      this.angle = lerpAngle(this.angle, targetAngle, 6 * dt);
      this.lockOn = Math.min(0.6, this.lockOn + dt);
      this.locked = true;
      if (this.lockOn >= 0.6) {
        onTripAlarm(spotted.id, spotted.x, spotted.y);
      }
    } else {
      this.locked = false;
      this.lockOn = Math.max(0, this.lockOn - dt * 0.8);
      const desired = this.baseAngle + Math.sin(time * this.sweepSpeed) * this.sweepArc;
      this.angle = lerpAngle(this.angle, desired, 5 * dt);
    }
  }

  public render(ctx: CanvasRenderingContext2D, time: number): void {
    const px = Math.round(this.x);
    const py = Math.round(this.y - 6);
    ctx.fillStyle = '#334155';
    ctx.fillRect(px - 3, py - 3, 6, 6);
    const lx = Math.round(px + Math.cos(this.angle) * 4);
    const ly = Math.round(py + Math.sin(this.angle) * 4);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(lx - 2, ly - 2, 4, 4);
    // LED
    if (this.empTimer > 0) {
      ctx.fillStyle = Math.floor(time * 12) % 2 === 0 ? '#38bdf8' : '#0f172a';
    } else {
      ctx.fillStyle = this.locked ? '#ef4444' : '#34d399';
    }
    ctx.fillRect(lx - 1, ly - 1, 2, 2);
  }
}

export class LaserGrid {
  public id: string;
  public ax: number;
  public ay: number;
  public bx: number;
  public by: number;
  public group: string;
  public pulsePeriod: number | null;
  public disabledByTerminal = false;
  public empTimer = 0;
  public active = true;

  constructor(def: {
    id: string;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    group: string;
    pulsePeriod?: number;
  }) {
    this.id = def.id;
    this.ax = def.ax;
    this.ay = def.ay;
    this.bx = def.bx;
    this.by = def.by;
    this.group = def.group;
    this.pulsePeriod = def.pulsePeriod ?? null;
  }

  public update(dt: number, time: number): void {
    if (this.empTimer > 0) {
      this.empTimer = Math.max(0, this.empTimer - dt);
    }
    if (this.disabledByTerminal || this.empTimer > 0) {
      this.active = false;
      return;
    }
    if (this.pulsePeriod) {
      const phase = (time % this.pulsePeriod) / this.pulsePeriod;
      this.active = phase < 0.62;
    } else {
      this.active = true;
    }
  }

  public hitsPoint(x: number, y: number, radius: number): boolean {
    if (!this.active) return false;
    return pointToSegmentDist(x, y, this.ax, this.ay, this.bx, this.by) < radius * 0.72;
  }

  public render(ctx: CanvasRenderingContext2D, time: number): void {
    // Wall emitters
    ctx.fillStyle = '#475569';
    ctx.fillRect(Math.round(this.ax) - 2, Math.round(this.ay) - 2, 4, 4);
    ctx.fillRect(Math.round(this.bx) - 2, Math.round(this.by) - 2, 4, 4);

    if (!this.active) {
      ctx.fillStyle = this.empTimer > 0 ? '#38bdf8' : '#22c55e';
      ctx.fillRect(Math.round(this.ax) - 1, Math.round(this.ay) - 1, 2, 2);
      ctx.fillRect(Math.round(this.bx) - 1, Math.round(this.by) - 1, 2, 2);
      return;
    }

    const flicker = 0.75 + 0.25 * Math.sin(time * 40);
    ctx.save();
    ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 * flicker})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(this.ax, this.ay);
    ctx.lineTo(this.bx, this.by);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 110, 120, ${0.95 * flicker})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(this.ax, this.ay);
    ctx.lineTo(this.bx, this.by);
    ctx.stroke();
    ctx.restore();
  }
}

export function angleInConeCheck(
  px: number,
  py: number,
  ox: number,
  oy: number,
  dir: number,
  halfFov: number
): boolean {
  const a = Math.atan2(py - oy, px - ox);
  return Math.abs(angleDiff(dir, a)) <= halfFov;
}
