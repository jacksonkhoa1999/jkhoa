import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import type { VocabSet } from '../types';
import {
  buildSampleVocabExcelBytes,
  buildVocabSetExcelBytes,
  buildVocabWordsFromRows,
  clearVocabWordsInSet,
  ensureVocabTopicSet,
  importVocabRowsGroupedByTopic,
  mergeVocabSetsIntoTopic,
  moveVocabWordToTopic,
  parseVocabExcelWorkbook,
  parseVocabImportGrid,
  removeVocabSetsByIds,
  removeVocabWordsByIds,
  renameVocabSetTopic,
  updateVocabWordInSet,
  upsertVocabWordByTopic,
} from './vocabImport';

function makeSeedSets(): VocabSet[] {
  return [
    {
      id: 'vs-1',
      title: 'Unit 1: Family Life',
      topic: 'Unit 1: Family Life',
      partName: 'Chủ đề 1',
      hue: 210,
      sortOrder: 1,
      words: [
        {
          id: 'w1',
          setId: 'vs-1',
          word: 'breadwinner',
          ipa: '/ˈbred.wɪn.ər/',
          syllables: [{ text: 'BREAD', stressed: true }, { text: 'winner', stressed: false }],
          meaning: 'trụ cột gia đình',
          example: 'My mother is the breadwinner.',
        },
      ],
    },
    {
      id: 'vs-2',
      title: 'Unit 2: Green Living',
      topic: 'Unit 2: Green Living',
      partName: 'Chủ đề 2',
      hue: 158,
      sortOrder: 2,
      words: [
        {
          id: 'w2',
          setId: 'vs-2',
          word: 'recycle',
          ipa: '/ˌriːˈsaɪ.kəl/',
          syllables: [{ text: 're', stressed: false }, { text: 'CYCLE', stressed: true }],
          meaning: 'tái chế',
          example: 'We recycle plastic bottles.',
        },
      ],
    },
  ];
}

test('buildSampleVocabExcelBytes and parseVocabExcelWorkbook round-trip with Chủ đề column', () => {
  const bytes = buildSampleVocabExcelBytes();
  const wb = parseVocabExcelWorkbook(bytes);
  assert.equal(wb.sheets.length, 1);
  assert.equal(wb.defaultSheetName, 'MauTuVung');
  const rows = wb.sheets[0].parsed.rows;
  assert.equal(rows.length, 4);
  assert.equal(rows[0].setTitle, 'Unit 3: Environment');
  assert.equal(rows[0].word, 'sustainable');
  assert.equal(rows[0].ipa, '/səˈsteɪ.nə.bəl/');
  assert.equal(rows[0].meaning, 'bền vững, thân thiện môi trường');
  assert.equal(rows[2].setTitle, 'Unit 4: Technology & Teamwork');
  assert.equal(rows[2].word, 'collaborate');
});

test('parseVocabExcelWorkbook handles school title banners, STT column, and duplicate skipping', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['BỘ TỪ VỰNG UNIT 4: CÔNG NGHỆ'],
    [''],
    ['STT', 'Từ vựng', 'IPA', 'Nghĩa tiếng Việt', 'Ví dụ'],
    ['1', 'algorithm', '/ˈæl.ɡə.rɪ.ðəm/', 'thuật toán', 'The search algorithm is fast.'],
    ['2', 'sustainable', '/səˈsteɪ.nə.bəl/', 'bền vững', 'Sustainable tech saves power.'],
    ['3', 'algorithm', '/ˈæl.ɡə.rɪ.ðəm/', 'thuật toán trùng', 'Duplicate should skip.'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Unit4');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array;

  const parsedWb = parseVocabExcelWorkbook(buf);
  assert.equal(parsedWb.defaultSheetName, 'Unit4');
  assert.equal(parsedWb.sheets[0].parsed.rows.length, 3);

  const built = buildVocabWordsFromRows(parsedWb.sheets[0].parsed.rows, 'vs-unit4');
  assert.equal(built.words.length, 2);
  assert.equal(built.skippedDuplicates, 1);
  assert.equal(built.words[0].word, 'algorithm');
  assert.ok(built.words[0].syllables.length >= 1);
});

test('parseVocabImportGrid handles 2-column headerless word-meaning sheets and export sanitizes formulas', () => {
  const parsed = parseVocabImportGrid([
    ['innovate', 'đổi mới, sáng tạo'],
    ['heritage', 'di sản'],
  ]);
  assert.equal(parsed.hasHeader, false);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].word, 'innovate');
  assert.equal(parsed.rows[0].meaning, 'đổi mới, sáng tạo');

  const exportBytes = buildVocabSetExcelBytes({
    id: 'vs-1',
    title: 'Test Topic',
    topic: 'Test Topic',
    partName: 'Phần 1',
    hue: 210,
    sortOrder: 1,
    words: [
      {
        id: 'w1',
        setId: 'vs-1',
        word: '=HYPERLINK("bad")',
        ipa: '/bad/',
        syllables: [{ text: 'BAD', stressed: true }],
        meaning: 'nghĩa',
        example: 'ex',
      },
    ],
  });
  const readBack = XLSX.read(exportBytes, { type: 'array' });
  const rows = XLSX.utils.sheet_to_json<string[]>(readBack.Sheets[readBack.SheetNames[0]], { header: 1 });
  assert.equal(rows[0][0], 'Chủ đề');
  assert.equal(rows[1][0], 'Test Topic');
  assert.equal(rows[1][1], "'=HYPERLINK(\"bad\")");
});

test('upsertVocabWordByTopic creates new topic and auto-merges into matching topic without duplicating', () => {
  const initial = makeSeedSets();

  // Add to a brand new topic
  const step1 = upsertVocabWordByTopic(initial, 'Unit 5: Global Warming', {
    word: 'emission',
    meaning: 'khí thải',
  });
  assert.equal(step1.createdNewTopic, true);
  assert.equal(step1.duplicateWord, false);
  assert.equal(step1.vocabSets.length, 3);
  assert.equal(step1.vocabSets[2].title, 'Unit 5: Global Warming');
  assert.equal(step1.vocabSets[2].words.length, 1);

  // Add another word using same topic name with different case/spacing -> merges into same topic!
  const step2 = upsertVocabWordByTopic(step1.vocabSets, '  unit 5: global warming ', {
    word: 'renewable',
    meaning: 'có thể tái tạo',
  });
  assert.equal(step2.createdNewTopic, false);
  assert.equal(step2.targetSetId, step1.targetSetId);
  assert.equal(step2.vocabSets.length, 3);
  assert.equal(step2.vocabSets[2].words.length, 2);

  // Adding duplicate word into same topic is rejected cleanly
  const step3 = upsertVocabWordByTopic(step2.vocabSets, 'Unit 5: Global Warming', {
    word: 'EMISSION',
    meaning: 'khí thải trùng',
  });
  assert.equal(step3.duplicateWord, true);
  assert.equal(step3.vocabSets[2].words.length, 2);

  // ensureVocabTopicSet reuses existing topic instead of creating duplicate
  const ensured = ensureVocabTopicSet(step2.vocabSets, 'UNIT 1: FAMILY LIFE');
  assert.equal(ensured.createdNew, false);
  assert.equal(ensured.setId, 'vs-1');
});

test('importVocabRowsGroupedByTopic supports single unified topic AND strict per-column grouping', () => {
  const sampleWb = parseVocabExcelWorkbook(buildSampleVocabExcelBytes());
  const sampleRows = sampleWb.sheets[0].parsed.rows;

  // Mode 1: single_topic merges ALL rows into 1 shared topic (zero cross-topic scatter)
  const singleRes = importVocabRowsGroupedByTopic(makeSeedSets(), sampleRows, {
    mode: 'single_topic',
    sharedTopicName: 'Ôn thi giữa kỳ',
  });
  assert.equal(singleRes.totalAdded, 4);
  assert.equal(singleRes.summary.length, 1);
  assert.equal(singleRes.vocabSets.length, 3);
  const unified = singleRes.vocabSets.find((s) => s.title === 'Ôn thi giữa kỳ');
  assert.ok(unified);
  assert.equal(unified.words.length, 4);
  assert.ok(unified.words.every((w) => w.setId === unified.id));

  // Mode 2: by_column isolates each topic strictly according to the Chủ đề column
  const byColRes = importVocabRowsGroupedByTopic(makeSeedSets(), sampleRows, {
    mode: 'by_column',
    sharedTopicName: 'Mặc định',
  });
  assert.equal(byColRes.totalAdded, 4);
  assert.equal(byColRes.summary.length, 2);
  assert.equal(byColRes.vocabSets.length, 4);
  const envSet = byColRes.vocabSets.find((s) => s.title === 'Unit 3: Environment');
  const techSet = byColRes.vocabSets.find((s) => s.title === 'Unit 4: Technology & Teamwork');
  assert.equal(envSet?.words.length, 2);
  assert.equal(techSet?.words.length, 2);
  assert.ok(envSet?.words.every((w) => w.word === 'sustainable' || w.word === 'resilient'));
  assert.ok(techSet?.words.every((w) => w.word === 'collaborate' || w.word === 'breakthrough'));
});

test('mergeVocabSetsIntoTopic consolidates multiple topics, deduplicates words, and updates setId', () => {
  const sets = makeSeedSets();
  // Add a duplicate word 'recycle' to vs-1 so merge deduplication is tested
  sets[0].words.push({
    id: 'w-dup',
    setId: 'vs-1',
    word: 'Recycle',
    ipa: '/ˌriːˈsaɪ.kəl/',
    syllables: [{ text: 're', stressed: false }, { text: 'CYCLE', stressed: true }],
    meaning: 'tái chế',
    example: 'Recycle daily.',
  });

  const merged = mergeVocabSetsIntoTopic(sets, ['vs-1', 'vs-2'], 'Chủ đề tổng hợp HK1');
  assert.equal(merged.mergedCount, 2);
  assert.equal(merged.removedDuplicates, 1);
  assert.equal(merged.totalWords, 2);
  assert.equal(merged.vocabSets.length, 1);
  assert.equal(merged.vocabSets[0].title, 'Chủ đề tổng hợp HK1');
  assert.equal(merged.vocabSets[0].sortOrder, 1);
  assert.ok(merged.vocabSets[0].words.every((w) => w.setId === merged.mergedSetId));
});

test('moveVocabWordToTopic and renameVocabSetTopic prevent cross-topic leaks and duplicate names', () => {
  const sets = makeSeedSets();
  const moved = moveVocabWordToTopic(sets, 'vs-1', 'w1', 'Unit 2: Green Living');
  assert.equal(moved.moved, true);
  assert.equal(moved.duplicateInTarget, false);
  assert.equal(moved.vocabSets[0].words.length, 0);
  assert.equal(moved.vocabSets[1].words.length, 2);
  assert.equal(moved.vocabSets[1].words[1].setId, 'vs-2');

  // Renaming vs-1 to match vs-2 automatically merges them into 1 topic
  const renamed = renameVocabSetTopic(moved.vocabSets, 'vs-1', 'unit 2: green living');
  assert.equal(renamed.mergedIntoExisting, true);
  assert.equal(renamed.vocabSets.length, 1);
  assert.equal(renamed.totalWords, 2);
});

test('removeVocabSetsByIds, clearVocabWordsInSet, and removeVocabWordsByIds delete topics and words cleanly', () => {
  const sets = makeSeedSets();
  sets[0].words.push({
    id: 'w1b',
    setId: 'vs-1',
    word: 'homemaker',
    ipa: '/ˈhəʊm.meɪ.kər/',
    syllables: [{ text: 'HOME', stressed: true }, { text: 'maker', stressed: false }],
    meaning: 'người nội trợ',
    example: 'My dad is a homemaker.',
  });

  // Remove 1 checked word inside vs-1
  const removedOneWord = removeVocabWordsByIds(sets, 'vs-1', ['w1']);
  assert.equal(removedOneWord.removedCount, 1);
  assert.equal(removedOneWord.vocabSets[0].words.length, 1);
  assert.equal(removedOneWord.vocabSets[0].words[0].id, 'w1b');

  // Clear all remaining words in vs-1 while keeping the topic itself
  const cleared = clearVocabWordsInSet(removedOneWord.vocabSets, 'vs-1');
  assert.equal(cleared.clearedCount, 1);
  assert.equal(cleared.topicName, 'Unit 1: Family Life');
  assert.equal(cleared.vocabSets.length, 2);
  assert.equal(cleared.vocabSets[0].words.length, 0);

  // Delete 1 topic and verify sortOrder re-indexes
  const delOne = removeVocabSetsByIds(sets, ['vs-1']);
  assert.equal(delOne.removedSets.length, 1);
  assert.equal(delOne.removedWordsCount, 2);
  assert.equal(delOne.vocabSets.length, 1);
  assert.equal(delOne.vocabSets[0].id, 'vs-2');
  assert.equal(delOne.vocabSets[0].sortOrder, 1);

  // Delete all topics
  const delAll = removeVocabSetsByIds(sets, sets.map((s) => s.id));
  assert.equal(delAll.vocabSets.length, 0);
  assert.equal(delAll.removedWordsCount, 3);
});

test('updateVocabWordInSet edits all fields, recomputes syllables on word change, and rejects duplicates', () => {
  const sets = makeSeedSets();
  sets[0].words.push({
    id: 'w1b',
    setId: 'vs-1',
    word: 'homemaker',
    ipa: '/ˈhəʊm.meɪ.kər/',
    syllables: [{ text: 'HOME', stressed: true }, { text: 'maker', stressed: false }],
    meaning: 'người nội trợ',
    example: 'My dad is a homemaker.',
  });

  // Successful edit of all fields
  const edited = updateVocabWordInSet(sets, 'vs-1', 'w1', {
    word: 'eco-friendly',
    ipa: '/ˌiː.kəʊˈfrend.li/',
    meaning: 'thân thiện môi trường',
    example: 'Choose eco-friendly products.',
    tip: 'Tính từ ghép',
  });
  assert.equal(edited.updated, true);
  assert.equal(edited.duplicateWord, false);
  const w = edited.vocabSets[0].words.find((item) => item.id === 'w1');
  assert.equal(w?.word, 'eco-friendly');
  assert.equal(w?.ipa, '/ˌiː.kəʊˈfrend.li/');
  assert.equal(w?.meaning, 'thân thiện môi trường');
  assert.equal(w?.example, 'Choose eco-friendly products.');
  assert.equal(w?.tip, 'Tính từ ghép');
  assert.equal(w?.syllables.length, 2);

  // Duplicate word inside same topic is blocked
  const dup = updateVocabWordInSet(edited.vocabSets, 'vs-1', 'w1', {
    word: 'HOMEMAKER',
    meaning: 'trùng',
  });
  assert.equal(dup.updated, false);
  assert.equal(dup.duplicateWord, true);
});
