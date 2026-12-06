(function () {
  const LEVEL_LABELS = {
    nb: 'Nhận biết',
    th: 'Thông hiểu',
    vd: 'Vận dụng',
    vdc: 'Vận dụng cao (HSG)',
  };

  function expandBlockList(blocks) {
    const sorted = blocks.slice().sort((a, b) => a.startQuestion - b.startQuestion);
    const list = [];
    sorted.forEach((b) => {
      const s = parseInt(b.startQuestion, 10) || 1;
      const e = parseInt(b.endQuestion, 10) || s;
      for (let q = s; q <= e; q++) {
        list.push({ questionNumber: q, type: b.type, points: b.pointsPerQuestion });
      }
    });
    return list;
  }

  /**
   * Đọc toàn bộ file entry bên trong tệp ZIP (.docx / .pptx / .xlsx) bằng thuần JS + DecompressionStream.
   * @param {File} file
   */
  async function readZipClientEntries(file) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const view = new DataView(buf.buffer);
    let eocdOffset = -1;
    const minOff = Math.max(0, buf.length - 65557);
    for (let i = buf.length - 22; i >= minOff; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) return null;

    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const decoder = new TextDecoder('utf-8');
    /** @type {Record<string, { method: number, compSize: number, lfhOffset: number }>} */
    const entries = {};
    let pos = cdOffset;
    const endCd = Math.min(buf.length, cdOffset + cdSize);

    while (pos + 46 <= endCd && view.getUint32(pos, true) === 0x02014b50) {
      const method = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const lfhOffset = view.getUint32(pos + 42, true);
      const name = decoder.decode(buf.subarray(pos + 46, pos + 46 + nameLen));
      entries[name] = { method, compSize, lfhOffset };
      pos += 46 + nameLen + extraLen + commentLen;
    }

    /** @param {string} entryName */
    async function readEntryText(entryName) {
      const ent = entries[entryName];
      if (!ent) return null;
      const off = ent.lfhOffset;
      if (off + 30 > buf.length || view.getUint32(off, true) !== 0x04034b50) return null;
      const lNameLen = view.getUint16(off + 26, true);
      const lExtraLen = view.getUint16(off + 28, true);
      const dataStart = off + 30 + lNameLen + lExtraLen;
      const compBytes = buf.subarray(dataStart, dataStart + ent.compSize);
      if (ent.method === 0) {
        return decoder.decode(compBytes);
      }
      if (ent.method === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([compBytes]).stream().pipeThrough(ds);
        const outBuf = await new Response(stream).arrayBuffer();
        return decoder.decode(outBuf);
      }
      return null;
    }

    return { entries, readEntryText };
  }

  /**
   * Giải nén nhẹ tệp ZIP (.docx / .pptx) trên trình duyệt để xem trước nội dung văn bản/slide.
   * @param {File} file
   * @param {string} ext
   * @returns {Promise<{ title: string, content: string }[]>}
   */
  async function extractZipSectionsClient(file, ext) {
    try {
      const zip = await readZipClientEntries(file);
      if (!zip) return [];

      /** @param {string} xml @param {string} pTag @param {string} tTag @param {string} sep */
      function parseXmlParagraphs(xml, pTag, tTag, sep) {
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        const ps = Array.from(doc.getElementsByTagName(pTag));
        const lines = [];
        ps.forEach((p) => {
          const ts = Array.from(p.getElementsByTagName(tTag));
          const joined = ts.map((t) => t.textContent || '').join('').trim();
          if (joined) lines.push(joined);
        });
        if (!lines.length) {
          return Array.from(doc.getElementsByTagName(tTag))
            .map((t) => t.textContent || '')
            .join(' ')
            .trim();
        }
        return lines.join(sep);
      }

      if (ext === 'docx') {
        const xml = await zip.readEntryText('word/document.xml');
        if (!xml) return [];
        const txt = parseXmlParagraphs(xml, 'w:p', 'w:t', '\n\n');
        return [{
          title: 'Nội dung tài liệu Word',
          content: txt || '(Tài liệu không chứa văn bản thuần — có thể gồm hình ảnh hoặc công thức.)',
        }];
      }

      if (ext === 'pptx') {
        const slideNames = Object.keys(zip.entries)
          .filter((n) => /^ppt\/slides\/slide\d+\.xml$/i.test(n))
          .sort((a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0));
        const sections = [];
        for (let i = 0; i < Math.min(slideNames.length, 60); i++) {
          const xml = await zip.readEntryText(slideNames[i]);
          const txt = xml ? parseXmlParagraphs(xml, 'a:p', 'a:t', '\n') : '';
          sections.push({
            title: 'Slide ' + (i + 1),
            content: txt || '(Slide này chủ yếu chứa hình ảnh hoặc biểu đồ.)',
          });
        }
        return sections;
      }
      return [];
    } catch {
      return [];
    }
  }

  /** @param {string} raw */
  function normMatrixStr(raw) {
    return String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  /** @param {string} raw */
  function parseLevelClient(raw) {
    const v = normMatrixStr(raw);
    if (!v) return null;
    if (v === 'vdc' || v === 'hsg' || v.includes('vận dụng cao') || v.includes('van dung cao') || v.includes('học sinh giỏi')) return 'vdc';
    if (v === 'vd' || v.includes('vận dụng') || v.includes('van dung')) return 'vd';
    if (v === 'th' || v.includes('thông hiểu') || v.includes('thong hieu')) return 'th';
    if (v === 'nb' || v.includes('nhận biết') || v.includes('nhan biet') || v === 'biết') return 'nb';
    return null;
  }

  /** @param {string} raw */
  function parseTypeClient(raw) {
    const v = normMatrixStr(raw);
    if (!v) return null;
    if (v.includes('tf4') || v.includes('đúng/sai') || v.includes('đúng sai') || v.includes('dung sai') || v.includes('true/false') || v.includes('4 ý') || v.includes('đ/s')) return 'tf4';
    if (v.includes('mcq') || v.includes('abcd') || v.includes('trắc nghiệm') || v.includes('trac nghiem') || v === 'tn') return 'mcq';
    return null;
  }

  /** @param {string} raw */
  function parsePosNumClient(raw) {
    const m = String(raw || '').trim().replace(',', '.').match(/^(\d+(?:\.\d+)?)$/);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  /** @param {string} line @param {string} delim */
  function parseCsvLineClient(line, delim) {
    const cells = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else { inQ = !inQ; }
      } else if (!inQ && ch === delim) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  /** @param {string[]} lines */
  function detectDelimClient(lines) {
    const sample = lines.slice(0, 8).join('\n');
    const cands = ['\t', '|', ';', ','];
    let best = ',';
    let bestCount = 0;
    cands.forEach((d) => {
      const cnt = sample.split(d).length - 1;
      if (cnt > bestCount) { bestCount = cnt; best = d; }
    });
    return best;
  }

  /** @param {File} file */
  async function extractGridFromAnyFileClient(file) {
    const name = file.name || '';
    const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
    if (ext === 'xlsx') {
      const zip = await readZipClientEntries(file);
      if (!zip) return { grids: [], lines: [], label: 'Excel (.xlsx)' };
      const sharedStrings = [];
      const sstXml = await zip.readEntryText('xl/sharedStrings.xml');
      if (sstXml) {
        const doc = new DOMParser().parseFromString(sstXml, 'application/xml');
        Array.from(doc.getElementsByTagName('si')).forEach((si) => {
          const txt = Array.from(si.getElementsByTagName('t')).map((t) => t.textContent || '').join('').trim();
          sharedStrings.push(txt);
        });
      }
      const sheetNames = Object.keys(zip.entries)
        .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(f))
        .sort((a, b) => (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0));
      if (!sheetNames.length) return { grids: [], lines: [], label: 'Excel (.xlsx)' };
      const sheetXml = await zip.readEntryText(sheetNames[0]);
      if (!sheetXml) return { grids: [], lines: [], label: 'Excel (.xlsx)' };
      const sDoc = new DOMParser().parseFromString(sheetXml, 'application/xml');
      const grid = [];
      Array.from(sDoc.getElementsByTagName('row')).forEach((rowEl) => {
        const cells = [];
        Array.from(rowEl.getElementsByTagName('c')).forEach((cEl) => {
          const ref = cEl.getAttribute('r') || '';
          let colIdx = cells.length;
          if (ref) {
            const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
            let idx = 0;
            for (let k = 0; k < letters.length; k++) idx = idx * 26 + (letters.charCodeAt(k) - 64);
            colIdx = Math.max(0, idx - 1);
          }
          const tAttr = cEl.getAttribute('t') || '';
          let val = '';
          if (tAttr === 'inlineStr') {
            val = Array.from(cEl.getElementsByTagName('t')).map((t) => t.textContent || '').join('');
          } else {
            const vEl = cEl.getElementsByTagName('v')[0];
            const rawV = vEl ? (vEl.textContent || '') : '';
            if (tAttr === 's') {
              const sIdx = parseInt(rawV, 10);
              val = Number.isFinite(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : rawV;
            } else {
              val = rawV;
            }
          }
          while (cells.length < colIdx) cells.push('');
          cells[colIdx] = val.trim();
        });
        if (cells.some(Boolean)) grid.push(cells);
      });
      return { grids: grid.length ? [grid] : [], lines: [], label: 'Excel (.xlsx)' };
    }

    if (ext === 'docx') {
      const zip = await readZipClientEntries(file);
      if (!zip) return { grids: [], lines: [], label: 'Word (.docx)' };
      const xml = await zip.readEntryText('word/document.xml');
      if (!xml) return { grids: [], lines: [], label: 'Word (.docx)' };
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const grids = [];
      Array.from(doc.getElementsByTagName('w:tbl')).forEach((tbl) => {
        const tRows = [];
        Array.from(tbl.getElementsByTagName('w:tr')).forEach((tr) => {
          const cells = [];
          Array.from(tr.getElementsByTagName('w:tc')).forEach((tc) => {
            const txt = Array.from(tc.getElementsByTagName('w:p'))
              .map((p) => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join('').trim())
              .filter(Boolean)
              .join(' ');
            cells.push(txt.trim());
          });
          if (cells.some(Boolean)) tRows.push(cells);
        });
        if (tRows.length) grids.push(tRows);
      });
      const lines = Array.from(doc.getElementsByTagName('w:p'))
        .map((p) => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join('').trim())
        .filter(Boolean);
      return { grids, lines, label: 'Word (.docx)' };
    }

    const rawText = await file.text();
    const lines = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
    const delim = detectDelimClient(lines);
    const grid = lines.map((l) => parseCsvLineClient(l, delim));
    return { grids: grid.length ? [grid] : [], lines, label: ext.toUpperCase() };
  }

  /** @param {string} topic */
  function isNoiseMatrixTopicClient(topic) {
    const v = normMatrixStr(topic);
    if (!v || v.length < 2 || /^\d+$/.test(v)) return true;
    return ['tổng', 'tong cong', 'tổng số', 'tỉ lệ', 'ty le', 'total', 'sum', 'stt', 'điểm', 'diem', 'ghi chú']
      .some((p) => v === p || v.startsWith(p + ' '));
  }

  /** @param {string[][]} grid */
  function interpretMatrixGridClient(grid) {
    const out = [];
    if (!grid.length) return out;

    let hdrIdx = -1;
    let topicCol = -1;
    let levelCol = -1;
    let typeCol = -1;
    let countCol = -1;
    let ptsCol = -1;
    /** @type {Record<string, number>} */
    const wideCols = {};

    for (let r = 0; r < Math.min(grid.length, 10); r++) {
      const row = grid[r].map(normMatrixStr);
      let score = 0;
      let lt = -1, ll = -1, ly = -1, lc = -1, lp = -1;
      /** @type {Record<string, number>} */
      const lw = {};
      row.forEach((cell, cIdx) => {
        if (!cell) return;
        if (lt === -1 && (cell.includes('chủ đề') || cell.includes('chu de') || cell.includes('nội dung') || cell.includes('noi dung') || cell.includes('kiến thức') || cell.includes('topic') || cell.includes('unit') || cell.includes('skill') || cell.includes('kỹ năng'))) { lt = cIdx; score += 2; }
        if (cell.includes('mức độ') || cell.includes('muc do') || cell === 'level') { ll = cIdx; score += 2; }
        if (cell.includes('loại') || cell.includes('loai') || cell.includes('dạng') || cell.includes('dang') || cell === 'type') { ly = cIdx; score += 1; }
        if (cell.includes('số câu') || cell.includes('so cau') || cell === 'count' || cell === 'sl') { lc = cIdx; score += 2; }
        if (cell.includes('điểm') || cell.includes('diem') || cell.includes('point')) { lp = cIdx; score += 1; }
        const lvl = parseLevelClient(cell);
        if (lvl && !cell.includes('mức độ') && lw[lvl] === undefined) { lw[lvl] = cIdx; score += 2; }
      });
      if (score >= 3) {
        hdrIdx = r; topicCol = lt; levelCol = ll; typeCol = ly; countCol = lc; ptsCol = lp;
        Object.assign(wideCols, lw);
        break;
      }
    }

    const start = hdrIdx >= 0 ? hdrIdx + 1 : 0;
    if (Object.keys(wideCols).length >= 2) {
      const tCol = topicCol >= 0 ? topicCol : (grid[start]?.[0]?.match(/^\d+$/) ? 1 : 0);
      for (let r = start; r < grid.length; r++) {
        const row = grid[r];
        const topic = (row[tCol] || row[tCol + 1] || '').trim();
        if (isNoiseMatrixTopicClient(topic)) continue;
        const rType = (typeCol >= 0 ? parseTypeClient(row[typeCol] || '') : null) || parseTypeClient(row.join(' ')) || 'mcq';
        const pts = (ptsCol >= 0 ? parsePosNumClient(row[ptsCol] || '') : null) || (rType === 'tf4' ? 1 : 0.25);
        ['nb', 'th', 'vd', 'vdc'].forEach((lvl) => {
          if (wideCols[lvl] === undefined) return;
          const cnt = parsePosNumClient(row[wideCols[lvl]] || '');
          if (cnt && cnt >= 1) {
            out.push({ id: 'imp_' + (out.length + 1), topic, level: lvl, type: rType, count: Math.min(50, Math.round(cnt)), pointsPerQuestion: pts });
          }
        });
      }
      if (out.length) return out;
    }

    for (let r = start; r < grid.length; r++) {
      const row = grid[r].map((c) => String(c || '').trim());
      if (row.every((c) => !c)) continue;
      let topic = topicCol >= 0 ? (row[topicCol] || '') : '';
      let level = levelCol >= 0 ? parseLevelClient(row[levelCol] || '') : null;
      let qType = typeCol >= 0 ? parseTypeClient(row[typeCol] || '') : null;
      let count = countCol >= 0 ? parsePosNumClient(row[countCol] || '') : null;
      let pts = ptsCol >= 0 ? parsePosNumClient(row[ptsCol] || '') : null;
      const nums = [];
      const texts = [];
      row.forEach((cell) => {
        if (!cell) return;
        if (!level) { const l = parseLevelClient(cell); if (l) { level = l; return; } }
        if (!qType) { const t = parseTypeClient(cell); if (t) { qType = t; return; } }
        const n = parsePosNumClient(cell);
        if (n !== null) { nums.push(n); return; }
        if (!/^\d+$/.test(cell)) texts.push(cell);
      });
      if (!topic && texts.length) topic = texts.sort((a, b) => b.length - a.length)[0];
      if (!topic || isNoiseMatrixTopicClient(topic)) continue;
      if (count === null && nums.length) {
        const filtered = nums.length >= 2 && Number.isInteger(nums[0]) && nums[0] === r - start + 1 ? nums.slice(1) : nums;
        count = filtered.find((n) => Number.isInteger(n) && n >= 1 && n <= 50) || filtered[0];
        if (pts === null) pts = filtered.find((n) => n !== count && n > 0 && n <= 20) || null;
      }
      if (!count || count < 1) continue;
      const finalType = qType || 'mcq';
      out.push({
        id: 'imp_' + (out.length + 1),
        topic,
        level: level || 'nb',
        type: finalType,
        count: Math.min(50, Math.round(count)),
        pointsPerQuestion: pts && pts <= 20 ? pts : (finalType === 'tf4' ? 1 : 0.25),
      });
    }
    return out;
  }

  /** @param {File} file */
  async function parseMatrixFileClient(file) {
    const data = await extractGridFromAnyFileClient(file);
    let rows = [];
    data.grids.forEach((g) => {
      rows = rows.concat(interpretMatrixGridClient(g));
    });
    return { rows, label: data.label };
  }

  /** Ảnh minh họa của câu hỏi lấy từ ngân hàng (nếu có). */
  function genQuestionImage(gq) {
    if (!gq || !gq.image || !/^[a-f0-9]{16,64}\.(jpg|png|webp|gif)$/.test(String(gq.image))) return null;
    const wrap = document.createElement('figure');
    wrap.className = 'gen-q-figure';
    const img = document.createElement('img');
    img.className = 'gen-q-img';
    img.loading = 'lazy';
    img.alt = 'Hình minh họa câu ' + (gq.questionNumber || '');
    img.src = 'api.php?action=image&file=' + encodeURIComponent(gq.image);
    wrap.appendChild(img);
    return wrap;
  }

  /**
   * Render danh sách câu hỏi tự động từ ma trận bằng DOM API an toàn.
   * @param {HTMLElement | null} container
   * @param {any[]} genList
   * @param {number} fontSize
   * @param {boolean} showMeta
   */
  function renderGeneratedQuestionCards(container, genList, fontSize, showMeta) {
    if (!container) return;
    container.innerHTML = '';
    genList.forEach((gq) => {
      const card = document.createElement('article');
      card.className = 'gen-q-card';

      const head = document.createElement('div');
      head.className = 'gen-q-head';
      const title = document.createElement('strong');
      title.style.color = 'var(--accent)';
      title.textContent = 'Câu ' + gq.questionNumber;
      head.appendChild(title);

      if (showMeta) {
        const meta = document.createElement('span');
        meta.className = 'muted mono';
        meta.textContent =
          (gq.topic || '') +
          ' · ' +
          (LEVEL_LABELS[gq.level] || gq.level || '') +
          ' · ' +
          (gq.pointsPerQuestion || 0) +
          ' điểm';
        head.appendChild(meta);
      }
      card.appendChild(head);

      const prompt = document.createElement('p');
      prompt.className = 'gen-q-prompt';
      prompt.style.fontSize = fontSize + 'px';
      prompt.textContent = gq.prompt || '';
      card.appendChild(prompt);
      const figEl = genQuestionImage(gq);
      if (figEl) card.appendChild(figEl);

      if (gq.type === 'mcq' && gq.options) {
        const grid = document.createElement('div');
        grid.className = 'gen-opts-grid';
        ['A', 'B', 'C', 'D'].forEach((ltr) => {
          const item = document.createElement('div');
          item.className = 'gen-opt-item';
          item.style.fontSize = Math.max(13, fontSize - 1) + 'px';
          const b = document.createElement('strong');
          b.className = 'mono';
          b.textContent = ltr + '. ';
          const sp = document.createElement('span');
          sp.textContent = gq.options[ltr] || '';
          item.appendChild(b);
          item.appendChild(sp);
          grid.appendChild(item);
        });
        card.appendChild(grid);
      } else if (gq.type === 'tf4' && gq.statements) {
        const list = document.createElement('div');
        list.className = 'gen-stmts-list';
        ['a', 'b', 'c', 'd'].forEach((sub) => {
          const item = document.createElement('div');
          item.className = 'gen-stmt-item';
          item.style.fontSize = Math.max(13, fontSize - 1) + 'px';
          const b = document.createElement('strong');
          b.className = 'mono';
          b.textContent = sub + ') ';
          const sp = document.createElement('span');
          sp.textContent = gq.statements[sub] || '';
          item.appendChild(b);
          item.appendChild(sp);
          list.appendChild(item);
        });
        card.appendChild(list);
      }

      container.appendChild(card);
    });
  }

  // ---- 1. TRÌNH SOẠN CẤU TRÚC CÂU HỎI, ĐÁP ÁN & XEM TRƯỚC CHO GIÁO VIÊN ----
  const editorForm = document.getElementById('assignment-editor-form');
  if (editorForm) {
    const blocksInput = /** @type {HTMLInputElement} */ (document.getElementById('blocks_json_input'));
    const keyInput = /** @type {HTMLInputElement} */ (document.getElementById('answer_key_input'));
    const blocksContainer = document.getElementById('blocks-container');
    const keyGrid = document.getElementById('answer-key-grid');
    const addMcqBtn = document.getElementById('add-mcq-block');
    const addTfBtn = document.getElementById('add-tf-block');
    const previewBtn = document.getElementById('preview-editor-btn');
    const previewBox = document.getElementById('editor-preview-box');
    const titleInput = /** @type {HTMLInputElement | null} */ (document.getElementById('editor-title-input'));
    const modeSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('editor-mode-select'));
    const durInput = /** @type {HTMLInputElement | null} */ (document.getElementById('editor-duration-input'));
    const filesInput = /** @type {HTMLInputElement | null} */ (document.getElementById('editor-files-input'));
    const selectedFilesEl = document.getElementById('editor-selected-files');

    const matrixInput = /** @type {HTMLInputElement | null} */ (document.getElementById('matrix_json_input'));
    const genInput = /** @type {HTMLInputElement | null} */ (document.getElementById('generated_questions_input'));

    const sourceTabFiles = document.getElementById('source-tab-files');
    const sourceTabMatrix = document.getElementById('source-tab-matrix');
    const sourcePanelFiles = document.getElementById('source-panel-files');
    const sourcePanelMatrix = document.getElementById('source-panel-matrix');
    const bankCountLabel = document.getElementById('bank-count-label');
    const loadPresetBtn = document.getElementById('load-preset-matrix-btn');
    const toggleBankBtn = document.getElementById('toggle-bank-btn');
    const bankDrawer = document.getElementById('bank-drawer');
    const addMatrixRowBtn = document.getElementById('add-matrix-row-btn');
    const matrixRowsContainer = document.getElementById('matrix-rows-container');
    const matrixSummaryLine = document.getElementById('matrix-summary-line');
    const generateMatrixBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('generate-matrix-btn'));
    const clearMatrixGenBtn = document.getElementById('clear-matrix-gen-btn');
    const genEditorEl = document.getElementById('generated-questions-editor');
    const topicsDatalist = document.getElementById('php-bank-topics');
    const bankItemsListEl = document.getElementById('bank-items-list');
    const bankTypeIn = /** @type {HTMLSelectElement | null} */ (document.getElementById('bank-type-in'));
    const bankMcqFields = document.getElementById('bank-mcq-fields');
    const bankTfFields = document.getElementById('bank-tf-fields');
    const saveBankQBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('save-bank-q-btn'));
    const matrixFileIn = /** @type {HTMLInputElement | null} */ (document.getElementById('matrix-file-upload-in'));
    const downloadMatrixSampleBtn = document.getElementById('download-matrix-sample-btn');
    const matrixUploadNoteEl = document.getElementById('matrix-upload-note');
    const targetClassCountIn = /** @type {HTMLInputElement | null} */ (document.getElementById('target-class-count-in'));
    const bankCapacityBanner = document.getElementById('bank-capacity-banner');
    const bankBulkFileIn = /** @type {HTMLInputElement | null} */ (document.getElementById('bank-bulk-file-in'));
    const bankBulkTextIn = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('bank-bulk-text-in'));
    const bankBulkSubmitBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('bank-bulk-submit-btn'));
    const bankBulkNoteEl = document.getElementById('bank-bulk-note');

    const DEFAULT_MATRIX = [
      { id: 'mr1', topic: 'Grammar & Tenses', level: 'nb', type: 'mcq', count: 4, pointsPerQuestion: 0.5 },
      { id: 'mr2', topic: 'Vocabulary & Collocations', level: 'th', type: 'mcq', count: 4, pointsPerQuestion: 0.5 },
      { id: 'mr3', topic: 'Communication & Everyday English', level: 'nb', type: 'mcq', count: 2, pointsPerQuestion: 0.5 },
      { id: 'mr4', topic: 'Sentence Transformation & Clauses', level: 'vd', type: 'mcq', count: 2, pointsPerQuestion: 0.5 },
      { id: 'mr5', topic: 'Reading Comprehension', level: 'vd', type: 'tf4', count: 2, pointsPerQuestion: 1 },
      { id: 'mr6', topic: 'Grammar & Tenses', level: 'th', type: 'tf4', count: 1, pointsPerQuestion: 1 },
    ];

    let blocks = JSON.parse(blocksInput.value || '[]');
    let answerKey = JSON.parse(keyInput.value || '{}');
    let matrixRows = DEFAULT_MATRIX.map((r) => Object.assign({}, r));
    /** @type {any[]} */
    let generatedQuestions = [];
    /** @type {any[]} */
    let bankQuestions = [];
    let matrixGenInfo = '';
    let matrixCode = '';
    const presetSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('preset-select'));
    const matrixCodeSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('matrix-code-select'));
    /** @type {{ name: string, url: string }[]} */
    let localImages = [];
    /** @type {{ name: string, ext: string, sections: { title: string, content: string }[] }[]} */
    let localDocs = [];
    let previewOpen = false;
    let pvQIdx = 0;
    let pvImgIdx = 0;
    let pvDocIdx = 0;
    let pvDocSecIdx = 0;

    function syncHiddenInputs() {
      blocksInput.value = JSON.stringify(blocks);
      keyInput.value = JSON.stringify(answerKey);
      if (matrixInput) matrixInput.value = JSON.stringify(generatedQuestions.length ? matrixRows : []);
      if (genInput) genInput.value = JSON.stringify(generatedQuestions);
    }

    function renderSelectedFileChips() {
      if (!selectedFilesEl) return;
      selectedFilesEl.innerHTML = '';
      localImages.forEach((img) => {
        const chip = document.createElement('span');
        chip.className = 'file-chip';
        chip.textContent = 'Ảnh: ' + img.name;
        selectedFilesEl.appendChild(chip);
      });
      localDocs.forEach((doc) => {
        const chip = document.createElement('span');
        chip.className = 'file-chip';
        chip.textContent = doc.ext.toUpperCase() + ': ' + doc.name;
        selectedFilesEl.appendChild(chip);
      });
    }

    if (filesInput) {
      filesInput.addEventListener('change', function () {
        localImages.forEach((item) => URL.revokeObjectURL(item.url));
        localImages = [];
        localDocs = [];
        const fileList = Array.from(filesInput.files || []);
        fileList.forEach((f) => {
          const dot = f.name.lastIndexOf('.');
          const ext = dot >= 0 ? f.name.slice(dot + 1).toLowerCase() : '';
          if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
            localImages.push({ name: f.name, url: URL.createObjectURL(f) });
          } else {
            const docItem = {
              name: f.name,
              ext: ext || 'file',
              sections: [{ title: f.name, content: 'Đang đọc nội dung xem trước...' }],
            };
            localDocs.push(docItem);
            if (ext === 'txt' || ext === 'md') {
              const reader = new FileReader();
              reader.onload = function () {
                const txt = typeof reader.result === 'string' ? reader.result.slice(0, 80000) : '';
                docItem.sections = [{ title: 'Nội dung văn bản', content: txt || '(Tệp văn bản trống)' }];
                if (previewOpen) renderEditorPreview();
              };
              reader.readAsText(f);
            } else if (ext === 'docx' || ext === 'pptx') {
              extractZipSectionsClient(f, ext).then((secs) => {
                if (secs.length) {
                  docItem.sections = secs;
                } else {
                  docItem.sections = [{
                    title: f.name,
                    content: 'Không trích xuất được nội dung trực tiếp trên trình duyệt; tệp vẫn sẽ được xử lý và cho phép tải về khi bạn nhấn "Phát hành bài tập".',
                  }];
                }
                if (previewOpen) renderEditorPreview();
              });
            } else {
              docItem.sections = [{
                title: f.name,
                content: 'Định dạng .' + ext + ' sẽ sẵn sàng để học viên tải tệp gốc khi bạn nhấn "Phát hành bài tập". Khuyến nghị dùng .docx hoặc .pptx để hiển thị trực tiếp ngay trên khung đề.',
              }];
            }
          }
        });
        pvImgIdx = 0;
        pvDocIdx = 0;
        pvDocSecIdx = 0;
        renderSelectedFileChips();
        if (previewOpen) renderEditorPreview();
      });
    }

    function renderEditorPreview() {
      if (!previewBox) return;
      if (!previewOpen) {
        previewBox.style.display = 'none';
        if (previewBtn) previewBtn.textContent = 'Xem trước đề bài';
        return;
      }
      previewBox.style.display = 'block';
      if (previewBtn) previewBtn.textContent = 'Đóng xem trước';

      const qs = expandBlockList(blocks);
      if (pvQIdx >= qs.length) pvQIdx = 0;
      const q = qs[pvQIdx];
      const modeText = modeSelect ? modeSelect.options[modeSelect.selectedIndex].text.split('(')[0].trim() : '';
      const durText = durInput ? durInput.value : '45';
      const titleText = (titleInput && titleInput.value.trim()) || 'Chưa nhập tiêu đề';

      previewBox.innerHTML = '';
      const head = document.createElement('div');
      head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);padding-bottom:10px;margin-bottom:14px;';
      const hLeft = document.createElement('div');
      const meta = document.createElement('div');
      meta.className = 'muted';
      meta.textContent = 'Xem trước đề bài · ' + modeText + ' · ' + durText + ' phút';
      const hTitle = document.createElement('h3');
      hTitle.style.margin = '4px 0 0';
      hTitle.textContent = titleText;
      hLeft.appendChild(meta);
      hLeft.appendChild(hTitle);
      head.appendChild(hLeft);
      previewBox.appendChild(head);

      const layout = document.createElement('div');
      layout.className = 'exam-layout';

      const leftCol = document.createElement('div');
      if (localImages.length > 0) {
        const tabs = document.createElement('div');
        tabs.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;';
        localImages.forEach((_, idx) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn-sm ' + (idx === pvImgIdx ? '' : 'btn-secondary');
          b.textContent = 'Trang ' + (idx + 1);
          b.addEventListener('click', function () {
            pvImgIdx = idx;
            renderEditorPreview();
          });
          tabs.appendChild(b);
        });
        leftCol.appendChild(tabs);

        const stage = document.createElement('div');
        stage.className = 'image-stage';
        if (localImages[pvImgIdx]) {
          const img = document.createElement('img');
          img.src = localImages[pvImgIdx].url;
          img.alt = 'Ảnh đề xem trước';
          stage.appendChild(img);
        }
        leftCol.appendChild(stage);
      }

      if (localDocs.length > 0) {
        const docWrap = document.createElement('div');
        docWrap.style.marginTop = localImages.length > 0 ? '12px' : '0';
        const dTabs = document.createElement('div');
        dTabs.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;';
        localDocs.forEach((doc, idx) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn-sm ' + (idx === pvDocIdx ? '' : 'btn-secondary');
          b.textContent = doc.name;
          b.addEventListener('click', function () {
            pvDocIdx = idx;
            pvDocSecIdx = 0;
            renderEditorPreview();
          });
          dTabs.appendChild(b);
        });
        docWrap.appendChild(dTabs);

        const curDoc = localDocs[pvDocIdx] || localDocs[0];
        const secs = curDoc.sections || [];
        if (pvDocSecIdx >= secs.length) pvDocSecIdx = 0;
        const curSec = secs[pvDocSecIdx] || { title: curDoc.name, content: '' };

        if (secs.length > 1) {
          const sTabs = document.createElement('div');
          sTabs.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;';
          secs.forEach((s, idx) => {
            const sb = document.createElement('button');
            sb.type = 'button';
            sb.className = 'btn btn-sm ' + (idx === pvDocSecIdx ? '' : 'btn-secondary');
            sb.textContent = s.title;
            sb.addEventListener('click', function () {
              pvDocSecIdx = idx;
              renderEditorPreview();
            });
            sTabs.appendChild(sb);
          });
          docWrap.appendChild(sTabs);
        }

        const dStage = document.createElement('div');
        dStage.className = 'doc-stage';
        const dPaper = document.createElement('div');
        dPaper.className = 'doc-paper';
        const dHead = document.createElement('div');
        dHead.className = 'doc-paper-head';
        const dName = document.createElement('strong');
        dName.textContent = curSec.title || curDoc.name;
        const dExt = document.createElement('span');
        dExt.className = 'muted mono';
        dExt.textContent = curDoc.ext.toUpperCase();
        dHead.appendChild(dName);
        dHead.appendChild(dExt);
        const dBody = document.createElement('div');
        dBody.className = 'doc-content';
        dBody.textContent = curSec.content || '';
        dPaper.appendChild(dHead);
        dPaper.appendChild(dBody);
        dStage.appendChild(dPaper);
        docWrap.appendChild(dStage);
        leftCol.appendChild(docWrap);
      }

      if (generatedQuestions.length > 0) {
        const genWrap = document.createElement('div');
        genWrap.style.marginTop = localImages.length > 0 || localDocs.length > 0 ? '12px' : '0';
        const gStage = document.createElement('div');
        gStage.className = 'doc-stage';
        const gList = document.createElement('div');
        gList.className = 'gen-q-list';
        renderGeneratedQuestionCards(gList, generatedQuestions, 14, true);
        gStage.appendChild(gList);
        genWrap.appendChild(gStage);
        leftCol.appendChild(genWrap);
      }

      if (localImages.length === 0 && localDocs.length === 0 && generatedQuestions.length === 0) {
        const stage = document.createElement('div');
        stage.className = 'image-stage';
        const empty = document.createElement('p');
        empty.className = 'muted';
        empty.textContent = 'Chọn tệp đề bài hoặc tạo đề từ ma trận ở mục 02 để xem trước tại đây.';
        stage.appendChild(empty);
        leftCol.appendChild(stage);
      }

      const rightCol = document.createElement('div');
      const qGrid = document.createElement('div');
      qGrid.className = 'q-grid';
      qGrid.style.marginBottom = '12px';
      qs.forEach((item, idx) => {
        const qb = document.createElement('button');
        qb.type = 'button';
        qb.className = 'q-btn mono' + (idx === pvQIdx ? ' active' : '');
        qb.textContent = String(item.questionNumber);
        qb.addEventListener('click', function () {
          pvQIdx = idx;
          renderEditorPreview();
        });
        qGrid.appendChild(qb);
      });
      rightCol.appendChild(qGrid);

      if (q) {
        const card = document.createElement('div');
        card.style.cssText = 'border:1px solid var(--border);background:var(--surface-2);border-radius:10px;padding:14px;';
        const qHead = document.createElement('div');
        qHead.style.cssText = 'display:flex;justify-content:space-between;margin-bottom:10px;';
        const qT = document.createElement('strong');
        qT.textContent = 'Câu ' + q.questionNumber;
        const qMeta = document.createElement('span');
        qMeta.className = 'muted mono';
        qMeta.textContent = (q.type === 'mcq' ? 'Trắc nghiệm ABCD' : 'Đúng/Sai 4 ý') + ' · ' + q.points + 'đ';
        qHead.appendChild(qT);
        qHead.appendChild(qMeta);
        card.appendChild(qHead);

        const kVal = answerKey[String(q.questionNumber)];
        if (q.type === 'mcq') {
          const g = document.createElement('div');
          g.className = 'mcq-grid';
          ['A', 'B', 'C', 'D'].forEach((opt) => {
            const cell = document.createElement('div');
            cell.className = 'choice-btn' + (kVal === opt ? ' selected' : '');
            cell.style.cssText = 'text-align:center;cursor:default;padding:10px;font-size:14px;';
            cell.textContent = opt + (kVal === opt ? ' (Đáp án)' : '');
            g.appendChild(cell);
          });
          card.appendChild(g);
        } else {
          ['a', 'b', 'c', 'd'].forEach((sub) => {
            const row = document.createElement('div');
            row.className = 'tf-row';
            const l = document.createElement('strong');
            l.className = 'mono';
            l.textContent = sub + ')';
            const r = document.createElement('span');
            const subV = kVal && typeof kVal === 'object' ? kVal[sub] : null;
            r.textContent = subV === true ? 'Đáp án: Đúng' : subV === false ? 'Đáp án: Sai' : 'Chưa đặt';
            r.style.color = subV === true ? 'var(--ok)' : subV === false ? 'var(--danger)' : 'var(--muted)';
            row.appendChild(l);
            row.appendChild(r);
            card.appendChild(row);
          });
        }
        rightCol.appendChild(card);
      }

      layout.appendChild(leftCol);
      layout.appendChild(rightCol);
      previewBox.appendChild(layout);
    }

    if (previewBtn) {
      previewBtn.addEventListener('click', function () {
        previewOpen = !previewOpen;
        renderEditorPreview();
      });
    }

    function renderAnswerGrid() {
      const qs = expandBlockList(blocks);
      keyGrid.innerHTML = '';
      qs.forEach((q) => {
        const box = document.createElement('div');
        box.style.cssText = 'border:1px solid var(--border);background:var(--surface-2);border-radius:10px;padding:12px;';

        if (q.type === 'mcq') {
          const row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;';
          const lbl = document.createElement('strong');
          lbl.textContent = 'Câu ' + q.questionNumber;
          row.appendChild(lbl);

          const btns = document.createElement('div');
          btns.style.cssText = 'display:flex;gap:6px;';
          ['A', 'B', 'C', 'D'].forEach((opt) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = opt;
            const selected = answerKey[String(q.questionNumber)] === opt;
            btn.className = 'btn btn-sm ' + (selected ? '' : 'btn-secondary');
            btn.addEventListener('click', function () {
              answerKey[String(q.questionNumber)] = opt;
              syncHiddenInputs();
              renderAnswerGrid();
              if (previewOpen) renderEditorPreview();
            });
            btns.appendChild(btn);
          });
          row.appendChild(btns);
          box.appendChild(row);
        } else {
          const title = document.createElement('div');
          title.style.cssText = 'display:flex;justify-content:space-between;margin-bottom:8px;';
          const lbl = document.createElement('strong');
          lbl.textContent = 'Câu ' + q.questionNumber + ' (Đúng/Sai)';
          title.appendChild(lbl);
          box.appendChild(title);

          const val = answerKey[String(q.questionNumber)] && typeof answerKey[String(q.questionNumber)] === 'object'
            ? answerKey[String(q.questionNumber)]
            : { a: null, b: null, c: null, d: null };

          ['a', 'b', 'c', 'd'].forEach((sub) => {
            const subRow = document.createElement('div');
            subRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-top:4px;';
            const subLbl = document.createElement('span');
            subLbl.className = 'mono';
            subLbl.textContent = sub + ')';
            subRow.appendChild(subLbl);

            const pair = document.createElement('div');
            pair.style.cssText = 'display:flex;gap:6px;';

            const tBtn = document.createElement('button');
            tBtn.type = 'button';
            tBtn.textContent = 'Đúng';
            tBtn.className = 'tf-toggle ' + (val[sub] === true ? 'selected-true' : '');
            tBtn.addEventListener('click', function () {
              val[sub] = true;
              answerKey[String(q.questionNumber)] = Object.assign({}, val);
              syncHiddenInputs();
              renderAnswerGrid();
              if (previewOpen) renderEditorPreview();
            });

            const fBtn = document.createElement('button');
            fBtn.type = 'button';
            fBtn.textContent = 'Sai';
            fBtn.className = 'tf-toggle ' + (val[sub] === false ? 'selected-false' : '');
            fBtn.addEventListener('click', function () {
              val[sub] = false;
              answerKey[String(q.questionNumber)] = Object.assign({}, val);
              syncHiddenInputs();
              renderAnswerGrid();
              if (previewOpen) renderEditorPreview();
            });

            pair.appendChild(tBtn);
            pair.appendChild(fBtn);
            subRow.appendChild(pair);
            box.appendChild(subRow);
          });
        }
        keyGrid.appendChild(box);
      });
    }

    function renderBlocks() {
      blocksContainer.innerHTML = '';
      blocks.forEach((b, idx) => {
        const row = document.createElement('div');
        row.className = 'form-row';
        row.style.cssText = 'padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--surface-2);margin-bottom:10px;';

        const typeDiv = document.createElement('div');
        const typeLbl = document.createElement('label');
        typeLbl.textContent = 'Nhóm ' + (idx + 1) + ' · Loại câu hỏi';
        const sel = document.createElement('select');
        sel.innerHTML = '<option value="mcq">Chọn 4 phương án (ABCD)</option><option value="tf4">Đúng / Sai (4 ý a,b,c,d)</option>';
        sel.value = b.type;
        sel.addEventListener('change', function () {
          b.type = sel.value;
          syncHiddenInputs();
          renderAnswerGrid();
          if (previewOpen) renderEditorPreview();
        });
        typeDiv.appendChild(typeLbl);
        typeDiv.appendChild(sel);

        const sDiv = document.createElement('div');
        const sLbl = document.createElement('label');
        sLbl.textContent = 'Từ câu';
        const sIn = document.createElement('input');
        sIn.type = 'number';
        sIn.min = '1';
        sIn.value = b.startQuestion;
        sIn.addEventListener('change', function () {
          b.startQuestion = parseInt(sIn.value, 10) || 1;
          syncHiddenInputs();
          renderAnswerGrid();
          if (previewOpen) renderEditorPreview();
        });
        sDiv.appendChild(sLbl);
        sDiv.appendChild(sIn);

        const eDiv = document.createElement('div');
        const eLbl = document.createElement('label');
        eLbl.textContent = 'Đến câu';
        const eIn = document.createElement('input');
        eIn.type = 'number';
        eIn.min = '1';
        eIn.value = b.endQuestion;
        eIn.addEventListener('change', function () {
          b.endQuestion = parseInt(eIn.value, 10) || b.startQuestion;
          syncHiddenInputs();
          renderAnswerGrid();
          if (previewOpen) renderEditorPreview();
        });
        eDiv.appendChild(eLbl);
        eDiv.appendChild(eIn);

        const pDiv = document.createElement('div');
        const pLbl = document.createElement('label');
        pLbl.textContent = 'Điểm / câu';
        const pIn = document.createElement('input');
        pIn.type = 'number';
        pIn.step = '0.05';
        pIn.min = '0.05';
        pIn.value = b.pointsPerQuestion;
        pIn.addEventListener('change', function () {
          b.pointsPerQuestion = parseFloat(pIn.value) || 0.5;
          syncHiddenInputs();
        });
        pDiv.appendChild(pLbl);
        pDiv.appendChild(pIn);

        const rmDiv = document.createElement('div');
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'btn btn-danger btn-sm';
        rmBtn.textContent = 'Xóa nhóm';
        rmBtn.disabled = blocks.length <= 1;
        rmBtn.addEventListener('click', function () {
          blocks.splice(idx, 1);
          syncHiddenInputs();
          renderBlocks();
          renderAnswerGrid();
          if (previewOpen) renderEditorPreview();
        });
        rmDiv.appendChild(rmBtn);

        row.appendChild(typeDiv);
        row.appendChild(sDiv);
        row.appendChild(eDiv);
        row.appendChild(pDiv);
        row.appendChild(rmDiv);
        blocksContainer.appendChild(row);
      });
    }

    addMcqBtn.addEventListener('click', function () {
      const maxQ = blocks.reduce((m, b) => Math.max(m, parseInt(b.endQuestion, 10) || 0), 0);
      blocks.push({ type: 'mcq', startQuestion: maxQ + 1, endQuestion: maxQ + 5, pointsPerQuestion: 0.5 });
      syncHiddenInputs();
      renderBlocks();
      renderAnswerGrid();
      if (previewOpen) renderEditorPreview();
    });

    addTfBtn.addEventListener('click', function () {
      const maxQ = blocks.reduce((m, b) => Math.max(m, parseInt(b.endQuestion, 10) || 0), 0);
      blocks.push({ type: 'tf4', startQuestion: maxQ + 1, endQuestion: maxQ + 2, pointsPerQuestion: 1 });
      syncHiddenInputs();
      renderBlocks();
      renderAnswerGrid();
      if (previewOpen) renderEditorPreview();
    });

    function setSourceMode(mode) {
      if (sourceTabFiles) sourceTabFiles.className = 'tab ' + (mode === 'files' ? 'active' : '');
      if (sourceTabMatrix) sourceTabMatrix.className = 'tab ' + (mode === 'matrix' ? 'active' : '');
      if (sourcePanelFiles) sourcePanelFiles.style.display = mode === 'files' ? 'block' : 'none';
      if (sourcePanelMatrix) sourcePanelMatrix.style.display = mode === 'matrix' ? 'block' : 'none';
    }

    sourceTabFiles?.addEventListener('click', () => setSourceMode('files'));
    sourceTabMatrix?.addEventListener('click', () => setSourceMode('matrix'));

    function renderBankList() {
      if (bankCountLabel) {
        bankCountLabel.textContent =
          'Ngân hàng câu hỏi hiện có ' + bankQuestions.length + ' câu sẵn dùng (hệ thống tự đảo A/B/C/D khi tạo đề).';
      }
      if (topicsDatalist) {
        topicsDatalist.innerHTML = '';
        const topics = Array.from(new Set(bankQuestions.map((b) => b.topic))).filter(Boolean);
        topics.forEach((tp) => {
          const opt = document.createElement('option');
          opt.value = tp;
          topicsDatalist.appendChild(opt);
        });
      }
      if (!bankItemsListEl) return;
      bankItemsListEl.innerHTML = '';
      bankQuestions.forEach((bq) => {
        const item = document.createElement('div');
        item.className = 'bank-item';
        const left = document.createElement('div');
        const meta = document.createElement('div');
        meta.className = 'muted';
        meta.textContent =
          bq.subject + ' · ' + bq.topic + ' · ' + (LEVEL_LABELS[bq.level] || bq.level) + ' · ' + (bq.type === 'mcq' ? 'ABCD' : 'Đúng/Sai');
        const pr = document.createElement('div');
        pr.style.marginTop = '3px';
        pr.textContent = bq.prompt;
        left.appendChild(meta);
        left.appendChild(pr);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-danger btn-sm';
        del.textContent = 'Xóa';
        del.addEventListener('click', function () {
          fetch('api.php?action=bank_delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: bq.id }),
          })
            .then((r) => r.json())
            .then(() => {
              bankQuestions = bankQuestions.filter((x) => x.id !== bq.id);
              renderBankList();
              renderMatrixRows();
            })
            .catch(() => {});
        });
        item.appendChild(left);
        item.appendChild(del);
        bankItemsListEl.appendChild(item);
      });
    }

    function evaluateRowCapacity(row, classCount) {
      const rt = normMatrixStr(row.topic);
      const matchTopic = (bt) => bt && rt && (bt === rt || bt.includes(rt) || rt.includes(bt));
      const exactAvailable = bankQuestions.filter(
        (b) => b.type === row.type && b.level === row.level && matchTopic(normMatrixStr(b.topic))
      ).length;
      const topicAvailable = bankQuestions.filter(
        (b) => b.type === row.type && matchTopic(normMatrixStr(b.topic))
      ).length;
      const neededOne = Math.max(1, parseInt(String(row.count), 10) || 1);
      const neededAll = neededOne * classCount;
      return {
        exactAvailable,
        topicAvailable,
        neededOne,
        neededAll,
        shortageOne: Math.max(0, neededOne - topicAvailable),
        shortageAll: Math.max(0, neededAll - exactAvailable),
      };
    }

    function updateBankCapacityBanner() {
      if (!bankCapacityBanner) return;
      const clsCount = Math.max(1, parseInt(targetClassCountIn ? targetClassCountIn.value : '10', 10) || 10);
      let totalOne = 0;
      let totalAll = 0;
      let shortOne = 0;
      let shortAll = 0;
      matrixRows.forEach((r) => {
        const info = evaluateRowCapacity(r, clsCount);
        totalOne += info.neededOne;
        totalAll += info.neededAll;
        shortOne += info.shortageOne;
        shortAll += info.shortageAll;
      });
      const recMix = totalOne * Math.min(3, clsCount);
      bankCapacityBanner.innerHTML = '';

      const p1 = document.createElement('div');
      p1.textContent =
        'Mỗi đề cần ' + totalOne + ' câu · Ngân hàng hiện có ' + bankQuestions.length +
        ' câu Tiếng Anh. Để ' + clsCount + ' lớp làm đề không trùng câu nào cần ' + totalAll +
        ' câu (mức trộn an toàn: ≥ ' + recMix + ' câu).';
      bankCapacityBanner.appendChild(p1);

      const p2 = document.createElement('div');
      p2.style.marginTop = '6px';
      if (shortOne > 0) {
        p2.style.color = 'var(--danger)';
        p2.textContent =
          '⚠ Thiếu ' + shortOne + ' câu cho 1 đề hoàn chỉnh (hệ thống sẽ tạo khung mẫu ở ô thiếu). Để đủ phát riêng cho ' +
          clsCount + ' lớp không trùng câu, cần thêm ' + shortAll + ' câu.';
      } else if (shortAll > 0) {
        p2.style.color = 'var(--warn)';
        p2.textContent =
          '✓ Đã đủ tạo 1 đề & đảo đáp án ABCD cho ' + clsCount + ' lớp. Tuy nhiên để ' +
          clsCount + ' lớp không bị trùng câu hỏi nào với nhau, cần bổ sung thêm ' + shortAll + ' câu.';
      } else {
        p2.style.color = 'var(--ok)';
        p2.textContent = '✓ Tuyệt vời! Ngân hàng đủ lớn cho toàn bộ ' + clsCount + ' lớp không trùng câu nào.';
      }
      bankCapacityBanner.appendChild(p2);
    }

    function updateMatrixSummary() {
      updateBankCapacityBanner();
      if (!matrixSummaryLine) return;
      const totalQ = matrixRows.reduce((s, r) => s + Math.max(0, parseInt(String(r.count), 10) || 0), 0);
      const totalPts = Math.round(
        matrixRows.reduce((s, r) => s + Math.max(0, parseInt(String(r.count), 10) || 0) * (parseFloat(String(r.pointsPerQuestion)) || 0), 0) * 100
      ) / 100;
      matrixSummaryLine.textContent =
        'Dự kiến: ' + totalQ + ' câu · ' + totalPts + ' điểm' + (matrixGenInfo ? ' — ' + matrixGenInfo : '');
      if (clearMatrixGenBtn) {
        clearMatrixGenBtn.style.display = generatedQuestions.length ? 'inline-flex' : 'none';
      }
      if (generateMatrixBtn) {
        generateMatrixBtn.textContent = generatedQuestions.length ? 'Trộn lại đề khác từ ma trận' : 'Tự động tạo đề từ ma trận';
      }
    }

    function renderMatrixRows() {
      if (!matrixRowsContainer) return;
      matrixRowsContainer.innerHTML = '';
      const clsCount = Math.max(1, parseInt(targetClassCountIn ? targetClassCountIn.value : '10', 10) || 10);

      matrixRows.forEach((row, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'matrix-row-wrap';

        const div = document.createElement('div');
        div.className = 'matrix-row';

        const tDiv = document.createElement('div');
        const tLbl = document.createElement('label');
        tLbl.textContent = 'Dòng ' + (idx + 1) + ' · Chủ đề Tiếng Anh';
        const tIn = document.createElement('input');
        tIn.type = 'text';
        tIn.setAttribute('list', 'php-bank-topics');
        tIn.value = row.topic;
        tIn.addEventListener('input', function () {
          row.topic = tIn.value;
          syncHiddenInputs();
          updateRowStatus();
          updateBankCapacityBanner();
        });
        tDiv.appendChild(tLbl);
        tDiv.appendChild(tIn);

        const lDiv = document.createElement('div');
        const lLbl = document.createElement('label');
        lLbl.textContent = 'Mức độ';
        const lSel = document.createElement('select');
        lSel.innerHTML = '<option value="nb">Nhận biết</option><option value="th">Thông hiểu</option><option value="vd">Vận dụng</option><option value="vdc">Vận dụng cao</option>';
        lSel.value = row.level;
        lSel.addEventListener('change', function () {
          row.level = lSel.value;
          syncHiddenInputs();
          updateRowStatus();
          updateBankCapacityBanner();
        });
        lDiv.appendChild(lLbl);
        lDiv.appendChild(lSel);

        const yDiv = document.createElement('div');
        const yLbl = document.createElement('label');
        yLbl.textContent = 'Dạng câu';
        const ySel = document.createElement('select');
        ySel.innerHTML = '<option value="mcq">ABCD</option><option value="tf4">Đúng/Sai 4 ý</option>';
        ySel.value = row.type;
        ySel.addEventListener('change', function () {
          row.type = ySel.value;
          syncHiddenInputs();
          updateRowStatus();
          updateBankCapacityBanner();
        });
        yDiv.appendChild(yLbl);
        yDiv.appendChild(ySel);

        const cDiv = document.createElement('div');
        const cLbl = document.createElement('label');
        cLbl.textContent = 'Số câu';
        const cIn = document.createElement('input');
        cIn.type = 'number';
        cIn.min = '1';
        cIn.max = '50';
        cIn.value = String(row.count);
        cIn.addEventListener('change', function () {
          row.count = parseInt(cIn.value, 10) || 1;
          updateRowStatus();
          updateMatrixSummary();
          syncHiddenInputs();
        });
        cDiv.appendChild(cLbl);
        cDiv.appendChild(cIn);

        const pDiv = document.createElement('div');
        const pLbl = document.createElement('label');
        pLbl.textContent = 'Điểm/câu';
        const pIn = document.createElement('input');
        pIn.type = 'number';
        pIn.step = '0.05';
        pIn.min = '0.05';
        pIn.value = String(row.pointsPerQuestion);
        pIn.addEventListener('change', function () {
          row.pointsPerQuestion = parseFloat(pIn.value) || 0.5;
          updateMatrixSummary();
          syncHiddenInputs();
        });
        pDiv.appendChild(pLbl);
        pDiv.appendChild(pIn);

        const rDiv = document.createElement('div');
        const rBtn = document.createElement('button');
        rBtn.type = 'button';
        rBtn.className = 'btn btn-danger btn-sm';
        rBtn.textContent = 'Xóa';
        rBtn.disabled = matrixRows.length <= 1;
        rBtn.addEventListener('click', function () {
          matrixRows.splice(idx, 1);
          renderMatrixRows();
          updateMatrixSummary();
          syncHiddenInputs();
        });
        rDiv.appendChild(rBtn);

        div.appendChild(tDiv);
        div.appendChild(lDiv);
        div.appendChild(yDiv);
        div.appendChild(cDiv);
        div.appendChild(pDiv);
        div.appendChild(rDiv);
        wrap.appendChild(div);

        const statusLine = document.createElement('div');
        statusLine.className = 'matrix-row-status';
        function updateRowStatus() {
          const curCls = Math.max(1, parseInt(targetClassCountIn ? targetClassCountIn.value : String(clsCount), 10) || 10);
          const info = evaluateRowCapacity(row, curCls);
          statusLine.innerHTML = '';
          const left = document.createElement('span');
          left.className = 'muted';
          left.textContent =
            'Ngân hàng khớp: ' + info.exactAvailable + ' câu đúng mức độ (' + info.topicAvailable + ' câu cùng chủ đề)';
          const right = document.createElement('span');
          if (info.exactAvailable >= info.neededAll) {
            right.style.color = 'var(--ok)';
            right.textContent = 'Đủ cho ' + curCls + ' lớp không trùng câu';
          } else if (info.topicAvailable >= info.neededOne) {
            right.style.color = 'var(--warn)';
            right.textContent = 'Đủ 1 đề · Thiếu ' + info.shortageAll + ' câu để ' + curCls + ' lớp không trùng nhau';
          } else {
            right.style.color = 'var(--danger)';
            right.textContent = 'Thiếu ' + info.shortageOne + ' câu cho 1 đề · Thiếu ' + info.shortageAll + ' câu cho ' + curCls + ' lớp';
          }
          statusLine.appendChild(left);
          statusLine.appendChild(right);
        }
        updateRowStatus();
        wrap.appendChild(statusLine);
        matrixRowsContainer.appendChild(wrap);
      });
      updateMatrixSummary();
    }

    function renderGeneratedQuestionsEditor() {
      if (!genEditorEl) return;
      genEditorEl.innerHTML = '';
      if (!generatedQuestions.length) return;

      const heading = document.createElement('h4');
      heading.style.margin = '0 0 10px';
      heading.textContent = 'Nội dung đề đã sinh (' + generatedQuestions.length + ' câu — nhấn vào ô để chỉnh sửa)';
      genEditorEl.appendChild(heading);

      const scroller = document.createElement('div');
      scroller.style.cssText = 'max-height:420px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;';

      generatedQuestions.forEach((gq) => {
        const card = document.createElement('div');
        card.className = 'gen-q-card';

        const head = document.createElement('div');
        head.className = 'gen-q-head';
        const leftT = document.createElement('strong');
        leftT.style.color = 'var(--accent)';
        leftT.textContent = 'Câu ' + gq.questionNumber + ' · ' + (gq.type === 'mcq' ? 'ABCD' : 'Đúng/Sai 4 ý');
        const rightM = document.createElement('span');
        rightM.className = 'muted mono';
        rightM.textContent = gq.topic + ' · ' + (LEVEL_LABELS[gq.level] || gq.level) + ' · ' + (gq.fromBank ? 'Ngân hàng' : 'Khung mẫu');
        head.appendChild(leftT);
        head.appendChild(rightM);
        card.appendChild(head);

        const ta = document.createElement('textarea');
        ta.rows = 2;
        ta.value = gq.prompt || '';
        ta.addEventListener('input', function () {
          gq.prompt = ta.value;
          syncHiddenInputs();
          if (previewOpen) renderEditorPreview();
        });
        card.appendChild(ta);
        const figEdit = genQuestionImage(gq);
        if (figEdit) card.appendChild(figEdit);

        if (gq.type === 'mcq' && gq.options) {
          const grid = document.createElement('div');
          grid.className = 'form-row';
          grid.style.marginTop = '8px';
          ['A', 'B', 'C', 'D'].forEach((ltr) => {
            const wrap = document.createElement('div');
            const lbl = document.createElement('label');
            lbl.textContent = 'Phương án ' + ltr;
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.value = gq.options[ltr] || '';
            inp.addEventListener('input', function () {
              gq.options[ltr] = inp.value;
              syncHiddenInputs();
              if (previewOpen) renderEditorPreview();
            });
            wrap.appendChild(lbl);
            wrap.appendChild(inp);
            grid.appendChild(wrap);
          });
          card.appendChild(grid);
        } else if (gq.type === 'tf4' && gq.statements) {
          const list = document.createElement('div');
          list.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-top:8px;';
          ['a', 'b', 'c', 'd'].forEach((sub) => {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:8px;';
            const sLbl = document.createElement('span');
            sLbl.className = 'mono';
            sLbl.textContent = sub + ')';
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.value = gq.statements[sub] || '';
            inp.addEventListener('input', function () {
              gq.statements[sub] = inp.value;
              syncHiddenInputs();
              if (previewOpen) renderEditorPreview();
            });
            row.appendChild(sLbl);
            row.appendChild(inp);
            list.appendChild(row);
          });
          card.appendChild(list);
        }

        scroller.appendChild(card);
      });

      genEditorEl.appendChild(scroller);
    }

    toggleBankBtn?.addEventListener('click', function () {
      if (!bankDrawer) return;
      bankDrawer.style.display = bankDrawer.style.display === 'none' ? 'block' : 'none';
    });

    bankTypeIn?.addEventListener('change', function () {
      const isTf = bankTypeIn.value === 'tf4';
      if (bankMcqFields) bankMcqFields.style.display = isTf ? 'none' : 'grid';
      if (bankTfFields) bankTfFields.style.display = isTf ? 'block' : 'none';
    });

    saveBankQBtn?.addEventListener('click', function () {
      const subject = /** @type {HTMLInputElement | null} */ (document.getElementById('bank-subject-in'))?.value.trim() || 'Chung';
      const topic = /** @type {HTMLInputElement | null} */ (document.getElementById('bank-topic-in'))?.value.trim() || '';
      const level = /** @type {HTMLSelectElement | null} */ (document.getElementById('bank-level-in'))?.value || 'nb';
      const type = bankTypeIn?.value || 'mcq';
      const prompt = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('bank-prompt-in'))?.value.trim() || '';
      if (!topic || !prompt) return;

      const body = type === 'mcq'
        ? {
            subject,
            topic,
            level,
            type: 'mcq',
            prompt,
            options: {
              A: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-opt-a'))?.value || '',
              B: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-opt-b'))?.value || '',
              C: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-opt-c'))?.value || '',
              D: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-opt-d'))?.value || '',
            },
            answer: /** @type {HTMLSelectElement | null} */ (document.getElementById('bank-mcq-ans'))?.value || 'A',
          }
        : {
            subject,
            topic,
            level,
            type: 'tf4',
            prompt,
            statements: {
              a: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-stmt-a'))?.value || '',
              b: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-stmt-b'))?.value || '',
              c: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-stmt-c'))?.value || '',
              d: /** @type {HTMLInputElement | null} */ (document.getElementById('bank-stmt-d'))?.value || '',
            },
            answer: {
              a: /** @type {HTMLSelectElement | null} */ (document.getElementById('bank-ans-a'))?.value === '1',
              b: /** @type {HTMLSelectElement | null} */ (document.getElementById('bank-ans-b'))?.value === '1',
              c: /** @type {HTMLSelectElement | null} */ (document.getElementById('bank-ans-c'))?.value === '1',
              d: /** @type {HTMLSelectElement | null} */ (document.getElementById('bank-ans-d'))?.value === '1',
            },
          };

      saveBankQBtn.disabled = true;
      fetch('api.php?action=bank_add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
        .then((r) => r.json())
        .then((res) => {
          if (res.question) {
            bankQuestions.unshift(res.question);
            renderBankList();
            renderMatrixRows();
            const prEl = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('bank-prompt-in'));
            if (prEl) prEl.value = '';
          }
        })
        .finally(() => {
          saveBankQBtn.disabled = false;
        });
    });

    /** @param {string[][]} grid */
    function convertGridToBulkQuestions(grid) {
      const items = [];
      for (let i = 0; i < grid.length && items.length < 300; i++) {
        const row = grid[i].map((c) => String(c || '').trim());
        if (row.length < 6) continue;
        const f0 = normMatrixStr(row[0]);
        if (f0 === 'môn' || f0 === 'mon' || f0 === 'subject' || f0 === 'topic' || f0 === 'chủ đề') continue;
        let off = 0;
        let subject = 'Tiếng Anh';
        if (row.length >= 10) { subject = row[0] || 'Tiếng Anh'; off = 1; }
        const topic = row[off] || 'Grammar & Tenses';
        const level = parseLevelClient(row[off + 1] || '') || 'nb';
        const type = parseTypeClient(row[off + 2] || '') || 'mcq';
        const prompt = row[off + 3] || '';
        const c1 = row[off + 4] || '';
        const c2 = row[off + 5] || '';
        const c3 = row[off + 6] || '';
        const c4 = row[off + 7] || '';
        const ansRaw = (row[off + 8] || '').trim();
        if (!prompt || !c1) continue;
        if (type === 'tf4') {
          const bools = ansRaw.split(/[\s,;/|-]+/).map((t) => ['t', 'true', 'đ', 'd', 'đúng', '1'].includes(t.toLowerCase()));
          items.push({
            subject, topic, level, type: 'tf4', prompt,
            statements: { a: c1, b: c2, c: c3, d: c4 },
            answer: { a: !!bools[0], b: !!bools[1], c: !!bools[2], d: !!bools[3] },
          });
        } else {
          const up = ansRaw.toUpperCase();
          items.push({
            subject, topic, level, type: 'mcq', prompt,
            options: { A: c1, B: c2, C: c3, D: c4 },
            answer: ['A', 'B', 'C', 'D'].includes(up) ? up : 'A',
          });
        }
      }
      return items;
    }

    /** @param {any[]} items */
    function submitBulkQuestionsPhp(items) {
      if (!items.length) {
        if (bankBulkNoteEl) {
          bankBulkNoteEl.style.color = 'var(--danger)';
          bankBulkNoteEl.textContent = 'Không tìm thấy dòng câu hỏi hợp lệ.';
        }
        return;
      }
      fetch('api.php?action=bank_bulk_add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: items }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (Array.isArray(res.questions) && res.questions.length) {
            bankQuestions = res.questions.concat(bankQuestions);
            renderBankList();
            renderMatrixRows();
            if (bankBulkTextIn) bankBulkTextIn.value = '';
            if (bankBulkNoteEl) {
              bankBulkNoteEl.style.color = 'var(--ok)';
              bankBulkNoteEl.textContent = 'Đã nhập ' + (res.insertedCount || res.questions.length) + ' câu hỏi vào ngân hàng!';
            }
          }
        })
        .catch(() => {});
    }

    bankBulkSubmitBtn?.addEventListener('click', function () {
      const txt = bankBulkTextIn ? bankBulkTextIn.value.trim() : '';
      if (!txt) return;
      const lines = txt.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
      const delim = detectDelimClient(lines);
      const grid = lines.map((l) => parseCsvLineClient(l, delim));
      submitBulkQuestionsPhp(convertGridToBulkQuestions(grid));
    });

    bankBulkFileIn?.addEventListener('change', async function () {
      const f = bankBulkFileIn.files && bankBulkFileIn.files[0];
      if (!f) return;
      const data = await extractGridFromAnyFileClient(f);
      let allRows = [];
      data.grids.forEach((g) => { allRows = allRows.concat(g); });
      submitBulkQuestionsPhp(convertGridToBulkQuestions(allRows));
      bankBulkFileIn.value = '';
    });

    matrixFileIn?.addEventListener('change', async function () {
      const f = matrixFileIn.files && matrixFileIn.files[0];
      if (!f) return;
      const parsed = await parseMatrixFileClient(f);
      if (parsed.rows.length > 0) {
        matrixRows = parsed.rows;
        renderMatrixRows();
        syncHiddenInputs();
        if (matrixUploadNoteEl) {
          matrixUploadNoteEl.className = 'alert alert-ok';
          matrixUploadNoteEl.style.display = 'block';
          matrixUploadNoteEl.textContent = 'Đã nhận diện ' + parsed.rows.length + ' dòng cấu trúc ma trận từ ' + parsed.label + ' (' + f.name + ').';
        }
      } else if (matrixUploadNoteEl) {
        matrixUploadNoteEl.className = 'alert alert-error';
        matrixUploadNoteEl.style.display = 'block';
        matrixUploadNoteEl.textContent = 'Chưa nhận diện được dòng ma trận hợp lệ từ ' + f.name + '. Hãy dùng nút "Tải file ma trận mẫu" để xem cấu trúc chuẩn.';
      }
      matrixFileIn.value = '';
    });

    downloadMatrixSampleBtn?.addEventListener('click', function () {
      const csv =
        '\uFEFFChủ đề,Nhận biết,Thông hiểu,Vận dụng,Vận dụng cao,Loại câu,Điểm mỗi câu\n' +
        'Grammar & Tenses,4,2,1,0,ABCD,0.5\n' +
        'Vocabulary & Collocations,2,4,1,0,ABCD,0.5\n' +
        'Communication & Everyday English,2,1,0,0,ABCD,0.5\n' +
        'Sentence Transformation & Clauses,0,1,2,1,ABCD,0.5\n' +
        'Reading Comprehension,0,0,2,0,Đúng/Sai 4 ý,1\n';
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ma_tran_de_tieng_anh_mau.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

    targetClassCountIn?.addEventListener('input', function () {
      renderMatrixRows();
    });

    loadPresetBtn?.addEventListener('click', function () {
      matrixRows = DEFAULT_MATRIX.map((r) => Object.assign({}, r));
      renderMatrixRows();
      syncHiddenInputs();
    });

    addMatrixRowBtn?.addEventListener('click', function () {
      matrixRows.push({
        id: 'mr_' + Date.now(),
        topic: (bankQuestions[0] && bankQuestions[0].topic) || 'Grammar & Tenses',
        level: 'nb',
        type: 'mcq',
        count: 3,
        pointsPerQuestion: 0.5,
      });
      renderMatrixRows();
      syncHiddenInputs();
    });

    clearMatrixGenBtn?.addEventListener('click', function () {
      generatedQuestions = [];
      matrixGenInfo = '';
      syncHiddenInputs();
      updateMatrixSummary();
      renderGeneratedQuestionsEditor();
      if (previewOpen) renderEditorPreview();
    });

    generateMatrixBtn?.addEventListener('click', function () {
      generateMatrixBtn.disabled = true;
      fetch('api.php?action=matrix_generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matrix: matrixRows, code: matrixCode }),
      })
        .then((r) => r.json())
        .then((res) => {
          if (res.error) {
            matrixGenInfo = res.error;
            updateMatrixSummary();
            return;
          }
          blocks = res.blocks || [];
          answerKey = res.answerKey || {};
          generatedQuestions = res.generatedQuestions || [];
          if (res.stats) {
            matrixGenInfo =
              'Đã tạo ' + res.stats.fromBankCount + ' câu từ ngân hàng, ' + res.stats.templateCount + ' khung mẫu';
          }
          syncHiddenInputs();
          renderBlocks();
          renderAnswerGrid();
          updateMatrixSummary();
          renderGeneratedQuestionsEditor();
          if (previewOpen) renderEditorPreview();
        })
        .finally(() => {
          generateMatrixBtn.disabled = false;
        });
    });

    fetch('api.php?action=bank_list')
      .then((r) => r.json())
      .then((res) => {
        bankQuestions = res.questions || [];
        renderBankList();
        renderMatrixRows();
      })
      .catch(() => {});

    // ----- Cấu hình đề đã lưu (mã đề, chủ đề, số câu theo mức độ) -----
    const savedPresets = Array.isArray(window.__LHS_PRESETS) ? window.__LHS_PRESETS : [];
    function applyPreset(id, autoGenerate) {
      const pr = savedPresets.find((x) => x.id === id);
      if (!pr) return;
      matrixRows = (pr.rows || []).map((r, i) => ({
        id: 'mr_p' + i + '_' + Date.now(),
        topic: r.topic,
        level: r.level,
        type: r.type,
        count: r.count,
        pointsPerQuestion: r.pointsPerQuestion,
      }));
      matrixCode = pr.code || '';
      if (matrixCodeSelect) matrixCodeSelect.value = matrixCode;
      if (presetSelect) presetSelect.value = pr.id;
      const titleIn = /** @type {HTMLInputElement | null} */ (document.getElementById('editor-title-input'));
      if (titleIn && !titleIn.value.trim()) titleIn.value = pr.name;
      setSourceMode('matrix');
      renderMatrixRows();
      syncHiddenInputs();
      if (autoGenerate && generateMatrixBtn) generateMatrixBtn.click();
    }
    presetSelect?.addEventListener('change', function () {
      if (presetSelect.value) applyPreset(presetSelect.value, false);
    });
    matrixCodeSelect?.addEventListener('change', function () {
      matrixCode = matrixCodeSelect.value;
    });
    if (window.__LHS_PRESET_ID) applyPreset(String(window.__LHS_PRESET_ID), true);

    renderMatrixRows();
    syncHiddenInputs();
    renderBlocks();
    renderAnswerGrid();
  }

  // Helper dùng chung cho trình xem Ảnh + Word/Text/PPT + Đề Ma trận ở cả Xem trước GV và Làm bài HS
  function initMaterialViewer(opts) {
    const images = opts.images || [];
    const documents = opts.documents || [];
    const generatedQuestions = opts.generatedQuestions || [];
    const hasImages = images.length > 0;
    const hasDocs = documents.length > 0;
    const hasGenerated = generatedQuestions.length > 0;

    let activeType = hasImages ? 'images' : hasDocs ? 'docs' : hasGenerated ? 'generated' : 'none';
    let imgIdx = 0;
    let zoomPct = 100;
    let retrySeed = 0;
    let docIdx = 0;
    let secIdx = 0;
    let fontSize = 15;
    let showGenMeta = true;

    const typeTabsEl = document.getElementById(opts.typeTabsId);
    const imgPanelEl = document.getElementById(opts.imgPanelId);
    const docPanelEl = document.getElementById(opts.docPanelId);
    const genPanelEl = opts.genPanelId ? document.getElementById(opts.genPanelId) : null;
    const emptyPanelEl = opts.emptyPanelId ? document.getElementById(opts.emptyPanelId) : null;

    const imgEl = /** @type {HTMLImageElement | null} */ (document.getElementById(opts.imgId));
    const imgErrEl = document.getElementById(opts.imgErrId);
    const imgRetryEl = document.getElementById(opts.imgRetryId);
    const pageTabsEl = document.getElementById(opts.pageTabsId);
    const zoomLblEl = document.getElementById(opts.zoomLblId);

    const docTabsEl = document.getElementById(opts.docTabsId);
    const docSecTabsEl = document.getElementById(opts.docSecTabsId);
    const docTitleEl = document.getElementById(opts.docTitleId);
    const docMetaEl = document.getElementById(opts.docMetaId);
    const docContentEl = document.getElementById(opts.docContentId);
    const docDownloadEl = /** @type {HTMLAnchorElement | null} */ (document.getElementById(opts.docDownloadId));

    const genListEl = opts.genListId ? document.getElementById(opts.genListId) : null;
    const genMetaToggleBtn = opts.genMetaToggleId ? document.getElementById(opts.genMetaToggleId) : null;

    function render() {
      const typeCount = (hasImages ? 1 : 0) + (hasDocs ? 1 : 0) + (hasGenerated ? 1 : 0);
      if (typeTabsEl) {
        if (typeCount > 1) {
          typeTabsEl.style.display = 'flex';
          typeTabsEl.innerHTML = '';

          if (hasImages) {
            const imgTab = document.createElement('button');
            imgTab.type = 'button';
            imgTab.className = 'tab ' + (activeType === 'images' ? 'active' : '');
            imgTab.textContent = 'Hình ảnh đề (' + images.length + ')';
            imgTab.addEventListener('click', function () {
              activeType = 'images';
              render();
            });
            typeTabsEl.appendChild(imgTab);
          }

          if (hasDocs) {
            const docTab = document.createElement('button');
            docTab.type = 'button';
            docTab.className = 'tab ' + (activeType === 'docs' ? 'active' : '');
            docTab.textContent = 'Tài liệu Word / Text / PPT (' + documents.length + ')';
            docTab.addEventListener('click', function () {
              activeType = 'docs';
              render();
            });
            typeTabsEl.appendChild(docTab);
          }

          if (hasGenerated) {
            const genTab = document.createElement('button');
            genTab.type = 'button';
            genTab.className = 'tab ' + (activeType === 'generated' ? 'active' : '');
            genTab.textContent = 'Đề ma trận (' + generatedQuestions.length + ' câu)';
            genTab.addEventListener('click', function () {
              activeType = 'generated';
              render();
            });
            typeTabsEl.appendChild(genTab);
          }
        } else {
          typeTabsEl.style.display = 'none';
        }
      }

      if (imgPanelEl) imgPanelEl.style.display = activeType === 'images' && hasImages ? 'block' : 'none';
      if (docPanelEl) docPanelEl.style.display = activeType === 'docs' && hasDocs ? 'block' : 'none';
      if (genPanelEl) genPanelEl.style.display = activeType === 'generated' && hasGenerated ? 'block' : 'none';
      if (emptyPanelEl) emptyPanelEl.style.display = typeCount === 0 ? 'block' : 'none';

      if (activeType === 'images' && hasImages && imgEl) {
        if (imgErrEl) imgErrEl.style.display = 'none';
        imgEl.style.display = 'inline-block';
        imgEl.src =
          'api.php?action=file&file=' +
          encodeURIComponent(images[imgIdx].filename) +
          (retrySeed > 0 ? '&r=' + retrySeed : '');
        imgEl.style.width = zoomPct + '%';
        if (zoomLblEl) zoomLblEl.textContent = zoomPct + '%';

        if (pageTabsEl) {
          pageTabsEl.innerHTML = '';
          images.forEach((_, idx) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-sm ' + (idx === imgIdx ? '' : 'btn-secondary');
            b.textContent = 'Trang ' + (idx + 1);
            b.addEventListener('click', function () {
              imgIdx = idx;
              retrySeed = 0;
              render();
            });
            pageTabsEl.appendChild(b);
          });
        }
      }

      if (activeType === 'docs' && hasDocs) {
        const curDoc = documents[docIdx] || documents[0];
        const sections = curDoc.sections || [];
        if (secIdx >= sections.length) secIdx = 0;
        const curSec = sections[secIdx];

        if (docTabsEl) {
          docTabsEl.innerHTML = '';
          documents.forEach((doc, idx) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-sm ' + (idx === docIdx ? '' : 'btn-secondary');
            b.textContent = doc.originalName || doc.filename;
            b.addEventListener('click', function () {
              docIdx = idx;
              secIdx = 0;
              render();
            });
            docTabsEl.appendChild(b);
          });
        }

        if (docSecTabsEl) {
          if (sections.length > 1) {
            docSecTabsEl.style.display = 'flex';
            docSecTabsEl.innerHTML = '';
            sections.forEach((sec, idx) => {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'btn btn-sm ' + (idx === secIdx ? '' : 'btn-secondary');
              b.textContent = sec.title || 'Phần ' + (idx + 1);
              b.addEventListener('click', function () {
                secIdx = idx;
                render();
              });
              docSecTabsEl.appendChild(b);
            });
          } else {
            docSecTabsEl.style.display = 'none';
          }
        }

        if (docTitleEl) docTitleEl.textContent = (curSec && curSec.title) || curDoc.originalName || '';
        if (docMetaEl) {
          const kindLabel = curDoc.kind === 'ppt' ? 'PowerPoint' : curDoc.kind === 'word' ? 'Word' : 'Văn bản';
          docMetaEl.textContent = kindLabel + ' (' + (curDoc.ext || '') + ')';
        }
        if (docContentEl) {
          docContentEl.style.fontSize = fontSize + 'px';
          docContentEl.textContent =
            (curSec && curSec.content) ||
            'Không có nội dung văn bản xem trước. Vui lòng nhấn "Tải tệp gốc" để mở tài liệu.';
        }
        if (docDownloadEl) {
          docDownloadEl.href = 'api.php?action=file&file=' + encodeURIComponent(curDoc.filename) + '&download=1';
        }
      }

      if (activeType === 'generated' && hasGenerated) {
        if (genMetaToggleBtn) {
          genMetaToggleBtn.textContent = showGenMeta ? 'Ẩn chủ đề' : 'Hiện chủ đề';
        }
        renderGeneratedQuestionCards(genListEl, generatedQuestions, fontSize, showGenMeta);
      }
    }

    if (imgEl && imgErrEl) {
      imgEl.addEventListener('error', function () {
        imgEl.style.display = 'none';
        imgErrEl.style.display = 'block';
      });
      imgEl.addEventListener('load', function () {
        imgEl.style.display = 'inline-block';
        imgErrEl.style.display = 'none';
      });
    }
    imgRetryEl?.addEventListener('click', function () {
      retrySeed++;
      render();
    });

    document.getElementById(opts.zoomInId)?.addEventListener('click', function () {
      zoomPct = Math.min(200, zoomPct + 20);
      render();
    });
    document.getElementById(opts.zoomOutId)?.addEventListener('click', function () {
      zoomPct = Math.max(60, zoomPct - 20);
      render();
    });
    document.getElementById(opts.fontIncId)?.addEventListener('click', function () {
      fontSize = Math.min(22, fontSize + 1);
      render();
    });
    document.getElementById(opts.fontDecId)?.addEventListener('click', function () {
      fontSize = Math.max(12, fontSize - 1);
      render();
    });
    if (opts.genFontIncId) {
      document.getElementById(opts.genFontIncId)?.addEventListener('click', function () {
        fontSize = Math.min(22, fontSize + 1);
        render();
      });
    }
    if (opts.genFontDecId) {
      document.getElementById(opts.genFontDecId)?.addEventListener('click', function () {
        fontSize = Math.max(12, fontSize - 1);
        render();
      });
    }
    genMetaToggleBtn?.addEventListener('click', function () {
      showGenMeta = !showGenMeta;
      render();
    });

    render();
  }

  // ---- 2. XEM TRƯỚC BÀI TẬP ĐÃ PHÁT HÀNH CHO GIÁO VIÊN ----
  const previewRoot = document.getElementById('teacher-preview-workspace');
  if (previewRoot) {
    const pCfg = JSON.parse(previewRoot.dataset.config || '{}');
    const images = pCfg.images || [];
    const documents = pCfg.documents || [];
    const generatedQuestions = pCfg.generatedQuestions || [];
    const questions = pCfg.questions || [];
    const answerKey = pCfg.answerKey || {};
    let pvQIdx = 0;

    initMaterialViewer({
      images: images,
      documents: documents,
      generatedQuestions: generatedQuestions,
      typeTabsId: 'pv-material-tabs',
      imgPanelId: 'pv-image-panel',
      docPanelId: 'pv-doc-panel',
      genPanelId: 'pv-gen-panel',
      emptyPanelId: 'pv-empty-panel',
      imgId: 'pv-img',
      imgErrId: 'pv-img-error',
      imgRetryId: 'pv-img-retry',
      pageTabsId: 'pv-page-tabs',
      zoomLblId: 'pv-zoom-label',
      zoomInId: 'pv-zoom-in',
      zoomOutId: 'pv-zoom-out',
      docTabsId: 'pv-doc-tabs',
      docSecTabsId: 'pv-doc-section-tabs',
      docTitleId: 'pv-doc-title',
      docMetaId: 'pv-doc-meta',
      docContentId: 'pv-doc-content',
      docDownloadId: 'pv-doc-download',
      fontIncId: 'pv-doc-font-inc',
      fontDecId: 'pv-doc-font-dec',
      genListId: 'pv-gen-questions-list',
      genMetaToggleId: 'pv-gen-meta-toggle',
      genFontIncId: 'pv-gen-font-inc',
      genFontDecId: 'pv-gen-font-dec',
    });

    const qGridEl = document.getElementById('pv-q-grid');
    const qHeadEl = document.getElementById('pv-q-header');
    const qBodyEl = document.getElementById('pv-q-body');
    const prevBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('pv-prev'));
    const nextBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('pv-next'));

    function renderPvQuestion() {
      const q = questions[pvQIdx];
      if (!q || !qGridEl || !qHeadEl || !qBodyEl) return;

      qGridEl.innerHTML = '';
      questions.forEach((item, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'q-btn mono' + (idx === pvQIdx ? ' active' : '');
        b.textContent = String(item.questionNumber);
        b.addEventListener('click', function () {
          pvQIdx = idx;
          renderPvQuestion();
        });
        qGridEl.appendChild(b);
      });

      qHeadEl.innerHTML =
        '<div class="muted">' +
        (q.type === 'mcq' ? 'Trắc nghiệm 4 phương án' : 'Đúng / Sai 4 ý (Bộ GD&ĐT)') +
        ' · ' + q.points + ' điểm</div>' +
        '<h2 style="margin:4px 0 0;">Câu ' + q.questionNumber + ' / ' + questions.length + '</h2>';

      qBodyEl.innerHTML = '';
      const kVal = answerKey[String(q.questionNumber)];
      if (q.type === 'mcq') {
        const g = document.createElement('div');
        g.className = 'mcq-grid';
        ['A', 'B', 'C', 'D'].forEach((opt) => {
          const cell = document.createElement('div');
          cell.className = 'choice-btn' + (kVal === opt ? ' selected' : '');
          cell.style.cssText = 'text-align:center;cursor:default;';
          cell.textContent = opt + (kVal === opt ? ' (Đáp án)' : '');
          g.appendChild(cell);
        });
        qBodyEl.appendChild(g);
      } else {
        ['a', 'b', 'c', 'd'].forEach((sub) => {
          const row = document.createElement('div');
          row.className = 'tf-row';
          const lbl = document.createElement('strong');
          lbl.className = 'mono';
          lbl.textContent = 'Ý ' + sub + ')';
          const val = kVal && typeof kVal === 'object' ? kVal[sub] : null;
          const badge = document.createElement('span');
          badge.textContent = val === true ? 'Đáp án: Đúng' : val === false ? 'Đáp án: Sai' : 'Chưa đặt';
          badge.style.color = val === true ? 'var(--ok)' : val === false ? 'var(--danger)' : 'var(--muted)';
          row.appendChild(lbl);
          row.appendChild(badge);
          qBodyEl.appendChild(row);
        });
      }

      if (prevBtn) prevBtn.disabled = pvQIdx === 0;
      if (nextBtn) nextBtn.style.display = pvQIdx < questions.length - 1 ? 'inline-flex' : 'none';
    }

    prevBtn?.addEventListener('click', function () {
      if (pvQIdx > 0) {
        pvQIdx--;
        renderPvQuestion();
      }
    });
    nextBtn?.addEventListener('click', function () {
      if (pvQIdx < questions.length - 1) {
        pvQIdx++;
        renderPvQuestion();
      }
    });

    renderPvQuestion();
  }

  // ---- 3. GIAO DIỆN LÀM BÀI TẬP CHO HỌC VIÊN ----
  const examRoot = document.getElementById('exam-workspace');
  if (examRoot) {
    const cfg = JSON.parse(examRoot.dataset.config || '{}');
    const assignmentId = cfg.assignmentId;
    const assignMode = cfg.mode || 'homework';
    const questions = cfg.questions || [];
    const images = cfg.images || [];
    const documents = cfg.documents || [];
    const generatedQuestions = cfg.generatedQuestions || [];
    let answers = cfg.answers || {};
    let currentIdx = 0;
    let submitted = false;

    const offsetMs = cfg.serverNow - Date.now();
    const timerEl = document.getElementById('countdown-timer');
    const qGridEl = document.getElementById('question-nav-grid');
    const qCardEl = document.getElementById('question-card-body');
    const qHeaderEl = document.getElementById('question-card-header');
    const prevBtn = /** @type {HTMLButtonElement} */ (document.getElementById('prev-q-btn'));
    const nextBtn = /** @type {HTMLButtonElement} */ (document.getElementById('next-q-btn'));
    const submitBtn = document.getElementById('submit-exam-btn');
    const saveStatusEl = document.getElementById('save-status');

    initMaterialViewer({
      images: images,
      documents: documents,
      generatedQuestions: generatedQuestions,
      typeTabsId: 'material-type-tabs',
      imgPanelId: 'image-viewer-panel',
      docPanelId: 'doc-viewer-panel',
      genPanelId: 'gen-viewer-panel',
      emptyPanelId: 'exam-empty-panel',
      imgId: 'exam-sheet-img',
      imgErrId: 'exam-img-error',
      imgRetryId: 'exam-img-retry',
      pageTabsId: 'image-page-tabs',
      zoomLblId: 'zoom-label',
      zoomInId: 'zoom-in-btn',
      zoomOutId: 'zoom-out-btn',
      docTabsId: 'doc-file-tabs',
      docSecTabsId: 'doc-section-tabs',
      docTitleId: 'doc-viewer-title',
      docMetaId: 'doc-viewer-meta',
      docContentId: 'doc-viewer-content',
      docDownloadId: 'doc-download-link',
      fontIncId: 'doc-font-inc',
      fontDecId: 'doc-font-dec',
      genListId: 'gen-questions-list',
      genMetaToggleId: 'gen-meta-toggle',
      genFontIncId: 'gen-font-inc',
      genFontDecId: 'gen-font-dec',
    });

    function isAnswered(q) {
      const val = answers[String(q.questionNumber)];
      if (!val) return false;
      if (q.type === 'mcq') return typeof val === 'string';
      return ['a', 'b', 'c', 'd'].every((k) => typeof val[k] === 'boolean');
    }

    let saveTimeout = null;
    function saveDraft() {
      if (submitted) return;
      if (saveTimeout) clearTimeout(saveTimeout);
      if (saveStatusEl) saveStatusEl.textContent = 'Đang lưu...';
      saveTimeout = setTimeout(function () {
        fetch('api.php?action=save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignmentId: assignmentId, answers: answers }),
        })
          .then((r) => r.json())
          .then((res) => {
            if (submitted) return; // đã nộp rồi: lệnh lưu nháp đến muộn không được ghi đè màn hình kết quả
            if (res.expired) {
              if (res.score === undefined) { submitted = true; window.location.reload(); return; } // bài đã được nộp ở nơi khác
              showCompleted(res.score, res.maxScore, res.bestScore, true);
            } else if (saveStatusEl) {
              saveStatusEl.textContent = 'Đã lưu nháp';
            }
          })
          .catch(() => {});
      }, 450);
    }

    function showCompleted(score, maxScore, bestScore, auto) {
      submitted = true;
      const retryBtn = assignMode === 'practice'
        ? '<a class="btn" href="exam.php?id=' + encodeURIComponent(assignmentId) + '">Làm lại ôn luyện</a> '
        : '';
      const bestLine = assignMode === 'practice' && bestScore !== undefined && bestScore !== null
        ? '<div class="muted mono" style="margin-top:6px;">Cao nhất: ' + bestScore + ' / ' + maxScore + '</div>'
        : '';
      examRoot.innerHTML =
        '<div class="card" style="max-width:540px;margin:40px auto;text-align:center;">' +
        '<h2 style="margin-top:0;">' + (auto ? 'Hết giờ — Hệ thống đã tự động nộp bài' : 'Nộp bài thành công') + '</h2>' +
        '<p class="muted">' + (assignMode === 'practice' ? 'Chế độ Bài ôn luyện cho phép làm lại khi đề còn mở.' : 'Bài làm đã được khóa và ghi nhận kết quả.') + '</p>' +
        '<div style="margin:20px 0;padding:16px;border-radius:10px;background:var(--surface-2);border:1px solid var(--border);">' +
        '<div class="muted">Điểm số đạt được</div>' +
        '<div class="mono" style="font-size:28px;font-weight:700;color:var(--ok);">' + score + ' / ' + maxScore + '</div>' +
        bestLine +
        '</div>' +
        retryBtn +
        '<a class="btn ' + (retryBtn ? 'btn-secondary' : '') + '" href="student.php?page=history">Xem chi tiết lịch sử</a> ' +
        '<a class="btn btn-secondary" href="student.php">Về bài tập lớp</a>' +
        '</div>';
    }

    function submitExam(auto) {
      if (submitted) return;
      submitted = true;
      if (saveTimeout) { clearTimeout(saveTimeout); saveTimeout = null; }
      fetch('api.php?action=submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignmentId: assignmentId, answers: answers, autoSubmitted: auto }),
      })
        .then((r) => r.json())
        .then((res) => {
          showCompleted(res.score ?? 0, res.maxScore ?? 0, res.bestScore, res.autoSubmitted);
        })
        .catch(() => {
          submitted = false;
        });
    }

    function renderQuestion() {
      const q = questions[currentIdx];
      if (!q) return;

      qGridEl.innerHTML = '';
      questions.forEach((item, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = item.questionNumber;
        b.className = 'q-btn mono' + (idx === currentIdx ? ' active' : isAnswered(item) ? ' answered' : '');
        b.addEventListener('click', function () {
          currentIdx = idx;
          renderQuestion();
        });
        qGridEl.appendChild(b);
      });

      qHeaderEl.innerHTML =
        '<div class="muted">' +
        (q.type === 'mcq' ? 'Trắc nghiệm 4 phương án' : 'Đúng / Sai (4 ý a, b, c, d)') +
        ' · ' + q.points + ' điểm</div>' +
        '<h2 style="margin:4px 0 0;">Câu ' + q.questionNumber + ' / ' + questions.length + '</h2>';

      qCardEl.innerHTML = '';
      if (q.type === 'mcq') {
        const grid = document.createElement('div');
        grid.className = 'mcq-grid';
        ['A', 'B', 'C', 'D'].forEach((opt) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = opt;
          btn.className = 'choice-btn' + (answers[String(q.questionNumber)] === opt ? ' selected' : '');
          btn.addEventListener('click', function () {
            answers[String(q.questionNumber)] = opt;
            saveDraft();
            renderQuestion();
          });
          grid.appendChild(btn);
        });
        qCardEl.appendChild(grid);
      } else {
        const currentVal = answers[String(q.questionNumber)] && typeof answers[String(q.questionNumber)] === 'object'
          ? answers[String(q.questionNumber)]
          : { a: null, b: null, c: null, d: null };

        ['a', 'b', 'c', 'd'].forEach((sub) => {
          const row = document.createElement('div');
          row.className = 'tf-row';
          const lbl = document.createElement('strong');
          lbl.className = 'mono';
          lbl.textContent = 'Ý ' + sub + ')';
          row.appendChild(lbl);

          const group = document.createElement('div');
          group.style.cssText = 'display:flex;gap:8px;';

          const tBtn = document.createElement('button');
          tBtn.type = 'button';
          tBtn.textContent = 'Đúng';
          tBtn.className = 'tf-toggle ' + (currentVal[sub] === true ? 'selected-true' : '');
          tBtn.addEventListener('click', function () {
            currentVal[sub] = true;
            answers[String(q.questionNumber)] = Object.assign({}, currentVal);
            saveDraft();
            renderQuestion();
          });

          const fBtn = document.createElement('button');
          fBtn.type = 'button';
          fBtn.textContent = 'Sai';
          fBtn.className = 'tf-toggle ' + (currentVal[sub] === false ? 'selected-false' : '');
          fBtn.addEventListener('click', function () {
            currentVal[sub] = false;
            answers[String(q.questionNumber)] = Object.assign({}, currentVal);
            saveDraft();
            renderQuestion();
          });

          group.appendChild(tBtn);
          group.appendChild(fBtn);
          row.appendChild(group);
          qCardEl.appendChild(row);
        });
      }

      prevBtn.disabled = currentIdx === 0;
      nextBtn.style.display = currentIdx < questions.length - 1 ? 'inline-flex' : 'none';
    }

    prevBtn.addEventListener('click', function () {
      if (currentIdx > 0) {
        currentIdx--;
        renderQuestion();
      }
    });
    nextBtn.addEventListener('click', function () {
      if (currentIdx < questions.length - 1) {
        currentIdx++;
        renderQuestion();
      }
    });
    submitBtn.addEventListener('click', function () {
      submitExam(false);
    });

    const interval = setInterval(function () {
      if (submitted) {
        clearInterval(interval);
        return;
      }
      const left = cfg.effectiveDeadline - (Date.now() + offsetMs);
      if (left <= 0) {
        if (timerEl) timerEl.textContent = '00:00';
        clearInterval(interval);
        submitExam(true);
        return;
      }
      const totalSec = Math.floor(left / 1000);
      const h = Math.floor(totalSec / 3600);
      const m = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      const pad = (n) => String(n).padStart(2, '0');
      if (timerEl) {
        timerEl.textContent = h > 0 ? pad(h) + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
      }
    }, 500);

    renderQuestion();
  }

  // ---- 4. TRAO ĐỔI GIỮA GIÁO VIÊN VÀ HỌC VIÊN ----
  const msgRoot = document.getElementById('msg-workspace');
  if (msgRoot) {
    const myUserId = msgRoot.dataset.userid || '';
    const roomsListEl = document.getElementById('msg-rooms-list');
    const headerEl = document.getElementById('msg-active-header');
    const msgBoxEl = document.getElementById('msg-messages-box');
    const sendForm = /** @type {HTMLFormElement | null} */ (document.getElementById('msg-send-form'));
    const msgInput = /** @type {HTMLInputElement | null} */ (document.getElementById('msg-input'));
    const refreshBtn = document.getElementById('msg-refresh-btn');

    let rooms = [];
    let activeRoom = null;

    function fmtClock(ms) {
      const d = new Date(ms);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return hh + ':' + mm;
    }

    function renderRooms() {
      if (!roomsListEl) return;
      roomsListEl.innerHTML = '';
      rooms.forEach((r) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chat-room-btn' + (activeRoom && activeRoom.roomKey === r.roomKey ? ' active' : '');
        const t = document.createElement('div');
        t.style.fontWeight = '600';
        t.textContent = r.title;
        const sub = document.createElement('div');
        sub.className = 'muted';
        sub.style.fontSize = '12px';
        sub.textContent = r.lastMessage || r.subtitle;
        btn.appendChild(t);
        btn.appendChild(sub);
        btn.addEventListener('click', function () {
          activeRoom = r;
          renderRooms();
          loadMessages();
        });
        roomsListEl.appendChild(btn);
      });
    }

    function renderMessages(msgs) {
      if (!msgBoxEl) return;
      const atBottom = msgBoxEl.scrollHeight - msgBoxEl.scrollTop - msgBoxEl.clientHeight < 60;
      msgBoxEl.innerHTML = '';
      if (!msgs.length) {
        const empty = document.createElement('div');
        empty.className = 'muted';
        empty.style.padding = '24px 0';
        empty.style.textAlign = 'center';
        empty.textContent = 'Chưa có tin nhắn nào trong hội thoại này.';
        msgBoxEl.appendChild(empty);
        return;
      }
      msgs.forEach((m) => {
        const mine = m.senderId === myUserId;
        const wrap = document.createElement('div');
        wrap.className = 'chat-msg-row ' + (mine ? 'mine' : 'other');

        const meta = document.createElement('div');
        meta.className = 'muted';
        meta.style.fontSize = '11px';
        meta.textContent = m.senderName + (m.senderRole === 'teacher' ? ' (Giáo viên)' : '') + ' · ' + fmtClock(m.createdAt);

        const bubble = document.createElement('div');
        bubble.className = 'chat-bubble ' + (mine ? 'mine' : 'other');
        bubble.textContent = m.content;

        wrap.appendChild(meta);
        wrap.appendChild(bubble);
        msgBoxEl.appendChild(wrap);
      });
      if (atBottom) {
        msgBoxEl.scrollTop = msgBoxEl.scrollHeight;
      }
    }

    function loadMessages() {
      if (!activeRoom) return;
      if (headerEl) {
        headerEl.innerHTML = '';
        const st = document.createElement('strong');
        st.textContent = activeRoom.title;
        const sb = document.createElement('span');
        sb.className = 'muted';
        sb.style.marginLeft = '8px';
        sb.textContent = activeRoom.subtitle;
        headerEl.appendChild(st);
        headerEl.appendChild(sb);
      }

      const qs = activeRoom.roomType === 'class'
        ? 'roomType=class&classId=' + encodeURIComponent(activeRoom.classId || '')
        : 'roomType=direct&studentId=' + encodeURIComponent(activeRoom.studentId || '');

      fetch('api.php?action=msg_list&' + qs)
        .then((r) => r.json())
        .then((res) => {
          renderMessages(res.messages || []);
        })
        .catch(() => {});
    }

    function loadRooms() {
      fetch('api.php?action=msg_rooms')
        .then((r) => r.json())
        .then((res) => {
          rooms = res.rooms || [];
          if (!activeRoom && rooms.length) {
            activeRoom = rooms[0];
            loadMessages();
          }
          renderRooms();
        })
        .catch(() => {});
    }

    if (sendForm && msgInput) {
      sendForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!activeRoom) return;
        const text = msgInput.value.trim();
        if (!text) return;
        msgInput.value = '';
        fetch('api.php?action=msg_send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomType: activeRoom.roomType,
            classId: activeRoom.classId,
            studentId: activeRoom.studentId,
            content: text,
          }),
        })
          .then((r) => r.json())
          .then(() => {
            loadMessages();
            loadRooms();
          })
          .catch(() => {});
      });
    }

    refreshBtn?.addEventListener('click', function () {
      loadRooms();
      if (activeRoom) loadMessages();
    });

    loadRooms();
    setInterval(function () {
      if (document.hidden) return;
      if (activeRoom) loadMessages();
      loadRooms();
    }, 15000);
  }
  // Cho các trang khác (vd. nhập học viên) dùng lại bộ đọc file Excel/CSV
  window.LHS = window.LHS || {};
  window.LHS.extractGrid = extractGridFromAnyFileClient;
})();
