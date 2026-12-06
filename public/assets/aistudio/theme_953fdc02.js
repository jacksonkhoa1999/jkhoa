// Chế độ Sáng / Tối: chạy trong <head> để không bị nháy màu khi tải trang
(function () {
  var KEY = 'lhs-theme';
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* bỏ qua */ }
  if (saved === 'dark' || saved === 'light') root.setAttribute('data-theme', saved);

  function current() {
    var t = root.getAttribute('data-theme');
    if (t === 'dark' || t === 'light') return t;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  // ---- Mã chống giả mạo yêu cầu (CSRF): tự gắn vào form POST và fetch nội bộ ----
  function csrf() {
    var meta = document.querySelector('meta[name="lhs-csrf"]');
    if (meta && meta.content) return meta.content; // mã nhúng thẳng trong trang: luôn khớp với phiên của trang này
    var m = document.cookie.match(/(?:^|;\s*)lhs_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }
  function stamp(form) {
    if (!form || String(form.method).toLowerCase() !== 'post') return;
    var inp = form.querySelector('input[name="_csrf"]');
    if (!inp) { inp = document.createElement('input'); inp.type = 'hidden'; inp.name = '_csrf'; form.appendChild(inp); }
    inp.value = csrf();
  }
  var nativeSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () { stamp(this); return nativeSubmit.call(this); };
  if (window.fetch) {
    var nativeFetch = window.fetch;
    window.fetch = function (input, init) {
      init = init || {};
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var same = !/^[a-z]+:\/\//i.test(url) || url.indexOf(location.origin) === 0;
      if (same) {
        var h = new Headers(init.headers || (typeof input !== 'string' && input.headers) || {});
        h.set('X-CSRF-Token', csrf());
        init.headers = h;
      }
      return nativeFetch.call(this, input, init);
    };
  }

  // ---- Hỏi lại trước khi xóa ----
  var CONFIRM = {
    delete_class: 'Xóa lớp này? Toàn bộ bài tập và bài nộp của lớp cũng bị xóa, học sinh trở thành "chưa xếp lớp". Không thể hoàn tác.',
    delete_student: 'Xóa học sinh này cùng toàn bộ bài làm? Không thể hoàn tác.',
    delete_assignment: 'Xóa bài tập này cùng toàn bộ bài nộp? Không thể hoàn tác.'
  };
  document.addEventListener('submit', function (ev) {
    var form = ev.target;
    var act = form.querySelector('input[name="action"]');
    var key = act && act.value;
    var msg = form.getAttribute('data-confirm') || (key && (CONFIRM[key] || (/^delete_/.test(key) ? 'Bạn chắc chắn muốn xóa?' : '')));
    if (msg && !form.hasAttribute('onsubmit') && !window.confirm(msg)) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
    stamp(form);
  }, true);

  var ICON_MOON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  var ICON_SUN = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('form').forEach(stamp);

    // Menu trên điện thoại: cuộn tới mục đang mở và làm mờ mép khi còn mục bị che
    var nav = document.querySelector('.nav');
    var moreBtn = nav && nav.querySelector('.nav-more-btn');
    if (moreBtn) {
      var closeMore = function () { nav.classList.remove('is-open'); moreBtn.setAttribute('aria-expanded', 'false'); };
      moreBtn.addEventListener('click', function () {
        var open = nav.classList.toggle('is-open');
        moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      document.addEventListener('click', function (ev) { if (!nav.contains(ev.target)) closeMore(); });
      document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeMore(); });
    }
    if (nav) {
      var act = nav.querySelector('a.active');
      if (act && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = act.offsetLeft - (nav.clientWidth - act.offsetWidth) / 2;
      var edges = function () {
        nav.classList.toggle('can-scroll-left', nav.scrollLeft > 4);
        nav.classList.toggle('can-scroll-right', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4);
      };
      nav.addEventListener('scroll', edges, { passive: true });
      window.addEventListener('resize', edges);
      edges();
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-toggle';
    var sheet = document.querySelector('.nav-more');
    var sheetBtn = null;
    if (sheet) {
      sheetBtn = document.createElement('button');
      sheetBtn.type = 'button';
      sheetBtn.className = 'nav-theme';
      sheet.appendChild(sheetBtn);
    }
    function paint() {
      var dark = current() === 'dark';
      btn.innerHTML = dark ? ICON_SUN : ICON_MOON;
      btn.title = dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối';
      btn.setAttribute('aria-label', btn.title);
      if (sheetBtn) sheetBtn.innerHTML = (dark ? ICON_SUN : ICON_MOON) + '<span>' + (dark ? 'Giao diện sáng' : 'Giao diện tối') + '</span>';
    }
    function toggleTheme() {
      var next = current() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* bỏ qua */ }
      paint();
    }
    paint();
    btn.addEventListener('click', toggleTheme);
    if (sheetBtn) sheetBtn.addEventListener('click', toggleTheme);

    // Bấm ra ngoài để đóng menu tài khoản
    document.addEventListener('click', function (ev) {
      document.querySelectorAll('details.acct-menu[open]').forEach(function (d) {
        if (!d.contains(ev.target)) d.removeAttribute('open');
      });
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') document.querySelectorAll('details.acct-menu[open]').forEach(function (d) { d.removeAttribute('open'); });
    });

    // Đặt nút vào thanh trên cùng (cạnh nút Đăng xuất); trang đăng nhập thì nổi ở góc
    var slot = document.querySelector('.topbar-inner > div:last-child');
    if (slot) {
      slot.insertBefore(btn, slot.firstChild);
    } else {
      btn.classList.add('theme-toggle-float');
      document.body.appendChild(btn);
    }
  });
})();
