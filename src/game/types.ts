export interface Vec2 {
  x: number;
  y: number;
}

export interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface AABB {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type MapId = 'museum' | 'bank' | 'megacorp';
export type GameMode = 'solo_ai' | 'local_2p' | 'lan';
export type AppScreen = 'title' | 'playing' | 'paused' | 'gameover';
export type HeistPhase = 'stealth' | 'alarm' | 'escape';

export type SuitColorId = 'midnight' | 'crimson' | 'mint' | 'gold' | 'violet' | 'orange';
export type MaskStyleId = 'domino' | 'balaclava' | 'cat' | 'visor' | 'paperbag';
export type GadgetId = 'grapple' | 'emp' | 'banana' | 'crowbar';
export type EmoteId = 1 | 2 | 3 | 4;

export interface SuitPalette {
  id: SuitColorId;
  name: string;
  body: string;
  bodyDark: string;
  scarf: string;
  highlight: string;
}

export const SUIT_PALETTES: Record<SuitColorId, SuitPalette> = {
  midnight: {
    id: 'midnight',
    name: 'Midnight Blue',
    body: '#2563eb',
    bodyDark: '#172554',
    scarf: '#60a5fa',
    highlight: '#93c5fd',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson Velvet',
    body: '#dc2626',
    bodyDark: '#7f1d1d',
    scarf: '#fb7185',
    highlight: '#fca5a5',
  },
  mint: {
    id: 'mint',
    name: 'Neon Mint',
    body: '#10b981',
    bodyDark: '#064e3b',
    scarf: '#6ee7b7',
    highlight: '#a7f3d0',
  },
  gold: {
    id: 'gold',
    name: 'Gold Rush',
    body: '#d97706',
    bodyDark: '#78350f',
    scarf: '#fcd34d',
    highlight: '#fde68a',
  },
  violet: {
    id: 'violet',
    name: 'Phantom Violet',
    body: '#7c3aed',
    bodyDark: '#4c1d95',
    scarf: '#c4b5fd',
    highlight: '#ddd6fe',
  },
  orange: {
    id: 'orange',
    name: 'Burnt Orange',
    body: '#ea580c',
    bodyDark: '#7c2d12',
    scarf: '#fdba74',
    highlight: '#fed7aa',
  },
};

export interface MaskMeta {
  id: MaskStyleId;
  name: string;
  tagline: string;
}

export const MASK_CATALOG: MaskMeta[] = [
  { id: 'domino', name: 'Classic Domino', tagline: 'Timeless noir bandit eye mask' },
  { id: 'balaclava', name: 'Ski Balaclava', tagline: 'Full knit hood with wide peepholes' },
  { id: 'cat', name: 'Venetian Cat', tagline: 'Pointed ears & aristocratic smirk' },
  { id: 'visor', name: 'Cyber Visor', tagline: 'Glowing neon targeting lens' },
  { id: 'paperbag', name: 'Paper Bag', tagline: 'Budget disguise with marker eyes' },
];

export interface GadgetMeta {
  id: GadgetId;
  name: string;
  shortRole: string;
  cooldown: number;
  color: string;
}

export const GADGET_CATALOG: Record<GadgetId, GadgetMeta> = {
  grapple: {
    id: 'grapple',
    name: 'Grapple Yoink',
    shortRole: 'Yank loot or pals across lasers',
    cooldown: 5.5,
    color: '#f59e0b',
  },
  emp: {
    id: 'emp',
    name: 'EMP Jammer',
    shortRole: 'Disable cams, lasers & bots (5s)',
    cooldown: 9.0,
    color: '#38bdf8',
  },
  banana: {
    id: 'banana',
    name: 'Slick Banana',
    shortRole: 'Drop slip trap for guards or pals',
    cooldown: 4.5,
    color: '#facc15',
  },
  crowbar: {
    id: 'crowbar',
    name: 'Heavy Crowbar',
    shortRole: 'Silent door pry & guard mega-bonk',
    cooldown: 4.0,
    color: '#f87171',
  },
};

export const EMOTE_CATALOG: Record<EmoteId, { symbol: string; label: string; color: string }> = {
  1: { symbol: '☕', label: 'Break Time', color: '#d97706' },
  2: { symbol: '🚨', label: 'PANIC!', color: '#ef4444' },
  3: { symbol: '💰', label: 'Greedy', color: '#facc15' },
  4: { symbol: '😂', label: 'Laugh', color: '#34d399' },
};

export interface PlayerCustomization {
  name: string;
  suit: SuitColorId;
  mask: MaskStyleId;
  gadget: GadgetId;
}

export interface HeistConfig {
  mapId: MapId;
  mode: GameMode;
  botCount: number; // 0-3
  player1: PlayerCustomization;
  player2: PlayerCustomization;
  scanlines: boolean;
}

export enum TileType {
  FLOOR_MARBLE = 0,
  FLOOR_VAULT = 1,
  FLOOR_CARPET = 2,
  FLOOR_TILE = 3,
  FLOOR_STREET = 4,
  FLOOR_WET = 5,
  WALL_SOLID = 6,
  WALL_PILLAR = 7,
  GLASS_WALL = 8,
  GLASS_BROKEN = 9,
  SECURITY_DOOR_CLOSED = 10,
  SECURITY_DOOR_OPEN = 11,
  VAN_ZONE = 12,
  TERMINAL = 13,
  FUSE_BOX = 14,
  SPAWN_DOOR = 15,
}

export type LootTier = 'light' | 'fragile' | 'heavy';

export type LootKind =
  | 'gold_bar'
  | 'emerald'
  | 'cash_bundle'
  | 'secret_drive'
  | 'ceo_trophy'
  | 'ming_vase'
  | 'faberge_egg'
  | 'neon_sculpture'
  | 'pharaoh_statue'
  | 'server_rack'
  | 'diamond_safe';

export interface LootSpec {
  kind: LootKind;
  name: string;
  tier: LootTier;
  value: number;
  radius: number;
  maxDurability: number;
  primaryColor: string;
  accentColor: string;
}

export const LOOT_CATALOG: Record<LootKind, LootSpec> = {
  gold_bar: {
    kind: 'gold_bar',
    name: 'Gold Bullion',
    tier: 'light',
    value: 900,
    radius: 6,
    maxDurability: 99,
    primaryColor: '#f5b82e',
    accentColor: '#fef08a',
  },
  emerald: {
    kind: 'emerald',
    name: 'Emerald Cut',
    tier: 'light',
    value: 1400,
    radius: 5.5,
    maxDurability: 99,
    primaryColor: '#10b981',
    accentColor: '#a7f3d0',
  },
  cash_bundle: {
    kind: 'cash_bundle',
    name: 'Cash Stack',
    tier: 'light',
    value: 650,
    radius: 6,
    maxDurability: 99,
    primaryColor: '#22c55e',
    accentColor: '#dcfce7',
  },
  secret_drive: {
    kind: 'secret_drive',
    name: 'Secret Drive',
    tier: 'light',
    value: 1250,
    radius: 5.5,
    maxDurability: 99,
    primaryColor: '#38bdf8',
    accentColor: '#e0f2fe',
  },
  ceo_trophy: {
    kind: 'ceo_trophy',
    name: 'CEO Trophy',
    tier: 'light',
    value: 1800,
    radius: 6.5,
    maxDurability: 99,
    primaryColor: '#eab308',
    accentColor: '#fef9c3',
  },
  ming_vase: {
    kind: 'ming_vase',
    name: 'Ming Vase',
    tier: 'fragile',
    value: 3000,
    radius: 7,
    maxDurability: 2,
    primaryColor: '#e2e8f0',
    accentColor: '#2563eb',
  },
  faberge_egg: {
    kind: 'faberge_egg',
    name: 'Crystal Egg',
    tier: 'fragile',
    value: 3800,
    radius: 6.5,
    maxDurability: 2,
    primaryColor: '#f472b6',
    accentColor: '#fde047',
  },
  neon_sculpture: {
    kind: 'neon_sculpture',
    name: 'Neon Bust',
    tier: 'fragile',
    value: 2600,
    radius: 7,
    maxDurability: 2,
    primaryColor: '#22d3ee',
    accentColor: '#f43f5e',
  },
  pharaoh_statue: {
    kind: 'pharaoh_statue',
    name: 'Golden Pharaoh',
    tier: 'heavy',
    value: 8500,
    radius: 12,
    maxDurability: 99,
    primaryColor: '#eab308',
    accentColor: '#38bdf8',
  },
  server_rack: {
    kind: 'server_rack',
    name: 'AI Server Rack',
    tier: 'heavy',
    value: 9200,
    radius: 12.5,
    maxDurability: 99,
    primaryColor: '#334155',
    accentColor: '#22d3ee',
  },
  diamond_safe: {
    kind: 'diamond_safe',
    name: 'Diamond Safe',
    tier: 'heavy',
    value: 10000,
    radius: 12.5,
    maxDurability: 99,
    primaryColor: '#64748b',
    accentColor: '#7dd3fc',
  },
};

export interface ThiefStats {
  id: string;
  name: string;
  suit: SuitColorId;
  mask: MaskStyleId;
  isBot: boolean;
  cashDeposited: number;
  fragileBroken: number;
  alarmsTriggered: number;
  teammatesShoved: number;
  guardsBonked: number;
  taserTime: number;
  extracted: boolean;
  busted: boolean;
}

export interface ComedyAward {
  id: string;
  title: string;
  winnerName: string;
  winnerSuit: SuitColorId;
  statText: string;
  quip: string;
}

export type HeistRank = 'S+' | 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export interface HeistSummary {
  mapId: MapId;
  mapName: string;
  totalCash: number;
  targetCash: number;
  rank: HeistRank;
  headline: string;
  subheadline: string;
  editionDate: string;
  vasesShattered: number;
  glassShattered: number;
  alarmsTripped: number;
  guardsKnockedOut: number;
  extractedCount: number;
  totalCrew: number;
  durationSeconds: number;
  stealthCleared: boolean;
  crewStats: ThiefStats[];
  awards: ComedyAward[];
}

export interface LeaderboardEntry {
  id: string;
  date: string;
  mapId: MapId;
  mapName: string;
  leadName: string;
  totalCash: number;
  rank: HeistRank;
  stealthCleared: boolean;
}

export interface HudSnapshot {
  screen: AppScreen;
  mapId: MapId;
  mapName: string;
  phase: HeistPhase;
  timeRemaining: number;
  alarmLevel: number; // 0..100
  alarmTripped: boolean;
  powerOut: boolean;
  cashDeposited: number;
  cashCarried: number;
  targetCash: number;
  lootDepositedCount: number;
  lootTotalCount: number;
  extractedCount: number;
  totalCrew: number;
  p1: {
    name: string;
    suit: SuitColorId;
    gadget: GadgetId;
    gadgetCooldown: number;
    gadgetMaxCooldown: number;
    stamina: number;
    carryingName: string | null;
    carryingHeavy: boolean;
    carryingFragile: boolean;
    carryingHelpers: number;
    throwCharge: number;
    coffeeTimer: number;
    stunned: boolean;
    tased: boolean;
    extracted: boolean;
    nearPrompt: string | null;
  };
  p2?: {
    name: string;
    suit: SuitColorId;
    gadget: GadgetId;
    gadgetCooldown: number;
    gadgetMaxCooldown: number;
    stamina: number;
    carryingName: string | null;
    extracted: boolean;
  };
  alertBanner: string | null;
  muted: boolean;
  scanlines: boolean;
}

// LAN WebSocket Packet Schemas
export type LanPacket =
  | {
      type: 'JOIN';
      playerId: string;
      profile: PlayerCustomization;
      roomCode?: string;
    }
  | {
      type: 'LOBBY_UPDATE';
      mapId: MapId;
      players: Array<{
        playerId: string;
        profile: PlayerCustomization;
        ready: boolean;
      }>;
    }
  | {
      type: 'INPUT';
      playerId: string;
      seq: number;
      moveX: number;
      moveY: number;
      aimAngle: number;
      grabHeld: boolean;
      divePressed: boolean;
      shovePressed: boolean;
      gadgetPressed: boolean;
    }
  | {
      type: 'STATE_SNAPSHOT';
      tick: number;
      phase: HeistPhase;
      timeRemaining: number;
      alarmLevel: number;
      cashDeposited: number;
      thieves: Array<{
        id: string;
        x: number;
        y: number;
        vx: number;
        vy: number;
        aimAngle: number;
        state: string;
      }>;
    }
  | {
      type: 'EMOTE';
      playerId: string;
      emote: EmoteId;
    }
  | {
      type: 'HEIST_END';
      summary: HeistSummary;
    };

export interface InputState {
  moveX: number;
  moveY: number;
  aimAngle: number;
  grabHeld: boolean;
  grabJustPressed: boolean;
  grabJustReleased: boolean;
  diveJustPressed: boolean;
  shoveJustPressed: boolean;
  gadgetJustPressed: boolean;
  emoteJustPressed: EmoteId | null;
}
