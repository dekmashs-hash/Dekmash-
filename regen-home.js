/* regen-home.js — แถบประกาศวิ่งของหน้าแรกดีไซน์ใหม่ (อ่านข้อความจาก store.announcement ใน /api/public/storefront) */
(function () {
  'use strict';
  var track = document.getElementById('rgMq'); if (!track) return;
  var FALLBACK = 'ຍິນດີຕ້ອນຮັບສູ່ຮ້ານຂອງພວກເຮົາ';
  var bell = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>';
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function render(text) {
    var it = '<div class="rg-mq-item">' + bell + '<span>' + esc(text) + '</span></div>';
    track.innerHTML = it + it + it + it;
  }
  render(FALLBACK);
  if (window.StorefrontData && window.StorefrontData.fetchData) {
    window.StorefrontData.fetchData().then(function (d) {
      var a = d && d.store && d.store.announcement;
      var txt = a && (typeof a === 'string' ? a : (a.text || a.message || ''));
      if (txt && String(txt).trim()) render(String(txt).trim());
    }).catch(function () {});
  }

  /* ซ่อน/แสดงแถบประกาศตามการเลื่อนหน้า */
  var hdr = document.querySelector('.rg-hdr'); if (!hdr) return;
  var compact = false, ticking = false;
  function y() { return window.pageYOffset || document.documentElement.scrollTop || 0; }
  function update() {
    ticking = false;
    var s = y();
    if (!compact && s > 24) { compact = true; hdr.classList.add('rg-compact'); }
    else if (compact && s <= 6) { compact = false; hdr.classList.remove('rg-compact'); }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
})();
