/* topup-switch-admin.js — ตั้งค่าร้าน: สวิตช์ เปิด/ปิด การเติมเงิน แยกรายช่อง (1-4) บันทึกทันทีเมื่อกด */
(function () {
  'use strict';
  function init() {
    var boxes = Array.prototype.slice.call(document.querySelectorAll('.tgs-open[data-ch]'));
    if (!boxes.length) return;
    function st(cb, t, bad) {
      var s = cb.parentNode.querySelector('.tgs-open-st');
      if (s) { s.textContent = t; s.style.color = bad ? '#ff6b6b' : ''; }
    }
    function paint(cb) { st(cb, cb.checked ? '' : '⛔ ປິດຢູ່'); }
    fetch('/api/topup-links', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var ch = (d && d.channels) || {};
        boxes.forEach(function (cb) { cb.checked = ch[cb.getAttribute('data-ch')] !== false; cb.disabled = false; paint(cb); });
      })
      .catch(function () { boxes.forEach(function (cb) { cb.disabled = false; st(cb, 'ໂຫຼດສະຖານະບໍ່ໄດ້', true); }); });
    boxes.forEach(function (cb) {
      cb.addEventListener('change', async function () {
        var want = cb.checked, n = cb.getAttribute('data-ch'), body = { channels: {} };
        body.channels[n] = want;
        cb.disabled = true; st(cb, 'ກຳລັງບັນທຶກ...');
        try {
          var res = await fetch('/api/topup-links', { method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          var d = await res.json().catch(function () { return {}; });
          if (!res.ok || !d.ok) throw new Error(d.error || ('HTTP ' + res.status));
          paint(cb);
        } catch (e) {
          cb.checked = !want; st(cb, 'ບັນທຶກບໍ່ສຳເລັດ: ' + (e.message || e), true);
        } finally { cb.disabled = false; }
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
