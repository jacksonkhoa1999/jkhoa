// Trang "Nhập câu hỏi": mỗi câu một ô riêng, chèn ảnh, chọn đáp án, dán hàng loạt, đẩy lên ngân hàng.
(function () {
  'use strict';
  const root = document.getElementById('bank-composer');
  if (!root) return;

  let cfg = {};
  try { cfg = JSON.parse(document.getElementById('bank-cfg').textContent || '{}'); } catch (e) { cfg = {}; }
  const EDIT = cfg.mode === 'edit';
  const cardsEl = document.getElementById('bk-cards');
  const statusEl = document.getElementById('bk-bar-status');
  const pushAllBtn = document.getElementById('bk-push-all');
  const LEVELS = [['nb', 'Nhận biết', 'Nhận biết'], ['th', 'Thông hiểu', 'Thông hiểu'], ['vd', 'Vận dụng', 'Vận dụng'], ['vdc', 'HSG', 'Vận dụng cao (HSG)']];
  const MAX_IMG = 5 * 1024 * 1024;
  let seq = 0;

  // ---------- tiện ích ----------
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
  const strip = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  function imgUrl(name) { return 'api.php?action=image&file=' + encodeURIComponent(name); }
  function defaults() {
    const g = (id) => document.getElementById(id);
    const checked = (name, fb) => { const r = document.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : fb; };
    return {
      topic: g('df-topic') ? g('df-topic').value.trim() : '',
      code: g('df-code') ? g('df-code').value.trim() : '',
      level: checked('df-level', 'nb'),
      type: checked('df-type', 'mcq'),
      subject: 'Tiếng Anh',
    };
  }
  async function api(action, body) {
    const r = await fetch('api.php?action=' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    let j = {};
    try { j = await r.json(); } catch (e) { j = {}; }
    if (!r.ok) throw new Error(j.error || 'Máy chủ trả về lỗi ' + r.status + '. Hãy tải lại trang rồi thử lại.');
    return j;
  }

  // ---------- dựng một ô câu hỏi ----------
  function seg(name, items, value, cls, onChange) {
    const wrap = h('div', { class: 'seg ' + (cls || ''), role: 'radiogroup' });
    items.forEach((it) => {
      const inp = h('input', { type: 'radio', name: name, value: it[0] });
      if (it[0] === value) inp.checked = true;
      inp.addEventListener('change', () => onChange && onChange(it[0]));
      wrap.appendChild(h('label', { title: it[2] || it[1] }, [inp, h('span', { text: it[1] })]));
    });
    return wrap;
  }

  function buildAnswers(card, type, mem) {
    const box = card.querySelector('.qc-answers');
    box.innerHTML = '';
    const id = card.dataset.cid;
    if (type === 'mcq') {
      const opts = mem.opts || {};
      ['A', 'B', 'C', 'D'].forEach((k) => {
        const radio = h('input', { type: 'radio', name: 'ans-' + id, value: k, 'aria-label': 'Chọn ' + k + ' là đáp án đúng' });
        if (mem.ans === k) radio.checked = true;
        const txt = h('input', { type: 'text', class: 'qc-opt-text', 'data-k': k, placeholder: 'Phương án ' + k, maxlength: '500', autocomplete: 'off' });
        txt.value = opts[k] || '';
        box.appendChild(h('div', { class: 'qc-opt' }, [h('label', { class: 'pick', title: 'Bấm để chọn ' + k + ' là đáp án đúng' }, [radio, h('span', { text: k })]), txt]));
      });
      box.appendChild(h('p', { class: 'qc-hint', text: 'Bấm chữ cái bên trái để chọn đáp án đúng.' }));
    } else {
      const st = mem.stmts || {};
      ['a', 'b', 'c', 'd'].forEach((k) => {
        const txt = h('input', { type: 'text', class: 'qc-stmt-text', 'data-k': k, placeholder: 'Nội dung ý ' + k + ')', maxlength: '500', autocomplete: 'off' });
        txt.value = st[k] || '';
        const val = mem.tf ? mem.tf[k] : null;
        const group = h('div', { class: 'seg seg-tf', role: 'radiogroup', 'aria-label': 'Ý ' + k + ' đúng hay sai' });
        [['1', 'Đúng'], ['0', 'Sai']].forEach((p) => {
          const r = h('input', { type: 'radio', name: 'tf-' + id + '-' + k, value: p[0] });
          if (val === (p[0] === '1')) r.checked = true;
          group.appendChild(h('label', {}, [r, h('span', { text: p[1] })]));
        });
        box.appendChild(h('div', { class: 'qc-stmt' }, [h('span', { class: 'tf-key', text: k + ')' }), txt, group]));
      });
      box.appendChild(h('p', { class: 'qc-hint', text: 'Chọn Đúng hoặc Sai cho cả bốn ý.' }));
    }
  }

  // Đọc phần đáp án đang hiển thị (ABCD hoặc Đúng/Sai) và gộp vào bộ nhớ của ô để đổi loại không mất chữ đã gõ.
  function readMem(card) {
    const mem = card._mem = card._mem || { opts: {}, stmts: {}, tf: {}, ans: '' };
    if (card.querySelector('.qc-opt-text')) {
      mem.opts = {};
      card.querySelectorAll('.qc-opt-text').forEach((i) => { mem.opts[i.dataset.k] = i.value; });
      const a = card.querySelector('.qc-opt input[type=radio]:checked');
      mem.ans = a ? a.value : '';
    } else if (card.querySelector('.qc-stmt-text')) {
      mem.stmts = {}; mem.tf = {};
      card.querySelectorAll('.qc-stmt-text').forEach((i) => { mem.stmts[i.dataset.k] = i.value; });
      ['a', 'b', 'c', 'd'].forEach((k) => {
        const r = card.querySelector('input[name="tf-' + card.dataset.cid + '-' + k + '"]:checked');
        mem.tf[k] = r ? r.value === '1' : null;
      });
    }
    return mem;
  }

  function curType(card) { const r = card.querySelector('input[name="ty-' + card.dataset.cid + '"]:checked'); return r ? r.value : 'mcq'; }
  function curLevel(card) { const r = card.querySelector('input[name="lv-' + card.dataset.cid + '"]:checked'); return r ? r.value : 'nb'; }

  function setLevelAttr(card) { card.dataset.level = curLevel(card); }

  function readCard(card) {
    const type = curType(card);
    const item = {
      cid: card.dataset.cid,
      subject: card.querySelector('.qc-subject').value.trim() || 'Tiếng Anh',
      topic: card.querySelector('.qc-topic').value.trim(),
      code: card.querySelector('.qc-code').value.trim(),
      level: curLevel(card),
      type: type,
      prompt: card.querySelector('.qc-prompt').value.trim(),
      explanation: card.querySelector('.qc-expl').value.trim(),
      image: card.dataset.image || null,
    };
    const mem = readMem(card);
    if (type === 'mcq') { item.options = Object.assign({ A: '', B: '', C: '', D: '' }, mem.opts); item.answer = mem.ans; }
    else { item.statements = Object.assign({ a: '', b: '', c: '', d: '' }, mem.stmts); item.answer = { a: mem.tf.a, b: mem.tf.b, c: mem.tf.c, d: mem.tf.d }; }
    return item;
  }

  function validate(card) {
    if (card.dataset.uploading === '1') return 'Ảnh đang tải lên, đợi một chút rồi bấm Nhập.';
    const it = readCard(card);
    if (!it.topic) return 'Hãy nhập chủ đề cho câu hỏi.';
    if (!it.prompt && !it.image) return 'Hãy nhập nội dung câu hỏi hoặc chèn một hình ảnh.';
    if (it.type === 'mcq') {
      for (const k of ['A', 'B', 'C', 'D']) if (!String(it.options[k] || '').trim()) return 'Phương án ' + k + ' đang trống.';
      if (!it.answer) return 'Hãy bấm chọn đáp án đúng (A, B, C hoặc D).';
    } else {
      for (const k of ['a', 'b', 'c', 'd']) {
        if (!String(it.statements[k] || '').trim()) return 'Ý ' + k + ') đang trống.';
        if (it.answer[k] === null || it.answer[k] === undefined) return 'Hãy chọn Đúng hoặc Sai cho ý ' + k + ').';
      }
    }
    return '';
  }

  function setMsg(card, text, kind) {
    const m = card.querySelector('.qc-msg');
    m.textContent = text || '';
    m.className = 'qc-msg' + (kind ? ' is-' + kind : '');
    card.classList.toggle('is-error', kind === 'error');
  }

  function renumber() {
    let n = 0;
    cardsEl.querySelectorAll('.qcard').forEach((c) => {
      n++;
      c.querySelector('.qc-num').textContent = EDIT ? 'Câu hỏi' : 'Câu ' + n;
    });
    refreshBar();
  }

  function refreshBar() {
    const all = cardsEl.querySelectorAll('.qcard');
    const done = cardsEl.querySelectorAll('.qcard[data-state="done"]').length;
    const todo = all.length - done;
    if (!EDIT) {
      statusEl.textContent = all.length
        ? all.length + ' ô · ' + done + ' đã nhập · ' + todo + ' chưa nhập'
        : 'Chưa có ô nào. Bấm “Thêm câu hỏi” để bắt đầu.';
      if (pushAllBtn) {
        pushAllBtn.disabled = todo === 0;
        pushAllBtn.textContent = todo > 0 ? 'Nhập tất cả (' + todo + ')' : 'Nhập tất cả';
      }
    } else {
      statusEl.textContent = '';
    }
  }

  function addCard(data, afterEl) {
    data = data || {};
    const d = defaults();
    const id = 'c' + (++seq);
    const type = data.type || d.type;
    const level = data.level || d.level;
    const card = h('article', { class: 'qcard', 'data-cid': id, 'data-level': level });
    if (data.id) card.dataset.editId = data.id;
    if (data.image) card.dataset.image = data.image;

    const lvSeg = seg('lv-' + id, LEVELS, level, 'seg-level', () => { setLevelAttr(card); });
    const tySeg = seg('ty-' + id, [['mcq', 'ABCD', 'Trắc nghiệm ABCD'], ['tf4', 'Đúng / Sai', 'Đúng / Sai 4 ý']], type, 'seg-type', (v) => {
      buildAnswers(card, v, readMem(card));
    });

    const headTools = EDIT ? [] : [
      h('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-act': 'dup', text: 'Nhân bản' }),
      h('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-act': 'del', text: 'Xóa ô' }),
    ];
    const head = h('header', { class: 'qc-head' }, [h('span', { class: 'qc-num', text: 'Câu' }), lvSeg, tySeg, h('span', { class: 'qc-spacer' })].concat(headTools));

    const prompt = h('textarea', { class: 'qc-prompt', rows: '3', placeholder: 'Nhập nội dung câu hỏi...', maxlength: '4000' });
    prompt.value = data.prompt || '';
    const answers = h('div', { class: 'qc-answers' });

    const drop = h('div', { class: 'qc-drop', tabindex: '0', role: 'button', 'aria-label': 'Chèn hình ảnh cho câu hỏi' }, [
      h('strong', { text: 'Chèn hình ảnh' }),
      h('span', { class: 'muted', text: 'Bấm để chọn, kéo thả hoặc dán (Ctrl+V). JPG, PNG, WEBP, GIF tối đa 5MB.' }),
    ]);
    const fileIn = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', hidden: true });
    const thumb = h('div', { class: 'qc-thumb', hidden: true });

    const topic = h('input', { type: 'text', class: 'qc-topic', list: 'bank-topics', maxlength: '160', autocomplete: 'off', placeholder: 'Ví dụ: Grammar & Tenses' });
    topic.value = data.topic != null ? data.topic : d.topic;
    const code = h('input', { type: 'text', class: 'qc-code', list: 'bank-codes', maxlength: '60', autocomplete: 'off', placeholder: 'Không bắt buộc' });
    code.value = data.code != null ? data.code : d.code;
    const subject = h('input', { type: 'text', class: 'qc-subject', maxlength: '120', autocomplete: 'off' });
    subject.value = data.subject || d.subject;
    const expl = h('textarea', { class: 'qc-expl', rows: '2', maxlength: '2000', placeholder: 'Giải thích vì sao đáp án đúng (không bắt buộc)' });
    expl.value = data.explanation || '';

    const side = h('div', { class: 'qc-side' }, [
      drop, fileIn, thumb,
      h('label', {}, ['Chủ đề', topic]),
      h('label', {}, ['Mã đề / nhóm', code]),
      h('details', { class: 'qc-more' }, [h('summary', { text: 'Môn học và lời giải' }), h('label', {}, ['Môn học', subject]), h('label', {}, ['Lời giải', expl])]),
    ]);
    const body = h('div', { class: 'qc-body' }, [h('div', { class: 'qc-main' }, [prompt, answers]), side]);

    const pushBtn = h('button', { type: 'button', class: 'btn btn-sm', 'data-act': 'push', text: EDIT ? 'Lưu thay đổi' : 'Nhập' });
    const foot = h('footer', { class: 'qc-foot' }, [h('span', { class: 'qc-msg', role: 'status' }), pushBtn]);
    const doneBox = h('div', { class: 'qc-done', hidden: true }, [
      h('span', { class: 'qc-done-text' }),
      h('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-act': 'dup', text: 'Nhập câu tương tự' }),
      h('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-act': 'del', text: 'Bỏ ô' }),
    ]);
    card.appendChild(head); card.appendChild(body); card.appendChild(foot); card.appendChild(doneBox);

    // dữ liệu ban đầu của phần đáp án
    const mem = {};
    if (type === 'mcq') { mem.opts = data.options || {}; mem.ans = typeof data.answer === 'string' ? data.answer : ''; }
    else { mem.stmts = data.statements || {}; mem.tf = {}; ['a', 'b', 'c', 'd'].forEach((k) => { const v = data.answer && typeof data.answer === 'object' ? data.answer[k] : null; mem.tf[k] = v === null || v === undefined ? null : !!v; }); }
    card._mem = mem;
    buildAnswers(card, type, mem);
    if (data.image) showThumb(card, data.image);

    // gỡ trạng thái lỗi khi người dùng sửa
    card.addEventListener('input', () => { if (card.classList.contains('is-error')) setMsg(card, '', ''); refreshBar(); });
    card.addEventListener('change', (ev) => {
      if (ev.target && ev.target.type === 'file') return; // thông báo lỗi ảnh do uploadImage tự quản lý
      if (card.classList.contains('is-error')) setMsg(card, '', '');
    });

    // ảnh: bấm, kéo thả, dán
    drop.addEventListener('click', () => fileIn.click());
    drop.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fileIn.click(); } });
    fileIn.addEventListener('change', () => { if (fileIn.files && fileIn.files[0]) uploadImage(card, fileIn.files[0]); fileIn.value = ''; });
    ['dragenter', 'dragover'].forEach((t) => card.addEventListener(t, (ev) => { if (ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes('Files')) { ev.preventDefault(); card.classList.add('is-drag'); } }));
    ['dragleave', 'drop'].forEach((t) => card.addEventListener(t, (ev) => { if (t === 'dragleave' && card.contains(ev.relatedTarget)) return; card.classList.remove('is-drag'); }));
    card.addEventListener('drop', (ev) => {
      const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (f) { ev.preventDefault(); uploadImage(card, f); }
    });
    card.addEventListener('paste', (ev) => {
      const items = (ev.clipboardData && ev.clipboardData.items) || [];
      for (const it of items) {
        if (it.kind === 'file' && /^image\//.test(it.type)) { const f = it.getAsFile(); if (f) { ev.preventDefault(); uploadImage(card, f); return; } }
      }
    });

    if (afterEl && afterEl.parentNode === cardsEl) cardsEl.insertBefore(card, afterEl.nextSibling); else cardsEl.appendChild(card);
    renumber();
    return card;
  }

  // ---------- ảnh ----------
  function showThumb(card, name) {
    const t = card.querySelector('.qc-thumb');
    t.innerHTML = '';
    t.hidden = false;
    t.appendChild(h('img', { src: imgUrl(name), alt: 'Ảnh đã chèn', loading: 'lazy' }));
    t.appendChild(h('button', { type: 'button', class: 'btn btn-secondary btn-sm', 'data-act': 'rmimg', text: 'Bỏ ảnh' }));
    card.querySelector('.qc-drop').hidden = true;
  }
  function clearThumb(card) {
    const old = card.dataset.image;
    delete card.dataset.image;
    const t = card.querySelector('.qc-thumb');
    t.innerHTML = ''; t.hidden = true;
    card.querySelector('.qc-drop').hidden = false;
    if (old && !card.dataset.editId) api('bank_discard_image', { file: old }).catch(() => {});
  }
  async function uploadImage(card, file) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { setMsg(card, 'Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF.', 'error'); return; }
    if (file.size > MAX_IMG) { setMsg(card, 'Ảnh quá lớn (tối đa 5MB).', 'error'); return; }
    card.dataset.uploading = '1';
    card.classList.add('is-uploading');
    setMsg(card, 'Đang tải ảnh lên...', 'info');
    try {
      const fd = new FormData();
      fd.append('image', file, file.name || 'anh.png');
      const r = await fetch('api.php?action=bank_upload_image', { method: 'POST', body: fd });
      let j = {};
      try { j = await r.json(); } catch (e) { j = {}; }
      if (!r.ok || !j.filename) throw new Error(j.error || 'Tải ảnh thất bại, hãy thử lại.');
      if (card.dataset.image && card.dataset.image !== j.filename && !card.dataset.editId) api('bank_discard_image', { file: card.dataset.image }).catch(() => {});
      card.dataset.image = j.filename;
      showThumb(card, j.filename);
      setMsg(card, '', '');
    } catch (e) {
      setMsg(card, e.message, 'error');
    } finally {
      delete card.dataset.uploading;
      card.classList.remove('is-uploading');
    }
  }

  // ---------- đẩy lên ngân hàng ----------
  function markDone(card, item) {
    card.dataset.state = 'done';
    card.classList.remove('is-error');
    card.querySelector('.qc-body').hidden = true;
    card.querySelector('.qc-foot').hidden = true;
    card.querySelector('.qc-head').classList.add('is-compact');
    const box = card.querySelector('.qc-done');
    box.hidden = false;
    const label = (item.prompt || 'Câu hỏi có hình ảnh');
    const lvName = (LEVELS.find((l) => l[0] === item.level) || [])[2] || item.level;
    box.querySelector('.qc-done-text').textContent = 'Đã nhập (' + lvName + ', ' + (item.type === 'tf4' ? 'Đúng/Sai' : 'ABCD') + '): ' + (label.length > 90 ? label.slice(0, 90) + '…' : label);
    card._data = item;
    refreshBar();
  }

  async function pushCards(cards) {
    const ready = [];
    let firstBad = null;
    cards.forEach((c) => {
      if (c.dataset.state === 'done') return;
      const err = validate(c);
      if (err) { setMsg(c, err, 'error'); if (!firstBad) firstBad = c; return; }
      ready.push(c);
    });
    if (firstBad) firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (!ready.length) return { ok: 0, bad: firstBad ? 1 : 0 };

    ready.forEach((c) => { c.classList.add('is-busy'); setMsg(c, 'Đang nhập...', 'info'); });
    let okCount = 0;
    let badCount = firstBad ? 1 : 0;
    for (let i = 0; i < ready.length; i += 100) {
      const chunk = ready.slice(i, i + 100);
      const items = chunk.map(readCard);
      try {
        const res = await api('bank_bulk_add', { strict: true, questions: items });
        const byCid = {};
        (res.results || []).forEach((x) => { byCid[x.cid] = x; });
        chunk.forEach((c, k) => {
          c.classList.remove('is-busy');
          const r = byCid[c.dataset.cid];
          if (r && r.ok) { okCount++; setMsg(c, '', ''); markDone(c, items[k]); }
          else { badCount++; setMsg(c, (r && r.error) || 'Không nhập được câu này.', 'error'); }
        });
      } catch (e) {
        chunk.forEach((c) => { c.classList.remove('is-busy'); setMsg(c, e.message, 'error'); badCount++; });
      }
    }
    return { ok: okCount, bad: badCount };
  }

  async function saveEdit(card) {
    const err = validate(card);
    if (err) { setMsg(card, err, 'error'); return; }
    const item = readCard(card);
    item.id = card.dataset.editId;
    item.strict = true;
    card.classList.add('is-busy');
    setMsg(card, 'Đang lưu...', 'info');
    try {
      await api('bank_update', item);
      window.__bankLeaving = true;
      location.href = cfg.viewUrl + '&msg=saved';
    } catch (e) {
      card.classList.remove('is-busy');
      setMsg(card, e.message, 'error');
    }
  }

  // ---------- thao tác trên ô ----------
  cardsEl.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const card = btn.closest('.qcard');
    if (!card) return;
    const act = btn.dataset.act;
    if (act === 'push') {
      if (EDIT) { saveEdit(card); return; }
      btn.disabled = true;
      const res = await pushCards([card]);
      btn.disabled = false;
      if (res.ok) { toast('Đã nhập 1 câu vào ngân hàng.'); }
    } else if (act === 'dup') {
      const src = card.dataset.state === 'done' && card._data ? card._data : readCard(card);
      const data = Object.assign({}, src);
      delete data.cid; delete data.id;
      const nc = addCard(data, card);
      nc.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const p = nc.querySelector('.qc-prompt'); if (p) { p.focus(); p.select(); }
    } else if (act === 'del') {
      const hasWork = card.dataset.state !== 'done' && (card.querySelector('.qc-prompt').value.trim() || card.dataset.image);
      if (hasWork && !confirm('Xóa ô câu hỏi này? Nội dung đang nhập sẽ mất.')) return;
      if (card.dataset.state !== 'done' && card.dataset.image) api('bank_discard_image', { file: card.dataset.image }).catch(() => {});
      card.remove();
      renumber();
    } else if (act === 'rmimg') {
      clearThumb(card);
    }
  });

  function toast(text) {
    let t = document.getElementById('bk-toast');
    if (!t) { t = h('div', { id: 'bk-toast', class: 'bk-toast', role: 'status' }); document.body.appendChild(t); }
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 3200);
  }

  // ---------- thanh dưới cùng ----------
  document.getElementById('bk-add-one')?.addEventListener('click', () => {
    const c = addCard({});
    c.scrollIntoView({ behavior: 'smooth', block: 'center' });
    c.querySelector('.qc-prompt').focus();
  });
  document.getElementById('bk-add-five')?.addEventListener('click', () => {
    let last = null;
    for (let i = 0; i < 5; i++) last = addCard({});
    if (last) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  pushAllBtn?.addEventListener('click', async () => {
    pushAllBtn.disabled = true;
    const res = await pushCards(Array.from(cardsEl.querySelectorAll('.qcard')));
    refreshBar();
    if (res.ok && !res.bad) toast('Đã nhập ' + res.ok + ' câu vào ngân hàng.');
    else if (res.ok) toast('Đã nhập ' + res.ok + ' câu. ' + res.bad + ' ô cần sửa, xem thông báo đỏ trong ô.');
    else if (res.bad) toast('Chưa nhập được. Hãy sửa các ô có thông báo đỏ.');
  });

  // ---------- thiết lập chung ----------
  document.getElementById('df-apply')?.addEventListener('click', () => {
    const d = defaults();
    cardsEl.querySelectorAll('.qcard:not([data-state="done"])').forEach((c) => {
      if (d.topic) c.querySelector('.qc-topic').value = d.topic;
      c.querySelector('.qc-code').value = d.code;
      const lv = c.querySelector('input[name="lv-' + c.dataset.cid + '"][value="' + d.level + '"]');
      if (lv) { lv.checked = true; setLevelAttr(c); }
      const ty = c.querySelector('input[name="ty-' + c.dataset.cid + '"][value="' + d.type + '"]');
      if (ty && !ty.checked) { ty.checked = true; ty.dispatchEvent(new Event('change')); }
    });
    toast('Đã áp dụng cho các ô chưa nhập.');
  });

  // ---------- dán hàng loạt ----------
  function normLevel(t) {
    const v = strip(t);
    if (!v) return null;
    if (v === 'vdc' || v === 'hsg' || v.includes('van dung cao') || v.includes('hoc sinh gioi') || v === 'vd cao') return 'vdc';
    if (v === 'vd' || v.includes('van dung')) return 'vd';
    if (v === 'th' || v.includes('thong hieu')) return 'th';
    if (v === 'nb' || v.includes('nhan biet') || v === 'biet') return 'nb';
    return null;
  }
  function normType(t) {
    const v = strip(t);
    if (!v) return null;
    if (v.includes('tf') || v.includes('dung/sai') || v.includes('dung sai') || v.includes('true') || v.includes('4 y') || v === 'ds' || v === 'd/s') return 'tf4';
    if (v.includes('mcq') || v.includes('abcd') || v.includes('trac nghiem') || v === 'tn') return 'mcq';
    return null;
  }
  const TRUE_TOK = ['d', 'dung', 't', 'true', '1', 'x'];
  const FALSE_TOK = ['s', 'sai', 'f', 'false', '0'];
  function tfTok(t) { const v = strip(t).replace(/[^a-z0-9]/g, ''); if (TRUE_TOK.includes(v)) return true; if (FALSE_TOK.includes(v)) return false; return null; }

  function parseTable(lines) {
    const out = [];
    lines.forEach((ln) => {
      const delim = ln.includes('\t') ? '\t' : '|';
      const cols = ln.split(delim).map((c) => c.trim());
      if (cols.length < 6) return;
      const f0 = strip(cols[0]);
      if (['chu de', 'topic', 'mon', 'mon hoc', 'subject'].includes(f0)) return;
      let off = 0, subject;
      if (cols.length >= 10) { subject = cols[0]; off = 1; }
      const type = normType(cols[off + 2]) || 'mcq';
      const it = { subject: subject, topic: cols[off], level: normLevel(cols[off + 1]), type: type, prompt: cols[off + 3] };
      const c = cols.slice(off + 4, off + 8);
      const ans = cols[off + 8] || '';
      if (type === 'tf4') {
        it.statements = { a: c[0] || '', b: c[1] || '', c: c[2] || '', d: c[3] || '' };
        const toks = ans.split(/[\s,;/|\-]+/).filter(Boolean);
        it.answer = {};
        ['a', 'b', 'c', 'd'].forEach((k, i) => { const v = tfTok(toks[i] || ''); if (v !== null) it.answer[k] = v; });
      } else {
        it.options = { A: c[0] || '', B: c[1] || '', C: c[2] || '', D: c[3] || '' };
        const m = ans.toUpperCase().match(/[A-D]/);
        it.answer = m ? m[0] : '';
      }
      out.push(it);
    });
    return out;
  }

  function parseBlocks(lines) {
    const blocks = [];
    let cur = null;
    const reHeader = /^\s*(?:câu|cau|question|q)\s*\d+\s*[.:)\-]?\s*/i;
    const reAns = /^(?:đáp án|dap an|đ\/a|đa|answer|ans|key)\s*[:：\-]?\s*(.*)$/i;
    const reOpt = /^(\*{1,2})?\s*([A-Da-d])\s*[.):]\s*(.*)$/;
    lines.forEach((raw) => {
      const t = raw.trim();
      if (!t) { if (cur && (cur.opts.length || cur.ansLine !== null)) cur = null; return; }
      if (reHeader.test(t)) cur = null;
      if (!cur) { cur = { prompt: [], opts: [], ansLine: null, level: null }; blocks.push(cur); }
      let m = t.match(reAns);
      if (m && cur) { cur.ansLine = m[1]; return; }
      m = t.match(reOpt);
      if (m) {
        cur.opts.push({ star: !!m[1], letter: m[2], text: m[3].trim() });
        return;
      }
      if (cur.opts.length) { cur.opts[cur.opts.length - 1].text += ' ' + t; return; }
      cur.prompt.push(t);
    });
    return blocks.filter((b) => b.prompt.length || b.opts.length).map((b) => {
      let first = b.prompt[0] || '';
      first = first.replace(reHeader, '');
      first = first.replace(/[\[(]\s*(nb|th|vd|vdc|hsg)\s*[\])]/i, (all, tag) => { b.level = normLevel(tag); return ''; }).trim();
      b.prompt[0] = first;
      const it = { prompt: b.prompt.filter(Boolean).join('\n'), level: b.level };
      const lower = b.opts.length > 0 && b.opts.every((o) => o.letter === o.letter.toLowerCase());
      if (lower) {
        it.type = 'tf4';
        it.statements = {}; it.answer = {};
        const seen = {};
        b.opts.forEach((o, i) => {
          const k = o.letter.toLowerCase();
          if (seen[k]) return; seen[k] = true;
          let txt = o.text;
          let val = o.star ? true : null;
          const mk = txt.match(/\s*[(\[]\s*(đ|d|s|đúng|dung|sai|true|false|t|f)\s*[)\]]\s*$/i) || txt.match(/\s+[-–]\s*(đúng|dung|sai|true|false)\s*$/i);
          if (mk) { val = tfTok(mk[1]); txt = txt.slice(0, mk.index).trim(); }
          it.statements[k] = txt;
          if (val !== null) it.answer[k] = val;
        });
        if (b.ansLine) {
          const pairs = b.ansLine.match(/[a-d]\s*[-:=)]?\s*(?:đúng|dung|sai|true|false|đ|d|s|t|f)\b/gi);
          if (pairs) pairs.forEach((p) => { const mm = p.match(/^([a-d])\s*[-:=)]?\s*(.+)$/i); if (mm) { const v = tfTok(mm[2]); if (v !== null) it.answer[mm[1].toLowerCase()] = v; } });
          else {
            const toks = b.ansLine.split(/[\s,;/|\-]+/).filter(Boolean);
            ['a', 'b', 'c', 'd'].forEach((k, i) => { const v = tfTok(toks[i] || ''); if (v !== null && it.answer[k] === undefined) it.answer[k] = v; });
          }
        }
      } else {
        it.type = b.opts.length ? 'mcq' : null;
        it.options = {}; it.answer = '';
        b.opts.forEach((o) => { const k = o.letter.toUpperCase(); if (!(k in it.options)) it.options[k] = o.text; if (o.star && !it.answer) it.answer = k; });
        if (b.ansLine) { const m = b.ansLine.toUpperCase().match(/\b([A-D])\b/) || b.ansLine.toUpperCase().match(/([A-D])/); if (m) it.answer = m[1]; }
      }
      return it;
    });
  }

  function parsePasted(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const nonEmpty = lines.filter((l) => l.trim());
    if (!nonEmpty.length) return [];
    const tabular = nonEmpty.filter((l) => (l.includes('\t') ? l.split('\t').length : l.split('|').length) >= 6).length;
    if (tabular >= Math.ceil(nonEmpty.length * 0.6)) return parseTable(nonEmpty);
    return parseBlocks(lines);
  }

  const pasteText = document.getElementById('bk-paste-text');
  const pasteNote = document.getElementById('bk-paste-note');
  document.getElementById('bk-paste-file')?.addEventListener('change', (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { pasteNote.textContent = 'Tệp quá lớn (tối đa 2MB).'; pasteNote.className = 'muted is-bad'; return; }
    const rd = new FileReader();
    rd.onload = () => { pasteText.value = String(rd.result || ''); pasteNote.textContent = 'Đã mở “' + f.name + '”. Bấm “Tách thành các ô”.'; pasteNote.className = 'muted'; };
    rd.readAsText(f, 'utf-8');
    ev.target.value = '';
  });
  document.getElementById('bk-paste-go')?.addEventListener('click', () => {
    const items = parsePasted(pasteText.value || '');
    if (!items.length) { pasteNote.textContent = 'Không tách được câu nào. Kiểm tra lại cách viết theo hai ví dụ phía trên.'; pasteNote.className = 'muted is-bad'; return; }
    const limited = items.slice(0, 200);
    // bỏ ô trống ban đầu nếu chưa ai nhập gì
    cardsEl.querySelectorAll('.qcard').forEach((c) => { if (c.dataset.state !== 'done' && !c.querySelector('.qc-prompt').value.trim() && !c.dataset.image) c.remove(); });
    let missing = 0;
    let first = null;
    limited.forEach((it) => {
      const card = addCard(it);
      if (!first) first = card;
      const err = validate(card);
      if (err) { setMsg(card, err, 'warn'); missing++; }
    });
    pasteNote.className = 'muted';
    pasteNote.textContent = 'Đã tách ' + limited.length + ' câu' + (items.length > 200 ? ' (giới hạn 200 câu mỗi lần)' : '') + (missing ? '. ' + missing + ' ô còn thiếu, xem nhắc nhở màu cam.' : '. Kiểm tra rồi bấm Nhập.');
    pasteText.value = '';
    if (first) first.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('bk-paste').open = false;
  });

  // ---------- cảnh báo khi rời trang ----------
  window.addEventListener('beforeunload', (ev) => {
    if (window.__bankLeaving) return;
    const dirty = Array.from(cardsEl.querySelectorAll('.qcard')).some((c) => c.dataset.state !== 'done' && (c.querySelector('.qc-prompt').value.trim() || c.dataset.image));
    if (dirty) { ev.preventDefault(); ev.returnValue = ''; }
  });

  // ---------- khởi tạo ----------
  if (EDIT && cfg.edit) addCard(cfg.edit);
  else addCard({});
  refreshBar();
})();
