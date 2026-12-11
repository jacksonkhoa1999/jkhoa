import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOMB_INITIAL_SECONDS,
  buildGrammarBombPool,
  calculateGrammarBombReward,
  createInitialBombSimulation,
  cutBombWire,
  DEFUSE_TRANSITION_SECONDS,
  stepGrammarBomb,
  WRONG_WIRE_PENALTY_SECONDS,
} from './grammarBomb.ts';
import type { QuestionBankItem } from '../types.ts';

describe('Grammar Bomb — 15s Countdown & -4s Wrong Wire Penalty', () => {
  it('starts every bomb at 15 seconds and deducts 4 seconds immediately on a wrong wire cut', () => {
    const sim = createInitialBombSimulation('playing', 5);
    assert.equal(sim.timeLeft, BOMB_INITIAL_SECONDS);

    // Let 1.5 seconds pass
    stepGrammarBomb(sim, 0.05);
    assert.ok(sim.timeLeft < 15);
    const beforeWrong = sim.timeLeft;

    const wrongRes = cutBombWire(sim, 0, { correctIndex: 2 });
    assert.equal(wrongRes.handled, true);
    assert.equal(wrongRes.correct, false);
    assert.equal(wrongRes.detonated, false);
    assert.equal(wrongRes.penaltySeconds, WRONG_WIRE_PENALTY_SECONDS);
    assert.ok(Math.abs(sim.timeLeft - (beforeWrong - 4)) < 0.01);
    assert.deepEqual(sim.cutWrongIndices, [0]);
    assert.equal(sim.wrongCuts, 1);

    // Cutting the same already-snipped wrong wire again is ignored (no double penalty)
    const repeatRes = cutBombWire(sim, 0, { correctIndex: 2 });
    assert.equal(repeatRes.handled, false);
    assert.equal(sim.wrongCuts, 1);
  });

  it('detonates immediately if a -4s penalty pushes remaining time to 0', () => {
    const sim = createInitialBombSimulation('playing', 5);
    sim.timeLeft = 3.2;

    const res = cutBombWire(sim, 1, { correctIndex: 3 });
    assert.equal(res.handled, true);
    assert.equal(res.correct, false);
    assert.equal(res.detonated, true);
    assert.equal(sim.timeLeft, 0);
    assert.equal(sim.phase, 'detonated');
    assert.ok(res.events.includes('bomb_explode'));
  });

  it('detonates cleanly when the 15-second timer naturally expires to 0', () => {
    const sim = createInitialBombSimulation('playing', 3);
    sim.timeLeft = 0.08;

    stepGrammarBomb(sim, 0.05);
    assert.equal(sim.phase, 'playing');
    const events = stepGrammarBomb(sim, 0.05);
    assert.equal(sim.phase, 'detonated');
    assert.equal(sim.timeLeft, 0);
    assert.ok(events.includes('bomb_explode'));
  });
});

describe('Grammar Bomb — Defusal, Combo & Mission Victory', () => {
  it('defuses bomb on correct wire, awards score + combo, resets to 15s for next bomb, and triggers victory after final bomb', () => {
    const sim = createInitialBombSimulation('playing', 2);
    sim.timeLeft = 11.0;

    // Bomb 1 defused
    const r1 = cutBombWire(sim, 2, { correctIndex: 2 });
    assert.equal(r1.handled, true);
    assert.equal(r1.correct, true);
    assert.equal(sim.phase, 'defused_transition');
    assert.equal(sim.bombsDefused, 1);
    assert.equal(sim.combo, 1);
    assert.ok((r1.pointsEarned ?? 0) >= 200);

    // Advance transition -> Bomb 2 starts fresh at 15s
    for (let i = 0; i < 30 && sim.phase === 'defused_transition'; i += 1) {
      stepGrammarBomb(sim, DEFUSE_TRANSITION_SECONDS / 25);
    }
    assert.equal(sim.phase, 'playing');
    assert.equal(sim.bombIndex, 1);
    assert.equal(sim.timeLeft, BOMB_INITIAL_SECONDS);
    assert.deepEqual(sim.cutWrongIndices, []);

    // Bomb 2 defused -> transitions to victory
    cutBombWire(sim, 0, { correctIndex: 0 });
    assert.equal(sim.combo, 2);
    let sawVictory = false;
    for (let i = 0; i < 30; i += 1) {
      const ev = stepGrammarBomb(sim, DEFUSE_TRANSITION_SECONDS / 25);
      if (ev.includes('mission_victory')) sawVictory = true;
    }
    assert.equal(sawVictory, true);
    assert.equal(sim.phase, 'victory');
    assert.equal(sim.bombsDefused, 2);
  });
});

describe('Grammar Bomb — Question Pool & Vườn Linh Thú Rewards', () => {
  it('merges teacher grammar fill-in-the-blank items with curated grammar pool', () => {
    const bank: QuestionBankItem[] = [
      {
        id: 'q-gram-1',
        subject: 'Tiếng Anh',
        topic: 'Chia thì',
        categoryTag: 'Ngữ pháp',
        level: 'nb',
        type: 'mcq',
        prompt: 'She _____ to Da Nang twice this year.',
        options: { A: 'goes', B: 'has been', C: 'went', D: 'is going' },
        answer: 'B',
        explanation: 'Trải nghiệm đến hiện tại dùng Hiện tại hoàn thành.',
        createdAt: 1,
      },
    ];
    const pool = buildGrammarBombPool(bank, 12345);
    assert.ok(pool.length >= 15);
    assert.ok(pool.some((q) => q.id === 'gb-bank-q-gram-1'));
    for (const q of pool) {
      assert.equal(q.options.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    }
  });

  it('awards XP and coins for Vườn Linh Thú on both victory and partial runs', () => {
    const winReward = calculateGrammarBombReward({
      phase: 'victory',
      bombsDefused: 10,
      bestCombo: 10,
      totalTimeSaved: 95,
      wrongCuts: 0,
    });
    assert.ok(winReward.xp >= 200);
    assert.ok(winReward.coins >= 150);
    assert.equal(winReward.rankLabel, 'Bậc Thầy Gỡ Bom Hoàn Hảo');

    const partialReward = calculateGrammarBombReward({
      phase: 'detonated',
      bombsDefused: 3,
      bestCombo: 2,
      totalTimeSaved: 22,
      wrongCuts: 2,
    });
    assert.ok(partialReward.xp >= 35);
    assert.ok(partialReward.coins >= 25);

    const zeroReward = calculateGrammarBombReward({
      phase: 'detonated',
      bombsDefused: 0,
      bestCombo: 0,
      totalTimeSaved: 0,
      wrongCuts: 3,
    });
    assert.equal(zeroReward.xp, 0);
    assert.equal(zeroReward.coins, 0);
  });
});
