import type { QuestionBankItem, VocabSet, VocabWord } from '../types';

export const WORLD_WIDTH = 960;
export const WORLD_HEIGHT = 480;
export const STREAK_FOR_TOWER = 3;
export const MAX_TOWER_LEVEL = 3;
export const MAX_CITADEL_HP = 10;
export const TOTAL_WAVES = 5;

export type DefenseGamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';
export type TowerKind = 'archer' | 'frost' | 'arcane';
export type EnemyKind = 'imp' | 'golem' | 'wraith' | 'boss';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PathSample {
  x: number;
  y: number;
  angle: number;
}

export interface BuildPad {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface TowerSpec {
  kind: TowerKind;
  name: string;
  shortName: string;
  roleLabel: string;
  hotkey: string;
  accentColor: string;
  secondaryColor: string;
  rangeByLevel: [number, number, number];
  damageByLevel: [number, number, number];
  cooldownByLevel: [number, number, number];
  projectileSpeed: number;
  slowFactorByLevel?: [number, number, number];
  slowDurationSec?: number;
  splashRadiusByLevel?: [number, number, number];
  armorPierce?: boolean;
}

export interface EnemyArchetype {
  kind: EnemyKind;
  name: string;
  baseHp: number;
  speed: number;
  radius: number;
  citadelDamage: number;
  armorRatio: number; // 0..1 reduction against non-armor-piercing hits
  scoreValue: number;
  primaryColor: string;
  accentColor: string;
}

export interface DefenseTower {
  id: string;
  padId: string;
  kind: TowerKind;
  level: number; // 1..3
  x: number;
  y: number;
  cooldown: number;
  aimAngle: number;
  recoil: number; // 0..1 visual kickback
  totalKills: number;
  buildFlash: number; // 0..1 build/upgrade celebration ring
}

export interface DefenseEnemy {
  id: string;
  kind: EnemyKind;
  name: string;
  distance: number; // px traveled along path
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  citadelDamage: number;
  armorRatio: number;
  scoreValue: number;
  slowTimer: number;
  slowFactor: number; // 0..0.7
  hitFlash: number; // 0..1
  walkPhase: number;
  dashCycle: number; // wraith/boss periodic surge
  telegraphing: boolean;
  dashing: boolean;
  dying: boolean;
  deathTimer: number; // counts down from 0.36 -> 0
}

export interface DefenseProjectile {
  id: string;
  kind: TowerKind;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetId: string;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
  slowFactor: number;
  slowDuration: number;
  splashRadius: number;
  armorPierce: boolean;
  angle: number;
}

export interface FloatingCallout {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface DefenseImpactEffect {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  duration: number;
}

export interface WaveSpawnEntry {
  kind: EnemyKind;
  delay: number;
}

export type SimSoundEvent =
  | 'shoot_archer'
  | 'shoot_frost'
  | 'shoot_arcane'
  | 'hit_splash'
  | 'enemy_ko'
  | 'citadel_hit'
  | 'wave_clear'
  | 'victory'
  | 'defeat';

export interface DefenseSimulation {
  phase: DefenseGamePhase;
  elapsed: number;
  wave: number; // 1..TOTAL_WAVES
  waveState: 'grace' | 'spawning' | 'clearing' | 'intermission' | 'done';
  waveTimer: number;
  spawnQueue: WaveSpawnEntry[];
  spawnCooldown: number;
  citadelHp: number;
  maxCitadelHp: number;
  citadelHitFlash: number;
  hitstop: number;
  shake: number;
  score: number;
  enemiesDefeated: number;
  enemiesLeaked: number;
  wavesCleared: number;
  towersBuilt: number;
  towersUpgraded: number;
  streak: number; // 0..2 (reaches 3 -> +1 towerCharge and resets to 0)
  bestStreak: number;
  towerCharges: number;
  questionsAnswered: number;
  questionsCorrect: number;
  towers: DefenseTower[];
  enemies: DefenseEnemy[];
  projectiles: DefenseProjectile[];
  callouts: FloatingCallout[];
  impacts: DefenseImpactEffect[];
  nextEntityId: number;
}

export interface DefenseQuizQuestion {
  id: string;
  source: 'vocab' | 'grammar';
  topic: string;
  prompt: string;
  highlightWord?: string;
  ipa?: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface QuizAnswerOutcome {
  streak: number;
  bestStreak: number;
  towerCharges: number;
  unlockedTowerCharge: boolean;
  questionsAnswered: number;
  questionsCorrect: number;
}

export interface DefenseRewardSummary {
  xp: number;
  coins: number;
  victoryBonusXp: number;
  victoryBonusCoins: number;
  rankLabel: string;
}

export const PATH_WAYPOINTS: readonly Vec2[] = [
  { x: 34, y: 244 },
  { x: 172, y: 244 },
  { x: 214, y: 116 },
  { x: 408, y: 116 },
  { x: 454, y: 362 },
  { x: 664, y: 362 },
  { x: 710, y: 244 },
  { x: 882, y: 244 },
];

export const BUILD_PADS: readonly BuildPad[] = [
  { id: 'pad-1', label: 'Đồi Gác Bắc', x: 132, y: 152 },
  { id: 'pad-2', label: 'Vọng Lâu Đá', x: 312, y: 54 },
  { id: 'pad-3', label: 'Ngã Rẽ Trung Tâm', x: 312, y: 212 },
  { id: 'pad-4', label: 'Góc Cầu Nam', x: 356, y: 342 },
  { id: 'pad-5', label: 'Bãi Đá Pháo Đài', x: 558, y: 266 },
  { id: 'pad-6', label: 'Đồn Bờ Suối', x: 560, y: 426 },
  { id: 'pad-7', label: 'Pháo Đài Bắc', x: 774, y: 146 },
  { id: 'pad-8', label: 'Pháo Đài Nam', x: 774, y: 336 },
];

export const TOWER_SPECS: Record<TowerKind, TowerSpec> = {
  archer: {
    kind: 'archer',
    name: 'Tháp Cung Tiễn',
    shortName: 'Cung Tiễn',
    roleLabel: 'Bắn nhanh · Tầm xa',
    hotkey: '1',
    accentColor: '#d97706',
    secondaryColor: '#fef3c7',
    rangeByLevel: [188, 210, 232],
    damageByLevel: [28, 44, 64],
    cooldownByLevel: [0.62, 0.48, 0.36],
    projectileSpeed: 540,
  },
  frost: {
    kind: 'frost',
    name: 'Tháp Băng Giá',
    shortName: 'Băng Giá',
    roleLabel: 'Làm chậm quái · Khống chế',
    hotkey: '2',
    accentColor: '#0284c7',
    secondaryColor: '#e0f2fe',
    rangeByLevel: [164, 184, 206],
    damageByLevel: [20, 32, 46],
    cooldownByLevel: [0.92, 0.78, 0.65],
    projectileSpeed: 440,
    slowFactorByLevel: [0.44, 0.54, 0.62],
    slowDurationSec: 2.5,
  },
  arcane: {
    kind: 'arcane',
    name: 'Pháo Tri Thức',
    shortName: 'Pháo Nổ',
    roleLabel: 'Sát thương vùng · Xuyên giáp',
    hotkey: '3',
    accentColor: '#7c3aed',
    secondaryColor: '#ede9fe',
    rangeByLevel: [176, 198, 220],
    damageByLevel: [46, 72, 104],
    cooldownByLevel: [1.34, 1.14, 0.96],
    projectileSpeed: 370,
    splashRadiusByLevel: [70, 84, 98],
    armorPierce: true,
  },
};

export const ENEMY_ARCHETYPES: Record<EnemyKind, EnemyArchetype> = {
  imp: {
    kind: 'imp',
    name: 'Tiểu Yêu Tốc Độ',
    baseHp: 58,
    speed: 78,
    radius: 13,
    citadelDamage: 1,
    armorRatio: 0,
    scoreValue: 25,
    primaryColor: '#ef4444',
    accentColor: '#fecaca',
  },
  golem: {
    kind: 'golem',
    name: 'Người Đá Giáp Dày',
    baseHp: 168,
    speed: 40,
    radius: 18,
    citadelDamage: 2,
    armorRatio: 0.32,
    scoreValue: 55,
    primaryColor: '#475569',
    accentColor: '#cbd5e1',
  },
  wraith: {
    kind: 'wraith',
    name: 'Bóng Ma Lướt Gió',
    baseHp: 98,
    speed: 62,
    radius: 15,
    citadelDamage: 1,
    armorRatio: 0.08,
    scoreValue: 45,
    primaryColor: '#7c3aed',
    accentColor: '#ddd6fe',
  },
  boss: {
    kind: 'boss',
    name: 'Chúa Tể Lỗi Sai',
    baseHp: 540,
    speed: 33,
    radius: 25,
    citadelDamage: 4,
    armorRatio: 0.25,
    scoreValue: 200,
    primaryColor: '#be123c',
    accentColor: '#fda4af',
  },
};

interface PathSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  startDist: number;
  angle: number;
}

const PATH_SEGMENTS: PathSegment[] = (() => {
  const segs: PathSegment[] = [];
  let acc = 0;
  for (let i = 0; i < PATH_WAYPOINTS.length - 1; i += 1) {
    const a = PATH_WAYPOINTS[i];
    const b = PATH_WAYPOINTS[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    segs.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      length,
      startDist: acc,
      angle: Math.atan2(dy, dx),
    });
    acc += length;
  }
  return segs;
})();

export const TOTAL_PATH_LENGTH = PATH_SEGMENTS.reduce((sum, s) => sum + s.length, 0);

export function samplePathPoint(distance: number): PathSample {
  if (distance <= 0) {
    const first = PATH_SEGMENTS[0];
    return { x: first.x1, y: first.y1, angle: first.angle };
  }
  for (const seg of PATH_SEGMENTS) {
    if (distance <= seg.startDist + seg.length) {
      const t = seg.length > 0 ? (distance - seg.startDist) / seg.length : 0;
      return {
        x: seg.x1 + (seg.x2 - seg.x1) * t,
        y: seg.y1 + (seg.y2 - seg.y1) * t,
        angle: seg.angle,
      };
    }
  }
  const last = PATH_SEGMENTS[PATH_SEGMENTS.length - 1];
  return { x: last.x2, y: last.y2, angle: last.angle };
}

export function buildWaveQueue(wave: number): WaveSpawnEntry[] {
  const w = Math.max(1, Math.min(TOTAL_WAVES, wave));
  if (w === 1) {
    return [
      { kind: 'imp', delay: 0.4 },
      { kind: 'imp', delay: 2.1 },
      { kind: 'imp', delay: 2.0 },
      { kind: 'golem', delay: 2.4 },
      { kind: 'imp', delay: 1.9 },
      { kind: 'imp', delay: 1.8 },
    ];
  }
  if (w === 2) {
    return [
      { kind: 'imp', delay: 0.4 },
      { kind: 'imp', delay: 1.5 },
      { kind: 'golem', delay: 2.1 },
      { kind: 'wraith', delay: 2.0 },
      { kind: 'imp', delay: 1.5 },
      { kind: 'imp', delay: 1.4 },
      { kind: 'golem', delay: 2.2 },
      { kind: 'wraith', delay: 1.8 },
    ];
  }
  if (w === 3) {
    return [
      { kind: 'wraith', delay: 0.4 },
      { kind: 'imp', delay: 1.3 },
      { kind: 'imp', delay: 1.2 },
      { kind: 'golem', delay: 1.8 },
      { kind: 'wraith', delay: 1.6 },
      { kind: 'imp', delay: 1.2 },
      { kind: 'golem', delay: 1.9 },
      { kind: 'wraith', delay: 1.5 },
      { kind: 'imp', delay: 1.2 },
      { kind: 'golem', delay: 1.8 },
    ];
  }
  if (w === 4) {
    return [
      { kind: 'golem', delay: 0.4 },
      { kind: 'wraith', delay: 1.4 },
      { kind: 'imp', delay: 1.1 },
      { kind: 'imp', delay: 1.0 },
      { kind: 'golem', delay: 1.7 },
      { kind: 'wraith', delay: 1.4 },
      { kind: 'wraith', delay: 1.4 },
      { kind: 'imp', delay: 1.0 },
      { kind: 'golem', delay: 1.7 },
      { kind: 'imp', delay: 1.0 },
      { kind: 'wraith', delay: 1.4 },
      { kind: 'golem', delay: 1.7 },
    ];
  }
  // Wave 5: Final siege with Boss
  return [
    { kind: 'golem', delay: 0.4 },
    { kind: 'wraith', delay: 1.4 },
    { kind: 'imp', delay: 1.0 },
    { kind: 'imp', delay: 1.0 },
    { kind: 'boss', delay: 2.2 },
    { kind: 'wraith', delay: 1.7 },
    { kind: 'golem', delay: 1.8 },
    { kind: 'imp', delay: 1.0 },
    { kind: 'wraith', delay: 1.4 },
    { kind: 'golem', delay: 1.7 },
    { kind: 'imp', delay: 1.0 },
  ];
}

export function createInitialSimulation(phase: DefenseGamePhase = 'title'): DefenseSimulation {
  const firstWave = buildWaveQueue(1);
  return {
    phase,
    elapsed: 0,
    wave: 1,
    waveState: 'grace',
    waveTimer: 2.2,
    spawnQueue: firstWave,
    spawnCooldown: firstWave[0]?.delay ?? 0.5,
    citadelHp: MAX_CITADEL_HP,
    maxCitadelHp: MAX_CITADEL_HP,
    citadelHitFlash: 0,
    hitstop: 0,
    shake: 0,
    score: 0,
    enemiesDefeated: 0,
    enemiesLeaked: 0,
    wavesCleared: 0,
    towersBuilt: 0,
    towersUpgraded: 0,
    streak: 0,
    bestStreak: 0,
    towerCharges: 0,
    questionsAnswered: 0,
    questionsCorrect: 0,
    towers: [],
    enemies: [],
    projectiles: [],
    callouts: [],
    impacts: [],
    nextEntityId: 1,
  };
}

/**
 * Pure rule for the 3-consecutive-correct-answer tower mechanic:
 * Every 3 consecutive correct answers grants +1 Tower Charge and resets the streak counter to 0
 * so the student can immediately chain another 3-streak.
 * A wrong answer resets only the current streak to 0 and keeps any already-earned Tower Charges.
 */
export function evaluateQuizStreak(
  currentStreak: number,
  bestStreak: number,
  currentCharges: number,
  questionsAnswered: number,
  questionsCorrect: number,
  isCorrect: boolean,
): QuizAnswerOutcome {
  const nextAnswered = questionsAnswered + 1;
  if (!isCorrect) {
    return {
      streak: 0,
      bestStreak,
      towerCharges: currentCharges,
      unlockedTowerCharge: false,
      questionsAnswered: nextAnswered,
      questionsCorrect,
    };
  }

  const nextCorrect = questionsCorrect + 1;
  const rawStreak = currentStreak + 1;
  const nextBest = Math.max(bestStreak, rawStreak);
  if (rawStreak >= STREAK_FOR_TOWER) {
    return {
      streak: 0,
      bestStreak: nextBest,
      towerCharges: currentCharges + 1,
      unlockedTowerCharge: true,
      questionsAnswered: nextAnswered,
      questionsCorrect: nextCorrect,
    };
  }
  return {
    streak: rawStreak,
    bestStreak: nextBest,
    towerCharges: currentCharges,
    unlockedTowerCharge: false,
    questionsAnswered: nextAnswered,
    questionsCorrect: nextCorrect,
  };
}

export function applyQuizAnswerToSim(sim: DefenseSimulation, isCorrect: boolean): QuizAnswerOutcome {
  const outcome = evaluateQuizStreak(
    sim.streak,
    sim.bestStreak,
    sim.towerCharges,
    sim.questionsAnswered,
    sim.questionsCorrect,
    isCorrect,
  );
  sim.streak = outcome.streak;
  sim.bestStreak = outcome.bestStreak;
  sim.towerCharges = outcome.towerCharges;
  sim.questionsAnswered = outcome.questionsAnswered;
  sim.questionsCorrect = outcome.questionsCorrect;
  if (isCorrect) {
    sim.score += 15;
  }
  if (outcome.unlockedTowerCharge) {
    sim.score += 35;
    sim.callouts.push({
      id: `call-${sim.nextEntityId++}`,
      x: WORLD_WIDTH * 0.5,
      y: 92,
      text: '+1 ĐIỂM XÂY THÁP!',
      color: '#fbbf24',
      age: 0,
      duration: 1.6,
    });
  }
  return outcome;
}

export interface TowerActionResult {
  ok: boolean;
  action?: 'built' | 'upgraded';
  reason?: 'no_charge' | 'invalid_pad' | 'max_level';
  tower?: DefenseTower;
}

export function applyTowerActionOnPad(
  sim: DefenseSimulation,
  padId: string,
  towerKind: TowerKind,
): TowerActionResult {
  if (sim.towerCharges <= 0) {
    return { ok: false, reason: 'no_charge' };
  }
  const pad = BUILD_PADS.find((p) => p.id === padId);
  if (!pad) {
    return { ok: false, reason: 'invalid_pad' };
  }

  const existing = sim.towers.find((t) => t.padId === pad.id);
  if (existing) {
    if (existing.level >= MAX_TOWER_LEVEL) {
      return { ok: false, reason: 'max_level' };
    }
    existing.level += 1;
    existing.buildFlash = 1;
    sim.towerCharges -= 1;
    sim.towersUpgraded += 1;
    sim.score += 40;
    sim.callouts.push({
      id: `call-${sim.nextEntityId++}`,
      x: existing.x,
      y: existing.y - 26,
      text: `Nâng cấp Lv.${existing.level}!`,
      color: '#34d399',
      age: 0,
      duration: 1.3,
    });
    sim.impacts.push({
      id: `imp-${sim.nextEntityId++}`,
      x: existing.x,
      y: existing.y,
      radius: 44,
      color: TOWER_SPECS[existing.kind].accentColor,
      age: 0,
      duration: 0.45,
    });
    return { ok: true, action: 'upgraded', tower: existing };
  }

  const created: DefenseTower = {
    id: `tower-${sim.nextEntityId++}`,
    padId: pad.id,
    kind: towerKind,
    level: 1,
    x: pad.x,
    y: pad.y,
    cooldown: 0.15,
    aimAngle: 0,
    recoil: 0,
    totalKills: 0,
    buildFlash: 1,
  };
  sim.towers.push(created);
  sim.towerCharges -= 1;
  sim.towersBuilt += 1;
  sim.score += 30;
  sim.callouts.push({
    id: `call-${sim.nextEntityId++}`,
    x: pad.x,
    y: pad.y - 26,
    text: `Xây ${TOWER_SPECS[towerKind].shortName}!`,
    color: '#fbbf24',
    age: 0,
    duration: 1.3,
  });
  sim.impacts.push({
    id: `imp-${sim.nextEntityId++}`,
    x: pad.x,
    y: pad.y,
    radius: 46,
    color: TOWER_SPECS[towerKind].accentColor,
    age: 0,
    duration: 0.45,
  });
  return { ok: true, action: 'built', tower: created };
}

export function findSmartPadForQuickBuild(sim: DefenseSimulation): BuildPad | null {
  // Prefer building on an empty strategic pad near the middle/front first
  const preferredOrder = ['pad-3', 'pad-5', 'pad-1', 'pad-7', 'pad-4', 'pad-8', 'pad-2', 'pad-6'];
  for (const id of preferredOrder) {
    if (!sim.towers.some((t) => t.padId === id)) {
      const pad = BUILD_PADS.find((p) => p.id === id);
      if (pad) return pad;
    }
  }
  // Otherwise upgrade the lowest-level existing tower
  const upgradable = [...sim.towers]
    .filter((t) => t.level < MAX_TOWER_LEVEL)
    .sort((a, b) => a.level - b.level);
  if (upgradable.length > 0) {
    return BUILD_PADS.find((p) => p.id === upgradable[0].padId) || null;
  }
  return null;
}

export function getTowerStats(tower: Pick<DefenseTower, 'kind' | 'level'>) {
  const spec = TOWER_SPECS[tower.kind];
  const idx = Math.max(0, Math.min(MAX_TOWER_LEVEL - 1, tower.level - 1));
  return {
    range: spec.rangeByLevel[idx],
    damage: spec.damageByLevel[idx],
    cooldown: spec.cooldownByLevel[idx],
    projectileSpeed: spec.projectileSpeed,
    slowFactor: spec.slowFactorByLevel ? spec.slowFactorByLevel[idx] : 0,
    slowDuration: spec.slowDurationSec ?? 0,
    splashRadius: spec.splashRadiusByLevel ? spec.splashRadiusByLevel[idx] : 0,
    armorPierce: Boolean(spec.armorPierce),
  };
}

function spawnEnemy(sim: DefenseSimulation, kind: EnemyKind): DefenseEnemy {
  const arch = ENEMY_ARCHETYPES[kind];
  // Scale HP gently by wave so Lv 2-3 upgrades feel meaningful
  const waveScale = 1 + (sim.wave - 1) * 0.16;
  const maxHp = Math.round(arch.baseHp * waveScale);
  const start = samplePathPoint(0);
  const enemy: DefenseEnemy = {
    id: `enemy-${sim.nextEntityId++}`,
    kind,
    name: arch.name,
    distance: 0,
    x: start.x,
    y: start.y,
    angle: start.angle,
    hp: maxHp,
    maxHp,
    speed: arch.speed,
    radius: arch.radius,
    citadelDamage: arch.citadelDamage,
    armorRatio: arch.armorRatio,
    scoreValue: arch.scoreValue,
    slowTimer: 0,
    slowFactor: 0,
    hitFlash: 0,
    walkPhase: (sim.nextEntityId * 1.17) % (Math.PI * 2),
    dashCycle: 0,
    telegraphing: false,
    dashing: false,
    dying: false,
    deathTimer: 0,
  };
  sim.enemies.push(enemy);
  return enemy;
}

function damageEnemy(
  sim: DefenseSimulation,
  enemy: DefenseEnemy,
  rawDamage: number,
  armorPierce: boolean,
  sourceTower: DefenseTower | undefined,
  events: SimSoundEvent[],
): void {
  if (enemy.dying) return;
  const effectiveMultiplier = armorPierce ? 1 : 1 - enemy.armorRatio;
  const dmg = Math.max(4, Math.round(rawDamage * effectiveMultiplier));
  enemy.hp = Math.max(0, enemy.hp - dmg);
  enemy.hitFlash = 1;

  sim.callouts.push({
    id: `call-${sim.nextEntityId++}`,
    x: enemy.x + ((sim.nextEntityId % 3) - 1) * 8,
    y: enemy.y - enemy.radius - 6,
    text: `-${dmg}`,
    color: armorPierce ? '#c4b5fd' : '#fef08a',
    age: 0,
    duration: 0.62,
  });

  if (enemy.hp <= 0) {
    enemy.dying = true;
    enemy.deathTimer = 0.34;
    sim.enemiesDefeated += 1;
    sim.score += enemy.scoreValue;
    if (sourceTower) sourceTower.totalKills += 1;
    if (enemy.kind === 'boss') {
      sim.hitstop = 0.12;
      sim.shake = Math.max(sim.shake, 11);
    } else if (enemy.kind === 'golem') {
      sim.hitstop = 0.04;
      sim.shake = Math.max(sim.shake, 4.5);
    }
    sim.impacts.push({
      id: `imp-${sim.nextEntityId++}`,
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius * 2.1,
      color: ENEMY_ARCHETYPES[enemy.kind].accentColor,
      age: 0,
      duration: 0.35,
    });
    events.push('enemy_ko');
  }
}

export function triggerNextWaveNow(sim: DefenseSimulation): boolean {
  if (sim.phase !== 'playing') return false;
  if (sim.waveState === 'grace') {
    sim.waveState = 'spawning';
    sim.waveTimer = 0;
    sim.spawnCooldown = 0.15;
    return true;
  }
  if (sim.waveState === 'intermission' && sim.wave < TOTAL_WAVES) {
    sim.wave += 1;
    const queue = buildWaveQueue(sim.wave);
    sim.spawnQueue = queue;
    sim.spawnCooldown = 0.25;
    sim.waveState = 'spawning';
    sim.waveTimer = 0;
    return true;
  }
  return false;
}

export function stepDefenseSimulation(sim: DefenseSimulation, rawDt: number): SimSoundEvent[] {
  const events: SimSoundEvent[] = [];
  if (sim.phase !== 'playing') return events;

  const dt = Math.max(0, Math.min(0.05, rawDt));
  if (dt === 0) return events;

  sim.elapsed += dt;
  sim.citadelHitFlash = Math.max(0, sim.citadelHitFlash - dt * 2.8);
  sim.shake = Math.max(0, sim.shake - dt * 28);

  // Update visual callouts & expanding impact rings even during brief hitstop
  for (let i = sim.callouts.length - 1; i >= 0; i -= 1) {
    const c = sim.callouts[i];
    c.age += dt;
    c.y -= dt * 26;
    if (c.age >= c.duration) sim.callouts.splice(i, 1);
  }
  for (let i = sim.impacts.length - 1; i >= 0; i -= 1) {
    const imp = sim.impacts[i];
    imp.age += dt;
    if (imp.age >= imp.duration) sim.impacts.splice(i, 1);
  }

  if (sim.hitstop > 0) {
    sim.hitstop = Math.max(0, sim.hitstop - dt);
    return events;
  }

  // 1. Wave spawning state machine
  if (sim.waveState === 'grace') {
    sim.waveTimer -= dt;
    if (sim.waveTimer <= 0) {
      sim.waveState = 'spawning';
    }
  } else if (sim.waveState === 'spawning') {
    sim.spawnCooldown -= dt;
    if (sim.spawnCooldown <= 0 && sim.spawnQueue.length > 0) {
      const next = sim.spawnQueue.shift();
      if (next) {
        spawnEnemy(sim, next.kind);
      }
      if (sim.spawnQueue.length > 0) {
        sim.spawnCooldown = sim.spawnQueue[0].delay;
      } else {
        sim.waveState = 'clearing';
      }
    }
  } else if (sim.waveState === 'clearing') {
    const aliveCount = sim.enemies.filter((e) => !e.dying).length;
    if (aliveCount === 0 && sim.enemies.length === 0) {
      sim.wavesCleared = Math.max(sim.wavesCleared, sim.wave);
      sim.score += 60 * sim.wave;
      if (sim.wave >= TOTAL_WAVES) {
        sim.waveState = 'done';
        sim.phase = 'victory';
        events.push('victory');
        return events;
      }
      sim.waveState = 'intermission';
      sim.waveTimer = 3.4;
      sim.callouts.push({
        id: `call-${sim.nextEntityId++}`,
        x: WORLD_WIDTH * 0.5,
        y: 120,
        text: `Vượt Đợt ${sim.wave}! Chuẩn bị Đợt ${sim.wave + 1}`,
        color: '#34d399',
        age: 0,
        duration: 2.0,
      });
      events.push('wave_clear');
    }
  } else if (sim.waveState === 'intermission') {
    sim.waveTimer -= dt;
    if (sim.waveTimer <= 0) {
      sim.wave += 1;
      const queue = buildWaveQueue(sim.wave);
      sim.spawnQueue = queue;
      sim.spawnCooldown = queue[0]?.delay ?? 0.5;
      sim.waveState = 'spawning';
    }
  }

  // 2. Move enemies along path & handle archetype specials + citadel hits
  for (let i = sim.enemies.length - 1; i >= 0; i -= 1) {
    const e = sim.enemies[i];
    e.hitFlash = Math.max(0, e.hitFlash - dt * 5.2);

    if (e.dying) {
      e.deathTimer -= dt;
      if (e.deathTimer <= 0) {
        sim.enemies.splice(i, 1);
      }
      continue;
    }

    if (e.slowTimer > 0) {
      e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.slowTimer === 0) e.slowFactor = 0;
    }

    // Wraith & Boss periodic speed-dash cycle with clear telegraph
    let speedBoost = 1;
    if (e.kind === 'wraith' || e.kind === 'boss') {
      const cycleLen = e.kind === 'wraith' ? 4.4 : 6.0;
      e.dashCycle = (e.dashCycle + dt) % cycleLen;
      const telegraphStart = cycleLen - 1.5;
      const dashStart = cycleLen - 0.85;
      e.telegraphing = e.dashCycle >= telegraphStart && e.dashCycle < dashStart;
      e.dashing = e.dashCycle >= dashStart;
      if (e.dashing) {
        speedBoost = e.kind === 'wraith' ? 1.85 : 1.5;
      }
    }

    const effectiveSpeed = e.speed * (1 - e.slowFactor) * speedBoost;
    e.distance += effectiveSpeed * dt;
    e.walkPhase += dt * (effectiveSpeed * 0.14);

    const pos = samplePathPoint(e.distance);
    e.x = pos.x;
    e.y = pos.y;
    e.angle = pos.angle;

    if (e.distance >= TOTAL_PATH_LENGTH) {
      sim.citadelHp = Math.max(0, sim.citadelHp - e.citadelDamage);
      sim.citadelHitFlash = 1;
      sim.enemiesLeaked += 1;
      sim.shake = Math.max(sim.shake, e.kind === 'boss' ? 12 : 7);
      sim.callouts.push({
        id: `call-${sim.nextEntityId++}`,
        x: 874,
        y: 196,
        text: `-${e.citadelDamage} Thành`,
        color: '#fb7185',
        age: 0,
        duration: 1.1,
      });
      sim.enemies.splice(i, 1);
      events.push('citadel_hit');

      if (sim.citadelHp <= 0) {
        sim.phase = 'defeat';
        events.push('defeat');
        return events;
      }
    }
  }

  // 3. Towers acquire targets & fire projectiles
  for (const tower of sim.towers) {
    tower.cooldown = Math.max(0, tower.cooldown - dt);
    tower.recoil = Math.max(0, tower.recoil - dt * 5);
    tower.buildFlash = Math.max(0, tower.buildFlash - dt * 1.8);

    const stats = getTowerStats(tower);
    // Target enemy closest to citadel (furthest along path) within range
    let target: DefenseEnemy | null = null;
    for (const e of sim.enemies) {
      if (e.dying) continue;
      const dist = Math.hypot(e.x - tower.x, e.y - tower.y);
      if (dist <= stats.range) {
        if (!target || e.distance > target.distance) {
          target = e;
        }
      }
    }

    if (target) {
      tower.aimAngle = Math.atan2(target.y - tower.y, target.x - tower.x);
      if (tower.cooldown <= 0) {
        tower.cooldown = stats.cooldown;
        tower.recoil = 1;
        sim.projectiles.push({
          id: `proj-${sim.nextEntityId++}`,
          kind: tower.kind,
          x: tower.x + Math.cos(tower.aimAngle) * 18,
          y: tower.y + Math.sin(tower.aimAngle) * 18,
          startX: tower.x,
          startY: tower.y,
          targetId: target.id,
          targetX: target.x,
          targetY: target.y,
          speed: stats.projectileSpeed,
          damage: stats.damage,
          slowFactor: stats.slowFactor,
          slowDuration: stats.slowDuration,
          splashRadius: stats.splashRadius,
          armorPierce: stats.armorPierce,
          angle: tower.aimAngle,
        });
        events.push(
          tower.kind === 'archer'
            ? 'shoot_archer'
            : tower.kind === 'frost'
              ? 'shoot_frost'
              : 'shoot_arcane',
        );
      }
    }
  }

  // 4. Advance projectiles & resolve single-target / frost / splash impacts
  for (let i = sim.projectiles.length - 1; i >= 0; i -= 1) {
    const p = sim.projectiles[i];
    const tracked = sim.enemies.find((e) => e.id === p.targetId && !e.dying);
    if (tracked) {
      p.targetX = tracked.x;
      p.targetY = tracked.y;
    }

    const dx = p.targetX - p.x;
    const dy = p.targetY - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;
    if (dist > 0.001) {
      p.angle = Math.atan2(dy, dx);
    }

    if (dist <= Math.max(12, step)) {
      const originTower = sim.towers.find(
        (t) => Math.hypot(t.x - p.startX, t.y - p.startY) < 4,
      );
      if (p.splashRadius > 0) {
        for (const e of sim.enemies) {
          if (e.dying) continue;
          if (Math.hypot(e.x - p.targetX, e.y - p.targetY) <= p.splashRadius + e.radius) {
            damageEnemy(sim, e, p.damage, p.armorPierce, originTower, events);
          }
        }
        sim.impacts.push({
          id: `imp-${sim.nextEntityId++}`,
          x: p.targetX,
          y: p.targetY,
          radius: p.splashRadius,
          color: '#a78bfa',
          age: 0,
          duration: 0.34,
        });
        sim.shake = Math.max(sim.shake, 3.2);
        events.push('hit_splash');
      } else if (tracked) {
        damageEnemy(sim, tracked, p.damage, p.armorPierce, originTower, events);
        if (p.slowFactor > 0 && !tracked.dying) {
          tracked.slowFactor = Math.max(tracked.slowFactor, p.slowFactor);
          tracked.slowTimer = Math.max(tracked.slowTimer, p.slowDuration);
          sim.impacts.push({
            id: `imp-${sim.nextEntityId++}`,
            x: tracked.x,
            y: tracked.y,
            radius: 26,
            color: '#38bdf8',
            age: 0,
            duration: 0.28,
          });
        }
      }
      sim.projectiles.splice(i, 1);
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
  }

  return events;
}

export function calculateDefenseReward(sim: Pick<
  DefenseSimulation,
  'phase' | 'wavesCleared' | 'enemiesDefeated' | 'questionsCorrect' | 'citadelHp'
>): DefenseRewardSummary {
  const isVictory = sim.phase === 'victory';
  const baseXp = sim.wavesCleared * 16 + sim.questionsCorrect * 4 + Math.floor(sim.enemiesDefeated * 1.2);
  const baseCoins = sim.wavesCleared * 12 + sim.questionsCorrect * 3 + Math.floor(sim.enemiesDefeated * 0.8);

  const victoryBonusXp = isVictory ? 45 + sim.citadelHp * 2 : 0;
  const victoryBonusCoins = isVictory ? 35 + sim.citadelHp * 2 : 0;

  // Always reward honest effort if student answered at least 1 question or cleared a wave
  const engaged = sim.questionsCorrect > 0 || sim.wavesCleared > 0 || sim.enemiesDefeated > 0;
  const xp = engaged ? Math.max(15, baseXp + victoryBonusXp) : 0;
  const coins = engaged ? Math.max(10, baseCoins + victoryBonusCoins) : 0;

  let rankLabel = 'Tân Binh Thủ Thành';
  if (isVictory && sim.citadelHp >= 9) rankLabel = 'Huyền Thoại Thành Trì';
  else if (isVictory) rankLabel = 'Chiến Tướng Tri Thức';
  else if (sim.wavesCleared >= 3) rankLabel = 'Vệ Binh Kiên Cường';
  else if (sim.wavesCleared >= 1) rankLabel = 'Hiệp Sĩ Tập Sự';

  return {
    xp,
    coins,
    victoryBonusXp,
    victoryBonusCoins,
    rankLabel,
  };
}

const FALLBACK_QUESTIONS: DefenseQuizQuestion[] = [
  {
    id: 'kd-fb-1',
    source: 'grammar',
    topic: 'Thì Hiện Tại Đơn',
    prompt: 'She usually _____ English books in the evening.',
    options: ['read', 'reads', 'reading', 'is read'],
    correctIndex: 1,
    explanation: 'Chủ ngữ ngôi thứ ba số ít "She" + trạng từ "usually" dùng động từ thêm -s: reads.',
  },
  {
    id: 'kd-fb-2',
    source: 'vocab',
    topic: 'Từ vựng nền tảng',
    prompt: 'Nghĩa tiếng Việt của từ "confident" là gì?',
    highlightWord: 'confident',
    ipa: '/ˈkɒn.fɪ.dənt/',
    options: ['Tự tin', 'Lo lắng', 'Bận rộn', 'Cẩn thận'],
    correctIndex: 0,
    explanation: '"Confident" nghĩa là tự tin.',
  },
  {
    id: 'kd-fb-3',
    source: 'grammar',
    topic: 'Thì Quá Khứ Đơn',
    prompt: 'Yesterday, my class _____ a science museum.',
    options: ['visit', 'visits', 'visited', 'visiting'],
    correctIndex: 2,
    explanation: 'Có dấu hiệu quá khứ "Yesterday" nên chia quá khứ đơn: visited.',
  },
  {
    id: 'kd-fb-4',
    source: 'vocab',
    topic: 'Từ vựng nền tảng',
    prompt: 'Từ tiếng Anh nào có nghĩa là "bảo vệ"?',
    options: ['destroy', 'protect', 'forget', 'borrow'],
    correctIndex: 1,
    explanation: '"Protect" mang nghĩa bảo vệ.',
  },
  {
    id: 'kd-fb-5',
    source: 'grammar',
    topic: 'Giới từ',
    prompt: 'Our school library opens _____ 7:30 a.m. every weekday.',
    options: ['in', 'on', 'at', 'by'],
    correctIndex: 2,
    explanation: 'Trước giờ cụ thể (7:30 a.m.) luôn dùng giới từ "at".',
  },
  {
    id: 'kd-fb-6',
    source: 'vocab',
    topic: 'Từ vựng nền tảng',
    prompt: 'Nghĩa tiếng Việt của từ "environment" là gì?',
    highlightWord: 'environment',
    ipa: '/ɪnˈvaɪ.rən.mənt/',
    options: ['Kỷ niệm', 'Môi trường', 'Công nghệ', 'Lịch trình'],
    correctIndex: 1,
    explanation: '"Environment" có nghĩa là môi trường.',
  },
  {
    id: 'kd-fb-7',
    source: 'grammar',
    topic: 'So sánh hơn',
    prompt: 'This tower is _____ than the old wooden gate.',
    options: ['strong', 'stronger', 'strongest', 'more strong'],
    correctIndex: 1,
    explanation: 'Tính từ ngắn "strong" ở dạng so sánh hơn với "than" là "stronger".',
  },
  {
    id: 'kd-fb-8',
    source: 'grammar',
    topic: 'Câu điều kiện loại 1',
    prompt: 'If you study hard, you _____ the exam easily.',
    options: ['pass', 'passed', 'will pass', 'would pass'],
    correctIndex: 2,
    explanation: 'Câu điều kiện loại 1: If + S + V(hiện tại đơn), S + will + V(nguyên thể).',
  },
];

function deterministicShuffle<T>(items: T[], seedInput: number): T[] {
  const arr = [...items];
  let seed = (seedInput || 1) >>> 0;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function buildDefenseQuestionPool(
  vocabSets: VocabSet[],
  questionBank: QuestionBankItem[],
  seed = Date.now(),
): DefenseQuizQuestion[] {
  const generated: DefenseQuizQuestion[] = [];
  const allWords: { word: VocabWord; topic: string }[] = [];

  for (const set of vocabSets) {
    for (const w of set.words) {
      if (w.word.trim() && w.meaning.trim()) {
        allWords.push({ word: w, topic: set.topic || set.title || 'Từ vựng' });
      }
    }
  }

  // 1. Build 4-choice vocabulary questions (meaning & English word recognition)
  if (allWords.length >= 4) {
    allWords.forEach((entry, idx) => {
      const distractors = deterministicShuffle(
        allWords.filter((other) => other.word.id !== entry.word.id && other.word.meaning !== entry.word.meaning),
        seed + idx * 31 + 7,
      ).slice(0, 3);

      if (distractors.length < 3) return;

      const askEnglishToVi = idx % 2 === 0;
      if (askEnglishToVi) {
        const rawOptions = [
          { text: entry.word.meaning, isCorrect: true },
          ...distractors.map((d) => ({ text: d.word.meaning, isCorrect: false })),
        ];
        const shuffled = deterministicShuffle(rawOptions, seed + idx * 17 + 3);
        const correctIndex = shuffled.findIndex((o) => o.isCorrect);
        generated.push({
          id: `kd-v-${entry.word.id}`,
          source: 'vocab',
          topic: entry.topic,
          prompt: `Nghĩa tiếng Việt của từ "${entry.word.word}" là gì?`,
          highlightWord: entry.word.word,
          ipa: entry.word.ipa,
          options: [shuffled[0].text, shuffled[1].text, shuffled[2].text, shuffled[3].text],
          correctIndex,
          explanation: `${entry.word.word} ${entry.word.ipa || ''} = ${entry.word.meaning}.`,
        });
      } else {
        const rawOptions = [
          { text: entry.word.word, isCorrect: true },
          ...distractors.map((d) => ({ text: d.word.word, isCorrect: false })),
        ];
        const shuffled = deterministicShuffle(rawOptions, seed + idx * 19 + 5);
        const correctIndex = shuffled.findIndex((o) => o.isCorrect);
        generated.push({
          id: `kd-ve-${entry.word.id}`,
          source: 'vocab',
          topic: entry.topic,
          prompt: `Chọn từ tiếng Anh có nghĩa là "${entry.word.meaning}":`,
          options: [shuffled[0].text, shuffled[1].text, shuffled[2].text, shuffled[3].text],
          correctIndex,
          explanation: `"${entry.word.meaning}" trong tiếng Anh là "${entry.word.word}" ${entry.word.ipa || ''}.`,
        });
      }
    });
  }

  // 2. Pull concise MCQ Grammar / Vocab items from questionBank (exclude long passages so gameplay stays snappy)
  const keys: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
  for (const q of questionBank) {
    if (q.type !== 'mcq' || !q.options || typeof q.answer !== 'string') continue;
    if (q.passage && q.passage.trim().length > 120) continue;
    if (q.prompt.trim().length > 210) continue;
    const correctIndex = keys.indexOf(q.answer);
    if (correctIndex < 0) continue;
    const opts: [string, string, string, string] = [
      q.options.A || '',
      q.options.B || '',
      q.options.C || '',
      q.options.D || '',
    ];
    if (opts.some((o) => !o.trim())) continue;
    const isVocabTag = q.categoryTag === 'Từ vựng' || /từ vựng|vocab/i.test(q.topic);
    generated.push({
      id: `kd-q-${q.id}`,
      source: isVocabTag ? 'vocab' : 'grammar',
      topic: q.topic || 'Ngữ pháp',
      prompt: q.prompt,
      options: opts,
      correctIndex,
      explanation:
        q.explanation || `Đáp án đúng là ${q.answer}: ${opts[correctIndex]}.`,
    });
  }

  if (generated.length < 6) {
    return deterministicShuffle([...generated, ...FALLBACK_QUESTIONS], seed);
  }

  // Interleave vocab & grammar for engaging variety
  const vocabList = deterministicShuffle(
    generated.filter((q) => q.source === 'vocab'),
    seed + 101,
  );
  const grammarList = deterministicShuffle(
    generated.filter((q) => q.source === 'grammar'),
    seed + 211,
  );
  const mixed: DefenseQuizQuestion[] = [];
  const maxLen = Math.max(vocabList.length, grammarList.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (vocabList[i]) mixed.push(vocabList[i]);
    if (grammarList[i]) mixed.push(grammarList[i]);
  }
  return mixed;
}
