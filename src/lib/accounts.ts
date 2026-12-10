import * as XLSX from 'xlsx';
import type { ClassRoom, CompanionSpecies, StudentRecord, TeacherAccount } from '../types';
import { foldVietnamese } from './engine';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 500;

export interface ParsedImportRow {
  line: number;
  fullName: string;
  username: string;
  password: string;
  className: string;
}

export interface ParsedSheetData {
  name: string;
  grid: string[][];
  parsed: {
    rows: ParsedImportRow[];
    hasHeader: boolean;
    truncated: boolean;
  };
}

export interface CreatedStudentCredential {
  id: string;
  name: string;
  username: string;
  password: string;
  className: string;
}

const SPECIES_POOL: CompanionSpecies[] = ['hoalan', 'thuyquy', 'mochac', 'kimmieu'];

/** Generate a cryptographically random salt (hex) */
export function createSalt(bytes = 12): string {
  const buf = new Uint8Array(bytes);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < bytes; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Generate a readable temporary student password (avoiding ambiguous chars) */
export function generateTempPassword(length = 8): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const buf = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[buf[i] % alphabet.length];
  }
  return out;
}

/** Salted SHA-256 password hash using Web Crypto (works in modern browsers & Node 20+) */
export async function hashPassword(password: string, salt: string): Promise<string> {
  const payload = `${salt}:${password}`;
  const encoder = new TextEncoder();
  const data = encoder.encode(payload);

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Fallback non-subtle deterministic mixing if running in an insecure HTTP context without crypto.subtle
  let h1 = 0xdeadbeef ^ data.length;
  let h2 = 0x41c6ce57 ^ data.length;
  for (let i = 0; i < data.length; i++) {
    const ch = data[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export async function verifyPassword(
  password: string,
  salt: string | undefined,
  expectedHash: string | undefined,
): Promise<boolean> {
  if (!password || !salt || !expectedHash) return false;
  const computed = await hashPassword(password, salt);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Compute a deterministic 64-char hex SHA-256 access key from normalized username + trimmed password.
 * Used as the non-enumerable Firestore document ID in `/studentAccess/{accessKey}` so students can
 * authenticate from any device without exposing any password hashes or user lists.
 */
export async function computeStudentAccessKey(username: string, password: string): Promise<string> {
  const cleanUser = normalizeUsername(username);
  const cleanPass = String(password ?? '').trim();
  const payload = `stanhngu-access-v1:${cleanUser}:${cleanPass}`;
  const data = new TextEncoder().encode(payload);

  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Deterministic 64-hex fallback for non-secure HTTP contexts lacking crypto.subtle
  let acc = '';
  for (let round = 0; round < 4; round++) {
    let h1 = (0xdeadbeef ^ data.length ^ (round * 0x9e3779b1)) >>> 0;
    let h2 = (0x41c6ce57 ^ data.length ^ (round * 0x85ebca6b)) >>> 0;
    for (let i = 0; i < data.length; i++) {
      const ch = data[i];
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    acc += (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }
  return acc.slice(0, 64);
}

export async function createTeacherAccount(
  name: string,
  username: string,
  password: string,
): Promise<TeacherAccount> {
  const cleanUser = normalizeUsername(username);
  const salt = createSalt();
  const passwordHash = await hashPassword(password, salt);
  return {
    name: name.trim() || 'Giáo viên Tiếng Anh',
    username: cleanUser || 'giaovien',
    passwordSalt: salt,
    passwordHash,
    createdAt: Date.now(),
  };
}

export function normalizeUsername(raw: string): string {
  return foldVietnamese(raw)
    .replace(/[^a-z0-9._-]+/g, '')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 32);
}

/** Suggest a unique username from Vietnamese full name (e.g. "Nguyễn Minh Khoa" -> "nguyenminhkhoa") */
export function buildUniqueUsername(
  preferredUsername: string,
  fullName: string,
  existingUsernames: Set<string>,
): string {
  const baseRaw = preferredUsername.trim()
    ? normalizeUsername(preferredUsername)
    : foldVietnamese(fullName).replace(/[^a-z0-9]+/g, '').slice(0, 24);
  const base = baseRaw || 'hocvien';
  let candidate = base;
  let suffix = 2;
  while (existingUsernames.has(candidate)) {
    candidate = `${base}${suffix}`;
    suffix += 1;
  }
  existingUsernames.add(candidate);
  return candidate;
}

function normHeader(h: string): string {
  return foldVietnamese(h).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

type ColumnKind = '' | 'stt' | 'name' | 'last' | 'first' | 'username' | 'studentId' | 'password' | 'class';

function detectColumnKind(header: string): ColumnKind {
  const v = normHeader(header);
  if (!v) return '';
  if (/^(stt|so tt|tt|no|so thu tu)$/.test(v)) return 'stt';
  if (/mat khau|password|^pass/.test(v)) return 'password';
  if (/ten dang nhap|tai khoan|username|^user|login|^email$/.test(v)) return 'username';
  if (/^(ma hs|ma hoc sinh|ma hv|ma hoc vien|ma sv|mhs|student id|ma dinh danh)$/.test(v)) return 'studentId';
  if (/^(lop|lop hoc|ten lop|class|class name|khoi lop)$/.test(v) || /^lop /.test(v)) return 'class';
  if (/^ho (va )?(ten )?dem$|^ho (va )?dem$|^ho lot$|^ho va ten lot$|^ho$/.test(v)) return 'last';
  if (/^ten$|^first name$|^ten goi$/.test(v)) return 'first';
  if (/ho (va )?ten|ten hoc (vien|sinh)|^hoc (vien|sinh)$|full ?name|^name$/.test(v)) return 'name';
  return '';
}

/** Split a delimited line (supports quoted CSV fields, commas, semicolons, or Excel tabs) */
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

/** Parse a 2D spreadsheet grid (from Excel .xlsx/.xls or CSV/TSV) into structured student import rows */
export function parseStudentImportGrid(rawGrid: string[][]): {
  rows: ParsedImportRow[];
  hasHeader: boolean;
  truncated: boolean;
} {
  const grid = rawGrid
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (!grid.length) return { rows: [], hasHeader: false, truncated: false };

  let headerIdx = -1;
  let colMap: Partial<Record<'name' | 'last' | 'first' | 'username' | 'password' | 'class', number>> = {};

  // Scan up to first 20 non-empty rows to handle school spreadsheets with title banners
  for (let i = 0; i < Math.min(20, grid.length); i++) {
    const found: Partial<Record<'name' | 'last' | 'first' | 'username' | 'studentId' | 'password' | 'class', number>> =
      {};
    grid[i].forEach((cell, ci) => {
      const kind = detectColumnKind(cell);
      if (kind && kind !== 'stt' && found[kind] === undefined) {
        found[kind] = ci;
      }
    });
    if (
      found.name !== undefined ||
      (found.last !== undefined && found.first !== undefined) ||
      found.username !== undefined
    ) {
      headerIdx = i;
      colMap = {
        name: found.name,
        last: found.last,
        first: found.first,
        username: found.username ?? found.studentId,
        password: found.password,
        class: found.class,
      };
      break;
    }
  }

  if (headerIdx < 0) {
    // Detect leading numeric STT column in headerless sheets (e.g., "1 | Nguyễn Văn An | 10A1")
    const sampleRows = grid.slice(0, Math.min(5, grid.length));
    const looksLikeStt =
      sampleRows.length > 0 &&
      sampleRows.every((r) => r.length >= 2 && /^\d+\.?$/.test(r[0]) && /[a-zA-ZÀ-ỹ]/.test(r[1]));
    if (looksLikeStt) {
      colMap = { name: 1, username: 2, password: 3, class: 4 };
    } else {
      colMap = { name: 0, username: 1, password: 2, class: 3 };
    }
  }

  const rows: ParsedImportRow[] = [];
  let truncated = false;

  for (let i = headerIdx + 1; i < grid.length; i++) {
    if (rows.length >= MAX_IMPORT_ROWS) {
      truncated = true;
      break;
    }
    const r = grid[i];
    const get = (k: 'name' | 'last' | 'first' | 'username' | 'password' | 'class') =>
      colMap[k] !== undefined ? String(r[colMap[k]!] ?? '').trim() : '';

    let fullName = get('name');
    if (!fullName && (colMap.last !== undefined || colMap.first !== undefined)) {
      fullName = `${get('last')} ${get('first')}`.trim();
    }
    let username = get('username');
    if (username.includes('@')) {
      username = username.split('@')[0];
    }
    const password = get('password').replace(/\.0$/, '');
    const className = get('class').replace(/\s+/g, ' ');

    if (!fullName && !username) continue;

    // Skip footer/summary lines common in school Excel exports (e.g., "Tổng cộng: 40")
    const foldedName = foldVietnamese(fullName);
    if (/^(tong cong|tong so|cong hoa|nguoi lap|giao vien chu nhiem|ky ten)\b/.test(foldedName) && !username) {
      continue;
    }

    rows.push({
      line: i + 1,
      fullName: fullName.replace(/\s+/g, ' ') || username,
      username: normalizeUsername(username),
      password,
      className,
    });
  }

  return { rows, hasHeader: headerIdx >= 0, truncated };
}

/** Parse pasted text or uploaded CSV/TSV/TXT into structured student import rows */
export function parseStudentImportText(rawText: string): {
  rows: ParsedImportRow[];
  hasHeader: boolean;
  truncated: boolean;
} {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = cleaned.split('\n').filter((l) => l.trim().length > 0);
  if (!rawLines.length) return { rows: [], hasHeader: false, truncated: false };

  // Detect primary delimiter from first non-empty line
  const sample = rawLines[0];
  const delimiter = sample.includes('\t')
    ? '\t'
    : sample.includes(';') && !sample.includes(',')
      ? ';'
      : ',';

  const grid = rawLines.map((line) => splitDelimitedLine(line, delimiter));
  return parseStudentImportGrid(grid);
}

/** Parse an uploaded Excel workbook (.xlsx, .xls, .ods) safely in-browser */
export function parseExcelWorkbook(buffer: ArrayBuffer | Uint8Array): {
  sheets: ParsedSheetData[];
  defaultSheetName: string;
} {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const workbook = XLSX.read(data, {
    type: 'array',
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    sheetRows: MAX_IMPORT_ROWS + 30,
  });

  const sheets: ParsedSheetData[] = workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: false,
    });
    const grid = rawRows.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : [],
    );
    return {
      name: sheetName,
      grid,
      parsed: parseStudentImportGrid(grid),
    };
  });

  const firstWithHeader = sheets.find((s) => s.parsed.hasHeader && s.parsed.rows.length > 0);
  const mostPopulated = [...sheets].sort((a, b) => b.parsed.rows.length - a.parsed.rows.length)[0];
  const defaultSheetName =
    firstWithHeader?.name ??
    (mostPopulated && mostPopulated.parsed.rows.length > 0 ? mostPopulated.name : sheets[0]?.name ?? '');
  return { sheets, defaultSheetName };
}

/** Convert a 2D sheet grid into tab-separated text so teachers can also review/edit in the textarea */
export function gridToTsv(grid: string[][]): string {
  return grid
    .map((row) => row.map((cell) => String(cell ?? '').replace(/[\r\n\t]+/g, ' ').trim()).join('\t'))
    .join('\n');
}

function sanitizeExcelCell(value: string): string {
  const str = String(value ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

/** Build a ready-to-edit Excel (.xlsx) template file for teachers */
export function buildSampleExcelBytes(): Uint8Array {
  const rows = [
    ['Họ và tên', 'Tên đăng nhập', 'Mật khẩu', 'Lớp'],
    ['Nguyễn Hoàng Minh', 'hoangminh.10a1', 'hs202601', '10A1'],
    ['Trần Khánh Ngọc', '', 'hs202602', '10A1'],
    ['Lê Gia Phúc', '', '', '10A2'],
    ['Phạm Quỳnh Anh', '', '', '10A3'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 18 }, { wch: 14 }, { wch: 12 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DanhSachHocSinh');
  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}

/** Build an Excel (.xlsx) credentials export file for handing out student accounts */
export function buildCredentialsExcelBytes(credentials: CreatedStudentCredential[]): Uint8Array {
  const rows = [
    ['Họ và tên', 'Tên đăng nhập', 'Mật khẩu', 'Lớp'],
    ...credentials.map((c) => [
      sanitizeExcelCell(c.name),
      sanitizeExcelCell(c.username),
      sanitizeExcelCell(c.password),
      sanitizeExcelCell(c.className),
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 24 }, { wch: 20 }, { wch: 16 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'TaiKhoanHocSinh');
  const raw = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | Uint8Array;
  return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
}

export function normalizeClassKey(name: string): string {
  return foldVietnamese(name).replace(/^lop\s+/, '').trim();
}

/** Build StudentRecord[] + any newly referenced ClassRoom[] + plaintext credentials for one-time handoff */
export async function buildBulkStudentAccounts(params: {
  rows: ParsedImportRow[];
  defaultClassId: string;
  defaultPassword?: string;
  existingStudents: StudentRecord[];
  existingClasses: ClassRoom[];
}): Promise<{
  createdStudents: StudentRecord[];
  createdClasses: ClassRoom[];
  credentials: CreatedStudentCredential[];
}> {
  const existingUsernames = new Set(params.existingStudents.map((s) => s.username.toLowerCase()));
  const classLookup = new Map<string, ClassRoom>();
  for (const cls of params.existingClasses) {
    classLookup.set(normalizeClassKey(cls.name), cls);
    const shortCode = cls.name.split(' - ')[0];
    if (shortCode) classLookup.set(normalizeClassKey(shortCode), cls);
  }

  const createdClasses: ClassRoom[] = [];
  const createdStudents: StudentRecord[] = [];
  const credentials: CreatedStudentCredential[] = [];

  for (let i = 0; i < params.rows.length; i++) {
    const row = params.rows[i];
    const username = buildUniqueUsername(row.username, row.fullName, existingUsernames);
    const plainPassword =
      row.password.trim() ||
      (params.defaultPassword && params.defaultPassword.trim()) ||
      generateTempPassword(8);

    let targetClassId = params.defaultClassId;
    let resolvedClassName =
      params.existingClasses.find((c) => c.id === params.defaultClassId)?.name || '10A1';

    if (row.className) {
      const key = normalizeClassKey(row.className);
      const existingCls = classLookup.get(key);
      if (existingCls) {
        targetClassId = existingCls.id;
        resolvedClassName = existingCls.name;
      } else {
        const newCls: ClassRoom = {
          id: `cls-${key.replace(/[^a-z0-9]+/g, '-') || Date.now()}-${createdClasses.length + 1}`,
          name: row.className,
          description: `Lớp học tạo tự động khi nhập danh sách học viên`,
          studentCount: 0,
          avgScore: 0,
          toneIndex: (params.existingClasses.length + createdClasses.length) % 4,
        };
        classLookup.set(key, newCls);
        createdClasses.push(newCls);
        targetClassId = newCls.id;
        resolvedClassName = newCls.name;
      }
    }

    const salt = createSalt();
    const passwordHash = await hashPassword(plainPassword, salt);
    const accessKey = await computeStudentAccessKey(username, plainPassword);
    const id = `stu-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`;

    createdStudents.push({
      id,
      name: row.fullName,
      username,
      classId: targetClassId,
      weeklyXp: 0,
      streak: 0,
      avgScore: 0,
      companionSpecies: SPECIES_POOL[(params.existingStudents.length + i) % SPECIES_POOL.length],
      companionStage: 1,
      weakTopic: 'Grammar & Tenses',
      passwordSalt: salt,
      passwordHash,
      accessKey,
      issuedPassword: plainPassword,
      createdAt: Date.now(),
    });

    credentials.push({
      id,
      name: row.fullName,
      username,
      password: plainPassword,
      className: resolvedClassName,
    });
  }

  return { createdStudents, createdClasses, credentials };
}

/** Generate fresh passwords + SHA-256 cloud accessKeys for students missing cloud login keys */
export async function reissueStudentCredentials(
  students: StudentRecord[],
  classes: ClassRoom[],
): Promise<{
  updates: { studentId: string; salt: string; hash: string; accessKey: string; issuedPassword: string }[];
  credentials: CreatedStudentCredential[];
}> {
  const updates: {
    studentId: string;
    salt: string;
    hash: string;
    accessKey: string;
    issuedPassword: string;
  }[] = [];
  const credentials: CreatedStudentCredential[] = [];

  for (const stu of students) {
    const newPass = generateTempPassword(8);
    const salt = createSalt();
    const hash = await hashPassword(newPass, salt);
    const accessKey = await computeStudentAccessKey(stu.username, newPass);
    const clsName = classes.find((c) => c.id === stu.classId)?.name || stu.classId;
    updates.push({ studentId: stu.id, salt, hash, accessKey, issuedPassword: newPass });
    credentials.push({
      id: stu.id,
      name: stu.name,
      username: stu.username,
      password: newPass,
      className: clsName,
    });
  }

  return { updates, credentials };
}

/** Remove checked/selected student IDs from roster */
export function removeStudentsByIds(students: StudentRecord[], idsToRemove: Set<string>): StudentRecord[] {
  return students.filter((s) => !idsToRemove.has(s.id));
}

/** Escape a CSV cell safely and neutralize spreadsheet formula injection (=, +, -, @) */
export function escapeCsvCell(value: string): string {
  let safe = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCredentialsCsv(credentials: CreatedStudentCredential[]): string {
  const header = ['Họ và tên', 'Tên đăng nhập', 'Mật khẩu', 'Lớp'].map(escapeCsvCell).join(',');
  const lines = credentials.map((c) =>
    [c.name, c.username, c.password, c.className].map(escapeCsvCell).join(','),
  );
  return '\uFEFF' + [header, ...lines].join('\n');
}
