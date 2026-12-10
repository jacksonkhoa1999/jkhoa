import * as XLSX from 'xlsx';
import type { SyllablePart, VocabSet, VocabWord } from '../types';
import { foldVietnamese } from './engine';

export const MAX_VOCAB_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VOCAB_IMPORT_ROWS = 500;

export interface ParsedVocabRow {
  line: number;
  word: string;
  ipa: string;
  meaning: string;
  example: string;
  tip: string;
  setTitle: string;
}

export interface ParsedVocabSheet {
  name: string;
  grid: string[][];
  parsed: {
    rows: ParsedVocabRow[];
    hasHeader: boolean;
    truncated: boolean;
  };
}

type VocabColKind = '' | 'stt' | 'word' | 'ipa' | 'meaning' | 'example' | 'tip' | 'setTitle';

function normHeader(h: string): string {
  return foldVietnamese(h).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectVocabCol(header: string): VocabColKind {
  const v = normHeader(header);
  if (!v) return '';
  if (/^(stt|so tt|tt|no|so thu tu)$/.test(v)) return 'stt';
  if (/phien am|\bipa\b|pronunciation|phat am/.test(v)) return 'ipa';
  if (/nghia|meaning|vietnamese|dinh nghia|tieng viet/.test(v)) return 'meaning';
  if (/vi du|example|sentence/.test(v)) return 'example';
  if (/ghi chu|meo|\btip\b|note|loai tu/.test(v)) return 'tip';
  if (/bo tu|chu de|ten bo|unit|topic|set/.test(v)) return 'setTitle';
  if (/tu tieng anh|tu vung|tu moi|\bword\b|english|term|vocabulary/.test(v)) return 'word';
  return '';
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delimiter) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function buildSyllablesForWord(cleanWord: string): SyllablePart[] {
  const parts = cleanWord.split(/[- ]+/).filter(Boolean);
  if (parts.length > 1) {
    return parts.map((p, i) => ({
      text: i === 0 ? p.toUpperCase() : p,
      stressed: i === 0,
    }));
  }
  const splitAt = Math.max(2, Math.ceil(cleanWord.length / 2));
  return [
    { text: cleanWord.slice(0, splitAt).toUpperCase(), stressed: true },
    ...(cleanWord.length > 3 ? [{ text: cleanWord.slice(splitAt), stressed: false }] : []),
  ];
}

export function parseVocabImportGrid(rawGrid: string[][]): {
  rows: ParsedVocabRow[];
  hasHeader: boolean;
  truncated: boolean;
} {
  const grid = rawGrid
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (!grid.length) return { rows: [], hasHeader: false, truncated: false };

  let headerIdx = -1;
  let colMap: Partial<Record<'word' | 'ipa' | 'meaning' | 'example' | 'tip' | 'setTitle', number>> = {};

  for (let i = 0; i < Math.min(20, grid.length); i++) {
    const found: Partial<Record<'word' | 'ipa' | 'meaning' | 'example' | 'tip' | 'setTitle', number>> = {};
    grid[i].forEach((cell, ci) => {
      const kind = detectVocabCol(cell);
      if (kind && kind !== 'stt' && found[kind] === undefined) {
        found[kind] = ci;
      }
    });
    if (found.word !== undefined && (found.meaning !== undefined || found.ipa !== undefined || found.example !== undefined)) {
      headerIdx = i;
      colMap = found;
      break;
    }
    if (found.word !== undefined && grid[i].length <= 3) {
      headerIdx = i;
      colMap = found;
      break;
    }
  }

  if (headerIdx < 0) {
    const sampleRows = grid.slice(0, Math.min(5, grid.length));
    const looksLikeStt =
      sampleRows.length > 0 &&
      sampleRows.every((r) => r.length >= 3 && /^\d+\.?$/.test(r[0]) && /[a-zA-Z]/.test(r[1]));
    if (looksLikeStt) {
      colMap = { word: 1, ipa: 2, meaning: 3, example: 4, tip: 5, setTitle: 6 };
    } else {
      colMap = { word: 0, ipa: 1, meaning: 2, example: 3, tip: 4, setTitle: 5 };
    }
  }

  const rows: ParsedVocabRow[] = [];
  let truncated = false;

  for (let i = headerIdx + 1; i < grid.length; i++) {
    if (rows.length >= MAX_VOCAB_IMPORT_ROWS) {
      truncated = true;
      break;
    }
    const r = grid[i];
    const get = (k: 'word' | 'ipa' | 'meaning' | 'example' | 'tip' | 'setTitle') =>
      colMap[k] !== undefined ? String(r[colMap[k]!] ?? '').trim() : '';

    const word = get('word').replace(/\s+/g, ' ');
    let ipa = get('ipa');
    let meaning = get('meaning');
    const example = get('example');
    const tip = get('tip');
    const setTitle = get('setTitle');

    // If teacher put only 2 columns without header (Word | Meaning), col 1 might be meaning instead of IPA
    if (headerIdx < 0 && ipa && !meaning && !ipa.startsWith('/') && !ipa.startsWith('[')) {
      meaning = ipa;
      ipa = '';
    }

    if (!word) continue;
    const folded = foldVietnamese(word);
    if (/^(tong cong|tong so|ghi chu|huong dan)\b/.test(folded) && !meaning) continue;

    rows.push({
      line: i + 1,
      word,
      ipa: ipa || `/${word.toLowerCase()}/`,
      meaning: meaning || 'Chưa cập nhật nghĩa',
      example: example || `Students practice the word "${word}" in context.`,
      tip,
      setTitle,
    });
  }

  return { rows, hasHeader: headerIdx >= 0, truncated };
}

export function parseVocabImportText(rawText: string): {
  rows: ParsedVocabRow[];
  hasHeader: boolean;
  truncated: boolean;
} {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = cleaned.split('\n').filter((l) => l.trim().length > 0);
  if (!rawLines.length) return { rows: [], hasHeader: false, truncated: false };

  const sample = rawLines[0];
  const delimiter = sample.includes('\t')
    ? '\t'
    : sample.includes(';') && !sample.includes(',')
      ? ';'
      : ',';

  const grid = rawLines.map((line) => splitDelimitedLine(line, delimiter));
  return parseVocabImportGrid(grid);
}

export function parseVocabExcelWorkbook(buffer: ArrayBuffer | Uint8Array): {
  sheets: ParsedVocabSheet[];
  defaultSheetName: string;
} {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const wb = XLSX.read(data, {
    type: 'array',
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    sheetRows: MAX_VOCAB_IMPORT_ROWS + 30,
  });

  const sheets: ParsedVocabSheet[] = wb.SheetNames.map((name) => {
    const ws = wb.Sheets[name];
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: false,
    });
    const grid = rawRows.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : [],
    );
    return {
      name,
      grid,
      parsed: parseVocabImportGrid(grid),
    };
  });

  const firstWithHeader = sheets.find((s) => s.parsed.hasHeader && s.parsed.rows.length > 0);
  const mostPopulated = [...sheets].sort((a, b) => b.parsed.rows.length - a.parsed.rows.length)[0];
  const defaultSheetName =
    firstWithHeader?.name ??
    (mostPopulated && mostPopulated.parsed.rows.length > 0 ? mostPopulated.name : sheets[0]?.name ?? '');

  return { sheets, defaultSheetName };
}

export function buildVocabWordsFromRows(
  rows: ParsedVocabRow[],
  setId: string,
  existingWords: VocabWord[] = [],
): { words: VocabWord[]; skippedDuplicates: number } {
  const existingSet = new Set(existingWords.map((w) => w.word.trim().toLowerCase()));
  const words: VocabWord[] = [];
  let skippedDuplicates = 0;

  rows.forEach((row, idx) => {
    const key = row.word.trim().toLowerCase();
    if (!key || existingSet.has(key)) {
      skippedDuplicates += 1;
      return;
    }
    existingSet.add(key);
    words.push({
      id: `w-xls-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
      setId,
      word: row.word.trim(),
      ipa: row.ipa.trim() || `/${row.word.trim().toLowerCase()}/`,
      syllables: buildSyllablesForWord(row.word.trim()),
      meaning: row.meaning.trim() || 'Chưa cập nhật nghĩa',
      example: row.example.trim() || `Students practice "${row.word.trim()}" in class.`,
      tip: row.tip.trim() || 'Từ vựng nhập từ file Excel giáo viên.',
    });
  });

  return { words, skippedDuplicates };
}

const TOPIC_HUES = [210, 158, 34, 265, 340, 192];

/** Find an existing vocab set whose title or topic matches the entered topic name (accent & case insensitive) */
export function findVocabSetByTopicName(sets: VocabSet[], topicName: string): VocabSet | undefined {
  const key = foldVietnamese(topicName.trim());
  if (!key) return undefined;
  return (
    sets.find((s) => foldVietnamese(s.title) === key) ||
    sets.find((s) => foldVietnamese(s.topic) === key)
  );
}

function reindexVocabSets(sets: VocabSet[]): VocabSet[] {
  return sets.map((s, idx) => ({
    ...s,
    sortOrder: idx + 1,
  }));
}

/** Add a single word into a named topic, automatically merging into an existing matching topic or creating one */
export function upsertVocabWordByTopic(
  sets: VocabSet[],
  topicName: string,
  wordDraft: {
    id?: string;
    word: string;
    ipa?: string;
    meaning: string;
    example?: string;
    tip?: string;
  },
): {
  vocabSets: VocabSet[];
  targetSetId: string;
  targetTopicName: string;
  createdNewTopic: boolean;
  duplicateWord: boolean;
} {
  const cleanTopic = topicName.trim();
  const cleanWord = wordDraft.word.trim().replace(/\s+/g, ' ');
  const cleanMeaning = wordDraft.meaning.trim();
  if (!cleanTopic || !cleanWord || !cleanMeaning) {
    return {
      vocabSets: sets,
      targetSetId: '',
      targetTopicName: cleanTopic,
      createdNewTopic: false,
      duplicateWord: false,
    };
  }

  const existingSet = findVocabSetByTopicName(sets, cleanTopic);
  if (existingSet) {
    const dup = existingSet.words.some(
      (w) => w.word.trim().toLowerCase() === cleanWord.toLowerCase(),
    );
    if (dup) {
      return {
        vocabSets: sets,
        targetSetId: existingSet.id,
        targetTopicName: existingSet.title,
        createdNewTopic: false,
        duplicateWord: true,
      };
    }

    const newWord: VocabWord = {
      id: wordDraft.id || `w-gv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      setId: existingSet.id,
      word: cleanWord,
      ipa: wordDraft.ipa?.trim() || `/${cleanWord.toLowerCase()}/`,
      syllables: buildSyllablesForWord(cleanWord),
      meaning: cleanMeaning,
      example: wordDraft.example?.trim() || `Students practice the word "${cleanWord}" in class.`,
      tip: wordDraft.tip?.trim() || 'Từ mới giáo viên bổ sung vào chủ đề.',
    };

    const nextSets = sets.map((s) =>
      s.id === existingSet.id ? { ...s, words: [...s.words, newWord] } : s,
    );

    return {
      vocabSets: nextSets,
      targetSetId: existingSet.id,
      targetTopicName: existingSet.title,
      createdNewTopic: false,
      duplicateWord: false,
    };
  }

  const newSetId = `vs-topic-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const newWord: VocabWord = {
    id: wordDraft.id || `w-gv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    setId: newSetId,
    word: cleanWord,
    ipa: wordDraft.ipa?.trim() || `/${cleanWord.toLowerCase()}/`,
    syllables: buildSyllablesForWord(cleanWord),
    meaning: cleanMeaning,
    example: wordDraft.example?.trim() || `Students practice the word "${cleanWord}" in class.`,
    tip: wordDraft.tip?.trim() || 'Từ mới giáo viên bổ sung vào chủ đề.',
  };

  const newSet: VocabSet = {
    id: newSetId,
    title: cleanTopic,
    topic: cleanTopic,
    partName: `Chủ đề ${sets.length + 1}`,
    hue: TOPIC_HUES[sets.length % TOPIC_HUES.length],
    sortOrder: sets.length + 1,
    words: [newWord],
  };

  return {
    vocabSets: reindexVocabSets([...sets, newSet]),
    targetSetId: newSetId,
    targetTopicName: cleanTopic,
    createdNewTopic: true,
    duplicateWord: false,
  };
}

/** Ensure a topic exists by name (reuses existing matching topic instead of creating duplicates) */
export function ensureVocabTopicSet(
  sets: VocabSet[],
  topicName: string,
): {
  vocabSets: VocabSet[];
  setId: string;
  topicName: string;
  createdNew: boolean;
} {
  const cleanTopic = topicName.trim();
  if (!cleanTopic) {
    return { vocabSets: sets, setId: '', topicName: '', createdNew: false };
  }
  const existing = findVocabSetByTopicName(sets, cleanTopic);
  if (existing) {
    return {
      vocabSets: sets,
      setId: existing.id,
      topicName: existing.title,
      createdNew: false,
    };
  }
  const newSetId = `vs-topic-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const created: VocabSet = {
    id: newSetId,
    title: cleanTopic,
    topic: cleanTopic,
    partName: `Chủ đề ${sets.length + 1}`,
    hue: TOPIC_HUES[sets.length % TOPIC_HUES.length],
    sortOrder: sets.length + 1,
    words: [],
  };
  return {
    vocabSets: reindexVocabSets([...sets, created]),
    setId: newSetId,
    topicName: cleanTopic,
    createdNew: true,
  };
}

export interface TopicImportSummaryItem {
  setId: string;
  topicName: string;
  added: number;
  skipped: number;
  created: boolean;
}

/** Import parsed vocab rows either into 1 unified shared topic or strictly grouped by the Chủ đề column */
export function importVocabRowsGroupedByTopic(
  sets: VocabSet[],
  rows: ParsedVocabRow[],
  options: {
    mode: 'single_topic' | 'by_column';
    sharedTopicName: string;
  },
): {
  vocabSets: VocabSet[];
  summary: TopicImportSummaryItem[];
  totalAdded: number;
  totalSkipped: number;
  primarySetId: string;
} {
  const fallbackTopic = options.sharedTopicName.trim();
  if (!rows.length) {
    return { vocabSets: sets, summary: [], totalAdded: 0, totalSkipped: 0, primarySetId: '' };
  }

  const groups = new Map<string, { displayName: string; rows: ParsedVocabRow[] }>();

  for (const row of rows) {
    const rawTopic =
      options.mode === 'single_topic'
        ? fallbackTopic
        : row.setTitle.trim() || fallbackTopic;
    const displayName = rawTopic || 'Chủ đề chung';
    const key = foldVietnamese(displayName);
    const existingGroup = groups.get(key);
    if (existingGroup) {
      existingGroup.rows.push(row);
    } else {
      groups.set(key, { displayName, rows: [row] });
    }
  }

  let workingSets = sets.map((s) => ({ ...s, words: [...s.words] }));
  const summary: TopicImportSummaryItem[] = [];
  let totalAdded = 0;
  let totalSkipped = 0;
  let primarySetId = '';
  let seq = 0;

  for (const { displayName, rows: groupRows } of groups.values()) {
    seq += 1;
    const match = findVocabSetByTopicName(workingSets, displayName);
    if (match) {
      const built = buildVocabWordsFromRows(groupRows, match.id, match.words);
      workingSets = workingSets.map((s) =>
        s.id === match.id ? { ...s, words: [...s.words, ...built.words] } : s,
      );
      totalAdded += built.words.length;
      totalSkipped += built.skippedDuplicates;
      if (!primarySetId) primarySetId = match.id;
      summary.push({
        setId: match.id,
        topicName: match.title,
        added: built.words.length,
        skipped: built.skippedDuplicates,
        created: false,
      });
    } else {
      const newSetId = `vs-xls-${Date.now()}-${seq}-${Math.floor(Math.random() * 1000)}`;
      const built = buildVocabWordsFromRows(groupRows, newSetId, []);
      if (built.words.length > 0) {
        const newSet: VocabSet = {
          id: newSetId,
          title: displayName,
          topic: displayName,
          partName: `Chủ đề ${workingSets.length + 1}`,
          hue: TOPIC_HUES[workingSets.length % TOPIC_HUES.length],
          sortOrder: workingSets.length + 1,
          words: built.words,
        };
        workingSets = [...workingSets, newSet];
        totalAdded += built.words.length;
        totalSkipped += built.skippedDuplicates;
        if (!primarySetId) primarySetId = newSetId;
        summary.push({
          setId: newSetId,
          topicName: displayName,
          added: built.words.length,
          skipped: built.skippedDuplicates,
          created: true,
        });
      } else {
        totalSkipped += built.skippedDuplicates;
      }
    }
  }

  return {
    vocabSets: reindexVocabSets(workingSets),
    summary,
    totalAdded,
    totalSkipped,
    primarySetId,
  };
}

/** Merge 2+ selected vocab topics (plus any existing topic matching targetTopicName) into 1 single shared topic */
export function mergeVocabSetsIntoTopic(
  sets: VocabSet[],
  sourceSetIds: string[],
  targetTopicName: string,
): {
  vocabSets: VocabSet[];
  mergedSetId: string;
  mergedTopicName: string;
  totalWords: number;
  removedDuplicates: number;
  mergedCount: number;
} {
  const cleanTarget = targetTopicName.trim();
  const idSet = new Set(sourceSetIds);
  if (!cleanTarget || idSet.size === 0) {
    return {
      vocabSets: sets,
      mergedSetId: '',
      mergedTopicName: cleanTarget,
      totalWords: 0,
      removedDuplicates: 0,
      mergedCount: 0,
    };
  }

  // Also absorb any existing topic that already has the same normalized target name so no split copies remain
  const sameNameExisting = findVocabSetByTopicName(sets, cleanTarget);
  if (sameNameExisting) {
    idSet.add(sameNameExisting.id);
  }

  const participating = sets.filter((s) => idSet.has(s.id));
  if (participating.length === 0) {
    return {
      vocabSets: sets,
      mergedSetId: '',
      mergedTopicName: cleanTarget,
      totalWords: 0,
      removedDuplicates: 0,
      mergedCount: 0,
    };
  }

  const primary = sameNameExisting || participating[0];
  const mergedSetId = primary.id;
  const seenWordKeys = new Set<string>();
  const combinedWords: VocabWord[] = [];
  let removedDuplicates = 0;

  for (const s of participating) {
    for (const w of s.words) {
      const key = w.word.trim().toLowerCase();
      if (!key || seenWordKeys.has(key)) {
        removedDuplicates += 1;
        continue;
      }
      seenWordKeys.add(key);
      combinedWords.push({
        ...w,
        setId: mergedSetId,
      });
    }
  }

  const mergedSet: VocabSet = {
    ...primary,
    title: cleanTarget,
    topic: cleanTarget,
    words: combinedWords,
  };

  let inserted = false;
  const nextSets: VocabSet[] = [];
  for (const s of sets) {
    if (s.id === mergedSetId) {
      nextSets.push(mergedSet);
      inserted = true;
    } else if (!idSet.has(s.id)) {
      nextSets.push(s);
    }
  }
  if (!inserted) nextSets.push(mergedSet);

  return {
    vocabSets: reindexVocabSets(nextSets),
    mergedSetId,
    mergedTopicName: cleanTarget,
    totalWords: combinedWords.length,
    removedDuplicates,
    mergedCount: participating.length,
  };
}

/** Move a single word cleanly from one topic to another (auto-merging into target topic or creating it) */
export function moveVocabWordToTopic(
  sets: VocabSet[],
  fromSetId: string,
  wordId: string,
  targetTopicName: string,
): {
  vocabSets: VocabSet[];
  targetSetId: string;
  targetTopicName: string;
  moved: boolean;
  duplicateInTarget: boolean;
} {
  const cleanTarget = targetTopicName.trim();
  const fromSet = sets.find((s) => s.id === fromSetId);
  const movingWord = fromSet?.words.find((w) => w.id === wordId);
  if (!cleanTarget || !fromSet || !movingWord) {
    return {
      vocabSets: sets,
      targetSetId: '',
      targetTopicName: cleanTarget,
      moved: false,
      duplicateInTarget: false,
    };
  }

  const ensured = ensureVocabTopicSet(sets, cleanTarget);
  if (ensured.setId === fromSetId) {
    return {
      vocabSets: sets,
      targetSetId: fromSetId,
      targetTopicName: fromSet.title,
      moved: false,
      duplicateInTarget: false,
    };
  }

  const targetSet = ensured.vocabSets.find((s) => s.id === ensured.setId)!;
  const wordKey = movingWord.word.trim().toLowerCase();
  const existsInTarget = targetSet.words.some((w) => w.word.trim().toLowerCase() === wordKey);
  if (existsInTarget) {
    return {
      vocabSets: sets,
      targetSetId: targetSet.id,
      targetTopicName: targetSet.title,
      moved: false,
      duplicateInTarget: true,
    };
  }

  const nextSets = ensured.vocabSets.map((s) => {
    if (s.id === fromSetId) {
      return { ...s, words: s.words.filter((w) => w.id !== wordId) };
    }
    if (s.id === targetSet.id) {
      return { ...s, words: [...s.words, { ...movingWord, setId: targetSet.id }] };
    }
    return s;
  });

  return {
    vocabSets: reindexVocabSets(nextSets),
    targetSetId: targetSet.id,
    targetTopicName: targetSet.title,
    moved: true,
    duplicateInTarget: false,
  };
}

/** Rename a topic; if the new name matches another existing topic, automatically merges them together */
export function renameVocabSetTopic(
  sets: VocabSet[],
  setId: string,
  newTopicName: string,
): {
  vocabSets: VocabSet[];
  targetSetId: string;
  mergedIntoExisting: boolean;
  totalWords: number;
} {
  const cleanName = newTopicName.trim();
  const current = sets.find((s) => s.id === setId);
  if (!cleanName || !current) {
    return { vocabSets: sets, targetSetId: setId, mergedIntoExisting: false, totalWords: current?.words.length || 0 };
  }

  const conflict = sets.find(
    (s) => s.id !== setId && foldVietnamese(s.title) === foldVietnamese(cleanName),
  );
  if (conflict) {
    const merged = mergeVocabSetsIntoTopic(sets, [conflict.id, setId], cleanName);
    return {
      vocabSets: merged.vocabSets,
      targetSetId: merged.mergedSetId,
      mergedIntoExisting: true,
      totalWords: merged.totalWords,
    };
  }

  const nextSets = sets.map((s) =>
    s.id === setId ? { ...s, title: cleanName, topic: cleanName } : s,
  );
  return {
    vocabSets: nextSets,
    targetSetId: setId,
    mergedIntoExisting: false,
    totalWords: current.words.length,
  };
}

/** Delete 1 or more vocab topics (along with all words inside them) and re-index sortOrder */
export function removeVocabSetsByIds(
  sets: VocabSet[],
  setIds: string[],
): {
  vocabSets: VocabSet[];
  removedSets: VocabSet[];
  removedWordsCount: number;
} {
  const idSet = new Set(setIds);
  if (idSet.size === 0) {
    return { vocabSets: sets, removedSets: [], removedWordsCount: 0 };
  }
  const removedSets = sets.filter((s) => idSet.has(s.id));
  const removedWordsCount = removedSets.reduce((sum, s) => sum + s.words.length, 0);
  const remaining = sets.filter((s) => !idSet.has(s.id));
  return {
    vocabSets: reindexVocabSets(remaining),
    removedSets,
    removedWordsCount,
  };
}

/** Clear all words inside a single vocab topic while keeping the topic shell intact */
export function clearVocabWordsInSet(
  sets: VocabSet[],
  setId: string,
): {
  vocabSets: VocabSet[];
  clearedCount: number;
  topicName: string;
} {
  const target = sets.find((s) => s.id === setId);
  if (!target) {
    return { vocabSets: sets, clearedCount: 0, topicName: '' };
  }
  const clearedCount = target.words.length;
  const nextSets = sets.map((s) => (s.id === setId ? { ...s, words: [] } : s));
  return {
    vocabSets: nextSets,
    clearedCount,
    topicName: target.title,
  };
}

/** Remove multiple checked words inside a single vocab topic */
export function removeVocabWordsByIds(
  sets: VocabSet[],
  setId: string,
  wordIds: string[],
): {
  vocabSets: VocabSet[];
  removedCount: number;
} {
  const idSet = new Set(wordIds);
  const target = sets.find((s) => s.id === setId);
  if (!target || idSet.size === 0) {
    return { vocabSets: sets, removedCount: 0 };
  }
  const kept = target.words.filter((w) => !idSet.has(w.id));
  const removedCount = target.words.length - kept.length;
  const nextSets = sets.map((s) => (s.id === setId ? { ...s, words: kept } : s));
  return {
    vocabSets: nextSets,
    removedCount,
  };
}

/** Edit an existing vocab word inside a topic, guarding against duplicates and recomputing syllables */
export function updateVocabWordInSet(
  sets: VocabSet[],
  setId: string,
  wordId: string,
  patch: {
    word: string;
    ipa?: string;
    meaning: string;
    example?: string;
    tip?: string;
  },
): {
  vocabSets: VocabSet[];
  updated: boolean;
  duplicateWord: boolean;
  updatedWord?: VocabWord;
} {
  const cleanWord = patch.word.trim().replace(/\s+/g, ' ');
  const cleanMeaning = patch.meaning.trim();
  const targetSet = sets.find((s) => s.id === setId);
  const existingWord = targetSet?.words.find((w) => w.id === wordId);
  if (!cleanWord || !cleanMeaning || !targetSet || !existingWord) {
    return { vocabSets: sets, updated: false, duplicateWord: false };
  }

  const dup = targetSet.words.some(
    (w) => w.id !== wordId && w.word.trim().toLowerCase() === cleanWord.toLowerCase(),
  );
  if (dup) {
    return { vocabSets: sets, updated: false, duplicateWord: true };
  }

  const wordChanged = existingWord.word.trim().toLowerCase() !== cleanWord.toLowerCase();
  const updatedWord: VocabWord = {
    ...existingWord,
    word: cleanWord,
    ipa: patch.ipa?.trim() || `/${cleanWord.toLowerCase()}/`,
    syllables: wordChanged ? buildSyllablesForWord(cleanWord) : existingWord.syllables,
    meaning: cleanMeaning,
    example: patch.example?.trim() || `Students practice the word "${cleanWord}" in class.`,
    tip: patch.tip?.trim() || undefined,
  };

  const nextSets = sets.map((s) =>
    s.id === setId
      ? {
          ...s,
          words: s.words.map((w) => (w.id === wordId ? updatedWord : w)),
        }
      : s,
  );

  return {
    vocabSets: nextSets,
    updated: true,
    duplicateWord: false,
    updatedWord,
  };
}

function sanitizeExcelCell(value: string): string {
  const str = String(value ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

/** Generate a clean, ready-to-fill Excel (.xlsx) template for importing vocabulary grouped by Chủ đề */
export function buildSampleVocabExcelBytes(): Uint8Array {
  const rows = [
    ['Chủ đề', 'Từ tiếng Anh', 'Phiên âm IPA', 'Nghĩa tiếng Việt', 'Câu ví dụ', 'Ghi chú'],
    [
      'Unit 3: Environment',
      'sustainable',
      '/səˈsteɪ.nə.bəl/',
      'bền vững, thân thiện môi trường',
      'Solar energy is a sustainable source of power.',
      'Tính từ · trọng âm âm tiết 2',
    ],
    [
      'Unit 3: Environment',
      'resilient',
      '/rɪˈzɪl.jənt/',
      'kiên cường, nhanh hồi phục',
      'Resilient ecosystems recover quickly after storms.',
      'Tính từ · trọng âm âm tiết 2',
    ],
    [
      'Unit 4: Technology & Teamwork',
      'collaborate',
      '/kəˈlæb.ə.reɪt/',
      'hợp tác, làm việc nhóm',
      'Students collaborate on their English presentation.',
      'Động từ · collaborate with sb',
    ],
    [
      'Unit 4: Technology & Teamwork',
      'breakthrough',
      '/ˈbreɪk.θruː/',
      'bước đột phá',
      'Scientists made a major breakthrough in green technology.',
      'Danh từ · ghép từ break + through',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 20 }, { wch: 30 }, { wch: 46 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MauTuVung');
  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}

/** Export an existing vocab topic set to Excel (.xlsx) with its Chủ đề column */
export function buildVocabSetExcelBytes(set: VocabSet): Uint8Array {
  const rows = [
    ['Chủ đề', 'Từ tiếng Anh', 'Phiên âm IPA', 'Nghĩa tiếng Việt', 'Câu ví dụ', 'Ghi chú'],
    ...set.words.map((w) => [
      sanitizeExcelCell(set.title),
      sanitizeExcelCell(w.word),
      sanitizeExcelCell(w.ipa),
      sanitizeExcelCell(w.meaning),
      sanitizeExcelCell(w.example),
      sanitizeExcelCell(w.tip || ''),
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 20 }, { wch: 30 }, { wch: 46 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'TuVung');
  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}
