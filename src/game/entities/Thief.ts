import {
  clamp,
  createVerletChain,
  dist,
  lerpAngle,
  normalize,
  resolveCircleAABB,
  solveTwoBoneIK,
  stepSpring,
  stepVerletChain,
  VerletNode,
} from '../math';
import {
  EMOTE_CATALOG,
  EmoteId,
  GADGET_CATALOG,
  GadgetId,
  InputState,
  MaskStyleId,
  SUIT_PALETTES,
  SuitColorId,
  ThiefStats,
  TileType,
  Vec2,
} from '../types';
import { HeistMap, TILE_SIZE } from '../world/HeistMap';
import { LootItem } from './LootAndProps';

export interface GrappleBeam {
  active: boolean;
  timer: number;
  targetX: number;
  targetY: number;
  hookedLootId: string | null;
  hookedThiefId: string | null;
  nodes: VerletNode[];
}

export class Thief {
  public id: string;
  public name: string;
  public suit: SuitColorId;
  public mask: MaskStyleId;
  public gadget: GadgetId;
  public isBot: boolean;
  public playerIndex: number; // 0 = P1, 1 = P2, -1 = Bot

  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public radius = 5.8;
  public aimAngle = -Math.PI / 2;
  public moveAngle = -Math.PI / 2;

  // Procedural animation state
  public stepDist = 0;
  public tiltX = 0;
  public tiltVelX = 0;
  public tiltY = 0;
  public tiltVelY = 0;
  public squashX = 1;
  public squashY = 1;
  public scarf: VerletNode[];

  // Actions & states
  public stamina = 100;
  public diveTimer = 0;
  public diveCooldown = 0;
  public diveDirX = 0;
  public diveDirY = -1;

  public shoveTimer = 0;
  public shoveCooldown = 0;

  public taserTimer = 0; // flickering x-ray pixel skeleton!
  public stunTimer = 0; // bonked / slipped
  public slipTimer = 0;
  public slipSpin = 0;
  public coffeeTimer = 0; // 6s espresso hyper-speed!
  public shockedEyesTimer = 0; // O_O startled expression

  public carryingLootId: string | null = null;
  public throwCharge = 0; // 0..1 when holding grab with light/fragile loot
  public isChargingThrow = false;
  public hackingTerminalId: string | null = null;

  public gadgetCooldown = 0;
  public grapple: GrappleBeam;

  public activeEmote: EmoteId | null = null;
  public emoteTimer = 0;

  public extracted = false;
  public busted = false;
  public nearPrompt: string | null = null;

  public stats: ThiefStats;

  constructor(params: {
    id: string;
    name: string;
    suit: SuitColorId;
    mask: MaskStyleId;
    gadget: GadgetId;
    isBot: boolean;
    playerIndex: number;
    x: number;
    y: number;
  }) {
    this.id = params.id;
    this.name = params.name;
    this.suit = params.suit;
    this.mask = params.mask;
    this.gadget = params.gadget;
    this.isBot = params.isBot;
    this.playerIndex = params.playerIndex;
    this.x = params.x;
    this.y = params.y;
    this.scarf = createVerletChain(params.x, params.y, 6, 2.3);
    this.grapple = {
      active: false,
      timer: 0,
      targetX: params.x,
      targetY: params.y,
      hookedLootId: null,
      hookedThiefId: null,
      nodes: createVerletChain(params.x, params.y, 8, 4),
    };
    this.stats = {
      id: params.id,
      name: params.name,
      suit: params.suit,
      mask: params.mask,
      isBot: params.isBot,
      cashDeposited: 0,
      fragileBroken: 0,
      alarmsTriggered: 0,
      teammatesShoved: 0,
      guardsBonked: 0,
      taserTime: 0,
      extracted: false,
      busted: false,
    };
  }

  public get isDiving(): boolean {
    return this.diveTimer > 0;
  }

  public get isTased(): boolean {
    return this.taserTimer > 0;
  }

  public get isStunned(): boolean {
    return this.stunTimer > 0 || this.slipTimer > 0 || this.taserTimer > 0;
  }

  public get maxGadgetCooldown(): number {
    return GADGET_CATALOG[this.gadget].cooldown;
  }

  public triggerEmote(emote: EmoteId): void {
    this.activeEmote = emote;
    this.emoteTimer = 2.2;
  }

  public applyTaserShock(duration = 0.72): void {
    this.taserTimer = Math.max(this.taserTimer, duration);
    this.shockedEyesTimer = 1.2;
    this.diveTimer = 0;
    this.isChargingThrow = false;
    this.throwCharge = 0;
  }

  public applySlip(dirX: number, dirY: number, duration = 0.85): void {
    if (this.isDiving || this.slipTimer > 0) return;
    this.slipTimer = duration;
    this.shockedEyesTimer = 1.1;
    this.vx = dirX * 138;
    this.vy = dirY * 138;
  }

  public applyShove(impX: number, impY: number): void {
    this.vx += impX;
    this.vy += impY;
    this.stunTimer = Math.max(this.stunTimer, 0.42);
    this.shockedEyesTimer = 0.9;
    this.squashX = 1.28;
    this.squashY = 0.76;
  }

  public startDive(dirX: number, dirY: number): boolean {
    if (this.diveCooldown > 0 || this.isDiving || this.isStunned || this.stamina < 24) {
      return false;
    }
    const dir =
      Math.hypot(dirX, dirY) > 0.1
        ? normalize(dirX, dirY)
        : { x: Math.cos(this.aimAngle), y: Math.sin(this.aimAngle) };
    this.diveDirX = dir.x;
    this.diveDirY = dir.y;
    this.diveTimer = 0.34;
    this.diveCooldown = 0.68;
    this.stamina = Math.max(0, this.stamina - 28);
    this.vx = dir.x * 188;
    this.vy = dir.y * 188;
    this.squashX = 1.32;
    this.squashY = 0.74;
    return true;
  }

  public update(
    dt: number,
    input: InputState,
    map: HeistMap,
    carriedLoot: LootItem | null,
    callbacks: {
      onGlassDiveSmash: (tx: number, ty: number, thief: Thief) => void;
      onFootstep: (thief: Thief, tile: TileType) => void;
      onWetSlip: (thief: Thief) => void;
    }
  ): void {
    if (this.extracted) return;

    // Cooldowns & timers
    if (this.diveCooldown > 0) this.diveCooldown = Math.max(0, this.diveCooldown - dt);
    if (this.shoveTimer > 0) this.shoveTimer = Math.max(0, this.shoveTimer - dt);
    if (this.shoveCooldown > 0) this.shoveCooldown = Math.max(0, this.shoveCooldown - dt);
    if (this.gadgetCooldown > 0) this.gadgetCooldown = Math.max(0, this.gadgetCooldown - dt);
    if (this.coffeeTimer > 0) this.coffeeTimer = Math.max(0, this.coffeeTimer - dt);
    if (this.shockedEyesTimer > 0) this.shockedEyesTimer = Math.max(0, this.shockedEyesTimer - dt);
    if (this.emoteTimer > 0) {
      this.emoteTimer -= dt;
      if (this.emoteTimer <= 0) this.activeEmote = null;
    }
    if (this.grapple.active) {
      this.grapple.timer -= dt;
      if (this.grapple.timer <= 0) {
        this.grapple.active = false;
        this.grapple.hookedLootId = null;
        this.grapple.hookedThiefId = null;
      } else {
        stepVerletChain(
          this.grapple.nodes,
          this.x,
          this.y - 4,
          Math.max(2, dist(this.x, this.y, this.grapple.targetX, this.grapple.targetY) / 7),
          0.82,
          0,
          0,
          5,
          { x: this.grapple.targetX, y: this.grapple.targetY }
        );
      }
    }

    // Smoothly return squash-stretch to (1, 1)
    this.squashX += (1 - this.squashX) * Math.min(1, 14 * dt);
    this.squashY += (1 - this.squashY) * Math.min(1, 14 * dt);

    // Taser electrocution state
    if (this.taserTimer > 0) {
      this.taserTimer = Math.max(0, this.taserTimer - dt);
      this.stats.taserTime += dt;
      this.vx *= Math.exp(-8 * dt);
      this.vy *= Math.exp(-8 * dt);
      this.integrateAndCollide(dt, map, callbacks.onGlassDiveSmash);
      this.updateSecondaryPhysics(dt, carriedLoot);
      return;
    }

    // Slipping spin state
    if (this.slipTimer > 0) {
      this.slipTimer = Math.max(0, this.slipTimer - dt);
      this.slipSpin += dt * 18;
      this.vx *= Math.exp(-2.6 * dt);
      this.vy *= Math.exp(-2.6 * dt);
      this.integrateAndCollide(dt, map, callbacks.onGlassDiveSmash);
      this.updateSecondaryPhysics(dt, carriedLoot);
      return;
    }

    // Stunned state
    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      this.vx *= Math.exp(-7 * dt);
      this.vy *= Math.exp(-7 * dt);
      this.integrateAndCollide(dt, map, callbacks.onGlassDiveSmash);
      this.updateSecondaryPhysics(dt, carriedLoot);
      return;
    }

    // Aim angle
    if (!Number.isNaN(input.aimAngle)) {
      this.aimAngle = lerpAngle(this.aimAngle, input.aimAngle, Math.min(1, 18 * dt));
    }

    // Dive-roll locomotion
    if (this.diveTimer > 0) {
      this.diveTimer = Math.max(0, this.diveTimer - dt);
      this.vx = this.diveDirX * (150 + 50 * (this.diveTimer / 0.34));
      this.vy = this.diveDirY * (150 + 50 * (this.diveTimer / 0.34));
      this.moveAngle = Math.atan2(this.vy, this.vx);
      this.integrateAndCollide(dt, map, callbacks.onGlassDiveSmash);
      this.updateSecondaryPhysics(dt, carriedLoot);
      return;
    }

    // Stamina regen
    this.stamina = Math.min(100, this.stamina + 26 * dt);

    // Base speed modulated by carry weight & espresso boost!
    let baseSpeed = 94;
    if (this.coffeeTimer > 0) baseSpeed *= 1.38;
    if (carriedLoot) {
      if (carriedLoot.isHeavy) {
        baseSpeed *= carriedLoot.carrierIds.length >= 2 ? 0.88 : 0.38;
      } else if (carriedLoot.isFragile) {
        baseSpeed *= 0.86;
      } else {
        baseSpeed *= 0.94;
      }
    }

    const moveLen = Math.hypot(input.moveX, input.moveY);
    const dirX = moveLen > 0.05 ? input.moveX / Math.max(1, moveLen) : 0;
    const dirY = moveLen > 0.05 ? input.moveY / Math.max(1, moveLen) : 0;

    const targetVx = dirX * baseSpeed;
    const targetVy = dirY * baseSpeed;

    const tile = map.getTileAtWorld(this.x, this.y);
    const accel = tile === TileType.FLOOR_WET ? 4.2 : 14.5;
    this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);
    this.vy += (targetVy - this.vy) * Math.min(1, accel * dt);

    const speed = Math.hypot(this.vx, this.vy);
    if (speed > 8) {
      this.moveAngle = Math.atan2(this.vy, this.vx);
    }

    // Wet floor spin-out if sprinting fast over puddles!
    if (tile === TileType.FLOOR_WET && speed > (this.coffeeTimer > 0 ? 78 : 84)) {
      const dir = normalize(this.vx, this.vy);
      this.applySlip(dir.x, dir.y, 0.72);
      callbacks.onWetSlip(this);
      return;
    }

    // Distance-synced procedural footstep cadence
    const prevStep = Math.floor(this.stepDist / 13);
    this.stepDist += speed * dt;
    const nextStep = Math.floor(this.stepDist / 13);
    if (nextStep > prevStep && speed > 16) {
      callbacks.onFootstep(this, tile);
    }

    this.integrateAndCollide(dt, map, callbacks.onGlassDiveSmash);
    this.updateSecondaryPhysics(dt, carriedLoot);
  }

  private updateSecondaryPhysics(dt: number, carriedLoot: LootItem | null): void {
    // Spring-tilting torso: leans forward on sprint, leans BACKWARD while dragging heavy loot solo!
    let targetTiltX = clamp(this.vx * 0.025, -2.6, 2.6);
    let targetTiltY = clamp(this.vy * 0.02, -2.0, 2.0);
    if (carriedLoot && carriedLoot.isHeavy && carriedLoot.carrierIds.length === 1) {
      const away = normalize(this.x - carriedLoot.x, this.y - carriedLoot.y);
      targetTiltX = away.x * 3.0;
      targetTiltY = away.y * 2.2;
    }

    const sx = stepSpring(this.tiltX, this.tiltVelX, targetTiltX, 120, 14, dt);
    const sy = stepSpring(this.tiltY, this.tiltVelY, targetTiltY, 120, 14, dt);
    this.tiltX = sx.value;
    this.tiltVelX = sx.velocity;
    this.tiltY = sy.value;
    this.tiltVelY = sy.velocity;

    // 6-node Verlet trailing bandana / scarf / office tie!
    const anchorX = this.x - Math.cos(this.aimAngle) * 2.2 + this.tiltX * 0.4;
    const anchorY = this.y - 7.5 + this.tiltY * 0.3;
    const windX = -this.vx * 0.015;
    const windY = -this.vy * 0.015 + 0.14;
    stepVerletChain(this.scarf, anchorX, anchorY, 2.3, 0.86, windX, windY, 4);
  }

  private integrateAndCollide(
    dt: number,
    map: HeistMap,
    onGlassDiveSmash: (tx: number, ty: number, thief: Thief) => void
  ): void {
    this.x += this.vx * dt;
    this.y += this.vy * dt;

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

        // Dive-Roll bursts straight through glass display cases!
        if (tile === TileType.GLASS_WALL && this.isDiving) {
          map.shatterGlassAt(tx, ty);
          onGlassDiveSmash(tx, ty, this);
          continue;
        }

        this.x += res.pushX;
        this.y += res.pushY;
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

  public render(
    ctx: CanvasRenderingContext2D,
    time: number,
    carriedLoot: LootItem | null
  ): void {
    if (this.extracted) return;

    const palette = SUIT_PALETTES[this.suit];
    const px = Math.round(this.x);
    const py = Math.round(this.y);
    const speed = Math.hypot(this.vx, this.vy);

    // 1. Grapple Verlet rope if active
    if (this.grapple.active) {
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < this.grapple.nodes.length; i++) {
        const n = this.grapple.nodes[i];
        if (i === 0) ctx.moveTo(n.x, n.y);
        else ctx.lineTo(n.x, n.y);
      }
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(Math.round(this.grapple.targetX) - 2, Math.round(this.grapple.targetY) - 2, 4, 4);
      ctx.restore();
    }

    // 2. Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.beginPath();
    ctx.ellipse(px, py + 3.5, this.isDiving ? 7 : 5.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Flickering X-Ray Pixel Skeleton on Taser Shock!
    if (this.taserTimer > 0 && Math.floor(time * 28) % 2 === 0) {
      this.renderXraySkeleton(ctx, px, py, time);
      return;
    }

    // 4. Verlet trailing bandana / scarf / tie (behind body when facing down)
    ctx.save();
    ctx.strokeStyle = palette.scarf;
    ctx.lineWidth = 2;
    ctx.lineCap = 'square';
    ctx.beginPath();
    for (let i = 0; i < this.scarf.length; i++) {
      const n = this.scarf[i];
      if (i === 0) ctx.moveTo(Math.round(n.x), Math.round(n.y));
      else ctx.lineTo(Math.round(n.x), Math.round(n.y));
    }
    ctx.stroke();
    ctx.restore();

    // 5. Omnidirectional Stepping Pixel Shoes along velocity vector!
    const mx = Math.cos(this.moveAngle);
    const my = Math.sin(this.moveAngle);
    const rx = -my;
    const ry = mx;
    const stride = speed > 6 && !this.isDiving ? Math.sin(this.stepDist * 0.45) * 3.0 : 0;

    ctx.fillStyle = '#090b10';
    const foot1X = Math.round(px + rx * 2.4 + mx * stride);
    const foot1Y = Math.round(py + 2 + ry * 1.4 + my * stride * 0.65);
    const foot2X = Math.round(px - rx * 2.4 - mx * stride);
    const foot2Y = Math.round(py + 2 - ry * 1.4 - my * stride * 0.65);
    ctx.fillRect(foot1X - 1, foot1Y, 3, 2);
    ctx.fillRect(foot2X - 1, foot2Y, 3, 2);

    // 6. Body + Head with spring tilt, squash-stretch, dive-roll stretch, and slip spin!
    ctx.save();
    const bob = speed > 8 && !this.isDiving ? Math.abs(Math.sin(this.stepDist * 0.45)) * 1.3 : 0;
    const bodyX = px + this.tiltX;
    const bodyY = py - bob + this.tiltY * 0.5;
    ctx.translate(Math.round(bodyX), Math.round(bodyY));

    if (this.slipTimer > 0) {
      ctx.rotate(this.slipSpin);
    } else if (this.isDiving) {
      ctx.rotate(Math.atan2(this.diveDirY, this.diveDirX) * 0.25 + (1 - this.diveTimer / 0.34) * Math.PI * 2);
      ctx.scale(1.25, 0.78);
    } else {
      ctx.scale(this.squashX, this.squashY);
    }

    // Espresso speed jitter aura!
    if (this.coffeeTimer > 0) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-8, -6 + Math.sin(time * 50) * 2);
      ctx.lineTo(-12, -6 + Math.sin(time * 50) * 2);
      ctx.moveTo(8, -2 + Math.cos(time * 50) * 2);
      ctx.lineTo(12, -2 + Math.cos(time * 50) * 2);
      ctx.stroke();
    }

    // Suit Torso (dark outline + vibrant suit color + collar tie)
    ctx.fillStyle = palette.bodyDark;
    ctx.fillRect(-5, -7, 10, 10);
    ctx.fillStyle = palette.body;
    ctx.fillRect(-4, -6, 8, 8);
    ctx.fillStyle = palette.highlight;
    ctx.fillRect(-3, -6, 6, 1);
    // Crisp white shirt V + scarf knot
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-1, -6, 2, 3);
    ctx.fillStyle = palette.scarf;
    ctx.fillRect(-2, -6, 4, 2);

    // Head & Selectable Mask Style!
    const fx = Math.cos(this.aimAngle);
    const fy = Math.sin(this.aimAngle);
    const lookX = Math.round(fx * 1.5);
    const lookY = Math.round(fy * 0.7);

    // Base head shape
    ctx.fillStyle = this.mask === 'paperbag' ? '#c29b6b' : '#f1c29b';
    ctx.fillRect(-4, -14, 8, 8);

    if (this.mask === 'domino') {
      // Classic hair + black domino bandit eye mask
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-4, -15, 8, 3);
      ctx.fillRect(-4, -11, 8, 3);
    } else if (this.mask === 'balaclava') {
      // Full knit ski mask
      ctx.fillStyle = '#18181b';
      ctx.fillRect(-4, -15, 8, 9);
      ctx.fillStyle = '#f1c29b';
      ctx.fillRect(-3 + lookX, -11, 6, 2);
    } else if (this.mask === 'cat') {
      // Venetian Cat mask with pointed ears
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-4, -16, 2, 3);
      ctx.fillRect(2, -16, 2, 3);
      ctx.fillRect(-4, -13, 8, 6);
      ctx.fillStyle = palette.scarf;
      ctx.fillRect(-3, -12, 6, 1);
    } else if (this.mask === 'visor') {
      // Sleek helmet + glowing cyan/amber visor
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-4, -15, 8, 8);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-3 + lookX, -11, 6, 2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-2 + lookX, -11, 2, 1);
    } else if (this.mask === 'paperbag') {
      // Crinkled paper grocery bag over head!
      ctx.fillStyle = '#b08654';
      ctx.fillRect(-5, -16, 10, 10);
      ctx.fillStyle = '#d4ad7d';
      ctx.fillRect(-4, -15, 8, 8);
      // Jagged top rim
      ctx.fillStyle = '#8a6236';
      ctx.fillRect(-5, -16, 2, 1);
      ctx.fillRect(-1, -16, 2, 1);
      ctx.fillRect(3, -16, 2, 1);
    }

    // Expressive eyes!
    if (this.mask !== 'visor') {
      if (this.stunTimer > 0 || this.slipTimer > 0) {
        // Dizzy @ @ eyes
        ctx.fillStyle = '#090b10';
        ctx.fillRect(-3, -11, 2, 2);
        ctx.fillRect(1, -11, 2, 2);
      } else if (this.shockedEyesTimer > 0) {
        // Wide startled O_O eyes!
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-3 + lookX, -12 + lookY, 3, 3);
        ctx.fillRect(1 + lookX, -12 + lookY, 3, 3);
        ctx.fillStyle = '#090b10';
        ctx.fillRect(-2 + lookX, -11 + lookY, 1, 1);
        ctx.fillRect(2 + lookX, -11 + lookY, 1, 1);
      } else {
        ctx.fillStyle = this.mask === 'paperbag' ? '#18181b' : '#ffffff';
        ctx.fillRect(-3 + lookX, -11 + lookY, 2, 2);
        ctx.fillRect(1 + lookX, -11 + lookY, 2, 2);
        if (this.mask !== 'paperbag') {
          ctx.fillStyle = '#090b10';
          ctx.fillRect(-2 + lookX, -11 + lookY, 1, 1);
          ctx.fillRect(2 + lookX, -11 + lookY, 1, 1);
        }
      }
    }

    ctx.restore();

    // 7. Procedural 2-Bone IK Gripping Arms!
    this.renderProceduralArms(ctx, bodyX, bodyY, time, carriedLoot, palette.body, palette.bodyDark);

    // 8. Animated sweat droplets when dragging heavy loot solo!
    if (carriedLoot && carriedLoot.isHeavy && carriedLoot.carrierIds.length === 1) {
      const dropPhase = (time * 4.5) % 1;
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(Math.round(px - 6 - dropPhase * 3), Math.round(py - 14 + dropPhase * 5), 2, 2);
      ctx.fillRect(Math.round(px + 5 + dropPhase * 2), Math.round(py - 13 + dropPhase * 4), 1, 2);
    }

    // 9. Throw charge arc bar when charging a throw!
    if (this.isChargingThrow && this.throwCharge > 0.05) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px - 8, py - 21, 16, 3);
      ctx.fillStyle = this.throwCharge > 0.75 ? '#ef4444' : '#facc15';
      ctx.fillRect(px - 7, py - 20, Math.round(14 * this.throwCharge), 1);
    }

    // 10. Orbiting dizzy stars when bonked/slipped
    if (this.stunTimer > 0 || this.slipTimer > 0) {
      for (let i = 0; i < 3; i++) {
        const a = time * 7 + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#fde047';
        ctx.fillRect(Math.round(px + Math.cos(a) * 6), Math.round(py - 17 + Math.sin(a) * 2), 2, 2);
      }
    }

    // 11. Subtle P1 / P2 indicator chevron above player-controlled thieves
    if (!this.isBot) {
      ctx.fillStyle = palette.scarf;
      ctx.fillRect(px - 2, py - 19, 4, 1);
      ctx.fillRect(px - 1, py - 18, 2, 1);
    }

    // 12. Crisp Pixel Emote Speech Bubble!
    if (this.activeEmote) {
      const em = EMOTE_CATALOG[this.activeEmote];
      const bx = px;
      const by = py - 27 + Math.sin(time * 8) * 1;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(Math.round(bx - 7), Math.round(by - 6), 14, 11);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(bx - 7.5), Math.round(by - 6.5), 15, 12);
      // Bubble tail
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(Math.round(bx - 1), Math.round(by + 5), 2, 2);
      // Pixel icon inside bubble
      ctx.fillStyle = em.color;
      ctx.font = '8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(em.symbol, Math.round(bx), Math.round(by));
    }
  }

  private renderProceduralArms(
    ctx: CanvasRenderingContext2D,
    bodyX: number,
    bodyY: number,
    time: number,
    carriedLoot: LootItem | null,
    sleeveColor: string,
    outlineColor: string
  ): void {
    const fx = Math.cos(this.aimAngle);
    const fy = Math.sin(this.aimAngle);
    const rx = -fy;
    const ry = fx;

    const leftShoulderX = bodyX - rx * 4.2;
    const leftShoulderY = bodyY - 4.2 - ry * 1.8;
    const rightShoulderX = bodyX + rx * 4.2;
    const rightShoulderY = bodyY - 4.2 + ry * 1.8;

    let leftTarget: Vec2;
    let rightTarget: Vec2;
    let armLen1 = 4.5;
    let armLen2 = 4.5;

    if (carriedLoot) {
      if (carriedLoot.isHeavy) {
        // Visually stretch arms toward heavy loot sides (even further if 2P tug-of-war!)
        armLen1 = 7.5;
        armLen2 = 7.5;
        const slotIdx = Math.max(0, carriedLoot.carrierIds.indexOf(this.id));
        const handle = carriedLoot.getHandlePosition(slotIdx);
        leftTarget = { x: handle.x - 2, y: handle.y - 3 };
        rightTarget = { x: handle.x + 2, y: handle.y + 1 };
      } else {
        // Gripping light/fragile loot held out front
        leftTarget = { x: carriedLoot.x - rx * 3.5, y: carriedLoot.y - carriedLoot.z - 2 };
        rightTarget = { x: carriedLoot.x + rx * 3.5, y: carriedLoot.y - carriedLoot.z - 2 };
      }
    } else if (this.shoveTimer > 0) {
      // Shove thrust!
      leftTarget = { x: bodyX + fx * 10 - rx * 3, y: bodyY - 4 + fy * 10 - ry * 3 };
      rightTarget = { x: bodyX + fx * 10 + rx * 3, y: bodyY - 4 + fy * 10 + ry * 3 };
    } else if (this.hackingTerminalId) {
      // Rapid keyboard typing animation!
      const typeL = Math.sin(time * 28) * 1.8;
      const typeR = Math.cos(time * 28) * 1.8;
      leftTarget = { x: bodyX + fx * 6 - rx * 2.5, y: bodyY - 3 + fy * 6 + typeL };
      rightTarget = { x: bodyX + fx * 6 + rx * 2.5, y: bodyY - 3 + fy * 6 + typeR };
    } else {
      // Left arm swings naturally, right arm aims flashlight along aimAngle!
      const swing = Math.sin(this.stepDist * 0.45) * 2.2;
      leftTarget = { x: leftShoulderX - fx * swing * 0.7 - rx * 1.5, y: leftShoulderY + 3 - fy * swing * 0.5 };
      rightTarget = { x: bodyX + fx * 7.5 + rx * 1.5, y: bodyY - 4 + fy * 6.5 + ry * 1.5 };
    }

    const leftIK = solveTwoBoneIK(leftShoulderX, leftShoulderY, leftTarget.x, leftTarget.y, armLen1, armLen2, -1);
    const rightIK = solveTwoBoneIK(rightShoulderX, rightShoulderY, rightTarget.x, rightTarget.y, armLen1, armLen2, 1);

    const drawArm = (sx: number, sy: number, ex: number, ey: number, hx: number, hy: number) => {
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      ctx.strokeStyle = sleeveColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      // Gloved hand
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(Math.round(hx) - 1, Math.round(hy) - 1, 2, 2);
    };

    drawArm(leftShoulderX, leftShoulderY, leftIK.elbow.x, leftIK.elbow.y, leftIK.hand.x, leftIK.hand.y);
    drawArm(rightShoulderX, rightShoulderY, rightIK.elbow.x, rightIK.elbow.y, rightIK.hand.x, rightIK.hand.y);

    // Render held flashlight barrel when right hand is free
    if (!carriedLoot && this.shoveTimer <= 0 && !this.hackingTerminalId) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(Math.round(rightIK.hand.x) - 1, Math.round(rightIK.hand.y) - 1, 3, 2);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(Math.round(rightIK.hand.x + fx * 2), Math.round(rightIK.hand.y + fy * 2), 1, 1);
    }
  }

  private renderXraySkeleton(
    ctx: CanvasRenderingContext2D,
    px: number,
    py: number,
    time: number
  ): void {
    const jx = px + (Math.random() - 0.5) * 2;
    const jy = py + (Math.random() - 0.5) * 2;
    // Electric blue silhouette glow
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(Math.round(jx) - 5, Math.round(jy) - 15, 10, 18);
    // Crisp white pixel skull & ribcage!
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(Math.round(jx) - 3, Math.round(jy) - 14, 6, 5);
    ctx.fillStyle = '#020617';
    ctx.fillRect(Math.round(jx) - 2, Math.round(jy) - 12, 1, 2);
    ctx.fillRect(Math.round(jx) + 1, Math.round(jy) - 12, 1, 2);
    // Spine & ribs
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(Math.round(jx), Math.round(jy) - 8, 1, 7);
    ctx.fillRect(Math.round(jx) - 3, Math.round(jy) - 7, 7, 1);
    ctx.fillRect(Math.round(jx) - 3, Math.round(jy) - 5, 7, 1);
    ctx.fillRect(Math.round(jx) - 2, Math.round(jy) - 3, 5, 1);
    // Crackling yellow lightning bolt
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(jx - 7, jy - 10 + Math.sin(time * 60) * 3);
    ctx.lineTo(jx + 7, jy - 4 + Math.cos(time * 60) * 3);
    ctx.stroke();
  }
}
