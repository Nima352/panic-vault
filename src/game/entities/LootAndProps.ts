import { clamp, normalize, resolveCircleAABB } from '../math';
import { LOOT_CATALOG, LootKind, LootSpec, TileType } from '../types';
import { HeistMap, TILE_SIZE } from '../world/HeistMap';

export class LootItem {
  public id: string;
  public spec: LootSpec;
  public x: number;
  public y: number;
  public z = 0; // arc height when thrown
  public vz = 0;
  public vx = 0;
  public vy = 0;
  public angle = 0;
  public angularVel = 0;
  public durability: number;
  public shattered = false;
  public deposited = false;

  // Co-op carrier tracking (1 carrier for light/fragile, up to 2+ for heavy!)
  public carrierIds: string[] = [];
  public lastCarrierId: string | null = null;
  public thrownById: string | null = null;
  public isThrown = false;
  public tugStrain = 0; // 0..1 visual tension during 2P tug-of-war!

  constructor(id: string, kind: LootKind, x: number, y: number) {
    this.id = id;
    this.spec = LOOT_CATALOG[kind];
    this.x = x;
    this.y = y;
    this.durability = this.spec.maxDurability;
  }

  public get isHeavy(): boolean {
    return this.spec.tier === 'heavy';
  }

  public get isFragile(): boolean {
    return this.spec.tier === 'fragile';
  }

  public get radius(): number {
    return this.spec.radius;
  }

  public getHandlePosition(slotIndex: number): { x: number; y: number } {
    const side = slotIndex % 2 === 0 ? -1 : 1;
    const offset = this.radius + 2.5;
    return {
      x: this.x + Math.cos(this.angle) * offset * side,
      y: this.y + Math.sin(this.angle) * offset * side,
    };
  }

  public damageFragile(
    amount: number,
    culpritId: string | null,
    onShatter: (loot: LootItem, culpritId: string | null) => void,
    onCrack: (loot: LootItem) => void
  ): void {
    if (!this.isFragile || this.shattered || this.deposited) return;
    this.durability -= amount;
    if (this.durability <= 0) {
      this.shattered = true;
      this.carrierIds = [];
      onShatter(this, culpritId ?? this.lastCarrierId);
    } else {
      onCrack(this);
    }
  }

  public updatePhysics(
    dt: number,
    map: HeistMap,
    callbacks: {
      onWallSlam: (loot: LootItem, speed: number) => void;
      onGlassSmash: (tx: number, ty: number, loot: LootItem) => void;
      onShatter: (loot: LootItem, culpritId: string | null) => void;
      onCrack: (loot: LootItem) => void;
      onLandNoise: (x: number, y: number, radius: number) => void;
    }
  ): void {
    if (this.shattered || this.deposited) return;

    // Vertical arc for thrown items
    if (this.z > 0 || this.vz !== 0) {
      this.vz -= 260 * dt;
      this.z += this.vz * dt;
      if (this.z <= 0) {
        this.z = 0;
        const impactSpeed = Math.abs(this.vz) + Math.hypot(this.vx, this.vy);
        if (this.isThrown && impactSpeed > 130) {
          callbacks.onLandNoise(this.x, this.y, this.isFragile ? 120 : 82);
          if (this.isFragile) {
            this.damageFragile(1, this.thrownById, callbacks.onShatter, callbacks.onCrack);
          }
        }
        this.vz = 0;
        this.isThrown = false;
      }
    }

    // Only integrate free physics when not solely held in 1 hand (heavy loot moves via spring forces!)
    if (this.carrierIds.length === 0 || this.isHeavy) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.angle += this.angularVel * dt;

      const drag = this.z > 0 ? 1.1 : this.isHeavy ? 6.5 : 5.2;
      this.vx *= Math.exp(-drag * dt);
      this.vy *= Math.exp(-drag * dt);
      this.angularVel *= Math.exp(-6.5 * dt);

      if (Math.hypot(this.vx, this.vy) < 4 && this.z <= 0) {
        this.isThrown = false;
        this.thrownById = null;
      }

      // Collide with walls & shatter glass on fast impact!
      const speed = Math.hypot(this.vx, this.vy);
      const minTx = Math.max(0, Math.floor((this.x - this.radius - 2) / TILE_SIZE));
      const maxTx = Math.min(map.cols - 1, Math.floor((this.x + this.radius + 2) / TILE_SIZE));
      const minTy = Math.max(0, Math.floor((this.y - this.radius - 2) / TILE_SIZE));
      const maxTy = Math.min(map.rows - 1, Math.floor((this.y + this.radius + 2) / TILE_SIZE));

      for (let ty = minTy; ty <= maxTy; ty++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          const tile = map.getTile(tx, ty);
          if (!map.isSolidTile(tile)) continue;
          const res = resolveCircleAABB(this.x, this.y, this.radius, {
            x: tx * TILE_SIZE,
            y: ty * TILE_SIZE,
            w: TILE_SIZE,
            h: TILE_SIZE,
          });
          if (!res.collided) continue;

          if (tile === TileType.GLASS_WALL && speed > 72) {
            map.shatterGlassAt(tx, ty);
            callbacks.onGlassSmash(tx, ty, this);
            this.vx *= 0.65;
            this.vy *= 0.65;
            continue;
          }

          this.x += res.pushX;
          this.y += res.pushY;
          const vn = this.vx * res.nx + this.vy * res.ny;
          if (vn < 0) {
            const impact = Math.abs(vn);
            const bounce = this.isHeavy ? 0.35 : 0.48;
            this.vx -= (1 + bounce) * vn * res.nx;
            this.vy -= (1 + bounce) * vn * res.ny;
            this.angularVel += (Math.random() - 0.5) * impact * 0.08;
            if (impact > 68) {
              callbacks.onWallSlam(this, impact);
              if (this.isFragile) {
                this.damageFragile(
                  impact > 135 ? 2 : 1,
                  this.thrownById ?? this.lastCarrierId,
                  callbacks.onShatter,
                  callbacks.onCrack
                );
              }
            }
          }
        }
      }

      this.x = clamp(this.x, 18, map.width - 18);
      this.y = clamp(this.y, 18, map.height - 18);
    }
  }

  public render(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.shattered || this.deposited) return;

    const px = Math.round(this.x);
    const py = Math.round(this.y);
    const liftY = Math.round(py - this.z);

    // Shadow on floor
    const shadowScale = clamp(1 - this.z / 45, 0.5, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(
      px,
      py + 3,
      this.radius * shadowScale,
      this.radius * 0.5 * shadowScale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.save();
    ctx.translate(px, liftY);
    if (this.isHeavy || this.isThrown) {
      ctx.rotate(this.angle);
    }

    const shimmer = Math.sin(time * 5 + px * 0.1) > 0.72;
    const c1 = this.spec.primaryColor;
    const c2 = this.spec.accentColor;

    switch (this.spec.kind) {
      case 'pharaoh_statue': {
        // Heavy 2P Golden Pharaoh Sarcophagus Statue!
        ctx.fillStyle = '#854d0e';
        ctx.fillRect(-11, -9, 22, 16);
        ctx.fillStyle = c1;
        ctx.fillRect(-10, -11, 20, 14);
        // Blue Nemes stripes
        ctx.fillStyle = c2;
        ctx.fillRect(-8, -9, 16, 2);
        ctx.fillRect(-7, -5, 14, 2);
        // Crown gem & face
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-4, -8, 8, 6);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-2, -6, 1, 2);
        ctx.fillRect(1, -6, 1, 2);
        // Side grab handles
        ctx.fillStyle = '#fef9c3';
        ctx.fillRect(-13, -3, 3, 5);
        ctx.fillRect(10, -3, 3, 5);
        break;
      }
      case 'server_rack': {
        // Heavy 2P Liquid-Cooled AI GPU Server Rack!
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-11, -11, 22, 18);
        ctx.fillStyle = c1;
        ctx.fillRect(-10, -10, 20, 14);
        // Blinking cyan GPU LED rows
        for (let r = 0; r < 3; r++) {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-8, -8 + r * 4, 16, 2);
          const ledOn = Math.floor(time * 8 + r * 2) % 2 === 0;
          ctx.fillStyle = ledOn ? c2 : '#0ea5e9';
          ctx.fillRect(-7 + (r % 2) * 3, -8 + r * 4, 3, 2);
          ctx.fillStyle = '#22c55e';
          ctx.fillRect(5, -8 + r * 4, 2, 2);
        }
        // Coolant side tubes
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-12, -6, 2, 10);
        ctx.fillRect(10, -6, 2, 10);
        break;
      }
      case 'diamond_safe': {
        // Heavy 2P Titanium Diamond Safe!
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-11, -11, 22, 18);
        ctx.fillStyle = c1;
        ctx.fillRect(-10, -10, 20, 15);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-8, -8, 16, 11);
        // Combination dial wheel
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-3, -5, 6, 6);
        ctx.fillStyle = c2;
        ctx.fillRect(-1, -3, 2, 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-12, -3, 2, 6);
        ctx.fillRect(10, -3, 2, 6);
        break;
      }
      case 'ming_vase': {
        // Fragile porcelain Ming Vase!
        ctx.fillStyle = c1;
        ctx.fillRect(-4, -8, 8, 10);
        ctx.fillRect(-5, -5, 10, 5);
        ctx.fillRect(-3, -10, 6, 2);
        ctx.fillStyle = c2;
        ctx.fillRect(-4, -5, 8, 2);
        ctx.fillRect(-2, -2, 4, 2);
        break;
      }
      case 'faberge_egg': {
        // Fragile Crystal Fabergé Egg on pedestal
        ctx.fillStyle = '#ca8a04';
        ctx.fillRect(-3, 0, 6, 3);
        ctx.fillStyle = c1;
        ctx.fillRect(-4, -8, 8, 8);
        ctx.fillRect(-3, -10, 6, 2);
        ctx.fillStyle = c2;
        ctx.fillRect(-4, -5, 8, 2);
        ctx.fillRect(-1, -8, 2, 6);
        break;
      }
      case 'neon_sculpture': {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-4, -1, 8, 4);
        ctx.fillStyle = c1;
        ctx.fillRect(-5, -9, 10, 8);
        ctx.fillStyle = c2;
        ctx.fillRect(-3, -7, 6, 4);
        break;
      }
      case 'gold_bar': {
        ctx.fillStyle = '#a16207';
        ctx.fillRect(-5, -3, 10, 6);
        ctx.fillStyle = c1;
        ctx.fillRect(-4, -4, 8, 5);
        ctx.fillStyle = c2;
        ctx.fillRect(-3, -3, 5, 1);
        break;
      }
      case 'emerald': {
        ctx.fillStyle = '#065f46';
        ctx.fillRect(-4, -4, 8, 8);
        ctx.fillStyle = c1;
        ctx.fillRect(-3, -5, 6, 7);
        ctx.fillStyle = c2;
        ctx.fillRect(-2, -4, 3, 2);
        break;
      }
      case 'cash_bundle': {
        ctx.fillStyle = '#15803d';
        ctx.fillRect(-5, -3, 10, 6);
        ctx.fillStyle = c1;
        ctx.fillRect(-5, -4, 10, 5);
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-1, -4, 2, 6);
        break;
      }
      case 'secret_drive': {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-5, -3, 10, 6);
        ctx.fillStyle = c1;
        ctx.fillRect(-4, -2, 8, 4);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(2, -1, 1, 1);
        break;
      }
      case 'ceo_trophy': {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-4, 0, 8, 3);
        ctx.fillStyle = c1;
        ctx.fillRect(-5, -8, 10, 6);
        ctx.fillRect(-2, -2, 4, 3);
        ctx.fillStyle = c2;
        ctx.fillRect(-3, -7, 2, 4);
        break;
      }
    }

    // Visible crack lines if fragile loot took damage!
    if (this.isFragile && this.durability < this.spec.maxDurability) {
      ctx.strokeStyle = '#090b10';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-2, -7);
      ctx.lineTo(1, -4);
      ctx.lineTo(-1, -1);
      ctx.stroke();
    }

    // Sparkle glint on valuable loot
    if (shimmer) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3, -8, 2, 2);
    }

    // Co-op Heavy icon hint ("2P") when 1 person is straining solo
    if (this.isHeavy && this.carrierIds.length === 1) {
      ctx.restore();
      const bounce = Math.sin(time * 9) * 1.5;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - 8, Math.round(liftY - 21 + bounce), 16, 7);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 6px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('2P!', px, Math.round(liftY - 15 + bounce));
      return;
    }

    ctx.restore();
  }
}

export type PropKind = 'chair' | 'velvet_rope' | 'plant' | 'coffee' | 'banana';

export class WorldProp {
  public id: string;
  public kind: PropKind;
  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public angle = 0;
  public angularVel = 0;
  public radius: number;
  public consumed = false;
  public ownerId: string | null = null; // for dropped banana peels
  public graceTimer = 0; // prevents immediate self-slip on banana drop

  constructor(id: string, kind: PropKind, x: number, y: number, ownerId: string | null = null) {
    this.id = id;
    this.kind = kind;
    this.x = x;
    this.y = y;
    this.ownerId = ownerId;
    this.graceTimer = ownerId ? 0.65 : 0;
    this.radius =
      kind === 'chair'
        ? 6.5
        : kind === 'plant'
        ? 6.5
        : kind === 'velvet_rope'
        ? 5.5
        : 5;
  }

  public bump(impX: number, impY: number): void {
    if (this.kind === 'coffee' || this.kind === 'banana') return;
    this.vx += impX;
    this.vy += impY;
    const dir = normalize(impX, impY);
    this.angularVel += (dir.x - dir.y) * (this.kind === 'chair' ? 14 : 6);
  }

  public update(dt: number, map: HeistMap): void {
    if (this.consumed) return;
    if (this.graceTimer > 0) this.graceTimer = Math.max(0, this.graceTimer - dt);

    if (Math.abs(this.vx) < 0.5 && Math.abs(this.vy) < 0.5 && Math.abs(this.angularVel) < 0.1) {
      return;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += this.angularVel * dt;

    const drag = this.kind === 'chair' ? 2.2 : 5.5;
    this.vx *= Math.exp(-drag * dt);
    this.vy *= Math.exp(-drag * dt);
    this.angularVel *= Math.exp(-(this.kind === 'chair' ? 2.4 : 6.0) * dt);

    const solids = map.getNearbySolidAABBs(this.x, this.y, this.radius + 3);
    for (const box of solids) {
      const res = resolveCircleAABB(this.x, this.y, this.radius, box);
      if (res.collided) {
        this.x += res.pushX;
        this.y += res.pushY;
        const vn = this.vx * res.nx + this.vy * res.ny;
        if (vn < 0) {
          this.vx -= 1.5 * vn * res.nx;
          this.vy -= 1.5 * vn * res.ny;
          this.angularVel *= -0.7;
        }
      }
    }
    this.x = clamp(this.x, 18, map.width - 18);
    this.y = clamp(this.y, 18, map.height - 18);
  }

  public render(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.consumed) return;
    const px = Math.round(this.x);
    const py = Math.round(this.y);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(this.angle);

    switch (this.kind) {
      case 'chair': {
        // Spinning office swivel chair!
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(-5, 2, 10, 4);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-5, -5, 10, 10);
        ctx.fillStyle = '#334155';
        ctx.fillRect(-4, -4, 8, 8);
        // Backrest
        ctx.fillStyle = '#64748b';
        ctx.fillRect(-5, -6, 10, 3);
        break;
      }
      case 'velvet_rope': {
        // Brass stanchion & crimson velvet rope
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-3, 1, 6, 3);
        ctx.fillStyle = '#eab308';
        ctx.fillRect(-1, -7, 2, 9);
        ctx.fillRect(-2, -8, 4, 2);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(1, -5, 8, 2);
        break;
      }
      case 'plant': {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(-5, 2, 10, 4);
        ctx.fillStyle = '#9a3412';
        ctx.fillRect(-4, -2, 8, 6);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(-6, -8, 12, 7);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(-4, -10, 8, 5);
        break;
      }
      case 'coffee': {
        // Steaming espresso boost cup!
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(-3, -4, 6, 6);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(-2, -3, 4, 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(3, -3, 2, 3);
        // Rising steam pixel
        const sy = Math.round(-6 - ((time * 10) % 4));
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(-1, sy, 2, 1);
        break;
      }
      case 'banana': {
        // Slick oil puddle + bright yellow cartoon banana peel!
        ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.beginPath();
        ctx.ellipse(0, 1, 7, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-4, -2, 8, 3);
        ctx.fillRect(-2, -4, 4, 2);
        ctx.fillStyle = '#713f12';
        ctx.fillRect(-1, -5, 2, 1);
        break;
      }
    }

    ctx.restore();
  }
}
