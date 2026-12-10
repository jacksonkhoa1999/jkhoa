import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { AppState, ClassRoom, StudentRecord } from '../types';
import {
  buildBulkStudentAccounts,
  buildCredentialsCsv,
  buildCredentialsExcelBytes,
  buildSampleExcelBytes,
  computeStudentAccessKey,
  createSalt,
  generateTempPassword,
  gridToTsv,
  hashPassword,
  MAX_IMPORT_FILE_BYTES,
  MAX_IMPORT_ROWS,
  parseExcelWorkbook,
  parseStudentImportText,
  reissueStudentCredentials,
  type CreatedStudentCredential,
  type ParsedSheetData,
} from '../lib/accounts';
import { foldVietnamese, SKILL_SHORT_LABELS } from '../lib/engine';
import { sfx } from '../lib/audio';
import { CompanionSvg } from './CompanionSvg';

interface TeacherStudentsViewProps {
  state: AppState;
  cloudTeacherEmail: string | null;
  cloudSyncing: boolean;
  cloudError: string;
  onConnectCloud: () => Promise<void>;
  onForceSyncCloud: () => Promise<void>;
  onCreateRemedialExam: (topic: string) => void;
  onAddStudents: (students: StudentRecord[], newClasses: ClassRoom[]) => void;
  onDeleteStudents: (ids: string[]) => void;
  onUpdateStudentPassword: (
    studentId: string,
    salt: string,
    hash: string,
    accessKey: string,
    issuedPassword: string,
  ) => void;
  onBatchUpdateStudentPasswords: (
    updates: {
      studentId: string;
      salt: string;
      hash: string;
      accessKey: string;
      issuedPassword: string;
    }[],
  ) => void;
}

const SAMPLE_IMPORT_TEXT = [
  'Họ và tên,Tên đăng nhập,Mật khẩu,Lớp',
  'Nguyễn Hoàng Minh,hoangminh.10a1,hs202601,10A1',
  'Trần Khánh Ngọc,,hs202602,10A1',
  'Lê Gia Phúc,,,10A2',
  'Phạm Quỳnh Anh,,,10A3',
].join('\n');

export function TeacherStudentsView({
  state,
  cloudTeacherEmail,
  cloudSyncing,
  cloudError,
  onConnectCloud,
  onForceSyncCloud,
  onCreateRemedialExam,
  onAddStudents,
  onDeleteStudents,
  onUpdateStudentPassword,
  onBatchUpdateStudentPasswords,
}: TeacherStudentsViewProps) {
  const [subTab, setSubTab] = useState<'roster' | 'create' | 'import'>('roster');

  // Roster filter & selection state
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  // Inline Delete Confirmation Modal
  const [deleteDialog, setDeleteDialog] = useState<null | {
    mode: 'selected' | 'all';
    ids: string[];
  }>(null);
  const [confirmWord, setConfirmWord] = useState('');

  // Single student creation form
  const [singleName, setSingleName] = useState('');
  const [singleUsername, setSingleUsername] = useState('');
  const [singlePassword, setSinglePassword] = useState(() => generateTempPassword(8));
  const [singleClassId, setSingleClassId] = useState(state.classes[0]?.id || 'cls-10a1');
  const [singleError, setSingleError] = useState('');

  // Bulk import state
  const [rawImportText, setRawImportText] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [excelSheets, setExcelSheets] = useState<ParsedSheetData[]>([]);
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [importError, setImportError] = useState('');
  const [importClassId, setImportClassId] = useState(state.classes[0]?.id || 'cls-10a1');
  const [importDefaultPass, setImportDefaultPass] = useState('');
  const [importing, setImporting] = useState(false);

  // Newly created credentials panel (shown once after single/bulk creation or password reset)
  const [recentCredentials, setRecentCredentials] = useState<CreatedStudentCredential[]>([]);
  const [copyFeedback, setCopyFeedback] = useState('');

  // Roster password visibility & per-row copy feedback
  const [showPasswords, setShowPasswords] = useState(true);
  const [copiedPassId, setCopiedPassId] = useState<string | null>(null);

  // Filtered students list
  const filteredStudents = useMemo(() => {
    const q = foldVietnamese(query);
    return state.students.filter((s) => {
      if (classFilter !== 'all' && s.classId !== classFilter) return false;
      if (!q) return true;
      return (
        foldVietnamese(s.name).includes(q) ||
        foldVietnamese(s.username).includes(q) ||
        foldVietnamese(s.weakTopic).includes(q)
      );
    });
  }, [state.students, query, classFilter]);

  const visibleSelectedIds = useMemo(
    () => filteredStudents.filter((s) => selectedIds.has(s.id)).map((s) => s.id),
    [filteredStudents, selectedIds],
  );

  const allVisibleSelected =
    filteredStudents.length > 0 && visibleSelectedIds.length === filteredStudents.length;
  const someVisibleSelected =
    visibleSelectedIds.length > 0 && visibleSelectedIds.length < filteredStudents.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  // Parsed bulk import preview (supports active Excel sheet, merged multi-sheet Excel, or pasted/CSV text)
  const parsedImport = useMemo(() => {
    if (excelSheets.length > 0 && activeSheetName === '__ALL__') {
      const mergedRows = [];
      let anyHeader = false;
      let truncated = false;
      for (const sheet of excelSheets) {
        if (sheet.parsed.hasHeader) anyHeader = true;
        for (const r of sheet.parsed.rows) {
          if (mergedRows.length >= MAX_IMPORT_ROWS) {
            truncated = true;
            break;
          }
          mergedRows.push({
            ...r,
            className: r.className || sheet.name,
          });
        }
        if (truncated) break;
      }
      return { rows: mergedRows, hasHeader: anyHeader, truncated };
    }
    if (excelSheets.length > 0 && activeSheetName) {
      const found = excelSheets.find((s) => s.name === activeSheetName);
      if (found) return found.parsed;
    }
    return parseStudentImportText(rawImportText);
  }, [excelSheets, activeSheetName, rawImportText]);

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredStudents.forEach((s) => next.delete(s.id));
      } else {
        filteredStudents.forEach((s) => next.add(s.id));
      }
      return next;
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteDialog) return;
    if (deleteDialog.mode === 'all' && foldVietnamese(confirmWord) !== 'xoa') return;
    onDeleteStudents(deleteDialog.ids);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      deleteDialog.ids.forEach((id) => next.delete(id));
      return next;
    });
    sfx.pop();
    setDeleteDialog(null);
    setConfirmWord('');
  };

  const handleCreateSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSingleError('');
    if (!singleName.trim()) {
      setSingleError('Vui lòng nhập họ và tên học sinh.');
      return;
    }
    if (singlePassword.trim().length < 4) {
      setSingleError('Mật khẩu cần tối thiểu 4 ký tự.');
      return;
    }

    const res = await buildBulkStudentAccounts({
      rows: [
        {
          line: 1,
          fullName: singleName.trim(),
          username: singleUsername.trim(),
          password: singlePassword.trim(),
          className: '',
        },
      ],
      defaultClassId: singleClassId,
      existingStudents: state.students,
      existingClasses: state.classes,
    });

    onAddStudents(res.createdStudents, res.createdClasses);
    setRecentCredentials(res.credentials);
    setSingleName('');
    setSingleUsername('');
    setSinglePassword(generateTempPassword(8));
    sfx.complete();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError('');
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    const isExcel = /\.(xlsx|xls|ods)$/i.test(file.name);
    const isText = /\.(csv|tsv|txt)$/i.test(file.name);
    if (!isExcel && !isText) {
      setImportError('Vui lòng chọn file Excel (.xlsx, .xls) hoặc file danh sách (.csv, .tsv, .txt).');
      input.value = '';
      return;
    }
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setImportError('File vượt quá giới hạn 5MB. Hãy tách nhỏ danh sách trước khi tải lên.');
      input.value = '';
      return;
    }

    setImportFileName(file.name);
    try {
      if (isExcel) {
        const buffer = await file.arrayBuffer();
        const workbook = parseExcelWorkbook(buffer);
        if (!workbook.sheets.length) {
          setExcelSheets([]);
          setActiveSheetName('');
          setRawImportText('');
          setImportError('File Excel không có trang tính (sheet) nào chứa dữ liệu.');
          return;
        }
        const defaultSheet =
          workbook.sheets.find((s) => s.name === workbook.defaultSheetName) ?? workbook.sheets[0];
        setExcelSheets(workbook.sheets);
        setActiveSheetName(defaultSheet.name);
        setRawImportText(gridToTsv(defaultSheet.grid));
        if (defaultSheet.parsed.rows.length === 0) {
          setImportError(
            'Đã đọc file Excel nhưng chưa thấy dòng học viên hợp lệ trong sheet hiện tại. Hãy thử chọn sheet khác hoặc kiểm tra cột "Họ và tên".',
          );
        }
      } else {
        const text = await file.text();
        setExcelSheets([]);
        setActiveSheetName('');
        setRawImportText(text);
      }
    } catch {
      setExcelSheets([]);
      setActiveSheetName('');
      setImportError(
        'Không thể đọc file Excel này. Hãy kiểm tra file không bị khóa mật khẩu hoặc bị hỏng, rồi thử tải lại.',
      );
    } finally {
      input.value = '';
    }
  };

  const handleSelectExcelSheet = (sheetName: string) => {
    setActiveSheetName(sheetName);
    setImportError('');
    if (sheetName === '__ALL__') {
      const combined = excelSheets
        .filter((s) => s.parsed.rows.length > 0)
        .map((s) => gridToTsv(s.grid))
        .join('\n');
      setRawImportText(combined);
      return;
    }
    const found = excelSheets.find((s) => s.name === sheetName);
    if (found) {
      setRawImportText(gridToTsv(found.grid));
    }
  };

  const handleBulkCreate = async () => {
    if (!parsedImport.rows.length) return;
    setImporting(true);
    setImportError('');
    try {
      const res = await buildBulkStudentAccounts({
        rows: parsedImport.rows,
        defaultClassId: importClassId,
        defaultPassword: importDefaultPass.trim() || undefined,
        existingStudents: state.students,
        existingClasses: state.classes,
      });
      onAddStudents(res.createdStudents, res.createdClasses);
      setRecentCredentials(res.credentials);
      setRawImportText('');
      setImportFileName('');
      setExcelSheets([]);
      setActiveSheetName('');
      sfx.complete();
      setSubTab('roster');
    } finally {
      setImporting(false);
    }
  };

  const handleResetOnePassword = async (stu: StudentRecord) => {
    const newPass = generateTempPassword(8);
    const salt = createSalt();
    const hash = await hashPassword(newPass, salt);
    const accessKey = await computeStudentAccessKey(stu.username, newPass);
    onUpdateStudentPassword(stu.id, salt, hash, accessKey, newPass);
    const clsName = state.classes.find((c) => c.id === stu.classId)?.name || stu.classId;
    setRecentCredentials([
      {
        id: stu.id,
        name: stu.name,
        username: stu.username,
        password: newPass,
        className: clsName,
      },
    ]);
    sfx.correct();
  };

  const handleCopyOnePassword = async (stu: StudentRecord) => {
    if (!stu.issuedPassword) return;
    try {
      await navigator.clipboard.writeText(stu.issuedPassword);
      setCopiedPassId(stu.id);
      window.setTimeout(() => {
        setCopiedPassId((prev) => (prev === stu.id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard blocked in current context
    }
  };

  const exportableCredentials = useMemo<CreatedStudentCredential[]>(() => {
    return filteredStudents
      .filter((s) => Boolean(s.issuedPassword))
      .map((s) => ({
        id: s.id,
        name: s.name,
        username: s.username,
        password: s.issuedPassword as string,
        className: state.classes.find((c) => c.id === s.classId)?.name || s.classId,
      }));
  }, [filteredStudents, state.classes]);

  const legacyStudentsNeedingKey = useMemo(
    () => state.students.filter((s) => Boolean(s.passwordHash) && !s.accessKey),
    [state.students],
  );
  const cloudReadyCount = useMemo(
    () => state.students.filter((s) => Boolean(s.accessKey)).length,
    [state.students],
  );

  const handleReissueLegacyAccounts = async () => {
    if (!legacyStudentsNeedingKey.length) return;
    const res = await reissueStudentCredentials(legacyStudentsNeedingKey, state.classes);
    onBatchUpdateStudentPasswords(res.updates);
    setRecentCredentials(res.credentials);
    sfx.complete();
  };

  const handleCopyCredentials = async () => {
    const tsv = [
      'Họ và tên\tTên đăng nhập\tMật khẩu\tLớp',
      ...recentCredentials.map((c) => `${c.name}\t${c.username}\t${c.password}\t${c.className}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      setCopyFeedback('Đã sao chép bảng tài khoản (dán được ngay vào Excel)');
      window.setTimeout(() => setCopyFeedback(''), 3000);
    } catch {
      setCopyFeedback('Trình duyệt chặn copy tự động — hãy bấm "Tải file CSV" bên cạnh.');
    }
  };

  const handleDownloadCsv = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleDownloadExcel = (filename: string, bytes: Uint8Array) => {
    const blob = new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Tabs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Cấp tài khoản đăng nhập · Nhập hàng loạt · Xóa theo chọn lọc
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Quản Lý Tài Khoản Học Viên ({state.students.length})
            </h1>
          </div>

          <div className="grid w-full grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto sm:items-center dark:bg-slate-900">
            {[
              { id: 'roster', label: 'Danh sách & Xóa' },
              { id: 'create', label: 'Tạo 1 tài khoản' },
              { id: 'import', label: 'Nhập hàng loạt' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as 'roster' | 'create' | 'import')}
                className={`rounded-lg px-2.5 py-1.5 text-center text-xs font-bold transition sm:px-3.5 ${
                  subTab === t.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cross-Device Cloud Sync Bar */}
        <div
          className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs md:flex-nowrap ${
            cloudTeacherEmail
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            {cloudTeacherEmail ? (
              <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div>
              {cloudTeacherEmail ? (
                <>
                  <p className="font-extrabold">
                    Đồng bộ Đám mây đang bật ({cloudTeacherEmail}) ·{' '}
                    <span className="font-mono-num">{cloudReadyCount}</span> tài khoản sẵn sàng đăng nhập từ mọi thiết bị
                  </p>
                  <p className="mt-0.5 opacity-80">
                    Mọi tài khoản bạn tạo hoặc cấp lại mật khẩu đều tự động lưu lên đám mây để học sinh đăng nhập ngay trên điện thoại hoặc máy tính riêng.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-extrabold">
                    Chưa bật Đồng bộ Đám mây — Học sinh trên máy/điện thoại khác sẽ chưa đăng nhập được
                  </p>
                  <p className="mt-0.5 opacity-85">
                    Hiện tài khoản học viên chỉ lưu trên trình duyệt này. Hãy kết nối tài khoản Google Giáo viên để đồng bộ ngay toàn bộ danh sách học sinh lên đám mây.
                  </p>
                </>
              )}
              {cloudError && (
                <p className="mt-1 font-bold text-rose-600 dark:text-rose-400">{cloudError}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cloudTeacherEmail ? (
              <>
                {legacyStudentsNeedingKey.length > 0 && (
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={() => void handleReissueLegacyAccounts()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Cấp lại MK & Đồng bộ {legacyStudentsNeedingKey.length} TK cũ
                  </button>
                )}
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={() => void onForceSyncCloud()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                >
                  {cloudSyncing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {cloudSyncing ? 'Đang đồng bộ...' : 'Đồng bộ ngay'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={() => void onConnectCloud()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {cloudSyncing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Cloud className="h-3.5 w-3.5" />
                )}
                Kết nối Đám mây (Google)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Transient Handoff Box for Newly Created / Reset Credentials */}
      {recentCredentials.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 dark:border-emerald-900/60 dark:bg-emerald-950/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Đã tạo/cấp mật khẩu cho {recentCredentials.length} học sinh
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Học sinh có thể đăng xuất và đăng nhập ngay ở ô <strong>Tài khoản Học sinh</strong> bằng thông tin dưới đây. Mật khẩu cũng luôn hiển thị tại cột <strong>Mật khẩu</strong> trong danh sách bên dưới để giáo viên tra cứu lại.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                <Copy className="h-3.5 w-3.5" />
                Sao chép sang Excel
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadExcel('tai-khoan-hoc-sinh.xlsx', buildCredentialsExcelBytes(recentCredentials))
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                Tải file Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() =>
                  handleDownloadCsv('tai-khoan-hoc-sinh.csv', buildCredentialsCsv(recentCredentials))
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                <Download className="h-3.5 w-3.5" />
                Tải CSV
              </button>
              <button
                type="button"
                aria-label="Đóng bảng mật khẩu vừa tạo"
                onClick={() => setRecentCredentials([])}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white/70 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {copyFeedback && (
            <p className="mt-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">{copyFeedback}</p>
          )}

          <div className="mt-4 max-h-64 overflow-auto rounded-xl border border-emerald-200/80 bg-white dark:border-emerald-900/50 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-4 py-2.5">Họ và tên</th>
                  <th className="px-4 py-2.5">Tên đăng nhập</th>
                  <th className="px-4 py-2.5">Mật khẩu</th>
                  <th className="px-4 py-2.5">Lớp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentCredentials.map((cred) => (
                  <tr key={cred.id}>
                    <td className="px-4 py-2 font-bold text-slate-900 dark:text-white">{cred.name}</td>
                    <td className="px-4 py-2 font-mono-num font-bold text-blue-600 dark:text-blue-400">
                      {cred.username}
                    </td>
                    <td className="px-4 py-2 font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                      {cred.password}
                    </td>
                    <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{cred.className}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 1: STUDENT ROSTER WITH CHECKBOXES & BULK DELETE */}
      {subTab === 'roster' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          {/* Filter + Bulk Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  aria-label="Tìm học viên theo tên hoặc tên đăng nhập"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm tên, @username..."
                  className="rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <select
                aria-label="Lọc học viên theo lớp"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="all">Tất cả các lớp ({state.students.length})</option>
                {state.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Password Visibility, Export & Bulk Delete Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5 text-slate-500" />
                    Ẩn mật khẩu
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    Hiện mật khẩu
                  </>
                )}
              </button>

              {exportableCredentials.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadExcel(
                      'danh-sach-tai-khoan-hoc-sinh.xlsx',
                      buildCredentialsExcelBytes(exportableCredentials),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  Xuất Excel TK & MK
                </button>
              )}

              <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                Đã tích: <strong className="text-slate-900 dark:text-white">{visibleSelectedIds.length}</strong>/
                {filteredStudents.length}
              </span>

              <button
                type="button"
                disabled={visibleSelectedIds.length === 0}
                onClick={() => {
                  setConfirmWord('');
                  setDeleteDialog({ mode: 'selected', ids: visibleSelectedIds });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa đã chọn ({visibleSelectedIds.length})
              </button>

              <button
                type="button"
                disabled={filteredStudents.length === 0}
                onClick={() => {
                  setConfirmWord('');
                  setDeleteDialog({
                    mode: 'all',
                    ids: filteredStudents.map((s) => s.id),
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
              >
                Xóa hàng loạt ({filteredStudents.length})
              </button>
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Chưa có học viên nào khớp bộ lọc. Hãy dùng tab <strong>Tạo 1 tài khoản</strong> hoặc{' '}
              <strong>Nhập hàng loạt</strong> để thêm học sinh.
            </div>
          ) : (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="w-10 py-3 pr-2">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        aria-label="Chọn tất cả học viên đang hiển thị"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </th>
                    <th className="py-3 pr-4">Học viên & Tài khoản</th>
                    <th className="px-3 py-3">Lớp</th>
                    <th className="px-3 py-3">Mật khẩu</th>
                    <th className="px-3 py-3">Trạng thái đăng nhập</th>
                    <th className="px-3 py-3">XP · Chuỗi</th>
                    <th className="px-3 py-3">Cần củng cố</th>
                    <th className="py-3 pl-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStudents.map((stu) => {
                    const checked = selectedIds.has(stu.id);
                    const cls = state.classes.find((c) => c.id === stu.classId);
                    const hasPassword = Boolean(stu.passwordHash);

                    return (
                      <tr
                        key={stu.id}
                        className={`transition ${
                          checked
                            ? 'bg-rose-50/40 dark:bg-rose-950/20'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3.5 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Chọn học viên ${stu.name}`}
                            checked={checked}
                            onChange={() => toggleOne(stu.id)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="py-3.5 pr-4">
                          <div className="flex items-center gap-3">
                            <CompanionSvg
                              species={stu.companionSpecies}
                              stage={Math.min(3, Math.max(1, stu.companionStage)) as 1 | 2 | 3}
                              size={36}
                            />
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white">{stu.name}</p>
                              <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                                @{stu.username}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {cls?.name.split(' - ')[0] || stu.classId}
                        </td>
                        <td className="px-3 py-3.5">
                          {stu.issuedPassword ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                data-testid={`student-password-${stu.username}`}
                                className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono-num text-xs font-extrabold tracking-wide text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                              >
                                {showPasswords ? stu.issuedPassword : '••••••••'}
                              </span>
                              <button
                                type="button"
                                aria-label={`Sao chép mật khẩu của ${stu.name}`}
                                title="Sao chép mật khẩu"
                                onClick={() => void handleCopyOnePassword(stu)}
                                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                              >
                                {copiedPassId === stu.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          ) : hasPassword ? (
                            <span className="text-xs italic text-slate-400 dark:text-slate-500">
                              Đã ẩn (bấm Cấp lại MK)
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">Chưa cấp</span>
                          )}
                        </td>
                        <td className="px-3 py-3.5 text-xs font-bold">
                          {hasPassword ? (
                            stu.accessKey ? (
                              cloudTeacherEmail ? (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  Sẵn sàng mọi thiết bị
                                </span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400">
                                  Đã cấp MK (chỉ máy này)
                                </span>
                              )
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400">
                                MK cũ (cần cấp lại để đồng bộ)
                              </span>
                            )
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">
                              Chưa cấp mật khẩu
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3.5 font-mono-num text-xs font-bold text-slate-700 dark:text-slate-200">
                          {stu.weeklyXp} XP · {stu.streak} ngày
                        </td>
                        <td className="px-3 py-3.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                          {SKILL_SHORT_LABELS[stu.weakTopic] || stu.weakTopic}
                        </td>
                        <td className="py-3.5 pl-3 text-right">
                          <div className="flex items-center justify-end gap-3">
                            <button
                              type="button"
                              onClick={() => handleResetOnePassword(stu)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              {hasPassword ? 'Cấp lại MK' : 'Cấp mật khẩu'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onCreateRemedialExam(stu.weakTopic)}
                              className="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                            >
                              Giao đề →
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: CREATE SINGLE STUDENT ACCOUNT */}
      {subTab === 'create' && (
        <form
          onSubmit={handleCreateSingle}
          className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]"
        >
          <div className="flex items-center gap-2.5">
            <UserPlus className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Tạo tài khoản học sinh mới
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Học sinh sẽ dùng ngay tên đăng nhập và mật khẩu này để vào phiên Học sinh.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="single-stu-name"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Họ và tên học sinh *
              </label>
              <input
                id="single-stu-name"
                type="text"
                required
                value={singleName}
                onChange={(e) => setSingleName(e.target.value)}
                placeholder="vd: Nguyễn Hải Đăng"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="single-stu-user"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Tên đăng nhập (để trống = tự tạo)
              </label>
              <input
                id="single-stu-user"
                type="text"
                value={singleUsername}
                onChange={(e) => setSingleUsername(e.target.value)}
                placeholder="vd: haidang.10a1"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono-num text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="single-stu-class"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Lớp học
              </label>
              <select
                id="single-stu-class"
                value={singleClassId}
                onChange={(e) => setSingleClassId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {state.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="single-stu-pass"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Mật khẩu đăng nhập *
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="single-stu-pass"
                  type="text"
                  required
                  value={singlePassword}
                  onChange={(e) => setSinglePassword(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 font-mono-num text-sm font-bold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setSinglePassword(generateTempPassword(8))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Tự sinh MK
                </button>
              </div>
            </div>
          </div>

          {singleError && (
            <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">{singleError}</p>
          )}

          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
            >
              <UserPlus className="h-4 w-4" />
              Tạo tài khoản học sinh
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: BULK IMPORT STUDENT LIST */}
      {subTab === 'import' && (
        <section className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Tải danh sách học viên để tạo hàng loạt tài khoản
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hỗ trợ tải trực tiếp file <strong>Excel (.xlsx, .xls)</strong>, <strong>.csv / .tsv / .txt</strong> hoặc <strong>dán bảng từ Excel / Google Sheets</strong>. Cột trống Tên đăng nhập và Mật khẩu sẽ tự động sinh sạch sẽ.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExcelSheets([]);
                    setActiveSheetName('');
                    setImportFileName('');
                    setImportError('');
                    setRawImportText(SAMPLE_IMPORT_TEXT);
                  }}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                >
                  Điền danh sách mẫu (4 em)
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExcel('mau-danh-sach-hoc-vien.xlsx', buildSampleExcelBytes())}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải file Excel mẫu (.xlsx)
                </button>
              </div>
            </div>

            {/* File Upload + Default Settings */}
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Chọn file Excel (.xlsx, .xls) hoặc CSV
                </label>
                <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="truncate">{importFileName || 'Chọn file Excel / CSV từ máy...'}</span>
                  <input
                    type="file"
                    aria-label="Tải lên file Excel hoặc CSV danh sách học sinh"
                    accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/plain"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              <div>
                <label
                  htmlFor="import-default-class"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Lớp mặc định (nếu file không ghi lớp)
                </label>
                <select
                  id="import-default-class"
                  value={importClassId}
                  onChange={(e) => setImportClassId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {state.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="import-default-pass"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Mật khẩu mặc định (để trống = tự sinh riêng)
                </label>
                <input
                  id="import-default-pass"
                  type="text"
                  value={importDefaultPass}
                  onChange={(e) => setImportDefaultPass(e.target.value)}
                  placeholder="Để trống để mỗi em 1 mật khẩu"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Sheet Selector when Excel workbook has multiple sheets */}
            {excelSheets.length > 1 && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-blue-200/80 bg-blue-50/50 px-4 py-3 dark:border-blue-900/60 dark:bg-blue-950/30">
                <label
                  htmlFor="excel-sheet-select"
                  className="text-xs font-bold text-blue-900 dark:text-blue-200"
                >
                  File Excel có {excelSheets.length} sheet — Chọn trang tính:
                </label>
                <select
                  id="excel-sheet-select"
                  value={activeSheetName}
                  onChange={(e) => handleSelectExcelSheet(e.target.value)}
                  className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-blue-800 dark:bg-slate-900 dark:text-white"
                >
                  {excelSheets.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.parsed.rows.length} học viên)
                    </option>
                  ))}
                  <option value="__ALL__">
                    Tất cả các sheet (gộp {excelSheets.reduce((sum, s) => sum + s.parsed.rows.length, 0)} học viên)
                  </option>
                </select>
              </div>
            )}

            {/* Direct Paste Textarea */}
            <div className="mt-4">
              <label
                htmlFor="import-paste-area"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                Hoặc dán danh sách trực tiếp tại đây (mỗi dòng 1 học sinh: Họ tên, Tên đăng nhập, Mật khẩu, Lớp)
              </label>
              <textarea
                id="import-paste-area"
                rows={5}
                value={rawImportText}
                onChange={(e) => {
                  setExcelSheets([]);
                  setActiveSheetName('');
                  setRawImportText(e.target.value);
                  setImportError('');
                }}
                placeholder={'Họ và tên,Tên đăng nhập,Mật khẩu,Lớp\nNguyễn Văn An,,,10A1\nTrần Thị Bình,,,10A1'}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono-num text-xs leading-relaxed text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            {importError && (
              <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">{importError}</p>
            )}

            {/* Live Preview Table */}
            {parsedImport.rows.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Xem trước {parsedImport.rows.length} học viên sẵn sàng tạo tài khoản
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {parsedImport.hasHeader
                        ? 'Đã tự động nhận diện dòng tiêu đề cột.'
                        : 'Không thấy tiêu đề — đang đọc theo thứ tự: Họ tên | Tên đăng nhập | Mật khẩu | Lớp.'}
                      {parsedImport.truncated ? ' (Giới hạn tối đa 500 học viên mỗi lần nhập).' : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleBulkCreate}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    {importing
                      ? 'Đang tạo tài khoản...'
                      : `Tạo hàng loạt ${parsedImport.rows.length} tài khoản`}
                  </button>
                </div>

                <div className="mt-3 max-h-64 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                        <th className="px-3 py-2">Dòng</th>
                        <th className="px-3 py-2">Họ và tên</th>
                        <th className="px-3 py-2">Tên đăng nhập</th>
                        <th className="px-3 py-2">Mật khẩu</th>
                        <th className="px-3 py-2">Lớp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedImport.rows.slice(0, 50).map((r) => (
                        <tr key={r.line}>
                          <td className="px-3 py-2 font-mono-num text-slate-400">{r.line}</td>
                          <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{r.fullName}</td>
                          <td className="px-3 py-2 font-mono-num text-slate-600 dark:text-slate-300">
                            {r.username || '(tự tạo)'}
                          </td>
                          <td className="px-3 py-2 font-mono-num text-slate-600 dark:text-slate-300">
                            {r.password || (importDefaultPass.trim() ? importDefaultPass.trim() : '(tự sinh)')}
                          </td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                            {r.className || '(lớp mặc định)'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Inline Safe Delete Confirmation Modal (No window.confirm / window.prompt) */}
      {deleteDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa học viên"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#161B22]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {deleteDialog.mode === 'all'
                    ? `Xóa hàng loạt ${deleteDialog.ids.length} học viên?`
                    : `Xóa ${deleteDialog.ids.length} học viên đã chọn?`}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Các tài khoản học viên bị xóa sẽ không thể đăng nhập được nữa. Thao tác này không thể hoàn tác.
                </p>
              </div>
            </div>

            {deleteDialog.mode === 'all' && (
              <div className="mt-4">
                <label
                  htmlFor="confirm-bulk-delete-input"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  Nhập chữ <strong className="font-mono-num text-rose-600">XOA</strong> để xác nhận xóa hàng loạt:
                </label>
                <input
                  id="confirm-bulk-delete-input"
                  type="text"
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  placeholder="Gõ XOA..."
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 font-mono-num text-sm font-bold uppercase text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteDialog(null);
                  setConfirmWord('');
                }}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleteDialog.mode === 'all' && foldVietnamese(confirmWord) !== 'xoa'}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Xác nhận xóa ({deleteDialog.ids.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
