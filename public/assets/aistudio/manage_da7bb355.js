// Hộp thoại Sửa / Nhân bản, tìm kiếm và chọn nhiều học viên
(function () {
  if (window.__lhsManage) return; // tránh chạy 2 lần
  window.__lhsManage = true;

  // ----- Mở hộp thoại và điền sẵn dữ liệu từ data-fill -----
  document.addEventListener('click', function (ev) {
    const opener = ev.target.closest('[data-open-dialog]');
    if (opener) {
      const dlg = document.getElementById(opener.getAttribute('data-open-dialog'));
      if (!dlg) return;
      let data = {};
      try { data = JSON.parse(opener.getAttribute('data-fill') || '{}'); } catch (e) { data = {}; }
      const form = dlg.querySelector('form');
      if (form) {
        form.reset();
        form.querySelectorAll('input[type=checkbox]').forEach((c) => { c.checked = false; });
        Object.keys(data).forEach((key) => {
          form.querySelectorAll('[name="' + key + '"]').forEach((el) => {
            if (el.type === 'checkbox') el.checked = !!data[key];
            else el.value = data[key] == null ? '' : data[key];
          });
        });
      }
      dlg.querySelectorAll('[data-text]').forEach((el) => { el.textContent = data[el.getAttribute('data-text')] ?? ''; });
      dlg.querySelectorAll('[data-show-if]').forEach((el) => { el.style.display = data[el.getAttribute('data-show-if')] ? '' : 'none'; });
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      const first = dlg.querySelector('input:not([type=hidden]):not([type=checkbox]), textarea');
      if (first) setTimeout(() => first.focus(), 30);
      return;
    }
    if (ev.target.closest('[data-close-dialog]')) {
      const dlg = ev.target.closest('dialog');
      if (dlg) dlg.close ? dlg.close() : dlg.removeAttribute('open');
      return;
    }
    // Bấm ra vùng tối bên ngoài để đóng
    if (ev.target.tagName === 'DIALOG' && ev.target.classList.contains('modal')) {
      const r = ev.target.getBoundingClientRect();
      if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) ev.target.close();
    }
  });

  // Nhân bản: bắt buộc chọn ít nhất 1 lớp
  const dup = document.querySelector('#asg-dup-dialog form');
  if (dup) {
    dup.addEventListener('submit', function (ev) {
      if (!dup.querySelector('input[name="class_ids[]"]:checked')) {
        ev.preventDefault();
        alert('Hãy chọn ít nhất 1 lớp nhận bài.');
      }
    });
  }

  // ----- Tìm kiếm học viên -----
  const search = document.getElementById('stu-search');
  const table = document.getElementById('stu-table');
  const countEl = document.getElementById('stu-count');
  if (search && table) {
    const rows = Array.from(table.querySelectorAll('tbody tr[data-search]'));
    const noMatch = document.getElementById('stu-no-match');
    const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();
    search.addEventListener('input', function () {
      const q = strip(search.value.trim());
      let shown = 0;
      rows.forEach((tr) => {
        const hit = !q || strip(tr.getAttribute('data-search')).includes(q);
        tr.style.display = hit ? '' : 'none';
        if (hit) shown++;
      });
      if (noMatch) noMatch.style.display = rows.length && !shown ? '' : 'none';
      if (countEl) countEl.textContent = q ? shown + ' / ' + rows.length + ' học viên' : rows.length + ' học viên';
    });
  }

  // ----- Chọn nhiều để chuyển lớp -----
  const checkAll = document.getElementById('stu-check-all');
  const selEl = document.getElementById('bulk-selected');
  const moveBtn = document.getElementById('bulk-move-btn');
  const bar = document.querySelector('.bulk-bar');
  function refreshBulk() {
    const all = Array.from(document.querySelectorAll('.stu-check'));
    const visible = all.filter((c) => c.closest('tr').style.display !== 'none');
    const n = all.filter((c) => c.checked).length;
    if (selEl) selEl.textContent = n;
    if (moveBtn) moveBtn.disabled = n === 0;
    if (bar) bar.classList.toggle('is-active', n > 0);
    if (checkAll) {
      const vChecked = visible.filter((c) => c.checked).length;
      checkAll.checked = visible.length > 0 && vChecked === visible.length;
      checkAll.indeterminate = vChecked > 0 && vChecked < visible.length;
    }
  }
  if (checkAll) {
    checkAll.addEventListener('change', function () {
      document.querySelectorAll('.stu-check').forEach((c) => {
        if (c.closest('tr').style.display !== 'none') c.checked = checkAll.checked;
      });
      refreshBulk();
    });
  }
  document.addEventListener('change', function (ev) {
    if (ev.target.classList && ev.target.classList.contains('stu-check')) refreshBulk();
  });
  if (search) search.addEventListener('input', refreshBulk);
  refreshBulk();
})();

// Nút nhận xét nhanh: chèn câu mẫu vào ô nhận xét
document.addEventListener('click', function (ev) {
  const b = ev.target.closest('[data-quick]');
  if (!b) return;
  const form = b.closest('form');
  const ta = form && (form.querySelector('textarea') || form.querySelector('input[name="reason"]'));
  if (!ta) return;
  const t = b.getAttribute('data-quick');
  // ô một dòng thì thay hẳn, ô nhiều dòng thì nối thêm
  ta.value = ta.tagName === 'TEXTAREA' && ta.value.trim() ? ta.value.trim() + ' ' + t : t;
  ta.focus();
});
