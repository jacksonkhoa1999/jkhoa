/* Nhiệm vụ hằng ngày: nhận thưởng từng nhiệm vụ và mở rương, không cần tải lại trang. */
(function () {
  'use strict';
  var card = document.getElementById('quests');
  if (!card) return;

  var toastEl = null, toastT = 0;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'g-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, 3200);
  }

  function burst(from, text) {
    var r = from.getBoundingClientRect();
    var b = document.createElement('div');
    b.className = 'coin-burst';
    b.textContent = text;
    b.style.left = (r.left + r.width / 2) + 'px';
    b.style.top = (r.top + window.scrollY) + 'px';
    document.body.appendChild(b);
    setTimeout(function () { b.remove(); }, 1300);
  }

  function confetti(from) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var r = from.getBoundingClientRect(), emo = ['🪙', '⭐', '✨', '🎉', '🪙'];
    for (var i = 0; i < 14; i++) {
      var s = document.createElement('span');
      s.className = 'q-confetti';
      s.textContent = emo[i % emo.length];
      s.style.left = (r.left + r.width / 2) + 'px';
      s.style.top = (r.top + window.scrollY + r.height / 2) + 'px';
      s.style.setProperty('--dx', (Math.random() * 280 - 140).toFixed(0) + 'px');
      s.style.setProperty('--dy', (-60 - Math.random() * 120).toFixed(0) + 'px');
      s.style.animationDelay = (i * 25) + 'ms';
      document.body.appendChild(s);
      setTimeout(function (el) { el.remove(); }.bind(null, s), 1500);
    }
  }

  function setCoins(n) {
    document.querySelectorAll('.coin-chip b').forEach(function (b) { b.textContent = n; });
  }

  card.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-claim]');
    if (!btn || btn.disabled) return;
    var slot = parseInt(btn.dataset.claim, 10);
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '…';
    fetch('learn.php?action=claimquest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ slot: slot }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (typeof d.balance === 'number') setCoins(d.balance);
        if (!d.ok) {
          toast(d.error || 'Chưa nhận được, thử lại nhé.');
          if (/đã nhận/i.test(d.error || '')) setTimeout(function () { location.reload(); }, 900);
          else { btn.disabled = false; btn.textContent = label; }
          return;
        }
        burst(btn, '+' + d.coins + ' 🪙');
        var act = btn.closest('.quest-act');
        if (d.chest) {
          var chest = btn.closest('.quest-chest');
          chest.classList.add('is-open');
          chest.classList.remove('is-ready');
          chest.querySelector('.chest-ic').textContent = '🎊';
          chest.querySelector('small').textContent = 'Bạn đã mở rương hôm nay. Hẹn gặp lại ngày mai!';
          act.innerHTML = '<span class="quest-got">✓ Đã mở</span>';
          confetti(chest);
        } else {
          var li = btn.closest('.quest');
          li.classList.add('is-claimed');
          act.innerHTML = '<span class="quest-got">✓ +' + d.coins + ' 🪙</span>';
        }
        var msg = d.message || '';
        if (d.badges && d.badges.length) msg += ' 🎉 Huy hiệu mới: ' + d.badges.map(function (b) { return b.name; }).join(', ');
        toast(msg);
      })
      .catch(function () { toast('Mất kết nối, thử lại nhé.'); btn.disabled = false; btn.textContent = label; });
  });
})();
