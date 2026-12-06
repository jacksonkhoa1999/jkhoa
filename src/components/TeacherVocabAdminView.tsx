import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { AppState, VocabSet, VocabWord } from '../types';
import { speakEnglish, sfx } from '../lib/audio';
import { gridToTsv } from '../lib/accounts';
import {
  buildSampleVocabExcelBytes,
  buildSyllablesForWord,
  buildVocabSetExcelBytes,
  buildVocabWordsFromRows,
  MAX_VOCAB_IMPORT_BYTES,
  parseVocabExcelWorkbook,
  parseVocabImportText,
  type ParsedVocabSheet,
} from '../lib/vocabImport';

interface TeacherVocabAdminViewProps {
  state: AppState;
  onAddVocabWord: (setId: string, word: VocabWord) => void;
  onImportVocabWords: (setId: string, words: VocabWord[]) => void;
  onCreateVocabSet: (set: VocabSet) => void;
  onDeleteVocabWord: (setId: string, wordId: string) => void;
}

const SAMPLE_VOCAB_PASTE = [
  'Từ tiếng Anh,Phiên âm IPA,Nghĩa tiếng Việt,Câu ví dụ,Ghi chú',
  'sustainable,/səˈsteɪ.nə.bəl/,bền vững thân thiện môi trường,Solar energy is a sustainable source of power.,Tính từ',
  'collaborate,/kəˈlæb.ə.reɪt/,hợp tác làm việc nhóm,Students collaborate on their English project.,Động từ',
  'breakthrough,/ˈbreɪk.θruː/,bước đột phá,Scientists made a major breakthrough in AI.,Danh từ',
].join('\n');

export function TeacherVocabAdminView({
  state,
  onAddVocabWord,
  onImportVocabWords,
  onCreateVocabSet,
  onDeleteVocabWord,
}: TeacherVocabAdminViewProps) {
  const [selectedSetId, setSelectedSetId] = useState(state.vocabSets[0]?.id || '');
  const [adminTab, setAdminTab] = useState<'excel' | 'manual'>('excel');

  // Manual form state
  const [wordText, setWordText] = useState('');
  const [ipa, setIpa] = useState('');
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [notice, setNotice] = useState('');

  // Excel import state
  const [importTargetMode, setImportTargetMode] = useState<'existing' | 'new_set'>('existing');
  const [newSetTitle, setNewSetTitle] = useState('');
  const [newSetTopic, setNewSetTopic] = useState('');
  const [excelFileName, setExcelFileName] = useState('');
  const [excelSheets, setExcelSheets] = useState<ParsedVocabSheet[]>([]);
  const [activeSheetName, setActiveSheetName] = useState('');
  const [rawImportText, setRawImportText] = useState('');
  const [importError, setImportError] = useState('');

  const activeSet = state.vocabSets.find((s) => s.id === selectedSetId) || state.vocabSets[0];

  const parsedImport = useMemo(() => {
    if (excelSheets.length > 0 && activeSheetName) {
      const sheet = excelSheets.find((s) => s.name === activeSheetName);
      if (sheet) return sheet.parsed;
    }
    return parseVocabImportText(rawImportText);
  }, [excelSheets, activeSheetName, rawImportText]);

  const triggerExcelDownload = (filename: string, bytes: Uint8Array) => {
    const blob = new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
    if (file.size > MAX_VOCAB_IMPORT_BYTES) {
      setImportError('File vượt quá giới hạn 5MB. Hãy tách nhỏ bộ từ trước khi tải lên.');
      input.value = '';
      return;
    }

    setExcelFileName(file.name);
    try {
      if (isExcel) {
        const buffer = await file.arrayBuffer();
        const wb = parseVocabExcelWorkbook(buffer);
        if (!wb.sheets.length) {
          setExcelSheets([]);
          setActiveSheetName('');
          setRawImportText('');
          setImportError('File Excel không có trang tính nào chứa dữ liệu.');
          return;
        }
        const defaultSheet =
          wb.sheets.find((s) => s.name === wb.defaultSheetName) ?? wb.sheets[0];
        setExcelSheets(wb.sheets);
        setActiveSheetName(defaultSheet.name);
        setRawImportText(gridToTsv(defaultSheet.grid));
        if (defaultSheet.parsed.rows.length === 0) {
          setImportError(
            'Đã đọc file Excel nhưng chưa thấy dòng từ vựng hợp lệ. Hãy kiểm tra cột "Từ tiếng Anh" và "Nghĩa tiếng Việt".',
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
      setImportError('Không đọc được file Excel này. Hãy kiểm tra file không bị khóa mật khẩu hoặc bị hỏng.');
    } finally {
      input.value = '';
    }
  };

  const handleConfirmExcelImport = () => {
    setImportError('');
    if (!parsedImport.rows.length) {
      setImportError('Chưa có từ vựng nào để nhập.');
      return;
    }

    if (importTargetMode === 'new_set') {
      const title = newSetTitle.trim();
      if (!title) {
        setImportError('Vui lòng nhập tên bộ từ vựng mới (vd: Unit 4: Công nghệ & AI).');
        return;
      }
      const newSetId = `vs-xls-${Date.now()}`;
      const built = buildVocabWordsFromRows(parsedImport.rows, newSetId, []);
      if (!built.words.length) {
        setImportError('Không có từ mới hợp lệ trong file.');
        return;
      }
      const hues = [210, 158, 34, 265, 340];
      const newSet: VocabSet = {
        id: newSetId,
        title,
        topic: newSetTopic.trim() || title,
        partName: `Chặng ${state.vocabSets.length + 1}`,
        hue: hues[state.vocabSets.length % hues.length],
        sortOrder: state.vocabSets.length + 1,
        words: built.words,
      };
      onCreateVocabSet(newSet);
      setSelectedSetId(newSetId);
      setNewSetTitle('');
      setNewSetTopic('');
      setRawImportText('');
      setExcelFileName('');
      setExcelSheets([]);
      setActiveSheetName('');
      sfx.complete();
      setNotice(
        `Đã tạo bộ từ mới "${title}" gồm ${built.words.length} từ từ file Excel! Học sinh sẽ thấy ngay trên Bản đồ & Sổ từ.`,
      );
      return;
    }

    if (!activeSet) return;
    const built = buildVocabWordsFromRows(parsedImport.rows, activeSet.id, activeSet.words);
    if (!built.words.length) {
      setImportError('Tất cả các từ trong file đã tồn tại trong bộ từ này rồi.');
      return;
    }
    onImportVocabWords(activeSet.id, built.words);
    setRawImportText('');
    setExcelFileName('');
    setExcelSheets([]);
    setActiveSheetName('');
    sfx.complete();
    setNotice(
      `Đã nhập thêm ${built.words.length} từ mới vào "${activeSet.title}"` +
        (built.skippedDuplicates > 0 ? ` (bỏ qua ${built.skippedDuplicates} từ trùng).` : '!'),
    );
  };

  const handleAddWord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSet || !wordText.trim() || !meaning.trim()) return;
    const cleanWord = wordText.trim();
    const newWord: VocabWord = {
      id: `w-gv-${Date.now()}`,
      setId: activeSet.id,
      word: cleanWord,
      ipa: ipa.trim() || `/${cleanWord.toLowerCase()}/`,
      syllables: buildSyllablesForWord(cleanWord),
      meaning: meaning.trim(),
      example: example.trim() || `Students practice the word "${cleanWord}" in class.`,
      tip: 'Từ mới giáo viên bổ sung vào lộ trình lớp.',
    };

    onAddVocabWord(activeSet.id, newWord);
    setWordText('');
    setIpa('');
    setMeaning('');
    setExample('');
    sfx.correct();
    setNotice(`Đã thêm từ "${cleanWord}" vào cửa "${activeSet.title}"!`);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Đồng bộ tức thì tới Bản đồ học, Sổ từ & Phòng Lab Phát Âm
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Quản Trị Bộ Từ Vựng Lộ Trình ({state.vocabSets.length} bộ)
            </h1>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setAdminTab('excel')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                adminTab === 'excel'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Nhập bộ từ bằng Excel
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('manual')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                adminTab === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Thêm từng từ thủ công
            </button>
          </div>
        </div>

        {/* Vocab Set Tabs */}
        <div className="mt-5 flex flex-wrap gap-2">
          {state.vocabSets.map((set) => (
            <button
              key={set.id}
              type="button"
              onClick={() => setSelectedSetId(set.id)}
              className={`rounded-xl border px-4 py-2 text-xs font-bold transition ${
                set.id === activeSet?.id
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Cửa {set.sortOrder}: {set.title} ({set.words.length})
            </button>
          ))}
        </div>

        {/* MODE 1: EXCEL IMPORT + TEMPLATE */}
        {adminTab === 'excel' ? (
          <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Cập nhật hoặc tạo bộ từ vựng mới bằng file Excel (.xlsx, .xls)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tải file mẫu về điền danh sách từ vựng, sau đó tải ngược lên để cập nhật hàng loạt chỉ trong 1 lần bấm.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExcelSheets([]);
                    setActiveSheetName('');
                    setExcelFileName('');
                    setImportError('');
                    setRawImportText(SAMPLE_VOCAB_PASTE);
                  }}
                  className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                >
                  Điền 3 từ mẫu
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerExcelDownload('mau-bo-tu-vung.xlsx', buildSampleVocabExcelBytes())
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải file Excel mẫu (.xlsx)
                </button>
              </div>
            </div>

            {/* Target Selection: Update existing set vs Create new set */}
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Chọn file Excel (.xlsx, .xls) hoặc CSV
                </label>
                <label className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span className="truncate">{excelFileName || 'Chọn file Excel từ vựng...'}</span>
                  <input
                    type="file"
                    aria-label="Tải lên file Excel bộ từ vựng"
                    accept=".xlsx,.xls,.ods,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/plain"
                    onChange={handleExcelUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="md:col-span-7">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Nơi lưu từ vựng sau khi nhập
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setImportTargetMode('existing')}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      importTargetMode === 'existing'
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Thêm vào “{activeSet?.title}”
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportTargetMode('new_set')}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      importTargetMode === 'new_set'
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Tạo bộ từ (Cửa) mới
                  </button>
                </div>
              </div>
            </div>

            {importTargetMode === 'new_set' && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={newSetTitle}
                  onChange={(e) => setNewSetTitle(e.target.value)}
                  placeholder="Tên bộ từ mới (vd: Unit 4: Công nghệ & AI) *"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  value={newSetTopic}
                  onChange={(e) => setNewSetTopic(e.target.value)}
                  placeholder="Chủ đề ngắn (vd: Technology & Innovation)"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            )}

            {excelSheets.length > 1 && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-blue-200/80 bg-blue-50/50 px-4 py-2.5 dark:border-blue-900/60 dark:bg-blue-950/30">
                <label htmlFor="vocab-sheet-select" className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  Chọn trang tính (Sheet):
                </label>
                <select
                  id="vocab-sheet-select"
                  value={activeSheetName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setActiveSheetName(nextName);
                    const found = excelSheets.find((s) => s.name === nextName);
                    if (found) setRawImportText(gridToTsv(found.grid));
                  }}
                  className="rounded-lg border border-blue-200 bg-white px-3 py-1 text-xs font-bold text-slate-800 dark:border-blue-800 dark:bg-slate-900 dark:text-white"
                >
                  {excelSheets.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.parsed.rows.length} từ)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Preview Table */}
            {parsedImport.rows.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Xem trước {parsedImport.rows.length} từ vựng từ file
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {parsedImport.hasHeader
                        ? 'Đã tự động nhận diện dòng tiêu đề cột.'
                        : 'Đang đọc theo thứ tự cột: Từ tiếng Anh | Phiên âm IPA | Nghĩa tiếng Việt | Ví dụ.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmExcelImport}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" />
                    {importTargetMode === 'new_set'
                      ? `Tạo bộ từ mới (${parsedImport.rows.length} từ)`
                      : `Nhập ${parsedImport.rows.length} từ vào "${activeSet?.title}"`}
                  </button>
                </div>

                <div className="mt-3 max-h-56 overflow-auto rounded-lg border border-slate-100 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                        <th className="px-3 py-2">Từ tiếng Anh</th>
                        <th className="px-3 py-2">Phiên âm IPA</th>
                        <th className="px-3 py-2">Nghĩa tiếng Việt</th>
                        <th className="px-3 py-2">Câu ví dụ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedImport.rows.slice(0, 40).map((row) => (
                        <tr key={`${row.line}-${row.word}`}>
                          <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{row.word}</td>
                          <td className="px-3 py-2 font-mono-num text-blue-600 dark:text-blue-400">{row.ipa}</td>
                          <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{row.meaning}</td>
                          <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{row.example}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importError && (
              <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">{importError}</p>
            )}
          </div>
        ) : (
          /* MODE 2: MANUAL SINGLE WORD ADD */
          <form
            onSubmit={handleAddWord}
            className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800"
          >
            <input
              type="text"
              required
              value={wordText}
              onChange={(e) => setWordText(e.target.value)}
              placeholder="Từ tiếng Anh (vd: sustainable)"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={ipa}
              onChange={(e) => setIpa(e.target.value)}
              placeholder="Phiên âm IPA (vd: /səˈsteɪ.nə.bəl/)"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono-num text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <input
              type="text"
              required
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              placeholder="Nghĩa tiếng Việt"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={example}
              onChange={(e) => setExample(e.target.value)}
              placeholder="Câu ví dụ tiếng Anh"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Thêm từ vào cửa
            </button>
          </form>
        )}

        {notice && (
          <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {notice}
          </p>
        )}
      </div>

      {/* Words Grid Table */}
      {activeSet && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Từ vựng trong “{activeSet.title}” ({activeSet.words.length} từ)
            </h2>
            <button
              type="button"
              onClick={() =>
                triggerExcelDownload(
                  `bo-tu-${activeSet.sortOrder}.xlsx`,
                  buildVocabSetExcelBytes(activeSet),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Xuất bộ từ ra Excel (.xlsx)
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeSet.words.map((w) => (
              <div
                key={w.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-slate-900 dark:text-white">{w.word}</p>
                  <p className="font-mono-num text-xs text-blue-600 dark:text-blue-400">{w.ipa}</p>
                  <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">{w.meaning}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{w.example}</p>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <button
                    type="button"
                    aria-label={`Nghe từ ${w.word}`}
                    onClick={() => speakEnglish(w.word)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa từ ${w.word}`}
                    onClick={() => onDeleteVocabWord(activeSet.id, w.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
