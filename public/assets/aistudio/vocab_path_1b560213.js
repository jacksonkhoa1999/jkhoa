// Trình sắp xếp đường học: nhóm bộ từ thành Phần, sắp thứ tự Cửa bằng nút lên/xuống, đổi tên Phần.
// Xem trước đúng như học sinh thấy: các bộ cùng tên Phần luôn nằm cạnh nhau; bộ dưới 4 từ chưa lên bản đồ.
(function () {
  'use strict';
  var form = document.getElementById('vpath-form');
  if (!form) return;
  var data;
  try { data = JSON.parse(form.getAttribute('data-items') || '[]'); } catch (e) { data = []; }
  var listEl = document.getElementById('vpath-list');
  var stateEl = document.getElementById('vpath-state');
  var saveBtn = document.getElementById('vpath-save');
  var classSel = document.getElementById('vpath-class');
  var partList = document.getElementById('vpath-parts');
  var MIN_WORDS = 4;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim().slice(0, 120); }

  /* groups: [{name, items:[item,...]}] theo thứ tự xuất hiện đầu tiên, giống cách server nhóm */
  var groups = [];
  function buildGroups() {
    var byName = {};
    data.forEach(function (it) {
      var n = norm(it.part);
      if (!byName[n]) { byName[n] = { name: n, items: [] }; groups.push(byName[n]); }
      byName[n].items.push(it);
    });
  }
  buildGroups();
  var initial = serialize();

  function serialize() {
    var ids = [], parts = {};
    groups.forEach(function (g) { g.items.forEach(function (it) { ids.push(it.id); parts[it.id] = g.name; }); });
    return JSON.stringify([ids, parts]);
  }
  function visible(it) {
    var c = classSel ? classSel.value : '';
    return !c || !it.class_id || it.class_id === c;
  }
  function visibleItems(g) { return g.items.filter(visible); }
  function visibleGroups() { return groups.filter(function (g) { return visibleItems(g).length; }); }

  function render() {
    var vg = visibleGroups();
    var partNo = 0, html = '';
    vg.forEach(function (g, gi) {
      var items = visibleItems(g);
      var eligible = items.filter(function (it) { return it.words >= MIN_WORDS; });
      var showNo = eligible.length > 0;
      if (showNo) partNo++;
      var door = 0;
      html += '<section class="vp-group" data-g="' + esc(g.name) + '"><div class="vp-group-head">'
        + '<span class="vp-part-no">' + (showNo ? 'Phần ' + partNo : 'Chưa lên bản đồ') + '</span>'
        + '<span class="vp-part-name' + (g.name ? '' : ' is-empty') + '">' + (g.name ? esc(g.name) : 'Chưa đặt tên Phần') + '</span>'
        + '<span class="vp-ctl"><button type="button" class="vp-btn vp-text" data-act="rename" data-g="' + esc(g.name) + '">Đổi tên</button>'
        + '<button type="button" class="vp-btn" data-act="gup" data-g="' + esc(g.name) + '" aria-label="Đưa cả Phần lên"' + (gi === 0 ? ' disabled' : '') + '>↑</button>'
        + '<button type="button" class="vp-btn" data-act="gdown" data-g="' + esc(g.name) + '" aria-label="Đưa cả Phần xuống"' + (gi === vg.length - 1 ? ' disabled' : '') + '>↓</button></span></div>'
        + '<ol class="vp-rows">';
      items.forEach(function (it, ii) {
        var ok = it.words >= MIN_WORDS;
        if (ok) door++;
        html += '<li class="vp-row' + (ok ? '' : ' is-short') + '" data-id="' + esc(it.id) + '">'
          + '<span class="vp-door">' + (ok ? 'Cửa ' + door : '—') + '</span>'
          + '<span class="vp-emoji" aria-hidden="true">' + esc(it.emoji) + '</span>'
          + '<span class="vp-main"><strong>' + esc(it.title) + '</strong><small>' + it.words + ' từ · ' + esc(it.class_name)
          + (ok ? '' : ' · <span class="warn">Chưa lên bản đồ: cần ít nhất ' + MIN_WORDS + ' từ</span>') + '</small></span>'
          + '<input type="text" class="vp-part-in" value="' + esc(g.name) + '" list="vpath-parts" maxlength="120" placeholder="Tên Phần" aria-label="Phần của ' + esc(it.title) + '" data-id="' + esc(it.id) + '">'
          + '<span class="vp-ctl"><button type="button" class="vp-btn" data-act="up" data-id="' + esc(it.id) + '" aria-label="Đưa lên"' + (ii === 0 ? ' disabled' : '') + '>↑</button>'
          + '<button type="button" class="vp-btn" data-act="down" data-id="' + esc(it.id) + '" aria-label="Đưa xuống"' + (ii === items.length - 1 ? ' disabled' : '') + '>↓</button></span></li>';
      });
      html += '</ol></section>';
    });
    if (!vg.length) html = '<div class="card empty-state"><strong>Chưa có bộ từ nào cho lớp này</strong><p class="muted">Tạo bộ từ ở tab “Bộ từ vựng”, rồi quay lại đây để sắp xếp.</p></div>';
    listEl.innerHTML = html;
    // gợi ý tên Phần đang có
    partList.innerHTML = groups.filter(function (g) { return g.name; }).map(function (g) { return '<option value="' + esc(g.name) + '"></option>'; }).join('');
    var dirty = serialize() !== initial;
    stateEl.textContent = dirty ? 'Có thay đổi chưa lưu' : 'Chưa có thay đổi';
    stateEl.classList.toggle('is-dirty', dirty);
    saveBtn.disabled = !dirty;
  }

  function findGroup(name) { for (var i = 0; i < groups.length; i++) if (groups[i].name === name) return groups[i]; return null; }
  function findItem(id) {
    for (var i = 0; i < groups.length; i++) {
      var idx = groups[i].items.findIndex(function (it) { return it.id === id; });
      if (idx >= 0) return { g: groups[i], idx: idx, it: groups[i].items[idx] };
    }
    return null;
  }

  function moveItem(id, dir) {
    var f = findItem(id);
    if (!f) return;
    var j = f.idx + dir;
    while (j >= 0 && j < f.g.items.length && !visible(f.g.items[j])) j += dir;
    if (j < 0 || j >= f.g.items.length) return;
    var t = f.g.items[f.idx];
    f.g.items[f.idx] = f.g.items[j];
    f.g.items[j] = t;
  }
  function moveGroup(name, dir) {
    var g = findGroup(name);
    if (!g) return;
    var i = groups.indexOf(g), j = i + dir;
    while (j >= 0 && j < groups.length && !visibleItems(groups[j]).length) j += dir;
    if (j < 0 || j >= groups.length) return;
    groups[i] = groups[j];
    groups[j] = g;
  }
  function setPart(id, name) {
    name = norm(name);
    var f = findItem(id);
    if (!f || f.g.name === name) return;
    f.g.items.splice(f.idx, 1);
    if (!f.g.items.length) groups.splice(groups.indexOf(f.g), 1);
    var target = findGroup(name);
    if (!target) { target = { name: name, items: [] }; groups.push(target); }
    target.items.push(f.it);
  }
  function renameGroup(oldName, newName) {
    newName = norm(newName);
    var g = findGroup(oldName);
    if (!g || oldName === newName) return;
    var other = findGroup(newName);
    if (other) { // gộp vào Phần có sẵn tên đó
      g.items.forEach(function (it) { other.items.push(it); });
      groups.splice(groups.indexOf(g), 1);
    } else {
      g.name = newName;
    }
  }

  listEl.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-act]');
    if (!b) return;
    var act = b.getAttribute('data-act');
    var focusId = b.getAttribute('data-id');
    if (act === 'up') moveItem(focusId, -1);
    else if (act === 'down') moveItem(focusId, 1);
    else if (act === 'gup') moveGroup(b.getAttribute('data-g'), -1);
    else if (act === 'gdown') moveGroup(b.getAttribute('data-g'), 1);
    else if (act === 'rename') {
      var cur = b.getAttribute('data-g');
      var nv = window.prompt('Tên mới của Phần (để trống nếu không đặt tên):', cur);
      if (nv === null) return;
      renameGroup(cur, nv);
    } else return;
    render();
    if (focusId && (act === 'up' || act === 'down')) {
      var again = listEl.querySelector('[data-act="' + act + '"][data-id="' + focusId.replace(/"/g, '') + '"]:not(:disabled)') || listEl.querySelector('.vp-row[data-id="' + focusId.replace(/"/g, '') + '"] .vp-btn:not(:disabled)');
      if (again) again.focus();
    }
  });
  listEl.addEventListener('change', function (ev) {
    var inp = ev.target.closest('.vp-part-in');
    if (!inp) return;
    var id = inp.getAttribute('data-id');
    setPart(id, inp.value);
    render();
    var row = listEl.querySelector('.vp-row[data-id="' + id.replace(/"/g, '') + '"] .vp-part-in');
    if (row) row.focus();
  });
  listEl.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && ev.target.classList.contains('vp-part-in')) { ev.preventDefault(); ev.target.blur(); }
  });
  if (classSel) classSel.addEventListener('change', render);

  form.addEventListener('submit', function () {
    form.querySelectorAll('input[data-gen]').forEach(function (n) { n.remove(); });
    var ids = [], parts = {};
    groups.forEach(function (g) { g.items.forEach(function (it) { ids.push(it.id); parts[it.id] = g.name; }); });
    ids.forEach(function (id) {
      var a = document.createElement('input');
      a.type = 'hidden'; a.name = 'ids[]'; a.value = id; a.setAttribute('data-gen', '1');
      form.appendChild(a);
      var p = document.createElement('input');
      p.type = 'hidden'; p.name = 'parts[' + id + ']'; p.value = parts[id]; p.setAttribute('data-gen', '1');
      form.appendChild(p);
    });
    initial = serialize(); // đã lưu: không cảnh báo khi chuyển trang
  });
  window.addEventListener('beforeunload', function (ev) {
    if (serialize() !== initial) { ev.preventDefault(); ev.returnValue = ''; }
  });

  render();
})();
