import {
  ComedyAward,
  HeistPhase,
  HeistRank,
  HeistSummary,
  LeaderboardEntry,
  MapId,
  ThiefStats,
} from './types';

export const HEIST_TOTAL_DURATION = 120; // seconds
export const LOCKDOWN_DURATION = 60; // seconds remaining cap when alarm trips
export const ESCAPE_WARNING_THRESHOLD = 20; // last 20 seconds: van revs & honks!

const LEADERBOARD_KEY = 'panic_vault_leaderboard_v1';

export function computeAlarmPhase(
  alarmTripped: boolean,
  timeRemaining: number
): HeistPhase {
  if (timeRemaining <= ESCAPE_WARNING_THRESHOLD) {
    return 'escape';
  }
  return alarmTripped ? 'alarm' : 'stealth';
}

export function applyAlarmTimeClamp(currentRemaining: number): number {
  return Math.min(currentRemaining, LOCKDOWN_DURATION);
}

export function computeHeistRank(
  totalCash: number,
  targetCash: number,
  extractedCount: number,
  totalCrew: number,
  stealthCleared: boolean,
  vasesShattered: number
): HeistRank {
  if (extractedCount === 0) return 'F';
  const ratio = targetCash > 0 ? totalCash / targetCash : 0;
  const survivalRatio = totalCrew > 0 ? extractedCount / totalCrew : 0;
  const score =
    ratio * 100 +
    (stealthCleared ? 22 : 0) +
    (survivalRatio === 1 ? 10 : -12 * (1 - survivalRatio)) -
    vasesShattered * 4;

  if (score >= 105 && survivalRatio === 1) return 'S+';
  if (score >= 88) return 'S';
  if (score >= 70) return 'A';
  if (score >= 52) return 'B';
  if (score >= 34) return 'C';
  if (score >= 16) return 'D';
  return 'F';
}

export function generateNewspaperHeadline(params: {
  mapName: string;
  totalCash: number;
  vasesShattered: number;
  glassShattered: number;
  alarmsTripped: number;
  guardsKnockedOut: number;
  extractedCount: number;
  totalCrew: number;
  stealthCleared: boolean;
}): { headline: string; subheadline: string } {
  const cashStr = `$${params.totalCash.toLocaleString('en-US')}`;

  if (params.extractedCount === 0) {
    return {
      headline: `WHOLE CREW BUSTED AT ${params.mapName.toUpperCase()}!`,
      subheadline: `Getaway van drove off empty while ${params.totalCrew} masked suspects argued over the exit.`,
    };
  }

  if (params.stealthCleared && params.totalCash >= 8000) {
    return {
      headline: `GHOSTS CLEAN OUT ${params.mapName.toUpperCase()} FOR ${cashStr}!`,
      subheadline: `Security guards report "a weird breeze and zero alarms" as priceless loot vanishes into the night.`,
    };
  }

  if (params.vasesShattered >= 2) {
    return {
      headline: `CLUMSY BANDITS STEAL ${cashStr}, SHATTER ${params.vasesShattered} PRICELESS RELICS!`,
      subheadline: `Curator weeps over broom & dustpan after chaotic tug-of-war echoes through ${params.mapName}.`,
    };
  }

  if (params.guardsKnockedOut >= 3) {
    return {
      headline: `FLYING LOOT KO'S ${params.guardsKnockedOut} GUARDS IN ${cashStr} CAPER!`,
      subheadline: `Hospital reports record spike in cartoon head bumps and banana-peel sprains.`,
    };
  }

  if (params.glassShattered >= 5) {
    return {
      headline: `${cashStr} HEIST LEAVES ${params.mapName.toUpperCase()} IN SHARDS!`,
      subheadline: `Witnesses confirm masked crooks dive-rolled straight through ${params.glassShattered} glass displays.`,
    };
  }

  if (params.totalCash === 0) {
    return {
      headline: `MASKED CREW ESCAPES ${params.mapName.toUpperCase()} WITH LITERALLY $0!`,
      subheadline: `Police baffled why burglars showed up, made a mess, and dove empty-handed into a van.`,
    };
  }

  return {
    headline: `MIDNIGHT BANDITS HAUL ${cashStr} FROM ${params.mapName.toUpperCase()}!`,
    subheadline: `${params.extractedCount} of ${params.totalCrew} suspects escaped in a smoking getaway van after ${params.alarmsTripped} alarm blares.`,
  };
}

export function computeComedyAwards(
  crewStats: ThiefStats[],
  stealthCleared: boolean
): ComedyAward[] {
  if (crewStats.length === 0) return [];
  const awards: ComedyAward[] = [];

  // 1. Mastermind — most cash deposited
  const mastermind = [...crewStats].sort(
    (a, b) => b.cashDeposited - a.cashDeposited
  )[0];
  if (mastermind && mastermind.cashDeposited > 0) {
    awards.push({
      id: 'mastermind',
      title: 'Mastermind',
      winnerName: mastermind.name,
      winnerSuit: mastermind.suit,
      statText: `$${mastermind.cashDeposited.toLocaleString('en-US')} hauled`,
      quip: 'Actually put loot inside the van.',
    });
  }

  // 2. Phantom Thief — highest loot without tripping any alarm
  const phantomCandidates = crewStats
    .filter((s) => s.alarmsTriggered === 0 && s.cashDeposited > 0)
    .sort((a, b) => b.cashDeposited - a.cashDeposited);
  if (phantomCandidates.length > 0 && (stealthCleared || phantomCandidates[0].cashDeposited >= 1500)) {
    const p = phantomCandidates[0];
    awards.push({
      id: 'phantom',
      title: 'Phantom Thief',
      winnerName: p.name,
      winnerSuit: p.suit,
      statText: `0 alarms · $${p.cashDeposited.toLocaleString('en-US')}`,
      quip: 'Silent as fog, twice as greedy.',
    });
  }

  // 3. Butterfingers — most fragile loot shattered
  const butterfingers = [...crewStats].sort(
    (a, b) => b.fragileBroken - a.fragileBroken
  )[0];
  if (butterfingers && butterfingers.fragileBroken > 0) {
    awards.push({
      id: 'butterfingers',
      title: 'Butterfingers',
      winnerName: butterfingers.name,
      winnerSuit: butterfingers.suit,
      statText: `${butterfingers.fragileBroken} fragile smashed`,
      quip: 'Museum insurance adjusters know them by name.',
    });
  }

  // 4. Alarm Magnet — triggered most alarms
  const alarmMagnet = [...crewStats].sort(
    (a, b) => b.alarmsTriggered - a.alarmsTriggered
  )[0];
  if (alarmMagnet && alarmMagnet.alarmsTriggered > 0) {
    awards.push({
      id: 'alarm_magnet',
      title: 'Alarm Magnet',
      winnerName: alarmMagnet.name,
      winnerSuit: alarmMagnet.suit,
      statText: `${alarmMagnet.alarmsTriggered} trips`,
      quip: 'Never met a red laser they did not hug.',
    });
  }

  // 5. HR Nightmare — most teammates shoved
  const hrNightmare = [...crewStats].sort(
    (a, b) => b.teammatesShoved - a.teammatesShoved
  )[0];
  if (hrNightmare && hrNightmare.teammatesShoved > 0) {
    awards.push({
      id: 'hr_nightmare',
      title: 'HR Nightmare',
      winnerName: hrNightmare.name,
      winnerSuit: hrNightmare.suit,
      statText: `${hrNightmare.teammatesShoved} friendly shoves`,
      quip: 'Teamwork means shoving coworkers into lasers.',
    });
  }

  // 6. Most Wanted — tasered/chased the longest
  const mostWanted = [...crewStats].sort((a, b) => b.taserTime - a.taserTime)[0];
  if (mostWanted && mostWanted.taserTime >= 0.4) {
    awards.push({
      id: 'most_wanted',
      title: 'Most Wanted',
      winnerName: mostWanted.name,
      winnerSuit: mostWanted.suit,
      statText: `${mostWanted.taserTime.toFixed(1)}s zapped`,
      quip: 'Skeleton visible from three rooms away.',
    });
  }

  // Fallback fun award if ultra-quiet/short run so newspaper always has at least 2 awards
  if (awards.length < 2) {
    const brawler = [...crewStats].sort((a, b) => b.guardsBonked - a.guardsBonked)[0];
    if (brawler && brawler.guardsBonked > 0) {
      awards.push({
        id: 'bonker',
        title: 'Heavy Hitter',
        winnerName: brawler.name,
        winnerSuit: brawler.suit,
        statText: `${brawler.guardsBonked} guards KO'd`,
        quip: 'Solved stealth with blunt aerodynamics.',
      });
    } else if (crewStats[0]) {
      awards.push({
        id: 'intern',
        title: 'Lookout Intern',
        winnerName: crewStats[0].name,
        winnerSuit: crewStats[0].suit,
        statText: crewStats[0].extracted ? 'Made the van' : 'Missed the ride',
        quip: 'Showed up in a nice mask and tried their best.',
      });
    }
  }

  return awards.slice(0, 6);
}

export function buildHeistSummary(params: {
  mapId: MapId;
  mapName: string;
  totalCash: number;
  targetCash: number;
  vasesShattered: number;
  glassShattered: number;
  alarmsTripped: number;
  guardsKnockedOut: number;
  durationSeconds: number;
  crewStats: ThiefStats[];
}): HeistSummary {
  const extractedCount = params.crewStats.filter((s) => s.extracted).length;
  const totalCrew = params.crewStats.length;
  const stealthCleared = params.alarmsTripped === 0;
  const rank = computeHeistRank(
    params.totalCash,
    params.targetCash,
    extractedCount,
    totalCrew,
    stealthCleared,
    params.vasesShattered
  );
  const { headline, subheadline } = generateNewspaperHeadline({
    mapName: params.mapName,
    totalCash: params.totalCash,
    vasesShattered: params.vasesShattered,
    glassShattered: params.glassShattered,
    alarmsTripped: params.alarmsTripped,
    guardsKnockedOut: params.guardsKnockedOut,
    extractedCount,
    totalCrew,
    stealthCleared,
  });
  const awards = computeComedyAwards(params.crewStats, stealthCleared);
  const now = new Date();
  const editionDate = now.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    mapId: params.mapId,
    mapName: params.mapName,
    totalCash: params.totalCash,
    targetCash: params.targetCash,
    rank,
    headline,
    subheadline,
    editionDate,
    vasesShattered: params.vasesShattered,
    glassShattered: params.glassShattered,
    alarmsTripped: params.alarmsTripped,
    guardsKnockedOut: params.guardsKnockedOut,
    extractedCount,
    totalCrew,
    durationSeconds: Math.round(params.durationSeconds),
    stealthCleared,
    crewStats: params.crewStats,
    awards,
  };
}

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordLeaderboardRun(
  summary: HeistSummary,
  leadName: string
): LeaderboardEntry[] {
  const existing = loadLeaderboard();
  const entry: LeaderboardEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: summary.editionDate,
    mapId: summary.mapId,
    mapName: summary.mapName,
    leadName,
    totalCash: summary.totalCash,
    rank: summary.rank,
    stealthCleared: summary.stealthCleared,
  };
  const next = [...existing, entry]
    .sort((a, b) => b.totalCash - a.totalCash)
    .slice(0, 8);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
