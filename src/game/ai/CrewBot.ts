import { dist, normalize } from '../math';
import { EmoteId, HeistPhase, InputState } from '../types';
import { HeistMap } from '../world/HeistMap';
import { LootItem } from '../entities/LootAndProps';
import { LaserGrid, SecurityGuard } from '../entities/Security';
import { Thief } from '../entities/Thief';

export interface BotContext {
  map: HeistMap;
  thieves: Thief[];
  loot: LootItem[];
  guards: SecurityGuard[];
  lasers: LaserGrid[];
  phase: HeistPhase;
  alarmTripped: boolean;
  timeRemaining: number;
}

/**
 * Smart & comedic AI Crewmate brain:
 * 1. If Escape Phase (<20s), sprint into getaway van (and haul current loot!).
 * 2. If a human teammate grabs a Heavy 2-player statue/safe/rack, immediately rush over to grab the opposite side and co-op haul it to the van!
 * 3. Otherwise, hack unhacked terminals nearby, grab valuable loot, carry/toss it into the van, dodge active lasers via dive-roll, and pop contextual pixel emotes!
 */
export class CrewBot {
  private emoteCooldown = 3.5;
  private wanderAngle = Math.random() * Math.PI * 2;
  private stuckTimer = 0;
  private lastX = 0;
  private lastY = 0;

  public computeInput(thief: Thief, dt: number, ctx: BotContext): InputState {
    const out: InputState = {
      moveX: 0,
      moveY: 0,
      aimAngle: thief.aimAngle,
      grabHeld: false,
      grabJustPressed: false,
      grabJustReleased: false,
      diveJustPressed: false,
      shoveJustPressed: false,
      gadgetJustPressed: false,
      emoteJustPressed: null,
    };

    if (thief.extracted || thief.isStunned) return out;

    this.emoteCooldown = Math.max(0, this.emoteCooldown - dt);

    // Detect if bot got snagged on a corner and sidestep cleanly
    const moved = dist(thief.x, thief.y, this.lastX, this.lastY);
    this.lastX = thief.x;
    this.lastY = thief.y;
    if (moved < 0.25) {
      this.stuckTimer += dt;
    } else {
      this.stuckTimer = 0;
    }

    const vanCenter = {
      x: ctx.map.vanRect.x + ctx.map.vanRect.w * 0.4,
      y: ctx.map.vanRect.y - 6,
    };

    const carried = thief.carryingLootId
      ? ctx.loot.find((l) => l.id === thief.carryingLootId && !l.deposited && !l.shattered) ?? null
      : null;

    // 1. Escape Phase: dash straight into the getaway van!
    if (ctx.phase === 'escape' || ctx.timeRemaining <= 19) {
      this.steerToward(thief, vanCenter.x, vanCenter.y, ctx, out);
      if (this.emoteCooldown <= 0) {
        out.emoteJustPressed = 2; // PANIC!
        this.emoteCooldown = 6;
      }
      return out;
    }

    // 2. If carrying loot -> haul it smoothly toward the getaway van!
    if (carried) {
      const dVan = dist(thief.x, thief.y, vanCenter.x, vanCenter.y);
      this.steerToward(thief, vanCenter.x, vanCenter.y, ctx, out);

      // Toss light loot into the van when close for fast hilarious scoring!
      if (!carried.isHeavy && !carried.isFragile && dVan < 44) {
        out.aimAngle = Math.atan2(vanCenter.y - thief.y, vanCenter.x - thief.x);
        out.grabJustReleased = true;
        if (this.emoteCooldown <= 0) {
          out.emoteJustPressed = 3; // 💰
          this.emoteCooldown = 5;
        }
      }
      return out;
    }

    // 3. PRIORITY CO-OP: Check if a teammate is dragging Heavy 2-player loot solo!
    const heavyNeedHelp = ctx.loot.find(
      (l) =>
        l.isHeavy &&
        !l.deposited &&
        !l.shattered &&
        l.carrierIds.length === 1 &&
        !l.carrierIds.includes(thief.id)
    );
    if (heavyNeedHelp) {
      const handle = heavyNeedHelp.getHandlePosition(1);
      const d = dist(thief.x, thief.y, handle.x, handle.y);
      this.steerToward(thief, handle.x, handle.y, ctx, out);
      if (d < 20) {
        out.grabJustPressed = true;
        if (this.emoteCooldown <= 0) {
          out.emoteJustPressed = 3; // 💰 Let's haul!
          this.emoteCooldown = 5.5;
        }
      }
      return out;
    }

    // 4. Opportunistic Gadget Use (EMP near active laser/cam/roomba, Banana when chased!)
    if (thief.gadgetCooldown <= 0) {
      const chasingGuard = ctx.guards.find(
        (g) => g.state === 'chase' && dist(g.x, g.y, thief.x, thief.y) < 52
      );
      if (chasingGuard && (thief.gadget === 'banana' || thief.gadget === 'crowbar')) {
        out.gadgetJustPressed = true;
      } else if (thief.gadget === 'emp') {
        const nearLaser = ctx.lasers.some(
          (l) => l.active && dist((l.ax + l.bx) * 0.5, (l.ay + l.by) * 0.5, thief.x, thief.y) < 55
        );
        if (nearLaser) out.gadgetJustPressed = true;
      }
    }

    // 5. Hack nearby unhacked terminal if close and clear
    const term = ctx.map.terminals.find(
      (t) => !t.hacked && dist(t.x, t.y, thief.x, thief.y) < 110
    );
    if (term) {
      const d = dist(thief.x, thief.y, term.x, term.y);
      if (d > 16) {
        this.steerToward(thief, term.x, term.y, ctx, out);
      } else {
        out.grabHeld = true;
        out.aimAngle = Math.atan2(term.y - thief.y, term.x - thief.x);
      }
      return out;
    }

    // 6. Pick best available loose loot (prefer light/fragile, or heavy if close)
    let bestLoot: LootItem | null = null;
    let bestScore = -Infinity;
    for (const item of ctx.loot) {
      if (item.deposited || item.shattered) continue;
      if (item.carrierIds.length > 0 && !item.isHeavy) continue;
      if (item.isHeavy && item.carrierIds.length >= 2) continue;
      const d = dist(thief.x, thief.y, item.x, item.y);
      const score = item.spec.value * 0.02 - d - (item.isHeavy ? 80 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestLoot = item;
      }
    }

    if (bestLoot) {
      const d = dist(thief.x, thief.y, bestLoot.x, bestLoot.y);
      this.steerToward(thief, bestLoot.x, bestLoot.y, ctx, out);
      if (d < bestLoot.radius + 13) {
        out.grabJustPressed = true;
      }
      return out;
    }

    // 7. Everything looted! Head to the van!
    this.steerToward(thief, vanCenter.x, vanCenter.y, ctx, out);
    return out;
  }

  public triggerReactiveEmote(thief: Thief, emote: EmoteId): void {
    if (this.emoteCooldown > 0) return;
    thief.triggerEmote(emote);
    this.emoteCooldown = 4.5;
  }

  private steerToward(
    thief: Thief,
    tx: number,
    ty: number,
    ctx: BotContext,
    out: InputState
  ): void {
    let dir = normalize(tx - thief.x, ty - thief.y);

    // Avoid chasing guards
    for (const g of ctx.guards) {
      if (g.state === 'stunned' || g.empTimer > 0) continue;
      const d = dist(thief.x, thief.y, g.x, g.y);
      if (d < 46) {
        const away = normalize(thief.x - g.x, thief.y - g.y);
        const weight = (46 - d) / 46;
        dir = normalize(dir.x + away.x * weight * 1.9, dir.y + away.y * weight * 1.9);
      }
    }

    // If heading straight at an active laser, dive-roll right under it!
    for (const l of ctx.lasers) {
      if (!l.active) continue;
      const probeX = thief.x + dir.x * 14;
      const probeY = thief.y + dir.y * 14;
      if (l.hitsPoint(probeX, probeY, 9) && thief.diveCooldown <= 0 && !thief.carryingLootId) {
        out.diveJustPressed = true;
      }
    }

    // Wall-slide unstuck wobble if stuck for >0.45s
    if (this.stuckTimer > 0.45) {
      this.wanderAngle += 1.4;
      const perpX = -dir.y;
      const perpY = dir.x;
      const sign = Math.sin(this.wanderAngle) >= 0 ? 1 : -1;
      dir = normalize(dir.x * 0.3 + perpX * sign, dir.y * 0.3 + perpY * sign);
      // Smash glass if stuck against it by diving
      if (this.stuckTimer > 1.0 && !thief.carryingLootId) {
        out.diveJustPressed = true;
        this.stuckTimer = 0;
      }
    }

    out.moveX = dir.x;
    out.moveY = dir.y;
    out.aimAngle = Math.atan2(dir.y, dir.x);
  }
}
