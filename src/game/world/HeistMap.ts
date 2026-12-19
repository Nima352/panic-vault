import { AABB, LootKind, MapId, Segment, TileType, Vec2 } from '../types';

export const TILE_SIZE = 16;
export const WALL_FACE_H = 10;

export interface MapTerminal {
  id: string;
  tx: number;
  ty: number;
  x: number;
  y: number;
  label: string;
  targetGroup: string; // disables lasers or opens doors sharing this group
  hackProgress: number; // 0..1
  hacked: boolean;
  syncGroup?: string; // if set, needs all terminals in syncGroup or double-speed
}

export interface MapFuseBox {
  tx: number;
  ty: number;
  x: number;
  y: number;
  intact: boolean;
}

export interface MapDoor {
  id: string;
  tx: number;
  ty: number;
  group: string;
  locked: boolean;
  open: boolean;
}

export interface LaserDef {
  id: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  group: string;
  pulsePeriod?: number; // optional periodic cycle
}

export interface CameraDef {
  id: string;
  x: number;
  y: number;
  baseAngle: number;
  sweepArc: number;
  sweepSpeed: number;
  range: number;
}

export interface GuardSpawnDef {
  id: string;
  role: 'patrol' | 'roomba';
  waypoints: Vec2[];
}

export interface PropSpawnDef {
  kind: 'chair' | 'velvet_rope' | 'plant' | 'coffee' | 'banana';
  x: number;
  y: number;
}

export interface LootSpawnDef {
  kind: LootKind;
  x: number;
  y: number;
}

export interface MapMetadata {
  id: MapId;
  name: string;
  subtitle: string;
  difficulty: string;
  targetCash: number;
  accentColor: string;
}

export const MAP_CATALOG: MapMetadata[] = [
  {
    id: 'museum',
    name: 'The Grand Noir Museum',
    subtitle: 'Marble halls, crystal vases, laser corridors & the Golden Pharaoh',
    difficulty: 'Classic',
    targetCash: 16000,
    accentColor: '#f5b82e',
  },
  {
    id: 'bank',
    name: 'Vault 404',
    subtitle: 'Midnight bank, dual-terminal vault door, fuse box blackout & Diamond Safe',
    difficulty: 'High Security',
    targetCash: 19000,
    accentColor: '#38bdf8',
  },
  {
    id: 'megacorp',
    name: 'MegaCorp Tech HQ',
    subtitle: 'Office cubicles, espresso bar, wet floors, GPU Server Racks & Taser-Roombas',
    difficulty: 'Pure Chaos',
    targetCash: 20000,
    accentColor: '#34d399',
  },
];

interface RawMapBlueprint {
  id: MapId;
  name: string;
  targetCash: number;
  defaultFloor: TileType;
  wallTopColor: string;
  wallFaceColor: string;
  wallTrimColor: string;
  ambientLight: number; // 0..1 darkness alpha
  grid: string[]; // 36 cols x 24 rows
  terminals: Array<{ tx: number; ty: number; label: string; targetGroup: string; syncGroup?: string }>;
  doors: Array<{ tx: number; ty: number; group: string }>;
  lasers: Array<{ tx1: number; ty1: number; tx2: number; ty2: number; group: string; pulsePeriod?: number }>;
  cameras: Array<{ tx: number; ty: number; baseAngle: number; sweepArc: number; sweepSpeed: number; range: number }>;
  guards: Array<{ role: 'patrol' | 'roomba'; waypoints: Array<[number, number]> }>;
  loot: Array<{ kind: LootKind; tx: number; ty: number }>;
  props: Array<{ kind: PropSpawnDef['kind']; tx: number; ty: number }>;
  beacons: Array<[number, number]>;
  reinforcementDoors: Array<[number, number]>;
  thiefSpawns: Array<[number, number]>;
  vanTileRect: { tx: number; ty: number; tw: number; th: number };
}

/**
 * Tile Legend for ASCII blueprints:
 * '#' = solid wall
 * 'P' = marble/steel pillar
 * 'G' = shatterable glass wall / display case
 * 'D' = lockable security door
 * 'T' = hackable terminal (placed on floor)
 * 'F' = power fuse box
 * 'W' = slippery wet floor
 * '.' = default room floor
 * 'v' = vault steel grating floor
 * 'c' = corporate carpet floor
 * 't' = corridor tile floor
 * 'S' = asphalt getaway street
 * 'V' = getaway van extraction zone
 */
const BLUEPRINTS: Record<MapId, RawMapBlueprint> = {
  museum: {
    id: 'museum',
    name: 'The Grand Noir Museum',
    targetCash: 16000,
    defaultFloor: TileType.FLOOR_MARBLE,
    wallTopColor: '#292d3b',
    wallFaceColor: '#1b1e29',
    wallTrimColor: '#4c516b',
    ambientLight: 0.72,
    grid: [
      '####################################',
      '#....#........#......#.............#',
      '#....#..P..P..#..G...#..P......P...#',
      '#....D........#..G...D.............#',
      '#....#........#..G...#.............#',
      '#....####GG####......######DD#######',
      '#..T.........................T.....#',
      '#..................................#',
      '####..P..GG....G..G....GG..P....####',
      '#........G..............G..........#',
      '#..G.....G.....P..P.....G.....G....#',
      '#..G..........................G....#',
      '#..G.....G..............G.....G....#',
      '#........G...W..........G..........#',
      '####..P..GG....G..G....GG..P....####',
      '#tttttttttttttttttttttttttttttttttt#',
      '#ttttttttttttt....ttttttttttttttttt#',
      '#tttt..P..tttt....tttt..P..tttttttt#',
      '##########....####....##############',
      'SSSSSSSSSS............SSSSSSSSSSSSSS',
      'SSSSSSSSSS..VVVVVVVV..SSSSSSSSSSSSSS',
      'SSSSSSSSSS..VVVVVVVV..SSSSSSSSSSSSSS',
      'SSSSSSSSSS............SSSSSSSSSSSSSS',
      'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
    ],
    terminals: [
      { tx: 3, ty: 6, label: 'West Lasers', targetGroup: 'west_lasers' },
      { tx: 29, ty: 6, label: 'East Vault Door', targetGroup: 'east_door' },
    ],
    doors: [
      { tx: 5, ty: 3, group: 'west_door' },
      { tx: 21, ty: 3, group: 'east_door' },
      { tx: 27, ty: 5, group: 'east_door' },
      { tx: 28, ty: 5, group: 'east_door' },
    ],
    lasers: [
      { tx1: 11, ty1: 8, tx2: 14, ty2: 8, group: 'west_lasers' },
      { tx1: 19, ty1: 8, tx2: 22, ty2: 8, group: 'west_lasers' },
      { tx1: 14, ty1: 14, tx2: 20, ty2: 14, group: 'west_lasers', pulsePeriod: 4.2 },
    ],
    cameras: [
      { tx: 2, ty: 1, baseAngle: 0.7, sweepArc: 0.7, sweepSpeed: 0.75, range: 112 },
      { tx: 33, ty: 1, baseAngle: 2.35, sweepArc: 0.75, sweepSpeed: 0.85, range: 118 },
      { tx: 17, ty: 15, baseAngle: -1.57, sweepArc: 0.9, sweepSpeed: 0.7, range: 100 },
    ],
    guards: [
      {
        role: 'patrol',
        waypoints: [
          [8, 7],
          [26, 7],
          [26, 15],
          [8, 15],
        ],
      },
      {
        role: 'patrol',
        waypoints: [
          [7, 3],
          [13, 3],
          [13, 7],
          [7, 7],
        ],
      },
      {
        role: 'patrol',
        waypoints: [
          [24, 3],
          [32, 3],
          [32, 12],
          [26, 12],
        ],
      },
    ],
    loot: [
      // Heavy centerpiece: Golden Pharaoh in central rotunda!
      { kind: 'pharaoh_statue', tx: 17.5, ty: 11.5 },
      // Fragile museum relics
      { kind: 'ming_vase', tx: 10, ty: 2.5 },
      { kind: 'faberge_egg', tx: 28, ty: 2.5 },
      { kind: 'ming_vase', tx: 4.5, ty: 11 },
      { kind: 'neon_sculpture', tx: 31.5, ty: 11 },
      // Light throwables
      { kind: 'emerald', tx: 2.5, ty: 2.5 },
      { kind: 'gold_bar', tx: 18, ty: 2.5 },
      { kind: 'emerald', tx: 19, ty: 3.5 },
      { kind: 'cash_bundle', tx: 11.5, ty: 12 },
      { kind: 'cash_bundle', tx: 22.5, ty: 12 },
      { kind: 'gold_bar', tx: 32, ty: 16.5 },
    ],
    props: [
      { kind: 'velvet_rope', tx: 14, ty: 11 },
      { kind: 'velvet_rope', tx: 21, ty: 11 },
      { kind: 'velvet_rope', tx: 14, ty: 12.5 },
      { kind: 'velvet_rope', tx: 21, ty: 12.5 },
      { kind: 'plant', tx: 6, ty: 16 },
      { kind: 'plant', tx: 29, ty: 16 },
      { kind: 'plant', tx: 12, ty: 6.5 },
      { kind: 'coffee', tx: 3.5, ty: 16.5 },
      { kind: 'chair', tx: 2.5, ty: 4 },
    ],
    beacons: [
      [10, 6],
      [25, 6],
      [17, 15],
    ],
    reinforcementDoors: [
      [1, 16],
      [34, 16],
    ],
    thiefSpawns: [
      [13, 19.3],
      [15, 19.3],
      [19, 19.3],
      [21, 19.3],
    ],
    vanTileRect: { tx: 12, ty: 20, tw: 8, th: 2 },
  },

  bank: {
    id: 'bank',
    name: 'Vault 404',
    targetCash: 19000,
    defaultFloor: TileType.FLOOR_TILE,
    wallTopColor: '#243040',
    wallFaceColor: '#151e29',
    wallTrimColor: '#48607a',
    ambientLight: 0.76,
    grid: [
      '####################################',
      '#vvvvvvvvvv#vvvvvvvvvvvv#vvvvvvvvvv#',
      '#vvvvvvvvvv#vvvPvvvvPvvv#vvvvvvvvvv#',
      '#vvvvvvvvvvDvvvvvvvvvvvvDvvvvvvvvvv#',
      '#vvvvvvvvvv#vvvvvvvvvvvv#vvvvvvvvvv#',
      '#####DD#########DDDD#########DD#####',
      '#..T....P....................P..T..#',
      '#..................................#',
      '#..GGGG..#..P..........P..#..GGGG..#',
      '#..G..G..#................#..G..G..#',
      '#..G..G..D......WWWW......D..G..G..#',
      '#........#................#........#',
      '#####..#####..P......P..#####..#####',
      '#F................................#',
      '#.....P......................P.....#',
      '#tttttttttttttttttttttttttttttttttt#',
      '#tttttttttttt..........tttttttttttt#',
      '#tttt..P..ttt..........ttt..P..tttt#',
      '###########..............###########',
      'SSSSSSSSSSS..............SSSSSSSSSSS',
      'SSSSSSSSSSS..VVVVVVVV....SSSSSSSSSSS',
      'SSSSSSSSSSS..VVVVVVVV....SSSSSSSSSSS',
      'SSSSSSSSSSS..............SSSSSSSSSSS',
      'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
    ],
    terminals: [
      { tx: 3, ty: 6, label: 'Vault Lock A', targetGroup: 'main_vault', syncGroup: 'vault_sync' },
      { tx: 32, ty: 6, label: 'Vault Lock B', targetGroup: 'main_vault', syncGroup: 'vault_sync' },
    ],
    doors: [
      { tx: 11, ty: 3, group: 'main_vault' },
      { tx: 24, ty: 3, group: 'main_vault' },
      { tx: 16, ty: 5, group: 'main_vault' },
      { tx: 17, ty: 5, group: 'main_vault' },
      { tx: 18, ty: 5, group: 'main_vault' },
      { tx: 19, ty: 5, group: 'main_vault' },
      { tx: 5, ty: 5, group: 'side_vault' },
      { tx: 6, ty: 5, group: 'side_vault' },
      { tx: 29, ty: 5, group: 'side_vault' },
      { tx: 30, ty: 5, group: 'side_vault' },
      { tx: 9, ty: 10, group: 'teller_doors' },
      { tx: 26, ty: 10, group: 'teller_doors' },
    ],
    lasers: [
      { tx1: 12, ty1: 7, tx2: 23, ty2: 7, group: 'main_vault', pulsePeriod: 3.8 },
      { tx1: 5, ty1: 12, tx2: 7, ty2: 12, group: 'side_vault' },
      { tx1: 29, ty1: 12, tx2: 31, ty2: 12, group: 'side_vault' },
    ],
    cameras: [
      { tx: 11, ty: 6, baseAngle: 1.57, sweepArc: 0.85, sweepSpeed: 0.9, range: 115 },
      { tx: 24, ty: 6, baseAngle: 1.57, sweepArc: 0.85, sweepSpeed: 0.85, range: 115 },
      { tx: 17, ty: 14, baseAngle: -1.57, sweepArc: 1.0, sweepSpeed: 0.75, range: 105 },
    ],
    guards: [
      {
        role: 'patrol',
        waypoints: [
          [7, 7],
          [28, 7],
          [28, 15],
          [7, 15],
        ],
      },
      {
        role: 'patrol',
        waypoints: [
          [12, 10],
          [23, 10],
          [23, 14],
          [12, 14],
        ],
      },
      {
        role: 'roomba',
        waypoints: [
          [3, 15],
          [32, 15],
        ],
      },
    ],
    loot: [
      // Heavy Diamond Safe in central vault
      { kind: 'diamond_safe', tx: 17.5, ty: 3 },
      // Gold bar stacks in side vaults
      { kind: 'gold_bar', tx: 3.5, ty: 2.5 },
      { kind: 'gold_bar', tx: 5.5, ty: 2.5 },
      { kind: 'gold_bar', tx: 7.5, ty: 2.5 },
      { kind: 'gold_bar', tx: 28, ty: 2.5 },
      { kind: 'gold_bar', tx: 30, ty: 2.5 },
      { kind: 'emerald', tx: 32, ty: 2.5 },
      // Teller booths
      { kind: 'cash_bundle', tx: 4.5, ty: 9.5 },
      { kind: 'cash_bundle', tx: 31, ty: 9.5 },
      { kind: 'faberge_egg', tx: 17.5, ty: 1.8 },
      { kind: 'secret_drive', tx: 14, ty: 3.5 },
    ],
    props: [
      { kind: 'chair', tx: 5, ty: 10.5 },
      { kind: 'chair', tx: 31, ty: 10.5 },
      { kind: 'coffee', tx: 2.5, ty: 14 },
      { kind: 'plant', tx: 11, ty: 16 },
      { kind: 'plant', tx: 24, ty: 16 },
      { kind: 'velvet_rope', tx: 15, ty: 15 },
      { kind: 'velvet_rope', tx: 20, ty: 15 },
    ],
    beacons: [
      [17, 6],
      [6, 14],
      [29, 14],
    ],
    reinforcementDoors: [
      [1, 15],
      [34, 15],
    ],
    thiefSpawns: [
      [13, 19.2],
      [15, 19.2],
      [19, 19.2],
      [21, 19.2],
    ],
    vanTileRect: { tx: 13, ty: 20, tw: 8, th: 2 },
  },

  megacorp: {
    id: 'megacorp',
    name: 'MegaCorp Tech HQ',
    targetCash: 20000,
    defaultFloor: TileType.FLOOR_CARPET,
    wallTopColor: '#263238',
    wallFaceColor: '#162026',
    wallTrimColor: '#3f5966',
    ambientLight: 0.68,
    grid: [
      '####################################',
      '#vvvvvvvvvv#cccccccccccc#tttttttttt#',
      '#vvvvvvvvvv#ccccPccPcccc#ttGccccGtt#',
      '#vvvvvvvvvvDccccccccccccDttGccccGtt#',
      '#vvvvvvvvvv#cccccccccccc#tttttttttt#',
      '####DD######cccGGGGGGccc######DD####',
      '#..T........cccccccccccc........T..#',
      '#cccc..P....cccccccccccc....P..cccc#',
      '#cccc..#ccc..#cccccccc#..ccc#..cccc#',
      '#cccc..#ccc..#cccccccc#..ccc#..cccc#',
      '#cccc........ccccWWcccc........cccc#',
      '#cccc..#ccc..#cccccccc#..ccc#..cccc#',
      '#cccc..#ccc..#cccccccc#..ccc#..cccc#',
      '#F..tttttttttWWWW..WWWWttttttttt...#',
      '#tttttttttttttttttttttttttttttttttt#',
      '#tttt..P..tttttttttttttttt..P..tttt#',
      '#tttttttttttt..........tttttttttttt#',
      '#tttttttttttt..........tttttttttttt#',
      '###########..............###########',
      'SSSSSSSSSSS..............SSSSSSSSSSS',
      'SSSSSSSSSSS..VVVVVVVV....SSSSSSSSSSS',
      'SSSSSSSSSSS..VVVVVVVV....SSSSSSSSSSS',
      'SSSSSSSSSSS..............SSSSSSSSSSS',
      'SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSS',
    ],
    terminals: [
      { tx: 3, ty: 6, label: 'Server Lasers', targetGroup: 'server_lasers' },
      { tx: 32, ty: 6, label: 'CEO Suite', targetGroup: 'ceo_suite' },
    ],
    doors: [
      { tx: 11, ty: 3, group: 'server_lasers' },
      { tx: 4, ty: 5, group: 'server_lasers' },
      { tx: 5, ty: 5, group: 'server_lasers' },
      { tx: 24, ty: 3, group: 'ceo_suite' },
      { tx: 30, ty: 5, group: 'ceo_suite' },
      { tx: 31, ty: 5, group: 'ceo_suite' },
    ],
    lasers: [
      { tx1: 12, ty1: 6, tx2: 23, ty2: 6, group: 'server_lasers', pulsePeriod: 4.0 },
      { tx1: 27, ty1: 4, tx2: 33, ty2: 4, group: 'ceo_suite' },
    ],
    cameras: [
      { tx: 17, ty: 1, baseAngle: 1.57, sweepArc: 0.9, sweepSpeed: 0.85, range: 110 },
      { tx: 33, ty: 1, baseAngle: 2.3, sweepArc: 0.7, sweepSpeed: 0.8, range: 105 },
      { tx: 2, ty: 14, baseAngle: 0.0, sweepArc: 0.6, sweepSpeed: 0.7, range: 115 },
    ],
    guards: [
      {
        role: 'patrol',
        waypoints: [
          [7, 7],
          [28, 7],
          [28, 14],
          [7, 14],
        ],
      },
      {
        role: 'roomba',
        waypoints: [
          [5, 10],
          [30, 10],
        ],
      },
      {
        role: 'roomba',
        waypoints: [
          [14, 7],
          [14, 15],
          [22, 15],
          [22, 7],
        ],
      },
    ],
    loot: [
      // Heavy GPU AI Server Racks!
      { kind: 'server_rack', tx: 5.5, ty: 2.8 },
      { kind: 'server_rack', tx: 17.5, ty: 3.0 },
      // CEO's Trophy & Fragile Sculptures
      { kind: 'ceo_trophy', tx: 30, ty: 2.8 },
      { kind: 'neon_sculpture', tx: 17.5, ty: 9.5 },
      { kind: 'faberge_egg', tx: 28, ty: 11.5 },
      // Secret Drives & Cash
      { kind: 'secret_drive', tx: 9.5, ty: 9 },
      { kind: 'secret_drive', tx: 26.5, ty: 9 },
      { kind: 'secret_drive', tx: 3.5, ty: 9 },
      { kind: 'cash_bundle', tx: 9.5, ty: 12 },
      { kind: 'cash_bundle', tx: 32, ty: 12 },
    ],
    props: [
      // Office rolling chairs everywhere!
      { kind: 'chair', tx: 9, ty: 8.5 },
      { kind: 'chair', tx: 9, ty: 11.5 },
      { kind: 'chair', tx: 26, ty: 8.5 },
      { kind: 'chair', tx: 26, ty: 11.5 },
      { kind: 'chair', tx: 16, ty: 11 },
      { kind: 'chair', tx: 19, ty: 11 },
      // Espresso coffee bar!
      { kind: 'coffee', tx: 3, ty: 14.5 },
      { kind: 'coffee', tx: 4.5, ty: 14.5 },
      { kind: 'coffee', tx: 31, ty: 14.5 },
      { kind: 'plant', tx: 12, ty: 15.5 },
      { kind: 'plant', tx: 23, ty: 15.5 },
      { kind: 'banana', tx: 18, ty: 14.2 },
    ],
    beacons: [
      [11, 7],
      [24, 7],
      [17, 14],
    ],
    reinforcementDoors: [
      [1, 14],
      [34, 14],
    ],
    thiefSpawns: [
      [13, 19.2],
      [15, 19.2],
      [19, 19.2],
      [21, 19.2],
    ],
    vanTileRect: { tx: 13, ty: 20, tw: 8, th: 2 },
  },
};

export class HeistMap {
  public readonly id: MapId;
  public readonly name: string;
  public readonly targetCash: number;
  public readonly cols: number;
  public readonly rows: number;
  public readonly width: number;
  public readonly height: number;
  public readonly tiles: TileType[];
  public readonly wallTopColor: string;
  public readonly wallFaceColor: string;
  public readonly wallTrimColor: string;
  public readonly ambientLight: number;

  public terminals: MapTerminal[] = [];
  public doors: MapDoor[] = [];
  public fuseBox: MapFuseBox | null = null;
  public laserDefs: LaserDef[] = [];
  public cameraDefs: CameraDef[] = [];
  public guardSpawns: GuardSpawnDef[] = [];
  public lootSpawns: LootSpawnDef[] = [];
  public propSpawns: PropSpawnDef[] = [];
  public beacons: Vec2[] = [];
  public reinforcementDoors: Vec2[] = [];
  public thiefSpawns: Vec2[] = [];
  public vanRect: AABB;
  public vanExtractionZone: AABB;

  public occluders: Segment[] = [];
  public occludersDirty = true;

  // Pre-rendered static floor canvas for blazing-fast 60 FPS draw
  private floorCanvas: HTMLCanvasElement | null = null;
  private floorDirty = true;

  constructor(mapId: MapId) {
    const bp = BLUEPRINTS[mapId];
    this.id = bp.id;
    this.name = bp.name;
    this.targetCash = bp.targetCash;
    this.wallTopColor = bp.wallTopColor;
    this.wallFaceColor = bp.wallFaceColor;
    this.wallTrimColor = bp.wallTrimColor;
    this.ambientLight = bp.ambientLight;

    this.rows = bp.grid.length;
    this.cols = bp.grid[0].length;
    this.width = this.cols * TILE_SIZE;
    this.height = this.rows * TILE_SIZE;
    this.tiles = new Array(this.cols * this.rows).fill(bp.defaultFloor);

    for (let y = 0; y < this.rows; y++) {
      const row = bp.grid[y];
      for (let x = 0; x < this.cols; x++) {
        const ch = row[x] || '#';
        let t = bp.defaultFloor;
        switch (ch) {
          case '#':
            t = TileType.WALL_SOLID;
            break;
          case 'P':
            t = TileType.WALL_PILLAR;
            break;
          case 'G':
            t = TileType.GLASS_WALL;
            break;
          case 'D':
            t = TileType.SECURITY_DOOR_CLOSED;
            break;
          case 'T':
            t = TileType.TERMINAL;
            break;
          case 'F':
            t = TileType.FUSE_BOX;
            this.fuseBox = {
              tx: x,
              ty: y,
              x: (x + 0.5) * TILE_SIZE,
              y: (y + 0.5) * TILE_SIZE,
              intact: true,
            };
            break;
          case 'W':
            t = TileType.FLOOR_WET;
            break;
          case 'v':
            t = TileType.FLOOR_VAULT;
            break;
          case 'c':
            t = TileType.FLOOR_CARPET;
            break;
          case 't':
            t = TileType.FLOOR_TILE;
            break;
          case 'S':
            t = TileType.FLOOR_STREET;
            break;
          case 'V':
            t = TileType.VAN_ZONE;
            break;
          default:
            t = bp.defaultFloor;
        }
        this.tiles[y * this.cols + x] = t;
      }
    }

    this.terminals = bp.terminals.map((t, idx) => ({
      id: `term_${idx}`,
      tx: t.tx,
      ty: t.ty,
      x: (t.tx + 0.5) * TILE_SIZE,
      y: (t.ty + 0.5) * TILE_SIZE,
      label: t.label,
      targetGroup: t.targetGroup,
      hackProgress: 0,
      hacked: false,
      syncGroup: t.syncGroup,
    }));

    this.doors = bp.doors.map((d, idx) => ({
      id: `door_${idx}`,
      tx: d.tx,
      ty: d.ty,
      group: d.group,
      locked: true,
      open: false,
    }));

    this.laserDefs = bp.lasers.map((l, idx) => ({
      id: `laser_${idx}`,
      ax: (l.tx1 + 0.5) * TILE_SIZE,
      ay: (l.ty1 + 0.5) * TILE_SIZE,
      bx: (l.tx2 + 0.5) * TILE_SIZE,
      by: (l.ty2 + 0.5) * TILE_SIZE,
      group: l.group,
      pulsePeriod: l.pulsePeriod,
    }));

    this.cameraDefs = bp.cameras.map((c, idx) => ({
      id: `cam_${idx}`,
      x: (c.tx + 0.5) * TILE_SIZE,
      y: (c.ty + 0.5) * TILE_SIZE,
      baseAngle: c.baseAngle,
      sweepArc: c.sweepArc,
      sweepSpeed: c.sweepSpeed,
      range: c.range,
    }));

    this.guardSpawns = bp.guards.map((g, idx) => ({
      id: `guard_${idx}`,
      role: g.role,
      waypoints: g.waypoints.map(([wx, wy]) => ({
        x: (wx + 0.5) * TILE_SIZE,
        y: (wy + 0.5) * TILE_SIZE,
      })),
    }));

    this.lootSpawns = bp.loot.map((l) => ({
      kind: l.kind,
      x: (l.tx + 0.5) * TILE_SIZE,
      y: (l.ty + 0.5) * TILE_SIZE,
    }));

    this.propSpawns = bp.props.map((p) => ({
      kind: p.kind,
      x: (p.tx + 0.5) * TILE_SIZE,
      y: (p.ty + 0.5) * TILE_SIZE,
    }));

    this.beacons = bp.beacons.map(([bx, by]) => ({
      x: (bx + 0.5) * TILE_SIZE,
      y: (by + 0.5) * TILE_SIZE,
    }));

    this.reinforcementDoors = bp.reinforcementDoors.map(([rx, ry]) => ({
      x: (rx + 0.5) * TILE_SIZE,
      y: (ry + 0.5) * TILE_SIZE,
    }));

    this.thiefSpawns = bp.thiefSpawns.map(([sx, sy]) => ({
      x: (sx + 0.5) * TILE_SIZE,
      y: (sy + 0.5) * TILE_SIZE,
    }));

    const vr = bp.vanTileRect;
    this.vanRect = {
      x: vr.tx * TILE_SIZE,
      y: vr.ty * TILE_SIZE,
      w: vr.tw * TILE_SIZE,
      h: vr.th * TILE_SIZE,
    };
    this.vanExtractionZone = {
      x: this.vanRect.x - 10,
      y: this.vanRect.y - 16,
      w: this.vanRect.w + 20,
      h: this.vanRect.h + 22,
    };

    this.rebuildOccluders();
  }

  public getTile(tx: number, ty: number): TileType {
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) {
      return TileType.WALL_SOLID;
    }
    return this.tiles[ty * this.cols + tx];
  }

  public getTileAtWorld(x: number, y: number): TileType {
    return this.getTile(Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE));
  }

  public setTile(tx: number, ty: number, tile: TileType): void {
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return;
    this.tiles[ty * this.cols + tx] = tile;
    this.occludersDirty = true;
    this.floorDirty = true;
  }

  public isSolidTile(t: TileType): boolean {
    return (
      t === TileType.WALL_SOLID ||
      t === TileType.WALL_PILLAR ||
      t === TileType.GLASS_WALL ||
      t === TileType.SECURITY_DOOR_CLOSED
    );
  }

  public isOpaqueTile(t: TileType): boolean {
    // Glass lets light pass through! Solid walls, pillars, and closed security doors block light!
    return (
      t === TileType.WALL_SOLID ||
      t === TileType.WALL_PILLAR ||
      t === TileType.SECURITY_DOOR_CLOSED
    );
  }

  public shatterGlassAt(tx: number, ty: number): boolean {
    if (this.getTile(tx, ty) !== TileType.GLASS_WALL) return false;
    this.setTile(tx, ty, TileType.GLASS_BROKEN);
    return true;
  }

  public openDoorAt(tx: number, ty: number): boolean {
    if (this.getTile(tx, ty) !== TileType.SECURITY_DOOR_CLOSED) return false;
    this.setTile(tx, ty, TileType.SECURITY_DOOR_OPEN);
    for (const d of this.doors) {
      if (d.tx === tx && d.ty === ty) {
        d.open = true;
        d.locked = false;
      }
    }
    return true;
  }

  public openDoorGroup(group: string): number {
    let opened = 0;
    for (const d of this.doors) {
      if (d.group === group && !d.open) {
        d.open = true;
        d.locked = false;
        this.setTile(d.tx, d.ty, TileType.SECURITY_DOOR_OPEN);
        opened++;
      }
    }
    return opened;
  }

  public getNearbySolidAABBs(x: number, y: number, radius: number): AABB[] {
    const minTx = Math.max(0, Math.floor((x - radius) / TILE_SIZE) - 1);
    const maxTx = Math.min(this.cols - 1, Math.floor((x + radius) / TILE_SIZE) + 1);
    const minTy = Math.max(0, Math.floor((y - radius) / TILE_SIZE) - 1);
    const maxTy = Math.min(this.rows - 1, Math.floor((y + radius) / TILE_SIZE) + 1);
    const boxes: AABB[] = [];

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (this.isSolidTile(this.getTile(tx, ty))) {
          boxes.push({
            x: tx * TILE_SIZE,
            y: ty * TILE_SIZE,
            w: TILE_SIZE,
            h: TILE_SIZE,
          });
        }
      }
    }
    return boxes;
  }

  /**
   * Build merged horizontal and vertical light-blocking segments from opaque tiles.
   * Merging contiguous edges drastically reduces segment count for fast 60 FPS raycast shadows!
   */
  public rebuildOccluders(): void {
    const segs: Segment[] = [];
    const ts = TILE_SIZE;

    // Horizontal top & bottom edges of opaque tiles
    for (let y = 0; y < this.rows; y++) {
      let runStartTop = -1;
      let runStartBot = -1;
      for (let x = 0; x <= this.cols; x++) {
        const cur = x < this.cols && this.isOpaqueTile(this.getTile(x, y));
        const above = x < this.cols && y > 0 && this.isOpaqueTile(this.getTile(x, y - 1));
        const below = x < this.cols && y < this.rows - 1 && this.isOpaqueTile(this.getTile(x, y + 1));

        const needTop = cur && !above;
        if (needTop && runStartTop < 0) runStartTop = x;
        if (!needTop && runStartTop >= 0) {
          segs.push({ ax: runStartTop * ts, ay: y * ts, bx: x * ts, by: y * ts });
          runStartTop = -1;
        }

        const needBot = cur && !below;
        if (needBot && runStartBot < 0) runStartBot = x;
        if (!needBot && runStartBot >= 0) {
          segs.push({ ax: runStartBot * ts, ay: (y + 1) * ts, bx: x * ts, by: (y + 1) * ts });
          runStartBot = -1;
        }
      }
    }

    // Vertical left & right edges of opaque tiles
    for (let x = 0; x < this.cols; x++) {
      let runStartL = -1;
      let runStartR = -1;
      for (let y = 0; y <= this.rows; y++) {
        const cur = y < this.rows && this.isOpaqueTile(this.getTile(x, y));
        const left = y < this.rows && x > 0 && this.isOpaqueTile(this.getTile(x - 1, y));
        const right = y < this.rows && x < this.cols - 1 && this.isOpaqueTile(this.getTile(x + 1, y));

        const needL = cur && !left;
        if (needL && runStartL < 0) runStartL = y;
        if (!needL && runStartL >= 0) {
          segs.push({ ax: x * ts, ay: runStartL * ts, bx: x * ts, by: y * ts });
          runStartL = -1;
        }

        const needR = cur && !right;
        if (needR && runStartR < 0) runStartR = y;
        if (!needR && runStartR >= 0) {
          segs.push({ ax: (x + 1) * ts, ay: runStartR * ts, bx: (x + 1) * ts, by: y * ts });
          runStartR = -1;
        }
      }
    }

    // Outer map bounds
    segs.push(
      { ax: 0, ay: 0, bx: this.width, by: 0 },
      { ax: this.width, ay: 0, bx: this.width, by: this.height },
      { ax: this.width, ay: this.height, bx: 0, by: this.height },
      { ax: 0, ay: this.height, bx: 0, by: 0 }
    );

    this.occluders = segs;
    this.occludersDirty = false;
  }

  public getOccluders(): Segment[] {
    if (this.occludersDirty) {
      this.rebuildOccluders();
    }
    return this.occluders;
  }

  private ensureFloorCache(): void {
    if (typeof document === 'undefined') return;
    if (!this.floorCanvas) {
      this.floorCanvas = document.createElement('canvas');
      this.floorCanvas.width = this.width;
      this.floorCanvas.height = this.height;
    }
    if (!this.floorDirty) return;

    const ctx = this.floorCanvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.width, this.height);

    const ts = TILE_SIZE;
    for (let ty = 0; ty < this.rows; ty++) {
      for (let tx = 0; tx < this.cols; tx++) {
        const tile = this.getTile(tx, ty);
        const px = tx * ts;
        const py = ty * ts;
        this.drawFloorTile(ctx, tile, tx, ty, px, py);
      }
    }
    this.floorDirty = false;
  }

  private drawFloorTile(
    ctx: CanvasRenderingContext2D,
    tile: TileType,
    tx: number,
    ty: number,
    px: number,
    py: number
  ): void {
    const ts = TILE_SIZE;
    const checker = (tx + ty) % 2 === 0;

    if (tile === TileType.FLOOR_STREET || tile === TileType.VAN_ZONE) {
      ctx.fillStyle = '#1d2026';
      ctx.fillRect(px, py, ts, ts);
      // Asphalt speckle
      ctx.fillStyle = '#252932';
      if ((tx * 7 + ty * 13) % 3 === 0) ctx.fillRect(px + 3, py + 5, 2, 1);
      if ((tx * 11 + ty * 5) % 4 === 0) ctx.fillRect(px + 10, py + 11, 2, 1);
      // Road dashed yellow center line on row 22
      if (ty === 22 && tx % 3 !== 0) {
        ctx.fillStyle = '#b48a28';
        ctx.fillRect(px + 2, py + 11, ts - 4, 2);
      }
      // Curb on row 19
      if (ty === 19) {
        ctx.fillStyle = '#3b4150';
        ctx.fillRect(px, py, ts, 3);
        ctx.fillStyle = '#282d38';
        ctx.fillRect(px, py + 3, ts, 1);
      }
      if (tile === TileType.VAN_ZONE) {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
        ctx.fillRect(px, py, ts, ts);
        ctx.fillStyle = 'rgba(74, 222, 128, 0.35)';
        if ((tx + ty) % 2 === 0) ctx.fillRect(px + 2, py + 2, 4, 1);
      }
      return;
    }

    if (tile === TileType.FLOOR_VAULT) {
      ctx.fillStyle = checker ? '#252c38' : '#202630';
      ctx.fillRect(px, py, ts, ts);
      // Industrial vault steel grating dots
      ctx.fillStyle = '#151a22';
      ctx.fillRect(px + 2, py + 2, 2, 2);
      ctx.fillRect(px + 10, py + 2, 2, 2);
      ctx.fillRect(px + 2, py + 10, 2, 2);
      ctx.fillRect(px + 10, py + 10, 2, 2);
      ctx.fillStyle = '#313b4a';
      ctx.fillRect(px, py, ts, 1);
      return;
    }

    if (tile === TileType.FLOOR_CARPET) {
      ctx.fillStyle = checker ? '#233642' : '#20313d';
      ctx.fillRect(px, py, ts, ts);
      ctx.fillStyle = '#2b4352';
      ctx.fillRect(px + 4, py + 4, 1, 1);
      ctx.fillRect(px + 12, py + 12, 1, 1);
      return;
    }

    if (tile === TileType.FLOOR_TILE) {
      ctx.fillStyle = checker ? '#363b47' : '#2f3440';
      ctx.fillRect(px, py, ts, ts);
      ctx.fillStyle = '#242833';
      ctx.fillRect(px, py + ts - 1, ts, 1);
      ctx.fillRect(px + ts - 1, py, 1, ts);
      return;
    }

    // Default Marble (Museum) or Floor under wet/broken/doors/terminals
    ctx.fillStyle = checker ? '#3e4252' : '#323645';
    ctx.fillRect(px, py, ts, ts);
    // Subtle marble diagonal sheen
    ctx.fillStyle = checker ? '#484d60' : '#3a3f50';
    ctx.fillRect(px + 2, py + 2, 3, 1);
    ctx.fillRect(px + 4, py + 3, 2, 1);
    ctx.fillStyle = '#262936';
    ctx.fillRect(px, py + ts - 1, ts, 1);
    ctx.fillRect(px + ts - 1, py, 1, ts);

    if (tile === TileType.FLOOR_WET) {
      // Glossy janitor wet puddle
      ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.fillRect(px + 2, py + 3, 12, 10);
      ctx.fillRect(px + 4, py + 1, 8, 14);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.fillRect(px + 4, py + 4, 4, 1);
      ctx.fillRect(px + 9, py + 10, 3, 1);
    } else if (tile === TileType.GLASS_BROKEN) {
      // Sparkling shattered glass floor frame & shards
      ctx.fillStyle = '#475569';
      ctx.fillRect(px + 1, py + 13, 14, 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(px + 3, py + 4, 2, 2);
      ctx.fillRect(px + 9, py + 7, 3, 1);
      ctx.fillRect(px + 5, py + 11, 2, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px + 11, py + 4, 1, 1);
      ctx.fillRect(px + 4, py + 8, 1, 1);
    } else if (tile === TileType.SECURITY_DOOR_OPEN) {
      // Recessed door track
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px, py + 5, ts, 6);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(px + 2, py + 2, 2, 2);
      ctx.fillRect(px + 12, py + 2, 2, 2);
    }
  }

  public renderFloor(ctx: CanvasRenderingContext2D, time: number, phase: string): void {
    this.ensureFloorCache();
    if (this.floorCanvas) {
      ctx.drawImage(this.floorCanvas, 0, 0);
    }

    // Pulsing extraction zone arrows when escape phase or carrying loot
    const pulse = 0.35 + 0.35 * Math.sin(time * (phase === 'escape' ? 10 : 4));
    ctx.save();
    ctx.strokeStyle =
      phase === 'escape'
        ? `rgba(74, 222, 128, ${0.55 + pulse * 0.45})`
        : `rgba(52, 211, 153, ${0.25 + pulse * 0.25})`;
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(this.vanExtractionZone.x) + 0.5,
      Math.round(this.vanExtractionZone.y) + 0.5,
      Math.round(this.vanExtractionZone.w),
      Math.round(this.vanExtractionZone.h)
    );
    ctx.restore();

    // Draw interactive terminals & fuse box floor bases
    for (const term of this.terminals) {
      const px = term.tx * TILE_SIZE;
      const py = term.ty * TILE_SIZE;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(px + 2, py + 2, 12, 12);
      ctx.fillStyle = term.hacked ? '#22c55e' : '#38bdf8';
      const blink = term.hacked || Math.floor(time * 5) % 2 === 0;
      if (blink) {
        ctx.fillRect(px + 4, py + 4, 8, 5);
      }
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(px + 4, py + 10, 8, 2);
      // Hack progress bar
      if (term.hackProgress > 0 && !term.hacked) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px, py - 4, 16, 3);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(px + 1, py - 3, Math.round(14 * term.hackProgress), 1);
      }
    }

    if (this.fuseBox) {
      const fb = this.fuseBox;
      const px = fb.tx * TILE_SIZE;
      const py = fb.ty * TILE_SIZE;
      ctx.fillStyle = fb.intact ? '#475569' : '#1f2937';
      ctx.fillRect(px + 3, py + 2, 10, 12);
      ctx.fillStyle = fb.intact ? '#facc15' : '#ef4444';
      ctx.fillRect(px + 6, py + 5, 4, 4);
      if (!fb.intact && Math.random() < 0.2) {
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(px + 5 + Math.floor(Math.random() * 6), py + 4, 2, 2);
      }
    }
  }

  /**
   * Render a single row of 2.5D architectural tiles (for crisp Y-sorting with characters/loot!).
   */
  public renderWallRow(ctx: CanvasRenderingContext2D, ty: number, time: number): void {
    const ts = TILE_SIZE;
    const py = ty * ts;
    for (let tx = 0; tx < this.cols; tx++) {
      const tile = this.getTile(tx, ty);
      const px = tx * ts;

      if (tile === TileType.WALL_SOLID) {
        // 2.5D top cap shifted upward by WALL_FACE_H so the front face occupies the south lip
        ctx.fillStyle = this.wallTopColor;
        ctx.fillRect(px, py - WALL_FACE_H, ts, ts);
        // Subtle bevel trim on north/south top edge
        ctx.fillStyle = this.wallTrimColor;
        ctx.fillRect(px, py - WALL_FACE_H, ts, 1);

        // If south neighbor is NOT a solid wall, draw rich 10px 2.5D south face!
        const southTile = this.getTile(tx, ty + 1);
        if (southTile !== TileType.WALL_SOLID) {
          ctx.fillStyle = this.wallFaceColor;
          ctx.fillRect(px, py + ts - WALL_FACE_H, ts, WALL_FACE_H);
          // Molding baseboard
          ctx.fillStyle = '#0d1017';
          ctx.fillRect(px, py + ts - 2, ts, 2);
          ctx.fillStyle = this.wallTrimColor;
          ctx.fillRect(px, py + ts - WALL_FACE_H, ts, 1);

          // Procedural wall details: paintings, vents, or warm sconces!
          const hash = (tx * 31 + ty * 17) % 11;
          if (hash === 2) {
            // Framed gallery painting / corporate screen
            ctx.fillStyle = '#ca8a04';
            ctx.fillRect(px + 3, py + ts - WALL_FACE_H + 2, 10, 6);
            ctx.fillStyle = this.id === 'megacorp' ? '#0ea5e9' : '#7f1d1d';
            ctx.fillRect(px + 4, py + ts - WALL_FACE_H + 3, 8, 4);
          } else if (hash === 6) {
            // Metal air vent
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(px + 4, py + ts - WALL_FACE_H + 3, 8, 4);
            ctx.fillStyle = '#334155';
            ctx.fillRect(px + 5, py + ts - WALL_FACE_H + 4, 6, 1);
          } else if (hash === 9) {
            // Glowing brass wall sconce
            ctx.fillStyle = '#b45309';
            ctx.fillRect(px + 7, py + ts - WALL_FACE_H + 3, 2, 4);
            ctx.fillStyle = '#fde68a';
            ctx.fillRect(px + 7, py + ts - WALL_FACE_H + 2, 2, 2);
          }
        }
      } else if (tile === TileType.WALL_PILLAR) {
        // Ornate 2.5D pillar with drop shadow & top cap
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.fillRect(px + 1, py + 12, ts, 5);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(px + 2, py - WALL_FACE_H + 1, ts - 4, ts - 2);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(px + 2, py - WALL_FACE_H + 1, ts - 4, 2);
        ctx.fillStyle = '#334155';
        ctx.fillRect(px + 2, py + ts - WALL_FACE_H - 1, ts - 4, WALL_FACE_H + 1);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(px + 1, py + ts - 3, ts - 2, 3);
      } else if (tile === TileType.GLASS_WALL) {
        // Translucent shatterable 2.5D display glass case!
        ctx.fillStyle = 'rgba(125, 211, 252, 0.24)';
        ctx.fillRect(px + 1, py - 7, ts - 2, ts + 5);
        ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.fillRect(px + 1, py - 7, ts - 2, 2);
        // Diagonal specular highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(px + 3, py - 3, 3, 1);
        ctx.fillRect(px + 6, py - 1, 4, 1);
        // Base frame
        ctx.fillStyle = '#475569';
        ctx.fillRect(px + 1, py + ts - 3, ts - 2, 3);
      } else if (tile === TileType.SECURITY_DOOR_CLOSED) {
        // Heavy steel laser-locked vault door
        ctx.fillStyle = '#475569';
        ctx.fillRect(px, py - 8, ts, ts + 6);
        ctx.fillStyle = '#334155';
        ctx.fillRect(px + 1, py + 4, ts - 2, 10);
        // Hazard stripes & red lock LED
        ctx.fillStyle = '#eab308';
        ctx.fillRect(px + 2, py + 11, 3, 2);
        ctx.fillRect(px + 8, py + 11, 3, 2);
        ctx.fillStyle = Math.floor(time * 4) % 2 === 0 ? '#ef4444' : '#991b1b';
        ctx.fillRect(px + 6, py + 1, 4, 2);
      }
    }
  }

  /**
   * Draw the animated getaway van with blinking headlights, open rear doors, and engine vibration.
   */
  public renderGetawayVan(
    ctx: CanvasRenderingContext2D,
    time: number,
    phase: string,
    cashDeposited: number
  ): void {
    const v = this.vanRect;
    const rev = phase === 'escape' ? Math.sin(time * 45) * 0.9 : Math.sin(time * 16) * 0.3;
    const vx = Math.round(v.x);
    const vy = Math.round(v.y + rev);
    const vw = Math.round(v.w);
    const vh = Math.round(v.h);

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fillRect(vx - 3, vy + 5, vw + 6, vh + 1);

    // Wheels
    ctx.fillStyle = '#090b10';
    ctx.fillRect(vx + 14, vy - 2, 14, 4);
    ctx.fillRect(vx + vw - 28, vy - 2, 14, 4);
    ctx.fillRect(vx + 14, vy + vh - 2, 14, 4);
    ctx.fillRect(vx + vw - 28, vy + vh - 2, 14, 4);

    // Van body (retro midnight getaway panel van with gold racing stripe)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(vx, vy - 6, vw - 12, vh + 4);
    // Front hood
    ctx.fillStyle = '#283548';
    ctx.fillRect(vx + vw - 14, vy - 4, 14, vh);
    // Roof highlight
    ctx.fillStyle = '#334155';
    ctx.fillRect(vx + 8, vy - 4, vw - 36, vh - 8);
    // Gold stripe
    ctx.fillStyle = '#f5b82e';
    ctx.fillRect(vx + 4, vy + vh - 7, vw - 16, 2);
    // Windshield
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(vx + vw - 22, vy - 2, 8, vh - 4);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(vx + vw - 21, vy, 2, 8);

    // Open rear cargo bay facing north/west so loot visibly piles up inside!
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(vx + 2, vy - 4, 16, vh - 4);
    if (cashDeposited > 0) {
      const piles = Math.min(8, Math.ceil(cashDeposited / 1800));
      for (let i = 0; i < piles; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#facc15' : '#22c55e';
        ctx.fillRect(vx + 4 + (i % 3) * 4, vy - 2 + Math.floor(i / 3) * 5, 3, 3);
      }
    }

    // Open double rear doors
    ctx.fillStyle = '#475569';
    ctx.fillRect(vx - 6, vy - 8, 7, 3);
    ctx.fillRect(vx - 6, vy + vh - 5, 7, 3);

    // Blinking headlights!
    const blink = phase === 'escape' ? Math.floor(time * 8) % 2 === 0 : true;
    if (blink) {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(vx + vw - 1, vy - 2, 2, 5);
      ctx.fillRect(vx + vw - 1, vy + vh - 9, 2, 5);
      // Warm headlight cone onto asphalt
      ctx.fillStyle = 'rgba(254, 240, 138, 0.16)';
      ctx.beginPath();
      ctx.moveTo(vx + vw + 1, vy - 2);
      ctx.lineTo(vx + vw + 54, vy - 18);
      ctx.lineTo(vx + vw + 54, vy + vh + 14);
      ctx.lineTo(vx + vw + 1, vy + vh - 4);
      ctx.closePath();
      ctx.fill();
    }

    // Brake taillights
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(vx, vy - 3, 2, 4);
    ctx.fillRect(vx, vy + vh - 6, 2, 4);
  }
}
