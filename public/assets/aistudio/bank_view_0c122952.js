// Trang "Ngân hàng": lọc nhanh, chọn nhiều để xóa, soạn cấu hình đề và rút thử ngẫu nhiên.
(function () {
  'use strict';
  const LV = { nb: 'Nhận biết', th: 'Thông hiểu', vd: 'Vận dụng', vdc: 'HSG' };
  const LV_FULL = { nb: 'Nhận biết', th: 'Thông hiểu', vd: 'Vận dụng', vdc: 'Vận dụng cao (HSG)' };

  function h(tag, attrs, kids) {
    const n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach((k) => {
      const v = attrs[k];
      if (v === false || v == null) return;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach((c) => { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  async function postJson(action, body) {
    const r = await fetch('api.php?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let j = {};
    try { j = await r.json(); } catch (e) { j = {}; }
    if (!r.ok) throw new Error(j.error || 'Máy chủ trả về lỗi ' + r.status + '. Hãy tải lại trang rồi thử lại.');
    return j;
  }
  const fmtPts = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

  // ---------- Bộ lọc ----------
  const filters = document.getElementById('bk-filters');
  if (filters) {
    filters.querySelectorAll('select, input[type=checkbox]').forEach((el) => el.addEventListener('change', () => filters.submit()));
    const q = document.getElementById('f-q');
    let t = null;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => { try { sessionStorage.setItem('bkFocusQ', '1'); } catch (e) { /* bỏ qua */ } filters.submit(); }, 700);
    });
    let refocus = false;
    try { refocus = sessionStorage.getItem('bkFocusQ') === '1'; sessionStorage.removeItem('bkFocusQ'); } catch (e) { refocus = false; }
    if (refocus && q.value) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  }

  // ---------- Chọn nhiều và xóa ----------
  const list = document.getElementById('bq-list');
  if (list) {
    const bar = document.getElementById('bk-selbar');
    const cnt = document.getElementById('bk-selcount');
    const all = document.getElementById('bk-checkall');
    const sels = () => Array.from(list.querySelectorAll('.bq-sel'));
    function refresh() {
      const on = sels().filter((c) => c.checked);
      bar.hidden = on.length === 0;
      cnt.textContent = 'Đã chọn ' + on.length + ' câu';
      list.querySelectorAll('.bq').forEach((a) => a.classList.toggle('is-picked', a.querySelector('.bq-sel').checked));
      if (all) all.checked = on.length > 0 && on.length === sels().length;
    }
    list.addEventListener('change', (ev) => { if (ev.target.classList.contains('bq-sel')) refresh(); });
    all?.addEventListener('change', () => { sels().forEach((c) => { c.checked = all.checked; }); refresh(); });
    document.getElementById('bk-selclear').addEventListener('click', () => { sels().forEach((c) => { c.checked = false; }); refresh(); });
    async function del(ids, label) {
      if (!ids.length) return;
      if (!confirm(label)) return;
      try { await postJson('bank_delete', { ids: ids }); location.reload(); }
      catch (e) { alert(e.message); }
    }
    document.getElementById('bk-seldel').addEventListener('click', () => {
      const ids = sels().filter((c) => c.checked).map((c) => c.value);
      del(ids, 'Xóa ' + ids.length + ' câu hỏi đã chọn khỏi ngân hàng? Các đề đã giao không bị ảnh hưởng.');
    });
    list.addEventListener('click', (ev) => {
      const b = ev.target.closest('.bq-del');
      if (b) del([b.dataset.id], 'Xóa câu hỏi này khỏi ngân hàng? Các đề đã giao không bị ảnh hưởng.');
    });
  }

  // ---------- Soạn cấu hình đề ----------
  const pform = document.getElementById('preset-form');
  if (pform) {
    let init = { rows: [] };
    try { init = JSON.parse(document.getElementById('preset-init').textContent || '{}'); } catch (e) { init = { rows: [] }; }
    const rowsEl = document.getElementById('preset-rows');
    const totalEl = document.getElementById('preset-total');
    const jsonEl = document.getElementById('preset-rows-json');
    let rows = (init.rows || []).map((r) => ({ topic: r.topic || '', level: r.level || 'nb', type: r.type || 'mcq', count: r.count || 1, pointsPerQuestion: r.pointsPerQuestion || 0.5 }));
    if (!rows.length) rows.push({ topic: '', level: 'nb', type: 'mcq', count: 5, pointsPerQuestion: 0.5 });

    function total() {
      let n = 0, s = 0;
      rows.forEach((r) => { const c = Math.max(0, parseInt(r.count, 10) || 0); n += c; s += c * (parseFloat(r.pointsPerQuestion) || 0); });
      totalEl.textContent = 'Tổng: ' + n + ' câu · ' + fmtPts(s) + ' điểm';
    }
    function render() {
      rowsEl.innerHTML = '';
      rows.forEach((r, i) => {
        const topic = h('input', { type: 'text', list: 'bank-topics', placeholder: 'Chủ đề', maxlength: '160', 'aria-label': 'Chủ đề dòng ' + (i + 1), autocomplete: 'off' });
        topic.value = r.topic;
        topic.addEventListener('input', () => { r.topic = topic.value; });
        const level = h('select', { 'aria-label': 'Mức độ dòng ' + (i + 1) });
        Object.keys(LV_FULL).forEach((k) => { const o = h('option', { value: k, text: LV_FULL[k] }); if (k === r.level) o.selected = true; level.appendChild(o); });
        level.addEventListener('change', () => { r.level = level.value; });
        const type = h('select', { 'aria-label': 'Loại câu dòng ' + (i + 1) });
        [['mcq', 'Trắc nghiệm ABCD'], ['tf4', 'Đúng / Sai 4 ý']].forEach((p) => { const o = h('option', { value: p[0], text: p[1] }); if (p[0] === r.type) o.selected = true; type.appendChild(o); });
        type.addEventListener('change', () => { r.type = type.value; });
        const count = h('input', { type: 'number', min: '1', max: '100', 'aria-label': 'Số câu dòng ' + (i + 1) });
        count.value = r.count;
        count.addEventListener('input', () => { r.count = count.value; total(); });
        const pts = h('input', { type: 'number', min: '0.05', max: '10', step: '0.05', 'aria-label': 'Điểm mỗi câu dòng ' + (i + 1) });
        pts.value = r.pointsPerQuestion;
        pts.addEventListener('input', () => { r.pointsPerQuestion = pts.value; total(); });
        const rm = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', text: 'Xóa dòng' });
        rm.disabled = rows.length <= 1;
        rm.addEventListener('click', () => { rows.splice(i, 1); render(); });
        rowsEl.appendChild(h('div', { class: 'prow' }, [
          h('label', { class: 'prow-topic' }, [h('span', { text: 'Chủ đề' }), topic]),
          h('label', {}, [h('span', { text: 'Mức độ' }), level]),
          h('label', {}, [h('span', { text: 'Loại câu' }), type]),
          h('label', { class: 'prow-num' }, [h('span', { text: 'Số câu' }), count]),
          h('label', { class: 'prow-num' }, [h('span', { text: 'Điểm/câu' }), pts]),
          rm,
        ]));
      });
      total();
    }
    document.getElementById('preset-add-row').addEventListener('click', () => {
      const last = rows[rows.length - 1] || {};
      rows.push({ topic: last.topic || '', level: last.level || 'nb', type: last.type || 'mcq', count: 3, pointsPerQuestion: last.pointsPerQuestion || 0.5 });
      render();
      const inputs = rowsEl.querySelectorAll('.prow-topic input');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });
    pform.addEventListener('submit', (ev) => {
      const clean = rows.filter((r) => String(r.topic).trim() && (parseInt(r.count, 10) || 0) >= 1);
      if (!clean.length) { ev.preventDefault(); alert('Cần ít nhất 1 dòng có chủ đề và số câu từ 1 trở lên.'); return; }
      jsonEl.value = JSON.stringify(clean.map((r) => ({ topic: String(r.topic).trim(), level: r.level, type: r.type, count: parseInt(r.count, 10), pointsPerQuestion: parseFloat(r.pointsPerQuestion) || 0.5 })));
    });
    render();
  }

  // ---------- Rút thử ----------
  const dlg = document.getElementById('draw-dialog');
  if (dlg) {
    let presets = [];
    try { presets = JSON.parse(document.getElementById('presets-data').textContent || '[]'); } catch (e) { presets = []; }
    const listEl = document.getElementById('draw-list');
    const infoEl = document.getElementById('draw-info');
    const titleEl = document.getElementById('draw-title');
    const againBtn = document.getElementById('draw-again');
    const useLink = document.getElementById('draw-use');
    let current = null;

    function render(res) {
      listEl.innerHTML = '';
      const st = res.stats || {};
      infoEl.textContent = 'Đã rút ' + (st.totalQuestions || 0) + ' câu: ' + (st.fromBankCount || 0) + ' từ ngân hàng' +
        (st.templateCount ? ', ' + st.templateCount + ' câu là khung mẫu vì ngân hàng chưa đủ câu' : '') + '. Mỗi lần rút cho một đề khác nhau.';
      (res.generatedQuestions || []).forEach((q) => {
        const key = (res.answerKey || {})[String(q.questionNumber)];
        const li = h('li', { class: 'draw-q' });
        li.appendChild(h('div', { class: 'draw-meta' }, [
          h('strong', { text: 'Câu ' + q.questionNumber }),
          h('span', { class: 'lvpill lv-' + q.level, text: LV[q.level] || q.level }),
          h('span', { class: 'muted', text: q.topic }),
          q.fromBank ? null : h('span', { class: 'avail is-short', text: 'Khung mẫu' }),
        ]));
        li.appendChild(h('p', { class: 'draw-prompt', text: q.prompt || '' }));
        if (q.image && /^[a-f0-9]{16,64}\.(jpg|png|webp|gif)$/.test(q.image)) {
          li.appendChild(h('img', { class: 'draw-img', src: 'api.php?action=image&file=' + encodeURIComponent(q.image), alt: 'Hình của câu ' + q.questionNumber, loading: 'lazy' }));
        }
        if (q.type === 'mcq' && q.options) {
          const ol = h('ol', { class: 'bq-opts' });
          ['A', 'B', 'C', 'D'].forEach((k) => {
            const ok = key === k;
            ol.appendChild(h('li', { class: ok ? 'is-ok' : '' }, [h('b', { text: k }), h('span', { text: q.options[k] || '' }), ok ? h('i', { class: 'bq-tick', text: '✓' }) : null]));
          });
          li.appendChild(ol);
        } else if (q.type === 'tf4' && q.statements) {
          const ol = h('ol', { class: 'bq-opts bq-tf' });
          ['a', 'b', 'c', 'd'].forEach((k) => {
            const v = key && key[k] === true;
            ol.appendChild(h('li', { class: v ? 'is-ok' : 'is-no' }, [h('b', { text: k + ')' }), h('span', { text: q.statements[k] || '' }), h('i', { class: 'bq-tag', text: v ? 'Đúng' : 'Sai' })]));
          });
          li.appendChild(ol);
        }
        listEl.appendChild(li);
      });
    }
    async function draw() {
      if (!current) return;
      againBtn.disabled = true;
      infoEl.textContent = 'Đang rút ngẫu nhiên...';
      listEl.innerHTML = '';
      try {
        const res = await postJson('matrix_generate', { matrix: current.rows, code: current.code || '' });
        render(res);
      } catch (e) {
        infoEl.textContent = e.message;
      } finally {
        againBtn.disabled = false;
      }
    }
    document.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-draw]');
      if (!b) return;
      current = presets.find((p) => p.id === b.dataset.draw);
      if (!current) return;
      titleEl.textContent = 'Rút thử: ' + current.name;
      useLink.href = 'teacher.php?page=editor&preset=' + encodeURIComponent(current.id);
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      draw();
    });
    againBtn.addEventListener('click', draw);
  }
})();
