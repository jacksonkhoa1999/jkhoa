// Xóa nhiều mục cùng lúc: "Xóa đã chọn" và "Xóa tất cả" (tất cả các mục đang hiển thị trong danh sách)
// Cách dùng: ô tick có class "bd-item" + data-bd="tên-nhóm"; thanh nút là form.bd-bar có data-bd cùng tên nhóm.
(function () {
  if (window.__lhsBulkDelete) return;
  window.__lhsBulkDelete = true;

  function visible(el) { return el.getClientRects().length > 0; }
  function items(scope) {
    return Array.from(document.querySelectorAll('.bd-item[data-bd="' + scope + '"]')).filter(visible);
  }
  function plain(s) {
    return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').trim().toLowerCase();
  }

  function refresh() {
    document.querySelectorAll('.bd-bar').forEach(function (bar) {
      var scope = bar.getAttribute('data-bd');
      var list = items(scope);
      var n = list.filter(function (c) { return c.checked; }).length;
      var cnt = bar.querySelector('[data-bd-count]');
      var tot = bar.querySelector('[data-bd-total]');
      var bSel = bar.querySelector('[data-bd-do="selected"]');
      var bAll = bar.querySelector('[data-bd-do="all"]');
      if (cnt) cnt.textContent = n;
      if (tot) tot.textContent = list.length;
      if (bSel) bSel.disabled = n === 0;
      if (bAll) bAll.disabled = list.length === 0;
      bar.classList.toggle('is-active', n > 0);
      document.querySelectorAll('[data-bd-all="' + scope + '"]').forEach(function (a) {
        a.checked = list.length > 0 && n === list.length;
        a.indeterminate = n > 0 && n < list.length;
      });
    });
  }

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t && t.matches && t.matches('[data-bd-all]')) {
      var scope = t.getAttribute('data-bd-all');
      items(scope).forEach(function (c) { c.checked = t.checked; });
    }
    refresh();
  });
  document.addEventListener('input', function (ev) {
    if (ev.target && ev.target.id === 'stu-search') setTimeout(refresh, 0); // tìm kiếm làm đổi các dòng đang hiển thị
  });

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-bd-do]');
    if (!btn) return;
    var bar = btn.closest('.bd-bar');
    if (!bar) return;
    var scope = bar.getAttribute('data-bd');
    var noun = bar.getAttribute('data-bd-noun') || 'mục';
    var warn = bar.getAttribute('data-bd-warn') || '';
    var mode = btn.getAttribute('data-bd-do');
    var list = items(scope);
    var chosen = mode === 'all' ? list : list.filter(function (c) { return c.checked; });
    if (!chosen.length) { alert('Chưa có ' + noun + ' nào để xóa.'); return; }

    var n = chosen.length;
    var msg = mode === 'all'
      ? 'Xóa TẤT CẢ ' + n + ' ' + noun + ' đang hiển thị?'
      : 'Xóa ' + n + ' ' + noun + ' đã chọn?';
    if (warn) msg += '\n' + warn;
    msg += '\nKhông thể hoàn tác.';
    if (!window.confirm(msg)) return;
    if (mode === 'all') {
      var typed = window.prompt('Để chắc chắn, hãy gõ chữ XOA rồi bấm OK để xóa ' + n + ' ' + noun + '.');
      if (typed === null || plain(typed) !== 'xoa') { if (typed !== null) alert('Chưa đúng chữ XOA nên chưa xóa gì cả.'); return; }
    }
    bar.querySelector('input[name="ids"]').value = JSON.stringify(chosen.map(function (c) { return c.value; }));
    btn.disabled = true;
    bar.submit(); // submit() không bật hộp hỏi lần 2; theme.js tự gắn mã CSRF
  });

  document.addEventListener('DOMContentLoaded', refresh);
  window.addEventListener('pageshow', refresh);
})();
