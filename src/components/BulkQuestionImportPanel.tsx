import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  CognitiveLevel,
  GradeLevel,
  QuestionBankItem,
  QuestionCategoryTag,
} from '../types';
import {
  formatCorrectAnswer,
  getTopicDisplayLabel,
  GRADE_LEVELS,
  LEVEL_LABELS,
  QUESTION_CATEGORY_TAGS,
} from '../lib/engine';
import {
  buildQuestionBankItemsFromDrafts,
  buildSampleQuestionExcelBytes,
  MAX_QUESTION_IMPORT_BYTES,
  parseQuestionBulkText,
  parseQuestionExcelWorkbook,
  type ParsedQuestionSheet,
} from '../lib/questionImport';
import { sfx } from '../lib/audio';
import { QuestionContentBlock } from './QuestionContentBlock';

interface BulkQuestionImportPanelProps {
  availableTopics: string[];
  existingBank: QuestionBankItem[];
  initialGrade: GradeLevel;
  initialTopic: string;
  initialCategory: QuestionCategoryTag;
  initialLevel: CognitiveLevel;
  onImportQuestions: (items: QuestionBankItem[]) => void;
  onClose: () => void;
}

const SAMPLE_PASTE_TEXT = `Câu 1: Solar energy is a ___ source of power that never runs out.
A. fragile
B. sustainable
C. noisy
D. temporary
Đáp án: B
Giải thích: sustainable = bền vững, có thể duy trì lâu dài.

Câu 2:
Loại: Đoạn văn
Đoạn văn: Community gardens are becoming popular in crowded cities. They give residents a quiet place to grow fresh vegetables, reduce food waste, and connect with neighbors.
Câu hỏi: According to the passage, what is one benefit of community gardens?
*A. Helping residents grow fresh vegetables and connect with neighbors
B. Increasing traffic noise in downtown neighborhoods
C. Replacing every public park with a shopping mall
D. Forcing families to move out of the city
Giải thích: Đoạn văn nêu rõ vườn cộng đồng giúp cư dân trồng rau sạch và gắn kết hàng xóm.

Câu 3: By the time we reached the airport, the flight ___.
A. took off
B. has taken off
C. takes off
*D. had taken off`;

export function BulkQuestionImportPanel({
  availableTopics,
  existingBank,
  initialGrade,
  initialTopic,
  initialCategory,
  initialLevel,
  onImportQuestions,
  onClose,
}: BulkQuestionImportPanelProps) {
  const [importMode, setImportMode] = useState<'paste' | 'excel'>('paste');

  // Default classification applied to rows/blocks without explicit metadata
  const [defaultGrade, setDefaultGrade] = useState<GradeLevel>(initialGrade);
  const [defaultTopic, setDefaultTopic] = useState<string>(
    initialTopic || availableTopics[0] || 'Grammar & Tenses',
  );
  const [customTopicDraft, setCustomTopicDraft] = useState<string>('');
  const [defaultCategory, setDefaultCategory] = useState<QuestionCategoryTag>(initialCategory);
  const [defaultLevel, setDefaultLevel] = useState<CognitiveLevel>(initialLevel);

  // Paste state
  const [pasteText, setPasteText] = useState<string>('');

  // Excel state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [excelFileName, setExcelFileName] = useState<string>('');
  const [excelSheets, setExcelSheets] = useState<ParsedQuestionSheet[]>([]);
  const [activeSheetName, setActiveSheetName] = useState<string>('');
  const [fileError, setFileError] = useState<string>('');

  const effectiveDefaultTopic =
    customTopicDraft.trim() || defaultTopic || availableTopics[0] || 'Grammar & Tenses';

  const parsedResult = useMemo(() => {
    if (importMode === 'paste') {
      return parseQuestionBulkText(pasteText);
    }
    const sheet = excelSheets.find((s) => s.name === activeSheetName) || excelSheets[0];
    return (
      sheet?.parsed || {
        drafts: [],
        errors: [],
        hasHeader: false,
        truncated: false,
      }
    );
  }, [importMode, pasteText, excelSheets, activeSheetName]);

  const builtPreview = useMemo(
    () =>
      buildQuestionBankItemsFromDrafts(
        parsedResult.drafts,
        {
          gradeLevel: defaultGrade,
          topic: effectiveDefaultTopic,
          categoryTag: defaultCategory,
          level: defaultLevel,
        },
        existingBank,
      ),
    [
      parsedResult.drafts,
      defaultGrade,
      effectiveDefaultTopic,
      defaultCategory,
      defaultLevel,
      existingBank,
    ],
  );

  const handleDownloadTemplate = () => {
    const bytes = buildSampleQuestionExcelBytes();
    const blob = new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Mau_Nhap_Cau_Hoi_Hang_Loat.xlsx';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    sfx.pop();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError('');

    if (file.size > MAX_QUESTION_IMPORT_BYTES) {
      setFileError('File vượt quá dung lượng tối đa 5 MB. Hãy chia nhỏ file rồi tải lại.');
      return;
    }

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
        const text = await file.text();
        const parsed = parseQuestionBulkText(text);
        setExcelFileName(file.name);
        setExcelSheets([{ name: file.name, parsed }]);
        setActiveSheetName(file.name);
      } else {
        const buffer = await file.arrayBuffer();
        const { sheets, defaultSheetName } = parseQuestionExcelWorkbook(buffer);
        if (!sheets.length) {
          setFileError('Không đọc được trang tính nào trong file Excel này.');
          return;
        }
        setExcelFileName(file.name);
        setExcelSheets(sheets);
        setActiveSheetName(defaultSheetName);
      }
      sfx.correct();
    } catch {
      setFileError(
        'Không thể đọc file này. Hãy dùng file Excel (.xlsx, .xls) hoặc .csv theo đúng định dạng mẫu.',
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmImport = () => {
    if (!builtPreview.items.length) return;
    onImportQuestions(builtPreview.items);
    sfx.complete();
  };

  return (
    <section
      aria-label="Khung thêm câu hỏi hàng loạt"
      className="rounded-2xl border border-emerald-200 bg-white p-6 dark:border-emerald-900/60 dark:bg-[#161B22]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Thêm câu hỏi hàng loạt vào Ngân hàng
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Dán nhanh nhiều câu từ Word / đề mẫu hoặc tải lên file Excel (.xlsx / .csv) — tự động nhận diện câu hỏi, đáp án đúng và kiểm tra trùng lặp.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-700 dark:bg-slate-900"
            role="tablist"
            aria-label="Chọn cách nhập hàng loạt"
          >
            <button
              type="button"
              role="tab"
              aria-selected={importMode === 'paste'}
              onClick={() => setImportMode('paste')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                importMode === 'paste'
                  ? 'bg-white text-blue-700 shadow-2xs dark:bg-slate-800 dark:text-blue-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Dán nhanh văn bản
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={importMode === 'excel'}
              onClick={() => setImportMode('excel')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                importMode === 'excel'
                  ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Nhập từ file Excel
            </button>
          </div>
          <button
            type="button"
            aria-label="Đóng khung thêm hàng loạt"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Default Classification Row */}
      <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
        <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          Phân loại mặc định (áp dụng cho câu chưa ghi rõ khối / chủ đề / loại / mức độ)
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="bulk-default-grade"
              className="block text-xs font-bold text-indigo-700 dark:text-indigo-400"
            >
              Khối lớp mặc định
            </label>
            <select
              id="bulk-default-grade"
              value={defaultGrade}
              onChange={(e) => setDefaultGrade(e.target.value as GradeLevel)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {GRADE_LEVELS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bulk-default-topic"
              className="block text-xs font-bold text-blue-700 dark:text-blue-400"
            >
              1. Chủ đề mặc định
            </label>
            <select
              id="bulk-default-topic"
              value={defaultTopic}
              onChange={(e) => setDefaultTopic(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {availableTopics.map((t) => (
                <option key={t} value={t}>
                  {getTopicDisplayLabel(t)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bulk-custom-topic"
              className="block text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              Hoặc tên chủ đề mới
            </label>
            <input
              id="bulk-custom-topic"
              type="text"
              value={customTopicDraft}
              onChange={(e) => setCustomTopicDraft(e.target.value)}
              placeholder="vd: Unit 5"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label
              htmlFor="bulk-default-category"
              className="block text-xs font-bold text-emerald-700 dark:text-emerald-400"
            >
              2. Loại câu hỏi mặc định
            </label>
            <select
              id="bulk-default-category"
              value={defaultCategory}
              onChange={(e) => setDefaultCategory(e.target.value as QuestionCategoryTag)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {QUESTION_CATEGORY_TAGS.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bulk-default-level"
              className="block text-xs font-bold text-amber-700 dark:text-amber-400"
            >
              3. Mức độ mặc định
            </label>
            <select
              id="bulk-default-level"
              value={defaultLevel}
              onChange={(e) => setDefaultLevel(e.target.value as CognitiveLevel)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <option value="nb">Nhận biết</option>
              <option value="th">Thông hiểu</option>
              <option value="vd">Vận dụng</option>
              <option value="vdc">Vận dụng cao</option>
            </select>
          </div>
        </div>
      </div>

      {/* Mode 1: Paste Bulk Text */}
      {importMode === 'paste' ? (
        <div className="mt-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="bulk-paste-textarea"
              className="text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Dán danh sách câu hỏi (hỗ trợ dạng Word <code>Câu 1: ... A. B. C. D.</code>, tách <code>Đoạn văn: ...</code> và <code>Câu hỏi: ...</code> cho bài đọc hiểu, hoặc copy nhiều dòng từ Excel)
            </label>
            <button
              type="button"
              onClick={() => {
                setPasteText(SAMPLE_PASTE_TEXT);
                sfx.pop();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Điền mẫu 3 câu (có Đoạn văn)
            </button>
          </div>
          <textarea
            id="bulk-paste-textarea"
            rows={8}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={`Câu 1: She ___ to school every day.\nA. go\nB. goes\nC. going\nD. gone\nĐáp án: B\n\nCâu 2:\nĐoạn văn: Digital flashcards use spaced repetition to boost memory.\nCâu hỏi: Why are digital flashcards effective?\n*A. They use spaced repetition to boost memory.\nB. They replace all printed books.\nC. They only show easy words.\nD. They translate every novel automatically.`}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      ) : (
        /* Mode 2: Excel / CSV File Upload */
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40 p-4 dark:border-emerald-800 dark:bg-emerald-950/20">
            <div className="space-y-1">
              <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                Tải file mẫu Excel (có sẵn sheet Hướng dẫn & tách riêng cột Đoạn văn — cột Câu hỏi)
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Cột chuẩn: Khối lớp · Chủ đề · Loại câu hỏi · Mức độ · Hình thức ·{' '}
                <strong className="text-amber-700 dark:text-amber-300">Đoạn văn</strong> ·{' '}
                <strong className="text-blue-700 dark:text-blue-300">Câu hỏi</strong> · Đáp án A/B/C/D · Đáp án đúng · Giải thích.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
              >
                <Download className="h-3.5 w-3.5" />
                Tải file Excel mẫu (.xlsx)
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700">
                <Upload className="h-3.5 w-3.5" />
                Chọn file Excel (.xlsx / .csv)
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label="Tải lên file Excel câu hỏi hàng loạt"
                  accept=".xlsx,.xls,.csv,.txt"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {excelFileName && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900">
              <span className="font-bold text-slate-700 dark:text-slate-200">
                Đã nạp file: <span className="text-emerald-700 dark:text-emerald-400">{excelFileName}</span>
              </span>
              {excelSheets.length > 1 && (
                <div className="flex items-center gap-2">
                  <label htmlFor="bulk-excel-sheet" className="font-semibold text-slate-500">
                    Trang tính:
                  </label>
                  <select
                    id="bulk-excel-sheet"
                    value={activeSheetName}
                    onChange={(e) => setActiveSheetName(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {excelSheets.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} ({s.parsed.drafts.length} câu)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {fileError && (
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-3.5 w-3.5" />
              {fileError}
            </p>
          )}
        </div>
      )}

      {/* Live Preview & Validation Summary */}
      {(parsedResult.drafts.length > 0 || parsedResult.errors.length > 0) && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Sẵn sàng thêm: {builtPreview.items.length} câu hỏi hợp lệ
            </span>
            {builtPreview.skippedDuplicates > 0 && (
              <span className="text-amber-700 dark:text-amber-400">
                · Bỏ qua {builtPreview.skippedDuplicates} câu trùng đề bài
              </span>
            )}
            {parsedResult.errors.length > 0 && (
              <span className="text-rose-600 dark:text-rose-400">
                · {parsedResult.errors.length} câu cần kiểm tra lại
              </span>
            )}
          </div>

          {parsedResult.errors.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
              <p className="font-extrabold">Các dòng chưa hợp lệ (sẽ không được nhập):</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {parsedResult.errors.slice(0, 6).map((err, i) => (
                  <li key={`${err.line}-${i}`}>
                    Dòng {err.line}: {err.reason}
                  </li>
                ))}
                {parsedResult.errors.length > 6 && (
                  <li>...và {parsedResult.errors.length - 6} dòng lỗi khác.</li>
                )}
              </ul>
            </div>
          )}

          {builtPreview.items.length > 0 && (
            <div
              data-testid="bulk-import-preview"
              className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800"
            >
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Phân loại</th>
                    <th className="px-3 py-2">Nội dung câu hỏi</th>
                    <th className="px-3 py-2">Đáp án đúng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-[#161B22]">
                  {builtPreview.items.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="font-mono-num px-3 py-2 font-bold text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                            {item.gradeLevel}
                          </span>
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                            {getTopicDisplayLabel(item.topic)}
                          </span>
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            {item.categoryTag}
                          </span>
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            {LEVEL_LABELS[item.level]}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-md px-3 py-2 align-top">
                        <QuestionContentBlock question={item} variant="compact" />
                      </td>
                      <td className="px-3 py-2 align-top font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCorrectAnswer(item)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Footer Actions */}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Hủy
        </button>
        <button
          type="button"
          disabled={builtPreview.items.length === 0}
          onClick={handleConfirmImport}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
        >
          <Upload className="h-3.5 w-3.5" />
          Thêm {builtPreview.items.length} câu vào Ngân hàng
        </button>
      </div>
    </section>
  );
}
