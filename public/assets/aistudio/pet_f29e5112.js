// Bấm vào thú cưng: nhún nhảy và thả tim
(function () {
  const stage = document.getElementById('pet-stage');
  if (!stage) return;
  const hearts = ['❤', '★', '♪', '✦'];
  stage.addEventListener('click', function (ev) {
    stage.classList.remove('is-bounce');
    void stage.offsetWidth; // chạy lại hiệu ứng
    stage.classList.add('is-bounce');
    const r = stage.getBoundingClientRect();
    for (let i = 0; i < 5; i++) {
      const h = document.createElement('span');
      h.className = 'pet-heart';
      h.textContent = hearts[Math.floor(Math.random() * hearts.length)];
      h.style.left = (ev.clientX - r.left + (Math.random() * 80 - 40)) + 'px';
      h.style.top = (ev.clientY - r.top) + 'px';
      h.style.animationDelay = (i * 70) + 'ms';
      stage.appendChild(h);
      setTimeout(() => h.remove(), 1400);
    }
  });
})();
