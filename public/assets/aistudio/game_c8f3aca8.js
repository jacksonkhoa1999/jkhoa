/* Trò chơi cả lớp: màn hình chiếu (giáo viên) và điện thoại (học sinh). Hỏi trạng thái ~1 giây/lần. */
(function () {
  'use strict';
  var root = document.getElementById('game');
  if (!root) return;
  var ROLE = root.dataset.role;
  var GID = root.dataset.id;
  var SHAPES = (root.dataset.shapes || '').split('|');
  var LETTERS = ['A', 'B', 'C', 'D'];

  function $(sel, el) { return (el || root).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || root).querySelectorAll(sel)); }
  function bind(name) { return $('[data-bind="' + name + '"]'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function shortName(n) {
    var parts = String(n || '').trim().split(/\s+/).filter(function (w) { return !/^[([]/.test(w); });
    return parts.length ? parts[parts.length - 1] : n;
  }
  function show(name) {
    $$('[data-screen]').forEach(function (s) { s.hidden = s.dataset.screen !== name; });
    root.dataset.view = name;
  }

  // ---- Gọi máy chủ ----
  function api(name, body) {
    var opt = { method: body ? 'POST' : 'GET', headers: { 'Accept': 'application/json' }, credentials: 'same-origin' };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch('game.php?api=' + name + '&id=' + encodeURIComponent(GID) + '&t=' + Date.now(), opt).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: 'Máy chủ trả lời không hợp lệ.' }; }).then(function (d) { d._status = r.status; return d; });
    });
  }

  var toastEl = null, toastTimer = 0;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'g-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2600);
  }

  // ---- Đọc to (tiếng Anh) ----
  var soundOn = true;
  try { soundOn = localStorage.getItem('game_sound') !== '0'; } catch (e) { /* trình duyệt chặn lưu trữ */ }
  function speak(text) {
    if (!soundOn || !text || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.9;
      var v = speechSynthesis.getVoices().filter(function (x) { return /^en(-|_)US/i.test(x.lang); })[0];
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) { /* không hỗ trợ */ }
  }

  function confetti() {
    var colors = ['#e5484d', '#3b82f6', '#f5b400', '#22a35a', '#ff8a3d'];
    for (var k = 0; k < 90; k++) {
      var s = document.createElement('i');
      s.className = 'confetti';
      s.style.left = Math.random() * 100 + 'vw';
      s.style.background = colors[k % colors.length];
      s.style.animationDelay = (Math.random() * 0.9) + 's';
      document.body.appendChild(s);
      setTimeout(function (el) { return function () { el.remove(); }; }(s), 4000);
    }
  }

  // ---- Đồng hồ đếm ngược (chạy cục bộ, đồng bộ lại mỗi lần hỏi máy chủ) ----
  var clock = { startAt: 0, deadline: 0, total: 20000, raf: 0, key: '' };
  function syncClock(s, key) {
    var now = performance.now();
    var startAt = now + (s.starts_in_ms || 0);
    var deadline = now + (s.remaining_ms || 0);
    if (clock.key !== key || Math.abs(clock.deadline - deadline) > 400) { clock.startAt = startAt; clock.deadline = deadline; }
    clock.key = key;
    clock.total = (s.seconds || 20) * 1000;
    if (!clock.raf) clock.raf = requestAnimationFrame(tickClock);
  }
  function stopClock() { if (clock.raf) cancelAnimationFrame(clock.raf); clock.raf = 0; clock.key = ''; }
  var onTick = function () {};
  function tickClock() {
    clock.raf = requestAnimationFrame(tickClock);
    var now = performance.now();
    var left = Math.max(0, clock.deadline - now);
    var started = now >= clock.startAt;
    onTick(left, started, Math.min(1, left / clock.total));
  }

  // ---- Vòng hỏi trạng thái ----
  var pollTimer = 0, busy = false, stopped = false, fails = 0, last = null;
  function poll(delay) {
    clearTimeout(pollTimer);
    if (stopped) return;
    pollTimer = setTimeout(function () {
      if (busy) return poll(300);
      busy = true;
      api('state').then(function (s) {
        busy = false;
        handle(s);
      }).catch(function () {
        busy = false;
        fails++;
        if (fails === 3) toast('Mất kết nối… đang thử lại');
        poll(Math.min(5000, 1000 * fails));
      });
    }, delay == null ? 1000 : delay);
  }
  function handle(s) {
    if (!s.ok) {
      if (s.kicked) { location.href = 'game.php'; return; }
      if (s.error) toast(s.error);
      if (s._status === 404 || s._status === 403) { stopped = true; return; }
      if (!s.state) return poll(1500);
    }
    fails = 0;
    last = s;
    render(s);
    if (s.state === 'ended') { stopped = true; stopClock(); return; }
    poll(s.state === 'reveal' ? 1500 : 1000);
  }

  var render = ROLE === 'host' ? hostRender() : playerRender();
  poll(0);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !stopped) poll(0); });

  /* ======================= MÀN HÌNH CHIẾU ======================= */
  function hostRender() {
    var key = '', seen = {}, boardShown = false, spokenKey = '';
    var soundBtn = $('[data-act="sound"]');
    function paintSound() { soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false'); soundBtn.textContent = soundOn ? '🔊' : '🔇'; }
    paintSound();

    function control(cmd) {
      $$('[data-act]').forEach(function (b) { if (b.dataset.act !== 'sound' && b.dataset.act !== 'fullscreen') b.disabled = true; });
      return api('control', { cmd: cmd }).then(function (s) {
        $$('[data-act]').forEach(function (b) { b.disabled = false; });
        handle(s);
      }).catch(function () { $$('[data-act]').forEach(function (b) { b.disabled = false; }); toast('Không gửi được lệnh, thử lại nhé.'); });
    }

    root.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act]');
      if (!b || b.disabled) return;
      var act = b.dataset.act;
      if (act === 'start') { speak(' '); control('start'); }
      else if (act === 'reveal') control('reveal');
      else if (act === 'next') { boardShown = true; showBoard(last); }
      else if (act === 'next2') control('next');
      else if (act === 'end') { if (confirm('Kết thúc trò chơi ngay? Điểm hiện tại sẽ được dùng để trao thưởng.')) control('end'); }
      else if (act === 'say') speak(last && last.question ? (last.state === 'reveal' ? last.question.after_say : last.question.say) : '');
      else if (act === 'sound') { soundOn = !soundOn; try { localStorage.setItem('game_sound', soundOn ? '1' : '0'); } catch (e) { /* bỏ qua */ } paintSound(); if (!soundOn && window.speechSynthesis) speechSynthesis.cancel(); }
      else if (act === 'fullscreen') {
        if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
      }
    });

    onTick = function (left, started, frac) {
      var t = bind('timer'), ring = bind('ring');
      if (!started) {
        t.textContent = '';
        ring.style.strokeDashoffset = 0;
        return;
      }
      if (root.classList.contains('is-reading')) { root.classList.remove('is-reading'); }
      t.textContent = Math.ceil(left / 1000);
      ring.style.strokeDashoffset = (1 - frac) * 276.5;
      root.classList.toggle('is-hurry', left < 5000 && left > 0);
    };

    function optsHtml(q, counts) {
      return q.opts.map(function (o, i) {
        var cls = 'gh-opt go-' + i;
        if (q.ans != null) cls += i === q.ans ? ' is-right' : ' is-wrong';
        return '<div class="' + cls + '">' + (SHAPES[i] || '') + '<span class="gh-opt-txt">' + esc(o) + '</span>' +
          (counts ? '<b class="gh-opt-n">' + counts[i] + '</b>' : '') + (q.ans === i ? '<span class="gh-tick" aria-label="Đáp án đúng">✓</span>' : '') + '</div>';
      }).join('');
    }

    function distHtml(q, counts) {
      var max = Math.max.apply(null, counts.concat([1]));
      return counts.map(function (c, i) {
        return '<div class="gh-bar go-' + i + (i === q.ans ? ' is-right' : '') + '"><span class="gh-bar-n">' + c + '</span><i style="height:' + Math.max(4, Math.round(c / max * 100)) + '%"></i>' + (SHAPES[i] || '') + '</div>';
      }).join('');
    }

    function showBoard(s) {
      show('board');
      var top = (s && s.top) || [];
      bind('board').innerHTML = top.length ? top.map(function (p, i) {
        return '<li style="animation-delay:' + (i * 90) + 'ms"><span class="gb-rank">' + (i + 1) + '</span><span class="gb-name">' + esc(p.n) + '</span>' +
          (p.gain ? '<span class="gb-gain">+' + fmt(p.gain) + '</span>' : '<span class="gb-gain is-zero">+0</span>') + '<span class="gb-score">' + fmt(p.score) + '</span></li>';
      }).join('') : '<li class="gb-empty">Chưa có ai ghi điểm.</li>';
      $('[data-act="next2"]').textContent = s && s.last ? 'Xem kết quả 🏆' : 'Câu tiếp ▶';
    }

    return function (s) {
      bind('players') && (bind('players').textContent = s.players);
      if (s.state === 'lobby') {
        show('lobby');
        $('[data-act="start"]').disabled = !s.players;
        var list = s.list || [];
        if (!list.length) { bind('list').innerHTML = '<p class="gh-wait">Đang chờ học sinh vào…</p>'; return; }
        bind('list').innerHTML = list.map(function (p) {
          var isNew = !seen[p.n];
          seen[p.n] = 1;
          return '<span class="gh-chip' + (isNew ? ' is-new' : '') + '">' + esc(p.n) + '</span>';
        }).join('');
        return;
      }

      var k = s.state + ':' + s.q;
      var q = s.question;
      if (s.state === 'question' && q) {
        if (key !== k) {
          key = k;
          boardShown = false;
          root.classList.remove('is-hurry');
          if (s.starts_in_ms > 0) root.classList.add('is-reading');
          show('question');
          bind('qno').textContent = 'Câu ' + (s.q + 1) + '/' + s.total;
          bind('label').textContent = q.label;
          bind('text').textContent = q.text;
          bind('text').classList.toggle('is-long', q.text.length > 70);
          bind('sub').textContent = q.sub || '';
          $('[data-act="say"]').hidden = !q.say;
          bind('opts').innerHTML = optsHtml(q, null);
          bind('opts').className = 'gh-opts n' + q.opts.length;
          bind('dist').innerHTML = '';
          bind('dist').hidden = true;
          $('[data-act="reveal"]').hidden = false;
          $('[data-act="next"]').hidden = true;
          if (spokenKey !== k) { spokenKey = k; setTimeout(function () { speak(q.say); }, 250); }
        }
        bind('answered').textContent = s.answered + '/' + s.players;
        syncClock(s, k);
        return;
      }
      if (s.state === 'reveal' && q) {
        if (boardShown && key === k) { bind('answered').textContent = s.answered + '/' + s.players; return; }
        if (key !== k) {
          key = k;
          stopClock();
          root.classList.remove('is-hurry', 'is-reading');
          show('question');
          bind('qno').textContent = 'Câu ' + (s.q + 1) + '/' + s.total;
          bind('label').textContent = q.label;
          bind('text').textContent = q.text;
          bind('sub').textContent = q.sub || '';
          $('[data-act="say"]').hidden = !q.after_say;
          bind('timer').textContent = '✓';
          bind('ring').style.strokeDashoffset = 276.5;
          bind('opts').innerHTML = optsHtml(q, s.counts);
          bind('opts').className = 'gh-opts is-revealed n' + q.opts.length;
          bind('dist').innerHTML = distHtml(q, s.counts || []);
          bind('dist').hidden = false;
          $('[data-act="reveal"]').hidden = true;
          var nb = $('[data-act="next"]');
          nb.hidden = false;
          nb.textContent = 'Bảng điểm ▶';
          if (spokenKey !== k) { spokenKey = k; setTimeout(function () { speak(q.after_say); }, 300); }
        }
        bind('answered').textContent = s.answered + '/' + s.players;
        return;
      }
      if (s.state === 'ended') {
        if (key === 'ended') return;
        key = 'ended';
        stopClock();
        root.classList.remove('is-hurry', 'is-reading');
        $('[data-act="end"]').hidden = true;
        show('ended');
        var r = s.rank || [];
        var order = [1, 0, 2];
        bind('podium').innerHTML = r.length ? order.map(function (i) {
          var p = r[i];
          if (!p) return '<div class="gp-spot is-empty"></div>';
          return '<div class="gp-spot p' + (i + 1) + '"><div class="gp-spot-pet">' + (p.svg || '<span class="gp-spot-ini">' + esc(shortName(p.n).charAt(0)) + '</span>') + '</div>' +
            '<strong>' + esc(p.n) + '</strong><span>' + fmt(p.score) + ' điểm · đúng ' + p.correct + '</span><div class="gp-step">' + (i + 1) + '</div></div>';
        }).join('') : '<p class="gh-wait">Không có ai tham gia.</p>';
        bind('rest').innerHTML = r.slice(3).map(function (p, i) {
          return '<li><span class="gb-rank">' + (i + 4) + '</span><span class="gb-name">' + esc(p.n) + '</span><span class="gb-score">' + fmt(p.score) + '</span></li>';
        }).join('');
        var per = (s.per_q || []).map(function (x, i) { x.i = i; return x; }).filter(function (x) { return x.acc !== null; });
        per.sort(function (a, b) { return a.acc - b.acc; });
        var weak = per.filter(function (x) { return x.acc < 70; }).slice(0, 5);
        bind('review').innerHTML = weak.length ? '<ul class="gh-weak">' + weak.map(function (x) {
          return '<li><span class="gw-acc' + (x.acc < 40 ? ' is-low' : '') + '">' + x.acc + '%</span><span class="gw-q">Câu ' + (x.i + 1) + ': ' + esc(x.text) + '</span><span class="gw-a">→ ' + esc(x.answer) + '</span></li>';
        }).join('') + '</ul>' : '<p class="muted">Tuyệt vời! Câu nào cũng có trên 70% học sinh trả lời đúng.</p>';
        if (r.length) confetti();
      }
    };
  }

  /* ======================= ĐIỆN THOẠI HỌC SINH ======================= */
  function playerRender() {
    var key = '', sentKey = '', curQ = null, curS = null;
    var bar = bind('bar');

    onTick = function (left, started, frac) {
      if (!curS || curS.state !== 'question') return;
      bar.style.width = (started ? frac * 100 : 100) + '%';
      root.classList.toggle('is-hurry', started && left < 5000 && left > 0);
      if (started && root.dataset.view === 'ready' && sentKey !== key) showOptions();
      if (started && left <= 0 && root.dataset.view === 'question') { $$('.gp-opt').forEach(function (b) { b.disabled = true; }); }
    };

    function showOptions() {
      show('question');
      var q = curQ;
      bind('text2').textContent = q.text;
      var box = bind('opts');
      box.className = 'gp-opts n' + q.opts.length;
      box.innerHTML = q.opts.map(function (o, i) {
        return '<button type="button" class="gp-opt go-' + i + '" data-choice="' + i + '">' + (SHAPES[i] || '') + '<span>' + esc(o) + '</span></button>';
      }).join('');
    }

    root.addEventListener('click', function (ev) {
      var b = ev.target.closest('.gp-opt');
      if (!b || b.disabled || !curS) return;
      var choice = +b.dataset.choice;
      var qIndex = curS.q;
      $$('.gp-opt').forEach(function (x) { x.disabled = true; });
      if (navigator.vibrate) navigator.vibrate(25);
      sentKey = key;
      bind('sentShape').innerHTML = '<span class="go-' + choice + '">' + (SHAPES[choice] || '') + '</span>';
      show('sent');
      api('answer', { q: qIndex, choice: choice }).then(function (s) {
        if (!s.ok && s.error) toast(s.error);
        if (s.state) { last = s; render(s); }
      }).catch(function () { toast('Không gửi được câu trả lời. Kiểm tra mạng nhé.'); sentKey = ''; showOptions(); });
    });

    function head(s) {
      if (!s.me) return;
      bind('score').textContent = fmt(s.me.score);
      bind('rank').textContent = s.me.rank && s.state !== 'lobby' ? 'Hạng ' + s.me.rank + '/' + s.players : '';
    }

    return function (s) {
      curS = s;
      head(s);
      root.classList.remove('is-ok', 'is-bad');
      if (s.state === 'lobby') {
        show('lobby');
        bind('players').textContent = s.players;
        bar.style.width = '0%';
        return;
      }
      var k = s.state + ':' + s.q;
      var q = s.question;
      if (s.state === 'question' && q) {
        if (key !== k) {
          key = k;
          curQ = q;
          root.classList.remove('is-hurry');
          bind('qno').textContent = 'Câu ' + (s.q + 1) + '/' + s.total;
          bind('label').textContent = q.label;
          bind('text').textContent = q.text;
          if (s.my_choice != null) { sentKey = k; show('sent'); }
          else if (s.starts_in_ms > 0) show('ready');
          else showOptions();
        } else if (s.my_choice != null && root.dataset.view !== 'sent') {
          sentKey = k;
          show('sent');
        }
        syncClock(s, k);
        return;
      }
      if (s.state === 'reveal' && q) {
        if (key === k) { root.classList.add(s.my_ok ? 'is-ok' : 'is-bad'); return; }
        key = k;
        stopClock();
        bar.style.width = '0%';
        root.classList.remove('is-hurry');
        root.classList.add(s.my_ok ? 'is-ok' : 'is-bad');
        var html;
        var right = q.opts[q.ans];
        if (s.my_choice == null) {
          html = '<div class="gr-ic">⏰</div><h1>Hết giờ!</h1><p class="gr-ans">Đáp án: <b>' + esc(right) + '</b></p>';
        } else if (s.my_ok) {
          html = '<div class="gr-ic">✓</div><h1>Chính xác!</h1><div class="gr-pts">+' + fmt(s.my_points) + '</div>' +
            (s.me.streak >= 2 ? '<p class="gr-streak">🔥 ' + s.me.streak + ' câu đúng liên tiếp</p>' : '');
        } else {
          html = '<div class="gr-ic">✕</div><h1>Chưa đúng</h1><p class="gr-ans">Đáp án: <b>' + esc(right) + '</b></p><p class="gr-tip">Câu sau cố lên nhé!</p>';
        }
        html += '<p class="gr-rank">' + (s.me.rank === 1 ? 'Bạn đang dẫn đầu! 👑' : 'Bạn đang hạng ' + s.me.rank + ' trên ' + s.players) + '</p>';
        bind('result').innerHTML = html;
        show('result');
        return;
      }
      if (s.state === 'ended') {
        if (key === 'ended') return;
        key = 'ended';
        stopClock();
        bar.style.width = '0%';
        var me = s.me || {};
        var medal = ['', '🥇', '🥈', '🥉'][me.rank] || '🎉';
        bind('final').innerHTML = '<div class="gf-medal">' + medal + '</div><h1>Hạng ' + me.rank + '<small> / ' + s.players + '</small></h1>' +
          '<div class="gf-stats"><div><b>' + fmt(me.score || 0) + '</b><span>điểm</span></div><div><b>' + (me.correct || 0) + '/' + s.total + '</b><span>câu đúng</span></div>' +
          '<div><b>+' + (me.xp || 0) + '</b><span>XP</span></div><div class="gf-coin"><b>+' + (me.coins || 0) + '</b><span>xu</span></div></div>' +
          (me.xp ? '' : '<p class="gr-tip">Bạn chưa trả lời câu nào nên chưa nhận thưởng.</p>') +
          '<div class="gf-actions"><a class="btn btn-lg" href="learn.php">Về Học hôm nay</a><a class="btn btn-secondary" href="learn.php?page=shop">🪙 Cửa hàng</a></div>';
        show('ended');
        if (me.rank && me.rank <= 3 && me.xp) confetti();
      }
    };
  }
})();
