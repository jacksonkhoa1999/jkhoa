// Nhập học viên hàng loạt từ file Excel (.xlsx) / CSV và phân lớp
(function () {
  const form = document.getElementById('stu-import-form');
  if (!form) return;

  const fileIn = document.getElementById('stu-import-file');
  const rowsIn = document.getElementById('stu-import-rows');
  const msgEl = document.getElementById('stu-import-msg');
  const previewEl = document.getElementById('stu-import-preview');
  const submitBtn = document.getElementById('stu-import-submit');

  let existingClasses = [];
  try { existingClasses = JSON.parse(form.dataset.classes || '[]'); } catch (e) { existingClasses = []; }

  /** Bỏ dấu, chữ thường, gọn khoảng trắng */
  function norm(s) {
    return String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'd')
      .toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function classKey(s) { return norm(s).replace(/^lop /, ''); }
  const classKeys = new Set(existingClasses.map(classKey));

  /** Nhận diện tiêu đề cột */
  function colKind(h) {
    const v = norm(h);
    if (!v) return '';
    if (/^(stt|so tt|tt|no)$/.test(v)) return 'stt';
    if (/mat khau|password|^pass/.test(v)) return 'password';
    if (/ten dang nhap|tai khoan|username|^user|login|^email$/.test(v)) return 'username';
    if (/^(lop|lop hoc|ten lop|class|class name|khoi lop)$/.test(v) || /^lop /.test(v)) return 'class';
    if (/^ho (va )?(ten )?dem$|^ho (va )?dem$|^ho lot$|^ho va ten lot$|^ho$/.test(v)) return 'last';
    if (/^ten$|^first name$/.test(v)) return 'first';
    if (/ho (va )?ten|ten hoc (vien|sinh)|^hoc (vien|sinh)$|full ?name|^name$/.test(v)) return 'name';
    return '';
  }

  function buildRows(grid) {
    // Tìm dòng tiêu đề trong 6 dòng đầu
    let headerIdx = -1;
    let map = {};
    for (let i = 0; i < Math.min(6, grid.length); i++) {
      const m = {};
      grid[i].forEach((cell, ci) => {
        const k = colKind(cell);
        if (k && m[k] === undefined) m[k] = ci;
      });
      if (m.name !== undefined || (m.last !== undefined && m.first !== undefined) || m.username !== undefined) {
        headerIdx = i;
        map = m;
        break;
      }
    }
    if (headerIdx < 0) {
      // Không có tiêu đề: mặc định thứ tự Họ tên | Tên đăng nhập | Mật khẩu | Lớp
      map = { name: 0, username: 1, password: 2, class: 3 };
    }

    const rows = [];
    for (let i = headerIdx + 1; i < grid.length; i++) {
      const r = grid[i];
      const get = (k) => (map[k] !== undefined ? String(r[map[k]] ?? '').trim() : '');
      let fullName = get('name');
      if (!fullName && (map.last !== undefined || map.first !== undefined)) {
        fullName = (get('last') + ' ' + get('first')).trim();
      }
      let username = get('username');
      if (/^email$/i.test(norm(grid[headerIdx]?.[map.username] || '')) && username.includes('@')) {
        username = username.split('@')[0];
      }
      const row = {
        line: i + 1,
        full_name: fullName.replace(/\s+/g, ' '),
        username: username.toLowerCase(),
        password: get('password').replace(/\.0$/, ''),
        class_name: get('class').replace(/\s+/g, ' '),
      };
      if (!row.full_name && !row.username) continue;
      rows.push(row);
    }
    return { rows, hasHeader: headerIdx >= 0, map };
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderPreview(rows) {
    const newClasses = new Set();
    const html = rows.slice(0, 300).map((r) => {
      let classCell = esc(r.class_name) || '<span class="muted">(lớp mặc định)</span>';
      if (r.class_name && !classKeys.has(classKey(r.class_name))) {
        newClasses.add(r.class_name);
        classCell += ' <span style="font-size:11px;color:var(--warn);">lớp mới</span>';
      }
      return '<tr><td>' + r.line + '</td><td>' + esc(r.full_name) + '</td><td class="mono">' +
        (esc(r.username) || '<span class="muted">(tự tạo)</span>') + '</td><td class="mono">' +
        (esc(r.password) || '<span class="muted">(mặc định)</span>') + '</td><td>' + classCell + '</td></tr>';
    }).join('');
    previewEl.innerHTML =
      '<table><thead><tr><th>Dòng</th><th>Họ tên</th><th>Tên đăng nhập</th><th>Mật khẩu</th><th>Lớp</th></tr></thead><tbody>' +
      html + '</tbody></table>' +
      (rows.length > 300 ? '<p class="muted" style="font-size:12px;">… và ' + (rows.length - 300) + ' dòng nữa.</p>' : '');
    return newClasses;
  }

  fileIn.addEventListener('change', async function () {
    rowsIn.value = '';
    previewEl.innerHTML = '';
    submitBtn.disabled = true;
    const file = fileIn.files && fileIn.files[0];
    if (!file) { msgEl.textContent = ''; return; }
    if (/\.xls$/i.test(file.name)) {
      msgEl.innerHTML = '<span style="color:var(--danger);">File .xls (Excel 97-2003) không hỗ trợ. Hãy mở file bằng Excel → Lưu thành (Save As) → chọn định dạng .xlsx rồi chọn lại.</span>';
      return;
    }
    if (!window.LHS || !window.LHS.extractGrid) {
      msgEl.textContent = 'Không tải được bộ đọc file (assets/app.js). Hãy tải lại trang (Ctrl + F5).';
      return;
    }
    msgEl.textContent = 'Đang đọc file…';
    try {
      const res = await window.LHS.extractGrid(file);
      const grid = (res.grids && res.grids[0]) || [];
      if (!grid.length) {
        msgEl.innerHTML = '<span style="color:var(--danger);">Không đọc được dữ liệu trong file. Hãy kiểm tra dữ liệu nằm ở sheet đầu tiên.</span>';
        return;
      }
      const { rows, hasHeader, map } = buildRows(grid);
      if (!rows.length) {
        msgEl.innerHTML = '<span style="color:var(--danger);">Không tìm thấy học viên nào trong file.</span>';
        return;
      }
      const newClasses = renderPreview(rows);
      rowsIn.value = JSON.stringify(rows);
      submitBtn.disabled = false;
      const warn = [];
      if (!hasHeader) warn.push('Không thấy dòng tiêu đề, đang hiểu theo thứ tự cột: Họ tên | Tên đăng nhập | Mật khẩu | Lớp.');
      if (hasHeader && map.class === undefined) warn.push('File không có cột "Lớp": tất cả sẽ vào Lớp mặc định.');
      msgEl.innerHTML = 'Đọc được <strong>' + rows.length + '</strong> học viên' +
        (newClasses.size ? ', trong đó có <strong>' + newClasses.size + '</strong> lớp chưa có: ' + esc(Array.from(newClasses).join(', ')) : '') +
        '. Kiểm tra bảng bên dưới rồi bấm "Nhập danh sách".' +
        (warn.length ? '<br><span style="color:var(--warn);">' + esc(warn.join(' ')) + '</span>' : '');
    } catch (err) {
      msgEl.innerHTML = '<span style="color:var(--danger);">Lỗi đọc file: ' + esc(err && err.message ? err.message : err) + '</span>';
    }
  });

  form.addEventListener('submit', function (ev) {
    if (!rowsIn.value) {
      ev.preventDefault();
      msgEl.textContent = 'Hãy chọn file Excel trước.';
      return;
    }
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang nhập…';
  });

  // Sao chép danh sách tài khoản vừa tạo (dán được vào Excel)
  const copyBtn = document.getElementById('stu-import-copy');
  const createdTbl = document.getElementById('stu-import-created');
  if (copyBtn && createdTbl) {
    copyBtn.addEventListener('click', function () {
      const text = Array.from(createdTbl.rows)
        .map((tr) => Array.from(tr.cells).map((td) => td.textContent.replace(/\s*\(tự tạo\)\s*$/, '').trim()).join('\t'))
        .join('\n');
      const done = () => { copyBtn.textContent = 'Đã sao chép ✓'; setTimeout(() => (copyBtn.textContent = 'Sao chép danh sách'), 2000); };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done).catch(fallback);
      } else {
        fallback();
      }
      function fallback() {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { /* bỏ qua */ }
        ta.remove();
      }
    });
  }
})();
