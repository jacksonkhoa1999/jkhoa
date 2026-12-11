import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyQuizAnswerToSim,
  applyTowerActionOnPad,
  BUILD_PADS,
  buildDefenseQuestionPool,
  calculateDefenseReward,
  createInitialSimulation,
  evaluateQuizStreak,
  findSmartPadForQuickBuild,
  MAX_TOWER_LEVEL,
  stepDefenseSimulation,
  STREAK_FOR_TOWER,
  TOTAL_PATH_LENGTH,
  TOTAL_WAVES,
  triggerNextWaveNow,
} from './knowledgeDefense.ts';
import type { QuestionBankItem, VocabSet } from '../types.ts';

describe('Knowledge Defense — 3-Streak Tower Charge Rule', () => {
  it('grants +1 tower charge after 3 consecutive correct answers and resets streak to 0', () => {
    const r1 = evaluateQuizStreak(0, 0, 0, 0, 0, true);
    assert.equal(r1.streak, 1);
    assert.equal(r1.towerCharges, 0);
    assert.equal(r1.unlockedTowerCharge, false);

    const r2 = evaluateQuizStreak(r1.streak, r1.bestStreak, r1.towerCharges, r1.questionsAnswered, r1.questionsCorrect, true);
    assert.equal(r2.streak, 2);
    assert.equal(r2.towerCharges, 0);
    assert.equal(r2.unlockedTowerCharge, false);

    const r3 = evaluateQuizStreak(r2.streak, r2.bestStreak, r2.towerCharges, r2.questionsAnswered, r2.questionsCorrect, true);
    assert.equal(r3.streak, 0);
    assert.equal(r3.bestStreak, STREAK_FOR_TOWER);
    assert.equal(r3.towerCharges, 1);
    assert.equal(r3.unlockedTowerCharge, true);
    assert.equal(r3.questionsCorrect, 3);
  });

  it('resets streak to 0 on wrong answer while preserving already-earned tower charges', () => {
    const rWrong = evaluateQuizStreak(2, 3, 2, 5, 4, false);
    assert.equal(rWrong.streak, 0);
    assert.equal(rWrong.towerCharges, 2);
    assert.equal(rWrong.unlockedTowerCharge, false);
    assert.equal(rWrong.questionsAnswered, 6);
    assert.equal(rWrong.questionsCorrect, 4);
  });
});

describe('Knowledge Defense — Tower Build & Upgrade Lifecycle', () => {
  it('builds a Lv 1 tower on an empty pad and upgrades up to Lv 3, spending 1 charge each time', () => {
    const sim = createInitialSimulation('playing');
    // Cannot build with 0 charges
    const failNoCharge = applyTowerActionOnPad(sim, BUILD_PADS[0].id, 'archer');
    assert.equal(failNoCharge.ok, false);
    assert.equal(failNoCharge.reason, 'no_charge');

    // Earn 4 charges via 12 consecutive correct answers
    for (let i = 0; i < 12; i += 1) {
      applyQuizAnswerToSim(sim, true);
    }
    assert.equal(sim.towerCharges, 4);

    // Build Lv 1
    const built = applyTowerActionOnPad(sim, BUILD_PADS[0].id, 'frost');
    assert.equal(built.ok, true);
    assert.equal(built.action, 'built');
    assert.equal(built.tower?.level, 1);
    assert.equal(sim.towerCharges, 3);
    assert.equal(sim.towersBuilt, 1);

    // Upgrade Lv 2 -> Lv 3
    const up2 = applyTowerActionOnPad(sim, BUILD_PADS[0].id, 'frost');
    assert.equal(up2.ok, true);
    assert.equal(up2.action, 'upgraded');
    assert.equal(up2.tower?.level, 2);

    const up3 = applyTowerActionOnPad(sim, BUILD_PADS[0].id, 'frost');
    assert.equal(up3.ok, true);
    assert.equal(up3.tower?.level, MAX_TOWER_LEVEL);
    assert.equal(sim.towersUpgraded, 2);
    assert.equal(sim.towerCharges, 1);

    // Block upgrade past Lv 3 without consuming charge
    const failMax = applyTowerActionOnPad(sim, BUILD_PADS[0].id, 'frost');
    assert.equal(failMax.ok, false);
    assert.equal(failMax.reason, 'max_level');
    assert.equal(sim.towerCharges, 1);
  });

  it('findSmartPadForQuickBuild picks empty pads first, then lowest-level upgradable tower', () => {
    const sim = createInitialSimulation('playing');
    sim.towerCharges = BUILD_PADS.length + 2;
    const firstPad = findSmartPadForQuickBuild(sim);
    assert.ok(firstPad);

    for (const pad of BUILD_PADS) {
      applyTowerActionOnPad(sim, pad.id, 'archer');
    }
    assert.equal(sim.towers.length, BUILD_PADS.length);
    const upgradePad = findSmartPadForQuickBuild(sim);
    assert.ok(upgradePad);
    const res = applyTowerActionOnPad(sim, upgradePad.id, 'archer');
    assert.equal(res.ok, true);
    assert.equal(res.action, 'upgraded');
  });
});

describe('Knowledge Defense — Combat, Waves, Defeat & Victory', () => {
  it('spawns enemies, fires frost/archer/arcane projectiles, and defeats wave 1 enemies', () => {
    const sim = createInitialSimulation('playing');
    sim.towerCharges = 3;
    applyTowerActionOnPad(sim, 'pad-1', 'archer');
    applyTowerActionOnPad(sim, 'pad-3', 'frost');
    applyTowerActionOnPad(sim, 'pad-5', 'arcane');

    triggerNextWaveNow(sim);
    let sawProjectile = false;
    let sawKill = false;
    for (let tick = 0; tick < 800; tick += 1) {
      const events = stepDefenseSimulation(sim, 0.05);
      if (sim.projectiles.length > 0) sawProjectile = true;
      if (events.includes('enemy_ko')) sawKill = true;
      if (sim.wavesCleared >= 1) break;
    }
    assert.equal(sawProjectile, true);
    assert.equal(sawKill, true);
    assert.ok(sim.wavesCleared >= 1, 'Expected wave 1 to be cleared by 3 towers');
  });

  it('reduces citadel HP and transitions to defeat when undefended enemies breach', () => {
    const sim = createInitialSimulation('playing');
    sim.citadelHp = 2;
    triggerNextWaveNow(sim);
    let defeated = false;
    for (let tick = 0; tick < 1200; tick += 1) {
      const events = stepDefenseSimulation(sim, 0.05);
      if (events.includes('defeat')) {
        defeated = true;
        break;
      }
    }
    assert.equal(defeated, true);
    assert.equal(sim.phase, 'defeat');
    assert.equal(sim.citadelHp, 0);
  });

  it('transitions to victory after clearing the final wave', () => {
    const sim = createInitialSimulation('playing');
    sim.wave = TOTAL_WAVES;
    sim.waveState = 'clearing';
    sim.spawnQueue = [];
    sim.enemies = [];
    const events = stepDefenseSimulation(sim, 0.05);
    assert.equal(sim.phase, 'victory');
    assert.equal(sim.wavesCleared, TOTAL_WAVES);
    assert.ok(events.includes('victory'));
    assert.ok(TOTAL_PATH_LENGTH > 900);
  });
});

describe('Knowledge Defense — Question Pool & Companion Rewards', () => {
  it('builds mixed vocab & grammar questions from app state', () => {
    const vocabSets: VocabSet[] = [
      {
        id: 'set-1',
        title: 'Unit 1',
        topic: 'Gia đình',
        partName: 'Part 1',
        hue: 210,
        sortOrder: 0,
        words: [
          { id: 'w1', setId: 'set-1', word: 'brother', ipa: '/ˈbrʌð.ər/', syllables: [], meaning: 'anh/em trai', example: '' },
          { id: 'w2', setId: 'set-1', word: 'sister', ipa: '/ˈsɪs.tər/', syllables: [], meaning: 'chị/em gái', example: '' },
          { id: 'w3', setId: 'set-1', word: 'mother', ipa: '/ˈmʌð.ər/', syllables: [], meaning: 'mẹ', example: '' },
          { id: 'w4', setId: 'set-1', word: 'father', ipa: '/ˈfɑː.ðər/', syllables: [], meaning: 'bố', example: '' },
        ],
      },
    ];
    const bank: QuestionBankItem[] = [
      {
        id: 'q1',
        subject: 'Tiếng Anh',
        topic: 'Thì Hiện Tại',
        categoryTag: 'Ngữ pháp',
        level: 'nb',
        type: 'mcq',
        prompt: 'He _____ to school every day.',
        options: { A: 'go', B: 'goes', C: 'going', D: 'went' },
        answer: 'B',
        explanation: 'Ngôi 3 số ít chia goes.',
        createdAt: 1,
      },
    ];

    const pool = buildDefenseQuestionPool(vocabSets, bank, 42);
    assert.ok(pool.length >= 5);
    assert.ok(pool.some((q) => q.source === 'vocab'));
    assert.ok(pool.some((q) => q.source === 'grammar'));
    for (const q of pool) {
      assert.equal(q.options.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    }
  });

  it('awards generous companion XP and coins on victory and fair effort rewards on defeat', () => {
    const winReward = calculateDefenseReward({
      phase: 'victory',
      wavesCleared: 5,
      enemiesDefeated: 42,
      questionsCorrect: 18,
      citadelHp: 9,
    });
    assert.ok(winReward.xp > 180);
    assert.ok(winReward.coins > 120);
    assert.equal(winReward.rankLabel, 'Huyền Thoại Thành Trì');

    const defeatReward = calculateDefenseReward({
      phase: 'defeat',
      wavesCleared: 2,
      enemiesDefeated: 12,
      questionsCorrect: 7,
      citadelHp: 0,
    });
    assert.ok(defeatReward.xp >= 50);
    assert.ok(defeatReward.coins >= 40);
  });
});
