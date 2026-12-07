/* topup-guide.js — ไอคอนวิดีโอสอน มุมขวาของแถบแต่ละช่องทาง (มีก็ต่อเมื่อแอดมินใส่คลิป) (ตั้งค่าร้านต่อช่อง 1-4) */
(function () {
  'use strict';
  var ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M10 8.6l5.6 3.4-5.6 3.4z" fill="currentColor"/></svg>';
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  fetch('/api/topup-links', { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      ((d && d.links) || []).forEach(function (l) {
        if (!l || !l.label || !/^https?:\/\//i.test(l.url || '')) return;
        var btn = document.querySelector('.tc-btn[data-tc-bank="' + l.ch + '"]');
        var card = btn && btn.closest('.tc-card');
        if (!card || card.querySelector('.tg-card')) return;
        var a = document.createElement('a');
        a.className = 'tg-card';
        a.href = l.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.title = a.ariaLabel = 'ວິດີໂອສອນ: ' + l.label;
        a.innerHTML = '<span class="tg-ico">' + ICO + '</span>';
        a.addEventListener('click', function (e) { e.stopPropagation(); }); // ກົດໄອຄອນ = ເປີດຄລິບ ບໍ່ເປີດແຜ່ນເລືອກຍອດ
        card.appendChild(a);
      });
    })
    .catch(function () { /* ไม่มีคลิป = ไม่โชว์ */ });
})();
