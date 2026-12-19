/* topup-switch-admin.js — ตั้งค่าร้าน: สวิตช์ เปิด/ปิด การเติมเงิน (บันทึกทันทีเมื่อกด) */
(function () {
  'use strict';
  function init() {
    var cb = document.getElementById('topupEnabledToggle');
    var msg = document.getElementById('topupEnabledMsg');
    if (!cb) return;
    function say(t, bad) { if (msg) { msg.textContent = t; msg.style.color = bad ? '#ff6b6b' : ''; } }
    function paint(on) { say(on ? 'ຕອນນີ້: ເປີດຮັບເຕີມເງິນ ✅' : 'ຕອນນີ້: ປິດຮັບເຕີມເງິນ ⛔ (ລູກຄ້າເຕີມເງິນບໍ່ໄດ້)'); }
    fetch('/api/topup-links', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { cb.checked = !(d && d.enabled === false); cb.disabled = false; paint(cb.checked); })
      .catch(function () { cb.disabled = false; say('ໂຫຼດສະຖານະບໍ່ໄດ້ — ລອງໃໝ່', true); });
    cb.addEventListener('change', async function () {
      var want = cb.checked;
      cb.disabled = true; say('ກຳລັງບັນທຶກ...');
      try {
        var res = await fetch('/api/topup-links', { method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: want }) });
        var d = await res.json().catch(function () { return {}; });
        if (!res.ok || !d.ok) throw new Error(d.error || ('HTTP ' + res.status));
        paint(want);
      } catch (e) {
        cb.checked = !want; say('ບັນທຶກບໍ່ສຳເລັດ: ' + (e.message || e), true);
      } finally { cb.disabled = false; }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
