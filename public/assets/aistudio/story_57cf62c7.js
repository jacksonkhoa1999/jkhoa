/* Trang đọc truyện: nghe từng câu / cả bài, chạm từ xem nghĩa, lưu từ vào sổ, đọc theo bằng micro. */
(function () {
  'use strict';
  var root = document.getElementById('story');
  if (!root) return;
  var STORY = root.dataset.story;
  var dict = {};
  try { dict = JSON.parse(root.dataset.dict || '{}'); } catch (e) { dict = {}; }
  var pop = document.getElementById('tw-pop');
  var synth = window.speechSynthesis;
  var slow = false;
  var lines = Array.prototype.slice.call(root.querySelectorAll('.st-line'));

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var toastEl = null, toastT = 0;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'g-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2800);
  }

  // ---- Giọng đọc: mỗi nhân vật trong hội thoại một giọng nếu máy có nhiều giọng tiếng Anh ----
  function voices() {
    if (!synth) return [];
    var all = synth.getVoices().filter(function (v) { return /^en[-_]/i.test(v.lang); });
    var us = all.filter(function (v) { return /US/i.test(v.lang); });
    return us.length >= 2 ? us : all;
  }
  function speak(text, sp, onend) {
    if (!synth || !text) { if (onend) setTimeout(onend, 0); return; }
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = slow ? 0.65 : 0.92;
    var vs = voices();
    if (sp >= 0 && vs.length) {
      u.voice = vs[sp % vs.length];
      if (vs.length < 2) u.pitch = [1, 0.8, 1.25, 0.95][sp % 4];
    } else if (window.LHSSpeak && window.LHSSpeak.voice) {
      u.voice = window.LHSSpeak.voice;
    }
    if (onend) { u.onend = onend; u.onerror = onend; }
    synth.speak(u);
  }

  // ---- Nghe cả bài ----
  var playing = false, playIdx = 0;
  var playBtn = root.querySelector('[data-act="play-all"]');
  function mark(i) {
    lines.forEach(function (l, k) { l.classList.toggle('is-playing', k === i); });
    if (i >= 0 && lines[i]) lines[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function stopAll() {
    playing = false;
    if (synth) synth.cancel();
    mark(-1);
    playBtn.textContent = '▶ Nghe cả bài';
  }
  function playFrom(i) {
    if (!playing) return;
    if (i >= lines.length) { stopAll(); return; }
    playIdx = i;
    mark(i);
    var l = lines[i];
    speak(l.dataset.text, +l.dataset.sp, function () { if (playing) setTimeout(function () { playFrom(i + 1); }, 350); });
  }
  playBtn.addEventListener('click', function () {
    if (playing) { stopAll(); return; }
    if (!synth) { toast('Trình duyệt này không đọc to được. Hãy dùng Chrome hoặc Edge.'); return; }
    synth.cancel();
    playing = true;
    playBtn.textContent = '⏸ Dừng';
    playFrom(0);
  });

  root.querySelector('[data-act="slow"]').addEventListener('click', function () {
    slow = !slow;
    this.setAttribute('aria-pressed', slow ? 'true' : 'false');
    this.classList.toggle('is-on', slow);
  });
  var trans = root.querySelector('[data-act="trans"]');
  trans.addEventListener('change', function () { root.classList.toggle('show-trans', trans.checked); });

  // ---- Chạm vào từ ----
  var popWord = '';
  function closePop() { pop.hidden = true; popWord = ''; root.querySelectorAll('.tw.is-active').forEach(function (x) { x.classList.remove('is-active'); }); }
  function openPop(el) {
    var key = el.dataset.w;
    var d = dict[key];
    closePop();
    el.classList.add('is-active');
    popWord = key;
    var shown = d && d[3] ? d[3] : el.textContent;
    pop.innerHTML = '<div class="twp-head"><button type="button" class="st-btn" data-pop-say aria-label="Nghe">🔊</button><b>' + esc(shown) + '</b>' + (d && d[0] ? '<small>' + esc(d[0]) + '</small>' : '') + '<button type="button" class="twp-x" data-pop-close aria-label="Đóng">×</button></div>'
      + (d ? '<p class="twp-mean">' + esc(d[1]) + '</p><button type="button" class="btn btn-sm" data-pop-add>＋ Thêm vào sổ từ</button>'
           : '<p class="twp-mean muted">Từ này chưa có trong từ điển của lớp.</p>');
    pop.hidden = false;
    var r = el.getBoundingClientRect();
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    var left = Math.max(12, Math.min(window.innerWidth - pw - 12, r.left + r.width / 2 - pw / 2));
    var top = r.bottom + 8;
    if (top + ph > window.innerHeight - 8) top = r.top - ph - 8;
    pop.style.left = (left + window.scrollX) + 'px';
    pop.style.top = (top + window.scrollY) + 'px';
    speak(shown, -1);
  }
  root.addEventListener('click', function (ev) {
    var w = ev.target.closest('.tw');
    if (w) { ev.stopPropagation(); if (popWord === w.dataset.w && !pop.hidden) closePop(); else openPop(w); return; }
    var b = ev.target.closest('[data-act]');
    if (!b) return;
    var line = b.closest('.st-line');
    if (b.dataset.act === 'say' && line) { if (playing) stopAll(); if (synth) synth.cancel(); mark(lines.indexOf(line)); speak(line.dataset.text, +line.dataset.sp, function () { mark(-1); }); }
    if (b.dataset.act === 'mic' && line) listen(line, b);
  });
  root.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList.contains('tw')) { ev.preventDefault(); openPop(ev.target); }
  });
  pop.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-pop-close]')) closePop();
    else if (ev.target.closest('[data-pop-say]')) { var d = dict[popWord]; speak(d && d[3] ? d[3] : popWord, -1); }
    else if (ev.target.closest('[data-pop-add]')) addWord(popWord, ev.target.closest('[data-pop-add]'));
  });
  document.addEventListener('click', function (ev) { if (!pop.hidden && !pop.contains(ev.target) && !ev.target.closest('.tw')) closePop(); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closePop(); });
  window.addEventListener('resize', closePop);

  // ---- Lưu từ vào sổ ----
  function addWord(word, btn) {
    if (!word) return;
    if (btn) btn.disabled = true;
    fetch('learn.php?action=addword', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ story: STORY, word: word }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var qmsg = d.ok && d.quests && d.quests.length ? ' 🎯 Xong nhiệm vụ: ' + d.quests.map(function (q) { return q.text; }).join(', ') + '. Vào trang học để nhận thưởng!' : '';
        toast(d.ok ? d.message + qmsg : (d.error || 'Không thêm được từ này.'));
        if (d.ok) {
          root.querySelectorAll('.kw-add[data-add="' + word.replace(/"/g, '') + '"]').forEach(function (x) { x.textContent = '✓'; x.disabled = true; x.classList.add('is-added'); });
          if (btn) { btn.textContent = '✓ Đã có trong sổ từ'; btn.classList.add('btn-secondary'); }
        } else if (btn) btn.disabled = false;
      })
      .catch(function () { toast('Mất kết nối, thử lại nhé.'); if (btn) btn.disabled = false; });
  }
  root.querySelectorAll('.kw-add').forEach(function (b) { b.addEventListener('click', function () { addWord(b.dataset.add, b); }); });

  // ---- Đọc theo từng câu (micro) ----
  var Pron = window.LHSPron;
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (Pron && Pron.mic.ok && SR) root.querySelectorAll('.st-mic').forEach(function (b) { b.hidden = false; });
  var rec = null;
  function listen(line, btn) {
    if (rec) { try { rec.abort(); } catch (e) { /* bỏ qua */ } rec = null; }
    if (playing) stopAll();
    if (synth) synth.cancel();
    var out = line.querySelector('.st-score');
    var target = line.dataset.text;
    try { rec = new SR(); } catch (e) { out.textContent = 'Trình duyệt không hỗ trợ micro.'; return; }
    var me = rec, got = false;
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 5;
    btn.classList.add('is-on');
    btn.textContent = '● Đang nghe…';
    out.className = 'st-score';
    out.textContent = '';
    var guard = setTimeout(function () { try { me.stop(); } catch (e) { /* bỏ qua */ } }, 12000);
    rec.onresult = function (e) {
      got = true;
      var r = e.results[e.results.length - 1], best = null, heard = '';
      for (var k = 0; k < r.length; k++) { var s = Pron.score(target, r[k].transcript); if (!best || s.score > best.score) { best = s; heard = r[k].transcript; } }
      var sc = best.score;
      out.className = 'st-score ' + (sc >= 70 ? 'is-good' : sc >= 40 ? 'is-mid' : 'is-low');
      out.innerHTML = '<b>' + sc + '</b>/100 ' + (sc >= 90 ? '⭐⭐⭐' : sc >= 70 ? '⭐⭐' : sc >= 40 ? '⭐' : 'thử lại nhé') + ' <small>“' + esc(heard) + '”</small>';
      // tô từ đọc thiếu
      var words = line.querySelectorAll('.st-en .tw');
      var marks = [], disp = best.disp;
      disp.forEach(function (tok, i) { if (/[A-Za-z]/.test(tok)) marks.push(best.marks[i]); });
      words.forEach(function (w, i) { w.classList.toggle('is-miss', marks[i] === false); w.classList.toggle('is-hit', marks[i] === true); });
    };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') out.textContent = 'Trình duyệt chưa cho dùng micro (cần localhost hoặc https:// và bấm “Cho phép”).';
      else if (e.error === 'no-speech') out.textContent = 'Chưa nghe thấy gì, thử lại nhé.';
      else if (e.error === 'network') out.textContent = 'Cần Internet để nhận giọng nói.';
      else if (e.error !== 'aborted') out.textContent = 'Có lỗi: ' + e.error;
    };
    rec.onend = function () {
      clearTimeout(guard);
      btn.classList.remove('is-on');
      btn.textContent = '🎤 Đọc theo';
      if (rec === me) rec = null;
      if (!got && !out.textContent) out.textContent = 'Chưa nghe rõ, thử lại nhé.';
    };
    try { rec.start(); } catch (e2) { btn.classList.remove('is-on'); btn.textContent = '🎤 Đọc theo'; }
  }
})();
