import test from 'node:test';
import assert from 'node:assert/strict';
import type { VocabSet } from '../types';
import {
  buildPronunciationTopicSummaries,
  evaluatePronunciationAttempt,
  getInitialPronunciationTopicId,
  getPronunciationTopicWords,
  groupPronunciationWordsByTopic,
  resolvePronunciationTopicSelection,
  stepPronunciationWordId,
} from './pronunciationTopics';

function makeSet(id: string, title: string, words: string[]): VocabSet {
  return {
    id,
    title,
    topic: title,
    partName: title,
    hue: 210,
    sortOrder: 1,
    words: words.map((w, idx) => ({
      id: `${id}-w${idx + 1}`,
      setId: id,
      word: w,
      ipa: `/${w}/`,
      syllables: [{ text: w.toUpperCase(), stressed: true }],
      meaning: `nghĩa ${w}`,
      example: `Example with ${w}.`,
    })),
  };
}

test('getInitialPronunciationTopicId prefers the first non-empty teacher topic', () => {
  const sets = [
    makeSet('empty', 'Chủ đề trống', []),
    makeSet('unit-1', 'Unit 1: School', ['library', 'notebook']),
    makeSet('unit-2', 'Unit 2: Travel', ['airport']),
  ];
  assert.equal(getInitialPronunciationTopicId(sets), 'unit-1');
  assert.equal(getInitialPronunciationTopicId([makeSet('empty', 'Trống', [])]), 'empty');
  assert.equal(getInitialPronunciationTopicId([]), 'all');
});

test('resolvePronunciationTopicSelection preserves selected existing topic (even empty) and falls back if deleted', () => {
  const sets = [
    makeSet('unit-1', 'Unit 1: School', ['library']),
    makeSet('empty', 'Unit 2: Empty', []),
  ];
  assert.equal(resolvePronunciationTopicSelection(sets, 'empty'), 'empty');
  assert.equal(resolvePronunciationTopicSelection(sets, 'all'), 'all');
  assert.equal(resolvePronunciationTopicSelection(sets, 'deleted-id'), 'unit-1');
  assert.equal(resolvePronunciationTopicSelection([sets[0]], 'all'), 'unit-1');
});

test('getPronunciationTopicWords strictly scopes words to selected teacher topic and groups all topics cleanly', () => {
  const sets = [
    makeSet('unit-1', 'Unit 1: School', ['library', 'notebook']),
    makeSet('unit-2', 'Unit 2: Travel', ['airport']),
  ];

  const unit1Words = getPronunciationTopicWords(sets, 'unit-1');
  assert.deepEqual(
    unit1Words.map((i) => i.word.word),
    ['library', 'notebook'],
  );
  assert.ok(unit1Words.every((i) => i.setTitle === 'Unit 1: School'));

  const unit2Words = getPronunciationTopicWords(sets, 'unit-2');
  assert.deepEqual(
    unit2Words.map((i) => i.word.word),
    ['airport'],
  );

  const allItems = getPronunciationTopicWords(sets, 'all');
  const groups = groupPronunciationWordsByTopic(allItems);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].title, 'Unit 1: School');
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[1].title, 'Unit 2: Travel');
  assert.equal(groups[1].items.length, 1);
});

test('buildPronunciationTopicSummaries counts total and practiced words per teacher topic', () => {
  const sets = [
    makeSet('unit-1', 'Unit 1: School', ['library', 'notebook']),
    makeSet('unit-2', 'Unit 2: Travel', ['airport']),
  ];
  const practiced = new Set(['unit-1-w2', 'unit-2-w1']);
  const summaries = buildPronunciationTopicSummaries(sets, practiced);
  assert.deepEqual(summaries, [
    { id: 'unit-1', title: 'Unit 1: School', totalWords: 2, practicedCount: 1 },
    { id: 'unit-2', title: 'Unit 2: Travel', totalWords: 1, practicedCount: 1 },
  ]);
});

test('stepPronunciationWordId wraps smoothly forward and backward within a topic', () => {
  const sets = [makeSet('unit-1', 'Unit 1', ['alpha', 'beta', 'gamma'])];
  const items = getPronunciationTopicWords(sets, 'unit-1');

  assert.equal(stepPronunciationWordId(items, 'unit-1-w1', 1), 'unit-1-w2');
  assert.equal(stepPronunciationWordId(items, 'unit-1-w3', 1), 'unit-1-w1');
  assert.equal(stepPronunciationWordId(items, 'unit-1-w1', -1), 'unit-1-w3');
  assert.equal(stepPronunciationWordId(items, 'unknown', 1), 'unit-1-w2');
  assert.equal(stepPronunciationWordId([], 'unit-1-w1', 1), '');
});

test('evaluatePronunciationAttempt never scores or awards XP for voice simulation, only real recordings', () => {
  const sim = evaluatePronunciationAttempt('astronaut', 'astronaut', 'simulation');
  assert.equal(sim.shouldScore, false);
  assert.equal(sim.passed, false);
  assert.equal(sim.awardXp, 0);
  assert.equal(sim.result, null);

  const recPerfect = evaluatePronunciationAttempt('astronaut', 'astronaut', 'recording');
  assert.equal(recPerfect.shouldScore, true);
  assert.equal(recPerfect.passed, true);
  assert.equal(recPerfect.awardXp, 15);
  assert.equal(recPerfect.result?.score, 100);

  const recLow = evaluatePronunciationAttempt('astronaut', 'completely different', 'recording');
  assert.equal(recLow.shouldScore, true);
  assert.equal(recLow.passed, false);
  assert.equal(recLow.awardXp, 0);
  assert.ok((recLow.result?.score ?? 100) < 75);
});
