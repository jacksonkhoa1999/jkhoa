import { useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  Cloud,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import type { AppState, AuthSession, TeacherAccount } from '../types';
import { createTeacherAccount, normalizeUsername, verifyPassword } from '../lib/accounts';
import { authenticateStudentFromCloud, type ClassroomBundleData } from '../lib/cloudSync';
import { sfx } from '../lib/audio';

interface AuthPortalViewProps {
  state: AppState;
  darkMode: boolean;
  cloudTeacherEmail: string | null;
  cloudBusy: boolean;
  cloudError: string;
  onToggleDark: () => void;
  onSetupTeacher: (account: TeacherAccount) => void;
  onResetTeacherAccount: () => void;
  onTeacherGoogleLogin: () => Promise<void>;
  onApplyCloudBundle: (bundle: ClassroomBundleData, studentInfo: { id: string; name: string; username: string; classId: string }) => void;
  onLoginSuccess: (session: AuthSession) => void;
}

export function AuthPortalView({
  state,
  darkMode,
  cloudTeacherEmail,
  cloudBusy,
  cloudError,
  onToggleDark,
  onSetupTeacher,
  onResetTeacherAccount,
  onTeacherGoogleLogin,
  onApplyCloudBundle,
  onLoginSuccess,
}: AuthPortalViewProps) {
  // Optional ?mode=student or ?mode=teacher focus
  const initialFocus = (() => {
    try {
      const m = new URLSearchParams(window.location.search).get('mode');
      if (m === 'student' || m === 'teacher') return m;
    } catch {
      // ignore
    }
    return 'both';
  })();

  const [focusMode, setFocusMode] = useState<'both' | 'student' | 'teacher'>(initialFocus);

  // Student login state
  const [stuUsername, setStuUsername] = useState('');
  const [stuPassword, setStuPassword] = useState('');
  const [stuShowPass, setStuShowPass] = useState(false);
  const [stuError, setStuError] = useState('');
  const [stuBusy, setStuBusy] = useState(false);

  // Teacher login / first-run setup state
  const [teaName, setTeaName] = useState('Cô Lan Anh');
  const [teaUsername, setTeaUsername] = useState(state.teacherAccount?.username || 'giaovien');
  const [teaPassword, setTeaPassword] = useState('');
  const [teaConfirmPass, setTeaConfirmPass] = useState('');
  const [teaShowPass, setTeaShowPass] = useState(false);
  const [teaError, setTeaError] = useState('');
  const [teaBusy, setTeaBusy] = useState(false);
  const [confirmResetTeacher, setConfirmResetTeacher] = useState(false);

  const createdStudentsCount = state.students.filter((s) => Boolean(s.passwordHash)).length;

  const handleStudentLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStuError('');
    const cleanUser = normalizeUsername(stuUsername);
    const cleanPass = stuPassword.trim();
    if (!cleanUser || !cleanPass) {
      setStuError('Vui lòng nhập đầy đủ Tên đăng nhập và Mật khẩu do giáo viên cấp.');
      return;
    }
    setStuBusy(true);
    try {
      // 1. Check Cloud Firestore first so students can log in from ANY device/browser
      const cloudMatch = await authenticateStudentFromCloud(cleanUser, cleanPass);
      if (cloudMatch) {
        if (cloudMatch.bundle) {
          onApplyCloudBundle(cloudMatch.bundle, {
            id: cloudMatch.pass.studentId,
            name: cloudMatch.pass.studentName,
            username: cloudMatch.pass.username,
            classId: cloudMatch.pass.classId,
          });
        }
        sfx.correct();
        onLoginSuccess({
          role: 'student',
          userId: cloudMatch.pass.studentId,
          name: cloudMatch.pass.studentName,
          username: cloudMatch.pass.username,
          classId: cloudMatch.pass.classId,
          bundleId: cloudMatch.pass.bundleId,
          loggedInAt: Date.now(),
        });
        return;
      }

      // 2. Fallback: check local browser roster (same-device or offline mode)
      const student = state.students.find((s) => s.username.toLowerCase() === cleanUser);
      if (!student) {
        sfx.wrong();
        setStuError(
          'Không tìm thấy tài khoản hoặc mật khẩu chưa khớp. Hãy kiểm tra lại Tên đăng nhập/Mật khẩu (nếu học viên dùng máy khác, giáo viên cần bật Đồng bộ Đám mây bằng Google trước).',
        );
        return;
      }
      if (!student.passwordHash || !student.passwordSalt) {
        sfx.wrong();
        setStuError(
          'Tài khoản này chưa được giáo viên cấp mật khẩu. Giáo viên cần tạo hoặc cấp mật khẩu trong mục Học viên.',
        );
        return;
      }
      const ok =
        (await verifyPassword(cleanPass, student.passwordSalt, student.passwordHash)) ||
        (cleanPass !== stuPassword &&
          (await verifyPassword(stuPassword, student.passwordSalt, student.passwordHash)));
      if (!ok) {
        sfx.wrong();
        setStuError('Mật khẩu chưa chính xác. Vui lòng kiểm tra kỹ chữ hoa/thường và thử lại.');
        return;
      }
      sfx.correct();
      onLoginSuccess({
        role: 'student',
        userId: student.id,
        name: student.name,
        username: student.username,
        classId: student.classId,
        loggedInAt: Date.now(),
      });
    } finally {
      setStuBusy(false);
    }
  };

  const handleStudentDemoEntry = () => {
    const demoStu = state.students.find((s) => s.id === 'stu-me') || state.students[0];
    if (!demoStu) {
      setStuError('Hiện chưa có học sinh nào trong danh sách. Giáo viên cần tạo tài khoản trước.');
      return;
    }
    sfx.pop();
    onLoginSuccess({
      role: 'student',
      userId: demoStu.id,
      name: demoStu.name,
      username: demoStu.username,
      classId: demoStu.classId,
      loggedInAt: Date.now(),
    });
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeaError('');
    const cleanUser = normalizeUsername(teaUsername);
    const cleanPass = teaPassword.trim();
    if (!cleanUser || !cleanPass) {
      setTeaError('Vui lòng nhập Tên đăng nhập và Mật khẩu.');
      return;
    }

    setTeaBusy(true);
    try {
      if (!state.teacherAccount) {
        // First-run Teacher account setup
        if (cleanPass.length < 6) {
          setTeaError('Mật khẩu giáo viên cần có ít nhất 6 ký tự.');
          return;
        }
        if (cleanPass !== teaConfirmPass.trim()) {
          setTeaError('Mật khẩu xác nhận không khớp.');
          return;
        }
        const created = await createTeacherAccount(teaName, cleanUser, cleanPass);
        onSetupTeacher(created);
        sfx.complete();
        onLoginSuccess({
          role: 'teacher',
          userId: 'teacher-admin',
          name: created.name,
          username: created.username,
          loggedInAt: Date.now(),
        });
      } else {
        // Returning Teacher sign-in
        if (cleanUser !== state.teacherAccount.username.toLowerCase()) {
          sfx.wrong();
          setTeaError('Tên đăng nhập giáo viên chưa đúng.');
          return;
        }
        const ok =
          (await verifyPassword(
            cleanPass,
            state.teacherAccount.passwordSalt,
            state.teacherAccount.passwordHash,
          )) ||
          (cleanPass !== teaPassword &&
            (await verifyPassword(
              teaPassword,
              state.teacherAccount.passwordSalt,
              state.teacherAccount.passwordHash,
            )));
        if (!ok) {
          sfx.wrong();
          setTeaError('Mật khẩu giáo viên chưa chính xác.');
          return;
        }
        sfx.correct();
        onLoginSuccess({
          role: 'teacher',
          userId: 'teacher-admin',
          name: state.teacherAccount.name,
          username: state.teacherAccount.username,
          loggedInAt: Date.now(),
        });
      }
    } finally {
      setTeaBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-slate-900 dark:bg-[#0D1117] dark:text-slate-100">
      {/* Minimal Clean Top Header */}
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-sm dark:border-slate-800 dark:bg-[#161B22]/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                Sổ Tay Anh Ngữ
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Cổng đăng nhập 2 phiên riêng biệt
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Chọn hiển thị cổng đăng nhập"
              className="hidden items-center rounded-xl bg-slate-100 p-0.5 sm:flex dark:bg-slate-900"
            >
              {[
                { id: 'both', label: 'Cả 2 phiên' },
                { id: 'student', label: 'Chỉ Học sinh' },
                { id: 'teacher', label: 'Chỉ Giáo viên' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFocusMode(opt.id as 'both' | 'student' | 'teacher')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    focusMode === opt.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-label={darkMode ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
              onClick={onToggleDark}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Lớp Học Thông Minh · Hệ thống quản lý & luyện thi Tiếng Anh
          </p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
            Chọn đúng cổng đăng nhập của bạn
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Phiên Giáo viên và phiên Học sinh được tách biệt hoàn toàn. Học sinh đăng nhập bằng tài khoản do Giáo viên tạo và cấp phát.
          </p>
        </div>

        {/* Dual Login Boxes */}
        <div
          className={`mx-auto mt-8 grid gap-6 ${
            focusMode === 'both' ? 'max-w-5xl grid-cols-1 lg:grid-cols-2' : 'max-w-lg grid-cols-1'
          }`}
        >
          {/* BOX 1: STUDENT LOGIN */}
          {(focusMode === 'both' || focusMode === 'student') && (
            <section
              aria-label="Cổng đăng nhập Học sinh"
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-[#161B22]"
            >
              <div>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                    <BookOpenCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      Phiên Học Sinh
                    </p>
                    <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                      Đăng nhập Tài khoản Học sinh
                    </h2>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Dùng Tên đăng nhập và Mật khẩu do giáo viên cấp để vào học lộ trình, luyện phát âm Lab, làm bài kiểm tra và nuôi Linh thú.
                </p>

                <form onSubmit={handleStudentLogin} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="student-login-username"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Tên đăng nhập học sinh
                    </label>
                    <input
                      id="student-login-username"
                      type="text"
                      autoComplete="username"
                      value={stuUsername}
                      onChange={(e) => {
                        setStuUsername(e.target.value);
                        setStuError('');
                      }}
                      placeholder="vd: nguyenminhkhoa"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-login-password"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Mật khẩu
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="student-login-password"
                        type={stuShowPass ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={stuPassword}
                        onChange={(e) => {
                          setStuPassword(e.target.value);
                          setStuError('');
                        }}
                        placeholder="Nhập mật khẩu được giáo viên cấp"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-11 pl-4 text-sm font-medium text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        aria-label={stuShowPass ? 'Ẩn mật khẩu học sinh' : 'Hiện mật khẩu học sinh'}
                        onClick={() => setStuShowPass((v) => !v)}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {stuShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {stuError && (
                    <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                      {stuError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={stuBusy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-blue-700 disabled:opacity-50"
                  >
                    {stuBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Đang kiểm tra tài khoản...
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-4 w-4" />
                        Đăng nhập Học sinh
                      </>
                    )}
                  </button>
                </form>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    Hiện có <strong className="font-mono-num text-slate-800 dark:text-slate-200">{createdStudentsCount}</strong> tài khoản đã cấp mật khẩu
                  </span>
                  <button
                    type="button"
                    onClick={handleStudentDemoEntry}
                    className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Dùng thử học sinh mẫu
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* BOX 2: TEACHER LOGIN / FIRST-RUN SETUP */}
          {(focusMode === 'both' || focusMode === 'teacher') && (
            <section
              aria-label="Cổng đăng nhập Giáo viên"
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-[#161B22]"
            >
              <div>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Phiên Giáo Viên
                    </p>
                    <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                      {state.teacherAccount
                        ? 'Đăng nhập Tài khoản Giáo viên'
                        : 'Thiết lập Tài khoản Giáo viên lần đầu'}
                    </h2>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Đăng nhập Giáo viên bằng Google để tự động đồng bộ tài khoản học sinh, lớp học, từ vựng và đề thi lên đám mây — học sinh đăng nhập được từ mọi thiết bị.
                </p>

                {/* Cloud Google Sign-In for Teachers */}
                <div className="mt-5">
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => void onTeacherGoogleLogin()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {cloudBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Cloud className="h-4 w-4" />
                    )}
                    {cloudTeacherEmail
                      ? `Vào phiên Giáo viên (${cloudTeacherEmail})`
                      : 'Đăng nhập Giáo viên bằng Google'}
                  </button>
                  {cloudError && (
                    <p className="mt-2 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                      {cloudError}
                    </p>
                  )}
                </div>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Hoặc dùng mật khẩu nội bộ trên máy này
                  </span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>

                <form onSubmit={handleTeacherSubmit} className="space-y-4">
                  {!state.teacherAccount && (
                    <div>
                      <label
                        htmlFor="teacher-setup-name"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                      >
                        Tên hiển thị giáo viên
                      </label>
                      <input
                        id="teacher-setup-name"
                        type="text"
                        value={teaName}
                        onChange={(e) => setTeaName(e.target.value)}
                        placeholder="vd: Cô Lan Anh"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="teacher-login-username"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Tên đăng nhập giáo viên
                    </label>
                    <input
                      id="teacher-login-username"
                      type="text"
                      autoComplete="username"
                      value={teaUsername}
                      onChange={(e) => {
                        setTeaUsername(e.target.value);
                        setTeaError('');
                      }}
                      placeholder="vd: giaovien"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-login-password"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      {state.teacherAccount ? 'Mật khẩu giáo viên' : 'Đặt mật khẩu giáo viên (tối thiểu 6 ký tự)'}
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="teacher-login-password"
                        type={teaShowPass ? 'text' : 'password'}
                        autoComplete={state.teacherAccount ? 'current-password' : 'new-password'}
                        value={teaPassword}
                        onChange={(e) => {
                          setTeaPassword(e.target.value);
                          setTeaError('');
                        }}
                        placeholder={state.teacherAccount ? 'Nhập mật khẩu giáo viên' : 'Tự chọn mật khẩu bảo mật'}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-11 pl-4 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        aria-label={teaShowPass ? 'Ẩn mật khẩu giáo viên' : 'Hiện mật khẩu giáo viên'}
                        onClick={() => setTeaShowPass((v) => !v)}
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {teaShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {!state.teacherAccount && (
                    <div>
                      <label
                        htmlFor="teacher-setup-confirm"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                      >
                        Nhập lại mật khẩu
                      </label>
                      <input
                        id="teacher-setup-confirm"
                        type={teaShowPass ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={teaConfirmPass}
                        onChange={(e) => {
                          setTeaConfirmPass(e.target.value);
                          setTeaError('');
                        }}
                        placeholder="Nhập lại mật khẩu vừa đặt"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {teaError && (
                    <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                      {teaError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={teaBusy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <KeyRound className="h-4 w-4" />
                    {state.teacherAccount
                      ? 'Đăng nhập Giáo viên'
                      : 'Tạo tài khoản & Vào phiên Giáo viên'}
                  </button>
                </form>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                {state.teacherAccount ? (
                  confirmResetTeacher ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        Đặt lại mật khẩu giáo viên mới?
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onResetTeacherAccount();
                            setTeaPassword('');
                            setTeaConfirmPass('');
                            setConfirmResetTeacher(false);
                          }}
                          className="rounded-lg bg-rose-600 px-2.5 py-1 font-bold text-white hover:bg-rose-700"
                        >
                          Xác nhận đặt lại
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetTeacher(false)}
                          className="font-bold text-slate-500 hover:text-slate-800 dark:text-slate-300"
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <span>
                        Tài khoản đã kích hoạt:{' '}
                        <strong className="font-mono-num text-slate-800 dark:text-slate-200">
                          @{state.teacherAccount.username}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmResetTeacher(true)}
                        className="font-semibold text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        Quên mật khẩu?
                      </button>
                    </div>
                  )
                ) : (
                  <span>Mật khẩu được mã hóa băm kèm salt trước khi lưu trên trình duyệt.</span>
                )}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
