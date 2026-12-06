import { useMemo, useState } from 'react';
import {
  BellPlus,
  Search,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import type { AppState, CognitiveLevel } from '../types';
import { foldVietnamese, LEVEL_LABELS, SKILL_SHORT_LABELS, SKILL_TOPICS } from '../lib/engine';
import { CompanionSvg } from './CompanionSvg';

interface TeacherDashboardViewProps {
  state: AppState;
  mode: 'overview' | 'students';
  onCreateRemedialExam: (topic: string) => void;
  onPublishAnnouncement: (title: string, body: string, classId: string | null) => void;
}

const LEVELS: CognitiveLevel[] = ['nb', 'th', 'vd', 'vdc'];

export function TeacherDashboardView({
  state,
  mode,
  onCreateRemedialExam,
  onPublishAnnouncement,
}: TeacherDashboardViewProps) {
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annClass, setAnnClass] = useState<string>('cls-10a1');
  const [annNotice, setAnnNotice] = useState('');

  const [studentQuery, setStudentQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');

  // Build deterministic Class Weakness Heatmap (5 topics x 4 levels) incorporating live mistakes & submissions
  const heatmapData = useMemo(() => {
    const baseRates: Record<string, Record<CognitiveLevel, number>> = {
      'Grammar & Tenses': { nb: 88, th: 79, vd: 62, vdc: 54 },
      'Vocabulary & Collocations': { nb: 91, th: 82, vd: 70, vdc: 61 },
      'Communication & Everyday English': { nb: 94, th: 87, vd: 78, vdc: 72 },
      'Sentence Transformation & Clauses': { nb: 81, th: 68, vd: 51, vdc: 44 },
      'Reading Comprehension': { nb: 86, th: 76, vd: 64, vdc: 56 },
    };

    // Adjust slightly by real unresolved mistakes
    for (const m of state.mistakes) {
      if (!m.resolved && baseRates[m.topic]) {
        baseRates[m.topic].vd = Math.max(30, baseRates[m.topic].vd - 3);
      }
    }

    return SKILL_TOPICS.map((topic) => {
      const cells = LEVELS.map((lvl) => ({
        level: lvl,
        pct: baseRates[topic]?.[lvl] ?? 70,
      }));
      const avg = Math.round(cells.reduce((s, c) => s + c.pct, 0) / cells.length);
      return { topic, shortLabel: SKILL_SHORT_LABELS[topic] || topic, cells, avg };
    });
  }, [state.mistakes]);

  const weakestRow = useMemo(
    () => [...heatmapData].sort((a, b) => a.avg - b.avg)[0],
    [heatmapData],
  );

  const filteredStudents = useMemo(() => {
    const q = foldVietnamese(studentQuery);
    return state.students.filter((s) => {
      if (classFilter !== 'all' && s.classId !== classFilter) return false;
      if (!q) return true;
      return (
        foldVietnamese(s.name).includes(q) ||
        foldVietnamese(s.username).includes(q) ||
        foldVietnamese(s.weakTopic).includes(q)
      );
    });
  }, [state.students, studentQuery, classFilter]);

  const handlePublishAnn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    onPublishAnnouncement(annTitle.trim(), annBody.trim(), annClass === 'all' ? null : annClass);
    setAnnTitle('');
    setAnnBody('');
    setAnnNotice('Đã đăng bảng tin tới học sinh!');
    window.setTimeout(() => setAnnNotice(''), 3000);
  };

  if (mode === 'students') {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Quản lý danh sách & tiến độ cá nhân
              </p>
              <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
                Danh Sách Học Viên ({filteredStudents.length})
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="Tìm tên, mã học sinh..."
                  className="rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <select
                aria-label="Lọc theo lớp học"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="all">Tất cả các lớp</option>
                {state.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-3 pr-4">Học sinh</th>
                  <th className="px-4 py-3">Lớp</th>
                  <th className="px-4 py-3">XP tuần · Chuỗi</th>
                  <th className="px-4 py-3">Điểm TB</th>
                  <th className="px-4 py-3">Chuyên đề cần bù</th>
                  <th className="py-3 pl-4 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStudents.map((stu) => {
                  const cls = state.classes.find((c) => c.id === stu.classId);
                  return (
                    <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <CompanionSvg
                            species={stu.companionSpecies}
                            stage={Math.min(3, Math.max(1, stu.companionStage)) as 1 | 2 | 3}
                            size={38}
                          />
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white">{stu.name}</p>
                            <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                              @{stu.username}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {cls?.name.split(' - ')[0] || stu.classId}
                      </td>
                      <td className="px-4 py-3.5 font-mono-num text-xs font-bold text-slate-800 dark:text-slate-200">
                        {stu.id === 'stu-me' ? state.totalXp : stu.weeklyXp} XP ·{' '}
                        <span className="text-amber-600 dark:text-amber-400">
                          {stu.id === 'stu-me' ? state.streakDays : stu.streak} ngày
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono-num font-extrabold text-blue-600 dark:text-blue-400">
                        {stu.avgScore.toFixed(1)}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        {SKILL_SHORT_LABELS[stu.weakTopic] || stu.weakTopic}
                      </td>
                      <td className="py-3.5 pl-4 text-right">
                        <button
                          type="button"
                          onClick={() => onCreateRemedialExam(stu.weakTopic)}
                          className="text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          Giao đề ôn →
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: 'Ngân hàng câu hỏi',
            value: `${state.questionBank.length} câu`,
            sub: `${state.questionBank.filter((q) => q.type === 'tf4').length} câu Đúng/Sai GD&ĐT`,
          },
          {
            label: 'Đề đang giao',
            value: `${state.assignments.length} đề`,
            sub: `${state.submissions.length} bài mới nộp phiên này`,
          },
          {
            label: 'Bộ từ vựng lộ trình',
            value: `${state.vocabSets.length} cửa`,
            sub: `${state.vocabSets.reduce((s, v) => s + v.words.length, 0)} từ có sơ đồ trọng âm`,
          },
          {
            label: 'Lỗ hổng lớn nhất lớp',
            value: weakestRow ? `${weakestRow.avg}%` : '--',
            sub: weakestRow?.shortLabel || 'Đang phân tích',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#161B22]"
          >
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="font-mono-num mt-1.5 text-2xl font-extrabold text-slate-900 dark:text-white">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {/* Signature Teacher Feature: Class Weakness Heatmap */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Điểm nhấn giáo viên · Bản đồ nhiệt lỗ hổng kiến thức
            </p>
            <h1 className="mt-0.5 text-xl font-extrabold text-slate-900 dark:text-white">
              Tỉ Lệ Làm Đúng Theo Chuyên Đề × 4 Mức Độ Nhận Thức
            </h1>
          </div>
          {weakestRow && (
            <button
              type="button"
              onClick={() => onCreateRemedialExam(weakestRow.topic)}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Wand2 className="h-4 w-4" />
              Tạo đề bù lỗ hổng ({weakestRow.shortLabel})
            </button>
          )}
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="pb-3 pr-4">Chuyên đề Tiếng Anh</th>
                {LEVELS.map((lvl) => (
                  <th key={lvl} className="px-2 pb-3 text-center">
                    {LEVEL_LABELS[lvl]}
                  </th>
                ))}
                <th className="pb-3 pl-4 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {heatmapData.map((row) => (
                <tr key={row.topic}>
                  <td className="py-3 pr-4">
                    <p className="font-bold text-slate-900 dark:text-white">{row.shortLabel}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{row.topic}</p>
                  </td>
                  {row.cells.map((cell) => {
                    const tone =
                      cell.pct >= 80
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : cell.pct >= 65
                          ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                          : cell.pct >= 55
                            ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                            : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300';
                    return (
                      <td key={cell.level} className="px-2 py-2.5 text-center">
                        <div className={`font-mono-num rounded-lg py-2 text-xs font-extrabold ${tone}`}>
                          {cell.pct}%
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-3 pl-4 text-right">
                    <button
                      type="button"
                      onClick={() => onCreateRemedialExam(row.topic)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:underline dark:text-blue-400"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Trộn đề ôn
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Row: Classes + Quick Announcement Publisher */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Các lớp đang phụ trách
            </h2>
          </div>
          <div className="mt-4 space-y-3">
            {state.classes.map((cls) => (
              <div
                key={cls.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800"
              >
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{cls.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{cls.description}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono-num text-base font-extrabold text-blue-600 dark:text-blue-400">
                    {cls.avgScore.toFixed(1)} đ
                  </p>
                  <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                    {cls.studentCount} học sinh
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={handlePublishAnn}
          className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-6 dark:border-slate-800 dark:bg-[#161B22]"
        >
          <div className="flex items-center gap-2">
            <BellPlus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Đăng thông báo tới học sinh
            </h2>
          </div>

          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Tiêu đề thông báo..."
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden sm:col-span-2 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <select
                aria-label="Chọn lớp nhận thông báo"
                value={annClass}
                onChange={(e) => setAnnClass(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="all">Toàn trường</option>
                {state.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name.split(' - ')[0]}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Nội dung dặn dò lịch kiểm tra hoặc bài luyện phát âm..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {annNotice}
              </span>
              <button
                type="submit"
                disabled={!annTitle.trim() || !annBody.trim()}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40"
              >
                Đăng lên bảng tin
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
