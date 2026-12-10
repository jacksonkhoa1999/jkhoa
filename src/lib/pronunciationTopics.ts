import type { VocabSet, VocabWord } from '../types';
import { scorePronunciation } from './engine';

export type PronunciationAttemptSource = 'recording' | 'simulation';

export interface PronunciationEvaluationOutcome {
  shouldScore: boolean;
  passed: boolean;
  awardXp: number;
  result: { score: number; marks: boolean[]; tokens: string[] } | null;
}

/**
 * Only real microphone recordings ("Bắt đầu thu âm") are measured, scored, and eligible for XP.
 * Voice simulation ("Mô phỏng giọng đọc") is strictly a listening/waveform reference and never scores or awards XP.
 */
export function evaluatePronunciationAttempt(
  targetText: string,
  spokenText: string,
  source: PronunciationAttemptSource,
): PronunciationEvaluationOutcome {
  if (source !== 'recording') {
    return {
      shouldScore: false,
      passed: false,
      awardXp: 0,
      result: null,
    };
  }
  const scored = scorePronunciation(targetText, spokenText);
  const passed = scored.score >= 75;
  const awardXp = scored.score >= 85 ? 15 : passed ? 10 : 0;
  return {
    shouldScore: true,
    passed,
    awardXp,
    result: scored,
  };
}

export interface PronunciationWordItem {
  word: VocabWord;
  setId: string;
  setTitle: string;
}

export interface PronunciationTopicSummary {
  id: string;
  title: string;
  totalWords: number;
  practicedCount: number;
}

export interface PronunciationWordGroup {
  setId: string;
  title: string;
  items: PronunciationWordItem[];
}

/**
 * Pick the initial topic for Pronunciation Lab:
 * prefer the first teacher-created topic that has at least 1 word,
 * falling back to the first topic or 'all' when no topics exist.
 */
export function getInitialPronunciationTopicId(vocabSets: VocabSet[]): string {
  const firstWithWords = vocabSets.find((s) => s.words.length > 0);
  if (firstWithWords) return firstWithWords.id;
  return vocabSets[0]?.id || 'all';
}

/**
 * Resolve the effective topic selection when vocabSets change (e.g., teacher deletes a topic).
 * Explicitly selected topics that still exist (even if empty) are preserved.
 */
export function resolvePronunciationTopicSelection(
  vocabSets: VocabSet[],
  requestedTopicId: string,
): string {
  if (requestedTopicId === 'all') {
    return vocabSets.length === 1 ? vocabSets[0].id : 'all';
  }
  if (vocabSets.some((s) => s.id === requestedTopicId)) {
    return requestedTopicId;
  }
  return getInitialPronunciationTopicId(vocabSets);
}

/**
 * Build per-topic summary metadata for all teacher-created vocabulary topics.
 */
export function buildPronunciationTopicSummaries(
  vocabSets: VocabSet[],
  practicedWordIds: ReadonlySet<string>,
): PronunciationTopicSummary[] {
  return vocabSets.map((set) => {
    let practicedCount = 0;
    for (const w of set.words) {
      if (practicedWordIds.has(w.id)) practicedCount += 1;
    }
    return {
      id: set.id,
      title: set.title,
      totalWords: set.words.length,
      practicedCount,
    };
  });
}

/**
 * Get the strictly topic-scoped list of pronunciation words for the chosen topic (or all topics).
 */
export function getPronunciationTopicWords(
  vocabSets: VocabSet[],
  effectiveTopicId: string,
): PronunciationWordItem[] {
  if (effectiveTopicId === 'all') {
    return vocabSets.flatMap((set) =>
      set.words.map((word) => ({
        word,
        setId: set.id,
        setTitle: set.title,
      })),
    );
  }
  const found = vocabSets.find((s) => s.id === effectiveTopicId);
  if (!found) return [];
  return found.words.map((word) => ({
    word,
    setId: found.id,
    setTitle: found.title,
  }));
}

/**
 * Group pronunciation words by topic so viewing "Tất cả chủ đề" keeps each teacher topic clearly separated.
 */
export function groupPronunciationWordsByTopic(
  items: PronunciationWordItem[],
): PronunciationWordGroup[] {
  const groups: PronunciationWordGroup[] = [];
  const byId = new Map<string, PronunciationWordGroup>();
  for (const item of items) {
    let group = byId.get(item.setId);
    if (!group) {
      group = { setId: item.setId, title: item.setTitle, items: [] };
      byId.set(item.setId, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/**
 * Step cleanly to the previous or next word inside the currently active topic.
 */
export function stepPronunciationWordId(
  items: PronunciationWordItem[],
  currentWordId: string,
  delta: -1 | 1,
): string {
  if (items.length === 0) return '';
  const idx = items.findIndex((item) => item.word.id === currentWordId);
  const baseIdx = idx >= 0 ? idx : 0;
  const nextIdx = (baseIdx + delta + items.length) % items.length;
  return items[nextIdx].word.id;
}
