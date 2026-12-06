// Bảng nhập nhiều từ cùng lúc (giống Excel): Tab/Enter/phím mũi tên di chuyển, dán từ Excel, xem lại trước khi lưu.
// Dùng: <div data-vgrid data-rows="6" data-existing='["cat","dog"]' data-require="1" data-label="Thêm {n} từ"></div> trong một <form>.
// Khi gửi form, bảng điền ô ẩn name="words_json" = [{w,m,i,e},...] (server đọc ở learn_rows_from_post).
(function () {
  'use strict';

  var COLS = [
    { k: 'w', label: 'Từ', ph: 'cat', cls: 'vg-w' },
    { k: 'm', label: 'Nghĩa', ph: 'con mèo', cls: 'vg-m' },
    { k: 'i', label: 'Phiên âm', ph: '/kæt/', cls: 'vg-i' },
    { k: 'e', label: 'Câu ví dụ', ph: 'The cat is sleeping.', cls: 'vg-e' }
  ];
  var KEYS = COLS.map(function (c) { return c.k; });
  var MAXLEN = { w: 120, m: 255, i: 120, e: 500 };
  var HEAD_W = ['từ', 'tu', 'word', 'từ vựng', 'vocabulary', 'english', 'tiếng anh'];
  var HEAD_M = ['nghĩa', 'nghia', 'meaning', 'vietnamese', 'tiếng việt', 'nghĩa tiếng việt'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function isIpa(s) { return /^[\/\[].*[\/\]]$/.test(s); }

  /** Tách văn bản dán vào thành các dòng, mỗi dòng là mảng ô (Tab của Excel, hoặc dấu | của định dạng cũ) */
  function parseText(text) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    while (lines.length && !lines[0].trim()) lines.shift();
    return lines.map(function (line) {
      var cells = line.indexOf('\t') >= 0 ? line.split('\t') : (line.indexOf('|') >= 0 ? line.split('|') : [line]);
      return cells.map(clean);
    });
  }

  /** Đưa một dòng ô vào đúng cột. startCol > 0: dán giữa bảng thì điền theo vị trí cột đang đứng */
  function mapCells(cells, startCol) {
    var o = { w: null, m: null, i: null, e: null };
    if (startCol > 0) {
      cells.forEach(function (c, k) { if (startCol + k < 4) o[KEYS[startCol + k]] = c; });
      return o;
    }
    var ipaAt = -1;
    cells.forEach(function (c, k) { if (ipaAt < 0 && k > 0 && isIpa(c)) ipaAt = k; });
    if (ipaAt >= 0) {
      // có ô giống phiên âm /.../ thì đó là phiên âm, các ô còn lại theo thứ tự Từ, Nghĩa, Ví dụ
      var rest = cells.filter(function (_, k) { return k !== ipaAt; });
      return { w: rest[0] || '', m: rest[1] || '', i: cells[ipaAt], e: rest[2] || '' };
    }
    if (cells.length === 3) return { w: cells[0], m: cells[1], i: '', e: cells[2] }; // "từ | nghĩa | câu ví dụ"
    return { w: cells[0] || '', m: cells[1] || '', i: cells[2] || '', e: cells[3] || '' };
  }

  function isHeaderRow(cells) {
    if (cells.length < 2) return false;
    var a = cells[0].toLowerCase(), b = cells.slice(1).join('|').toLowerCase();
    return HEAD_W.indexOf(a) >= 0 && HEAD_M.some(function (h) { return b.indexOf(h) >= 0; });
  }

  function mount(root) {
    var form = root.closest('form');
    if (!form) return;
    var startRows = Math.max(3, parseInt(root.getAttribute('data-rows'), 10) || 6);
    var existing = [];
    try { existing = JSON.parse(root.getAttribute('data-existing') || '[]'); } catch (e) { existing = []; }
    var existSet = {};
    existing.forEach(function (w) { existSet[clean(w).toLowerCase()] = true; });
    var needOne = root.getAttribute('data-require') === '1';
    var labelTpl = root.getAttribute('data-label') || '';
    var labelEmpty = root.getAttribute('data-label-empty') || '';
    var submitBtn = form.querySelector('[data-vg-submit]');

    root.classList.add('vg');
    root.innerHTML =
      '<div class="vg-bar"><button type="button" class="btn btn-secondary btn-sm" data-vg="paste" aria-expanded="false">📋 Dán từ Excel hoặc văn bản</button>'
      + '<span class="vg-hint muted">Tab: sang ô kế · Enter: xuống dòng dưới · dán cả bảng Excel vào ô đầu tiên</span></div>'
      + '<div class="vg-paste" hidden><textarea rows="5" aria-label="Dán danh sách từ" placeholder="cat\tcon mèo\t/kæt/\tThe cat is sleeping.&#10;dog | con chó | /dɔːɡ/ | My dog likes to run."></textarea>'
      + '<div class="vg-paste-act"><button type="button" class="btn btn-sm" data-vg="apply">Điền vào bảng</button><button type="button" class="btn btn-secondary btn-sm" data-vg="cancel">Hủy</button>'
      + '<small class="muted">Mỗi dòng 1 từ. Cột cách nhau bằng Tab (từ Excel) hoặc dấu |. Phiên âm nhận ra nhờ dấu / /.</small></div></div>'
      + '<div class="vg-scroll"><div class="vg-table" role="grid">'
      + '<div class="vg-row vg-head" role="row"><span class="vg-n">#</span>' + COLS.map(function (c) { return '<span class="' + c.cls + '">' + c.label + (c.k === 'i' || c.k === 'e' ? ' <small>(tùy chọn)</small>' : '') + '</span>'; }).join('') + '<span class="vg-x"></span></div>'
      + '<div class="vg-body"></div></div></div>'
      + '<div class="vg-foot"><button type="button" class="btn btn-secondary btn-sm" data-vg="add">＋ Thêm dòng</button>'
      + '<button type="button" class="btn btn-secondary btn-sm" data-vg="trim">Xóa dòng trống</button><span class="vg-count" aria-live="polite"></span></div>'
      + '<div class="vg-review" aria-live="polite"></div>'
      + '<input type="hidden" name="words_json" value="">';

    var body = root.querySelector('.vg-body');
    var review = root.querySelector('.vg-review');
    var countEl = root.querySelector('.vg-count');
    var pastePanel = root.querySelector('.vg-paste');
    var pasteTa = pastePanel.querySelector('textarea');
    var pasteBtn = root.querySelector('[data-vg="paste"]');
    var hidden = root.querySelector('input[name="words_json"]');
    var raf = 0;

    function rowEls() { return Array.prototype.slice.call(body.querySelectorAll('.vg-row')); }
    function addRow(vals) {
      var r = document.createElement('div');
      r.className = 'vg-row';
      r.setAttribute('role', 'row');
      r.innerHTML = '<span class="vg-n"></span>' + COLS.map(function (c) {
        return '<input type="text" class="' + c.cls + '" data-k="' + c.k + '" maxlength="' + MAXLEN[c.k] + '" placeholder="' + esc(c.ph) + '" autocomplete="off" spellcheck="false" aria-label="' + c.label + '">';
      }).join('') + '<button type="button" class="vg-x" data-vg="del" tabindex="-1" aria-label="Xóa dòng" title="Xóa dòng">×</button>';
      if (vals) KEYS.forEach(function (k) { if (vals[k] != null) r.querySelector('[data-k="' + k + '"]').value = vals[k]; });
      body.appendChild(r);
      return r;
    }
    function ensureRows(n) { while (rowEls().length < n) addRow(); }
    function valsOf(r) {
      var o = {};
      KEYS.forEach(function (k) { o[k] = clean(r.querySelector('[data-k="' + k + '"]').value); });
      return o;
    }
    function isEmpty(v) { return !v.w && !v.m && !v.i && !v.e; }
    function focusCell(r, k, select) {
      var el = r && r.querySelector('[data-k="' + k + '"]');
      if (el) { el.focus(); if (select) el.select(); }
    }

    function refresh() {
      raf = 0;
      var rows = rowEls();
      var valid = [], bad = [], dups = {}, firstSeen = {}, inSet = [], noEx = 0, ipaFix = 0, badIdx = [];
      rows.forEach(function (r, idx) {
        var v = valsOf(r);
        r.querySelector('.vg-n').textContent = idx + 1;
        var empty = isEmpty(v), incomplete = !empty && (!v.w || !v.m);
        var lw = v.w.toLowerCase();
        var dupSet = !!v.w && !!existSet[lw];
        r.classList.toggle('is-bad', incomplete);
        r.classList.toggle('is-dup', dupSet);
        if (incomplete) { bad.push(idx + 1); badIdx.push(r); }
        if (empty || incomplete) return;
        valid.push(v);
        if (dupSet) inSet.push(v.w);
        if (firstSeen[lw] !== undefined) { dups[v.w] = (dups[v.w] || [firstSeen[lw] + 1]).concat(idx + 1); } else firstSeen[lw] = idx;
        if (v.e && v.e.toLowerCase().indexOf(lw) < 0) noEx++;
        if (v.i && !isIpa(v.i)) ipaFix++;
      });
      var n = valid.length;
      countEl.textContent = n ? n + ' từ hợp lệ' : 'Chưa có từ nào';
      var h = '';
      if (bad.length) h += '<div class="vg-msg is-err">⚠ Dòng ' + esc(bad.join(', ')) + ' thiếu <b>Từ</b> hoặc <b>Nghĩa</b> nên sẽ bị bỏ qua khi lưu.</div>';
      var dk = Object.keys(dups);
      if (dk.length) h += '<div class="vg-msg is-warn">Trùng trong bảng: ' + dk.map(function (w) { return '<b>' + esc(w) + '</b> (dòng ' + dups[w].join(', ') + ')'; }).join('; ') + '.</div>';
      if (inSet.length) h += '<div class="vg-msg is-warn">Đã có trong bộ từ: ' + inSet.map(function (w) { return '<b>' + esc(w) + '</b>'; }).join(', ') + '. <button type="button" class="vg-link" data-vg="drop-exist">Xóa các dòng đã có</button></div>';
      if (n && noEx) h += '<div class="vg-msg">ℹ ' + noEx + ' câu ví dụ không chứa đúng từ, nên từ đó chỉ có dạng trắc nghiệm (không có dạng điền từ và sắp xếp câu).</div>';
      if (ipaFix) h += '<div class="vg-msg">ℹ ' + ipaFix + ' phiên âm chưa có dấu / /, hệ thống sẽ tự thêm.</div>';
      if (n) {
        var shown = valid.slice(0, 14).map(function (v) { return '<span class="vg-chip">' + esc(v.w) + '</span>'; }).join('');
        h += '<div class="vg-chips"><span class="muted">Sẽ lưu:</span> ' + shown + (n > 14 ? '<span class="vg-chip is-more">+' + (n - 14) + '</span>' : '') + '</div>';
      }
      review.innerHTML = h;
      var json = valid.map(function (v) { return { w: v.w, m: v.m, i: v.i, e: v.e }; });
      // gửi cả dòng thiếu để server đếm "bỏ qua"; dòng trống thì bỏ
      var all = [];
      rows.forEach(function (r) { var v = valsOf(r); if (!isEmpty(v)) all.push({ w: v.w, m: v.m, i: v.i, e: v.e }); });
      hidden.value = all.length ? JSON.stringify(all) : '';
      if (submitBtn) {
        if (labelTpl) submitBtn.textContent = (n === 0 && labelEmpty) ? labelEmpty : labelTpl.replace('{n}', n);
        submitBtn.disabled = needOne && n === 0;
      }
      root.setAttribute('data-valid', String(json.length));
      root.__badRows = badIdx;
    }
    function schedule() { if (!raf) raf = window.requestAnimationFrame(refresh); }

    /** Điền các dòng đã tách vào bảng từ ô (row, col) */
    function fillFrom(parsed, startRow, startCol) {
      if (parsed.length && startCol === 0 && isHeaderRow(parsed[0])) parsed = parsed.slice(1);
      if (!parsed.length) return 0;
      ensureRows(startRow + parsed.length);
      var rows = rowEls();
      parsed.forEach(function (cells, k) {
        var m = mapCells(cells, startCol);
        var r = rows[startRow + k];
        KEYS.forEach(function (key) { if (m[key] != null) r.querySelector('[data-k="' + key + '"]').value = m[key]; });
      });
      schedule();
      return parsed.length;
    }

    // ----- nhập liệu -----
    body.addEventListener('input', schedule);
    body.addEventListener('keydown', function (ev) {
      var inp = ev.target.closest('input[data-k]');
      if (!inp) return;
      var r = inp.closest('.vg-row'), rows = rowEls(), idx = rows.indexOf(r), k = inp.getAttribute('data-k');
      if (ev.key === 'Enter') {
        ev.preventDefault();
        if (idx === rows.length - 1) { addRow(); rows = rowEls(); }
        focusCell(rows[idx + 1], k, true);
        schedule();
      } else if (ev.key === 'ArrowDown' && idx < rows.length - 1) {
        ev.preventDefault(); focusCell(rows[idx + 1], k, true);
      } else if (ev.key === 'ArrowUp' && idx > 0) {
        ev.preventDefault(); focusCell(rows[idx - 1], k, true);
      } else if (ev.key === 'Tab' && !ev.shiftKey && idx === rows.length - 1 && k === 'e') {
        addRow(); schedule(); // Tab ở ô cuối cùng thì mở thêm dòng mới
      }
    });
    body.addEventListener('paste', function (ev) {
      var inp = ev.target.closest('input[data-k]');
      if (!inp) return;
      var text = (ev.clipboardData || window.clipboardData).getData('text');
      if (!text || !/[\t\n]|\|/.test(text.replace(/\n+$/, ''))) return; // dán một cụm chữ thường vào một ô: để trình duyệt xử lý
      ev.preventDefault();
      var r = inp.closest('.vg-row');
      fillFrom(parseText(text), rowEls().indexOf(r), KEYS.indexOf(inp.getAttribute('data-k')));
    });
    root.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-vg]');
      if (!b) return;
      var act = b.getAttribute('data-vg');
      if (act === 'del') {
        var r = b.closest('.vg-row');
        if (rowEls().length > 3) r.remove(); else KEYS.forEach(function (k) { r.querySelector('[data-k="' + k + '"]').value = ''; });
        schedule();
      } else if (act === 'add') {
        var nr = addRow(); focusCell(nr, 'w'); schedule();
      } else if (act === 'trim') {
        rowEls().forEach(function (r) { if (isEmpty(valsOf(r)) && rowEls().length > 3) r.remove(); });
        schedule();
      } else if (act === 'paste') {
        var open = pastePanel.hidden;
        pastePanel.hidden = !open;
        pasteBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) pasteTa.focus();
      } else if (act === 'cancel') {
        pastePanel.hidden = true; pasteBtn.setAttribute('aria-expanded', 'false'); pasteTa.value = '';
      } else if (act === 'apply') {
        var parsed = parseText(pasteTa.value);
        if (!parsed.length) { pasteTa.focus(); return; }
        // thêm sau dòng có chữ cuối cùng, không ghi đè nội dung đang có
        var rows = rowEls(), last = -1;
        rows.forEach(function (r, i) { if (!isEmpty(valsOf(r))) last = i; });
        var n = fillFrom(parsed, last + 1, 0);
        pasteTa.value = ''; pastePanel.hidden = true; pasteBtn.setAttribute('aria-expanded', 'false');
        if (n) focusCell(rowEls()[Math.min(rowEls().length - 1, last + 1)], 'w');
      } else if (act === 'drop-exist') {
        rowEls().forEach(function (r) { if (r.classList.contains('is-dup') && rowEls().length > 3) r.remove(); else if (r.classList.contains('is-dup')) KEYS.forEach(function (k) { r.querySelector('[data-k="' + k + '"]').value = ''; }); });
        schedule();
      }
    });

    form.addEventListener('submit', function (ev) {
      refresh();
      var bads = root.__badRows || [];
      var n = parseInt(root.getAttribute('data-valid'), 10) || 0;
      if (needOne && n === 0) { ev.preventDefault(); var f = rowEls()[0]; focusCell(f, 'w'); return; }
      if (bads.length && !window.confirm('Có ' + bads.length + ' dòng thiếu Từ hoặc Nghĩa sẽ bị bỏ qua. Vẫn lưu các dòng còn lại?')) {
        ev.preventDefault();
        focusCell(bads[0], bads[0].querySelector('[data-k="w"]').value ? 'm' : 'w');
      }
    });

    ensureRows(startRows);
    refresh();
  }

  document.querySelectorAll('[data-vgrid]').forEach(mount);
})();
