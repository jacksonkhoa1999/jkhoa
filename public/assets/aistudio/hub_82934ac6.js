// Trang học của học sinh: thu gọn danh sách bộ từ + tìm kiếm trong sổ từ
(function () {
  'use strict';

  // ---- Danh sách bộ từ: chỉ hiện vài bộ đầu (đã xếp theo "nên học tiếp"), còn lại bấm "Xem thêm" ----
  var grid = document.getElementById('set-grid');
  var more = document.getElementById('set-more');
  if (grid && more) {
    var cards = grid.querySelectorAll('.set-card');
    var refresh = function () {
      var open = grid.classList.contains('show-all');
      var hidden = 0;
      if (!open) cards.forEach(function (c) { if (getComputedStyle(c).display === 'none') hidden++; });
      // Mở rộng thì luôn có nút "Thu gọn"; đang thu gọn mà không có thẻ nào bị ẩn thì bỏ nút
      more.hidden = !open && hidden === 0;
      more.textContent = open ? 'Thu gọn' : 'Xem thêm ' + hidden + ' bộ từ';
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    more.addEventListener('click', function () {
      var opening = !grid.classList.contains('show-all');
      grid.classList.toggle('show-all', opening);
      refresh();
      if (!opening) grid.scrollIntoView({ block: 'nearest' });
    });
    window.addEventListener('resize', refresh);
    refresh();
  }

  // ---- Sổ từ: lọc ngay khi gõ, không phân biệt dấu tiếng Việt ----
  var q = document.getElementById('word-q');
  var table = document.getElementById('word-table');
  if (q && table) {
    var fold = function (s) {
      return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
    };
    var rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr'));
    rows.forEach(function (r) { r._k = fold(r.getAttribute('data-q') || ''); });
    var counter = document.getElementById('word-count');
    var empty = document.createElement('tr');
    empty.className = 'word-empty';
    empty.innerHTML = '<td colspan="5">Không có từ nào khớp. Thử gõ một phần của từ hoặc nghĩa.</td>';
    empty.hidden = true;
    table.tBodies[0].appendChild(empty);
    var apply = function () {
      var key = fold(q.value.trim());
      var shown = 0;
      rows.forEach(function (r) {
        var hit = !key || r._k.indexOf(key) !== -1;
        r.hidden = !hit;
        if (hit) shown++;
      });
      empty.hidden = shown !== 0;
      if (counter) counter.textContent = key ? shown + '/' + rows.length + ' từ' : rows.length + ' từ';
    };
    q.addEventListener('input', apply);
    q.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && q.value) { q.value = ''; apply(); } });
  }
})();
