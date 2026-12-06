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

function sanitizeExcelCell(value: string): string {
  const str = String(value ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

/** Generate a clean, ready-to-fill Excel (.xlsx) template for importing vocabulary */
export function buildSampleVocabExcelBytes(): Uint8Array {
  const rows = [
    ['Từ tiếng Anh', 'Phiên âm IPA', 'Nghĩa tiếng Việt', 'Câu ví dụ', 'Ghi chú'],
    [
      'sustainable',
      '/səˈsteɪ.nə.bəl/',
      'bền vững, thân thiện môi trường',
      'Solar energy is a sustainable source of power.',
      'Tính từ · trọng âm âm tiết 2',
    ],
    [
      'collaborate',
      '/kəˈlæb.ə.reɪt/',
      'hợp tác, làm việc nhóm',
      'Students collaborate on their English presentation.',
      'Động từ · collaborate with sb',
    ],
    [
      'breakthrough',
      '/ˈbreɪk.θruː/',
      'bước đột phá',
      'Scientists made a major breakthrough in green technology.',
      'Danh từ · ghép từ break + through',
    ],
    [
      'resilient',
      '/rɪˈzɪl.jənt/',
      'kiên cường, nhanh hồi phục',
      'Resilient learners treat mistakes as stepping stones.',
      'Tính từ · trọng âm âm tiết 2',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 18 }, { wch: 20 }, { wch: 30 }, { wch: 46 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MauTuVung');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array;
}

/** Export an existing vocab set to Excel (.xlsx) for easy offline editing */
export function buildVocabSetExcelBytes(set: VocabSet): Uint8Array {
  const rows = [
    ['Từ tiếng Anh', 'Phiên âm IPA', 'Nghĩa tiếng Việt', 'Câu ví dụ', 'Ghi chú'],
    ...set.words.map((w) => [
      sanitizeExcelCell(w.word),
      sanitizeExcelCell(w.ipa),
      sanitizeExcelCell(w.meaning),
      sanitizeExcelCell(w.example),
      sanitizeExcelCell(w.tip || ''),
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 18 }, { wch: 20 }, { wch: 30 }, { wch: 46 }, { wch: 28 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'TuVung');
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array;
}
