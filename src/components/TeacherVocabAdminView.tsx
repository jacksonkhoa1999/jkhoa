import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Layers,
  Pencil,
  PenLine,
  Plus,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { AppState, VocabSet, VocabWord } from '../types';
import { speakEnglish, sfx } from '../lib/audio';
import { gridToTsv } from '../lib/accounts';
import { foldVietnamese } from '../lib/engine';
import {
  buildSampleVocabExcelBytes,
  buildVocabSetExcelBytes,
  clearVocabWordsInSet,
  ensureVocabTopicSet,
  findVocabSetByTopicName,
  importVocabRowsGroupedByTopic,
  MAX_VOCAB_IMPORT_BYTES,
  mergeVocabSetsIntoTopic,
  moveVocabWordToTopic,
  parseVocabExcelWorkbook,
  parseVocabImportText,
  removeVocabSetsByIds,
  removeVocabWordsByIds,
  renameVocabSetTopic,
  updateVocabWordInSet,
  upsertVocabWordByTopic,
  type ParsedVocabSheet,
} from '../lib/vocabImport';

interface TeacherVocabAdminViewProps {
  state: AppState;
  onUpdateVocabSets: (
    nextSets: VocabSet[],
    meta?: { syncedSetIds?: string[]; deletedSetIds?: string[] },
  ) => void;
  onDeleteVocabSet: (setId: string) => void;
  onDeleteVocabWord: (setId: string, wordId: string) => void;
}

const SAMPLE_VOCAB_PASTE = [
  'Chủ đề,Từ tiếng Anh,Phiên âm IPA,Nghĩa tiếng Việt,Câu ví dụ,Ghi chú',
  'Unit 3: Environment,sustainable,/səˈsteɪ.nə.bəl/,bền vững thân thiện môi trường,Solar energy is a sustainable source of power.,Tính từ',
  'Unit 3: Environment,resilient,/rɪˈzɪl.jənt/,kiên cường nhanh hồi phục,Resilient ecosystems recover quickly.,Tính từ',
  'Unit 4: Technology & Teamwork,collaborate,/kəˈlæb.ə.reɪt/,hợp tác làm việc nhóm,Students collaborate on their English project.,Động từ',
  'Unit 4: Technology & Teamwork,breakthrough,/ˈbreɪk.θruː/,bước đột phá,Scientists made a major breakthrough in AI.,Danh từ',
].join('\n');

export function TeacherVocabAdminView({
  state,
  onUpdateVocabSets,
  onDeleteVocabSet,
  onDeleteVocabWord,
}: TeacherVocabAdminViewProps) {
  const [selectedSetId, setSelectedSetId] = useState(state.vocabSets[0]?.id || '');
  const [adminTab, setAdminTab] = useState<'manual' | 'excel'>('manual');

  // Create, rename, merge & delete topic/word state
  const [createTopicOpen, setCreateTopicOpen] = useState(false);
  const [quickTopicName, setQuickTopicName] = useState('');
  const [pendingDeleteSetId, setPendingDeleteSetId] = useState<string | null>(null);
  const [pendingBulkDeleteMode, setPendingBulkDeleteMode] = useState<'selected' | 'all' | null>(null);
  const [pendingClearWordsSetId, setPendingClearWordsSetId] = useState<string | null>(null);
  const [checkedMergeIds, setCheckedMergeIds] = useState<string[]>([]);
  const [checkedWordIds, setCheckedWordIds] = useState<string[]>([]);
  const [mergeTargetName, setMergeTargetName] = useState('');

  // Inline rename for active topic
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Inline editing for any vocabulary word card
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editWordDraft, setEditWordDraft] = useState({
    word: '',
    ipa: '',
    meaning: '',
    example: '',
    tip: '',
  });
  const [editWordError, setEditWordError] = useState('');

  // Manual single-word form state (with explicit topic name input + auto-merge)
  const [manualTopicName, setManualTopicName] = useState(state.vocabSets[0]?.title || '');
  const [wordText, setWordText] = useState('');
  const [ipa, setIpa] = useState('');
  const [meaning, setMeaning] = useState('');
  const [example, setExample] = useState('');
  const [tip, setTip] = useState('');
  const [manualError, setManualError] = useState('');
  const [notice, setNotice] = useState('');

  // Excel import state
  const [importMode, setImportMode] = useState<'single_topic' | 'by_column'>('single_topic');
  const [excelSharedTopic, setExcelSharedTopic] = useState(state.vocabSets[0]?.title || '');
  const [excelFileName, setExcelFileName] = useState('');
  const [excelSheets, setExcelSheets] = useState<ParsedVocabSheet[]>([]);
  const [activeSheetName, setActiveSheetName] = useState('');
  const [rawImportText, setRawImportText] = useState('');
  const [importError, setImportError] = useState('');

  const activeSet = state.vocabSets.find((s) => s.id === selectedSetId) || state.vocabSets[0] || null;
  const pendingDeleteSet = pendingDeleteSetId
    ? state.vocabSets.find((s) => s.id === pendingDeleteSetId) || null
    : null;

  // Keep checkedMergeIds & checkedWordIds valid when sets or active topic change
  useEffect(() => {
    const validIds = new Set(state.vocabSets.map((s) => s.id));
    setCheckedMergeIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [state.vocabSets]);

  useEffect(() => {
    const validWordIds = new Set((activeSet?.words || []).map((w) => w.id));
    setCheckedWordIds((prev) => prev.filter((id) => validWordIds.has(id)));
    setEditingWordId((prev) => (prev && validWordIds.has(prev) ? prev : null));
  }, [activeSet]);

  // Live match detection for manual & Excel topic names
  const manualMatchedTopic = useMemo(
    () => findVocabSetByTopicName(state.vocabSets, manualTopicName),
    [state.vocabSets, manualTopicName],
  );
  const excelMatchedTopic = useMemo(
    () => findVocabSetByTopicName(state.vocabSets, excelSharedTopic),
    [state.vocabSets, excelSharedTopic],
  );

  const parsedImport = useMemo(() => {
    if (excelSheets.length > 0 && activeSheetName) {
      const sheet = excelSheets.find((s) => s.name === activeSheetName);
      if (sheet) return sheet.parsed;
    }
    return parseVocabImportText(rawImportText);
  }, [excelSheets, activeSheetName, rawImportText]);

  // Preview topic breakdown when importing by_column
  const columnTopicBreakdown = useMemo(() => {
    if (!parsedImport.rows.length) return [];
    const map = new Map<string, { name: string; count: number; exists: boolean }>();
    const fallback = excelSharedTopic.trim() || activeSet?.title || 'Chủ đề chung';
    for (const row of parsedImport.rows) {
      const raw = row.setTitle.trim() || fallback;
      const key = foldVietnamese(raw);
      const found = map.get(key);
      if (found) {
        found.count += 1;
      } else {
        const matched = findVocabSetByTopicName(state.vocabSets, raw);
        map.set(key, {
          name: matched ? matched.title : raw,
          count: 1,
          exists: Boolean(matched),
        });
      }
    }
    return Array.from(map.values());
  }, [parsedImport.rows, excelSharedTopic, activeSet, state.vocabSets]);

  const checkedSets = useMemo(
    () => state.vocabSets.filter((s) => checkedMergeIds.includes(s.id)),
    [state.vocabSets, checkedMergeIds],
  );

  const selectTopic = (set: VocabSet) => {
    setSelectedSetId(set.id);
    setManualTopicName(set.title);
    setExcelSharedTopic(set.title);
    setManualError('');
    setEditingTopicId(null);
  };

  const triggerExcelDownload = (filename: string, bytes: Uint8Array) => {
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

  const handleQuickCreateTopic = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickTopicName.trim();
    if (!clean) return;
    const ensured = ensureVocabTopicSet(state.vocabSets, clean);
    if (!ensured.createdNew) {
      setSelectedSetId(ensured.setId);
      setManualTopicName(ensured.topicName);
      setExcelSharedTopic(ensured.topicName);
      setQuickTopicName('');
      setCreateTopicOpen(false);
      sfx.pop();
      setNotice(
        `Chủ đề “${ensured.topicName}” đã tồn tại — đã mở sẵn để bạn gộp thêm từ vào chung chủ đề này (không tạo trùng).`,
      );
      return;
    }

    onUpdateVocabSets(ensured.vocabSets, { syncedSetIds: [ensured.setId] });
    setSelectedSetId(ensured.setId);
    setManualTopicName(ensured.topicName);
    setExcelSharedTopic(ensured.topicName);
    setQuickTopicName('');
    setCreateTopicOpen(false);
    sfx.complete();
    setNotice(
      `Đã tạo chủ đề từ vựng mới “${ensured.topicName}”. Tất cả từ nhập vào đây sẽ được gom riêng trong chủ đề này.`,
    );
  };

  const toggleMergeCheck = (set: VocabSet) => {
    setCheckedMergeIds((prev) => {
      const next = prev.includes(set.id)
        ? prev.filter((id) => id !== set.id)
        : [...prev, set.id];
      if (next.length >= 2 && !mergeTargetName.trim()) {
        const first = state.vocabSets.find((s) => s.id === next[0]);
        if (first) setMergeTargetName(first.title);
      }
      if (next.length < 2) {
        setMergeTargetName('');
      }
      return next;
    });
  };

  const handleMergeCheckedTopics = (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = mergeTargetName.trim();
    if (checkedMergeIds.length < 2 || !targetName) return;

    const prevIds = new Set(state.vocabSets.map((s) => s.id));
    const result = mergeVocabSetsIntoTopic(state.vocabSets, checkedMergeIds, targetName);
    if (!result.mergedSetId) return;

    const nextIds = new Set(result.vocabSets.map((s) => s.id));
    const deletedSetIds = Array.from(prevIds).filter((id) => !nextIds.has(id));

    onUpdateVocabSets(result.vocabSets, {
      syncedSetIds: [result.mergedSetId],
      deletedSetIds,
    });

    setSelectedSetId(result.mergedSetId);
    setManualTopicName(result.mergedTopicName);
    setExcelSharedTopic(result.mergedTopicName);
    setCheckedMergeIds([]);
    setMergeTargetName('');
    sfx.complete();
    setNotice(
      `Đã gộp ${result.mergedCount} chủ đề thành 1 chủ đề chung “${result.mergedTopicName}” (${result.totalWords} từ` +
        (result.removedDuplicates > 0 ? `, tự động lọc ${result.removedDuplicates} từ trùng).` : ').'),
    );
  };

  const handleSaveRenameTopic = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTopicId) return;
    const clean = renameDraft.trim();
    if (!clean) return;

    const prevIds = new Set(state.vocabSets.map((s) => s.id));
    const res = renameVocabSetTopic(state.vocabSets, editingTopicId, clean);
    const nextIds = new Set(res.vocabSets.map((s) => s.id));
    const deletedSetIds = Array.from(prevIds).filter((id) => !nextIds.has(id));

    onUpdateVocabSets(res.vocabSets, {
      syncedSetIds: [res.targetSetId],
      deletedSetIds,
    });
    setSelectedSetId(res.targetSetId);
    setManualTopicName(clean);
    setExcelSharedTopic(clean);
    setEditingTopicId(null);
    setRenameDraft('');
    sfx.complete();
    setNotice(
      res.mergedIntoExisting
        ? `Tên trùng với chủ đề đã có nên hệ thống đã tự động gộp chung vào “${clean}” (${res.totalWords} từ).`
        : `Đã đổi tên chủ đề thành “${clean}”.`,
    );
  };

  const handleConfirmDeleteSet = () => {
    if (!pendingDeleteSet) return;
    const deletedTitle = pendingDeleteSet.title;
    const deletedId = pendingDeleteSet.id;
    const deletedWords = pendingDeleteSet.words.length;
    const nextFallback = state.vocabSets.find((s) => s.id !== deletedId);
    onDeleteVocabSet(deletedId);
    setCheckedMergeIds((prev) => prev.filter((id) => id !== deletedId));
    if (selectedSetId === deletedId) {
      setSelectedSetId(nextFallback?.id || '');
      setManualTopicName(nextFallback?.title || '');
      setExcelSharedTopic(nextFallback?.title || '');
    }
    setPendingDeleteSetId(null);
    setPendingClearWordsSetId(null);
    sfx.pop();
    setNotice(`Đã xóa chủ đề “${deletedTitle}” cùng ${deletedWords} từ vựng bên trong.`);
  };

  const handleConfirmBulkDeleteTopics = () => {
    const targetIds =
      pendingBulkDeleteMode === 'all'
        ? state.vocabSets.map((s) => s.id)
        : checkedMergeIds;
    if (!targetIds.length) {
      setPendingBulkDeleteMode(null);
      return;
    }

    const res = removeVocabSetsByIds(state.vocabSets, targetIds);
    onUpdateVocabSets(res.vocabSets, { deletedSetIds: targetIds });

    const nextFirst = res.vocabSets[0] || null;
    if (!res.vocabSets.some((s) => s.id === selectedSetId)) {
      setSelectedSetId(nextFirst?.id || '');
      setManualTopicName(nextFirst?.title || '');
      setExcelSharedTopic(nextFirst?.title || '');
    }
    setCheckedMergeIds([]);
    setCheckedWordIds([]);
    setMergeTargetName('');
    setPendingBulkDeleteMode(null);
    setPendingDeleteSetId(null);
    setPendingClearWordsSetId(null);
    sfx.pop();
    setNotice(
      `Đã xóa ${res.removedSets.length} chủ đề cùng toàn bộ ${res.removedWordsCount} từ vựng bên trong.`,
    );
  };

  const handleConfirmClearTopicWords = () => {
    if (!pendingClearWordsSetId) return;
    const res = clearVocabWordsInSet(state.vocabSets, pendingClearWordsSetId);
    onUpdateVocabSets(res.vocabSets, { syncedSetIds: [pendingClearWordsSetId] });
    setCheckedWordIds([]);
    setPendingClearWordsSetId(null);
    sfx.pop();
    setNotice(
      `Đã xóa toàn bộ ${res.clearedCount} từ trong chủ đề “${res.topicName}” (giữ nguyên tên chủ đề).`,
    );
  };

  const handleDeleteCheckedWords = () => {
    if (!activeSet || checkedWordIds.length === 0) return;
    const res = removeVocabWordsByIds(state.vocabSets, activeSet.id, checkedWordIds);
    if (res.removedCount === 0) return;
    onUpdateVocabSets(res.vocabSets, { syncedSetIds: [activeSet.id] });
    setCheckedWordIds([]);
    sfx.pop();
    setNotice(`Đã xóa ${res.removedCount} từ đã chọn khỏi chủ đề “${activeSet.title}”.`);
  };

  const toggleWordCheck = (wordId: string) => {
    setCheckedWordIds((prev) =>
      prev.includes(wordId) ? prev.filter((id) => id !== wordId) : [...prev, wordId],
    );
  };

  const handleStartEditWord = (w: VocabWord) => {
    setEditingWordId(w.id);
    setEditWordDraft({
      word: w.word,
      ipa: w.ipa,
      meaning: w.meaning,
      example: w.example,
      tip: w.tip || '',
    });
    setEditWordError('');
    sfx.pop();
  };

  const handleCancelEditWord = () => {
    setEditingWordId(null);
    setEditWordError('');
  };

  const handleSaveEditWord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSet || !editingWordId) return;
    setEditWordError('');

    const cleanWord = editWordDraft.word.trim();
    const cleanMeaning = editWordDraft.meaning.trim();
    if (!cleanWord || !cleanMeaning) {
      setEditWordError('Vui lòng nhập đầy đủ Từ tiếng Anh và Nghĩa tiếng Việt.');
      return;
    }

    const res = updateVocabWordInSet(state.vocabSets, activeSet.id, editingWordId, editWordDraft);
    if (res.duplicateWord) {
      setEditWordError(`Từ “${cleanWord}” đã tồn tại trong chủ đề “${activeSet.title}”.`);
      return;
    }
    if (!res.updated) return;

    onUpdateVocabSets(res.vocabSets, { syncedSetIds: [activeSet.id] });
    setEditingWordId(null);
    setEditWordError('');
    sfx.correct();
    setNotice(`Đã cập nhật từ “${res.updatedWord?.word || cleanWord}” trong chủ đề “${activeSet.title}”.`);
  };

  const handleMoveWord = (fromSetId: string, wordId: string, wordLabel: string, targetTopicName: string) => {
    if (!targetTopicName.trim()) return;
    const res = moveVocabWordToTopic(state.vocabSets, fromSetId, wordId, targetTopicName);
    if (res.duplicateInTarget) {
      setManualError(`Từ “${wordLabel}” đã tồn tại trong chủ đề “${res.targetTopicName}”.`);
      return;
    }
    if (!res.moved) return;
    onUpdateVocabSets(res.vocabSets, {
      syncedSetIds: [fromSetId, res.targetSetId],
    });
    sfx.pop();
    setNotice(`Đã chuyển từ “${wordLabel}” sang chủ đề “${res.targetTopicName}”.`);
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

        // If the uploaded sheet explicitly has multiple distinct Chủ đề values, hint the user
        const distinctSheetTopics = new Set(
          defaultSheet.parsed.rows.map((r) => foldVietnamese(r.setTitle)).filter(Boolean),
        );
        if (distinctSheetTopics.size > 1) {
          setImportMode('by_column');
        } else if (distinctSheetTopics.size === 1) {
          const singleName = defaultSheet.parsed.rows.find((r) => r.setTitle.trim())?.setTitle.trim();
          if (singleName) setExcelSharedTopic(singleName);
        }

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

    const sharedName = excelSharedTopic.trim();
    if (importMode === 'single_topic' && !sharedName) {
      setImportError('Vui lòng nhập tên chủ đề chung để gộp toàn bộ từ vựng vào 1 chủ đề.');
      return;
    }

    const res = importVocabRowsGroupedByTopic(state.vocabSets, parsedImport.rows, {
      mode: importMode,
      sharedTopicName: sharedName || activeSet?.title || 'Chủ đề chung',
    });

    if (res.totalAdded === 0) {
      setImportError('Tất cả các từ trong file đã tồn tại trong chủ đề tương ứng rồi.');
      return;
    }

    onUpdateVocabSets(res.vocabSets, {
      syncedSetIds: res.summary.map((s) => s.setId),
    });

    if (res.primarySetId) {
      setSelectedSetId(res.primarySetId);
      const primary = res.vocabSets.find((s) => s.id === res.primarySetId);
      if (primary) {
        setManualTopicName(primary.title);
        setExcelSharedTopic(primary.title);
      }
    }

    setRawImportText('');
    setExcelFileName('');
    setExcelSheets([]);
    setActiveSheetName('');
    sfx.complete();

    const summaryText = res.summary
      .filter((s) => s.added > 0)
      .map((s) => `“${s.topicName}” (+${s.added} từ)`)
      .join(', ');
    setNotice(
      `Đã nhập & gộp ${res.totalAdded} từ vào ${res.summary.length === 1 ? '1 chủ đề chung' : `${res.summary.length} chủ đề riêng biệt`}: ${summaryText}` +
        (res.totalSkipped > 0 ? ` (bỏ qua ${res.totalSkipped} từ trùng).` : '!'),
    );
  };

  const handleAddWord = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');

    const cleanTopic = manualTopicName.trim();
    const cleanWord = wordText.trim();
    const cleanMeaning = meaning.trim();

    if (!cleanTopic) {
      setManualError('Vui lòng nhập hoặc chọn Tên chủ đề để từ không bị lẫn sang chủ đề khác.');
      return;
    }
    if (!cleanWord || !cleanMeaning) {
      setManualError('Vui lòng nhập đầy đủ Từ tiếng Anh và Nghĩa tiếng Việt.');
      return;
    }

    const result = upsertVocabWordByTopic(state.vocabSets, cleanTopic, {
      word: cleanWord,
      ipa: ipa.trim(),
      meaning: cleanMeaning,
      example: example.trim(),
      tip: tip.trim(),
    });

    if (result.duplicateWord) {
      setManualError(`Từ “${cleanWord}” đã có trong chủ đề “${result.targetTopicName}”.`);
      return;
    }

    onUpdateVocabSets(result.vocabSets, { syncedSetIds: [result.targetSetId] });
    setSelectedSetId(result.targetSetId);
    setManualTopicName(result.targetTopicName);
    setExcelSharedTopic(result.targetTopicName);
    setWordText('');
    setIpa('');
    setMeaning('');
    setExample('');
    setTip('');
    sfx.correct();
    setNotice(
      result.createdNewTopic
        ? `Đã tạo chủ đề mới “${result.targetTopicName}” và thêm từ “${cleanWord}” vào riêng chủ đề này!`
        : `Đã gộp từ “${cleanWord}” vào chủ đề chung “${result.targetTopicName}”!`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Phân chia theo Chủ đề · Đồng bộ tức thì tới Sổ từ & Bản đồ học
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              Quản Trị Từ Vựng Theo Chủ Đề ({state.vocabSets.length} chủ đề)
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Nhập tên chủ đề để gom các từ vào cùng 1 chủ đề chung, tách biệt hoàn toàn với các chủ đề khác.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setAdminTab('manual')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                adminTab === 'manual'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              Nhập từng từ thủ công
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('excel')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                adminTab === 'excel'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Nhập hàng loạt bằng Excel
            </button>
          </div>
        </div>

        {/* Topic Directory + Quick Create + Merge Checkbox Selection + Delete */}
        <div className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Danh sách Chủ đề từ vựng ({state.vocabSets.length})
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Bấm vào tên chủ đề để xem từ bên trong, hoặc tích chọn chủ đề để xóa hàng loạt hay gộp thành 1 chủ đề chung.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {state.vocabSets.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (checkedMergeIds.length === state.vocabSets.length) {
                        setCheckedMergeIds([]);
                        setMergeTargetName('');
                      } else {
                        setCheckedMergeIds(state.vocabSets.map((s) => s.id));
                        if (!mergeTargetName.trim() && state.vocabSets[0]) {
                          setMergeTargetName(state.vocabSets[0].title);
                        }
                      }
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {checkedMergeIds.length === state.vocabSets.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDeleteSetId(null);
                      setPendingBulkDeleteMode('all');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa tất cả chủ đề
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setCreateTopicOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                {createTopicOpen ? 'Đóng' : 'Tạo chủ đề mới'}
              </button>
            </div>
          </div>

          {createTopicOpen && (
            <form
              onSubmit={handleQuickCreateTopic}
              className="mt-3 flex flex-col gap-2.5 rounded-xl border border-blue-200 bg-white p-3.5 sm:flex-row dark:border-blue-900/60 dark:bg-slate-900"
            >
              <input
                type="text"
                required
                aria-label="Tên chủ đề từ vựng mới"
                value={quickTopicName}
                onChange={(e) => setQuickTopicName(e.target.value)}
                placeholder="Nhập tên chủ đề (vd: Unit 3: Environment) *"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                Tạo / Mở chủ đề
              </button>
            </form>
          )}

          {state.vocabSets.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Chưa có chủ đề từ vựng nào. Hãy nhập tên chủ đề trực tiếp ở khung bên dưới hoặc bấm <strong>Tạo chủ đề mới</strong>.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {state.vocabSets.map((set) => {
                const isSelected = set.id === activeSet?.id;
                const isChecked = checkedMergeIds.includes(set.id);
                return (
                  <div
                    key={set.id}
                    className={`inline-flex items-center overflow-hidden rounded-xl border transition ${
                      isChecked
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-200'
                        : isSelected
                          ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <label
                      className="flex cursor-pointer items-center border-r border-slate-200/80 px-2.5 py-2 dark:border-slate-700"
                      title={`Tích chọn chủ đề "${set.title}" để xóa hoặc gộp`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Chọn chủ đề ${set.title}`}
                        checked={isChecked}
                        onChange={() => toggleMergeCheck(set)}
                        className="h-3.5 w-3.5 rounded accent-emerald-600"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => selectTopic(set)}
                      className="px-3 py-2 text-xs font-bold"
                    >
                      {set.title}{' '}
                      <span className="font-mono-num opacity-80">({set.words.length} từ)</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa chủ đề ${set.title}`}
                      title={`Xóa chủ đề ${set.title} và toàn bộ từ bên trong`}
                      onClick={() => {
                        setPendingBulkDeleteMode(null);
                        setPendingDeleteSetId(set.id);
                      }}
                      className="border-l border-slate-200/80 px-2.5 py-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Action Bar for 1+ Checked Topics: Delete Selected Topics & Words (+ Merge when 2+) */}
          {checkedSets.length >= 1 && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                  <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Đã chọn {checkedSets.length} chủ đề (
                    {checkedSets.reduce((sum, s) => sum + s.words.length, 0)} từ):
                  </span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {checkedSets.map((s) => s.title).join(' + ')}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDeleteSetId(null);
                      setPendingBulkDeleteMode('selected');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa chủ đề & từ đã chọn ({checkedSets.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckedMergeIds([]);
                      setMergeTargetName('');
                      setPendingBulkDeleteMode(null);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>

              {checkedSets.length >= 2 && (
                <form onSubmit={handleMergeCheckedTopics} className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    required
                    aria-label="Tên chủ đề chung sau khi gộp"
                    value={mergeTargetName}
                    onChange={(e) => setMergeTargetName(e.target.value)}
                    placeholder="Nhập tên chủ đề chung sau khi gộp (vd: Ôn tập Học kỳ 1) *"
                    className="flex-1 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-hidden dark:border-emerald-800 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                  >
                    <Layers className="h-4 w-4" />
                    Gộp thành 1 chủ đề chung
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Inline Delete Single Topic Confirmation */}
          {pendingDeleteSet && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs dark:border-rose-900/60 dark:bg-rose-950/30">
              <p className="font-semibold text-rose-800 dark:text-rose-200">
                Xóa chủ đề <strong>“{pendingDeleteSet.title}”</strong> cùng toàn bộ{' '}
                <strong className="font-mono-num">{pendingDeleteSet.words.length}</strong> từ vựng bên trong?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmDeleteSet}
                  className="rounded-lg bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-700"
                >
                  Xác nhận xóa chủ đề
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteSetId(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {/* Inline Delete Selected / All Topics Confirmation */}
          {pendingBulkDeleteMode && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs dark:border-rose-900/70 dark:bg-rose-950/40">
              <p className="font-semibold text-rose-800 dark:text-rose-200">
                {pendingBulkDeleteMode === 'all' ? (
                  <>
                    Xóa <strong>TOÀN BỘ {state.vocabSets.length} chủ đề</strong> hiện có cùng{' '}
                    <strong className="font-mono-num">
                      {state.vocabSets.reduce((sum, s) => sum + s.words.length, 0)}
                    </strong>{' '}
                    từ vựng bên trong?
                  </>
                ) : (
                  <>
                    Xóa <strong>{checkedSets.length} chủ đề đã chọn</strong> cùng toàn bộ{' '}
                    <strong className="font-mono-num">
                      {checkedSets.reduce((sum, s) => sum + s.words.length, 0)}
                    </strong>{' '}
                    từ vựng bên trong?
                  </>
                )}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmBulkDeleteTopics}
                  className="rounded-lg bg-rose-600 px-3.5 py-1.5 font-bold text-white hover:bg-rose-700"
                >
                  {pendingBulkDeleteMode === 'all'
                    ? 'Xác nhận xóa toàn bộ'
                    : `Xác nhận xóa ${checkedSets.length} chủ đề`}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingBulkDeleteMode(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}
        </div>

        {/* MODE 1: MANUAL SINGLE WORD ENTRY */}
        {adminTab === 'manual' ? (
          <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Nhập thủ công từng từ vào Chủ đề chung
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nhập hoặc chọn đúng tên chủ đề trước khi thêm từ. Các từ có cùng tên chủ đề sẽ tự động gom chung vào 1 chủ đề duy nhất.
              </p>
            </div>

            <form onSubmit={handleAddWord} className="mt-4 space-y-4">
              {/* Dedicated Topic Picker & Name Input */}
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/20">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-7">
                    <label
                      htmlFor="manual-topic-name"
                      className="block text-xs font-extrabold text-blue-900 dark:text-blue-200"
                    >
                      Tên chủ đề gộp từ *
                    </label>
                    <input
                      id="manual-topic-name"
                      type="text"
                      required
                      list="vocab-topic-suggestions"
                      value={manualTopicName}
                      onChange={(e) => {
                        setManualTopicName(e.target.value);
                        setManualError('');
                      }}
                      placeholder="Nhập tên chủ đề (vd: Unit 3: Environment)..."
                      className="mt-1 w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-blue-800 dark:bg-slate-900 dark:text-white"
                    />
                    <datalist id="vocab-topic-suggestions">
                      {state.vocabSets.map((s) => (
                        <option key={s.id} value={s.title} />
                      ))}
                    </datalist>
                  </div>

                  {state.vocabSets.length > 0 && (
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="manual-existing-topic-select"
                        className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                      >
                        Hoặc chọn nhanh chủ đề có sẵn
                      </label>
                      <select
                        id="manual-existing-topic-select"
                        value={manualMatchedTopic?.id || ''}
                        onChange={(e) => {
                          const found = state.vocabSets.find((s) => s.id === e.target.value);
                          if (found) selectTopic(found);
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      >
                        <option value="">-- Tạo chủ đề mới theo tên bên trái --</option>
                        {state.vocabSets.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title} ({s.words.length} từ)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {manualTopicName.trim() && (
                  <p className="mt-2 text-xs font-semibold">
                    {manualMatchedTopic ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✓ Trùng tên chủ đề có sẵn → Từ mới sẽ gộp chung vào chủ đề “{manualMatchedTopic.title}” ({manualMatchedTopic.words.length} từ), không lẫn sang chủ đề khác.
                      </span>
                    ) : (
                      <span className="text-blue-700 dark:text-blue-300">
                        + Sẽ tạo chủ đề mới “{manualTopicName.trim()}” và lưu riêng từ này vào chủ đề đó.
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="manual-word-input"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    Từ tiếng Anh *
                  </label>
                  <input
                    id="manual-word-input"
                    type="text"
                    required
                    value={wordText}
                    onChange={(e) => {
                      setWordText(e.target.value);
                      setManualError('');
                    }}
                    placeholder="vd: sustainable"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="manual-ipa-input"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    Phiên âm IPA
                  </label>
                  <input
                    id="manual-ipa-input"
                    type="text"
                    value={ipa}
                    onChange={(e) => setIpa(e.target.value)}
                    placeholder="vd: /səˈsteɪ.nə.bəl/"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono-num text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="manual-meaning-input"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    Nghĩa tiếng Việt *
                  </label>
                  <input
                    id="manual-meaning-input"
                    type="text"
                    required
                    value={meaning}
                    onChange={(e) => {
                      setMeaning(e.target.value);
                      setManualError('');
                    }}
                    placeholder="vd: bền vững, thân thiện môi trường"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label
                    htmlFor="manual-example-input"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    Câu ví dụ tiếng Anh
                  </label>
                  <input
                    id="manual-example-input"
                    type="text"
                    value={example}
                    onChange={(e) => setExample(e.target.value)}
                    placeholder="vd: Solar energy is a sustainable source of power."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="manual-tip-input"
                    className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    Ghi chú / Loại từ
                  </label>
                  <input
                    id="manual-tip-input"
                    type="text"
                    value={tip}
                    onChange={(e) => setTip(e.target.value)}
                    placeholder="vd: Tính từ (adj) · mẹo nhớ..."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-end lg:col-span-1">
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" />
                    Thêm từ
                  </button>
                </div>
              </div>
            </form>

            {manualError && (
              <p className="mt-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                {manualError}
              </p>
            )}
          </div>
        ) : (
          /* MODE 2: EXCEL IMPORT + TEMPLATE WITH CHỦ ĐỀ COLUMN */
          <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Nhập từ vựng theo Chủ đề bằng file Excel (.xlsx, .xls)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    File mẫu đã có sẵn cột <strong>Chủ đề</strong>. Bạn có thể gộp hết vào 1 chủ đề chung hoặc tự động tách & gộp đúng theo từng chủ đề trong file.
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
                  Điền 4 từ mẫu (có Chủ đề)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerExcelDownload('mau-tu-vung-theo-chu-de.xlsx', buildSampleVocabExcelBytes())
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Tải file Excel mẫu (.xlsx)
                </button>
              </div>
            </div>

            {/* File upload + Topic Grouping Mode */}
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  1. Chọn file Excel (.xlsx, .xls) hoặc CSV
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
                  2. Cách phân loại & gộp chủ đề khi nhập
                </label>
                <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setImportMode('single_topic')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      importMode === 'single_topic'
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Gộp tất cả vào 1 chủ đề chung
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('by_column')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      importMode === 'by_column'
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Tự động tách & gộp theo cột “Chủ đề”
                  </button>
                </div>
              </div>
            </div>

            {/* Shared / Fallback Topic Input */}
            <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-7">
                  <label
                    htmlFor="excel-shared-topic"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    {importMode === 'single_topic'
                      ? 'Tên chủ đề chung để gộp toàn bộ từ *'
                      : 'Chủ đề mặc định (dùng cho các dòng bỏ trống cột Chủ đề)'}
                  </label>
                  <input
                    id="excel-shared-topic"
                    type="text"
                    list="vocab-topic-suggestions"
                    value={excelSharedTopic}
                    onChange={(e) => setExcelSharedTopic(e.target.value)}
                    placeholder="vd: Unit 3: Environment"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                {state.vocabSets.length > 0 && (
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="excel-existing-topic-select"
                      className="block text-xs font-bold text-slate-600 dark:text-slate-300"
                    >
                      Chọn nhanh chủ đề có sẵn
                    </label>
                    <select
                      id="excel-existing-topic-select"
                      value={excelMatchedTopic?.id || ''}
                      onChange={(e) => {
                        const found = state.vocabSets.find((s) => s.id === e.target.value);
                        if (found) setExcelSharedTopic(found.title);
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      <option value="">-- Tạo chủ đề mới --</option>
                      {state.vocabSets.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.words.length} từ)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              {importMode === 'single_topic' && excelSharedTopic.trim() && (
                <p className="mt-2 text-xs font-semibold">
                  {excelMatchedTopic ? (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      ✓ Toàn bộ từ trong file sẽ gộp chung vào chủ đề có sẵn “{excelMatchedTopic.title}”.
                    </span>
                  ) : (
                    <span className="text-blue-700 dark:text-blue-300">
                      + Sẽ tạo 1 chủ đề mới “{excelSharedTopic.trim()}” chứa toàn bộ các từ trong file này.
                    </span>
                  )}
                </p>
              )}
            </div>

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

            {/* Preview Table with Chủ đề Column */}
            {parsedImport.rows.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Xem trước {parsedImport.rows.length} từ vựng sẽ nhập
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {importMode === 'single_topic'
                        ? `Tất cả ${parsedImport.rows.length} từ sẽ gộp vào 1 chủ đề chung: “${excelSharedTopic.trim() || 'Chưa nhập tên chủ đề'}”.`
                        : `Tự động chia vào ${columnTopicBreakdown.length} chủ đề riêng biệt: ${columnTopicBreakdown
                            .map((g) => `${g.name} (${g.count} từ)`)
                            .join(' · ')}.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmExcelImport}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" />
                    {importMode === 'single_topic'
                      ? `Gộp ${parsedImport.rows.length} từ vào 1 chủ đề`
                      : `Nhập & tách theo ${columnTopicBreakdown.length} chủ đề`}
                  </button>
                </div>

                <div className="mt-3 max-h-60 overflow-auto rounded-lg border border-slate-100 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                        <th className="px-3 py-2">Chủ đề đích</th>
                        <th className="px-3 py-2">Từ tiếng Anh</th>
                        <th className="px-3 py-2">Phiên âm IPA</th>
                        <th className="px-3 py-2">Nghĩa tiếng Việt</th>
                        <th className="px-3 py-2">Câu ví dụ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedImport.rows.slice(0, 40).map((row) => {
                        const resolvedTopic =
                          importMode === 'single_topic'
                            ? excelSharedTopic.trim() || 'Chưa đặt tên'
                            : row.setTitle.trim() || excelSharedTopic.trim() || activeSet?.title || 'Chủ đề chung';
                        return (
                          <tr key={`${row.line}-${row.word}`}>
                            <td className="px-3 py-2 font-bold text-emerald-700 dark:text-emerald-400">
                              {resolvedTopic}
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{row.word}</td>
                            <td className="px-3 py-2 font-mono-num text-blue-600 dark:text-blue-400">{row.ipa}</td>
                            <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{row.meaning}</td>
                            <td className="px-3 py-2 text-slate-500 dark:text-slate-400">{row.example}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importError && (
              <p className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">{importError}</p>
            )}
          </div>
        )}

        {notice && (
          <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </p>
        )}
      </div>

      {/* Words belonging strictly to the Active Topic */}
      {activeSet && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#161B22]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {editingTopicId === activeSet.id ? (
                <form onSubmit={handleSaveRenameTopic} className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    required
                    aria-label="Đổi tên chủ đề từ vựng"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    className="w-full max-w-sm rounded-xl border border-blue-400 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-900 focus:bg-white focus:outline-hidden dark:border-blue-600 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Lưu tên
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingTopicId(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    Hủy
                  </button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Chủ đề: “{activeSet.title}” ({activeSet.words.length} từ)
                  </h2>
                  <button
                    type="button"
                    aria-label={`Đổi tên chủ đề ${activeSet.title}`}
                    onClick={() => {
                      setEditingTopicId(activeSet.id);
                      setRenameDraft(activeSet.title);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-3 w-3" />
                    Đổi tên
                  </button>
                </div>
              )}
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Chỉ hiển thị riêng các từ thuộc chủ đề này (không lẫn từ của các chủ đề khác).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerExcelDownload(
                    `chu-de-tu-vung-${activeSet.sortOrder}.xlsx`,
                    buildVocabSetExcelBytes(activeSet),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Xuất chủ đề ra Excel (.xlsx)
              </button>
              {activeSet.words.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPendingClearWordsSetId(activeSet.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Xóa toàn bộ từ trong chủ đề
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPendingBulkDeleteMode(null);
                  setPendingDeleteSetId(activeSet.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa chủ đề này
              </button>
            </div>
          </div>

          {/* Inline Clear All Words Inside Active Topic Confirmation */}
          {pendingClearWordsSetId === activeSet.id && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Xóa toàn bộ <strong className="font-mono-num">{activeSet.words.length}</strong> từ trong chủ đề{' '}
                <strong>“{activeSet.title}”</strong>? (Tên chủ đề vẫn được giữ lại)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmClearTopicWords}
                  className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-bold text-white hover:bg-amber-700"
                >
                  Xác nhận xóa hết từ
                </button>
                <button
                  type="button"
                  onClick={() => setPendingClearWordsSetId(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {activeSet.words.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Chủ đề này chưa có từ vựng nào. Hãy dùng khung <strong>Nhập từng từ thủ công</strong> hoặc <strong>Nhập hàng loạt bằng Excel</strong> ở trên để thêm từ.
            </div>
          ) : (
            <>
              {/* Multi-word select & delete toolbar inside the active topic */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2 dark:border-slate-800 dark:bg-slate-900/40">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả từ trong chủ đề"
                    checked={
                      activeSet.words.length > 0 && checkedWordIds.length === activeSet.words.length
                    }
                    onChange={() => {
                      if (checkedWordIds.length === activeSet.words.length) {
                        setCheckedWordIds([]);
                      } else {
                        setCheckedWordIds(activeSet.words.map((w) => w.id));
                      }
                    }}
                    className="h-3.5 w-3.5 rounded accent-rose-600"
                  />
                  <span>
                    Chọn tất cả từ ({checkedWordIds.length}/{activeSet.words.length})
                  </span>
                </label>

                {checkedWordIds.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteCheckedWords}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa {checkedWordIds.length} từ đã chọn
                    </button>
                    <button
                      type="button"
                      onClick={() => setCheckedWordIds([])}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {activeSet.words.map((w) => {
                  const isWordChecked = checkedWordIds.includes(w.id);
                  const isEditingWord = editingWordId === w.id;

                  if (isEditingWord) {
                    return (
                      <form
                        key={w.id}
                        onSubmit={handleSaveEditWord}
                        className="flex flex-col gap-2.5 rounded-xl border-2 border-blue-500 bg-blue-50/40 p-4 dark:border-blue-500 dark:bg-blue-950/25"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                            Chỉnh sửa từ vựng
                          </span>
                          <button
                            type="button"
                            aria-label="Hủy chỉnh sửa từ"
                            onClick={handleCancelEditWord}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-word-${w.id}`}
                            className="block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                          >
                            Từ tiếng Anh *
                          </label>
                          <input
                            id={`edit-word-${w.id}`}
                            type="text"
                            required
                            value={editWordDraft.word}
                            onChange={(e) => {
                              setEditWordDraft((d) => ({ ...d, word: e.target.value }));
                              setEditWordError('');
                            }}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-ipa-${w.id}`}
                            className="block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                          >
                            Phiên âm IPA
                          </label>
                          <input
                            id={`edit-ipa-${w.id}`}
                            type="text"
                            value={editWordDraft.ipa}
                            onChange={(e) =>
                              setEditWordDraft((d) => ({ ...d, ipa: e.target.value }))
                            }
                            placeholder="/.../"
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-meaning-${w.id}`}
                            className="block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                          >
                            Nghĩa tiếng Việt *
                          </label>
                          <input
                            id={`edit-meaning-${w.id}`}
                            type="text"
                            required
                            value={editWordDraft.meaning}
                            onChange={(e) => {
                              setEditWordDraft((d) => ({ ...d, meaning: e.target.value }));
                              setEditWordError('');
                            }}
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-example-${w.id}`}
                            className="block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                          >
                            Câu ví dụ tiếng Anh
                          </label>
                          <textarea
                            id={`edit-example-${w.id}`}
                            rows={2}
                            value={editWordDraft.example}
                            onChange={(e) =>
                              setEditWordDraft((d) => ({ ...d, example: e.target.value }))
                            }
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor={`edit-tip-${w.id}`}
                            className="block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                          >
                            Ghi chú / Loại từ
                          </label>
                          <input
                            id={`edit-tip-${w.id}`}
                            type="text"
                            value={editWordDraft.tip}
                            onChange={(e) =>
                              setEditWordDraft((d) => ({ ...d, tip: e.target.value }))
                            }
                            placeholder="vd: Tính từ (adj) · mẹo nhớ..."
                            className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                          />
                        </div>

                        {editWordError && (
                          <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            {editWordError}
                          </p>
                        )}

                        <div className="mt-1 flex items-center gap-2">
                          <button
                            type="submit"
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Lưu thay đổi
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelEditWord}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Hủy
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={w.id}
                      className={`flex flex-col justify-between gap-3 rounded-xl border p-4 transition ${
                        isWordChecked
                          ? 'border-rose-300 bg-rose-50/40 dark:border-rose-800 dark:bg-rose-950/20'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Chọn từ ${w.word} để xóa`}
                            checked={isWordChecked}
                            onChange={() => toggleWordCheck(w.id)}
                            className="mt-1 h-3.5 w-3.5 shrink-0 rounded accent-rose-600"
                          />
                          <div className="min-w-0">
                            <p className="text-base font-extrabold text-slate-900 dark:text-white">{w.word}</p>
                            <p className="font-mono-num text-xs text-blue-600 dark:text-blue-400">{w.ipa}</p>
                            <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">{w.meaning}</p>
                            <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{w.example}</p>
                            {w.tip && (
                              <p className="mt-1 line-clamp-1 text-[11px] font-medium text-blue-700/80 dark:text-blue-300/80">
                                Ghi chú: {w.tip}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1">
                          <button
                            type="button"
                            aria-label={`Nghe từ ${w.word}`}
                            title={`Nghe phát âm ${w.word}`}
                            onClick={() => speakEnglish(w.word)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                          >
                            <Volume2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Sửa từ ${w.word}`}
                            title={`Chỉnh sửa từ ${w.word}`}
                            onClick={() => handleStartEditWord(w)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/60 dark:hover:text-blue-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa từ ${w.word}`}
                            title={`Xóa từ ${w.word}`}
                            onClick={() => onDeleteVocabWord(activeSet.id, w.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {state.vocabSets.length > 1 && (
                        <div className="flex items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <select
                            aria-label={`Chuyển từ ${w.word} sang chủ đề khác`}
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) {
                                handleMoveWord(activeSet.id, w.id, w.word, e.target.value);
                                e.target.value = '';
                              }
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-blue-400 focus:outline-hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <option value="">Chuyển sang chủ đề khác...</option>
                            {state.vocabSets
                              .filter((s) => s.id !== activeSet.id)
                              .map((s) => (
                                <option key={s.id} value={s.title}>
                                  → {s.title}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
