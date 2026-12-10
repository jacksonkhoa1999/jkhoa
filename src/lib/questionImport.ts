import * as XLSX from 'xlsx';
import type {
  CognitiveLevel,
  GradeLevel,
  QuestionBankItem,
  QuestionCategoryTag,
  QuestionType,
} from '../types';
import {
  foldVietnamese,
  inferQuestionCategoryTag,
  splitPassageAndQuestion,
} from './engine';

export const MAX_QUESTION_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_QUESTION_IMPORT_ROWS = 300;

export interface BulkQuestionDefaults {
  gradeLevel: GradeLevel;
  topic: string;
  categoryTag: QuestionCategoryTag;
  level: CognitiveLevel;
}

export interface ParsedQuestionDraft {
  line: number;
  gradeLevel?: GradeLevel;
  topic?: string;
  categoryTag?: QuestionCategoryTag;
  level?: CognitiveLevel;
  type: QuestionType;
  passage?: string;
  prompt: string;
  options?: Record<'A' | 'B' | 'C' | 'D', string>;
  statements?: Record<'a' | 'b' | 'c' | 'd', string>;
  answer: 'A' | 'B' | 'C' | 'D' | Record<'a' | 'b' | 'c' | 'd', boolean>;
  explanation?: string;
}

export interface QuestionImportError {
  line: number;
  reason: string;
}

export interface QuestionParseResult {
  drafts: ParsedQuestionDraft[];
  errors: QuestionImportError[];
  hasHeader: boolean;
  truncated: boolean;
}

export interface ParsedQuestionSheet {
  name: string;
  parsed: QuestionParseResult;
}

type QuestionColKind =
  | ''
  | 'stt'
  | 'gradeLevel'
  | 'topic'
  | 'categoryTag'
  | 'level'
  | 'type'
  | 'passage'
  | 'prompt'
  | 'optA'
  | 'optB'
  | 'optC'
  | 'optD'
  | 'answer'
  | 'explanation';

function normHeader(h: string): string {
  return foldVietnamese(h)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeGradeLevel(raw: string): GradeLevel | undefined {
  const v = foldVietnamese(raw);
  if (!v) return undefined;
  if (/(?:^|\b)(?:khoi|lop|grade|k|l)?\s*12(?:\b|$)/.test(v)) return 'Khối 12';
  if (/(?:^|\b)(?:khoi|lop|grade|k|l)?\s*11(?:\b|$)/.test(v)) return 'Khối 11';
  if (/(?:^|\b)(?:khoi|lop|grade|k|l)?\s*10(?:\b|$)/.test(v)) return 'Khối 10';
  return undefined;
}

export function normalizeCategoryTag(raw: string): QuestionCategoryTag | undefined {
  const v = foldVietnamese(raw);
  if (!v) return undefined;
  if (/tu vung|vocab|collocation/.test(v)) return 'Từ vựng';
  if (/ngu phap|grammar|tense/.test(v)) return 'Ngữ pháp';
  if (/sap xep|trat tu|order|rearrange|arrangement/.test(v)) return 'Sắp xếp trật tự câu';
  if (/doan van|doc hieu|reading|passage|cloze/.test(v)) return 'Đoạn văn';
  return undefined;
}

export function normalizeCognitiveLevel(raw: string): CognitiveLevel | undefined {
  const v = foldVietnamese(raw);
  if (!v) return undefined;
  if (/vdc|van dung cao|muc 4|level 4/.test(v)) return 'vdc';
  if (/vd|van dung|muc 3|level 3/.test(v)) return 'vd';
  if (/th|thong hieu|muc 2|level 2/.test(v)) return 'th';
  if (/nb|nhan biet|muc 1|level 1/.test(v)) return 'nb';
  return undefined;
}

function normalizeQuestionType(raw: string): QuestionType | undefined {
  const v = foldVietnamese(raw);
  if (!v) return undefined;
  if (/tf4|dung\s*\/?\s*sai|true\s*\/?\s*false|4 y/.test(v)) return 'tf4';
  if (/mcq|trac nghiem|abcd|multiple/.test(v)) return 'mcq';
  return undefined;
}

function parseMcqAnswer(raw: string): 'A' | 'B' | 'C' | 'D' | null {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^(?:ĐÁP ÁN|DAP AN|ANSWER|KEY|DA)\s*[:.]?\s*/i, '');
  const match = cleaned.match(/^([ABCD])(?:\b|\.|[):]|$)/);
  return match ? (match[1] as 'A' | 'B' | 'C' | 'D') : null;
}

function parseTf4Answer(raw: string): Record<'a' | 'b' | 'c' | 'd', boolean> | null {
  const v = foldVietnamese(raw)
    .replace(/^(?:dap an|answer|key)\s*[:.]?\s*/, '')
    .trim();
  if (!v) return null;

  // Format like "a: dung, b: sai, c: dung, d: sai"
  const keyed: Partial<Record<'a' | 'b' | 'c' | 'd', boolean>> = {};
  const keyedMatches = [...v.matchAll(/\b([abcd])\s*[:=\-)]?\s*(dung|sai|true|false|\bd\b|\bs\b|\bt\b|\bf\b)/g)];
  if (keyedMatches.length === 4) {
    for (const m of keyedMatches) {
      const k = m[1] as 'a' | 'b' | 'c' | 'd';
      keyed[k] = m[2] === 'dung' || m[2] === 'true' || m[2] === 'd' || m[2] === 't';
    }
    if (
      typeof keyed.a === 'boolean' &&
      typeof keyed.b === 'boolean' &&
      typeof keyed.c === 'boolean' &&
      typeof keyed.d === 'boolean'
    ) {
      return { a: keyed.a, b: keyed.b, c: keyed.c, d: keyed.d };
    }
  }

  // Format like "Đ-S-Đ-S", "T F T F", "Đúng, Sai, Đúng, Sai", "DSDS"
  const compact = v.replace(/[^a-z]/g, '');
  if (/^[dstf]{4}$/.test(compact)) {
    const bits = compact.split('').map((c) => c === 'd' || c === 't');
    return { a: bits[0], b: bits[1], c: bits[2], d: bits[3] };
  }

  const tokens = v
    .split(/[\s,;|\-\/]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 4) {
    const parsed = tokens.map((t) => {
      if (t === 'dung' || t === 'true' || t === 'd' || t === 't') return true;
      if (t === 'sai' || t === 'false' || t === 's' || t === 'f') return false;
      return null;
    });
    if (parsed.every((b) => typeof b === 'boolean')) {
      return {
        a: parsed[0] as boolean,
        b: parsed[1] as boolean,
        c: parsed[2] as boolean,
        d: parsed[3] as boolean,
      };
    }
  }
  return null;
}

function detectQuestionCol(header: string): QuestionColKind {
  const v = normHeader(header);
  if (!v) return '';
  if (/^(stt|so tt|tt|no|so thu tu)$/.test(v)) return 'stt';
  if (/khoi lop|\bkhoi\b|grade/.test(v)) return 'gradeLevel';
  if (/chu de|unit|topic|ten cua|bai hoc/.test(v)) return 'topic';
  if (/loai cau|phan loai|category|nhom cau/.test(v)) return 'categoryTag';
  if (/muc do|nhan thuc|level|do kho/.test(v)) return 'level';
  if (/hinh thuc|dang cau|format|\btype\b/.test(v)) return 'type';
  if (/doan van|noi dung doan|bai doc|passage|reading text|van ban/.test(v)) return 'passage';
  if (/de bai|noi dung cau|cau hoi|yeu cau|prompt|question/.test(v)) return 'prompt';
  if (/dap an dung|ket qua|answer|\bkey\b|dap an chuan/.test(v)) return 'answer';
  if (/giai thich|explanation|huong dan|ghi chu/.test(v)) return 'explanation';
  if (/^(?:dap an |phuong an |lua chon |y |option )?a$/.test(v) || /dap an a|phuong an a|y a/.test(v)) return 'optA';
  if (/^(?:dap an |phuong an |lua chon |y |option )?b$/.test(v) || /dap an b|phuong an b|y b/.test(v)) return 'optB';
  if (/^(?:dap an |phuong an |lua chon |y |option )?c$/.test(v) || /dap an c|phuong an c|y c/.test(v)) return 'optC';
  if (/^(?:dap an |phuong an |lua chon |y |option )?d$/.test(v) || /dap an d|phuong an d|y d/.test(v)) return 'optD';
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

/** Parse a 2D spreadsheet grid (from Excel or TSV/CSV) into Question drafts + row-level errors */
export function parseQuestionImportGrid(rawGrid: string[][]): QuestionParseResult {
  const grid = rawGrid
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (!grid.length) {
    return { drafts: [], errors: [], hasHeader: false, truncated: false };
  }

  let headerIdx = -1;
  let colMap: Partial<Record<Exclude<QuestionColKind, '' | 'stt'>, number>> = {};

  for (let i = 0; i < Math.min(20, grid.length); i++) {
    const found: Partial<Record<Exclude<QuestionColKind, '' | 'stt'>, number>> = {};
    grid[i].forEach((cell, ci) => {
      const kind = detectQuestionCol(cell);
      if (kind && kind !== 'stt' && found[kind] === undefined) {
        found[kind] = ci;
      }
    });
    if (found.prompt !== undefined && (found.optA !== undefined || found.answer !== undefined)) {
      headerIdx = i;
      colMap = found;
      break;
    }
  }

  if (headerIdx < 0) {
    // Headerless fallback: detect optional leading numeric STT column
    const sampleRows = grid.slice(0, Math.min(5, grid.length));
    const looksLikeStt =
      sampleRows.length > 0 &&
      sampleRows.every((r) => r.length >= 6 && /^\d+\.?$/.test(r[0]));
    const offset = looksLikeStt ? 1 : 0;
    const width = Math.max(...sampleRows.map((r) => r.length));
    if (width - offset >= 12) {
      // Full template order with Passage column: Khối | Chủ đề | Loại | Mức độ | Hình thức | Đoạn văn | Câu hỏi | A | B | C | D | Đáp án | Giải thích
      colMap = {
        gradeLevel: offset,
        topic: offset + 1,
        categoryTag: offset + 2,
        level: offset + 3,
        type: offset + 4,
        passage: offset + 5,
        prompt: offset + 6,
        optA: offset + 7,
        optB: offset + 8,
        optC: offset + 9,
        optD: offset + 10,
        answer: offset + 11,
        explanation: offset + 12,
      };
    } else if (width - offset >= 10) {
      // Legacy template order without header: Khối | Chủ đề | Loại | Mức độ | Đề bài | A | B | C | D | Đáp án | Giải thích
      colMap = {
        gradeLevel: offset,
        topic: offset + 1,
        categoryTag: offset + 2,
        level: offset + 3,
        prompt: offset + 4,
        optA: offset + 5,
        optB: offset + 6,
        optC: offset + 7,
        optD: offset + 8,
        answer: offset + 9,
        explanation: offset + 10,
      };
    } else {
      // Compact order: Đề bài | A | B | C | D | Đáp án | Giải thích
      colMap = {
        prompt: offset,
        optA: offset + 1,
        optB: offset + 2,
        optC: offset + 3,
        optD: offset + 4,
        answer: offset + 5,
        explanation: offset + 6,
      };
    }
  }

  const drafts: ParsedQuestionDraft[] = [];
  const errors: QuestionImportError[] = [];
  let truncated = false;

  for (let i = headerIdx + 1; i < grid.length; i++) {
    if (drafts.length >= MAX_QUESTION_IMPORT_ROWS) {
      truncated = true;
      break;
    }
    const r = grid[i];
    const lineNum = i + 1;
    const get = (k: Exclude<QuestionColKind, '' | 'stt'>) =>
      colMap[k] !== undefined ? String(r[colMap[k]!] ?? '').trim() : '';

    const rawPassage = get('passage');
    const rawPrompt = get('prompt');
    const optA = get('optA');
    const optB = get('optB');
    const optC = get('optC');
    const optD = get('optD');
    const rawAnswer = get('answer');

    if (!rawPassage && !rawPrompt && !optA && !optB) continue;
    const foldedPrompt = foldVietnamese(rawPrompt);
    if (/^(tong cong|tong so|ghi chu|huong dan)\b/.test(foldedPrompt) && !optA && !optB) continue;

    if (!rawPrompt) {
      errors.push({
        line: lineNum,
        reason: 'Thiếu nội dung câu hỏi (điền vào cột Câu hỏi, tách riêng với cột Đoạn văn).',
      });
      continue;
    }
    if (!optA || !optB) {
      errors.push({ line: lineNum, reason: 'Cần có ít nhất đáp án A và B (hoặc ý a và b).' });
      continue;
    }

    const split = splitPassageAndQuestion({ passage: rawPassage || undefined, prompt: rawPrompt });
    const passage = split.passage;
    const prompt = split.questionPrompt;

    const explicitType = normalizeQuestionType(get('type'));
    const tfAns = parseTf4Answer(rawAnswer);
    const mcqAns = parseMcqAnswer(rawAnswer);

    const resolvedType: QuestionType =
      explicitType || (tfAns && !mcqAns ? 'tf4' : 'mcq');

    const gradeLevel = normalizeGradeLevel(get('gradeLevel'));
    const topic = get('topic') || undefined;
    const categoryTag = normalizeCategoryTag(get('categoryTag')) || (passage ? 'Đoạn văn' : undefined);
    const level = normalizeCognitiveLevel(get('level'));
    const explanation = get('explanation') || undefined;

    if (resolvedType === 'tf4') {
      if (!tfAns) {
        errors.push({
          line: lineNum,
          reason: `Đáp án Đúng/Sai không hợp lệ ("${rawAnswer || 'trống'}"). Dùng dạng Đ-S-Đ-S hoặc T-F-T-F.`,
        });
        continue;
      }
      drafts.push({
        line: lineNum,
        gradeLevel,
        topic,
        categoryTag,
        level,
        type: 'tf4',
        passage,
        prompt,
        statements: {
          a: optA,
          b: optB,
          c: optC || 'Ý c',
          d: optD || 'Ý d',
        },
        answer: tfAns,
        explanation,
      });
    } else {
      if (!mcqAns) {
        errors.push({
          line: lineNum,
          reason: `Đáp án đúng chưa rõ ("${rawAnswer || 'trống'}"). Hãy điền A, B, C hoặc D.`,
        });
        continue;
      }
      drafts.push({
        line: lineNum,
        gradeLevel,
        topic,
        categoryTag,
        level,
        type: 'mcq',
        passage,
        prompt,
        options: {
          A: optA,
          B: optB,
          C: optC || 'Option C',
          D: optD || 'Option D',
        },
        answer: mcqAns,
        explanation,
      });
    }
  }

  return { drafts, errors, hasHeader: headerIdx >= 0, truncated };
}

/** Parse pasted Quiz / Word text blocks OR tab-separated Excel rows */
export function parseQuestionBulkText(rawText: string): QuestionParseResult {
  const cleaned = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!cleaned) {
    return { drafts: [], errors: [], hasHeader: false, truncated: false };
  }

  const nonEmptyLines = cleaned.split('\n').filter((l) => l.trim().length > 0);

  // Detect Excel copy-paste (tab-separated rows with >= 5 columns)
  const tabRows = nonEmptyLines.filter((l) => l.includes('\t') && l.split('\t').length >= 5);
  if (tabRows.length >= Math.max(1, Math.floor(nonEmptyLines.length * 0.6))) {
    const grid = nonEmptyLines.map((line) => splitDelimitedLine(line, '\t'));
    return parseQuestionImportGrid(grid);
  }

  // Otherwise parse Word / Quiz blocks separated by blank lines or "Câu N:" / "Question N:"
  const rawLines = cleaned.split('\n');
  const blocks: { startLine: number; lines: string[] }[] = [];
  let curLines: string[] = [];
  let curStart = 1;

  const isNewQuestionHeader = (line: string): boolean =>
    /^(?:câu|cau|question|bài|bai)\s*\d+\s*[:.)\-]?\s*/i.test(line) ||
    /^\d+\s*[.)]\s+\S/.test(line);

  const hasCollectedOptions = (lines: string[]): boolean =>
    lines.some((l) => /^\*?\s*[ABCD]\*?\s*[.):]\s*/i.test(l) || /^[abcd]\s*[.)]\s*/.test(l));

  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) {
      if (curLines.length > 0) {
        blocks.push({ startLine: curStart, lines: curLines });
        curLines = [];
      }
      continue;
    }
    if (curLines.length > 0 && isNewQuestionHeader(trimmed) && hasCollectedOptions(curLines)) {
      blocks.push({ startLine: curStart, lines: curLines });
      curLines = [trimmed];
      curStart = i + 1;
      continue;
    }
    if (curLines.length === 0) {
      curStart = i + 1;
    }
    curLines.push(trimmed);
  }
  if (curLines.length > 0) {
    blocks.push({ startLine: curStart, lines: curLines });
  }

  const drafts: ParsedQuestionDraft[] = [];
  const errors: QuestionImportError[] = [];
  let truncated = false;

  for (const block of blocks) {
    if (drafts.length >= MAX_QUESTION_IMPORT_ROWS) {
      truncated = true;
      break;
    }

    const passageLines: string[] = [];
    const promptLines: string[] = [];
    let collectingPassage = false;
    const mcqOptions: Partial<Record<'A' | 'B' | 'C' | 'D', string>> = {};
    const tfStatements: Partial<Record<'a' | 'b' | 'c' | 'd', string>> = {};
    const tfInlineAnswers: Partial<Record<'a' | 'b' | 'c' | 'd', boolean>> = {};
    let starAnswer: 'A' | 'B' | 'C' | 'D' | null = null;
    let explicitAnswerLine = '';
    let explanation = '';
    let gradeLevel: GradeLevel | undefined;
    let topic: string | undefined;
    let categoryTag: QuestionCategoryTag | undefined;
    let level: CognitiveLevel | undefined;

    for (const rawLine of block.lines) {
      const line = rawLine.trim();

      // Metadata lines (optional)
      const metaAnswer = line.match(/^(?:đáp án|dap an|answer|key|đáp án đúng|dap an dung)\s*[:.]\s*(.+)$/i);
      if (metaAnswer) {
        collectingPassage = false;
        explicitAnswerLine = metaAnswer[1].trim();
        continue;
      }
      const metaExp = line.match(/^(?:giải thích|giai thich|explanation|lời giải|loi giai)\s*[:.]\s*(.+)$/i);
      if (metaExp) {
        collectingPassage = false;
        explanation = metaExp[1].trim();
        continue;
      }
      const metaGrade = line.match(/^(?:khối|khoi|khối lớp|khoi lop|grade)\s*[:.]\s*(.+)$/i);
      if (metaGrade) {
        collectingPassage = false;
        gradeLevel = normalizeGradeLevel(metaGrade[1]);
        continue;
      }
      const metaTopic = line.match(/^(?:chủ đề|chu de|topic|unit)\s*[:.]\s*(.+)$/i);
      if (metaTopic) {
        collectingPassage = false;
        topic = metaTopic[1].trim();
        continue;
      }
      const metaCat = line.match(/^(?:loại|loai|loại câu hỏi|loai cau hoi|category)\s*[:.]\s*(.+)$/i);
      if (metaCat) {
        collectingPassage = false;
        categoryTag = normalizeCategoryTag(metaCat[1]);
        continue;
      }
      const metaLvl = line.match(/^(?:mức độ|muc do|level)\s*[:.]\s*(.+)$/i);
      if (metaLvl) {
        collectingPassage = false;
        level = normalizeCognitiveLevel(metaLvl[1]);
        continue;
      }

      // Dedicated reading passage prefix line: "Đoạn văn: ...", "Bài đọc: ...", "Passage: ..."
      const strippedLead = line.replace(/^(?:câu|cau|question|bài|bai)\s*\d+\s*[:.)\-]?\s*/i, '');
      const metaPassage = strippedLead.match(
        /^(?:đoạn văn|doan van|bài đọc|bai doc|passage|reading passage)\s*[:.]\s*(.*)$/i,
      );
      if (metaPassage) {
        collectingPassage = true;
        const body = metaPassage[1].trim();
        if (body) passageLines.push(body);
        continue;
      }

      // Explicit question prompt prefix line: "Câu hỏi: ...", "Question: ...", "Yêu cầu: ..."
      const metaPrompt = line.match(/^(?:câu hỏi|cau hoi|yêu cầu|yeu cau|question)\s*[:.]\s*(.+)$/i);
      if (metaPrompt) {
        collectingPassage = false;
        promptLines.push(metaPrompt[1].trim());
        continue;
      }

      // Check inline multiple MCQ options on one line e.g. "A. goes  B. go  C. going  D. gone"
      const inlineMatches = [...line.matchAll(/(?:^|\s)(\*?)([ABCD])(\*?)\s*[.)]\s*([\s\S]*?)(?=(?:\s+\*?[ABCD]\*?\s*[.)]\s)|$)/g)];
      if (inlineMatches.length >= 2) {
        collectingPassage = false;
        for (const m of inlineMatches) {
          const isStar = Boolean(m[1] || m[3]);
          const letter = m[2] as 'A' | 'B' | 'C' | 'D';
          const text = m[4].trim();
          if (text) {
            mcqOptions[letter] = text;
            if (isStar) starAnswer = letter;
          }
        }
        continue;
      }

      // Single MCQ option line: "A. text", "*A. text", "A*. text", "A) text"
      const singleMcq = line.match(/^(\*?)\s*([ABCD])(\*?)\s*[.)]\s*(.+)$/);
      if (singleMcq) {
        collectingPassage = false;
        const isStar = Boolean(singleMcq[1] || singleMcq[3]);
        const letter = singleMcq[2] as 'A' | 'B' | 'C' | 'D';
        mcqOptions[letter] = singleMcq[4].trim();
        if (isStar) starAnswer = letter;
        continue;
      }

      // Single TF4 statement line: "a) text (Đúng)" or "a. text"
      const singleTf = line.match(/^([abcd])\s*[.)]\s*(.+)$/);
      if (singleTf) {
        collectingPassage = false;
        const sub = singleTf[1] as 'a' | 'b' | 'c' | 'd';
        let text = singleTf[2].trim();
        const inlineTag = text.match(/\(\s*(đúng|dung|sai|true|false)\s*\)\s*$/i);
        if (inlineTag) {
          const val = foldVietnamese(inlineTag[1]);
          tfInlineAnswers[sub] = val === 'dung' || val === 'true';
          text = text.slice(0, inlineTag.index).trim();
        }
        tfStatements[sub] = text;
        continue;
      }

      // Continuation of reading passage vs question prompt
      if (collectingPassage) {
        if (passageLines.length > 0 && promptLines.length === 0 && /\?\s*$/.test(line)) {
          collectingPassage = false;
          promptLines.push(line);
        } else {
          passageLines.push(line);
        }
        continue;
      }

      // Otherwise treat as part of question prompt (strip leading "Câu 1:" / "1.")
      if (promptLines.length === 0) {
        const stripped = line
          .replace(/^(?:câu|cau|question|bài|bai)\s*\d+\s*[:.)\-]?\s*/i, '')
          .replace(/^\d+\s*[.)]\s+/, '')
          .trim();
        if (stripped) {
          promptLines.push(stripped);
        }
      } else {
        promptLines.push(line);
      }
    }

    const joinedPassage = passageLines.join('\n').trim();
    const joinedPrompt = promptLines.join(' ').trim();
    const split = splitPassageAndQuestion({
      passage: joinedPassage || undefined,
      prompt: joinedPrompt,
    });
    const passage = split.passage;
    const prompt = split.questionPrompt;
    if (passage && !categoryTag) {
      categoryTag = 'Đoạn văn';
    }

    if (!prompt && !passage) {
      errors.push({ line: block.startLine, reason: 'Khối câu hỏi thiếu nội dung đề bài.' });
      continue;
    }

    const hasTf = Boolean(tfStatements.a && tfStatements.b);
    const hasMcq = Boolean(mcqOptions.A && mcqOptions.B);

    if (hasTf && !hasMcq) {
      const tfAns =
        parseTf4Answer(explicitAnswerLine) ||
        (typeof tfInlineAnswers.a === 'boolean' &&
        typeof tfInlineAnswers.b === 'boolean' &&
        typeof tfInlineAnswers.c === 'boolean' &&
        typeof tfInlineAnswers.d === 'boolean'
          ? {
              a: tfInlineAnswers.a,
              b: tfInlineAnswers.b,
              c: tfInlineAnswers.c,
              d: tfInlineAnswers.d,
            }
          : null);
      if (!tfAns) {
        errors.push({
          line: block.startLine,
          reason: `Câu Đúng/Sai "${prompt.slice(0, 40)}..." thiếu đáp án (thêm dòng "Đáp án: Đ-S-Đ-S" hoặc "(Đúng)/(Sai)").`,
        });
        continue;
      }
      drafts.push({
        line: block.startLine,
        gradeLevel,
        topic,
        categoryTag,
        level,
        type: 'tf4',
        passage,
        prompt,
        statements: {
          a: tfStatements.a!,
          b: tfStatements.b!,
          c: tfStatements.c || 'Ý c',
          d: tfStatements.d || 'Ý d',
        },
        answer: tfAns,
        explanation: explanation || undefined,
      });
    } else if (hasMcq) {
      const resolvedAnswer = parseMcqAnswer(explicitAnswerLine) || starAnswer;
      if (!resolvedAnswer) {
        errors.push({
          line: block.startLine,
          reason: `Câu "${prompt.slice(0, 40)}..." thiếu đáp án đúng (thêm "Đáp án: A" hoặc đánh dấu * trước đáp án đúng).`,
        });
        continue;
      }
      drafts.push({
        line: block.startLine,
        gradeLevel,
        topic,
        categoryTag,
        level,
        type: 'mcq',
        passage,
        prompt,
        options: {
          A: mcqOptions.A!,
          B: mcqOptions.B!,
          C: mcqOptions.C || 'Option C',
          D: mcqOptions.D || 'Option D',
        },
        answer: resolvedAnswer,
        explanation: explanation || undefined,
      });
    } else {
      errors.push({
        line: block.startLine,
        reason: `Câu "${prompt.slice(0, 40)}..." thiếu các phương án A. / B. (hoặc ý a) / b)).`,
      });
    }
  }

  return { drafts, errors, hasHeader: false, truncated };
}

/** Parse an Excel (.xlsx/.xls) or CSV workbook into sheets with parsed question drafts */
export function parseQuestionExcelWorkbook(buffer: ArrayBuffer | Uint8Array): {
  sheets: ParsedQuestionSheet[];
  defaultSheetName: string;
} {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const wb = XLSX.read(data, {
    type: 'array',
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    sheetRows: MAX_QUESTION_IMPORT_ROWS + 30,
  });

  const sheets: ParsedQuestionSheet[] = wb.SheetNames.map((name) => {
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
      parsed: parseQuestionImportGrid(grid),
    };
  });

  const firstWithHeader = sheets.find((s) => s.parsed.hasHeader && s.parsed.drafts.length > 0);
  const mostPopulated = [...sheets].sort(
    (a, b) => b.parsed.drafts.length - a.parsed.drafts.length,
  )[0];
  const defaultSheetName =
    firstWithHeader?.name ??
    (mostPopulated && mostPopulated.parsed.drafts.length > 0
      ? mostPopulated.name
      : sheets[0]?.name ?? '');

  return { sheets, defaultSheetName };
}

/** Convert parsed drafts into deduplicated QuestionBankItem records applying teacher defaults */
export function buildQuestionBankItemsFromDrafts(
  drafts: ParsedQuestionDraft[],
  defaults: BulkQuestionDefaults,
  existingBank: Pick<QuestionBankItem, 'prompt' | 'passage'>[] = [],
): {
  items: QuestionBankItem[];
  skippedDuplicates: number;
} {
  const buildDedupKey = (passage: string | undefined, prompt: string): string =>
    `${foldVietnamese(passage || '')}||${foldVietnamese(prompt)}`;

  const seenKeys = new Set(existingBank.map((q) => buildDedupKey(q.passage, q.prompt)));
  const items: QuestionBankItem[] = [];
  let skippedDuplicates = 0;
  const now = Date.now();

  drafts.forEach((d, idx) => {
    const cleanPrompt = d.prompt.trim();
    const cleanPassage = d.passage?.trim() || undefined;
    const key = buildDedupKey(cleanPassage, cleanPrompt);
    if (!cleanPrompt || seenKeys.has(key)) {
      skippedDuplicates += 1;
      return;
    }
    seenKeys.add(key);

    const resolvedTopic = d.topic?.trim() || defaults.topic.trim() || 'Grammar & Tenses';
    const resolvedCategory =
      d.categoryTag ||
      (cleanPassage ? 'Đoạn văn' : defaults.categoryTag) ||
      inferQuestionCategoryTag({
        topic: resolvedTopic,
        type: d.type,
        passage: cleanPassage,
        prompt: cleanPrompt,
      });

    const base = {
      id: `q-bulk-${now}-${idx}-${Math.floor(Math.random() * 1000)}`,
      subject: 'Tiếng Anh',
      gradeLevel: d.gradeLevel || defaults.gradeLevel,
      topic: resolvedTopic,
      categoryTag: resolvedCategory,
      level: d.level || defaults.level,
      passage: cleanPassage,
      prompt: cleanPrompt,
      explanation: d.explanation?.trim() || undefined,
      code: 'GV-LOAT',
      createdAt: now + idx,
    };

    if (d.type === 'tf4' && d.statements && typeof d.answer === 'object') {
      items.push({
        ...base,
        type: 'tf4',
        statements: d.statements,
        answer: d.answer,
      });
    } else if (d.options && typeof d.answer === 'string') {
      items.push({
        ...base,
        type: 'mcq',
        options: d.options,
        answer: d.answer,
      });
    }
  });

  return { items, skippedDuplicates };
}

/** Generate a clean, ready-to-fill Excel (.xlsx) template for bulk question import (separating Passage vs Question columns) */
export function buildSampleQuestionExcelBytes(): Uint8Array {
  const rows = [
    [
      'Khối lớp',
      'Chủ đề',
      'Loại câu hỏi',
      'Mức độ',
      'Hình thức',
      'Đoạn văn (chỉ điền loại Đoạn văn)',
      'Câu hỏi',
      'Đáp án A',
      'Đáp án B',
      'Đáp án C',
      'Đáp án D',
      'Đáp án đúng',
      'Giải thích',
    ],
    [
      'Khối 10',
      'Unit 3',
      'Từ vựng',
      'Nhận biết',
      'Trắc nghiệm',
      '',
      'Solar energy is a ___ source of power that does not run out.',
      'sustainable',
      'fragile',
      'noisy',
      'temporary',
      'A',
      'sustainable = bền vững, có thể duy trì lâu dài.',
    ],
    [
      'Khối 11',
      'Unit 3',
      'Ngữ pháp',
      'Thông hiểu',
      'Trắc nghiệm',
      '',
      'By the time we arrived at the station, the train ___.',
      'left',
      'had left',
      'has left',
      'was leaving',
      'B',
      'Quá khứ hoàn thành diễn tả hành động xảy ra trước một mốc trong quá khứ.',
    ],
    [
      'Khối 11',
      'Unit 4',
      'Đoạn văn',
      'Thông hiểu',
      'Trắc nghiệm',
      'Community gardens are becoming popular in crowded cities. They give residents a quiet place to grow fresh vegetables, reduce food waste, and connect with neighbors of all ages.',
      'According to the passage, what is one benefit of community gardens?',
      'Helping residents grow fresh vegetables and connect with neighbors',
      'Replacing all public parks with shopping centers',
      'Increasing traffic noise in downtown neighborhoods',
      'Forcing families to move out of the city',
      'A',
      'Đoạn văn nêu rõ vườn cộng đồng giúp cư dân trồng rau sạch và gắn kết với hàng xóm.',
    ],
    [
      'Khối 12',
      'Unit 4',
      'Đoạn văn',
      'Vận dụng',
      'Đúng/Sai 4 ý',
      'Green cities design buildings with planted roofs and expand electric bus networks. These measures lower summer street temperatures, cut air pollution, and create safe habitats for native birds.',
      'Decide whether each statement (a–d) is True or False based on the passage.',
      'Green roofs help lower urban temperatures.',
      'Electric bus networks increase air pollution in green cities.',
      'Planted roofs and trees can support habitats for native birds.',
      'Green cities avoid using public transport completely.',
      'Đ-S-Đ-S',
      'Ý a, c đúng theo nội dung đoạn văn đô thị xanh; ý b, d trái với đoạn văn.',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 11 },
    { wch: 16 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 52 },
    { wch: 42 },
    { wch: 26 },
    { wch: 26 },
    { wch: 26 },
    { wch: 26 },
    { wch: 13 },
    { wch: 38 },
  ];

  const guideRows = [
    ['Cột', 'Tên cột', 'Cách điền chuẩn'],
    ['A', 'Khối lớp', 'Ghi: Khối 10, Khối 11 hoặc Khối 12 (để trống sẽ lấy theo Khối mặc định trên giao diện).'],
    ['B', 'Chủ đề', 'Tên chủ đề / Unit (ví dụ: Unit 3, Unit 4, Grammar & Tenses...).'],
    ['C', 'Loại câu hỏi', 'Ghi 1 trong 4 loại: Từ vựng | Ngữ pháp | Sắp xếp trật tự câu | Đoạn văn.'],
    ['D', 'Mức độ', 'Ghi: Nhận biết | Thông hiểu | Vận dụng | Vận dụng cao.'],
    ['E', 'Hình thức', 'Ghi: Trắc nghiệm (ABCD) hoặc Đúng/Sai 4 ý (a-b-c-d).'],
    [
      'F',
      'Đoạn văn (chỉ điền loại Đoạn văn)',
      'Đặt toàn bộ nội dung bài đọc / đoạn văn vào RIÊNG cột này. Khi hiển thị cho giáo viên và học sinh, đoạn văn sẽ nằm trong khung đọc riêng biệt. Với các loại Từ vựng / Ngữ pháp / Sắp xếp câu thì để trống cột này.',
    ],
    [
      'G',
      'Câu hỏi',
      'Đặt RIÊNG phần câu hỏi hoặc yêu cầu làm bài vào cột này (KHÔNG gộp chung với đoạn văn) để học sinh dễ đọc và phân biệt rõ phần đoạn văn và phần câu hỏi.',
    ],
    ['H – K', 'Đáp án A / B / C / D', 'Với Trắc nghiệm: điền 4 phương án A, B, C, D. Với Đúng/Sai 4 ý: điền 4 nhận định a, b, c, d.'],
    ['L', 'Đáp án đúng', 'Trắc nghiệm: điền A, B, C hoặc D. Đúng/Sai 4 ý: điền Đ-S-Đ-S hoặc T-F-T-F.'],
    ['M', 'Giải thích', 'Giải thích ngắn bằng tiếng Việt (tùy chọn).'],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 10 }, { wch: 34 }, { wch: 82 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MauCauHoi');
  XLSX.utils.book_append_sheet(wb, wsGuide, 'HuongDan');
  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}
