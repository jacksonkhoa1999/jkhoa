import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderPlus,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppState, ClassRoom, StudentRecord } from '../types';
import {
  buildBulkStudentAccounts,
  computeStudentAccessKey,
  createSalt,
  generateTempPassword,
  hashPassword,
  type CreatedStudentCredential,
} from '../lib/accounts';
import { foldVietnamese } from '../lib/engine';
import { sfx } from '../lib/audio';
import { CompanionSvg } from './CompanionSvg';

interface TeacherClassesViewProps {
  state: AppState;
  onCreateClass: (cls: ClassRoom) => void;
  onDeleteClass: (classId: string, deleteStudentsToo: boolean) => void;
  onAddStudents: (students: StudentRecord[], newClasses: ClassRoom[]) => void;
  onDeleteStudents: (ids: string[]) => void;
  onMoveStudentToClass: (studentId: string, targetClassId: string) => void;
  onUpdateStudentPassword: (
    studentId: string,
    salt: string,
    hash: string,
    accessKey: string,
    issuedPassword: string,
  ) => void;
  onOpenBulkImport: () => void;
}

export function TeacherClassesView({
  state,
  onCreateClass,
  onDeleteClass,
  onAddStudents,
  onDeleteStudents,
  onMoveStudentToClass,
  onUpdateStudentPassword,
  onOpenBulkImport,
}: TeacherClassesViewProps) {
  const [selectedClassId, setSelectedClassId] = useState<string>(state.classes[0]?.id || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  // Create class inline form
  const [newClassOpen, setNewClassOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassDesc, setNewClassDesc] = useState('');
  const [newClassError, setNewClassError] = useState('');

  // Add student directly into active class
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [addMode, setAddMode] = useState<'create' | 'move'>('create');
  const [stuName, setStuName] = useState('');
  const [stuUser, setStuUser] = useState('');
  const [stuPass, setStuPass] = useState(() => generateTempPassword(8));
  const [stuError, setStuError] = useState('');
  const [moveStudentId, setMoveStudentId] = useState('');

  // Recent created/reset credential banner
  const [recentCred, setRecentCred] = useState<CreatedStudentCredential | null>(null);
  const [copyFeedback, setCopyFeedback] = useState('');

  // Roster password visibility & per-row copy state
  const [showPasswords, setShowPasswords] = useState(true);
  const [copiedPassId, setCopiedPassId] = useState<string | null>(null);

  // Inline confirmation dialogs (zero window.confirm)
  const [deleteStudentsDialog, setDeleteStudentsDialog] = useState<string[] | null>(null);
  const [deleteClassDialog, setDeleteClassDialog] = useState<ClassRoom | null>(null);

  // Keep selectedClassId valid if classes change
  useEffect(() => {
    if (!state.classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(state.classes[0]?.id || '');
    }
  }, [state.classes, selectedClassId]);

  const activeClass = useMemo(
    () => state.classes.find((c) => c.id === selectedClassId) || state.classes[0] || null,
    [state.classes, selectedClassId],
  );

  const classStudents = useMemo(() => {
    if (!activeClass) return [];
    const q = foldVietnamese(searchQuery);
    return state.students.filter((s) => {
      if (s.classId !== activeClass.id) return false;
      if (!q) return true;
      return foldVietnamese(s.name).includes(q) || foldVietnamese(s.username).includes(q);
    });
  }, [state.students, activeClass, searchQuery]);

  const otherClassStudents = useMemo(() => {
    if (!activeClass) return [];
    return state.students.filter((s) => s.classId !== activeClass.id);
  }, [state.students, activeClass]);

  const visibleSelectedIds = useMemo(
    () => classStudents.filter((s) => selectedStudentIds.has(s.id)).map((s) => s.id),
    [classStudents, selectedStudentIds],
  );

  const allSelected = classStudents.length > 0 && visibleSelectedIds.length === classStudents.length;
  const someSelected = visibleSelectedIds.length > 0 && visibleSelectedIds.length < classStudents.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  const toggleOne = (id: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        classStudents.forEach((s) => next.delete(s.id));
      } else {
        classStudents.forEach((s) => next.add(s.id));
      }
      return next;
    });
  };

  const handleCreateClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setNewClassError('');
    const cleanName = newClassName.trim();
    if (!cleanName) {
      setNewClassError('Vui lòng nhập tên lớp học (vd: 10A4 - Tiếng Anh Tăng Cường).');
      return;
    }
    const exists = state.classes.some((c) => foldVietnamese(c.name) === foldVietnamese(cleanName));
    if (exists) {
      setNewClassError('Tên lớp này đã tồn tại.');
      return;
    }
    const slug = foldVietnamese(cleanName).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lop';
    const created: ClassRoom = {
      id: `cls-${slug}-${Date.now().toString().slice(-4)}`,
      name: cleanName,
      description: newClassDesc.trim() || 'Lớp học Tiếng Anh do giáo viên quản lý',
      studentCount: 0,
      avgScore: 0,
      toneIndex: state.classes.length % 4,
    };
    onCreateClass(created);
    setSelectedClassId(created.id);
    setNewClassName('');
    setNewClassDesc('');
    setNewClassOpen(false);
    sfx.complete();
  };

  const handleCreateStudentInClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setStuError('');
    if (!activeClass) return;
    if (!stuName.trim()) {
      setStuError('Vui lòng nhập họ và tên học sinh.');
      return;
    }
    if (stuPass.trim().length < 4) {
      setStuError('Mật khẩu cần tối thiểu 4 ký tự.');
      return;
    }

    const res = await buildBulkStudentAccounts({
      rows: [
        {
          line: 1,
          fullName: stuName.trim(),
          username: stuUser.trim(),
          password: stuPass.trim(),
          className: '',
        },
      ],
      defaultClassId: activeClass.id,
      existingStudents: state.students,
      existingClasses: state.classes,
    });

    onAddStudents(res.createdStudents, res.createdClasses);
    setRecentCred(res.credentials[0] || null);
    setStuName('');
    setStuUser('');
    setStuPass(generateTempPassword(8));
    sfx.complete();
  };

  const handleMoveExistingStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !moveStudentId) return;
    onMoveStudentToClass(moveStudentId, activeClass.id);
    setMoveStudentId('');
    sfx.correct();
  };

  const handleResetPassword = async (stu: StudentRecord) => {
    const newPass = generateTempPassword(8);
    const salt = createSalt();
    const hash = await hashPassword(newPass, salt);
    const accessKey = await computeStudentAccessKey(stu.username, newPass);
    onUpdateStudentPassword(stu.id, salt, hash, accessKey, newPass);
    setRecentCred({
      id: stu.id,
      name: stu.name,
      username: stu.username,
      password: newPass,
      className: activeClass?.name || stu.classId,
    });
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

  const handleCopyCred = async () => {
    if (!recentCred) return;
    try {
      await navigator.clipboard.writeText(
        `${recentCred.name}\t${recentCred.username}\t${recentCred.password}\t${recentCred.className}`,
      );
      setCopyFeedback('Đã sao chép tài khoản!');
      window.setTimeout(() => setCopyFeedback(''), 2500);
    } catch {
      setCopyFeedback('Không thể sao chép tự động trên trình duyệt này.');
    }
  };

  const handleConfirmDeleteStudents = () => {
    if (!deleteStudentsDialog || !deleteStudentsDialog.length) return;
    onDeleteStudents(deleteStudentsDialog);
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      deleteStudentsDialog.forEach((id) => next.delete(id));
      return next;
    });
    setDeleteStudentsDialog(null);
    sfx.pop();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Tổ chức lớp học · Chia danh sách học sinh theo từng lớp
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Quản Lý Lớp Học ({state.classes.length} lớp · {state.students.length} học sinh)
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenBulkImport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Nhập Excel hàng loạt
            </button>
            <button
              type="button"
              onClick={() => {
                setNewClassOpen((o) => !o);
                setNewClassError('');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              <FolderPlus className="h-4 w-4" />
              {newClassOpen ? 'Đóng khung tạo lớp' : 'Tạo lớp học mới'}
            </button>
          </div>
        </div>

        {/* Inline Create Class Form */}
        {newClassOpen && (
          <form
            onSubmit={handleCreateClassSubmit}
            className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 md:grid-cols-12 dark:border-slate-800"
          >
            <div className="md:col-span-4">
              <label htmlFor="new-class-name" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Tên lớp học *
              </label>
              <input
                id="new-class-name"
                type="text"
                required
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="vd: 10A4 - Tiếng Anh Nâng Cao"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="md:col-span-5">
              <label htmlFor="new-class-desc" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                Mô tả ngắn (tùy chọn)
              </label>
              <input
                id="new-class-desc"
                type="text"
                value={newClassDesc}
                onChange={(e) => setNewClassDesc(e.target.value)}
                placeholder="vd: Ôn thi học kỳ & luyện phát âm tuần 2 buổi"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-end md:col-span-3">
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                Lưu lớp mới
              </button>
            </div>
            {newClassError && (
              <p className="text-xs font-semibold text-rose-600 md:col-span-12 dark:text-rose-400">
                {newClassError}
              </p>
            )}
          </form>
        )}

        {/* Class Cards Grid */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {state.classes.map((cls) => {
            const members = state.students.filter((s) => s.classId === cls.id);
            const activeAccounts = members.filter((s) => Boolean(s.passwordHash)).length;
            const isSelected = activeClass?.id === cls.id;
            return (
              <div
                key={cls.id}
                onClick={() => {
                  setSelectedClassId(cls.id);
                  setSelectedStudentIds(new Set());
                  setSearchQuery('');
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedClassId(cls.id);
                    setSelectedStudentIds(new Set());
                    setSearchQuery('');
                  }
                }}
                className={`group relative flex cursor-pointer flex-col justify-between rounded-2xl border p-4 text-left transition ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={`truncate text-sm font-extrabold ${
                        isSelected
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {cls.name}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                      {cls.description}
                    </p>
                  </div>
                  {state.classes.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Xóa lớp ${cls.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteClassDialog(cls);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 opacity-70 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5 text-xs dark:border-slate-800">
                  <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                    <Users className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span className="font-mono-num">{members.length}</span> học sinh
                  </span>
                  <span className="font-mono-num text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {activeAccounts}/{members.length} đã cấp MK
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Transient Credential Banner */}
      {recentCred && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="flex items-center gap-2.5 text-xs">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="text-slate-800 dark:text-slate-200">
              Tài khoản lớp <strong>{recentCred.className}</strong>:{' '}
              <strong>{recentCred.name}</strong> · Đăng nhập:{' '}
              <strong className="font-mono-num text-blue-700 dark:text-blue-400">
                {recentCred.username}
              </strong>{' '}
              · Mật khẩu:{' '}
              <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                {recentCred.password}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            {copyFeedback && (
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {copyFeedback}
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyCred}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
            >
              <Copy className="h-3.5 w-3.5" />
              Sao chép
            </button>
            <button
              type="button"
              aria-label="Đóng thông báo tài khoản"
              onClick={() => setRecentCred(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Selected Class Student Roster Panel */}
      {activeClass && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Danh sách lớp: {activeClass.name} ({classStudents.length} học sinh)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Thêm học sinh mới, chuyển học sinh giữa các lớp hoặc tích chọn để xóa tài khoản học sinh.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setAddPanelOpen((o) => !o);
                  setStuError('');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {addPanelOpen ? 'Đóng khung thêm' : 'Thêm học sinh vào lớp'}
              </button>
              <button
                type="button"
                disabled={visibleSelectedIds.length === 0}
                onClick={() => setDeleteStudentsDialog(visibleSelectedIds)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa học sinh đã chọn ({visibleSelectedIds.length})
              </button>
            </div>
          </div>

          {/* Inline Add / Move Student to This Class */}
          {addPanelOpen && (
            <div className="mt-4 rounded-xl border border-blue-200/80 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAddMode('create')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    addMode === 'create'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  Tạo tài khoản mới vào {activeClass.name}
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('move')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    addMode === 'move'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  Chuyển học sinh từ lớp khác vào ({otherClassStudents.length})
                </button>
              </div>

              {addMode === 'create' ? (
                <form
                  onSubmit={handleCreateStudentInClass}
                  className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12"
                >
                  <div className="md:col-span-4">
                    <input
                      type="text"
                      required
                      value={stuName}
                      onChange={(e) => setStuName(e.target.value)}
                      placeholder="Họ và tên học sinh *"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <input
                      type="text"
                      value={stuUser}
                      onChange={(e) => setStuUser(e.target.value)}
                      placeholder="Tên đăng nhập (tùy chọn)"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="flex gap-1.5 md:col-span-3">
                    <input
                      type="text"
                      required
                      value={stuPass}
                      onChange={(e) => setStuPass(e.target.value)}
                      placeholder="Mật khẩu *"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      aria-label="Tạo mật khẩu ngẫu nhiên"
                      onClick={() => setStuPass(generateTempPassword(8))}
                      className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                    >
                      Tạo & Thêm
                    </button>
                  </div>
                  {stuError && (
                    <p className="text-xs font-semibold text-rose-600 md:col-span-12 dark:text-rose-400">
                      {stuError}
                    </p>
                  )}
                </form>
              ) : (
                <form onSubmit={handleMoveExistingStudent} className="mt-3 flex flex-wrap items-center gap-3">
                  <select
                    aria-label="Chọn học sinh từ lớp khác"
                    value={moveStudentId}
                    onChange={(e) => setMoveStudentId(e.target.value)}
                    className="min-w-[260px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    <option value="">-- Chọn học sinh từ lớp khác --</option>
                    {otherClassStudents.map((s) => {
                      const fromCls = state.classes.find((c) => c.id === s.classId)?.name || s.classId;
                      return (
                        <option key={s.id} value={s.id}>
                          {s.name} (@{s.username}) — đang ở {fromCls}
                        </option>
                      );
                    })}
                  </select>
                  <button
                    type="submit"
                    disabled={!moveStudentId}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    Chuyển vào lớp này
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Search inside selected class */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Tìm học sinh trong ${activeClass.name}...`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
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
              <span className="font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                Đã tích: <strong className="text-slate-900 dark:text-white">{visibleSelectedIds.length}</strong>/
                {classStudents.length}
              </span>
            </div>
          </div>

          {classStudents.length === 0 ? (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Lớp <strong>{activeClass.name}</strong> chưa có học sinh nào. Bấm{' '}
              <strong>Thêm học sinh vào lớp</strong> hoặc <strong>Nhập Excel hàng loạt</strong> để thêm nhanh.
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="w-10 py-3 pr-2">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        aria-label="Chọn tất cả học sinh trong lớp này"
                        checked={allSelected}
                        onChange={toggleAll}
                        className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                      />
                    </th>
                    <th className="py-3 pr-4">Học sinh & Tài khoản</th>
                    <th className="py-3 pr-4">Mật khẩu</th>
                    <th className="py-3 pr-4">Trạng thái đăng nhập</th>
                    <th className="py-3 pr-4">Chuyển lớp</th>
                    <th className="py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {classStudents.map((stu) => {
                    const checked = selectedStudentIds.has(stu.id);
                    const hasPassword = Boolean(stu.passwordHash);
                    return (
                      <tr
                        key={stu.id}
                        className={checked ? 'bg-blue-50/50 dark:bg-blue-950/20' : undefined}
                      >
                        <td className="py-3 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Chọn học sinh ${stu.name}`}
                            checked={checked}
                            onChange={() => toggleOne(stu.id)}
                            className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-3">
                            <CompanionSvg species={stu.companionSpecies} stage={1} size={32} />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-slate-900 dark:text-white">
                                {stu.name}
                              </p>
                              <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                                @{stu.username}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          {stu.issuedPassword ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                data-testid={`class-student-password-${stu.username}`}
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
                        <td className="py-3 pr-4 text-xs">
                          {hasPassword ? (
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">
                              Đã cấp mật khẩu
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-400 dark:text-slate-500">
                              Chưa cấp mật khẩu
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <select
                            aria-label={`Đổi lớp cho ${stu.name}`}
                            value={stu.classId}
                            onChange={(e) => onMoveStudentToClass(stu.id, e.target.value)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            {state.classes.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name.split(' - ')[0]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleResetPassword(stu)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            {hasPassword ? 'Cấp lại MK' : 'Cấp mật khẩu'}
                          </button>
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

      {/* Inline Confirm Delete Selected Students Modal */}
      {deleteStudentsDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa học sinh khỏi lớp"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#161B22]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Xóa {deleteStudentsDialog.length} tài khoản học sinh đã chọn?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Các tài khoản bị xóa sẽ bị gỡ khỏi lớp và không thể đăng nhập được nữa.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteStudentsDialog(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStudents}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Xác nhận xóa ({deleteStudentsDialog.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Confirm Delete Class Modal */}
      {deleteClassDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận xóa lớp học"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#161B22]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Xóa lớp “{deleteClassDialog.name}”?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Bạn có thể xóa lớp và chuyển học sinh sang lớp đầu tiên, hoặc xóa luôn toàn bộ tài khoản học sinh thuộc lớp này.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteClassDialog(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteClass(deleteClassDialog.id, false);
                  setDeleteClassDialog(null);
                  sfx.pop();
                }}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              >
                Chỉ xóa lớp (giữ học sinh)
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteClass(deleteClassDialog.id, true);
                  setDeleteClassDialog(null);
                  sfx.pop();
                }}
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Xóa lớp & học sinh
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
