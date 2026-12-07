/* topup-ref.js — ทำให้หน้าเติมเงินเป็นแบบไฟล์จำลอง
   - เลือกช่องทางแรกที่เปิดใช้งานให้อัตโนมัติ (การ์ดชำระเงินแสดงอยู่ใต้ตัวเลือก ไม่ใช่แผ่นเลื่อนขึ้น)
   - กดทั้งการ์ดเพื่อเลือก, แสดงชื่อ/ยอดเงินในการ์ดต้อนรับ
   ไม่แตะลอจิกเติมเงินใน topup.js / topup-cards.js */
(function () {
  'use strict';
  var grid = document.getElementById('tcGrid');
  if (!grid) return;

  function legacyHidden(bank) {
    var b = document.querySelector('.topup-method[data-bank="' + bank + '"]');
    return !b || b.classList.contains('u-hidden') || b.style.display === 'none';
  }
  function cardBtn(card) { return card.querySelector('.tc-btn'); }

  // ปิดการ์ดที่แอดมินยังไม่เปิดช่องทาง (ไม่ให้กดแล้วขึ้นแต่ข้อความ "ยังไม่เปิด")
  function syncAvailability() {
    [].forEach.call(grid.querySelectorAll('.tc-card'), function (c) {
      var btn = cardBtn(c); if (!btn) return;
      c.style.display = legacyHidden(btn.getAttribute('data-tc-bank')) ? 'none' : '';
    });
  }

  var chosen = false;
  function flagsReady() { return window.__tcAuto !== undefined || (Date.now() - t0) > 2500; }
  var t0 = Date.now();
  // ซิงก์โหมด (อัตโนมัติ/แอดมินยืนยัน) ตามสวิตช์ในห้องแอดมิน และโชว์คำอธิบายอัตโนมัติเฉพาะเมื่อมีช่องทางที่แอดมินเปิดไว้
  function syncMode() {
    var flags = window.__tcAuto || {};
    var anyAuto = Object.keys(flags).some(function (k) { return flags[k] === true; });
    var row = document.querySelector('.tu-info .tu-auto');
    if (row) { row.hidden = !anyAuto; row.style.display = anyAuto ? '' : 'none'; }
    var on = document.querySelector('.tc-card.on .tc-btn');
    if (!on) return;
    var want = flags[on.getAttribute('data-tc-bank')] === true ? 'auto' : 'admin';
    var mb = document.querySelector('.topup-mode-btn[data-mode="' + want + '"]');
    if (mb && !mb.classList.contains('active')) mb.click();
  }
  function autoSelect() {
    if (chosen || !flagsReady()) return;
    var cards = [].slice.call(grid.querySelectorAll('.tc-card'));
    for (var i = 0; i < cards.length; i++) {
      var btn = cardBtn(cards[i]);
      if (btn && !legacyHidden(btn.getAttribute('data-tc-bank'))) {
        chosen = true; btn.click(); return;
      }
    }
  }
  // ให้ topup.js ปลดล็อกปุ่มยอดเงินทั้งหมด (ปกติจะโผล่ทีละปุ่ม) — เรียกซ้ำได้ ไม่มีผลเสีย
  function revealPresets() {
    var box = document.getElementById('topupPresets'), inp = document.getElementById('topupCustomAmount');
    if (box && inp && !box.classList.contains('expanded')) inp.dispatchEvent(new Event('focus'));
  }
  var presetBox = document.getElementById('topupPresets');
  if (presetBox) presetBox.addEventListener('pointerdown', revealPresets, true);
  function tick() { syncAvailability(); revealPresets(); syncMode(); if (!document.querySelector('.tc-card.on')) { chosen = false; autoSelect(); } }

  // ข้อมูลช่องทางโหลดแบบ async — ลองซ้ำช่วงแรก แล้วสังเกตการเปลี่ยนแปลง
  [0, 300, 900, 1800, 2800, 3500].forEach(function (t) { setTimeout(tick, t); });
  if (window.MutationObserver) {
    new MutationObserver(syncAvailability).observe(document.getElementById('topupMethods') || grid,
      { attributes: true, subtree: true, attributeFilter: ['class', 'style'] });
  }

  // ถ้าผู้ใช้กลับมาที่ขั้นแรก (จากปุ่มย้อนกลับ) ให้ยังมีช่องทางที่เลือกอยู่เสมอ
  window.addEventListener('pageshow', function () { setTimeout(tick, 50); });

  // ---------- การ์ดต้อนรับ + ยอดเงินคงเหลือ ----------
  function loadMe() {
    return fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.loggedIn || !d.user) { var b0 = document.getElementById('tuBal'); if (b0 && b0.textContent === '...') b0.textContent = '0 ₭'; return; }
        var name = String(d.user.username || '').trim();
        var n = document.getElementById('tuName'), a = document.getElementById('tuAva'), b = document.getElementById('tuBal');
        if (n && name) n.textContent = name;
        if (a && name) a.textContent = name.slice(0, 1).toUpperCase();
        if (b) b.textContent = Number(d.user.balance || 0).toLocaleString('de-DE') + ' ₭';
      })
      .catch(function () { var b1 = document.getElementById('tuBal'); if (b1 && b1.textContent === '...') b1.textContent = '0 ₭'; });
  }
  loadMe();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) loadMe(); });
  window.addEventListener('pageshow', loadMe);
  // เมื่อ topup.js อัปเดตชิปยอดเงินที่หัวเว็บ (เช่นหลังเติมเงินสำเร็จ) ให้การ์ดอัปเดตตาม
  var chip = document.getElementById('trialBalText'), chipT = null;
  if (chip && window.MutationObserver) {
    new MutationObserver(function () { clearTimeout(chipT); chipT = setTimeout(loadMe, 300); })
      .observe(chip, { childList: true, characterData: true, subtree: true });
  }
})();
