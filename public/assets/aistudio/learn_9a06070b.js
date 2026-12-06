// Học tiếng Anh vui: phát âm, thẻ từ và màn hình làm bài 5 phút
(function () {
  'use strict';

  /* ---------------- Phát âm (giọng đọc có sẵn của trình duyệt) ---------------- */
  var TTS = {
    ok: 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window,
    voice: null,
    pick: function () {
      if (!this.ok) return;
      var vs = window.speechSynthesis.getVoices() || [];
      var en = vs.filter(function (v) { return /^en[-_]/i.test(v.lang); });
      this.voice = en.find(function (v) { return /en[-_]US/i.test(v.lang) && /Google|Natural|Aria|Jenny|Zira|Samantha/i.test(v.name); })
        || en.find(function (v) { return /en[-_]US/i.test(v.lang); }) || en[0] || null;
    },
    say: function (text, slow) {
      if (!this.ok || !text) return false;
      try {
        window.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-US';
        if (this.voice) u.voice = this.voice;
        u.rate = slow ? 0.6 : 0.92;
        window.speechSynthesis.speak(u);
        return true;
      } catch (e) { return false; }
    }
  };
  if (TTS.ok) { TTS.pick(); window.speechSynthesis.onvoiceschanged = function () { TTS.pick(); }; }
  window.LHSSpeak = TTS;

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-say]');
    if (!b) return;
    ev.preventDefault();
    ev.stopPropagation();
    TTS.say(b.getAttribute('data-say'), b.hasAttribute('data-slow'));
    b.classList.add('is-saying');
    setTimeout(function () { b.classList.remove('is-saying'); }, 600);
  });

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function norm(s) { return String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, '').replace(/\s+/g, ' ').trim(); }
  function lev(a, b) {
    var m = a.length, n = b.length, d = [], i, j;
    for (i = 0; i <= m; i++) { d[i] = [i]; }
    for (j = 0; j <= n; j++) { d[0][j] = j; }
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }

  /* ---------------- Thẻ từ lật ---------------- */
  document.querySelectorAll('.fc[data-cards]').forEach(function (root) {
    var cards = [];
    try { cards = JSON.parse(root.getAttribute('data-cards')) || []; } catch (e) { cards = []; }
    if (!cards.length) return;
    var i = 0;
    var card = root.querySelector('.fc-card');
    function show() {
      var c = cards[i];
      card.classList.remove('is-flipped');
      root.querySelector('.fc-word').textContent = c.word;
      root.querySelector('.fc-ipa').textContent = c.ipa || '';
      root.querySelector('.fc-meaning').textContent = c.meaning;
      root.querySelector('.fc-example').textContent = c.example || '';
      root.querySelector('.fc-say-ex').style.display = c.example ? '' : 'none';
      root.querySelector('.fc-count').textContent = (i + 1) + ' / ' + cards.length;
    }
    function go(d) { i = (i + d + cards.length) % cards.length; show(); }
    card.addEventListener('click', function (ev) { if (ev.target.closest('.say-btn')) return; card.classList.toggle('is-flipped'); });
    card.addEventListener('keydown', function (ev) { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); card.classList.toggle('is-flipped'); } });
    root.querySelector('.fc-prev').addEventListener('click', function () { go(-1); });
    root.querySelector('.fc-next').addEventListener('click', function () { go(1); });
    root.querySelector('.fc-shuffle').addEventListener('click', function () { cards = shuffle(cards); i = 0; show(); });
    root.querySelector('.fc-say').addEventListener('click', function (ev) { ev.stopPropagation(); TTS.say(cards[i].word); });
    root.querySelector('.fc-say-ex').addEventListener('click', function (ev) { ev.stopPropagation(); TTS.say(cards[i].example); });
    document.addEventListener('keydown', function (ev) {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if (ev.key === 'ArrowLeft') go(-1);
      if (ev.key === 'ArrowRight') go(1);
    });
    if (!TTS.ok) root.querySelectorAll('.say-btn').forEach(function (b) { b.style.display = 'none'; });
    show();
  });

  // ---------------- Nhận giọng nói (Chrome/Edge) ----------------
  var SRClass = window.SpeechRecognition || window.webkitSpeechRecognition;
  var MIC = { ok: !!SRClass, broken: '' };
  if (MIC.ok && window.isSecureContext === false) {
    MIC.ok = false;
    MIC.broken = 'Micro chỉ dùng được khi mở trang bằng localhost hoặc https://. Bạn vẫn luyện được bằng cách tự chấm.';
  }
  var activeRec = null;
  function stopRec() { if (activeRec) { try { activeRec.abort(); } catch (e) { /* đã dừng */ } activeRec = null; } }
  var MIC_SVG = '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/></svg>';

  /** So câu đọc được với câu mẫu: trả về điểm 0–100 và đánh dấu từng từ của câu mẫu */
  function pronScore(target, heard) {
    var disp = String(target).split(/\s+/).filter(Boolean);
    var t = disp.map(norm);
    var h = norm(heard).split(' ').filter(Boolean);
    var marks = t.map(function (w) { return w === '' ? true : false; });
    var idx = [];
    t.forEach(function (w, k) { if (w !== '') idx.push(k); });
    if (!idx.length || !h.length) return { score: 0, marks: marks, disp: disp };
    function close(a, b) { if (a === b) return 1; var m = Math.max(a.length, b.length); return m ? 1 - lev(a, b) / m : 0; }
    if (idx.length === 1) {
      var w = t[idx[0]], best = 0;
      h.forEach(function (x) { best = Math.max(best, close(w, x)); });
      best = Math.max(best, close(w, h.join('')));
      marks[idx[0]] = best >= 0.75;
      return { score: Math.round(best * 100), marks: marks, disp: disp };
    }
    // nhiều từ: dãy con chung dài nhất theo từ, từ gần đúng (≥ 75%) cũng tính
    var n = idx.length, m = h.length, dp = [], i, j;
    for (i = 0; i <= n; i++) { dp[i] = []; for (j = 0; j <= m; j++) dp[i][j] = 0; }
    for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) {
      var c = close(t[idx[i - 1]], h[j - 1]);
      dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1], c >= 0.75 ? dp[i - 1][j - 1] + c : 0);
    }
    i = n; j = m;
    while (i > 0 && j > 0) {
      var cc = close(t[idx[i - 1]], h[j - 1]);
      if (cc >= 0.75 && Math.abs(dp[i][j] - (dp[i - 1][j - 1] + cc)) < 1e-9) { marks[idx[i - 1]] = true; i--; j--; }
      else if (dp[i - 1][j] >= dp[i][j - 1]) i--; else j--;
    }
    var extra = Math.max(0, m - n);
    var score = dp[n][m] / n - extra * 0.05;
    return { score: Math.max(0, Math.min(100, Math.round(score * 100))), marks: marks, disp: disp };
  }
  window.LHSPron = { score: pronScore, mic: MIC };

  /* ---------------- Màn hình làm bài ---------------- */
  var app = document.getElementById('lesson-app');
  var dataEl = document.getElementById('lesson-data');
  if (!app || !dataEl) return;
  var L = JSON.parse(dataEl.textContent);
  var stage = document.getElementById('lesson-stage');
  var foot = document.getElementById('lesson-foot');
  var fb = document.getElementById('lesson-feedback');
  var mainBtn = document.getElementById('lesson-main');
  var skipBtn = document.getElementById('lesson-skip');
  var bar = document.getElementById('lesson-bar');
  var sfxBtn = document.getElementById('lesson-sfx');

  // Âm thanh vui khi đúng/sai (tự tạo, không cần file)
  var SFX = {
    on: true, ctx: null,
    tone: function (freqs, dur) {
      if (!this.on) return;
      try {
        this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
        var t0 = this.ctx.currentTime, self = this;
        freqs.forEach(function (f, k) {
          var o = self.ctx.createOscillator(), g = self.ctx.createGain(), t = t0 + k * 0.09;
          o.type = 'triangle'; o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(g); g.connect(self.ctx.destination);
          o.start(t); o.stop(t + dur + 0.05);
        });
      } catch (e) { /* bỏ qua */ }
    },
    good: function () { this.tone([660, 990], 0.2); },
    bad: function () { this.tone([240, 190], 0.25); },
    done: function () { this.tone([523, 659, 784, 1046], 0.3); }
  };
  try { SFX.on = localStorage.getItem('lhs-sfx') !== '0'; } catch (e) { /* bỏ qua */ }
  function paintSfx() { sfxBtn.textContent = SFX.on ? '🔔' : '🔕'; sfxBtn.title = SFX.on ? 'Tắt âm thanh' : 'Bật âm thanh'; }
  sfxBtn.addEventListener('click', function () { SFX.on = !SFX.on; try { localStorage.setItem('lhs-sfx', SFX.on ? '1' : '0'); } catch (e) { /* bỏ qua */ } paintSfx(); });
  paintSfx();

  var queue = L.exercises.map(function (ex, k) { return Object.assign({ _k: k, _try: 0 }, ex); });
  var totalSteps = queue.length;
  var doneSteps = 0;
  var results = [];      // lần trả lời đầu tiên: {wid, ok}
  var correctFirst = 0;
  var cur = null;        // bài đang làm
  var phase = 'answer';  // answer | feedback | end
  var check = null;      // hàm chấm của bài hiện tại: trả về {ok, answer, note}
  var keyHook = null;    // phím tắt riêng của bài đang làm (ví dụ gõ chữ cái khi xếp chữ)
  var gameTimer = null;  // đồng hồ của mini game (nhanh tay), luôn dừng khi sang bài khác
  var startedAt = Date.now();

  function setBar() { bar.style.width = Math.round(doneSteps * 100 / Math.max(1, totalSteps)) + '%'; }
  function setMain(text, enabled) { mainBtn.textContent = text; mainBtn.disabled = !enabled; }
  function sayBtn(text, label, slow) {
    if (!TTS.ok) return '';
    return '<button type="button" class="say-btn' + (slow ? ' say-slow' : '') + '" data-say="' + esc(text) + '"' + (slow ? ' data-slow' : '') + ' aria-label="' + esc(label || 'Nghe') + '">' + (slow ? '🐢' : '🔊') + '</button>';
  }
  function bigListen(text) {
    return '<div class="listen-row"><button type="button" class="listen-big" data-say="' + esc(text) + '" aria-label="Nghe">🔊</button>'
      + '<button type="button" class="listen-slow" data-say="' + esc(text) + '" data-slow aria-label="Nghe chậm">🐢</button></div>';
  }

  // Lựa chọn dạng thẻ (dùng chung cho các dạng chọn đáp án)
  function choices(options, answer, cls) {
    var picked = null;
    var html = '<div class="choices ' + (cls || '') + '">' + options.map(function (o, k) {
      return '<button type="button" class="choice" data-v="' + esc(o) + '"><kbd>' + (k + 1) + '</kbd><span>' + esc(o) + '</span></button>';
    }).join('') + '</div>';
    return {
      html: html,
      bind: function () {
        stage.querySelectorAll('.choice').forEach(function (b) {
          b.addEventListener('click', function () {
            if (phase !== 'answer') return;
            stage.querySelectorAll('.choice').forEach(function (x) { x.classList.remove('is-picked'); });
            b.classList.add('is-picked');
            picked = b.getAttribute('data-v');
            setMain('Kiểm tra', true);
          });
        });
      },
      check: function () {
        var ok = picked === answer;
        stage.querySelectorAll('.choice').forEach(function (x) {
          var v = x.getAttribute('data-v');
          if (v === answer) x.classList.add('is-right');
          else if (v === picked) x.classList.add('is-wrong');
          x.disabled = true;
        });
        return { ok: ok, answer: answer };
      }
    };
  }


  var RENDER = {
    intro: function (ex) {
      stage.innerHTML = '<div class="ex-kicker">✨ Từ mới</div>'
        + '<div class="intro-card"><div class="intro-word">' + esc(ex.word) + ' ' + sayBtn(ex.word, 'Nghe') + sayBtn(ex.word, 'Nghe chậm', true) + '</div>'
        + (ex.ipa ? '<div class="intro-ipa">' + esc(ex.ipa) + '</div>' : '')
        + '<div class="intro-meaning">' + esc(ex.meaning) + '</div>'
        + (ex.example ? '<div class="intro-example">' + sayBtn(ex.example, 'Nghe câu') + ' <span>' + esc(ex.example) + '</span></div>' : '')
        + '</div>';
      TTS.say(ex.word);
      setMain('Tiếp tục', true);
      skipBtn.hidden = true;
      return null;
    },
    meaning_pick: function (ex) {
      var c = choices(ex.options, ex.answer, 'choices-2');
      stage.innerHTML = '<div class="ex-kicker">Chọn nghĩa đúng</div><div class="ex-word">' + sayBtn(ex.word) + ' ' + esc(ex.word) + '</div>' + c.html;
      c.bind(); TTS.say(ex.word);
      return c.check;
    },
    listen_pick: function (ex) {
      var c = choices(ex.options, ex.answer, 'choices-2');
      stage.innerHTML = '<div class="ex-kicker">🎧 Nghe và chọn từ bạn nghe được</div>' + (TTS.ok ? bigListen(ex.word) : '<div class="ex-word">' + esc(ex.ipa || ex.meaning) + '</div>') + c.html;
      c.bind(); setTimeout(function () { TTS.say(ex.word); }, 250);
      return c.check;
    },
    reverse_pick: function (ex) {
      var c = choices(ex.options, ex.answer, 'choices-2');
      stage.innerHTML = '<div class="ex-kicker">Chọn từ tiếng Anh có nghĩa là</div><div class="ex-word vi">“' + esc(ex.meaning) + '”</div>' + c.html;
      c.bind();
      return c.check;
    },
    fill_blank: function (ex) {
      var c = choices(ex.options, ex.answer, 'choices-2');
      stage.innerHTML = '<div class="ex-kicker">Chọn từ điền vào chỗ trống</div><div class="ex-sentence">' + esc(ex.before) + '<span class="blank">_____</span>' + esc(ex.after) + '</div>' + c.html;
      c.bind();
      return function () {
        var r = c.check();
        stage.querySelector('.blank').textContent = ex.answer;
        stage.querySelector('.blank').classList.add(r.ok ? 'is-right' : 'is-wrong');
        r.say = ex.example;
        return r;
      };
    },
    listen_type: function (ex) {
      stage.innerHTML = '<div class="ex-kicker">🎧 Nghe và gõ lại từ</div>' + (TTS.ok ? bigListen(ex.word) : '')
        + '<div class="ex-hint">Gợi ý nghĩa: <strong>' + esc(ex.meaning) + '</strong></div>'
        + '<input type="text" class="type-input" id="type-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Gõ từ tiếng Anh…" aria-label="Gõ từ bạn nghe được">';
      var inp = document.getElementById('type-input');
      inp.addEventListener('input', function () { setMain('Kiểm tra', inp.value.trim() !== ''); });
      setTimeout(function () { inp.focus(); TTS.say(ex.word); }, 250);
      return function () {
        var a = norm(inp.value), b = norm(ex.answer);
        var ok = a === b, note = '';
        if (!ok && b.length >= 5 && lev(a, b) === 1) { ok = true; note = 'Gần đúng! Chú ý chính tả: ' + ex.answer; }
        inp.disabled = true;
        inp.classList.add(ok ? 'is-right' : 'is-wrong');
        return { ok: ok, answer: ex.answer, note: note };
      };
    },
    order_sentence: function (ex) {
      stage.innerHTML = '<div class="ex-kicker">🧩 Sắp xếp thành câu đúng</div>' + (TTS.ok ? bigListen(ex.answer) : '')
        + '<div class="ex-hint">Nghĩa của từ chính: <strong>' + esc(ex.word) + '</strong> = ' + esc(ex.meaning) + '</div>'
        + '<div class="tile-wrap" id="tile-wrap"><div class="tile-line" id="tile-line"></div><div class="tile-bank" id="tile-bank">'
        + ex.tiles.map(function (t, k) { return '<button type="button" class="tile" data-k="' + k + '">' + esc(t) + '</button>'; }).join('') + '</div></div>';
      var line = document.getElementById('tile-line'), bank = document.getElementById('tile-bank');
      function refresh() { setMain('Kiểm tra', line.children.length > 0); }
      document.getElementById('tile-wrap').addEventListener('click', function onTile(ev) {
        var t = ev.target.closest('.tile');
        if (!t || phase !== 'answer') return;
        (t.parentElement === bank ? line : bank).appendChild(t);
        refresh();
      });
      return function () {
        var built = Array.prototype.map.call(line.children, function (t) { return t.textContent; }).join(' ');
        var ok = norm(built) === norm(ex.answer);
        line.classList.add(ok ? 'is-right' : 'is-wrong');
        return { ok: ok, answer: ex.answer, say: ex.answer };
      };
    },
    match: function (ex) {
      var left = shuffle(ex.pairs), right = shuffle(ex.pairs);
      var wrongs = {};
      stage.innerHTML = '<div class="ex-kicker">🔗 Ghép từ với nghĩa</div><div class="match-grid"><div class="match-col">'
        + left.map(function (p) { return '<button type="button" class="match-item" data-side="en" data-w="' + esc(p.wid) + '">' + esc(p.word) + '</button>'; }).join('')
        + '</div><div class="match-col">'
        + right.map(function (p) { return '<button type="button" class="match-item" data-side="vi" data-w="' + esc(p.wid) + '">' + esc(p.meaning) + '</button>'; }).join('')
        + '</div></div>';
      var sel = { en: null, vi: null }, left2 = ex.pairs.length;
      skipBtn.hidden = true;
      setMain('Kiểm tra', false);
      stage.querySelectorAll('.match-item').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.classList.contains('is-done')) return;
          var side = b.getAttribute('data-side');
          if (sel[side]) sel[side].classList.remove('is-picked');
          sel[side] = b; b.classList.add('is-picked');
          if (side === 'en') { var p = ex.pairs.find(function (x) { return x.wid === b.getAttribute('data-w'); }); if (p) TTS.say(p.word); }
          if (sel.en && sel.vi) {
            var a = sel.en, c = sel.vi;
            if (a.getAttribute('data-w') === c.getAttribute('data-w')) {
              [a, c].forEach(function (x) { x.classList.remove('is-picked'); x.classList.add('is-done'); });
              SFX.tone([700], 0.12);
              left2--;
              if (left2 === 0) finishMatch();
            } else {
              wrongs[a.getAttribute('data-w')] = true; wrongs[c.getAttribute('data-w')] = true;
              [a, c].forEach(function (x) { x.classList.remove('is-picked'); x.classList.add('is-shake'); setTimeout(function () { x.classList.remove('is-shake'); }, 450); });
              SFX.bad();
            }
            sel = { en: null, vi: null };
          }
        });
      });
      function finishMatch() {
        var nWrong = Object.keys(wrongs).length;
        if (cur._try === 0) ex.pairs.forEach(function (p) { var ok = !wrongs[p.wid]; results.push({ wid: p.wid, ok: ok }); if (ok) correctFirst++; });
        showFeedback({ ok: nWrong === 0, answer: '', note: nWrong === 0 ? 'Ghép đúng hết ngay lần đầu!' : 'Bạn đã ghép xong. Những từ ghép nhầm sẽ được ôn lại sớm.' }, true);
      }
      return 'self';
    },
    flip: function (ex) {
      var n = ex.pairs.length;
      var cards = [];
      ex.pairs.forEach(function (p) {
        cards.push({ wid: p.wid, kind: 'en', text: p.word });
        cards.push({ wid: p.wid, kind: 'vi', text: p.meaning });
      });
      cards = shuffle(cards);
      var wrongs = {}, seen = {}, matched = 0, flips = 0, first = null, busy = true;
      stage.innerHTML = '<div class="ex-kicker">🃏 Lật thẻ tìm cặp từ và nghĩa</div>'
        + '<div class="flip-status"><span id="flip-msg">Ghi nhớ nhanh các thẻ…</span><span>Cặp: <b id="flip-n">0</b>/' + n + '</span></div>'
        + '<div class="flip-grid" id="flip-grid">' + cards.map(function (c, k) {
          return '<button type="button" class="flip-card is-' + c.kind + ' is-up" data-k="' + k + '" aria-label="Thẻ ' + (k + 1) + '">'
            + '<span class="flip-in"><span class="flip-face flip-front" aria-hidden="true">?</span><span class="flip-face flip-back">' + esc(c.text) + '</span></span></button>';
        }).join('') + '</div>';
      skipBtn.hidden = true;
      setMain('Kiểm tra', false);
      var grid = document.getElementById('flip-grid'), msg = document.getElementById('flip-msg'), cnt = document.getElementById('flip-n');
      var started = true;
      setTimeout(function () {
        grid.querySelectorAll('.flip-card').forEach(function (b) { b.classList.remove('is-up'); });
        busy = false;
        msg.textContent = 'Lật hai thẻ để tìm cặp từ và nghĩa';
      }, 2300);
      grid.addEventListener('click', function (ev) {
        var b = ev.target.closest('.flip-card');
        if (!b || busy || !started || b === first || b.classList.contains('is-done')) return;
        var c = cards[parseInt(b.getAttribute('data-k'), 10)];
        b.classList.add('is-up');
        if (c.kind === 'en') TTS.say(c.text);
        if (!first) { first = b; return; }
        var a = first; first = null; flips++;
        var ca = cards[parseInt(a.getAttribute('data-k'), 10)];
        if (ca.wid === c.wid && ca.kind !== c.kind) {
          [a, b].forEach(function (x) { x.classList.remove('is-up'); x.classList.add('is-done'); });
          SFX.tone([700, 880], 0.12);
          matched++;
          cnt.textContent = matched;
          if (matched === n) finishFlip();
        } else {
          busy = true;
          // Chỉ tính sai khi lật lại thẻ mà lần trước bạn đã thấy rồi (lần đầu khám phá thì miễn phí)
          [a, b].forEach(function (x) {
            var k = x.getAttribute('data-k'), cc = cards[parseInt(k, 10)];
            if (seen[k]) wrongs[cc.wid] = true;
            seen[k] = true;
            x.classList.add('is-miss');
          });
          SFX.bad();
          setTimeout(function () {
            [a, b].forEach(function (x) { x.classList.remove('is-up', 'is-miss'); });
            busy = false;
          }, 950);
        }
      });
      function finishFlip() {
        var nWrong = Object.keys(wrongs).length;
        if (cur._try === 0) ex.pairs.forEach(function (p) { var ok = !wrongs[p.wid]; results.push({ wid: p.wid, ok: ok }); if (ok) correctFirst++; });
        showFeedback({ ok: nWrong === 0, answer: '', note: nWrong === 0 ? 'Trí nhớ tuyệt vời! Không lật nhầm thẻ nào đã biết.' : 'Xong rồi! ' + nWrong + ' từ bạn đã lật nhầm sẽ được ôn lại sớm. Lật ' + flips + ' lượt.' }, true);
      }
      return 'self';
    },
    scramble: function (ex) {
      var n = ex.answer.length;
      var slots = [];
      for (var i = 0; i < n; i++) slots.push(null);
      var locked = false;
      stage.innerHTML = '<div class="ex-kicker">🔤 Xếp chữ cái thành từ tiếng Anh</div>'
        + '<div class="sc-meaning">' + esc(ex.meaning) + '</div>'
        + '<div class="sc-sub">' + (ex.ipa ? '<span>' + esc(ex.ipa) + '</span>' : '') + sayBtn(ex.word, 'Nghe gợi ý') + '</div>'
        + '<div class="sc-slots" id="sc-slots" aria-label="Các ô chữ">' + slots.map(function (x, k) { return '<button type="button" class="sc-slot" data-i="' + k + '" aria-label="Ô ' + (k + 1) + '"></button>'; }).join('') + '</div>'
        + '<div class="sc-bank" id="sc-bank">' + ex.letters.map(function (l, k) { return '<button type="button" class="sc-tile" data-k="' + k + '">' + esc(l) + '</button>'; }).join('') + '</div>'
        + '<div class="sc-hint-key">Bạn cũng có thể gõ chữ cái trên bàn phím · Backspace để xóa</div>';
      var slotsEl = document.getElementById('sc-slots'), bank = document.getElementById('sc-bank');
      var slotBtns = slotsEl.querySelectorAll('.sc-slot'), tileBtns = bank.querySelectorAll('.sc-tile');
      function paint() {
        slots.forEach(function (k, i) {
          slotBtns[i].textContent = k === null ? '' : ex.letters[k];
          slotBtns[i].classList.toggle('is-filled', k !== null);
        });
        tileBtns.forEach(function (t, k) { t.classList.toggle('is-used', slots.indexOf(k) >= 0); });
        setMain('Kiểm tra', slots.every(function (k) { return k !== null; }));
      }
      function put(k) {
        if (locked || phase !== 'answer') return;
        var at = slots.indexOf(null);
        if (at < 0 || slots.indexOf(k) >= 0) return;
        slots[at] = k;
        paint();
      }
      function takeAt(i) {
        if (locked || phase !== 'answer' || slots[i] === null) return;
        slots[i] = null;
        paint();
      }
      bank.addEventListener('click', function (ev) {
        var t = ev.target.closest('.sc-tile');
        if (t) put(parseInt(t.getAttribute('data-k'), 10));
      });
      slotsEl.addEventListener('click', function (ev) {
        var s = ev.target.closest('.sc-slot');
        if (s) takeAt(parseInt(s.getAttribute('data-i'), 10));
      });
      keyHook = function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return false;
        if (ev.key === 'Backspace') {
          for (var i = n - 1; i >= 0; i--) if (slots[i] !== null) { takeAt(i); break; }
          return true;
        }
        if (/^[a-zA-Z]$/.test(ev.key)) {
          var ch = ev.key.toLowerCase();
          for (var k = 0; k < ex.letters.length; k++) {
            if (ex.letters[k] === ch && slots.indexOf(k) < 0) { put(k); break; }
          }
          return true;
        }
        return false;
      };
      paint();
      return function () {
        locked = true;
        var built = slots.map(function (k) { return k === null ? '' : ex.letters[k]; }).join('');
        var ok = built === ex.answer;
        slotsEl.classList.add(ok ? 'is-right' : 'is-wrong');
        if (!ok) ex.answer.split('').forEach(function (ch, i) { slotBtns[i].textContent = ch; slotBtns[i].classList.add('is-filled'); });
        tileBtns.forEach(function (t) { t.disabled = true; });
        return { ok: ok, answer: ex.word, say: ex.word };
      };
    },
    speed: function (ex) {
      var secs = ex.seconds || 30;
      // Vòng 1: mỗi từ một câu (đảm bảo gặp đủ từ); vòng 2: các câu còn lại; hết thì quay vòng
      var byWid = {}, firstRound = [], rest = [];
      shuffle(ex.questions).forEach(function (q) {
        if (!byWid[q.wid]) { byWid[q.wid] = true; firstRound.push(q); } else rest.push(q);
      });
      var wids = Object.keys(byWid);
      var seq = shuffle(firstRound).concat(shuffle(rest));
      var qi = 0, score = 0, asked = 0, combo = 0, bestCombo = 0, running = false, answered = false;
      var wrongW = {}, seenW = {}, t0 = 0, curQ = null, token = 0;
      skipBtn.hidden = true;
      setMain('Kiểm tra', false);
      foot.className = 'lesson-foot is-hidden';
      stage.innerHTML = '<div class="spd-start"><div class="spd-bolt" aria-hidden="true">⚡</div><h2>Nhanh tay ' + secs + ' giây</h2>'
        + '<p>Chọn nghĩa đúng của từ thật nhanh. Trả lời đúng liên tiếp để nhận chuỗi combo!</p>'
        + '<div class="spd-rules"><span>⏱ ' + secs + ' giây</span><span>✓ Đúng +1 điểm</span><span>🔥 Combo liên tiếp</span></div>'
        + '<button type="button" class="btn btn-lg" id="spd-go">Bắt đầu</button></div>';
      var go = document.getElementById('spd-go');
      go.focus();
      go.addEventListener('click', play);

      function play() {
        running = true;
        t0 = Date.now();
        stage.innerHTML = '<div class="spd-hud"><span class="spd-time" id="spd-time">' + secs + '</span>'
          + '<div class="spd-timebar" id="spd-bar"><span></span></div><span class="spd-score" id="spd-score">0 điểm</span></div>'
          + '<div class="spd-combo" id="spd-combo"></div><div id="spd-box"></div>';
        var timeEl = document.getElementById('spd-time'), barEl = document.getElementById('spd-bar');
        gameTimer = setInterval(function () {
          var left = Math.max(0, secs - (Date.now() - t0) / 1000);
          timeEl.textContent = Math.ceil(left);
          barEl.firstElementChild.style.width = (left * 100 / secs) + '%';
          var low = left <= 8;
          timeEl.classList.toggle('is-low', low);
          barEl.classList.toggle('is-low', low);
          if (left <= 0) end();
        }, 100);
        ask();
      }

      function hud() {
        document.getElementById('spd-score').textContent = score + ' điểm';
        var c = document.getElementById('spd-combo');
        c.textContent = combo >= 2 ? '🔥 Combo x' + combo : '';
        c.classList.remove('is-pop');
        if (combo >= 2) { void c.offsetWidth; c.classList.add('is-pop'); }
      }

      function ask() {
        if (!running) return;
        if (qi >= seq.length) { seq = seq.concat(shuffle(ex.questions)); }
        var q = seq[qi++];
        curQ = q;
        answered = false;
        token++;
        var opts = shuffle(q.options);
        var c = choices(opts, q.answer, 'choices-2');
        document.getElementById('spd-box').innerHTML = '<div class="spd-q' + (q.dir === 'vi2en' ? ' vi' : '') + '">'
          + (q.dir === 'en2vi' ? sayBtn(q.prompt, 'Nghe') + ' ' + esc(q.prompt) : '“' + esc(q.prompt) + '”') + '</div>' + c.html;
        document.getElementById('spd-box').querySelectorAll('.choice').forEach(function (b) {
          b.addEventListener('click', function () { pick(b, q); });
        });
      }

      function pick(b, q) {
        if (!running || answered) return;
        answered = true;
        var my = token;
        var v = b.getAttribute('data-v'), ok = v === q.answer;
        document.getElementById('spd-box').querySelectorAll('.choice').forEach(function (x) {
          var xv = x.getAttribute('data-v');
          if (xv === q.answer) x.classList.add('is-right');
          else if (x === b) x.classList.add('is-wrong');
          x.disabled = true;
        });
        asked++;
        seenW[q.wid] = true;
        if (ok) { score++; combo++; if (combo > bestCombo) bestCombo = combo; SFX.tone([740, 988], 0.09); }
        else { wrongW[q.wid] = true; combo = 0; SFX.bad(); }
        TTS.say(q.dir === 'en2vi' ? q.prompt : q.answer);
        hud();
        setTimeout(function () { if (running && token === my) ask(); }, ok ? 380 : 850);
      }

      function end() {
        if (!running) return;
        running = false;
        clearInterval(gameTimer);
        gameTimer = null;
        var arr = [];
        wids.forEach(function (w) { if (seenW[w]) arr.push({ wid: w, ok: !wrongW[w] }); });
        if (cur._try === 0) arr.forEach(function (r) { results.push(r); if (r.ok) correctFirst++; });
        var good = arr.filter(function (r) { return r.ok; }).length;
        var title = score >= 12 ? 'Siêu tốc độ!' : score >= 7 ? 'Nhanh lắm!' : 'Hết giờ!';
        stage.innerHTML = '<div class="spd-result"><div class="spd-bolt" aria-hidden="true">⏰</div><h2>' + title + '</h2>'
          + '<div class="spd-big">' + score + '<small>/' + asked + ' câu đúng</small></div>'
          + '<p>Combo dài nhất: <b>' + bestCombo + '</b> · ' + good + '/' + wids.length + ' từ không sai lần nào</p></div>';
        showFeedback({ ok: wids.length > 0 && good >= Math.ceil(wids.length * 0.7), answer: '',
          note: asked === 0 ? 'Chưa trả lời câu nào. Lần sau bấm đáp án thật nhanh nhé.' : 'Từ trả lời sai sẽ được ôn lại sớm.' }, true);
      }
      return 'self';
    },
    bank_mcq: function (ex) {
      var keys = Object.keys(ex.options);
      var opts = keys.map(function (k) { return ex.options[k]; });
      var c = choices(opts, ex.options[ex.answer], 'choices-1');
      stage.innerHTML = '<div class="ex-kicker">✏️ Chọn đáp án đúng</div><div class="ex-question">' + esc(ex.prompt) + '</div>' + c.html;
      c.bind();
      return c.check;
    },
    speak: function (ex) {
      var isSentence = ex.kind === 'sentence';
      var tries = 0, best = null, selfOk = null, listening = false;
      function tokens(res) {
        return String(ex.target).split(/\s+/).filter(Boolean).map(function (w, k) {
          var cls = res ? (res.marks[k] ? ' is-ok' : ' is-miss') : '';
          return '<span class="sp-w' + cls + '">' + esc(w) + '</span>';
        }).join(' ');
      }
      stage.innerHTML = '<div class="ex-kicker">🎤 ' + (isSentence ? 'Đọc to câu sau' : 'Đọc to từ này') + '</div>'
        + '<div class="speak-card">'
        + '<div class="speak-target' + (isSentence ? ' is-sentence' : '') + '" id="speak-target">' + tokens(null) + '</div>'
        + (ex.ipa ? '<div class="intro-ipa">' + esc(ex.ipa) + '</div>' : '')
        + (ex.meaning ? '<div class="speak-meaning">' + esc(ex.meaning) + '</div>' : '')
        + (TTS.ok ? bigListen(ex.target) : '')
        + '</div><div class="speak-zone" id="speak-zone"></div>';
      var zone = document.getElementById('speak-zone');
      setTimeout(function () { TTS.say(ex.target); }, 300);

      function selfZone() {
        zone.innerHTML = '<p class="speak-status">Nghe mẫu 🔊, đọc to theo, rồi tự đánh giá:</p>'
          + '<div class="self-rate"><button type="button" class="choice" data-rate="1">😊 Mình đọc tốt</button><button type="button" class="choice" data-rate="0">😕 Chưa chuẩn lắm</button></div>'
          + (MIC.broken ? '<p class="speak-note">ℹ️ ' + esc(MIC.broken) + '</p>' : '');
        zone.querySelectorAll('[data-rate]').forEach(function (b) {
          b.addEventListener('click', function () {
            if (phase !== 'answer') return;
            selfOk = b.getAttribute('data-rate') === '1';
            setMain('Kiểm tra', true);
            mainBtn.click();
          });
        });
      }
      function micZone() {
        zone.innerHTML = '<button type="button" class="mic-btn" id="mic-btn" aria-label="Bấm để nói">' + MIC_SVG + '</button>'
          + '<div class="speak-status" id="speak-status">Bấm micro rồi đọc to</div><div class="speak-result" id="speak-result"></div>'
          + '<button type="button" class="speak-self-link" id="speak-self">Không dùng micro? Tự chấm</button>';
        document.getElementById('mic-btn').addEventListener('click', function () { if (listening) stopRec(); else listen(); });
        document.getElementById('speak-self').addEventListener('click', function () { stopRec(); selfZone(); });
      }
      function status(msg) { var s = document.getElementById('speak-status'); if (s) s.textContent = msg; }
      function micFail(msg) { MIC.broken = msg; stopRec(); selfZone(); }

      function listen() {
        if (phase !== 'answer' || tries >= 3) return;
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        var rec;
        try { rec = new SRClass(); } catch (e) { return micFail('Trình duyệt này chưa hỗ trợ nhận giọng nói. Hãy dùng Chrome hoặc Edge.'); }
        activeRec = rec;
        rec.lang = 'en-US';
        rec.interimResults = true;
        rec.maxAlternatives = 5;
        rec.continuous = false;
        var gotFinal = false, failed = false;
        var btn = document.getElementById('mic-btn');
        listening = true;
        btn.classList.add('is-on');
        status('Đang nghe… hãy đọc to');
        var guard = setTimeout(function () { try { rec.stop(); } catch (e) { /* bỏ qua */ } }, isSentence ? 10000 : 6000);
        rec.onresult = function (e) {
          var r = e.results[e.results.length - 1];
          if (!r.isFinal) { status('“' + r[0].transcript + '”'); return; }
          gotFinal = true;
          var top = null, heard = '';
          for (var k = 0; k < r.length; k++) {
            var s = pronScore(ex.target, r[k].transcript);
            if (!top || s.score > top.score) { top = s; heard = r[k].transcript; }
          }
          tries++;
          if (!best || top.score >= best.score) best = top;
          document.getElementById('speak-target').innerHTML = tokens(top);
          var sc = top.score;
          var stars = sc >= 90 ? '⭐⭐⭐' : sc >= 70 ? '⭐⭐' : sc >= 40 ? '⭐' : '';
          var word = sc >= 90 ? 'Xuất sắc!' : sc >= 70 ? 'Tốt lắm!' : sc >= 40 ? 'Gần đúng rồi' : 'Chưa nghe ra';
          document.getElementById('speak-result').innerHTML = '<div class="sp-score ' + (sc >= 70 ? 'is-good' : sc >= 40 ? 'is-mid' : 'is-low') + '"><b>' + sc + '</b><span>/100</span></div>'
            + '<div class="sp-verdict"><strong>' + word + ' ' + stars + '</strong><small>Máy nghe được: “' + esc(heard) + '”</small></div>';
          if (sc >= 70) {
            status('Tuyệt! Bấm Xong hoặc đọc lại để được điểm cao hơn');
            setMain('Xong ✓', true);
            if (sc >= 85) setTimeout(function () { if (phase === 'answer' && cur === ex) mainBtn.click(); }, 1100);
          } else if (tries < 3) {
            status('Nghe mẫu rồi thử lại nhé (còn ' + (3 - tries) + ' lần)');
            setMain('Xong, sang câu khác', true);
          } else {
            status('Hết lượt thử rồi, nghe mẫu thêm vài lần nhé');
            btn.disabled = true;
            setMain('Xong, sang câu khác', true);
          }
        };
        rec.onerror = function (e) {
          failed = true;
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') micFail('Trình duyệt chưa cho dùng micro. Hãy bấm “Cho phép” khi được hỏi; micro chỉ chạy trên localhost hoặc https://.');
          else if (e.error === 'audio-capture') micFail('Không tìm thấy micro trên máy này.');
          else if (e.error === 'network') micFail('Không kết nối được dịch vụ nhận giọng nói (cần Internet).');
          else if (e.error === 'no-speech') status('Chưa nghe thấy gì. Bấm micro và nói to, rõ hơn nhé');
          else if (e.error !== 'aborted') status('Có lỗi khi nghe (' + e.error + '). Thử lại nhé');
        };
        rec.onend = function () {
          clearTimeout(guard);
          listening = false;
          if (activeRec === rec) activeRec = null;
          var b = document.getElementById('mic-btn');
          if (b) b.classList.remove('is-on');
          if (!gotFinal && !failed) status('Chưa nghe rõ. Bấm micro và thử lại nhé');
        };
        try { rec.start(); } catch (e2) { listening = false; btn.classList.remove('is-on'); status('Không bật được micro, thử lại nhé'); }
      }

      if (MIC.ok && !MIC.broken) micZone(); else selfZone();
      return function () {
        stopRec();
        var mb = document.getElementById('mic-btn');
        if (mb) mb.disabled = true;
        zone.querySelectorAll('[data-rate]').forEach(function (b) { b.disabled = true; if ((b.getAttribute('data-rate') === '1') === selfOk) b.classList.add('is-picked'); });
        if (selfOk !== null) return { ok: selfOk, answer: '', note: selfOk ? '' : 'Nghe lại mẫu và luyện thêm nhé.', say: ex.target };
        var sc = best ? best.score : 0;
        return { ok: sc >= 70, answer: '', note: best ? 'Điểm phát âm: ' + sc + '/100' + (sc >= 70 ? '' : ' · nghe mẫu và luyện thêm nhé') : 'Chưa đọc lần nào.', say: ex.target };
      };
    },
    bank_tf: function (ex) {
      var c = choices(['Đúng ✓', 'Sai ✗'], ex.answer ? 'Đúng ✓' : 'Sai ✗', 'choices-2');
      stage.innerHTML = '<div class="ex-kicker">✏️ Câu sau Đúng hay Sai?</div><div class="ex-sub">' + esc(ex.prompt) + '</div><div class="ex-question">' + esc(ex.statement) + '</div>' + c.html;
      c.bind();
      return c.check;
    }
  };

  function next() {
    phase = 'answer';
    foot.className = 'lesson-foot';
    fb.innerHTML = '';
    skipBtn.hidden = false;
    keyHook = null;
    if (gameTimer) { clearInterval(gameTimer); gameTimer = null; }
    stopRec();
    if (!queue.length) return finish();
    cur = queue.shift();
    stage.classList.remove('ex-in');
    void stage.offsetWidth;
    stage.classList.add('ex-in');
    setMain('Kiểm tra', false);
    check = RENDER[cur.t] ? RENDER[cur.t](cur) : null;
    if (cur.t === 'intro') check = null;
  }

  function showFeedback(r, fromMatch) {
    phase = 'feedback';
    skipBtn.hidden = true;
    var ok = r.ok;
    foot.className = 'lesson-foot ' + (ok ? 'is-right' : 'is-wrong');
    var praise = ['Chính xác! 🎉', 'Tuyệt vời! ⭐', 'Giỏi quá! 💪', 'Đúng rồi! 👏'];
    fb.innerHTML = '<strong>' + (ok ? praise[Math.floor(Math.random() * praise.length)] : (fromMatch ? 'Xong rồi!' : 'Chưa đúng rồi')) + '</strong>'
      + (r.note ? '<div>' + esc(r.note) + '</div>' : '')
      + (!ok && r.answer ? '<div>Đáp án: <b>' + esc(r.answer) + '</b></div>' : '');
    if (ok) SFX.good(); else if (!fromMatch) SFX.bad();
    if (r.say) TTS.say(r.say); else if (cur.word && cur.t !== 'match' && cur.t !== 'listen_type') TTS.say(cur.word);
    // Câu sai: hỏi lại ở cuối bài (1 lần)
    if (!ok && !fromMatch && cur._try === 0 && cur.t !== 'speak') {
      var again = Object.assign({}, cur, { _try: 1 });
      if (Array.isArray(again.options)) again.options = shuffle(again.options);
      else if (again.options && typeof again.options === 'object') {
        // trắc nghiệm ngữ pháp: options là {A: .., B: ..}; xáo thứ tự hiển thị nhưng giữ nguyên khóa đáp án
        var ks = shuffle(Object.keys(again.options)), o2 = {};
        ks.forEach(function (k) { o2[k] = again.options[k]; });
        again.options = o2;
      }
      if (again.tiles) again.tiles = shuffle(again.tiles);
      if (again.letters) again.letters = shuffle(again.letters);
      queue.push(again);
    } else {
      doneSteps++;
    }
    setBar();
    setMain('Tiếp tục', true);
    mainBtn.focus();
  }

  function submitAnswer(skipped) {
    if (cur.t === 'intro') { doneSteps++; setBar(); return next(); }
    if (!check || check === 'self') return;
    var r = skipped ? (cur.t === 'speak' ? { ok: false, answer: '', note: 'Đã bỏ qua câu này.', say: cur.target } : { ok: false, answer: cur.answer || '' }) : check();
    if (skipped && check) { try { check(); } catch (e) { /* hiện đáp án đúng */ } }
    if (cur._try === 0) {
      results.push({ wid: cur.wid || '', ok: !!r.ok });
      if (r.ok) correctFirst++;
    }
    showFeedback(r, false);
  }

  mainBtn.addEventListener('click', function () {
    if (phase === 'answer') submitAnswer(false);
    else if (phase === 'feedback') next();
  });
  skipBtn.addEventListener('click', function () { if (phase === 'answer' && cur.t !== 'intro') submitAnswer(true); });
  document.addEventListener('keydown', function (ev) {
    if (phase === 'end') return;
    var typing = document.activeElement && document.activeElement.classList.contains('type-input');
    if (keyHook && phase === 'answer' && ev.key !== 'Enter' && keyHook(ev)) { ev.preventDefault(); return; }
    if (ev.key === 'Enter') {
      if (!mainBtn.disabled) { ev.preventDefault(); mainBtn.click(); }
      return;
    }
    if (typing || phase !== 'answer') return;
    var n = parseInt(ev.key, 10);
    if (n >= 1 && n <= 9) {
      var b = stage.querySelectorAll('.choice')[n - 1];
      if (b) b.click();
    }
  });

  function finish() {
    phase = 'end';
    bar.style.width = '100%';
    foot.className = 'lesson-foot is-hidden';
    stage.innerHTML = '<div class="lesson-saving"><div class="spinner"></div>Đang lưu kết quả…</div>';
    var payload = { token: app.getAttribute('data-token'), results: results, seconds: Math.round((Date.now() - startedAt) / 1000) };
    function send() {
      fetch('learn.php?action=finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d.ok) throw new Error((d && d.error) || 'Không lưu được');
          endScreen(d);
        })
        .catch(function (err) {
          stage.innerHTML = '<div class="end-card"><div style="font-size:44px;">😕</div><h2>Chưa lưu được kết quả</h2><p class="muted">' + esc(err.message) + '</p>'
            + '<div class="end-actions"><button type="button" class="btn" id="retry-save">Thử lại</button><a class="btn btn-secondary" href="learn.php">Về trang học</a></div></div>';
          var rb = document.getElementById('retry-save');
          if (rb) rb.addEventListener('click', function () { stage.innerHTML = '<div class="lesson-saving"><div class="spinner"></div>Đang lưu kết quả…</div>'; send(); });
        });
    }
    send();
  }

  function endScreen(d) {
    SFX.done();
    var acc = d.total ? Math.round(d.correct * 100 / d.total) : 100;
    var mins = Math.max(1, Math.round((Date.now() - startedAt) / 60000));
    var goalPct = Math.min(100, Math.round(d.today * 100 / Math.max(1, d.goal)));
    var P = d.path || null;
    var title = d.perfect ? 'Hoàn hảo! Không sai câu nào 🌟' : acc >= 80 ? 'Làm tốt lắm! 🎉' : acc >= 50 ? 'Cố lên, bạn đang tiến bộ! 💪' : 'Đã xong bài! Ôn lại thêm nhé 📚';
    var GAME_NAMES = { quiz: '🧠 Trắc nghiệm hỗn hợp', flip: '🃏 Lật thẻ ghép cặp', scramble: '🔤 Xếp chữ cái', speed: '⚡ Nhanh tay 30 giây' };
    var starsHtml = '';
    if (P) {
      starsHtml = '<div class="end-stars" role="img" aria-label="' + P.stars + ' trên 3 sao">' + [1, 2, 3].map(function (k) { return '<i class="' + (k <= P.stars ? 'on' : '') + '">★</i>'; }).join('') + '</div>'
        + '<div class="end-game">' + esc(GAME_NAMES[P.game] || 'Mini game') + '</div>';
      if (P.stars >= 3) title = 'Tuyệt đối! Đủ 3 sao ⭐';
    }
    var actions = '<a class="btn btn-lg" href="' + esc(location.href) + '">Học bài nữa</a><a class="btn btn-secondary btn-lg" href="learn.php">Về trang học</a>';
    if (P) {
      var mapUrl = 'learn.php?page=path&just=' + encodeURIComponent(P.set + ':' + P.node);
      actions = '<a class="btn btn-lg" href="' + esc(mapUrl) + '">Về bản đồ</a>'
        + (P.next ? '<a class="btn btn-secondary btn-lg" href="' + esc(P.next.url) + '">Làm bài tiếp theo</a>' : '<a class="btn btn-secondary btn-lg" href="' + esc(location.href) + '">Chơi lại bài này</a>');
    }
    stage.innerHTML = '<div class="end-card">'
      + (d.pet ? '<div class="end-pet">' + d.pet.svg + '</div>' : '<div class="end-trophy">🏆</div>')
      + '<h2>' + esc(title) + '</h2>'
      + starsHtml
      + (P && P.door_done ? '<div class="end-door">🏆 Hoàn thành Cửa “' + esc(P.door_title) + '”!<small>' + (P.all_done ? 'Bạn đã đi hết bản đồ. Chơi lại các bài để lấy đủ 3 sao.' : P.next && P.next.new_door ? 'Cửa mới “' + esc(P.next.door) + '” đã mở.' : '') + '</small></div>' : '')
      + (d.pet && d.pet.leveled ? '<p class="end-level">🎊 ' + esc(d.pet.name) + ' đã lên cấp ' + d.pet.level + '!</p>' : '')
      + '<div class="end-stats">'
      + '<div class="es es-xp"><span>Tổng XP</span><strong>+' + d.xp + '</strong></div>'
      + (typeof d.coins === 'number' ? '<div class="es es-coin"><span>Xu</span><strong>+' + d.coins + '</strong></div>' : '')
      + '<div class="es es-acc"><span>Chính xác</span><strong>' + acc + '%</strong></div>'
      + '<div class="es es-time"><span>Thời gian</span><strong>' + mins + ' phút</strong></div>'
      + '</div>'
      + '<div class="end-streak' + (d.streak_up ? ' is-up' : '') + '">🔥 <strong>' + d.streak + '</strong> ngày liên tiếp' + (d.streak_up ? ' · chuỗi được nối dài!' : '') + '</div>'
      + (d.milestone ? '<div class="end-milestone">🏅 Cột mốc chuỗi ' + d.milestone + ' ngày! Bạn được thưởng thêm xu.</div>' : '')
      + (d.badges && d.badges.length ? '<div class="end-badges"><div class="nb-title">🎉 Huy hiệu mới!</div>' + d.badges.map(function (b) {
          return '<div class="nb-item"><span class="nb-ic">' + esc(b.icon) + '</span><div><strong>' + esc(b.name) + '</strong><small>' + esc(b.desc) + ' · +' + b.coins + ' xu</small></div></div>';
        }).join('') + '</div>' : '')
      + ((d.quests && d.quests.length) || d.chest_ready ? '<div class="end-quests"><div class="nb-title">🎯 Nhiệm vụ hôm nay</div><ul>'
          + (d.quests || []).map(function (q) { return '<li>' + esc(q.icon) + ' ' + esc(q.text) + ' <b>✓ xong · nhận ' + q.coins + ' 🪙</b></li>'; }).join('')
          + (d.chest_ready ? '<li>🎁 <b>Rương nhiệm vụ đã sẵn sàng!</b></li>' : '') + '</ul><a href="learn.php#quests">Về trang học để nhận thưởng →</a></div>' : '')
      + '<div class="end-goal"><div class="end-goal-head"><span>Mục tiêu hôm nay</span><span>' + d.today + ' / ' + d.goal + ' XP</span></div><div class="set-bar"><span style="width:' + goalPct + '%"></span></div>'
      + (d.goal_reached ? '<div class="end-goal-done">🎯 Bạn vừa đạt mục tiêu hôm nay!</div>' : '') + '</div>'
      + '<div class="end-actions">' + actions + '</div>'
      + (typeof d.balance === 'number' ? '<a class="end-shop" href="learn.php?page=shop">🪙 Bạn đang có <b>' + d.balance + ' xu</b> · Mở cửa hàng →</a>' : '')
      + '</div>';
    if (d.goal_reached || d.perfect || (P && (P.door_done || P.stars >= 3)) || (d.badges && d.badges.length) || d.milestone || (d.quests && d.quests.length) || d.chest_ready) confetti();
  }

  function confetti() {
    var colors = ['#ff8a3d', '#4aa8ff', '#62c56c', '#ffd84a', '#ff5b8a'];
    for (var k = 0; k < 60; k++) {
      var s = document.createElement('i');
      s.className = 'confetti';
      s.style.left = Math.random() * 100 + 'vw';
      s.style.background = colors[k % colors.length];
      s.style.animationDelay = (Math.random() * 0.6) + 's';
      s.style.transform = 'rotate(' + Math.random() * 360 + 'deg)';
      document.body.appendChild(s);
      setTimeout(function (el) { return function () { el.remove(); }; }(s), 3200);
    }
  }

  next();
})();
