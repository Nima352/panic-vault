import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAlarmTimeClamp,
  buildHeistSummary,
  computeAlarmPhase,
  computeComedyAwards,
  computeHeistRank,
  LOCKDOWN_DURATION,
} from './rules';
import { ThiefStats } from './types';

test('alarm escalation phases and 60s lockdown clamp behave accurately', () => {
  assert.equal(computeAlarmPhase(false, 110), 'stealth');
  assert.equal(computeAlarmPhase(true, 55), 'alarm');
  assert.equal(computeAlarmPhase(false, 19), 'escape');
  assert.equal(computeAlarmPhase(true, 12), 'escape');

  assert.equal(applyAlarmTimeClamp(105), LOCKDOWN_DURATION);
  assert.equal(applyAlarmTimeClamp(42), 42);
});

test('heist rank awards S+ for full stealth extraction and F when nobody extracts', () => {
  assert.equal(computeHeistRank(18000, 16000, 3, 3, true, 0), 'S+');
  assert.equal(computeHeistRank(20000, 16000, 0, 3, true, 0), 'F');
  assert.equal(computeHeistRank(12000, 16000, 2, 2, false, 0), 'A');
});

test('comedy awards pick Mastermind, Butterfingers, Alarm Magnet, HR Nightmare, Most Wanted, and Phantom Thief', () => {
  const crew: ThiefStats[] = [
    {
      id: 'p1',
      name: 'Shadow',
      suit: 'midnight',
      mask: 'domino',
      isBot: false,
      cashDeposited: 9500,
      fragileBroken: 0,
      alarmsTriggered: 0,
      teammatesShoved: 0,
      guardsBonked: 1,
      taserTime: 0,
      extracted: true,
      busted: false,
    },
    {
      id: 'bot1',
      name: 'Baghead Bob',
      suit: 'gold',
      mask: 'paperbag',
      isBot: true,
      cashDeposited: 2000,
      fragileBroken: 3,
      alarmsTriggered: 4,
      teammatesShoved: 5,
      guardsBonked: 0,
      taserTime: 2.3,
      extracted: true,
      busted: false,
    },
  ];

  const awards = computeComedyAwards(crew, false);
  const byId = new Map(awards.map((a) => [a.id, a]));
  assert.equal(byId.get('mastermind')?.winnerName, 'Shadow');
  assert.equal(byId.get('phantom')?.winnerName, 'Shadow');
  assert.equal(byId.get('butterfingers')?.winnerName, 'Baghead Bob');
  assert.equal(byId.get('alarm_magnet')?.winnerName, 'Baghead Bob');
  assert.equal(byId.get('hr_nightmare')?.winnerName, 'Baghead Bob');
  assert.equal(byId.get('most_wanted')?.winnerName, 'Baghead Bob');
});

test('buildHeistSummary generates dynamic newspaper headline for shattered relics', () => {
  const summary = buildHeistSummary({
    mapId: 'museum',
    mapName: 'The Grand Noir Museum',
    totalCash: 14500,
    targetCash: 16000,
    vasesShattered: 3,
    glassShattered: 6,
    alarmsTripped: 1,
    guardsKnockedOut: 1,
    durationSeconds: 84,
    crewStats: [
      {
        id: 'p1',
        name: 'Shadow',
        suit: 'midnight',
        mask: 'domino',
        isBot: false,
        cashDeposited: 14500,
        fragileBroken: 3,
        alarmsTriggered: 1,
        teammatesShoved: 0,
        guardsBonked: 1,
        taserTime: 0,
        extracted: true,
        busted: false,
      },
    ],
  });

  assert.ok(summary.headline.includes('SHATTER 3 PRICELESS RELICS'));
  assert.equal(summary.extractedCount, 1);
  assert.equal(summary.stealthCleared, false);
});
