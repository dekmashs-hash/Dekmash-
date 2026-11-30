/* minigame-home.js — หน้าแรก: โชว์การ์ดมินิเกมตามสวิตช์เปิด/ปิดของแอดมิน (/api/public/minigames)
   เกมที่ปิดจะซ่อนการ์ดนั้น ปิดครบทุกเกม = ซ่อนทั้งหัวข้อ · อ่านค่าไม่ได้ = ซ่อนไว้ก่อน (ไม่โชว์ของที่อาจถูกปิด) */
(function () {
  'use strict';
  var sec = document.getElementById('minigameHome');
  if (!sec) return;
  fetch('/api/public/minigames', { cache: 'no-store', credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      if (!j || !j.games) return;
      var n = 0;
      [].forEach.call(sec.querySelectorAll('.mgh-card'), function (c) {
        var on = j.games[c.dataset.g] !== false;
        c.hidden = !on; if (on) n++;
      });
      sec.hidden = n === 0;
    })
    .catch(function () {});
})();
