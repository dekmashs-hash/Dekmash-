/* minigame-home.js — หน้าแรก: โชว์การ์ดมินิเกมตามสวิตช์เปิด/ปิดของแอดมิน (/api/public/minigames)
   เกมที่ปิดจะซ่อนการ์ดนั้น ปิดครบทุกเกม = ซ่อนทั้งหัวข้อ · อ่านค่าไม่ได้ = ซ่อนไว้ก่อน (ไม่โชว์ของที่อาจถูกปิด)
   + ย่อ/ขยายภาพจำลอง (เวที 300×300) ให้พอดีกับความกว้างการ์ดสี่เหลี่ยม */
(function () {
  'use strict';
  var sec = document.getElementById('minigameHome');
  if (!sec) return;
  var cards = [].slice.call(sec.querySelectorAll('.mgh-card'));
  function fit(c) { var w = c.clientWidth; if (w > 0) c.style.setProperty('--k', (w / 300).toFixed(4)); }
  function fitAll() { cards.forEach(fit); }
  if (window.ResizeObserver) { var ro = new ResizeObserver(function (es) { es.forEach(function (e) { fit(e.target); }); }); cards.forEach(function (c) { ro.observe(c); }); }
  window.addEventListener('resize', fitAll);
  fetch('/api/public/minigames', { cache: 'no-store', credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      if (!j || !j.games) return;
      var n = 0;
      cards.forEach(function (c) {
        var on = j.games[c.dataset.g] !== false;
        c.hidden = !on; if (on) n++;
      });
      sec.hidden = n === 0;
      fitAll();
    })
    .catch(function () {});
})();
