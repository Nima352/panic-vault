import { CrewBot } from './ai/CrewBot';
import { SoundEngine } from './audio/SoundEngine';
import { LootItem, WorldProp } from './entities/LootAndProps';
import { LaserGrid, SecurityCamera, SecurityGuard } from './entities/Security';
import { Thief } from './entities/Thief';
import { clamp, dist, normalize } from './math';
import { NetworkManager } from './net/NetworkManager';
import {
  applyAlarmTimeClamp,
  buildHeistSummary,
  computeAlarmPhase,
  HEIST_TOTAL_DURATION,
  recordLeaderboardRun,
} from './rules';
import {
  AppScreen,
  EmoteId,
  GadgetId,
  HeistConfig,
  HeistPhase,
  HeistSummary,
  HudSnapshot,
  InputState,
  MaskStyleId,
  SuitColorId,
  TileType,
  Vec2,
} from './types';
import { LightCone, LightingAndEffects, VIRTUAL_H, VIRTUAL_W } from './vfx/LightingAndEffects';
import { HeistMap, TILE_SIZE } from './world/HeistMap';

const FIXED_DT = 1 / 60;

const BOT_PROFILES: Array<{
  name: string;
  suit: SuitColorId;
  mask: MaskStyleId;
  gadget: GadgetId;
}> = [
  { name: 'Slick Vic', suit: 'crimson', mask: 'balaclava', gadget: 'emp' },
  { name: 'Catnip', suit: 'mint', mask: 'cat', gadget: 'grapple' },
  { name: 'Baghead Bob', suit: 'gold', mask: 'paperbag', gadget: 'banana' },
];

export interface GameEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onHeistComplete: (summary: HeistSummary) => void;
  onScreenChange: (screen: AppScreen) => void;
}

export class GameEngine {
  private displayCanvas: HTMLCanvasElement;
  private displayCtx: CanvasRenderingContext2D;
  private vctx: CanvasRenderingContext2D;
  private crtOverlay: HTMLCanvasElement | null = null;

  private callbacks: GameEngineCallbacks;
  public sound: SoundEngine;
  public net: NetworkManager;
  private vfx: LightingAndEffects;

  private config: HeistConfig;
  private screen: AppScreen = 'title';
  private map: HeistMap;
  private thieves: Thief[] = [];
  private bots = new Map<string, CrewBot>();
  private loot: LootItem[] = [];
  private props: WorldProp[] = [];
  private guards: SecurityGuard[] = [];
  private cameras: SecurityCamera[] = [];
  private lasers: LaserGrid[] = [];

  // Heist state
  private time = 0;
  private elapsedHeist = 0;
  private timeRemaining = HEIST_TOTAL_DURATION;
  private phase: HeistPhase = 'stealth';
  private alarmLevel = 0; // 0..100
  private alarmTripped = false;
  private alarmCount = 0;
  private alarmTripCooldowns = new Map<string, number>();
  private powerOut = false;
  private cashDeposited = 0;
  private vasesShattered = 0;
  private glassShattered = 0;
  private guardsKnockedOut = 0;
  private reinforcementsSpawned = 0;
  private reinforcementTimer = 0;
  private vanHonkTimer = 0;
  private alertBanner: string | null = null;
  private alertBannerTimer = 0;
  private allExtractedDelay = 0;

  // Title diorama state
  private dioramaMap: HeistMap;
  private dioramaThieves: Thief[] = [];
  private dioramaLoot: LootItem[] = [];
  private dioramaCameras: SecurityCamera[] = [];
  private dioramaLasers: LaserGrid[] = [];
  private dioramaTime = 0;

  // Input state
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private justReleased = new Set<string>();
  private mouseClientX = 0;
  private mouseClientY = 0;
  private mouseLeftHeld = false;
  private mouseLeftJustPressed = false;
  private mouseLeftJustReleased = false;
  private mouseRightJustPressed = false;
  private canvasBounds: DOMRect | null = null;
  private resizeObserver: ResizeObserver | null = null;

  // Loop
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private accumulator = 0;
  private hudThrottle = 0;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: HeistConfig,
    callbacks: GameEngineCallbacks
  ) {
    this.displayCanvas = canvas;
    this.displayCanvas.width = VIRTUAL_W;
    this.displayCanvas.height = VIRTUAL_H;
    const dctx = canvas.getContext('2d', { alpha: false });
    if (!dctx) throw new Error('Unable to acquire 2D context');
    this.displayCtx = dctx;
    this.displayCtx.imageSmoothingEnabled = false;
    this.vctx = dctx;

    // Pre-build tiny 480x270 noir vignette + subtle scanline overlay ONCE (blits in <0.1ms!)
    const crt = document.createElement('canvas');
    crt.width = VIRTUAL_W;
    crt.height = VIRTUAL_H;
    const cctx = crt.getContext('2d');
    if (cctx) {
      cctx.fillStyle = 'rgba(0, 0, 0, 0.13)';
      for (let y = 0; y < VIRTUAL_H; y += 2) {
        cctx.fillRect(0, y, VIRTUAL_W, 1);
      }
      const grad = cctx.createRadialGradient(
        VIRTUAL_W * 0.5,
        VIRTUAL_H * 0.5,
        VIRTUAL_H * 0.38,
        VIRTUAL_W * 0.5,
        VIRTUAL_H * 0.5,
        VIRTUAL_W * 0.62
      );
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(4,6,12,0.5)');
      cctx.fillStyle = grad;
      cctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
      this.crtOverlay = crt;
    }

    this.config = initialConfig;
    this.callbacks = callbacks;
    this.sound = new SoundEngine();
    this.net = new NetworkManager();
    this.vfx = new LightingAndEffects();

    this.map = new HeistMap(initialConfig.mapId);
    this.dioramaMap = new HeistMap('museum');
    this.initTitleDiorama();

    this.bindEvents();
    this.handleResize();
    this.setScreen('title');

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private initTitleDiorama(): void {
    this.dioramaMap = new HeistMap('museum');
    this.dioramaLoot = this.dioramaMap.lootSpawns.map(
      (ls, i) => new LootItem(`dio_loot_${i}`, ls.kind, ls.x, ls.y)
    );
    this.dioramaCameras = this.dioramaMap.cameraDefs.map((c) => new SecurityCamera(c));
    this.dioramaLasers = this.dioramaMap.laserDefs.map((l) => new LaserGrid(l));
    this.dioramaThieves = [
      new Thief({
        id: 'dio_1',
        name: 'Bandit',
        suit: 'midnight',
        mask: 'domino',
        gadget: 'grapple',
        isBot: true,
        playerIndex: -1,
        x: 220,
        y: 195,
      }),
      new Thief({
        id: 'dio_2',
        name: 'Cat',
        suit: 'crimson',
        mask: 'cat',
        gadget: 'emp',
        isBot: true,
        playerIndex: -1,
        x: 345,
        y: 168,
      }),
    ];
  }

  public updateConfig(next: HeistConfig): void {
    this.config = next;
    this.emitHud();
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.setMuted(!this.sound.muted);
    this.emitHud();
  }

  public toggleScanlines(): void {
    this.config = { ...this.config, scanlines: !this.config.scanlines };
    this.emitHud();
  }

  public setScreen(next: AppScreen): void {
    this.screen = next;
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }
    this.callbacks.onScreenChange(next);
    this.emitHud();
  }

  public startHeist(overrideConfig?: HeistConfig, fromUserGesture = true): void {
    if (overrideConfig) {
      this.config = overrideConfig;
    }
    if (fromUserGesture) {
      this.sound.unlock();
    }
    this.clearInputs();

    this.map = new HeistMap(this.config.mapId);
    this.time = 0;
    this.elapsedHeist = 0;
    this.timeRemaining = HEIST_TOTAL_DURATION;
    this.phase = 'stealth';
    this.alarmLevel = 0;
    this.alarmTripped = false;
    this.alarmCount = 0;
    this.alarmTripCooldowns.clear();
    this.powerOut = false;
    this.cashDeposited = 0;
    this.vasesShattered = 0;
    this.glassShattered = 0;
    this.guardsKnockedOut = 0;
    this.reinforcementsSpawned = 0;
    this.reinforcementTimer = 0;
    this.vanHonkTimer = 0;
    this.alertBanner = null;
    this.alertBannerTimer = 0;
    this.allExtractedDelay = 0;

    // Spawn Thieves (P1, optional P2, and AI Crewmates)
    this.thieves = [];
    this.bots.clear();

    const spawns = this.map.thiefSpawns;
    const p1Spawn = spawns[0] ?? { x: 240, y: 300 };
    const p1 = new Thief({
      id: 'p1',
      name: this.config.player1.name.trim() || 'Shadow',
      suit: this.config.player1.suit,
      mask: this.config.player1.mask,
      gadget: this.config.player1.gadget,
      isBot: false,
      playerIndex: 0,
      x: p1Spawn.x,
      y: p1Spawn.y,
    });
    this.thieves.push(p1);

    let spawnIdx = 1;
    if (this.config.mode === 'local_2p') {
      const s = spawns[spawnIdx++] ?? { x: p1Spawn.x + 28, y: p1Spawn.y };
      const p2 = new Thief({
        id: 'p2',
        name: this.config.player2.name.trim() || 'Velvet',
        suit: this.config.player2.suit,
        mask: this.config.player2.mask,
        gadget: this.config.player2.gadget,
        isBot: false,
        playerIndex: 1,
        x: s.x,
        y: s.y,
      });
      this.thieves.push(p2);
    }

    const numBots = clamp(this.config.botCount, 0, Math.max(0, 4 - this.thieves.length));
    for (let i = 0; i < numBots; i++) {
      const bp = BOT_PROFILES[i % BOT_PROFILES.length];
      const s = spawns[spawnIdx++] ?? { x: p1Spawn.x + 20 * (i + 1), y: p1Spawn.y };
      const botThief = new Thief({
        id: `bot_${i + 1}`,
        name: bp.name,
        suit: bp.suit,
        mask: bp.mask,
        gadget: bp.gadget,
        isBot: true,
        playerIndex: -1,
        x: s.x,
        y: s.y,
      });
      this.thieves.push(botThief);
      this.bots.set(botThief.id, new CrewBot());
    }

    // Spawn Loot, Props, Guards, Cameras, Lasers
    this.loot = this.map.lootSpawns.map(
      (ls, i) => new LootItem(`loot_${i}`, ls.kind, ls.x, ls.y)
    );
    this.props = this.map.propSpawns.map(
      (ps, i) => new WorldProp(`prop_${i}`, ps.kind, ps.x, ps.y)
    );
    this.guards = this.map.guardSpawns.map(
      (gs) => new SecurityGuard(gs.id, gs.role, gs.waypoints)
    );
    this.cameras = this.map.cameraDefs.map((cd) => new SecurityCamera(cd));
    this.lasers = this.map.laserDefs.map((ld) => new LaserGrid(ld));

    this.vfx.reset(
      clamp(p1.x - VIRTUAL_W * 0.5, 0, Math.max(0, this.map.width - VIRTUAL_W)),
      clamp(p1.y - VIRTUAL_H * 0.5, 0, Math.max(0, this.map.height - VIRTUAL_H))
    );

    this.setScreen('playing');
    this.sound.startMusic(false);
    this.showBanner(`INFILTRATE ${this.map.name.toUpperCase()}`, 2.6);
  }

  public pause(): void {
    if (this.screen !== 'playing') return;
    this.clearInputs();
    this.sound.stopMusic();
    this.setScreen('paused');
  }

  public resume(): void {
    if (this.screen !== 'paused') return;
    this.clearInputs();
    this.sound.unlock();
    this.sound.startMusic(this.alarmTripped);
    this.setScreen('playing');
  }

  public returnToTitle(): void {
    this.clearInputs();
    this.sound.stopMusic();
    this.setScreen('title');
  }

  /**
   * Immediately finish the heist (e.g., when crew finishes extraction or user clicks Extract Now in Pause/HUD).
   */
  public finishHeistEarly(): void {
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    // Mark any thief inside extraction zone as extracted
    for (const th of this.thieves) {
      if (this.isPointInVanZone(th.x, th.y)) {
        th.extracted = true;
        th.stats.extracted = true;
      }
    }
    this.completeHeist();
  }

  private completeHeist(): void {
    this.sound.stopMusic();
    this.sound.playVanHonk();
    this.clearInputs();

    for (const th of this.thieves) {
      th.stats.extracted = th.extracted;
      th.stats.busted = !th.extracted;
    }

    const summary = buildHeistSummary({
      mapId: this.map.id,
      mapName: this.map.name,
      totalCash: this.cashDeposited,
      targetCash: this.map.targetCash,
      vasesShattered: this.vasesShattered,
      glassShattered: this.glassShattered,
      alarmsTripped: this.alarmCount,
      guardsKnockedOut: this.guardsKnockedOut,
      durationSeconds: this.elapsedHeist,
      crewStats: this.thieves.map((t) => ({ ...t.stats })),
    });

    recordLeaderboardRun(summary, this.thieves[0]?.name || 'Shadow');
    this.setScreen('gameover');
    this.callbacks.onHeistComplete(summary);
  }

  private showBanner(text: string, duration = 2.4): void {
    this.alertBanner = text;
    this.alertBannerTimer = duration;
  }

  private clearInputs(): void {
    this.keys.clear();
    this.justPressed.clear();
    this.justReleased.clear();
    this.mouseLeftHeld = false;
    this.mouseLeftJustPressed = false;
    this.mouseLeftJustReleased = false;
    this.mouseRightJustPressed = false;
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.displayCanvas.addEventListener('mousemove', this.onMouseMove);
    this.displayCanvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.displayCanvas.addEventListener('contextmenu', this.onContextMenu);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.displayCanvas);
    }
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    this.canvasBounds = this.displayCanvas.getBoundingClientRect();
    if (this.displayCanvas.width !== VIRTUAL_W || this.displayCanvas.height !== VIRTUAL_H) {
      this.displayCanvas.width = VIRTUAL_W;
      this.displayCanvas.height = VIRTUAL_H;
      this.displayCtx.imageSmoothingEnabled = false;
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    // Allow typing inside inputs/textareas (e.g., Thief Name or LAN URL)
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      return;
    }

    this.sound.unlock();
    const code = e.code;
    if (
      [
        'Space',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Tab',
      ].includes(code)
    ) {
      e.preventDefault();
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.screen === 'playing') {
        this.pause();
        return;
      }
      if (this.screen === 'paused') {
        this.resume();
        return;
      }
    }

    if (!this.keys.has(code)) {
      this.justPressed.add(code);
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (this.keys.has(code)) {
      this.justReleased.add(code);
    }
    this.keys.delete(code);
  };

  private onWindowBlur = (): void => {
    this.clearInputs();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.sound.unlock();
    this.mouseClientX = e.clientX;
    this.mouseClientY = e.clientY;
    if (e.button === 0) {
      this.mouseLeftHeld = true;
      this.mouseLeftJustPressed = true;
    } else if (e.button === 2) {
      this.mouseRightJustPressed = true;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      if (this.mouseLeftHeld) {
        this.mouseLeftJustReleased = true;
      }
      this.mouseLeftHeld = false;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private screenToWorld(clientX: number, clientY: number): Vec2 {
    const rect = this.canvasBounds || this.displayCanvas.getBoundingClientRect();
    const scale = Math.min(rect.width / VIRTUAL_W, rect.height / VIRTUAL_H);
    const drawW = VIRTUAL_W * scale;
    const drawH = VIRTUAL_H * scale;
    const offX = rect.left + (rect.width - drawW) * 0.5;
    const offY = rect.top + (rect.height - drawH) * 0.5;
    const vx = (clientX - offX) / Math.max(0.01, scale);
    const vy = (clientY - offY) / Math.max(0.01, scale);
    return {
      x: vx + this.vfx.camX,
      y: vy + this.vfx.camY,
    };
  }

  private readPlayerInput(playerIndex: number, thief: Thief): InputState {
    if (playerIndex === 0) {
      const moveX = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const moveY = (this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('KeyW') ? 1 : 0);
      let aimAngle = thief.aimAngle;
      if (this.mouseClientX !== 0 || this.mouseClientY !== 0) {
        const w = this.screenToWorld(this.mouseClientX, this.mouseClientY);
        aimAngle = Math.atan2(w.y - thief.y, w.x - thief.x);
      } else if (moveX !== 0 || moveY !== 0) {
        aimAngle = Math.atan2(moveY, moveX);
      }

      let emote: EmoteId | null = null;
      if (this.justPressed.has('Digit1')) emote = 1;
      else if (this.justPressed.has('Digit2')) emote = 2;
      else if (this.justPressed.has('Digit3')) emote = 3;
      else if (this.justPressed.has('Digit4')) emote = 4;

      return {
        moveX,
        moveY,
        aimAngle,
        grabHeld: this.keys.has('KeyE') || this.mouseLeftHeld,
        grabJustPressed: this.justPressed.has('KeyE') || this.mouseLeftJustPressed,
        grabJustReleased: this.justReleased.has('KeyE') || this.mouseLeftJustReleased,
        diveJustPressed: this.justPressed.has('Space') || this.justPressed.has('ShiftLeft'),
        shoveJustPressed: this.justPressed.has('KeyF') || this.mouseRightJustPressed,
        gadgetJustPressed: this.justPressed.has('KeyQ'),
        emoteJustPressed: emote,
      };
    }

    // Player 2 (2P Local Couch: Arrows + Enter/RightShift/Slash/M)
    const moveX = (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0);
    const moveY = (this.keys.has('ArrowDown') ? 1 : 0) - (this.keys.has('ArrowUp') ? 1 : 0);
    const aimAngle = moveX !== 0 || moveY !== 0 ? Math.atan2(moveY, moveX) : thief.aimAngle;
    return {
      moveX,
      moveY,
      aimAngle,
      grabHeld: this.keys.has('Enter'),
      grabJustPressed: this.justPressed.has('Enter'),
      grabJustReleased: this.justReleased.has('Enter'),
      diveJustPressed: this.justPressed.has('ShiftRight'),
      shoveJustPressed: this.justPressed.has('Slash'),
      gadgetJustPressed: this.justPressed.has('KeyM'),
      emoteJustPressed: null,
    };
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    if (this.screen === 'title') {
      this.updateTitleDiorama(dt);
      this.renderTitleDiorama();
      if (this.config.scanlines && this.crtOverlay) {
        this.vctx.drawImage(this.crtOverlay, 0, 0);
      }
    } else if (this.screen === 'playing') {
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this.stepSimulation(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      this.renderGameplay();
      if (this.config.scanlines && this.crtOverlay) {
        this.vctx.drawImage(this.crtOverlay, 0, 0);
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepSimulation(dt: number): void {
    this.time += dt;

    // Tick VFX & camera in real dt even during hitstop freeze!
    const focusPts = this.thieves
      .filter((t) => !t.isBot && !t.extracted)
      .map((t) => ({ x: t.x, y: t.y }));
    if (focusPts.length === 0 && this.thieves.length > 0) {
      focusPts.push({ x: this.map.vanRect.x + 56, y: this.map.vanRect.y });
    }
    this.vfx.update(dt, focusPts, this.map.width, this.map.height);

    if (this.alertBannerTimer > 0) {
      this.alertBannerTimer -= dt;
      if (this.alertBannerTimer <= 0) this.alertBanner = null;
    }

    if (this.vfx.hitstopTimer > 0) {
      this.consumeEdgeInputs();
      return;
    }

    // Heist Timer & Phase Machine
    this.elapsedHeist += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    const prevPhase = this.phase;
    this.phase = computeAlarmPhase(this.alarmTripped, this.timeRemaining);

    if (this.phase === 'escape' && prevPhase !== 'escape') {
      this.showBanner('GET TO THE VAN! 20 SECONDS!', 3.2);
      this.sound.playVanHonk();
    }

    if (this.phase === 'escape') {
      this.vanHonkTimer -= dt;
      if (this.vanHonkTimer <= 0) {
        this.sound.playVanHonk();
        this.vanHonkTimer = 4.5;
      }
    }

    // Exhaust puffs from getaway van
    if (Math.random() < (this.phase === 'escape' ? 0.35 : 0.12)) {
      this.vfx.spawnDust(this.map.vanRect.x - 4, this.map.vanRect.y + 18, 1, '#64748b');
    }

    // Red Alert Reinforcements!
    if (this.alarmTripped && this.reinforcementsSpawned < 3) {
      this.reinforcementTimer -= dt;
      if (this.reinforcementTimer <= 0) {
        this.spawnReinforcementGuard();
        this.reinforcementTimer = 11.5;
      }
    }

    const occluders = this.map.getOccluders();

    // 1. Update Thieves (Players + AI CrewBots)
    for (const thief of this.thieves) {
      if (thief.extracted) continue;

      let input: InputState;
      if (thief.isBot) {
        const bot = this.bots.get(thief.id);
        input = bot
          ? bot.computeInput(thief, dt, {
              map: this.map,
              thieves: this.thieves,
              loot: this.loot,
              guards: this.guards,
              lasers: this.lasers,
              phase: this.phase,
              alarmTripped: this.alarmTripped,
              timeRemaining: this.timeRemaining,
            })
          : {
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
      } else {
        input = this.readPlayerInput(thief.playerIndex, thief);
        if (this.config.mode === 'lan' && thief.playerIndex === 0) {
          this.net.sendInput(
            input.moveX,
            input.moveY,
            input.aimAngle,
            input.grabHeld,
            input.diveJustPressed,
            input.shoveJustPressed,
            input.gadgetJustPressed
          );
        }
      }

      this.handleThiefActions(thief, input, dt);

      const carried = thief.carryingLootId
        ? this.loot.find((l) => l.id === thief.carryingLootId && !l.deposited && !l.shattered) ?? null
        : null;

      thief.update(dt, input, this.map, carried, {
        onGlassDiveSmash: (tx, ty, th) => {
          const gx = (tx + 0.5) * TILE_SIZE;
          const gy = (ty + 0.5) * TILE_SIZE;
          this.glassShattered++;
          this.vfx.spawnGlassShatter(gx, gy, 24);
          this.vfx.addTrauma(0.32);
          this.vfx.triggerHitstop(0.035);
          this.sound.playGlassShatter();
          this.emitNoise(gx, gy, 118, '#7dd3fc');
          if (!th.isBot) this.popBotEmote(2);
        },
        onFootstep: (th, tile) => {
          if (tile === TileType.GLASS_BROKEN) {
            this.sound.playFootstep(true);
            this.emitNoise(th.x, th.y, 76, '#bae6fd');
          } else {
            if (!th.isBot) this.sound.playFootstep(false);
            if (Math.hypot(th.vx, th.vy) > 65) {
              this.vfx.spawnDust(th.x, th.y + 3, 2, '#94a3b8');
              if (tile === TileType.FLOOR_WET) {
                this.vfx.addDecal('footprint', th.x, th.y + 2);
              }
            }
          }
        },
        onWetSlip: (th) => {
          this.sound.playSlip();
          this.dropCarriedLoot(th, true);
          this.vfx.addFloatingText(th.x, th.y - 16, 'WHOA!', '#38bdf8');
          this.popBotEmote(4);
        },
      });
    }

    // 2. Update Loot Co-Op Carrying, Heavy 2P Tug-of-War & Free Physics
    this.updateLootSystem(dt);

    // 3. Update Interactive World Props (Chairs, Velvet Ropes, Coffee, Banana Peels)
    this.updatePropsSystem(dt);

    // 4. Update Security Systems (Lasers, Cameras, Guards)
    this.updateSecuritySystem(dt, occluders);

    // 5. Check Van Loot Deposits & Thief Extraction!
    this.updateExtractionSystem(dt);

    // 6. Check End Condition (time expired or entire crew extracted!)
    const allExtracted = this.thieves.length > 0 && this.thieves.every((t) => t.extracted);
    if (allExtracted) {
      this.allExtractedDelay += dt;
      if (this.allExtractedDelay >= 0.7) {
        this.completeHeist();
        return;
      }
    }
    if (this.timeRemaining <= 0) {
      // Anyone currently standing inside the van zone makes the getaway!
      for (const th of this.thieves) {
        if (this.isPointInVanZone(th.x, th.y)) {
          th.extracted = true;
          th.stats.extracted = true;
        }
      }
      this.completeHeist();
      return;
    }

    // Consume single-frame edge inputs
    this.consumeEdgeInputs();

    // Throttled HUD snapshot push (~6 Hz) so React stays lightweight!
    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.16) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private consumeEdgeInputs(): void {
    this.justPressed.clear();
    this.justReleased.clear();
    this.mouseLeftJustPressed = false;
    this.mouseLeftJustReleased = false;
    this.mouseRightJustPressed = false;
  }

  private handleThiefActions(thief: Thief, input: InputState, dt: number): void {
    thief.nearPrompt = null;
    thief.hackingTerminalId = null;

    if (input.emoteJustPressed) {
      thief.triggerEmote(input.emoteJustPressed);
      this.sound.playEmote(input.emoteJustPressed);
      if (this.config.mode === 'lan' && thief.playerIndex === 0) {
        this.net.sendEmote(input.emoteJustPressed);
      }
    }

    if (thief.isStunned) return;

    // Dive-Roll (`Space` / `Shift`)
    if (input.diveJustPressed) {
      const carried = thief.carryingLootId
        ? this.loot.find((l) => l.id === thief.carryingLootId) ?? null
        : null;
      if (carried && carried.isHeavy) {
        this.dropCarriedLoot(thief, false);
      }
      if (thief.startDive(input.moveX, input.moveY)) {
        this.sound.playThrowWhoosh();
        this.vfx.spawnDust(thief.x, thief.y + 3, 6, '#e2e8f0');
      }
      return;
    }

    // Shove / Tackle (`F` / `Right-Click`)
    if (input.shoveJustPressed && thief.shoveCooldown <= 0) {
      this.performShove(thief);
    }

    // Use Gadget (`Q`)
    if (input.gadgetJustPressed && thief.gadgetCooldown <= 0) {
      this.useGadget(thief);
    }

    const carried = thief.carryingLootId
      ? this.loot.find((l) => l.id === thief.carryingLootId && !l.deposited && !l.shattered) ?? null
      : null;

    // Context prompt check for P1 HUD
    if (!carried) {
      const nearTerm = this.map.terminals.find(
        (t) => !t.hacked && dist(thief.x, thief.y, t.x, t.y) < 22
      );
      if (nearTerm) {
        thief.nearPrompt = `Hold [E] Hack ${nearTerm.label}`;
        if (input.grabHeld) {
          thief.hackingTerminalId = nearTerm.id;
          nearTerm.hackProgress = Math.min(1, nearTerm.hackProgress + dt * 0.72);
          if (Math.random() < 0.22) this.sound.playTerminalChirp(false);
          if (nearTerm.hackProgress >= 1) {
            this.completeTerminalHack(nearTerm, thief);
          }
          return;
        }
      }

      if (
        this.map.fuseBox &&
        this.map.fuseBox.intact &&
        dist(thief.x, thief.y, this.map.fuseBox.x, this.map.fuseBox.y) < 22
      ) {
        thief.nearPrompt = '[E] Smash Fuse Box (Blackout!)';
        if (input.grabJustPressed) {
          this.smashFuseBox(thief);
          return;
        }
      }

      // Check nearby loot prompt
      const nearLoot = this.findNearestGrabbableLoot(thief);
      if (nearLoot) {
        thief.nearPrompt = nearLoot.isHeavy
          ? nearLoot.carrierIds.length === 1
            ? `[E] Help Haul ${nearLoot.spec.name}`
            : `[E] Drag ${nearLoot.spec.name} (2P Best)`
          : `[E] Grab ${nearLoot.spec.name} ($${nearLoot.spec.value.toLocaleString()})`;
      }
    } else {
      thief.nearPrompt = carried.isHeavy
        ? '[E] Let Go'
        : 'Hold [E / Click] to Throw · Tap to Drop';
    }

    // Grab / Hold-to-Throw / Drop logic
    if (carried) {
      if (carried.isHeavy) {
        if (input.grabJustPressed) {
          this.dropCarriedLoot(thief, false);
        }
      } else {
        if (input.grabJustPressed) {
          thief.isChargingThrow = true;
          thief.throwCharge = 0;
        }
        if (thief.isChargingThrow && input.grabHeld) {
          thief.throwCharge = Math.min(1, thief.throwCharge + dt * 1.65);
        }
        if (input.grabJustReleased && thief.isChargingThrow) {
          if (thief.throwCharge > 0.16) {
            this.throwCarriedLoot(thief, carried, thief.throwCharge);
          } else {
            this.dropCarriedLoot(thief, false);
          }
          thief.isChargingThrow = false;
          thief.throwCharge = 0;
        }
        // Bot instant throw
        if (thief.isBot && input.grabJustReleased) {
          this.throwCarriedLoot(thief, carried, 0.72);
        }
      }
    } else if (input.grabJustPressed) {
      // Grab coffee cup or loot!
      const nearCoffee = this.props.find(
        (p) => !p.consumed && p.kind === 'coffee' && dist(thief.x, thief.y, p.x, p.y) < 20
      );
      if (nearCoffee) {
        nearCoffee.consumed = true;
        thief.coffeeTimer = 6.0;
        this.sound.playCoffeeSlurp();
        this.vfx.addDecal('coffee', nearCoffee.x, nearCoffee.y, Math.random() * Math.PI);
        this.vfx.addFloatingText(thief.x, thief.y - 16, 'ESPRESSO BOOST!', '#facc15');
        return;
      }

      const targetLoot = this.findNearestGrabbableLoot(thief);
      if (targetLoot) {
        this.grabLoot(thief, targetLoot);
      }
    }
  }

  private findNearestGrabbableLoot(thief: Thief): LootItem | null {
    let best: LootItem | null = null;
    let bestD = Infinity;
    for (const item of this.loot) {
      if (item.deposited || item.shattered) continue;
      if (!item.isHeavy && item.carrierIds.length > 0) continue;
      if (item.isHeavy && item.carrierIds.length >= 2) continue;
      const d = dist(thief.x, thief.y, item.x, item.y);
      const maxReach = item.radius + 14;
      if (d <= maxReach && d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  private grabLoot(thief: Thief, item: LootItem): void {
    if (!item.carrierIds.includes(thief.id)) {
      item.carrierIds.push(thief.id);
    }
    item.lastCarrierId = thief.id;
    item.isThrown = false;
    thief.carryingLootId = item.id;
    this.sound.playPickup(item.isHeavy);
    if (item.isHeavy && item.carrierIds.length === 2) {
      this.vfx.addFloatingText(item.x, item.y - 18, 'CO-OP HAUL!', '#4ade80');
    }
  }

  private dropCarriedLoot(thief: Thief, roughDrop: boolean): void {
    if (!thief.carryingLootId) return;
    const item = this.loot.find((l) => l.id === thief.carryingLootId);
    thief.carryingLootId = null;
    thief.isChargingThrow = false;
    thief.throwCharge = 0;
    if (!item) return;

    item.carrierIds = item.carrierIds.filter((id) => id !== thief.id);
    if (roughDrop) {
      item.vx += (Math.random() - 0.5) * 90;
      item.vy += (Math.random() - 0.5) * 90;
      item.vz = 55;
      if (item.isFragile) {
        item.damageFragile(
          1,
          thief.id,
          (l, c) => this.onFragileShattered(l, c),
          (l) => this.onFragileCracked(l)
        );
      }
    }
  }

  private throwCarriedLoot(thief: Thief, item: LootItem, charge: number): void {
    thief.carryingLootId = null;
    item.carrierIds = item.carrierIds.filter((id) => id !== thief.id);
    const speed = 155 + charge * 155;
    item.vx = Math.cos(thief.aimAngle) * speed;
    item.vy = Math.sin(thief.aimAngle) * speed;
    item.vz = 65 + charge * 55;
    item.angularVel = (Math.random() > 0.5 ? 1 : -1) * (8 + charge * 10);
    item.isThrown = true;
    item.thrownById = thief.id;
    this.sound.playThrowWhoosh();
    thief.squashX = 0.85;
    thief.squashY = 1.18;
  }

  private performShove(thief: Thief): void {
    thief.shoveTimer = 0.22;
    thief.shoveCooldown = 0.55;
    this.sound.playThrowWhoosh();
    const fx = Math.cos(thief.aimAngle);
    const fy = Math.sin(thief.aimAngle);
    const hitX = thief.x + fx * 13;
    const hitY = thief.y + fy * 13;

    // Shove teammates! (Classic Overcooked/Moving Out friendly comedy chaos!)
    for (const other of this.thieves) {
      if (other.id === thief.id || other.extracted) continue;
      if (dist(hitX, hitY, other.x, other.y) < 17) {
        other.applyShove(fx * 175, fy * 175);
        this.dropCarriedLoot(other, true);
        thief.stats.teammatesShoved++;
        this.sound.playBonk();
        this.vfx.addTrauma(0.22);
        this.vfx.triggerHitstop(0.03);
        this.vfx.addFloatingText(other.x, other.y - 16, 'HEY!!', '#fb923c');
        if (other.isBot) other.triggerEmote(2);
      }
    }

    // Shove guards!
    for (const guard of this.guards) {
      if (dist(hitX, hitY, guard.x, guard.y) < 18) {
        guard.knockOut(2.2, fx * 145, fy * 145);
        thief.stats.guardsBonked++;
        this.guardsKnockedOut++;
        this.sound.playBonk();
        this.vfx.addTrauma(0.28);
        this.vfx.triggerHitstop(0.045);
        this.vfx.spawnSparks(guard.x, guard.y - 6, '#facc15', 10);
        this.vfx.addFloatingText(guard.x, guard.y - 16, 'BONK!', '#facc15');
      }
    }

    // Send office chairs & plants flying!
    for (const prop of this.props) {
      if (prop.consumed) continue;
      if (dist(hitX, hitY, prop.x, prop.y) < 18) {
        prop.bump(fx * 190, fy * 190);
      }
    }

    // Smash fuse box with shove too!
    if (
      this.map.fuseBox &&
      this.map.fuseBox.intact &&
      dist(hitX, hitY, this.map.fuseBox.x, this.map.fuseBox.y) < 18
    ) {
      this.smashFuseBox(thief);
    }
  }

  private useGadget(thief: Thief): void {
    thief.gadgetCooldown = thief.maxGadgetCooldown;
    const fx = Math.cos(thief.aimAngle);
    const fy = Math.sin(thief.aimAngle);

    if (thief.gadget === 'emp') {
      // EMP Pocket Jammer: disables cameras, lasers & roombas within 88px for 5s!
      this.sound.playEmpBlast();
      this.vfx.triggerFlash('#38bdf8', 0.24);
      this.vfx.addTrauma(0.28);
      this.vfx.addSoundRipple(thief.x, thief.y, 92, '#38bdf8');
      this.vfx.spawnSparks(thief.x, thief.y, '#38bdf8', 22);
      this.vfx.addFloatingText(thief.x, thief.y - 16, 'EMP PULSE!', '#38bdf8');

      for (const cam of this.cameras) {
        if (dist(thief.x, thief.y, cam.x, cam.y) <= 95) cam.empTimer = 5.2;
      }
      for (const l of this.lasers) {
        const mx = (l.ax + l.bx) * 0.5;
        const my = (l.ay + l.by) * 0.5;
        if (dist(thief.x, thief.y, mx, my) <= 95) l.empTimer = 5.2;
      }
      for (const g of this.guards) {
        if (g.role === 'roomba' && dist(thief.x, thief.y, g.x, g.y) <= 95) {
          g.empTimer = 5.5;
          this.vfx.spawnSparks(g.x, g.y, '#38bdf8', 10);
        }
      }
      this.emitNoise(thief.x, thief.y, 95, '#38bdf8');
      return;
    }

    if (thief.gadget === 'banana') {
      // Slick Oil / Banana Drop behind the thief!
      const bx = thief.x - fx * 11;
      const by = thief.y - fy * 11;
      this.props.push(new WorldProp(`ban_${Date.now()}_${Math.random()}`, 'banana', bx, by, thief.id));
      this.sound.playPickup(false);
      this.vfx.addFloatingText(bx, by - 10, 'SLICK!', '#facc15');
      return;
    }

    if (thief.gadget === 'crowbar') {
      // Heavy Crowbar: silently pry locked security doors OR comedy mega-bonk guards!
      let pried = false;
      for (const d of this.map.doors) {
        if (d.open) continue;
        const dx = (d.tx + 0.5) * TILE_SIZE;
        const dy = (d.ty + 0.5) * TILE_SIZE;
        if (dist(thief.x, thief.y, dx, dy) <= 28) {
          this.map.openDoorAt(d.tx, d.ty);
          this.vfx.spawnSparks(dx, dy, '#facc15', 10);
          this.vfx.addFloatingText(dx, dy - 12, 'PRIED OPEN!', '#4ade80');
          this.sound.playTerminalChirp(true);
          pried = true;
        }
      }

      const hitX = thief.x + fx * 16;
      const hitY = thief.y + fy * 16;
      for (const guard of this.guards) {
        if (dist(hitX, hitY, guard.x, guard.y) <= 24) {
          guard.knockOut(4.8, fx * 200, fy * 200);
          thief.stats.guardsBonked++;
          this.guardsKnockedOut++;
          this.sound.playBonk();
          this.vfx.addTrauma(0.42);
          this.vfx.triggerHitstop(0.055);
          this.vfx.spawnSparks(guard.x, guard.y - 6, '#f87171', 16);
          this.vfx.addFloatingText(guard.x, guard.y - 16, 'MEGA-BONK!', '#f87171');
          pried = true;
        }
      }
      if (!pried) {
        this.sound.playThrowWhoosh();
      }
      return;
    }

    if (thief.gadget === 'grapple') {
      // Grapple Yoink: fire Verlet tether up to 110px to yank light/fragile loot or a teammate!
      this.sound.playThrowWhoosh();
      let bestLoot: LootItem | null = null;
      let bestScore = Infinity;
      for (const item of this.loot) {
        if (item.deposited || item.shattered || item.isHeavy) continue;
        const d = dist(thief.x, thief.y, item.x, item.y);
        if (d > 115 || d < 12) continue;
        const dir = normalize(item.x - thief.x, item.y - thief.y);
        const dot = dir.x * fx + dir.y * fy;
        if (dot > 0.65 && d < bestScore) {
          bestScore = d;
          bestLoot = item;
        }
      }

      if (bestLoot) {
        // Detach from any previous carrier and yank right into our hands!
        for (const t of this.thieves) {
          if (t.carryingLootId === bestLoot.id) t.carryingLootId = null;
        }
        bestLoot.carrierIds = [];
        const pull = normalize(thief.x - bestLoot.x, thief.y - bestLoot.y);
        bestLoot.vx = pull.x * 220;
        bestLoot.vy = pull.y * 220;
        bestLoot.vz = 65;
        thief.grapple.active = true;
        thief.grapple.timer = 0.32;
        thief.grapple.targetX = bestLoot.x;
        thief.grapple.targetY = bestLoot.y;
        this.vfx.addFloatingText(bestLoot.x, bestLoot.y - 12, 'YOINK!', '#f59e0b');
        return;
      }

      // Or yoink a teammate out of a guard's grasp!
      const mate = this.thieves.find((other) => {
        if (other.id === thief.id || other.extracted) return false;
        const d = dist(thief.x, thief.y, other.x, other.y);
        if (d > 115) return false;
        const dir = normalize(other.x - thief.x, other.y - thief.y);
        return dir.x * fx + dir.y * fy > 0.65;
      });
      if (mate) {
        const pull = normalize(thief.x - mate.x, thief.y - mate.y);
        mate.vx = pull.x * 195;
        mate.vy = pull.y * 195;
        thief.grapple.active = true;
        thief.grapple.timer = 0.34;
        thief.grapple.targetX = mate.x;
        thief.grapple.targetY = mate.y;
        this.vfx.addFloatingText(mate.x, mate.y - 14, 'SAVED!', '#4ade80');
        return;
      }

      // Missed grapple still shoots visual rope
      thief.grapple.active = true;
      thief.grapple.timer = 0.22;
      thief.grapple.targetX = thief.x + fx * 65;
      thief.grapple.targetY = thief.y + fy * 65;
    }
  }

  private completeTerminalHack(
    term: { label: string; targetGroup: string; hacked: boolean; x: number; y: number },
    thief: Thief
  ): void {
    term.hacked = true;
    this.sound.playTerminalChirp(true);
    let disabledCount = 0;
    for (const l of this.lasers) {
      if (l.group === term.targetGroup) {
        l.disabledByTerminal = true;
        disabledCount++;
      }
    }
    const openedDoors = this.map.openDoorGroup(term.targetGroup);
    const msg =
      openedDoors > 0
        ? `${term.label.toUpperCase()} UNLOCKED!`
        : disabledCount > 0
        ? `${term.label.toUpperCase()} DISABLED!`
        : 'TERMINAL HACKED!';
    this.vfx.addFloatingText(term.x, term.y - 14, msg, '#4ade80');
    this.showBanner(msg, 2.2);
    if (!thief.isBot) this.popBotEmote(3);
  }

  private smashFuseBox(thief: Thief): void {
    if (!this.map.fuseBox || !this.map.fuseBox.intact) return;
    this.map.fuseBox.intact = false;
    this.powerOut = true;
    this.sound.playEmpBlast();
    this.vfx.spawnSparks(this.map.fuseBox.x, this.map.fuseBox.y, '#facc15', 24);
    this.vfx.addTrauma(0.35);
    this.vfx.triggerFlash('#fef08a', 0.3);
    this.emitNoise(this.map.fuseBox.x, this.map.fuseBox.y, 130, '#facc15');
    // Blackout disables cameras for 7 seconds!
    for (const c of this.cameras) c.empTimer = Math.max(c.empTimer, 7);
    this.showBanner('POWER BLACKOUT! FLASHLIGHTS ONLY!', 2.8);
    if (!thief.isBot) this.popBotEmote(4);
  }

  private updateLootSystem(dt: number): void {
    for (const item of this.loot) {
      if (item.deposited || item.shattered) continue;

      if (item.carrierIds.length > 0 && !item.isHeavy) {
        // 1-hand carried light/fragile loot floats cleanly in front of thief
        const carrier = this.thieves.find((t) => t.id === item.carrierIds[0]);
        if (!carrier || carrier.extracted) {
          item.carrierIds = [];
        } else {
          item.x = carrier.x + Math.cos(carrier.aimAngle) * 10;
          item.y = carrier.y + Math.sin(carrier.aimAngle) * 8 - 2;
          item.z = 3;
          item.vx = carrier.vx;
          item.vy = carrier.vy;
        }
        continue;
      }

      if (item.isHeavy && item.carrierIds.length > 0) {
        // HEAVY 2-PLAYER CO-OP HAUL & TUG-OF-WAR PHYSICS!
        const carriers = item.carrierIds
          .map((id) => this.thieves.find((t) => t.id === id && !t.extracted && !t.isStunned))
          .filter((t): t is Thief => Boolean(t));

        item.carrierIds = carriers.map((c) => c.id);

        if (carriers.length === 1) {
          // 1 player straining solo: pulls statue at 38% speed
          const c = carriers[0];
          const dx = c.x - item.x;
          const dy = c.y - item.y;
          const d = Math.hypot(dx, dy);
          const restDist = item.radius + 10;
          if (d > restDist) {
            const pull = normalize(dx, dy);
            item.vx += pull.x * (d - restDist) * 16 * dt;
            item.vy += pull.y * (d - restDist) * 16 * dt;
          }
          if (d > restDist + 24) {
            this.dropCarriedLoot(c, false);
          }
          item.tugStrain = 0;
        } else if (carriers.length >= 2) {
          // 2+ players locked onto opposite handles via spring tether!
          const cA = carriers[0];
          const cB = carriers[1];
          const midX = (cA.x + cB.x) * 0.5;
          const midY = (cA.y + cB.y) * 0.5;
          item.vx += (midX - item.x) * 26 * dt;
          item.vy += (midY - item.y) * 26 * dt;

          // Compute alignment vs tug-of-war opposition!
          const vA = normalize(cA.vx, cA.vy);
          const vB = normalize(cB.vx, cB.vy);
          const speedA = Math.hypot(cA.vx, cA.vy);
          const speedB = Math.hypot(cB.vx, cB.vy);
          const dot = vA.x * vB.x + vA.y * vB.y;
          const sep = dist(cA.x, cA.y, cB.x, cB.y);

          if (speedA > 15 && speedB > 15 && dot < -0.25) {
            // Hilarious tug-of-war torque! Spins statue & builds strain!
            item.tugStrain = clamp(item.tugStrain + dt * 2.2, 0, 1);
            const cross = (cA.x - item.x) * cA.vy - (cA.y - item.y) * cA.vx;
            item.angularVel += clamp(cross * 0.008, -14, 14) * dt * 8;
            // Spring snapback toward statue
            const pullA = normalize(item.x - cA.x, item.y - cA.y);
            const pullB = normalize(item.x - cB.x, item.y - cB.y);
            cA.vx += pullA.x * 80 * dt;
            cA.vy += pullA.y * 80 * dt;
            cB.vx += pullB.x * 80 * dt;
            cB.vy += pullB.y * 80 * dt;
          } else {
            item.tugStrain = Math.max(0, item.tugStrain - dt * 3);
            const targetAngle = Math.atan2(cB.y - cA.y, cB.x - cA.x);
            item.angle += Math.sin(targetAngle - item.angle) * 6 * dt;
          }

          if (sep > 62) {
            // Snapped apart from extreme tug-of-war!
            this.dropCarriedLoot(cB, false);
            this.vfx.addFloatingText(item.x, item.y - 18, 'TUG SNAP!', '#fb923c');
          }
        }
      }

      // Integrate free/heavy physics & handle collisions
      item.updatePhysics(dt, this.map, {
        onWallSlam: (l, speed) => {
          this.vfx.addTrauma(Math.min(0.28, speed / 450));
          this.emitNoise(l.x, l.y, Math.min(115, speed * 0.65), '#f59e0b');
          if (l.isHeavy) {
            this.sound.playBonk();
            // Heavy statue slamming knocks over nearby props!
            for (const p of this.props) {
              if (!p.consumed && dist(l.x, l.y, p.x, p.y) < 28) {
                const away = normalize(p.x - l.x, p.y - l.y);
                p.bump(away.x * 140, away.y * 140);
              }
            }
          }
        },
        onGlassSmash: (tx, ty) => {
          const gx = (tx + 0.5) * TILE_SIZE;
          const gy = (ty + 0.5) * TILE_SIZE;
          this.glassShattered++;
          this.sound.playGlassShatter();
          this.vfx.spawnGlassShatter(gx, gy, 22);
          this.vfx.addTrauma(0.28);
          this.emitNoise(gx, gy, 120, '#7dd3fc');
        },
        onShatter: (l, culpritId) => this.onFragileShattered(l, culpritId),
        onCrack: (l) => this.onFragileCracked(l),
        onLandNoise: (x, y, rad) => this.emitNoise(x, y, rad, '#cbd5e1'),
      });

      // Thrown loot hitting guards -> hilarious cartoon BONK knockout!
      if (item.isThrown && Math.hypot(item.vx, item.vy) > 65) {
        for (const guard of this.guards) {
          if (guard.state === 'stunned') continue;
          if (dist(item.x, item.y, guard.x, guard.y) < item.radius + guard.radius + 3) {
            const dir = normalize(item.vx, item.vy);
            guard.knockOut(4.5, dir.x * 150, dir.y * 150);
            this.guardsKnockedOut++;
            const thrower = this.thieves.find((t) => t.id === item.thrownById);
            if (thrower) thrower.stats.guardsBonked++;
            item.vx *= -0.35;
            item.vy *= -0.35;
            item.isThrown = false;
            this.sound.playBonk();
            this.vfx.addTrauma(0.36);
            this.vfx.triggerHitstop(0.05);
            this.vfx.spawnSparks(guard.x, guard.y - 6, '#fde047', 14);
            this.vfx.addFloatingText(guard.x, guard.y - 18, 'BONK KO!', '#fde047');
            this.popBotEmote(4);
            if (item.isFragile) {
              item.damageFragile(
                2,
                item.thrownById,
                (l, c) => this.onFragileShattered(l, c),
                (l) => this.onFragileCracked(l)
              );
            }
            break;
          }
        }
      }
    }
  }

  private onFragileCracked(item: LootItem): void {
    this.sound.playGlassShatter();
    this.vfx.spawnSparks(item.x, item.y - 4, '#e2e8f0', 8);
    this.vfx.addFloatingText(item.x, item.y - 16, 'CRACK!', '#fb923c');
  }

  private onFragileShattered(item: LootItem, culpritId: string | null): void {
    this.vasesShattered++;
    this.sound.playGlassShatter();
    this.vfx.spawnGlassShatter(item.x, item.y, 26);
    this.vfx.addTrauma(0.4);
    this.vfx.triggerHitstop(0.045);
    this.emitNoise(item.x, item.y, 145, '#f43f5e');
    this.vfx.addFloatingText(item.x, item.y - 18, `SHATTERED -$${item.spec.value}!`, '#f43f5e');
    const culprit = this.thieves.find((t) => t.id === culpritId);
    if (culprit) {
      culprit.stats.fragileBroken++;
      if (culprit.carryingLootId === item.id) culprit.carryingLootId = null;
    }
    this.popBotEmote(2);
  }

  private updatePropsSystem(dt: number): void {
    for (const prop of this.props) {
      if (prop.consumed) continue;
      prop.update(dt, this.map);

      // Thief interactions with props
      for (const th of this.thieves) {
        if (th.extracted) continue;
        const d = dist(prop.x, prop.y, th.x, th.y);
        if (d > prop.radius + th.radius + 1) continue;

        if (prop.kind === 'banana') {
          if (prop.graceTimer > 0 && prop.ownerId === th.id) continue;
          if (!th.isDiving && !th.isStunned) {
            const dir = normalize(th.vx || Math.cos(th.aimAngle), th.vy || Math.sin(th.aimAngle));
            th.applySlip(dir.x, dir.y, 0.9);
            this.dropCarriedLoot(th, true);
            prop.consumed = true;
            this.sound.playSlip();
            this.vfx.addFloatingText(th.x, th.y - 16, 'BANANA SLIP!', '#facc15');
            this.popBotEmote(4);
          }
        } else if (prop.kind !== 'coffee') {
          const speed = Math.hypot(th.vx, th.vy);
          if (speed > 18) {
            const away = normalize(prop.x - th.x, prop.y - th.y);
            prop.bump(away.x * speed * 1.15, away.y * speed * 1.15);
          }
        }
      }

      // Guard interactions with banana peels & flying chairs!
      for (const guard of this.guards) {
        if (guard.state === 'stunned' || guard.role === 'roomba') continue;
        const d = dist(prop.x, prop.y, guard.x, guard.y);
        if (d > prop.radius + guard.radius + 1) continue;

        if (prop.kind === 'banana') {
          const dir = normalize(guard.vx || Math.cos(guard.facing), guard.vy || Math.sin(guard.facing));
          guard.triggerSlip(0.95, dir.x, dir.y);
          prop.consumed = true;
          this.guardsKnockedOut++;
          this.sound.playSlip();
          this.vfx.addFloatingText(guard.x, guard.y - 18, 'SLIPPED!', '#facc15');
          this.popBotEmote(4);
        } else if (prop.kind === 'chair' && Math.hypot(prop.vx, prop.vy) > 95) {
          guard.knockOut(2.5, prop.vx * 0.6, prop.vy * 0.6);
          this.guardsKnockedOut++;
          this.sound.playBonk();
          this.vfx.addFloatingText(guard.x, guard.y - 16, 'CHAIR KO!', '#fb923c');
        }
      }
    }
  }

  private updateSecuritySystem(dt: number, occluders: ReturnType<HeistMap['getOccluders']>): void {
    // 1. Laser Grids (dive-roll passes safely under low laser tripwires!)
    for (const laser of this.lasers) {
      laser.update(dt, this.time);
      if (!laser.active) continue;
      for (const th of this.thieves) {
        if (th.extracted || th.isDiving) continue;
        if (laser.hitsPoint(th.x, th.y, th.radius)) {
          this.triggerAlarm(th.id, th.x, th.y, 'LASER TRIPPED!', laser.id);
          th.shockedEyesTimer = 1.2;
        }
      }
    }

    // 2. Sweeping CCTV Cameras
    const activeThieves = this.thieves.map((t) => ({
      id: t.id,
      x: t.x,
      y: t.y,
      extracted: t.extracted,
      diving: t.isDiving,
      tased: t.isTased,
    }));

    let maxSuspicion = this.alarmTripped ? 100 : 0;
    for (const cam of this.cameras) {
      cam.update(dt, this.time, occluders, activeThieves, (thiefId, x, y) => {
        this.triggerAlarm(thiefId, x, y, 'CAUGHT ON CCTV!', cam.id);
      });
      if (cam.locked) {
        maxSuspicion = Math.max(maxSuspicion, (cam.lockOn / 0.6) * 100);
        const target = this.thieves.find((t) => t.id === activeThieves.find((a) => dist(a.x, a.y, cam.x, cam.y) < cam.range)?.id);
        if (target) target.shockedEyesTimer = Math.max(target.shockedEyesTimer, 0.3);
      }
    }

    // 3. Patrol Guards, Tactical Guards & Robotic Taser-Roombas
    for (const guard of this.guards) {
      guard.update(dt, this.map, occluders, activeThieves, this.alarmTripped, {
        onSpotAlarm: (thiefId, x, y) => {
          this.triggerAlarm(thiefId, x, y, 'SPOTTED BY SECURITY!', guard.id);
        },
        onWindupStart: () => {
          this.sound.playTerminalChirp(false);
        },
        onTaserFire: (g, thiefId) => {
          const victim = this.thieves.find((t) => t.id === thiefId);
          if (!victim || victim.extracted) return;
          victim.applyTaserShock(0.75);
          this.dropCarriedLoot(victim, true);
          this.sound.playTaserZap();
          this.vfx.addTrauma(0.38);
          this.vfx.triggerHitstop(0.05);
          this.vfx.spawnSparks(victim.x, victim.y - 6, '#38bdf8', 18);
          this.vfx.addDecal('scorch', victim.x, victim.y + 2);
          this.vfx.addFloatingText(victim.x, victim.y - 18, 'BZZZT!!', '#38bdf8');
          if (g.role === 'roomba') {
            this.vfx.addFloatingText(g.x, g.y - 14, 'ZAP-BOT!', '#f43f5e');
          }
          this.popBotEmote(2);
        },
        onSlipWet: (g) => {
          this.sound.playSlip();
          this.vfx.addFloatingText(g.x, g.y - 16, 'WET FLOOR!', '#38bdf8');
          this.popBotEmote(4);
        },
      });
      maxSuspicion = Math.max(maxSuspicion, guard.suspicion * 100);
    }

    if (!this.alarmTripped) {
      this.alarmLevel = clamp(maxSuspicion, 0, 99);
    } else {
      this.alarmLevel = 100;
    }
  }

  private triggerAlarm(
    thiefId: string,
    x: number,
    y: number,
    reason: string,
    sourceId = 'alarm'
  ): void {
    const key = `${sourceId}:${thiefId}`;
    const lastTrip = this.alarmTripCooldowns.get(key) ?? -999;
    if (this.alarmTripped && this.time - lastTrip < 3.0) {
      return;
    }
    this.alarmTripCooldowns.set(key, this.time);

    const culprit = this.thieves.find((t) => t.id === thiefId);
    if (culprit) culprit.stats.alarmsTriggered++;
    this.alarmCount++;

    if (!this.alarmTripped) {
      this.alarmTripped = true;
      this.alarmLevel = 100;
      this.timeRemaining = applyAlarmTimeClamp(this.timeRemaining);
      this.reinforcementTimer = 3.5;
      this.sound.playAlarmKlaxon();
      this.sound.setAlarmMode(true);
      this.vfx.addTrauma(0.45);
      this.vfx.triggerFlash('#ef4444', 0.34);
      this.showBanner(`RED ALERT: ${reason} — 60s LOCKDOWN!`, 3.4);
      this.popBotEmote(2);
    }

    // Alert all guards to converge on incident!
    for (const g of this.guards) {
      g.hearNoise(x, y, 420);
    }
  }

  private spawnReinforcementGuard(): void {
    const doors = this.map.reinforcementDoors;
    if (doors.length === 0) return;
    const spawn = doors[this.reinforcementsSpawned % doors.length];
    const center = { x: this.map.width * 0.5, y: this.map.height * 0.45 };
    const guard = new SecurityGuard(`tact_${this.reinforcementsSpawned}`, 'tactical', [
      spawn,
      center,
      { x: this.map.width * 0.35, y: this.map.height * 0.6 },
      { x: this.map.width * 0.65, y: this.map.height * 0.6 },
    ]);
    guard.state = 'chase';
    guard.alertTarget = center;
    this.guards.push(guard);
    this.reinforcementsSpawned++;
    this.vfx.addFloatingText(spawn.x, spawn.y - 16, 'SWAT INBOUND!', '#ef4444');
  }

  private emitNoise(x: number, y: number, radius: number, color: string): void {
    this.vfx.addSoundRipple(x, y, radius, color);
    for (const g of this.guards) {
      g.hearNoise(x, y, radius);
    }
  }

  private popBotEmote(emote: EmoteId): void {
    for (const th of this.thieves) {
      if (!th.isBot || th.extracted) continue;
      const bot = this.bots.get(th.id);
      if (bot && Math.random() < 0.65) {
        bot.triggerReactiveEmote(th, emote);
        break;
      }
    }
  }

  private isPointInVanZone(x: number, y: number): boolean {
    const z = this.map.vanExtractionZone;
    return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
  }

  private updateExtractionSystem(_dt: number): void {
    // Deposit any loot brought or thrown into the getaway van zone!
    for (const item of this.loot) {
      if (item.deposited || item.shattered) continue;
      if (this.isPointInVanZone(item.x, item.y)) {
        item.deposited = true;
        this.cashDeposited += item.spec.value;
        // Credit carrier(s)
        const creditIds =
          item.carrierIds.length > 0
            ? item.carrierIds
            : item.lastCarrierId
            ? [item.lastCarrierId]
            : [];
        if (creditIds.length > 0) {
          const share = Math.round(item.spec.value / creditIds.length);
          for (const cid of creditIds) {
            const th = this.thieves.find((t) => t.id === cid);
            if (th) {
              th.stats.cashDeposited += share;
              if (th.carryingLootId === item.id) th.carryingLootId = null;
            }
          }
        }
        item.carrierIds = [];
        this.sound.playCashRegister();
        this.vfx.spawnCashBurst(item.x, item.y, 18);
        this.vfx.addFloatingText(
          item.x,
          item.y - 14,
          `+$${item.spec.value.toLocaleString()}!`,
          '#4ade80'
        );
      }
    }

    // During Escape phase (or once all loot is gone), thieves diving/stepping into van extract!
    const allLootDone = this.loot.every((l) => l.deposited || l.shattered);
    if (this.phase === 'escape' || allLootDone) {
      for (const th of this.thieves) {
        if (th.extracted) continue;
        if (this.isPointInVanZone(th.x, th.y)) {
          th.extracted = true;
          th.stats.extracted = true;
          this.sound.playPickup(false);
          this.vfx.spawnCashBurst(th.x, th.y, 8);
          this.vfx.addFloatingText(th.x, th.y - 16, `${th.name} IN VAN!`, '#4ade80');
        }
      }
    }
  }

  private renderGameplay(): void {
    const ctx = this.vctx;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);

    const cam = this.vfx.getCameraOffset();
    ctx.save();
    ctx.translate(-cam.x, -cam.y);

    // 1. Floor tiles, terminals, fuse box, van zone
    this.map.renderFloor(ctx, this.time, this.phase);

    // 2. Persistent crime-scene decals & expanding floor sound ripples
    this.vfx.renderDecalsAndRipples(ctx);

    // 3. Laser tripwires (above floor, below characters)
    for (const laser of this.lasers) {
      laser.render(ctx, this.time);
    }

    // 4. Strict Y-Sorted 2.5D Render List (wall rows, props, loot, guards, thieves, getaway van!)
    interface Renderable {
      y: number;
      draw: () => void;
    }
    const drawList: Renderable[] = [];

    const startRow = Math.max(0, Math.floor(cam.y / TILE_SIZE) - 1);
    const endRow = Math.min(this.map.rows - 1, Math.ceil((cam.y + VIRTUAL_H) / TILE_SIZE) + 2);
    for (let ty = startRow; ty <= endRow; ty++) {
      const rowY = (ty + 1) * TILE_SIZE;
      drawList.push({
        y: rowY,
        draw: () => this.map.renderWallRow(ctx, ty, this.time),
      });
    }

    for (const p of this.props) {
      if (!p.consumed) {
        drawList.push({ y: p.y, draw: () => p.render(ctx, this.time) });
      }
    }

    for (const l of this.loot) {
      if (!l.deposited && !l.shattered) {
        drawList.push({ y: l.y + 1, draw: () => l.render(ctx, this.time) });
      }
    }

    for (const g of this.guards) {
      drawList.push({ y: g.y, draw: () => g.render(ctx, this.time) });
    }

    for (const th of this.thieves) {
      if (!th.extracted) {
        const carried = th.carryingLootId
          ? this.loot.find((l) => l.id === th.carryingLootId && !l.deposited && !l.shattered) ?? null
          : null;
        drawList.push({ y: th.y, draw: () => th.render(ctx, this.time, carried) });
      }
    }

    drawList.push({
      y: this.map.vanRect.y + this.map.vanRect.h,
      draw: () => this.map.renderGetawayVan(ctx, this.time, this.phase, this.cashDeposited),
    });

    drawList.sort((a, b) => a.y - b.y);
    for (let i = 0; i < drawList.length; i++) {
      drawList[i].draw();
    }

    // 5. Mounted CCTV camera hardware on top of walls
    for (const camObj of this.cameras) {
      camObj.render(ctx, this.time);
    }

    // 6. Bouncing pixel glass shards, fluttering cash, sparks & dust
    this.vfx.renderParticles(ctx);

    ctx.restore();

    // 7. SIGNATURE REAL-TIME 2D RAYCASTED LIGHTING & SHADOW PASS!
    const cones: LightCone[] = [];
    const halos: Array<{ x: number; y: number; r: number; color?: string }> = [];

    // Thief flashlights (aimed 360°)
    for (const th of this.thieves) {
      if (th.extracted) continue;
      cones.push({
        x: th.x,
        y: th.y - 4,
        angle: th.aimAngle,
        halfFov: 0.44,
        range: 122,
        color: 'rgba(255, 245, 210, 0.9)',
        tintColor: 'rgba(255, 244, 200, 0.14)',
      });
      halos.push({ x: th.x, y: th.y - 4, r: 28 });
    }

    // Guard flashlights (warm amber -> crimson-orange when chasing!)
    for (const g of this.guards) {
      if (g.state === 'stunned' || g.empTimer > 0) continue;
      if (g.role === 'roomba') {
        halos.push({
          x: g.x,
          y: g.y,
          r: 36,
          color: g.state === 'chase' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(56, 189, 248, 0.18)',
        });
      } else {
        const angry = g.state === 'chase' || g.state === 'windup';
        cones.push({
          x: g.x,
          y: g.y - 4,
          angle: g.facing,
          halfFov: g.visionHalfFov,
          range: g.visionRange,
          color: angry ? 'rgba(255, 110, 80, 0.9)' : 'rgba(255, 210, 120, 0.85)',
          tintColor: angry ? 'rgba(239, 68, 68, 0.28)' : 'rgba(251, 191, 36, 0.18)',
        });
      }
    }

    // Sweeping CCTV security cameras (mint green -> crimson on lock-on!)
    for (const c of this.cameras) {
      if (c.empTimer > 0) continue;
      cones.push({
        x: c.x,
        y: c.y,
        angle: c.angle,
        halfFov: c.halfFov,
        range: c.range,
        color: c.locked ? 'rgba(239, 68, 68, 0.9)' : 'rgba(52, 211, 153, 0.85)',
        tintColor: c.locked ? 'rgba(239, 68, 68, 0.34)' : 'rgba(52, 211, 153, 0.2)',
      });
    }

    // Laser bounce light glow
    for (const l of this.lasers) {
      if (!l.active) continue;
      halos.push({
        x: (l.ax + l.bx) * 0.5,
        y: (l.ay + l.by) * 0.5,
        r: 32,
        color: 'rgba(239, 68, 68, 0.2)',
      });
    }

    // Spinning Red Emergency Alarm Strobe Beacons casting REAL moving shadows behind pillars!
    if (this.alarmTripped) {
      for (let i = 0; i < this.map.beacons.length; i++) {
        const b = this.map.beacons[i];
        const spin = this.time * 4.2 + i * 2.1;
        cones.push({
          x: b.x,
          y: b.y,
          angle: spin,
          halfFov: 0.42,
          range: 138,
          color: 'rgba(239, 68, 68, 0.95)',
          tintColor: 'rgba(239, 68, 68, 0.32)',
        });
        cones.push({
          x: b.x,
          y: b.y,
          angle: spin + Math.PI,
          halfFov: 0.42,
          range: 138,
          color: 'rgba(239, 68, 68, 0.95)',
          tintColor: 'rgba(239, 68, 68, 0.32)',
        });
      }
    }

    // Getaway van extraction glow
    halos.push({
      x: this.map.vanRect.x + this.map.vanRect.w * 0.5,
      y: this.map.vanRect.y + 8,
      r: 76,
      color: this.phase === 'escape' ? 'rgba(74, 222, 128, 0.22)' : 'rgba(254, 240, 138, 0.12)',
    });

    this.vfx.renderLighting(
      ctx,
      cam.x,
      cam.y,
      this.map.ambientLight,
      this.powerOut,
      this.alarmTripped,
      this.time,
      cones,
      this.map.getOccluders(),
      halos
    );

    // 8. Floating crisp pixel popups above darkness!
    this.vfx.renderFloatingTexts(ctx, cam.x, cam.y);
  }

  private updateTitleDiorama(dt: number): void {
    this.dioramaTime += dt;
    const t = this.dioramaTime;

    // Choreograph two tiny procedural thieves sneaking around the Golden Pharaoh in the dark museum!
    const t1 = this.dioramaThieves[0];
    const t2 = this.dioramaThieves[1];
    if (t1) {
      const targetX = 285 + Math.cos(t * 0.65) * 68;
      const targetY = 186 + Math.sin(t * 0.65) * 34;
      t1.vx = (targetX - t1.x) * 3;
      t1.vy = (targetY - t1.y) * 3;
      t1.x += t1.vx * dt;
      t1.y += t1.vy * dt;
      t1.moveAngle = Math.atan2(t1.vy, t1.vx);
      t1.aimAngle = Math.atan2(188 - t1.y, 286 - t1.x);
      t1.stepDist += Math.hypot(t1.vx, t1.vy) * dt;
      t1.update(
        dt,
        {
          moveX: 0,
          moveY: 0,
          aimAngle: t1.aimAngle,
          grabHeld: false,
          grabJustPressed: false,
          grabJustReleased: false,
          diveJustPressed: false,
          shoveJustPressed: false,
          gadgetJustPressed: false,
          emoteJustPressed: null,
        },
        this.dioramaMap,
        null,
        { onGlassDiveSmash: () => {}, onFootstep: () => {}, onWetSlip: () => {} }
      );
    }

    if (t2) {
      const targetX = 290 + Math.cos(t * 0.55 + Math.PI) * 76;
      const targetY = 186 + Math.sin(t * 0.55 + Math.PI) * 38;
      t2.vx = (targetX - t2.x) * 2.8;
      t2.vy = (targetY - t2.y) * 2.8;
      t2.x += t2.vx * dt;
      t2.y += t2.vy * dt;
      t2.moveAngle = Math.atan2(t2.vy, t2.vx);
      t2.aimAngle = t2.moveAngle;
      t2.stepDist += Math.hypot(t2.vx, t2.vy) * dt;
      if (Math.floor(t) % 7 === 0 && !t2.activeEmote) {
        t2.triggerEmote(3);
      }
      t2.update(
        dt,
        {
          moveX: 0,
          moveY: 0,
          aimAngle: t2.aimAngle,
          grabHeld: false,
          grabJustPressed: false,
          grabJustReleased: false,
          diveJustPressed: false,
          shoveJustPressed: false,
          gadgetJustPressed: false,
          emoteJustPressed: null,
        },
        this.dioramaMap,
        null,
        { onGlassDiveSmash: () => {}, onFootstep: () => {}, onWetSlip: () => {} }
      );
    }

    for (const l of this.dioramaLasers) l.update(dt, t);
  }

  private renderTitleDiorama(): void {
    const ctx = this.vctx;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#080a0f';
    ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);

    // Frame the museum rotunda right-offset so left third has calm negative space for Title!
    const camX = Math.round(44 + Math.sin(this.dioramaTime * 0.25) * 12);
    const camY = Math.round(52 + Math.cos(this.dioramaTime * 0.2) * 8);

    ctx.save();
    ctx.translate(-camX, -camY);

    this.dioramaMap.renderFloor(ctx, this.dioramaTime, 'stealth');
    for (const l of this.dioramaLasers) l.render(ctx, this.dioramaTime);

    const drawList: Array<{ y: number; draw: () => void }> = [];
    for (let ty = 2; ty < 20; ty++) {
      drawList.push({
        y: (ty + 1) * TILE_SIZE,
        draw: () => this.dioramaMap.renderWallRow(ctx, ty, this.dioramaTime),
      });
    }
    for (const item of this.dioramaLoot) {
      drawList.push({ y: item.y, draw: () => item.render(ctx, this.dioramaTime) });
    }
    for (const th of this.dioramaThieves) {
      drawList.push({ y: th.y, draw: () => th.render(ctx, this.dioramaTime, null) });
    }
    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    ctx.restore();

    // Sweeping dramatic mint CCTV + crimson rotating strobe + thief flashlights with REAL shadows!
    const cones: LightCone[] = [
      {
        x: 288,
        y: 112,
        angle: Math.PI * 0.5 + Math.sin(this.dioramaTime * 0.9) * 0.95,
        halfFov: 0.42,
        range: 145,
        color: 'rgba(52, 211, 153, 0.9)',
        tintColor: 'rgba(52, 211, 153, 0.24)',
      },
      {
        x: 400,
        y: 120,
        angle: 2.3 + Math.sin(this.dioramaTime * 1.15) * 0.85,
        halfFov: 0.38,
        range: 145,
        color: 'rgba(239, 68, 68, 0.9)',
        tintColor: 'rgba(239, 68, 68, 0.26)',
      },
      ...this.dioramaThieves.map((th) => ({
        x: th.x,
        y: th.y - 4,
        angle: th.aimAngle,
        halfFov: 0.42,
        range: 105,
        color: 'rgba(255, 245, 200, 0.9)',
        tintColor: 'rgba(255, 240, 180, 0.16)',
      })),
    ];

    const halos = [
      { x: 288, y: 188, r: 44, color: 'rgba(250, 204, 21, 0.2)' }, // Golden Pharaoh spotlight!
    ];

    this.vfx.renderLighting(
      ctx,
      camX,
      camY,
      0.8,
      false,
      false,
      this.dioramaTime,
      cones,
      this.dioramaMap.getOccluders(),
      halos
    );
  }

  private emitHud(): void {
    const p1 = this.thieves[0];
    const p2 = this.config.mode === 'local_2p' ? this.thieves[1] : undefined;
    const p1Loot = p1?.carryingLootId
      ? this.loot.find((l) => l.id === p1.carryingLootId && !l.deposited && !l.shattered) ?? null
      : null;
    const p2Loot = p2?.carryingLootId
      ? this.loot.find((l) => l.id === p2.carryingLootId && !l.deposited && !l.shattered) ?? null
      : null;

    let cashCarried = 0;
    let depositedCount = 0;
    for (const l of this.loot) {
      if (l.deposited) depositedCount++;
      else if (!l.shattered && l.carrierIds.length > 0) cashCarried += l.spec.value;
    }

    const snap: HudSnapshot = {
      screen: this.screen,
      mapId: this.map.id,
      mapName: this.map.name,
      phase: this.phase,
      timeRemaining: Math.ceil(this.timeRemaining),
      alarmLevel: Math.round(this.alarmLevel),
      alarmTripped: this.alarmTripped,
      powerOut: this.powerOut,
      cashDeposited: this.cashDeposited,
      cashCarried,
      targetCash: this.map.targetCash,
      lootDepositedCount: depositedCount,
      lootTotalCount: this.loot.length,
      extractedCount: this.thieves.filter((t) => t.extracted).length,
      totalCrew: this.thieves.length,
      p1: {
        name: p1?.name ?? this.config.player1.name,
        suit: p1?.suit ?? this.config.player1.suit,
        gadget: p1?.gadget ?? this.config.player1.gadget,
        gadgetCooldown: p1 ? Number(p1.gadgetCooldown.toFixed(1)) : 0,
        gadgetMaxCooldown: p1 ? p1.maxGadgetCooldown : 5,
        stamina: p1 ? Math.round(p1.stamina) : 100,
        carryingName: p1Loot ? p1Loot.spec.name : null,
        carryingHeavy: Boolean(p1Loot?.isHeavy),
        carryingFragile: Boolean(p1Loot?.isFragile),
        carryingHelpers: p1Loot ? p1Loot.carrierIds.length : 0,
        throwCharge: p1 ? p1.throwCharge : 0,
        coffeeTimer: p1 ? Number(p1.coffeeTimer.toFixed(1)) : 0,
        stunned: Boolean(p1?.isStunned),
        tased: Boolean(p1?.isTased),
        extracted: Boolean(p1?.extracted),
        nearPrompt: p1?.nearPrompt ?? null,
      },
      p2: p2
        ? {
            name: p2.name,
            suit: p2.suit,
            gadget: p2.gadget,
            gadgetCooldown: Number(p2.gadgetCooldown.toFixed(1)),
            gadgetMaxCooldown: p2.maxGadgetCooldown,
            stamina: Math.round(p2.stamina),
            carryingName: p2Loot ? p2Loot.spec.name : null,
            extracted: p2.extracted,
          }
        : undefined,
      alertBanner: this.alertBanner,
      muted: this.sound.muted,
      scanlines: this.config.scanlines,
    };

    this.callbacks.onHudUpdate(snap);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.displayCanvas.removeEventListener('mousemove', this.onMouseMove);
    this.displayCanvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.displayCanvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('resize', this.handleResize);
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.sound.dispose();
    this.net.disconnect();
  }
}
