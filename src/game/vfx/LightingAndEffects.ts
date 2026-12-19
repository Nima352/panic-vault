import { clamp, computeConeVisibilityPolygon, damp } from '../math';
import { Segment, Vec2 } from '../types';

export const VIRTUAL_W = 480;
export const VIRTUAL_H = 270;
const LIGHT_SCALE = 0.5; // 240 x 135 crisp pixel-aligned lighting buffer

export interface LightCone {
  x: number;
  y: number;
  angle: number;
  halfFov: number;
  range: number;
  color: string; // e.g. 'rgba(255, 240, 195, 0.85)'
  tintColor?: string; // additive colored beam overlay
  softHalo?: number;
}

export interface SoundRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

export interface CrimeDecal {
  kind: 'glass' | 'footprint' | 'coffee' | 'scorch' | 'crack';
  x: number;
  y: number;
  angle: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface PooledParticle {
  active: boolean;
  kind: 'shard' | 'cash' | 'spark' | 'dust' | 'confetti' | 'ring';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  rot: number;
  rotVel: number;
}

const MAX_PARTICLES = 260;
const MAX_DECALS = 180;
const MAX_RIPPLES = 32;

export class LightingAndEffects {
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private tintCanvas: HTMLCanvasElement | null = null;
  private tintCtx: CanvasRenderingContext2D | null = null;

  // Zero-GC pre-allocated particle ring buffer
  private particles: PooledParticle[];
  private particleCursor = 0;

  public ripples: SoundRipple[] = [];
  public decals: CrimeDecal[] = [];
  public floatingTexts: FloatingText[] = [];

  // Camera & Juice
  public camX = 0;
  public camY = 0;
  public shakeTrauma = 0;
  public hitstopTimer = 0;
  public flashAlpha = 0;
  public flashColor = '#ffffff';

  constructor() {
    this.particles = new Array(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i] = {
        active: false,
        kind: 'dust',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 2,
        color: '#ffffff',
        life: 0,
        maxLife: 0.5,
        rot: 0,
        rotVel: 0,
      };
    }

    if (typeof document !== 'undefined') {
      const lw = Math.round(VIRTUAL_W * LIGHT_SCALE);
      const lh = Math.round(VIRTUAL_H * LIGHT_SCALE);
      this.lightCanvas = document.createElement('canvas');
      this.lightCanvas.width = lw;
      this.lightCanvas.height = lh;
      this.lightCtx = this.lightCanvas.getContext('2d');
      if (this.lightCtx) {
        this.lightCtx.imageSmoothingEnabled = false;
      }

      this.tintCanvas = document.createElement('canvas');
      this.tintCanvas.width = lw;
      this.tintCanvas.height = lh;
      this.tintCtx = this.tintCanvas.getContext('2d');
      if (this.tintCtx) {
        this.tintCtx.imageSmoothingEnabled = false;
      }
    }
  }

  public reset(startX: number, startY: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i].active = false;
    }
    this.ripples = [];
    this.decals = [];
    this.floatingTexts = [];
    this.camX = startX;
    this.camY = startY;
    this.shakeTrauma = 0;
    this.hitstopTimer = 0;
    this.flashAlpha = 0;
  }

  public addTrauma(amount: number): void {
    this.shakeTrauma = clamp(this.shakeTrauma + amount, 0, 1);
  }

  public triggerHitstop(duration: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, duration);
  }

  public triggerFlash(color: string, alpha = 0.25): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  public addSoundRipple(x: number, y: number, maxRadius: number, color = '#94a3b8'): void {
    if (this.ripples.length >= MAX_RIPPLES) {
      this.ripples.shift();
    }
    this.ripples.push({
      x,
      y,
      radius: 4,
      maxRadius,
      alpha: 0.9,
      color,
    });
  }

  public addDecal(kind: CrimeDecal['kind'], x: number, y: number, angle = 0, color = '#bae6fd'): void {
    if (this.decals.length >= MAX_DECALS) {
      this.decals.shift();
    }
    this.decals.push({ kind, x, y, angle, color });
  }

  public addFloatingText(x: number, y: number, text: string, color = '#facc15'): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -22,
      text,
      color,
      life: 1.25,
      maxLife: 1.25,
    });
  }

  private spawnParticle(
    kind: PooledParticle['kind'],
    x: number,
    y: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    color: string,
    life: number
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.z = 2;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.color = color;
    p.life = life;
    p.maxLife = life;
    p.rot = Math.random() * Math.PI * 2;
    p.rotVel = (Math.random() - 0.5) * 14;
  }

  public spawnGlassShatter(x: number, y: number, count = 22): void {
    const colors = ['#e0f2fe', '#7dd3fc', '#ffffff', '#38bdf8'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 88;
      this.spawnParticle(
        'shard',
        x + (Math.random() - 0.5) * 8,
        y + (Math.random() - 0.5) * 8,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        45 + Math.random() * 65,
        1.5 + Math.random() * 1.5,
        colors[i % colors.length],
        0.55 + Math.random() * 0.45
      );
    }
    for (let i = 0; i < 6; i++) {
      this.addDecal(
        'glass',
        x + (Math.random() - 0.5) * 18,
        y + (Math.random() - 0.5) * 16,
        Math.random() * Math.PI,
        i % 2 === 0 ? '#bae6fd' : '#ffffff'
      );
    }
  }

  public spawnCashBurst(x: number, y: number, count = 14): void {
    const colors = ['#22c55e', '#4ade80', '#facc15', '#fef08a'];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 18 + Math.random() * 55;
      this.spawnParticle(
        'cash',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        55 + Math.random() * 45,
        3,
        colors[i % colors.length],
        0.9 + Math.random() * 0.5
      );
    }
  }

  public spawnSparks(x: number, y: number, color = '#38bdf8', count = 14): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 75;
      this.spawnParticle(
        'spark',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        30 + Math.random() * 40,
        1.6,
        i % 3 === 0 ? '#ffffff' : color,
        0.25 + Math.random() * 0.25
      );
    }
  }

  public spawnDust(x: number, y: number, count = 4, color = '#cbd5e1'): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 22;
      this.spawnParticle(
        'dust',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        10 + Math.random() * 15,
        2,
        color,
        0.26 + Math.random() * 0.2
      );
    }
  }

  public update(dt: number, focusPoints: Vec2[], mapWidth: number, mapHeight: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
    }
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.9);
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.6);
    }

    // Smart framing camera tracking player(s) inside map bounds
    if (focusPoints.length > 0) {
      let sx = 0;
      let sy = 0;
      for (const p of focusPoints) {
        sx += p.x;
        sy += p.y;
      }
      const targetX = sx / focusPoints.length - VIRTUAL_W * 0.5;
      const targetY = sy / focusPoints.length - VIRTUAL_H * 0.5;
      const clampedX = clamp(targetX, 0, Math.max(0, mapWidth - VIRTUAL_W));
      const clampedY = clamp(targetY, 0, Math.max(0, mapHeight - VIRTUAL_H));
      this.camX = damp(this.camX, clampedX, 7.5, dt);
      this.camY = damp(this.camY, clampedY, 7.5, dt);
    }

    // Update particles in-place (zero allocations)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.rotVel * dt;

      if (p.kind === 'cash') {
        // Fluttering cash bills drift gently!
        p.vz -= 65 * dt;
        p.vx += Math.sin(p.life * 14 + i) * 18 * dt;
        p.vx *= Math.exp(-2.8 * dt);
        p.vy *= Math.exp(-2.8 * dt);
      } else {
        p.vz -= 220 * dt;
        p.vx *= Math.exp(-3.2 * dt);
        p.vy *= Math.exp(-3.2 * dt);
      }

      p.z += p.vz * dt;
      if (p.z < 0) {
        p.z = 0;
        p.vz = -p.vz * 0.42;
        p.vx *= 0.65;
        p.vy *= 0.65;
      }
    }

    // Update expanding floor sound ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += (r.maxRadius - r.radius) * Math.min(1, 5.5 * dt) + 28 * dt;
      r.alpha = clamp(1 - r.radius / r.maxRadius, 0, 1);
      if (r.radius >= r.maxRadius) {
        this.ripples.splice(i, 1);
      }
    }

    // Update floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-2.5 * dt);
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  public getCameraOffset(): { x: number; y: number } {
    const mag = this.shakeTrauma * this.shakeTrauma * 7.5;
    const ox = mag > 0.05 ? (Math.random() - 0.5) * 2 * mag : 0;
    const oy = mag > 0.05 ? (Math.random() - 0.5) * 2 * mag : 0;
    return {
      x: Math.round(this.camX + ox),
      y: Math.round(this.camY + oy),
    };
  }

  public renderDecalsAndRipples(ctx: CanvasRenderingContext2D): void {
    // Persistent crime-scene decals on floor
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      const px = Math.round(d.x);
      const py = Math.round(d.y);
      if (d.kind === 'glass') {
        ctx.fillStyle = d.color;
        ctx.fillRect(px, py, 2, 1);
      } else if (d.kind === 'footprint') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.fillRect(px - 1, py - 1, 2, 2);
      } else if (d.kind === 'coffee') {
        ctx.fillStyle = 'rgba(120, 53, 15, 0.58)';
        ctx.beginPath();
        ctx.ellipse(px, py, 6, 4, d.angle, 0, Math.PI * 2);
        ctx.fill();
      } else if (d.kind === 'scorch') {
        ctx.fillStyle = 'rgba(9, 11, 16, 0.65)';
        ctx.beginPath();
        ctx.ellipse(px, py, 6, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.fillRect(px - 2, py - 1, 4, 2);
      } else if (d.kind === 'crack') {
        ctx.fillStyle = d.color;
        ctx.fillRect(px - 2, py, 4, 1);
        ctx.fillRect(px, py - 2, 1, 4);
      }
    }

    // Expanding crisp pixel sound ripples!
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      ctx.save();
      ctx.globalAlpha = r.alpha * 0.72;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(Math.round(r.x), Math.round(r.y), Math.round(r.radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  public renderParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      const px = Math.round(p.x);
      const py = Math.round(p.y - p.z);

      if (p.kind === 'cash') {
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-2, -1, 4, 2);
      } else if (p.kind === 'shard') {
        ctx.fillStyle = p.color;
        ctx.fillRect(px, py, Math.ceil(p.size), Math.ceil(p.size));
      } else {
        ctx.fillStyle = p.color;
        ctx.fillRect(px, py, Math.ceil(p.size), Math.ceil(p.size));
      }
      ctx.restore();
    }
  }

  /**
   * Signature Real-Time 2D Raycasted Visibility & Shadow Pass!
   * Carves light cones out of the midnight darkness veil using real ray-segment visibility polygons,
   * then overlays warm flashlight tints, mint/crimson CCTV cones, and spinning crimson alarm beacons!
   */
  public renderLighting(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    ambientDarkness: number,
    powerOut: boolean,
    alarmTripped: boolean,
    time: number,
    cones: LightCone[],
    occluders: Segment[],
    pointHalos: Array<{ x: number; y: number; r: number; color?: string }>
  ): void {
    if (!this.lightCanvas || !this.lightCtx) return;
    const lctx = this.lightCtx;
    const lw = this.lightCanvas.width;
    const lh = this.lightCanvas.height;

    // 1. Fill midnight darkness veil (even darker if power fuse box is smashed!)
    const darkness = powerOut ? 0.91 : alarmTripped ? Math.min(0.82, ambientDarkness + 0.06) : ambientDarkness;
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = alarmTripped
      ? `rgba(18, 8, 16, ${darkness})`
      : `rgba(6, 9, 18, ${darkness})`;
    lctx.fillRect(0, 0, lw, lh);

    // 2. Carve out soft ambient point halos (thieves close radius, lasers, van headlights, terminals)
    lctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < pointHalos.length; i++) {
      const h = pointHalos[i];
      const sx = (h.x - camX) * LIGHT_SCALE;
      const sy = (h.y - camY) * LIGHT_SCALE;
      const sr = h.r * LIGHT_SCALE;
      if (sx + sr < 0 || sx - sr > lw || sy + sr < 0 || sy - sr > lh) continue;
      const grad = lctx.createRadialGradient(sx, sy, 1, sx, sy, sr);
      grad.addColorStop(0, 'rgba(0,0,0,0.92)');
      grad.addColorStop(0.6, 'rgba(0,0,0,0.45)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grad;
      lctx.beginPath();
      lctx.arc(sx, sy, sr, 0, Math.PI * 2);
      lctx.fill();
    }

    // 3. Carve out TRUE 2D Raycasted Visibility Polygons for every flashlight, CCTV & strobe beacon!
    const computedPolys: Array<{ cone: LightCone; poly: Vec2[] }> = [];
    for (let i = 0; i < cones.length; i++) {
      const c = cones[i];
      // Frustum cull offscreen lights
      const sx = c.x - camX;
      const sy = c.y - camY;
      if (
        sx + c.range < -20 ||
        sx - c.range > VIRTUAL_W + 20 ||
        sy + c.range < -20 ||
        sy - c.range > VIRTUAL_H + 20
      ) {
        continue;
      }

      const poly = computeConeVisibilityPolygon(
        c.x,
        c.y,
        c.angle,
        c.halfFov,
        c.range,
        occluders,
        20
      );
      computedPolys.push({ cone: c, poly });

      if (poly.length < 3) continue;
      const ox = (c.x - camX) * LIGHT_SCALE;
      const oy = (c.y - camY) * LIGHT_SCALE;
      const sr = c.range * LIGHT_SCALE;
      const grad = lctx.createRadialGradient(ox, oy, 2, ox, oy, sr);
      grad.addColorStop(0, 'rgba(0,0,0,0.98)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.72)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grad;
      lctx.beginPath();
      lctx.moveTo((poly[0].x - camX) * LIGHT_SCALE, (poly[0].y - camY) * LIGHT_SCALE);
      for (let k = 1; k < poly.length; k++) {
        lctx.lineTo((poly[k].x - camX) * LIGHT_SCALE, (poly[k].y - camY) * LIGHT_SCALE);
      }
      lctx.closePath();
      lctx.fill();
    }

    // Composite darkness & raycast shadow mask onto main virtual canvas
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.lightCanvas, 0, 0, VIRTUAL_W, VIRTUAL_H);

    // 4. Additive Colored Beam Tints rendered at crisp 240x135 pixel-art scale (4x faster!)
    if (this.tintCanvas && this.tintCtx) {
      const tctx = this.tintCtx;
      tctx.globalCompositeOperation = 'source-over';
      tctx.clearRect(0, 0, lw, lh);
      tctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < computedPolys.length; i++) {
        const { cone, poly } = computedPolys[i];
        if (!cone.tintColor || poly.length < 3) continue;
        tctx.fillStyle = cone.tintColor;
        tctx.beginPath();
        tctx.moveTo((poly[0].x - camX) * LIGHT_SCALE, (poly[0].y - camY) * LIGHT_SCALE);
        for (let k = 1; k < poly.length; k++) {
          tctx.lineTo((poly[k].x - camX) * LIGHT_SCALE, (poly[k].y - camY) * LIGHT_SCALE);
        }
        tctx.closePath();
        tctx.fill();
      }

      for (let i = 0; i < pointHalos.length; i++) {
        const h = pointHalos[i];
        if (!h.color) continue;
        const sx = (h.x - camX) * LIGHT_SCALE;
        const sy = (h.y - camY) * LIGHT_SCALE;
        const sr = h.r * LIGHT_SCALE;
        if (sx + sr < 0 || sx - sr > lw || sy + sr < 0 || sy - sr > lh) continue;
        tctx.fillStyle = h.color;
        tctx.beginPath();
        tctx.arc(sx, sy, sr * 0.72, 0, Math.PI * 2);
        tctx.fill();
      }

      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.tintCanvas, 0, 0, VIRTUAL_W, VIRTUAL_H);
    }

    // Red alert atmospheric screen edge pulse
    if (alarmTripped) {
      const p = 0.06 + 0.08 * (0.5 + 0.5 * Math.sin(time * 7));
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(220, 38, 38, ${p})`;
      ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
    }

    // Impact / EMP / Shatter screen flash
    if (this.flashAlpha > 0.01) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
    }

    ctx.restore();
  }

  public renderFloatingTexts(ctx: CanvasRenderingContext2D, camX: number, camY: number): void {
    ctx.save();
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      const alpha = clamp(ft.life / (ft.maxLife * 0.4), 0, 1);
      const sx = Math.round(ft.x - camX);
      const sy = Math.round(ft.y - camY);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#090b10';
      ctx.fillText(ft.text, sx + 1, sy + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, sx, sy);
    }
    ctx.restore();
  }
}
