import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import {
  buildSampleVocabExcelBytes,
  buildVocabSetExcelBytes,
  buildVocabWordsFromRows,
  parseVocabExcelWorkbook,
  parseVocabImportGrid,
} from './vocabImport';

test('buildSampleVocabExcelBytes and parseVocabExcelWorkbook round-trip cleanly', () => {
  const bytes = buildSampleVocabExcelBytes();
  const wb = parseVocabExcelWorkbook(bytes);
  assert.equal(wb.sheets.length, 1);
  assert.equal(wb.defaultSheetName, 'MauTuVung');
  const rows = wb.sheets[0].parsed.rows;
  assert.equal(rows.length, 4);
  assert.equal(rows[0].word, 'sustainable');
  assert.equal(rows[0].ipa, '/səˈsteɪ.nə.bəl/');
  assert.equal(rows[0].meaning, 'bền vững, thân thiện môi trường');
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
    title: 'Test',
    topic: 'Test',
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
  assert.equal(rows[1][0], "'=HYPERLINK(\"bad\")");
});
