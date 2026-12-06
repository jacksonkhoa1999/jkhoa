// Bản đồ luyện từ: popup từng bài, banner đổi theo Cửa đang xem, tự cuộn tới bài hiện tại
(function () {
  'use strict';
  var pm = document.getElementById('pm');
  var track = document.getElementById('pm-track');
  if (!pm || !track) return;

  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* bỏ qua */ }

  var pop = document.getElementById('pm-pop');
  var popTitle = document.getElementById('pm-pop-title');
  var popText = document.getElementById('pm-pop-text');
  var popStars = document.getElementById('pm-pop-stars');
  var popGo = document.getElementById('pm-pop-go');
  var openBtn = null;

  var TEXT_CURRENT = 'Mỗi lần chơi là một mini game ngẫu nhiên: trắc nghiệm, lật thẻ, xếp chữ hoặc nhanh tay 30 giây.';
  var TEXT_CHEST = 'Rương ôn lại các từ của cả Cửa bằng bài trắc nghiệm hỗn hợp. Làm xong để mở Cửa tiếp theo.';

  function stars(n) {
    var s = '';
    for (var k = 1; k <= 3; k++) s += '<i class="' + (k <= n ? 'on' : '') + '">★</i>';
    return s;
  }

  function closePop(returnFocus) {
    if (!openBtn) return;
    var b = openBtn;
    b.setAttribute('aria-expanded', 'false');
    pop.hidden = true;
    openBtn = null;
    if (returnFocus) b.focus();
  }

  function place(btn) {
    var tr = track.getBoundingClientRect();
    var br = btn.getBoundingClientRect();
    var w = Math.min(300, tr.width - 16);
    pop.style.width = w + 'px';
    var cx = br.left + br.width / 2 - tr.left;
    var left = Math.max(8, Math.min(tr.width - w - 8, cx - w / 2));
    pop.style.left = left + 'px';
    pop.style.top = (br.bottom - tr.top + 16) + 'px';
    pop.style.setProperty('--ax', Math.round(cx - left) + 'px');
  }

  function openFor(btn) {
    var state = btn.getAttribute('data-state');
    var n = parseInt(btn.getAttribute('data-n'), 10) || 1;
    var chest = btn.getAttribute('data-chest') === '1';
    var door = btn.getAttribute('data-door') || '';
    var st = parseInt(btn.getAttribute('data-stars'), 10) || 0;
    var door_li = btn.closest('.pm-door');
    pop.setAttribute('data-state', state);
    pop.style.setProperty('--hue', door_li ? door_li.getAttribute('data-hue') : '212');
    popTitle.textContent = (chest ? 'Rương ôn cả Cửa' : 'Bài ' + n) + ' · ' + door;
    popStars.innerHTML = '';
    if (state === 'locked') {
      popText.textContent = 'Hoàn thành bài trước để mở khóa bài này.';
      popGo.hidden = true;
    } else {
      popGo.hidden = false;
      popGo.href = btn.getAttribute('data-url');
      if (state === 'current') {
        popText.textContent = chest ? TEXT_CHEST : TEXT_CURRENT;
        popGo.textContent = 'Bắt đầu';
        popGo.className = 'btn pm-pop-go';
      } else {
        popText.textContent = 'Bạn đã đạt ' + st + ' sao ở bài này. Chơi lại để lấy thêm sao hoặc ôn từ.';
        popStars.innerHTML = stars(st);
        popGo.textContent = 'Chơi lại';
        popGo.className = 'btn pm-pop-go pm-pop-redo';
      }
    }
    pop.hidden = false;
    place(btn);
    btn.setAttribute('aria-expanded', 'true');
    openBtn = btn;
  }

  track.addEventListener('click', function (ev) {
    var btn = ev.target.closest('.pm-btn');
    if (!btn) return;
    ev.preventDefault();
    if (openBtn === btn) { closePop(false); return; }
    closePop(false);
    openFor(btn);
  });
  document.addEventListener('click', function (ev) {
    if (!openBtn) return;
    if (ev.target.closest('.pm-btn') || ev.target.closest('#pm-pop')) return;
    closePop(false);
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && openBtn) closePop(true);
  });
  window.addEventListener('resize', function () { if (openBtn) place(openBtn); });

  /* ---------- Banner dính dưới thanh trên cùng (điện thoại/máy tính bảng) ---------- */
  var topbar = document.querySelector('.topbar');
  function setTop() {
    var h = 0;
    try {
      if (topbar && window.matchMedia('(max-width: 1100px)').matches && /sticky|fixed/.test(getComputedStyle(topbar).position)) {
        h = topbar.getBoundingClientRect().height;
      }
    } catch (e) { /* bỏ qua */ }
    pm.style.setProperty('--pm-top', Math.round(h + 10) + 'px');
  }
  setTop();
  window.addEventListener('resize', setTop);

  /* ---------- Banner đổi theo Cửa đang xem ---------- */
  var banner = document.getElementById('pm-banner');
  var bLabel = document.getElementById('pm-b-label');
  var bTitle = document.getElementById('pm-b-title');
  var bGuide = document.getElementById('pm-b-guide');
  var doors = Array.prototype.slice.call(track.querySelectorAll('.pm-door'));
  var shownDoor = null;
  var ticking = false;

  function syncBanner() {
    ticking = false;
    if (!banner || !doors.length) return;
    var bottom = banner.getBoundingClientRect().bottom;
    var pick = doors[0];
    for (var i = 0; i < doors.length; i++) {
      if (doors[i].getBoundingClientRect().top <= bottom + 6) pick = doors[i];
      else break;
    }
    if (pick === shownDoor) return;
    shownDoor = pick;
    bLabel.textContent = pick.getAttribute('data-label');
    bTitle.textContent = pick.getAttribute('data-title');
    bGuide.href = 'learn.php?page=set&id=' + encodeURIComponent(pick.getAttribute('data-set'));
    banner.style.setProperty('--hue', pick.getAttribute('data-hue'));
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(syncBanner); }
  }, { passive: true });

  /* ---------- Tới đúng chỗ đang học ---------- */
  var just = pm.getAttribute('data-just') || '';
  var curNode = track.querySelector('.pm-node.is-current');
  var focusNode = curNode || (just ? track.querySelector('.pm-node[data-key="' + just.replace(/"/g, '') + '"]') : null);
  if (just) {
    var done = track.querySelector('.pm-node[data-key="' + just.replace(/"/g, '') + '"]');
    if (done) done.classList.add('is-just');
    try { history.replaceState(null, '', 'learn.php?page=path'); } catch (e) { /* bỏ qua */ }
  }
  if (focusNode) {
    window.requestAnimationFrame(function () {
      var r = focusNode.getBoundingClientRect();
      // Chỉ cuộn khi bài hiện tại nằm ngoài tầm nhìn (tránh làm mất phần đầu trang khi bài đầu tiên đã thấy rõ)
      if (r.top > window.innerHeight * 0.7 || r.bottom < 160) {
        var y = window.pageYOffset + r.top - window.innerHeight * 0.42;
        window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
      }
      syncBanner();
    });
  } else {
    syncBanner();
  }
})();
