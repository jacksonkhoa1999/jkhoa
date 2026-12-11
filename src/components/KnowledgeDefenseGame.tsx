import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  FastForward,
  Hammer,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { AppState } from '../types';
import {
  applyQuizAnswerToSim,
  applyTowerActionOnPad,
  BUILD_PADS,
  buildDefenseQuestionPool,
  calculateDefenseReward,
  createInitialSimulation,
  ENEMY_ARCHETYPES,
  findSmartPadForQuickBuild,
  getTowerStats,
  MAX_TOWER_LEVEL,
  PATH_WAYPOINTS,
  stepDefenseSimulation,
  STREAK_FOR_TOWER,
  TOTAL_WAVES,
  TOWER_SPECS,
  triggerNextWaveNow,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type DefenseEnemy,
  type DefenseGamePhase,
  type DefenseQuizQuestion,
  type DefenseRewardSummary,
  type DefenseSimulation,
  type DefenseTower,
  type SimSoundEvent,
  type TowerKind,
} from '../lib/knowledgeDefense';
import { isSoundEnabled, setSoundEnabled, sfx, speakEnglish } from '../lib/audio';

const BEST_STORAGE_KEY = 'so-tay-anh-ngu-kd-best-v1';

export interface KnowledgeDefenseBest {
  bestScore: number;
  bestWave: number;
  victories: number;
}

export function loadDefenseBest(): KnowledgeDefenseBest {
  try {
    const raw = window.localStorage.getItem(BEST_STORAGE_KEY);
    if (!raw) return { bestScore: 0, bestWave: 0, victories: 0 };
    const parsed = JSON.parse(raw) as Partial<KnowledgeDefenseBest>;
    return {
      bestScore: Number(parsed.bestScore) || 0,
      bestWave: Number(parsed.bestWave) || 0,
      victories: Number(parsed.victories) || 0,
    };
  } catch {
    return { bestScore: 0, bestWave: 0, victories: 0 };
  }
}

function saveDefenseBest(next: KnowledgeDefenseBest): void {
  try {
    window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  age: number;
  life: number;
}

interface HudSnapshot {
  phase: DefenseGamePhase;
  wave: number;
  waveState: DefenseSimulation['waveState'];
  waveTimer: number;
  citadelHp: number;
  maxCitadelHp: number;
  score: number;
  streak: number;
  towerCharges: number;
  enemiesDefeated: number;
  wavesCleared: number;
  towersBuilt: number;
  towersUpgraded: number;
  questionsAnswered: number;
  questionsCorrect: number;
  activeEnemyCount: number;
}

interface KnowledgeDefenseGameProps {
  state: AppState;
  autoStart?: boolean;
  onBackToHub: () => void;
  onFinishGame: (xp: number, coins: number) => void;
  onOpenCompanion: () => void;
}

const DECOR_TREES: readonly { x: number; y: number; r: number; tone: number }[] = [
  { x: 64, y: 74, r: 22, tone: 0 },
  { x: 108, y: 54, r: 17, tone: 1 },
  { x: 58, y: 374, r: 24, tone: 1 },
  { x: 126, y: 416, r: 20, tone: 0 },
  { x: 224, y: 412, r: 23, tone: 1 },
  { x: 468, y: 66, r: 21, tone: 0 },
  { x: 534, y: 92, r: 17, tone: 1 },
  { x: 626, y: 64, r: 24, tone: 0 },
  { x: 688, y: 94, r: 18, tone: 1 },
  { x: 842, y: 68, r: 22, tone: 0 },
  { x: 896, y: 98, r: 18, tone: 1 },
  { x: 874, y: 406, r: 22, tone: 0 },
  { x: 700, y: 428, r: 19, tone: 1 },
  { x: 426, y: 442, r: 16, tone: 0 },
];

function snapshotHud(sim: DefenseSimulation): HudSnapshot {
  return {
    phase: sim.phase,
    wave: sim.wave,
    waveState: sim.waveState,
    waveTimer: sim.waveTimer,
    citadelHp: sim.citadelHp,
    maxCitadelHp: sim.maxCitadelHp,
    score: sim.score,
    streak: sim.streak,
    towerCharges: sim.towerCharges,
    enemiesDefeated: sim.enemiesDefeated,
    wavesCleared: sim.wavesCleared,
    towersBuilt: sim.towersBuilt,
    towersUpgraded: sim.towersUpgraded,
    questionsAnswered: sim.questionsAnswered,
    questionsCorrect: sim.questionsCorrect,
    activeEnemyCount: sim.enemies.filter((e) => !e.dying).length + sim.spawnQueue.length,
  };
}

function createParticlePool(size = 96): PooledParticle[] {
  return Array.from({ length: size }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 3,
    color: '#fbbf24',
    age: 0,
    life: 0.4,
  }));
}

function spawnParticleBurst(
  pool: PooledParticle[],
  x: number,
  y: number,
  color: string,
  count: number,
  speedMin: number,
  speedMax: number,
): void {
  let spawned = 0;
  for (let i = 0; i < pool.length && spawned < count; i += 1) {
    const p = pool[i];
    if (!p.active) {
      const ang = (Math.PI * 2 * spawned) / Math.max(1, count) + (i % 5) * 0.14;
      const spd = speedMin + ((i * 37) % 100) / 100 * (speedMax - speedMin);
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.size = 2.6 + (i % 3) * 1.1;
      p.color = color;
      p.age = 0;
      p.life = 0.28 + (i % 4) * 0.08;
      spawned += 1;
    }
  }
}

function playSimEvents(events: SimSoundEvent[]): void {
  if (events.length === 0) return;
  const unique = new Set(events);
  if (unique.has('victory')) {
    sfx.complete();
    return;
  }
  if (unique.has('defeat')) {
    sfx.citadelHit();
    return;
  }
  if (unique.has('wave_clear')) sfx.waveClear();
  if (unique.has('citadel_hit')) sfx.citadelHit();
  else if (unique.has('hit_splash')) sfx.cannon();
  else if (unique.has('enemy_ko')) sfx.enemyKo();
  else if (unique.has('shoot_arcane')) sfx.cannon();
  else if (unique.has('shoot_frost')) sfx.frost();
  else if (unique.has('shoot_archer')) sfx.arrow();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBattlefield(
  ctx: CanvasRenderingContext2D,
  sim: DefenseSimulation,
  particles: PooledParticle[],
  ambientTime: number,
  selectedKind: TowerKind,
  hoveredPadId: string | null,
  selectedPadId: string | null,
): void {
  ctx.save();

  // Apply subtle trauma screen shake
  if (sim.shake > 0.1) {
    const sx = Math.sin(ambientTime * 68) * sim.shake;
    const sy = Math.cos(ambientTime * 54) * sim.shake * 0.7;
    ctx.translate(sx, sy);
  }

  // 1. Lush emerald fortress highland backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  bgGrad.addColorStop(0, '#1e4633');
  bgGrad.addColorStop(0.5, '#24523b');
  bgGrad.addColorStop(1, '#1a3b2b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Subtle rolling meadow patches
  ctx.fillStyle = 'rgba(52, 211, 153, 0.06)';
  ctx.beginPath();
  ctx.ellipse(260, 175, 190, 96, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(650, 310, 210, 110, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Gentle top-right sunlit terrace glow near Citadel
  const sunGlow = ctx.createRadialGradient(880, 240, 20, 880, 240, 220);
  sunGlow.addColorStop(0, 'rgba(251, 191, 36, 0.16)');
  sunGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(620, 0, 340, WORLD_HEIGHT);

  // Decorative contour rings
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(312, 195, 130, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(560, 330, 140, 0, Math.PI * 2);
  ctx.stroke();

  // 2. Cobblestone winding path
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer dirt shoulder
  ctx.beginPath();
  PATH_WAYPOINTS.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.strokeStyle = '#3f2e21';
  ctx.lineWidth = 54;
  ctx.stroke();

  // Stone curb border
  ctx.strokeStyle = '#7c6449';
  ctx.lineWidth = 44;
  ctx.stroke();

  // Main warm cobblestone road
  ctx.strokeStyle = '#c8b08a';
  ctx.lineWidth = 36;
  ctx.stroke();

  // Dashed center lane markers animated smoothly along flow
  ctx.save();
  ctx.strokeStyle = 'rgba(92, 69, 43, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([10, 16]);
  ctx.lineDashOffset = -ambientTime * 28;
  ctx.stroke();
  ctx.restore();

  // 3. Decorative swaying pine trees
  for (const tree of DECOR_TREES) {
    const sway = Math.sin(ambientTime * 1.9 + tree.x * 0.04) * 1.4;
    // Shadow
    ctx.fillStyle = 'rgba(8, 22, 15, 0.35)';
    ctx.beginPath();
    ctx.ellipse(tree.x + 5, tree.y + 7, tree.r * 0.95, tree.r * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    // Canopy outer
    ctx.fillStyle = tree.tone === 0 ? '#14532d' : '#166534';
    ctx.beginPath();
    ctx.arc(tree.x + sway, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();
    // Canopy highlight
    ctx.fillStyle = tree.tone === 0 ? '#15803d' : '#22c55e';
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(tree.x + sway - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 4. Monster Rift Portal on the left
  const portalX = PATH_WAYPOINTS[0].x;
  const portalY = PATH_WAYPOINTS[0].y;
  const portalPulse = 0.85 + Math.sin(ambientTime * 4) * 0.15;
  const portalGrad = ctx.createRadialGradient(portalX, portalY, 4, portalX, portalY, 34);
  portalGrad.addColorStop(0, '#f5d0fe');
  portalGrad.addColorStop(0.45, '#9333ea');
  portalGrad.addColorStop(1, 'rgba(88, 28, 135, 0)');
  ctx.fillStyle = portalGrad;
  ctx.beginPath();
  ctx.arc(portalX, portalY, 34 * portalPulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(portalX, portalY, 21, -Math.PI * 0.65, Math.PI * 0.65);
  ctx.stroke();

  ctx.fillStyle = '#e9d5ff';
  ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CỔNG QUÁI', portalX + 10, portalY - 30);

  // 5. Fortified Knowledge Citadel on the right
  const cX = 892;
  const cY = 244;
  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.ellipse(cX + 4, cY + 34, 48, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main fortress keep body
  ctx.fillStyle = sim.citadelHitFlash > 0.15 ? '#fda4af' : '#e2e8f0';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, cX - 36, cY - 36, 72, 72, 10);
  ctx.fill();
  ctx.stroke();

  // Battlement crenelations (4 corner turrets)
  const turretOffsets = [
    [-38, -40],
    [22, -40],
    [-38, 24],
    [22, 24],
  ];
  for (const [ox, oy] of turretOffsets) {
    ctx.fillStyle = sim.citadelHitFlash > 0.15 ? '#fb7185' : '#cbd5e1';
    drawRoundedRect(ctx, cX + ox, cY + oy, 18, 18, 4);
    ctx.fill();
    ctx.stroke();
  }

  // Arched citadel gate facing left
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.roundRect(cX - 36, cY - 14, 15, 28, [0, 8, 8, 0]);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Royal golden roof crest & waving pennant
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.arc(cX + 4, cY, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Pennant flag waving
  const waveOffset = Math.sin(ambientTime * 5.2) * 3;
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cX + 4, cY);
  ctx.lineTo(cX + 4, cY - 46);
  ctx.stroke();
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(cX + 5, cY - 46);
  ctx.lineTo(cX + 27, cY - 40 + waveOffset);
  ctx.lineTo(cX + 5, cY - 33);
  ctx.closePath();
  ctx.fill();

  // Diegetic Citadel HP bar below fortress
  const hpRatio = Math.max(0, sim.citadelHp / Math.max(1, sim.maxCitadelHp));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  drawRoundedRect(ctx, cX - 38, cY + 46, 76, 12, 5);
  ctx.fill();
  ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#f59e0b' : '#ef4444';
  drawRoundedRect(ctx, cX - 36, cY + 48, Math.max(0, 72 * hpRatio), 8, 3);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`THÀNH TRÌ ${sim.citadelHp}/${sim.maxCitadelHp}`, cX, cY + 71);
  ctx.restore();

  // 6. Range preview ring for hovered or selected pad
  const focusPadId = hoveredPadId || selectedPadId;
  if (focusPadId) {
    const focusPad = BUILD_PADS.find((p) => p.id === focusPadId);
    if (focusPad) {
      const existing = sim.towers.find((t) => t.padId === focusPad.id);
      if (existing) {
        const stats = getTowerStats(existing);
        const spec = TOWER_SPECS[existing.kind];
        ctx.save();
        ctx.beginPath();
        ctx.arc(existing.x, existing.y, stats.range, 0, Math.PI * 2);
        ctx.fillStyle = `${spec.accentColor}22`;
        ctx.fill();
        ctx.strokeStyle = `${spec.accentColor}aa`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 6]);
        ctx.stroke();
        ctx.restore();
      } else if (sim.towerCharges > 0) {
        const spec = TOWER_SPECS[selectedKind];
        ctx.save();
        ctx.beginPath();
        ctx.arc(focusPad.x, focusPad.y, spec.rangeByLevel[0], 0, Math.PI * 2);
        ctx.fillStyle = `${spec.accentColor}22`;
        ctx.fill();
        ctx.strokeStyle = `${spec.accentColor}cc`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 7. Interactive Stone Build Pads & Towers
  const hasCharge = sim.towerCharges > 0 && sim.phase === 'playing';
  for (const pad of BUILD_PADS) {
    const tower = sim.towers.find((t) => t.padId === pad.id);
    const isHovered = hoveredPadId === pad.id;

    // Base stone plinth
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.beginPath();
    ctx.ellipse(pad.x + 2, pad.y + 6, 25, 19, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = tower ? '#475569' : isHovered && hasCharge ? '#fef3c7' : '#334155';
    ctx.strokeStyle =
      hasCharge && (!tower || tower.level < MAX_TOWER_LEVEL)
        ? isHovered
          ? '#fbbf24'
          : 'rgba(251, 191, 36, 0.82)'
        : '#64748b';
    ctx.lineWidth = isHovered ? 3 : 2;
    ctx.beginPath();
    ctx.arc(pad.x, pad.y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!tower) {
      if (hasCharge) {
        const pulse = 24 + Math.sin(ambientTime * 6 + pad.x * 0.05) * 4;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pad.x, pad.y, pulse, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp + icon
        ctx.strokeStyle = isHovered ? '#92400e' : '#fbbf24';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pad.x - 7, pad.y);
        ctx.lineTo(pad.x + 7, pad.y);
        ctx.moveTo(pad.x, pad.y - 7);
        ctx.lineTo(pad.x, pad.y + 7);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(pad.x, pad.y, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else {
      drawTowerSprite(ctx, tower, ambientTime, hasCharge && tower.level < MAX_TOWER_LEVEL);
    }
    ctx.restore();
  }

  // 8. Expanding combat impact shockwaves
  for (const imp of sim.impacts) {
    const t = Math.min(1, imp.age / Math.max(0.01, imp.duration));
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.72;
    ctx.strokeStyle = imp.color;
    ctx.lineWidth = 3 * (1 - t) + 1;
    ctx.beginPath();
    ctx.arc(imp.x, imp.y, 8 + (imp.radius - 8) * t, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 9. Enemies (sorted slightly by y for clean depth overlap)
  const sortedEnemies = [...sim.enemies].sort((a, b) => a.y - b.y);
  for (const enemy of sortedEnemies) {
    drawEnemySprite(ctx, enemy, ambientTime);
  }

  // 10. Projectiles
  for (const p of sim.projectiles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    if (p.kind === 'archer') {
      // Crisp feathered golden arrow
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(4, -3.5);
      ctx.lineTo(4, 3.5);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'frost') {
      // Diamond ice crystal shard
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(0, -5);
      ctx.lineTo(-8, 0);
      ctx.lineTo(0, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      // Glowing arcane mortar orb
      ctx.fillStyle = '#a78bfa';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5f3ff';
      ctx.beginPath();
      ctx.arc(1.5, -1.5, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 11. Pooled spark/hit particles
  for (const pt of particles) {
    if (!pt.active) continue;
    const alpha = Math.max(0, 1 - pt.age / pt.life);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 12. Floating damage & build callouts
  for (const c of sim.callouts) {
    const t = Math.min(1, c.age / Math.max(0.01, c.duration));
    ctx.save();
    ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3;
    ctx.font = '800 13px ui-sans-serif, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.strokeText(c.text, c.x, c.y);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, c.x, c.y);
    ctx.restore();
  }

  ctx.restore();
}

function drawTowerSprite(
  ctx: CanvasRenderingContext2D,
  tower: DefenseTower,
  ambientTime: number,
  canUpgradeNow: boolean,
): void {
  const spec = TOWER_SPECS[tower.kind];
  const kick = tower.recoil * 4.5;

  ctx.save();
  ctx.translate(tower.x, tower.y);

  // Build celebration flash ring
  if (tower.buildFlash > 0.01) {
    ctx.strokeStyle = `rgba(251, 191, 36, ${tower.buildFlash})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 24 + (1 - tower.buildFlash) * 20, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Inner tower base
  ctx.fillStyle = spec.secondaryColor;
  ctx.strokeStyle = spec.accentColor;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating turret silhouette per archetype
  ctx.save();
  ctx.rotate(tower.aimAngle);
  if (tower.kind === 'archer') {
    // Brass ballista bow arms
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(4 - kick, 0, 11, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-7 - kick, 0);
    ctx.lineTo(15 - kick, 0);
    ctx.stroke();
  } else if (tower.kind === 'frost') {
    // Rotating frost crystal spire
    ctx.rotate(ambientTime * 1.1);
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI * 2 * i) / 6;
      const r = i % 2 === 0 ? 13 : 6;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Arcane mortar cannon barrel
    ctx.fillStyle = '#5b21b6';
    drawRoundedRect(ctx, -6 - kick, -6, 22, 12, 4);
    ctx.fill();
    ctx.fillStyle = '#c4b5fd';
    ctx.beginPath();
    ctx.arc(13 - kick, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Level stars badge below tower (Lv 1..3)
  const stars = '★'.repeat(tower.level);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  drawRoundedRect(ctx, -18, 15, 36, 13, 6);
  ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 9px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(stars, 0, 24.5);

  // Ready-to-upgrade indicator badge
  if (canUpgradeNow) {
    const bob = Math.sin(ambientTime * 6.5) * 2.5;
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(16, -16 + bob, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(16, -20 + bob);
    ctx.lineTo(16, -12 + bob);
    ctx.moveTo(12.5, -16.5 + bob);
    ctx.lineTo(16, -20 + bob);
    ctx.lineTo(19.5, -16.5 + bob);
    ctx.stroke();
  }

  ctx.restore();
}

function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  enemy: DefenseEnemy,
  ambientTime: number,
): void {
  const arch = ENEMY_ARCHETYPES[enemy.kind];
  const bob = enemy.dying ? 0 : Math.sin(enemy.walkPhase * 1.4) * 2.5;
  const deathScale = enemy.dying ? Math.max(0.05, enemy.deathTimer / 0.34) : 1;

  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.globalAlpha = enemy.dying ? deathScale : 1;
  ctx.scale(deathScale, deathScale);

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, enemy.radius * 0.72, enemy.radius * 0.9, enemy.radius * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();

  // Telegraph ring for Wraith / Boss burst dash
  if (enemy.telegraphing || enemy.dashing) {
    ctx.strokeStyle = enemy.dashing ? '#f43f5e' : '#f59e0b';
    ctx.lineWidth = enemy.dashing ? 3 : 2;
    ctx.beginPath();
    ctx.arc(
      0,
      bob,
      enemy.radius + 5 + Math.sin(ambientTime * 16) * 2,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  // Slow frost aura
  if (enemy.slowTimer > 0) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    ctx.arc(0, bob, enemy.radius + 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const bodyFill =
    enemy.hitFlash > 0.25
      ? '#ffffff'
      : enemy.slowTimer > 0
        ? '#0284c7'
        : arch.primaryColor;

  if (enemy.kind === 'imp') {
    // Nimble horned imp
    ctx.fillStyle = bodyFill;
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, bob, enemy.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Little horns
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(-7, bob - 9);
    ctx.lineTo(-11, bob - 17);
    ctx.lineTo(-2, bob - 11);
    ctx.moveTo(7, bob - 9);
    ctx.lineTo(11, bob - 17);
    ctx.lineTo(2, bob - 11);
    ctx.fill();
  } else if (enemy.kind === 'golem') {
    // Heavy octagonal stone golem with shield shoulders
    ctx.fillStyle = bodyFill;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.6;
    drawRoundedRect(ctx, -enemy.radius, bob - enemy.radius * 0.9, enemy.radius * 2, enemy.radius * 1.8, 7);
    ctx.fill();
    ctx.stroke();
    // Armor plate stripe
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-enemy.radius + 4, bob - 3, enemy.radius * 2 - 8, 5);
  } else if (enemy.kind === 'wraith') {
    // Hooded spectral diamond silhouette
    ctx.fillStyle = bodyFill;
    ctx.strokeStyle = '#4c1d95';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, bob - enemy.radius - 3);
    ctx.lineTo(enemy.radius, bob + 2);
    ctx.lineTo(0, bob + enemy.radius);
    ctx.lineTo(-enemy.radius, bob + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Boss: Chúa Tể Lỗi Sai — crowned dread sovereign
    ctx.fillStyle = bodyFill;
    ctx.strokeStyle = '#4c0519';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, bob, enemy.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Golden crown spikes
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(-14, bob - 17);
    ctx.lineTo(-10, bob - 30);
    ctx.lineTo(-3, bob - 21);
    ctx.lineTo(0, bob - 32);
    ctx.lineTo(3, bob - 21);
    ctx.lineTo(10, bob - 30);
    ctx.lineTo(14, bob - 17);
    ctx.closePath();
    ctx.fill();
  }

  // Expressive eyes
  ctx.fillStyle = enemy.kind === 'boss' ? '#fef08a' : '#ffffff';
  ctx.beginPath();
  ctx.arc(-4.5, bob - 2, enemy.kind === 'boss' ? 3.5 : 2.2, 0, Math.PI * 2);
  ctx.arc(4.5, bob - 2, enemy.kind === 'boss' ? 3.5 : 2.2, 0, Math.PI * 2);
  ctx.fill();

  // HP bar above enemy
  if (!enemy.dying) {
    const barW = enemy.kind === 'boss' ? 54 : Math.max(26, enemy.radius * 2);
    const barY = bob - enemy.radius - (enemy.kind === 'boss' ? 38 : 11);
    const hpPct = Math.max(0, enemy.hp / Math.max(1, enemy.maxHp));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    drawRoundedRect(ctx, -barW / 2, barY, barW, 5, 2);
    ctx.fill();
    ctx.fillStyle = enemy.kind === 'boss' ? '#f43f5e' : hpPct > 0.5 ? '#22c55e' : '#f59e0b';
    drawRoundedRect(ctx, -barW / 2 + 0.8, barY + 0.8, Math.max(0, (barW - 1.6) * hpPct), 3.4, 1.5);
    ctx.fill();
  }

  ctx.restore();
}

export function KnowledgeDefenseCrestSvg({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="kd-shield-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#1e3a8a" />
        </linearGradient>
        <linearGradient id="kd-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      {/* Shield Outer Frame */}
      <path
        d="M48 6 L84 20 V48 C84 70 67 84 48 91 C29 84 12 70 12 48 V20 Z"
        fill="url(#kd-shield-bg)"
        stroke="url(#kd-gold)"
        strokeWidth="4"
      />
      {/* Stylized Fortress Battlement */}
      <path
        d="M29 66 V40 H35 V45 H42 V36 H54 V45 H61 V40 H67 V66 Z"
        fill="#f8fafc"
        stroke="#0f172a"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Fortress Gate */}
      <path d="M42 66 V54 C42 50 54 50 54 54 V66 Z" fill="#b45309" />
      {/* Knowledge Spark Star above Citadel */}
      <path
        d="M48 16 L51 24 L59 27 L51 30 L48 38 L45 30 L37 27 L45 24 Z"
        fill="url(#kd-gold)"
      />
    </svg>
  );
}

export function KnowledgeDefenseGame({
  state,
  autoStart = false,
  onBackToHub,
  onFinishGame,
  onOpenCompanion,
}: KnowledgeDefenseGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<DefenseSimulation>(createInitialSimulation(autoStart ? 'playing' : 'title'));
  const particlesRef = useRef<PooledParticle[]>(createParticlePool(110));
  const rewardClaimedRef = useRef(false);
  const speedRef = useRef<1 | 1.5>(1);
  const selectedKindRef = useRef<TowerKind>('archer');
  const hoveredPadRef = useRef<string | null>(null);
  const selectedPadRef = useRef<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => snapshotHud(simRef.current));
  const [selectedTowerKind, setSelectedTowerKind] = useState<TowerKind>('archer');
  const [speedMult, setSpeedMult] = useState<1 | 1.5>(1);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [bestStats, setBestStats] = useState<KnowledgeDefenseBest>(() => loadDefenseBest());
  const [finalReward, setFinalReward] = useState<DefenseRewardSummary | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Quiz pool & active question state
  const [poolSeed, setPoolSeed] = useState<number>(() => Date.now());
  const questionPool = useMemo(
    () => buildDefenseQuestionPool(state.vocabSets, state.questionBank, poolSeed),
    [state.vocabSets, state.questionBank, poolSeed],
  );
  const [questionIdx, setQuestionIdx] = useState(0);
  const [pickedOption, setPickedOption] = useState<number | null>(null);
  const [answerFeedback, setAnswerFeedback] = useState<{
    correct: boolean;
    explanation: string;
    unlockedTower: boolean;
  } | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  const currentQuestion: DefenseQuizQuestion | undefined =
    questionPool.length > 0 ? questionPool[questionIdx % questionPool.length] : undefined;

  useEffect(() => {
    selectedKindRef.current = selectedTowerKind;
  }, [selectedTowerKind]);

  useEffect(() => {
    speedRef.current = speedMult;
  }, [speedMult]);

  // Mirror state to document.body.dataset.state for deterministic accessibility & automation hooks
  useEffect(() => {
    const bodyState =
      hud.phase === 'victory' || hud.phase === 'defeat' ? 'gameover' : hud.phase;
    document.body.dataset.state = bodyState;
    return () => {
      delete document.body.dataset.state;
    };
  }, [hud.phase]);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
  }, []);

  useEffect(() => {
    if (!actionToast) return;
    const t = window.setTimeout(() => setActionToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [actionToast]);

  const clearAdvanceTimer = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const startFreshRun = useCallback(() => {
    clearAdvanceTimer();
    const fresh = createInitialSimulation('playing');
    simRef.current = fresh;
    rewardClaimedRef.current = false;
    selectedPadRef.current = null;
    hoveredPadRef.current = null;
    setFinalReward(null);
    setPickedOption(null);
    setAnswerFeedback(null);
    setPoolSeed(Date.now());
    setQuestionIdx(0);
    setHud(snapshotHud(fresh));
    sfx.pop();
  }, [clearAdvanceTimer]);

  const togglePause = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase === 'playing') {
      sim.phase = 'paused';
      setHud(snapshotHud(sim));
      sfx.pop();
    } else if (sim.phase === 'paused') {
      sim.phase = 'playing';
      setHud(snapshotHud(sim));
      sfx.pop();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) sfx.pop();
  }, []);

  const handleCompleteRun = useCallback(
    (sim: DefenseSimulation) => {
      if (rewardClaimedRef.current) return;
      rewardClaimedRef.current = true;
      const reward = calculateDefenseReward(sim);
      setFinalReward(reward);
      if (reward.xp > 0 || reward.coins > 0) {
        onFinishGame(reward.xp, reward.coins);
      }
      setBestStats((prev) => {
        const next: KnowledgeDefenseBest = {
          bestScore: Math.max(prev.bestScore, sim.score),
          bestWave: Math.max(prev.bestWave, sim.wavesCleared),
          victories: prev.victories + (sim.phase === 'victory' ? 1 : 0),
        };
        saveDefenseBest(next);
        return next;
      });
    },
    [onFinishGame],
  );

  // Main requestAnimationFrame simulation & rendering loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let ambientTime = 0;
    let hudSyncAccum = 0;

    const resizeCanvas = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.max(320, Math.round(rect.width * dpr));
      const targetH = Math.max(160, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);

    const frame = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      ambientTime += rawDt;

      const sim = simRef.current;

      // Update pooled particles
      for (const p of particlesRef.current) {
        if (!p.active) continue;
        p.age += rawDt;
        p.x += p.vx * rawDt;
        p.y += p.vy * rawDt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        if (p.age >= p.life) p.active = false;
      }

      if (sim.phase === 'playing') {
        const events = stepDefenseSimulation(sim, rawDt * speedRef.current);
        if (events.length > 0) {
          playSimEvents(events);
          if (events.includes('enemy_ko') || events.includes('hit_splash')) {
            const latestImpact = sim.impacts[sim.impacts.length - 1];
            if (latestImpact) {
              spawnParticleBurst(
                particlesRef.current,
                latestImpact.x,
                latestImpact.y,
                latestImpact.color,
                10,
                40,
                140,
              );
            }
          }
          if (events.includes('citadel_hit')) {
            spawnParticleBurst(particlesRef.current, 868, 244, '#fb7185', 14, 55, 165);
          }
        }
        const postPhase = sim.phase as DefenseGamePhase;
        const runEnded = postPhase === 'victory' || postPhase === 'defeat';
        if (
          runEnded ||
          events.includes('wave_clear') ||
          events.includes('citadel_hit') ||
          events.includes('enemy_ko')
        ) {
          setHud(snapshotHud(sim));
          if (runEnded) {
            handleCompleteRun(sim);
          }
        } else {
          hudSyncAccum += rawDt;
          if (hudSyncAccum >= 0.4) {
            hudSyncAccum = 0;
            setHud(snapshotHud(sim));
          }
        }
      }

      // Draw crisp scaled battlefield
      const scaleX = canvas.width / WORLD_WIDTH;
      const scaleY = canvas.height / WORLD_HEIGHT;
      ctx.save();
      ctx.scale(scaleX, scaleY);
      drawBattlefield(
        ctx,
        sim,
        particlesRef.current,
        ambientTime,
        selectedKindRef.current,
        hoveredPadRef.current,
        selectedPadRef.current,
      );
      ctx.restore();

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [handleCompleteRun]);

  // Quiz answer handling
  const handlePickOption = useCallback(
    (optIdx: number) => {
      const sim = simRef.current;
      if (sim.phase !== 'playing' || !currentQuestion || pickedOption !== null) return;

      const isCorrect = optIdx === currentQuestion.correctIndex;
      setPickedOption(optIdx);
      const outcome = applyQuizAnswerToSim(sim, isCorrect);
      setHud(snapshotHud(sim));

      if (isCorrect) {
        if (outcome.unlockedTowerCharge) {
          sfx.complete();
          spawnParticleBurst(particlesRef.current, WORLD_WIDTH * 0.5, 110, '#fbbf24', 18, 60, 175);
          showToast('Chuỗi 3 câu đúng! +1 Điểm Xây Tháp — Bấm ô đá trên bản đồ để xây/nâng cấp!');
        } else {
          sfx.correct();
        }
      } else {
        sfx.wrong();
      }

      setAnswerFeedback({
        correct: isCorrect,
        explanation: currentQuestion.explanation,
        unlockedTower: outcome.unlockedTowerCharge,
      });

      clearAdvanceTimer();
      advanceTimerRef.current = window.setTimeout(() => {
        setPickedOption(null);
        setAnswerFeedback(null);
        setQuestionIdx((idx) => idx + 1);
      }, isCorrect ? 680 : 1450);
    },
    [clearAdvanceTimer, currentQuestion, pickedOption, showToast],
  );

  const handleNextQuestionNow = useCallback(() => {
    clearAdvanceTimer();
    setPickedOption(null);
    setAnswerFeedback(null);
    setQuestionIdx((idx) => idx + 1);
  }, [clearAdvanceTimer]);

  const executeTowerAction = useCallback(
    (padId: string) => {
      const sim = simRef.current;
      if (sim.phase !== 'playing') return;
      const res = applyTowerActionOnPad(sim, padId, selectedKindRef.current);
      if (res.ok && res.tower) {
        sfx.build();
        spawnParticleBurst(
          particlesRef.current,
          res.tower.x,
          res.tower.y,
          TOWER_SPECS[res.tower.kind].accentColor,
          16,
          45,
          145,
        );
        selectedPadRef.current = padId;
        setHud(snapshotHud(sim));
        showToast(
          res.action === 'built'
            ? `Đã xây ${TOWER_SPECS[res.tower.kind].name} (Lv.1)!`
            : `Đã nâng cấp ${TOWER_SPECS[res.tower.kind].name} lên Lv.${res.tower.level}!`,
        );
      } else if (res.reason === 'no_charge') {
        selectedPadRef.current = padId;
        showToast(
          `Trả lời đúng thêm ${STREAK_FOR_TOWER - sim.streak} câu liên tiếp để nhận Điểm Xây Tháp!`,
        );
      } else if (res.reason === 'max_level') {
        showToast('Tháp này đã đạt cấp tối đa (Lv.3) — Hãy chọn ô đá khác!');
      }
    },
    [showToast],
  );

  const handleQuickBuild = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'playing') return;
    if (sim.towerCharges <= 0) {
      showToast(
        `Cần đúng thêm ${STREAK_FOR_TOWER - sim.streak} câu liên tiếp để nhận Điểm Xây Tháp!`,
      );
      return;
    }
    const pad = findSmartPadForQuickBuild(sim);
    if (!pad) {
      showToast('Tất cả tháp trên bản đồ đã đạt cấp tối đa!');
      return;
    }
    executeTowerAction(pad.id);
  }, [executeTowerAction, showToast]);

  const handleCallNextWave = useCallback(() => {
    const sim = simRef.current;
    if (triggerNextWaveNow(sim)) {
      sfx.pop();
      setHud(snapshotHud(sim));
    }
  }, []);

  const handleFinishEarly = useCallback(() => {
    const sim = simRef.current;
    if (sim.phase !== 'paused' && sim.phase !== 'playing') return;
    sim.phase = 'defeat';
    setHud(snapshotHud(sim));
    handleCompleteRun(sim);
    sfx.complete();
  }, [handleCompleteRun]);

  // Canvas pointer coordinate mapping
  const getPadAtClientPoint = useCallback((clientX: number, clientY: number): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const wx = ((clientX - rect.left) / rect.width) * WORLD_WIDTH;
    const wy = ((clientY - rect.top) / rect.height) * WORLD_HEIGHT;

    let closestId: string | null = null;
    let closestDist = 34;
    for (const pad of BUILD_PADS) {
      const d = Math.hypot(wx - pad.x, wy - pad.y);
      if (d <= closestDist) {
        closestDist = d;
        closestId = pad.id;
      }
    }
    return closestId;
  }, []);

  const handleCanvasMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const padId = getPadAtClientPoint(e.clientX, e.clientY);
      hoveredPadRef.current = padId;
      e.currentTarget.style.cursor = padId ? 'pointer' : 'default';
    },
    [getPadAtClientPoint],
  );

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const padId = getPadAtClientPoint(e.clientX, e.clientY);
      if (padId) {
        executeTowerAction(padId);
      } else {
        selectedPadRef.current = null;
      }
    },
    [executeTowerAction, getPadAtClientPoint],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      const phase = simRef.current.phase;

      if (phase === 'title') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          startFreshRun();
        }
        return;
      }

      if (key === 'm') {
        e.preventDefault();
        toggleMute();
        return;
      }

      if (key === 'escape' || key === 'p') {
        if (phase === 'playing' || phase === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }

      if (key === 'r' && (phase === 'playing' || phase === 'paused' || phase === 'victory' || phase === 'defeat')) {
        e.preventDefault();
        startFreshRun();
        return;
      }

      if (phase !== 'playing') return;

      if (key === '1') setSelectedTowerKind('archer');
      else if (key === '2') setSelectedTowerKind('frost');
      else if (key === '3') setSelectedTowerKind('arcane');
      else if (key === 'a') handlePickOption(0);
      else if (key === 'b') handlePickOption(1);
      else if (key === 'c') handlePickOption(2);
      else if (key === 'd') handlePickOption(3);
      else if (key === ' ') {
        e.preventDefault();
        if (simRef.current.towerCharges > 0) handleQuickBuild();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePickOption, handleQuickBuild, startFreshRun, toggleMute, togglePause]);

  useEffect(() => () => clearAdvanceTimer(), [clearAdvanceTimer]);

  const optionLetters = ['A', 'B', 'C', 'D'] as const;
  const towerList: TowerKind[] = ['archer', 'frost', 'arcane'];
  const hpRatio = hud.citadelHp / Math.max(1, hud.maxCitadelHp);

  return (
    <div className="space-y-3" data-game="knowledge-defense">
      {/* Unified Perimeter Tactical HUD Bar (solid surface, zero blur over canvas) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-white">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Games
          </button>

          <div className="flex items-center gap-2 border-l border-slate-700 pl-3">
            <Swords className="h-4 w-4 text-amber-400" />
            <span className="font-mono-num text-sm font-extrabold">
              Đợt {hud.wave}/{TOTAL_WAVES}
            </span>
            {(hud.waveState === 'grace' || hud.waveState === 'intermission') && hud.phase === 'playing' && (
              <button
                type="button"
                onClick={handleCallNextWave}
                className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400"
              >
                Gọi đợt ngay
              </button>
            )}
          </div>
        </div>

        {/* Center Status Meters: Citadel HP + Score + Defeated */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2" aria-label={`Máu thành trì ${hud.citadelHp} trên ${hud.maxCitadelHp}`}>
            <Heart
              className={`h-4 w-4 ${
                hpRatio > 0.5
                  ? 'text-emerald-400'
                  : hpRatio > 0.25
                    ? 'text-amber-400'
                    : 'text-rose-500'
              }`}
            />
            <div className="flex items-center gap-0.5">
              {Array.from({ length: hud.maxCitadelHp }, (_, i) => (
                <span
                  key={i}
                  className={`h-3 w-1.5 rounded-xs ${
                    i < hud.citadelHp
                      ? hpRatio > 0.5
                        ? 'bg-emerald-400'
                        : hpRatio > 0.25
                          ? 'bg-amber-400'
                          : 'bg-rose-500'
                      : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
            <span className="font-mono-num text-xs font-bold text-slate-200">
              {hud.citadelHp}/{hud.maxCitadelHp}
            </span>
          </div>

          <div className="flex items-center gap-1.5 border-l border-slate-700 pl-3 text-xs font-bold text-amber-300">
            <Trophy className="h-3.5 w-3.5" />
            <span className="font-mono-num">{hud.score}</span>
            <span className="text-slate-400">điểm</span>
          </div>

          <div className="hidden items-center gap-1.5 text-xs font-semibold text-slate-300 sm:flex">
            <Shield className="h-3.5 w-3.5 text-sky-400" />
            <span className="font-mono-num">{hud.towersBuilt}</span> tháp
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSpeedMult((s) => (s === 1 ? 1.5 : 1))}
            title="Tốc độ trận đấu"
            className={`font-mono-num inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
              speedMult === 1.5
                ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <FastForward className="h-3.5 w-3.5" />
            {speedMult}x
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
            title="Âm thanh [M]"
            className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 transition hover:bg-slate-700"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
          </button>

          {(hud.phase === 'playing' || hud.phase === 'paused') && (
            <button
              type="button"
              onClick={togglePause}
              aria-label={hud.phase === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}
              title="Tạm dừng [P / Esc]"
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 transition hover:bg-slate-700"
            >
              {hud.phase === 'paused' ? <Play className="h-4 w-4 text-emerald-400" /> : <Pause className="h-4 w-4" />}
            </button>
          )}

          {hud.phase !== 'title' && (
            <button
              type="button"
              onClick={startFreshRun}
              aria-label="Chơi lại"
              title="Chơi lại [R]"
              className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 transition hover:bg-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live 2D Tower Defense Battlefield Canvas */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-slate-800 bg-[#1a3b2b] shadow-lg">
        <canvas
          ref={canvasRef}
          onPointerMove={handleCanvasMove}
          onPointerLeave={() => {
            hoveredPadRef.current = null;
          }}
          onClick={handleCanvasClick}
          className="block aspect-2/1 w-full max-h-[430px] select-none"
          aria-label="Bản đồ Thủ Thành Tri Thức"
        />

        {/* Compact Non-Blocking Action Toast */}
        {actionToast && hud.phase === 'playing' && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-xl border border-amber-400/70 bg-slate-950/92 px-3.5 py-1.5 text-xs font-bold text-amber-300 shadow-md">
            {actionToast}
          </div>
        )}

        {/* Title Screen Overlay (no backdrop-blur over live canvas) */}
        {hud.phase === 'title' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/76 px-6 text-center text-white">
            <KnowledgeDefenseCrestSvg className="h-20 w-20 drop-shadow-md" />
            <p className="mt-2 text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
              Knowledge Defense · 5 Đợt Quái
            </p>
            <h2 className="mt-1 text-3xl font-black tracking-tight text-white sm:text-4xl">
              Thủ Thành Tri Thức
            </h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-200">
              Trả lời đúng <strong className="text-amber-300">3 câu Từ vựng / Ngữ pháp liên tiếp</strong> để xây hoặc nâng cấp tháp phòng thủ, bảo vệ thành trì và nhận thưởng <strong className="text-emerald-300">XP & Xu nuôi Linh thú</strong>.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={startFreshRun}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-7 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:bg-amber-300"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                Bắt đầu Thủ Thành
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-300">
              <span>Phím tắt: [A–D] Trả lời</span>
              <span>·</span>
              <span>[1–3] Chọn tháp</span>
              <span>·</span>
              <span>[Space] Xây nhanh</span>
              {bestStats.bestScore > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono-num text-amber-300">
                    Kỷ lục: {bestStats.bestScore} điểm (Đợt {bestStats.bestWave}/{TOTAL_WAVES})
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {hud.phase === 'paused' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/82 px-6 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
              Đang tạm dừng
            </p>
            <h3 className="mt-1 text-2xl font-black">Chiến trường đã đóng băng</h3>
            <p className="mt-1 text-xs text-slate-300">
              Đợt {hud.wave}/{TOTAL_WAVES} · Thành trì {hud.citadelHp}/{hud.maxCitadelHp} · {hud.score} điểm
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-sm font-black text-slate-950 transition hover:bg-emerald-400"
              >
                <Play className="h-4 w-4 fill-slate-950" />
                Tiếp tục chiến đấu
              </button>
              <button
                type="button"
                onClick={handleFinishEarly}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:bg-amber-300"
              >
                <Sparkles className="h-4 w-4" />
                Tổng kết & Nhận thưởng
              </button>
              <button
                type="button"
                onClick={startFreshRun}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                Chơi lại
              </button>
            </div>
          </div>
        )}

        {/* Victory / Defeat Outcome Modal */}
        {(hud.phase === 'victory' || hud.phase === 'defeat') && (
          <div
            data-outcome={hud.phase}
            className="absolute inset-0 flex items-center justify-center bg-slate-950/85 p-4 text-white"
          >
            <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
              <p
                className={`text-xs font-extrabold uppercase tracking-[0.2em] ${
                  hud.phase === 'victory'
                    ? 'text-emerald-400'
                    : hud.citadelHp > 0
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              >
                {hud.phase === 'victory'
                  ? 'Chiến thắng rực rỡ!'
                  : hud.citadelHp > 0
                    ? 'Tổng kết trận đấu'
                    : 'Thành trì thất thủ'}
              </p>
              <h3 className="mt-1 text-2xl font-black text-white">
                {finalReward?.rankLabel ||
                  (hud.phase === 'victory' ? 'Chiến Tướng Tri Thức' : 'Cố gắng lần sau!')}
              </h3>

              {/* Compact Run Stats */}
              <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Đợt qua</p>
                  <p className="font-mono-num text-base font-black text-white">
                    {hud.wavesCleared}/{TOTAL_WAVES}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Quái hạ</p>
                  <p className="font-mono-num text-base font-black text-amber-300">
                    {hud.enemiesDefeated}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Trả lời đúng</p>
                  <p className="font-mono-num text-base font-black text-emerald-400">
                    {hud.questionsCorrect}/{hud.questionsAnswered}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400">Điểm số</p>
                  <p className="font-mono-num text-base font-black text-sky-400">{hud.score}</p>
                </div>
              </div>

              {/* Companion Sanctuary Reward Box */}
              <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-950/40 p-3.5">
                <p className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-4 w-4" />
                  Đã gửi thưởng về Vườn Linh Thú
                </p>
                <div className="mt-2 flex items-center justify-center gap-6">
                  <span className="font-mono-num text-lg font-black text-blue-300">
                    +{finalReward?.xp ?? 0} XP Linh thú
                  </span>
                  <span className="font-mono-num inline-flex items-center gap-1 text-lg font-black text-amber-300">
                    <Coins className="h-4 w-4" />+{finalReward?.coins ?? 0} xu
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={startFreshRun}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:bg-amber-300"
                >
                  <RotateCcw className="h-4 w-4" />
                  Chơi lại
                </button>
                <button
                  type="button"
                  onClick={onOpenCompanion}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-500"
                >
                  <Sparkles className="h-4 w-4" />
                  Vào Vườn Linh Thú
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Docked Knowledge Quiz & Tower Command Deck (zero canvas overlap) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#161B22]">
        {/* Top Command Strip: 3-Streak Meter + Tower Charge + Tower Archetype Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          {/* 3-Consecutive Correct Streak Meter */}
          <div className="flex items-center gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Chuỗi Tri Thức (3 đúng = 1 Tháp)
              </p>
              <div className="mt-1 flex items-center gap-1.5" data-streak={hud.streak}>
                {Array.from({ length: STREAK_FOR_TOWER }, (_, idx) => {
                  const filled = idx < hud.streak || (hud.towerCharges > 0 && hud.streak === 0 && answerFeedback?.unlockedTower);
                  return (
                    <span
                      key={idx}
                      className={`font-mono-num flex h-7 w-10 items-center justify-center rounded-lg border text-xs font-black transition ${
                        filled
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-500'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  );
                })}
                <span className="ml-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {hud.towerCharges > 0
                    ? 'Đã mở khóa xây/nâng cấp!'
                    : `Còn ${STREAK_FOR_TOWER - hud.streak} câu đúng`}
                </span>
              </div>
            </div>
          </div>

          {/* Tower Charges & Quick Build CTA */}
          <div className="flex items-center gap-2">
            <div
              data-charges={hud.towerCharges}
              className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-extrabold ${
                hud.towerCharges > 0
                  ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/60 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              <Hammer className="h-4 w-4 text-amber-500" />
              <span>Điểm Xây Tháp:</span>
              <span className="font-mono-num text-sm">{hud.towerCharges}</span>
            </div>

            {hud.towerCharges > 0 && hud.phase === 'playing' && (
              <button
                type="button"
                onClick={handleQuickBuild}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-black text-slate-950 transition hover:bg-amber-400"
              >
                <Zap className="h-3.5 w-3.5" />
                Xây / Nâng cấp nhanh
              </button>
            )}
          </div>

          {/* 3 Tower Archetype Selectors */}
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Chọn loại tháp phòng thủ">
            {towerList.map((kind) => {
              const spec = TOWER_SPECS[kind];
              const active = selectedTowerKind === kind;
              const Icon = kind === 'archer' ? Swords : kind === 'frost' ? Snowflake : Zap;
              return (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedTowerKind(kind);
                    sfx.pop();
                  }}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left transition ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-900 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: spec.accentColor }} />
                  <div className="leading-tight">
                    <p className="text-[11px] font-extrabold">
                      [{spec.hotkey}] {spec.shortName}
                    </p>
                    <p className="hidden text-[10px] text-slate-500 sm:block dark:text-slate-400">
                      {spec.roleLabel.split(' · ')[0]}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Interactive Vocab / Grammar Quiz Deck */}
        {currentQuestion ? (
          <div className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-blue-600 dark:text-blue-400">
                <span>
                  {currentQuestion.source === 'vocab' ? 'Từ vựng' : 'Ngữ pháp'} · {currentQuestion.topic}
                </span>
                {currentQuestion.highlightWord && (
                  <button
                    type="button"
                    onClick={() => speakEnglish(currentQuestion.highlightWord || '')}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Volume2 className="h-3 w-3" />
                    Nghe từ
                  </button>
                )}
              </div>
              {hud.towerCharges > 0 && hud.phase === 'playing' && (
                <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                  Mẹo: Bấm vào ô đá sáng trên bản đồ để xây {TOWER_SPECS[selectedTowerKind].shortName} hoặc bấm tháp cũ để nâng cấp!
                </p>
              )}
            </div>

            <p className="mt-1.5 text-base font-extrabold text-slate-900 dark:text-white">
              {currentQuestion.prompt}
            </p>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {currentQuestion.options.map((optText, idx) => {
                const isPicked = pickedOption === idx;
                const isRight = idx === currentQuestion.correctIndex;
                let btnStyle =
                  'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-blue-400 hover:bg-blue-50/70 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-100 dark:hover:border-blue-500';
                if (pickedOption !== null) {
                  if (isRight) {
                    btnStyle =
                      'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200';
                  } else if (isPicked) {
                    btnStyle =
                      'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-200';
                  } else {
                    btnStyle =
                      'border-slate-200 bg-slate-50/40 text-slate-400 dark:border-slate-800 dark:bg-slate-900/30 dark:text-slate-500';
                  }
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    data-option-index={idx}
                    data-correct={isRight ? 'true' : 'false'}
                    disabled={hud.phase !== 'playing' || pickedOption !== null}
                    onClick={() => handlePickOption(idx)}
                    className={`flex min-h-[46px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-bold transition disabled:cursor-default ${btnStyle}`}
                  >
                    <span className="font-mono-num flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900/10 text-xs font-black dark:bg-white/10">
                      {optionLetters[idx]}
                    </span>
                    <span className="leading-snug">{optText}</span>
                  </button>
                );
              })}
            </div>

            {answerFeedback && (
              <div
                className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                  answerFeedback.correct
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                <span>
                  <strong>
                    {answerFeedback.unlockedTower
                      ? 'Chính xác! +1 Điểm Xây Tháp — '
                      : answerFeedback.correct
                        ? 'Chính xác! '
                        : 'Chưa đúng (Chuỗi về 0/3) — '}
                  </strong>
                  {answerFeedback.explanation}
                </span>
                <button
                  type="button"
                  onClick={handleNextQuestionNow}
                  className="shrink-0 font-bold underline"
                >
                  Câu tiếp →
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Đang nạp bộ câu hỏi Từ vựng & Ngữ pháp...</p>
        )}
      </section>
    </div>
  );
}
