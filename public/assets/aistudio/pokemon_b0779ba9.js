// Trang Pokémon: mở hộp thoại trứng nở, rồi cuộn tới bạn mới
(function () {
  var dlg = document.querySelector('dialog[data-auto-open]');
  if (!dlg) return;
  function open() {
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }
  dlg.addEventListener('close', function () {
    var fresh = document.querySelector('.pk-card.is-new');
    if (fresh && fresh.scrollIntoView) fresh.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  open();
})();
