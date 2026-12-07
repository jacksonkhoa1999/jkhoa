import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { SEED_CLASSES, SEED_STUDENTS } from '../data/seed';
import {
  buildBulkStudentAccounts,
  buildCredentialsCsv,
  buildCredentialsExcelBytes,
  buildSampleExcelBytes,
  buildUniqueUsername,
  computeStudentAccessKey,
  createTeacherAccount,
  escapeCsvCell,
  parseExcelWorkbook,
  parseStudentImportGrid,
  parseStudentImportText,
  reissueStudentCredentials,
  removeStudentsByIds,
  verifyPassword,
} from './accounts';

test('createTeacherAccount hashes password with salt and verifies correctly', async () => {
  const teacher = await createTeacherAccount('Cô Lan Anh', 'giaovien', 'MatKhau@2026');
  assert.equal(teacher.username, 'giaovien');
  assert.ok(teacher.passwordHash.length >= 16);
  assert.notEqual(teacher.passwordHash, 'MatKhau@2026');

  assert.equal(await verifyPassword('MatKhau@2026', teacher.passwordSalt, teacher.passwordHash), true);
  assert.equal(await verifyPassword('SaiMatKhau', teacher.passwordSalt, teacher.passwordHash), false);
});

test('parseStudentImportText handles Vietnamese CSV headers, Excel tabs, and headerless lines', () => {
  const csv = [
    'STT,Họ và tên,Tên đăng nhập,Mật khẩu,Lớp',
    '1,Nguyễn Thị Mai,nguyenthimai,123456,10A1',
    '2,Lê Văn Hùng,,,10A3',
  ].join('\n');

  const parsed = parseStudentImportText(csv);
  assert.equal(parsed.hasHeader, true);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].fullName, 'Nguyễn Thị Mai');
  assert.equal(parsed.rows[0].username, 'nguyenthimai');
  assert.equal(parsed.rows[0].password, '123456');
  assert.equal(parsed.rows[1].className, '10A3');

  // Tab-separated Excel paste with split Họ đệm + Tên
  const tsv = 'Họ đệm\tTên\tLớp\nTrần Quốc\tBảo\t10A2\nPhạm Mỹ\tDuyên\t10A2';
  const tsvParsed = parseStudentImportText(tsv);
  assert.equal(tsvParsed.hasHeader, true);
  assert.equal(tsvParsed.rows[0].fullName, 'Trần Quốc Bảo');
  assert.equal(tsvParsed.rows[1].fullName, 'Phạm Mỹ Duyên');

  // Headerless simple list of names
  const plain = 'Đỗ Minh Quân\nBùi Thanh Trúc';
  const plainParsed = parseStudentImportText(plain);
  assert.equal(plainParsed.hasHeader, false);
  assert.equal(plainParsed.rows.length, 2);
  assert.equal(plainParsed.rows[0].fullName, 'Đỗ Minh Quân');
});

test('parseExcelWorkbook parses real .xlsx workbooks including multi-sheet school banners and Mã HS', () => {
  // 1. Sample Excel template round-trip
  const sampleBytes = buildSampleExcelBytes();
  const sampleBook = parseExcelWorkbook(sampleBytes);
  assert.equal(sampleBook.sheets.length, 1);
  assert.equal(sampleBook.defaultSheetName, 'DanhSachHocSinh');
  assert.equal(sampleBook.sheets[0].parsed.rows.length, 4);
  assert.equal(sampleBook.sheets[0].parsed.rows[0].fullName, 'Nguyễn Hoàng Minh');
  assert.equal(sampleBook.sheets[0].parsed.rows[0].username, 'hoangminh.10a1');

  // 2. Multi-sheet Vietnamese school export with 6 top title rows, split Họ đệm + Tên, Mã HS, and footer row
  const wb = XLSX.utils.book_new();
  const emptyWs = XLSX.utils.aoa_to_sheet([['Hướng dẫn sử dụng']]);
  const schoolWs = XLSX.utils.aoa_to_sheet([
    ['SỞ GIÁO DỤC VÀ ĐÀO TẠO'],
    ['TRƯỜNG THPT NGUYỄN DU'],
    [''],
    ['DANH SÁCH HỌC SINH NĂM HỌC 2026 - 2027'],
    [''],
    ['STT', 'Mã HS', 'Họ đệm', 'Tên', 'Lớp'],
    ['1', 'HS2026001', 'Nguyễn Thanh', 'Tùng', '10A5'],
    ['2', 'HS2026002', 'Lê Ngọc', 'Hân', '10A5'],
    ['Tổng số: 2 học sinh', '', '', '', ''],
  ]);
  XLSX.utils.book_append_sheet(wb, emptyWs, 'HuongDan');
  XLSX.utils.book_append_sheet(wb, schoolWs, '10A5');
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array;

  const parsedWb = parseExcelWorkbook(buf);
  assert.equal(parsedWb.defaultSheetName, '10A5');
  const sheet10A5 = parsedWb.sheets.find((s) => s.name === '10A5')!;
  assert.equal(sheet10A5.parsed.hasHeader, true);
  assert.equal(sheet10A5.parsed.rows.length, 2);
  assert.equal(sheet10A5.parsed.rows[0].fullName, 'Nguyễn Thanh Tùng');
  assert.equal(sheet10A5.parsed.rows[0].username, 'hs2026001');
  assert.equal(sheet10A5.parsed.rows[1].fullName, 'Lê Ngọc Hân');
  assert.equal(sheet10A5.parsed.rows[1].className, '10A5');
});

test('parseStudentImportGrid shifts leading numeric STT column on headerless sheets', () => {
  const parsed = parseStudentImportGrid([
    ['1', 'Nguyễn Văn An', 'nguyenvanan', 'mk123', '10A1'],
    ['2', 'Trần Thị Bình', '', '', '10A2'],
  ]);
  assert.equal(parsed.hasHeader, false);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].fullName, 'Nguyễn Văn An');
  assert.equal(parsed.rows[0].username, 'nguyenvanan');
  assert.equal(parsed.rows[1].fullName, 'Trần Thị Bình');
});

test('buildUniqueUsername avoids duplicates cleanly', () => {
  const taken = new Set(['minhkhoa', 'minhkhoa2']);
  assert.equal(buildUniqueUsername('', 'Minh Khoa', taken), 'minhkhoa3');
  assert.equal(buildUniqueUsername('BaoNgoc!', 'Trần Bảo Ngọc', taken), 'baongoc');
});

test('buildBulkStudentAccounts creates hashed student records, auto-creates new classes, and supports login verification', async () => {
  const parsed = parseStudentImportText(
    'Họ và tên,Tên đăng nhập,Mật khẩu,Lớp\nNguyễn Bảo An,baoan.10a1,an2026,10A1\nTrần Gia Bảo,,,10A9',
  );

  const res = await buildBulkStudentAccounts({
    rows: parsed.rows,
    defaultClassId: 'cls-10a1',
    existingStudents: SEED_STUDENTS,
    existingClasses: SEED_CLASSES,
  });

  assert.equal(res.createdStudents.length, 2);
  assert.equal(res.createdClasses.length, 1);
  assert.equal(res.createdClasses[0].name, '10A9');
  assert.equal(res.credentials[0].username, 'baoan.10a1');
  assert.equal(res.credentials[0].password, 'an2026');
  assert.equal(res.credentials[1].username, 'trangiabao');
  assert.ok(res.credentials[1].password.length >= 6);

  // Verify the newly created students can authenticate using their generated credentials
  const s0 = res.createdStudents[0];
  const s1 = res.createdStudents[1];
  assert.equal(await verifyPassword('an2026', s0.passwordSalt, s0.passwordHash), true);
  assert.equal(await verifyPassword(res.credentials[1].password, s1.passwordSalt, s1.passwordHash), true);
});

test('removeStudentsByIds deletes selected or bulk student records accurately', () => {
  const ids = new Set(['stu-2', 'stu-4']);
  const remaining = removeStudentsByIds(SEED_STUDENTS, ids);
  assert.equal(remaining.length, SEED_STUDENTS.length - 2);
  assert.equal(remaining.some((s) => s.id === 'stu-2' || s.id === 'stu-4'), false);
});

test('escapeCsvCell and buildCredentialsExcelBytes neutralize spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+1234'), "'+1234");
  const csv = buildCredentialsCsv([
    { id: '1', name: '=Evil', username: 'u1', password: 'p1', className: '10A1' },
  ]);
  assert.ok(csv.includes("'=Evil"));

  const xlsxBytes = buildCredentialsExcelBytes([
    { id: '1', name: '=SUM(A1:A2)', username: 'u1', password: 'p1', className: '10A1' },
  ]);
  const readBack = XLSX.read(xlsxBytes, { type: 'array' });
  const sheet = readBack.Sheets[readBack.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
  assert.equal(rows[1][0], "'=SUM(A1:A2)");
});

test('computeStudentAccessKey generates deterministic 64-hex key resilient to @prefix and whitespace', async () => {
  const k1 = await computeStudentAccessKey('baoan.10a1', 'an2026');
  const k2 = await computeStudentAccessKey('  @BaoAn.10A1 ', '  an2026  ');
  const kWrong = await computeStudentAccessKey('baoan.10a1', 'an2027');

  assert.match(k1, /^[a-f0-9]{64}$/);
  assert.equal(k1, k2);
  assert.notEqual(k1, kWrong);
});

test('buildBulkStudentAccounts attaches matching accessKey and reissueStudentCredentials upgrades legacy records', async () => {
  const res = await buildBulkStudentAccounts({
    rows: [{ line: 1, fullName: 'Lê Minh Khôi', username: 'khoi10a1', password: 'mk 2026 ', className: '10A1' }],
    defaultClassId: 'cls-10a1',
    existingStudents: [],
    existingClasses: SEED_CLASSES,
  });

  const stu = res.createdStudents[0];
  assert.ok(stu.accessKey);
  assert.equal(stu.issuedPassword, 'mk 2026');
  assert.equal(stu.issuedPassword, res.credentials[0].password);
  assert.equal(await verifyPassword(stu.issuedPassword!, stu.passwordSalt, stu.passwordHash), true);
  assert.equal(stu.accessKey, await computeStudentAccessKey('khoi10a1', stu.issuedPassword!));

  // Simulate legacy local student without accessKey
  const legacy = { ...stu, accessKey: undefined, issuedPassword: undefined };
  const reissued = await reissueStudentCredentials([legacy], SEED_CLASSES);
  assert.equal(reissued.updates.length, 1);
  assert.equal(reissued.credentials.length, 1);
  assert.equal(reissued.updates[0].issuedPassword, reissued.credentials[0].password);
  assert.match(reissued.updates[0].accessKey, /^[a-f0-9]{64}$/);
  assert.equal(
    reissued.updates[0].accessKey,
    await computeStudentAccessKey(legacy.username, reissued.updates[0].issuedPassword),
  );
  assert.equal(
    await verifyPassword(
      reissued.updates[0].issuedPassword,
      reissued.updates[0].salt,
      reissued.updates[0].hash,
    ),
    true,
  );
});

