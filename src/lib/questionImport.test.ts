import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import {
  buildQuestionBankItemsFromDrafts,
  buildSampleQuestionExcelBytes,
  parseQuestionBulkText,
  parseQuestionExcelWorkbook,
  parseQuestionImportGrid,
} from './questionImport';

test('buildSampleQuestionExcelBytes and parseQuestionExcelWorkbook round-trip MCQ and TF4 cleanly', () => {
  const bytes = buildSampleQuestionExcelBytes();
  assert.ok(bytes instanceof Uint8Array, 'Expected genuine Uint8Array from buildSampleQuestionExcelBytes');
  assert.ok(bytes.byteLength > 1000, `Expected non-empty .xlsx payload, got ${bytes.byteLength} bytes`);
  // Valid .xlsx ZIP signature: PK\x03\x04
  assert.deepEqual(Array.from(bytes.slice(0, 4)), [0x50, 0x4b, 0x03, 0x04]);
  const blob = new Blob([new Uint8Array(bytes)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  assert.equal(blob.size, bytes.byteLength);

  const { sheets, defaultSheetName } = parseQuestionExcelWorkbook(bytes);
  assert.equal(defaultSheetName, 'MauCauHoi');
  assert.ok(sheets.some((s) => s.name === 'HuongDan'), 'Expected HuongDan instruction sheet in Excel template');
  const active = sheets.find((s) => s.name === defaultSheetName)!;
  assert.equal(active.parsed.hasHeader, true);
  assert.equal(active.parsed.errors.length, 0);
  assert.equal(active.parsed.drafts.length, 4);

  assert.equal(active.parsed.drafts[0].gradeLevel, 'Khối 10');
  assert.equal(active.parsed.drafts[0].topic, 'Unit 3');
  assert.equal(active.parsed.drafts[0].categoryTag, 'Từ vựng');
  assert.equal(active.parsed.drafts[0].level, 'nb');
  assert.equal(active.parsed.drafts[0].type, 'mcq');
  assert.equal(active.parsed.drafts[0].passage, undefined);
  assert.equal(active.parsed.drafts[0].answer, 'A');

  assert.equal(active.parsed.drafts[1].gradeLevel, 'Khối 11');
  assert.equal(active.parsed.drafts[1].level, 'th');
  assert.equal(active.parsed.drafts[1].passage, undefined);
  assert.equal(active.parsed.drafts[1].answer, 'B');

  // Row 3: Đoạn văn MCQ separates passage & prompt cleanly
  assert.equal(active.parsed.drafts[2].gradeLevel, 'Khối 11');
  assert.equal(active.parsed.drafts[2].categoryTag, 'Đoạn văn');
  assert.equal(active.parsed.drafts[2].type, 'mcq');
  assert.match(active.parsed.drafts[2].passage || '', /Community gardens/);
  assert.match(active.parsed.drafts[2].prompt, /what is one benefit of community gardens/i);
  assert.equal(active.parsed.drafts[2].answer, 'A');

  // Row 4: Đoạn văn TF4 separates passage & prompt cleanly
  assert.equal(active.parsed.drafts[3].gradeLevel, 'Khối 12');
  assert.equal(active.parsed.drafts[3].categoryTag, 'Đoạn văn');
  assert.equal(active.parsed.drafts[3].type, 'tf4');
  assert.match(active.parsed.drafts[3].passage || '', /Green cities design buildings/);
  assert.match(active.parsed.drafts[3].prompt, /Decide whether each statement/i);
  assert.deepEqual(active.parsed.drafts[3].answer, {
    a: true,
    b: false,
    c: true,
    d: false,
  });
});

test('parseQuestionBulkText parses Word/Quiz blocks with Đáp án line, *asterisk markers, TF4, and metadata overrides', () => {
  const raw = `
Câu 1: She ___ to school every morning.
A. go
B. goes
C. going
D. gone
Đáp án: B
Giải thích: Ngôi thứ 3 số ít chia hiện tại đơn.

Câu 2: Protecting ___ helps balance nature.
A. traffic
B. noise
*C. biodiversity
D. waste

Câu 3: Decide True or False for statements about solar power.
Khối: Khối 12
Chủ đề: Unit 5
Loại: Đoạn văn
Mức độ: Vận dụng
a) Solar energy is renewable. (Đúng)
b) Solar panels burn fossil fuels. (Sai)
c) Sunlight is free and abundant. (Đúng)
d) Solar power works only underwater. (Sai)
  `;

  const parsed = parseQuestionBulkText(raw);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.drafts.length, 3);

  assert.equal(parsed.drafts[0].prompt, 'She ___ to school every morning.');
  assert.equal(parsed.drafts[0].answer, 'B');
  assert.equal(parsed.drafts[0].explanation, 'Ngôi thứ 3 số ít chia hiện tại đơn.');

  assert.equal(parsed.drafts[1].answer, 'C');
  assert.equal(parsed.drafts[1].options?.C, 'biodiversity');

  assert.equal(parsed.drafts[2].type, 'tf4');
  assert.equal(parsed.drafts[2].gradeLevel, 'Khối 12');
  assert.equal(parsed.drafts[2].topic, 'Unit 5');
  assert.equal(parsed.drafts[2].categoryTag, 'Đoạn văn');
  assert.equal(parsed.drafts[2].level, 'vd');
  assert.deepEqual(parsed.drafts[2].answer, {
    a: true,
    b: false,
    c: true,
    d: false,
  });

  // Apply defaults & deduplicate against existing bank
  const built = buildQuestionBankItemsFromDrafts(
    parsed.drafts,
    {
      gradeLevel: 'Khối 11',
      topic: 'Unit 3',
      categoryTag: 'Từ vựng',
      level: 'nb',
    },
    [{ prompt: 'She ___ to school every morning.' }],
  );
  assert.equal(built.skippedDuplicates, 1);
  assert.equal(built.items.length, 2);
  assert.equal(built.items[0].gradeLevel, 'Khối 11');
  assert.equal(built.items[0].topic, 'Unit 3');
  assert.equal(built.items[1].gradeLevel, 'Khối 12');
  assert.equal(built.items[1].topic, 'Unit 5');
});

test('parseQuestionImportGrid handles school banner rows, STT column, and reports invalid rows cleanly', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['TRƯỜNG THPT NGUYỄN DU — NGÂN HÀNG CÂU HỎI TIẾNG ANH'],
    ['STT', 'Câu hỏi', 'Đáp án A', 'Đáp án B', 'Đáp án C', 'Đáp án D', 'Đáp án đúng'],
    ['1', 'He ___ football yesterday.', 'plays', 'played', 'playing', 'play', 'B'],
    ['2', 'Invalid row missing answer', 'yes', 'no', 'maybe', 'none', ''],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array;

  const { sheets } = parseQuestionExcelWorkbook(bytes);
  assert.equal(sheets[0].parsed.drafts.length, 1);
  assert.equal(sheets[0].parsed.drafts[0].answer, 'B');
  assert.equal(sheets[0].parsed.errors.length, 1);
  assert.match(sheets[0].parsed.errors[0].reason, /Đáp án đúng chưa rõ/);

  // Compact headerless TSV paste also works
  const tsvRes = parseQuestionImportGrid([
    ['They ___ studying now.', 'is', 'are', 'was', 'be', 'B', 'Hiện tại tiếp diễn'],
  ]);
  assert.equal(tsvRes.drafts.length, 1);
  assert.equal(tsvRes.drafts[0].answer, 'B');
});

test('parseQuestionBulkText and buildQuestionBankItemsFromDrafts separate Đoạn văn vs Câu hỏi and avoid false dedup across different passages', () => {
  const raw = `
Câu 1:
Đoạn văn: Solar rooftops cut electricity bills for families.
They also reduce carbon emissions in dense neighborhoods.
Câu hỏi: Decide whether each statement is True or False.
a) Solar rooftops lower power bills. (Đúng)
b) Solar rooftops raise emissions. (Sai)
c) Neighborhoods benefit from cleaner air. (Đúng)
d) Solar panels work only at midnight. (Sai)

Câu 2:
Đoạn văn: Public libraries offer free Wi-Fi and quiet rooms for students.
Câu hỏi: Decide whether each statement is True or False.
a) Libraries provide quiet spaces. (Đúng)
b) Students must pay high fees for Wi-Fi. (Sai)
c) Libraries help learners focus. (Đúng)
d) Libraries ban all students. (Sai)
  `;

  const parsed = parseQuestionBulkText(raw);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.drafts.length, 2);
  assert.equal(parsed.drafts[0].categoryTag, 'Đoạn văn');
  assert.match(parsed.drafts[0].passage || '', /Solar rooftops cut electricity bills/);
  assert.match(parsed.drafts[0].passage || '', /reduce carbon emissions/);
  assert.equal(parsed.drafts[0].prompt, 'Decide whether each statement is True or False.');

  // Both drafts have the SAME question prompt but DIFFERENT passages -> neither should be skipped as duplicate!
  const built = buildQuestionBankItemsFromDrafts(
    parsed.drafts,
    { gradeLevel: 'Khối 11', topic: 'Unit 4', categoryTag: 'Từ vựng', level: 'vd' },
    [],
  );
  assert.equal(built.skippedDuplicates, 0);
  assert.equal(built.items.length, 2);
  assert.equal(built.items[0].categoryTag, 'Đoạn văn');
  assert.equal(built.items[1].categoryTag, 'Đoạn văn');
  assert.ok(built.items[0].passage !== built.items[1].passage);
});

