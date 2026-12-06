/* =========================================================
   activity-feed.js — การ์ด "ເຕີມສະຕ໋ອກລ່າສຸດ" + "ລາຍການສັ່ງຊື້ລ່າສຸດ" ในหน้าแรก (index.html)
   ดึงข้อมูลจริงจาก GET /api/public/activity-feed (handleActivityFeed ใน src/index.js)
   - แต่ละส่วนแสดง 3 แถว ถ้ามีมากกว่า 3 จะเลื่อนขึ้นทีละแถวทุก ~4.5 วินาที
     (แถวบนจางหาย + แถวใหม่โผล่จากด้านล่าง) ทั้ง 2 ส่วนเลื่อนพร้อมกัน
   - ไม่มีข้อมูลปลอม: ส่วนไหนว่างจะซ่อน ถ้าว่างทั้งคู่ซ่อนทั้งการ์ด
   ========================================================= */
(function () {
  'use strict';
  var root = document.getElementById('afRoot');
  if (!root) return;
  var section = root.closest('.section') || root;
  var TICK_MS = 4500, ANIM_MS = 560, REFRESH_MS = 60000, SHOW = 3;
  var state = { stock: { items: [], i: 0 }, orders: { items: [], i: 0 } };
  var timer = null, busy = false;

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeImg(u) { return /^(https?:)?\/\//i.test(u || '') || /^\/[^/]/.test(u || '') || /^data:image\//i.test(u || '') ? u : ''; }
  function ago(iso) {
    var t = new Date(iso).getTime(); if (!iso || isNaN(t)) return '';
    var s = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (s < 60) return 'ຫາກໍ່';
    var m = Math.floor(s / 60); if (m < 60) return m + ' ນາທີ';
    var h = Math.floor(m / 60); if (h < 24) return h + ' ຊມ.';
    return Math.floor(h / 24) + ' ມື້';
  }
  var BOX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>';
  function icon(it) {
    var u = safeImg(it.image);
    return '<span class="af-ic">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy" decoding="async">' : BOX) + '</span>';
  }
  function title(it) { return it.productName + (it.durationLabel ? ' - ' + it.durationLabel : ''); }
  function rowStock(it) {
    return '<div class="af-it">' + icon(it) + '<span class="af-nm">' + esc(title(it)) + '</span><span class="af-lb">ເພີ່ມສະຕ໋ອກ</span><span class="af-pl">+' + esc(it.qty) + ' ຊິ້ນ</span><span class="af-tm">' + esc(ago(it.at)) + '</span></div>';
  }
  function rowOrder(it) {
    return '<div class="af-it">' + icon(it) + (it.buyer ? '<span class="af-us">' + esc(it.buyer) + '</span>' : '') + '<span class="af-bu">ຊື້</span><span class="af-nm">' + esc(title(it)) + '</span><span class="af-qt">x' + esc(it.qty) + '</span><span class="af-tm">' + esc(ago(it.at)) + '</span></div>';
  }
  var CFG = { stock: { el: 'afStock', row: rowStock }, orders: { el: 'afOrders', row: rowOrder } };

  function windowRows(key) {
    var st = state[key], n = st.items.length, out = [];
    var count = n > SHOW ? SHOW + 1 : n; // 3 แถวที่เห็น + 1 แถวรอเข้า
    for (var k = 0; k < count; k++) out.push(st.items[(st.i + k) % n]);
    return out;
  }
  function render(key) {
    var cfg = CFG[key], host = document.getElementById(cfg.el); if (!host) return;
    var sec = host.closest('.af-sec'), items = state[key].items;
    sec.hidden = !items.length;
    var win = host.querySelector('.af-win'), track = host.querySelector('.af-track');
    win.classList.toggle('static', items.length <= SHOW);
    track.classList.remove('go');
    track.innerHTML = windowRows(key).map(cfg.row).join('');
  }
  function renderAll() {
    render('stock'); render('orders');
    section.hidden = !(state.stock.items.length || state.orders.items.length);
  }
  function tick() {
    if (busy || document.hidden) return;
    var keys = ['stock', 'orders'].filter(function (k) { return state[k].items.length > SHOW; });
    if (!keys.length) return;
    busy = true;
    keys.forEach(function (k) { document.getElementById(CFG[k].el).querySelector('.af-track').classList.add('go'); });
    setTimeout(function () {
      keys.forEach(function (k) { state[k].i = (state[k].i + 1) % state[k].items.length; render(k); });
      busy = false;
    }, ANIM_MS);
  }
  function startTimer() { clearInterval(timer); timer = setInterval(tick, TICK_MS); }

  function load() {
    return fetch('/api/public/activity-feed', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.ok) return;
        var s = Array.isArray(d.stock) ? d.stock : [], o = Array.isArray(d.orders) ? d.orders : [];
        // อัปเดตเฉพาะเมื่อข้อมูลเปลี่ยนจริง (กันแถวกระตุกตอน refresh)
        var sig = JSON.stringify([s, o]);
        if (sig === load.sig) return;
        load.sig = sig;
        state.stock = { items: s, i: 0 }; state.orders = { items: o, i: 0 };
        renderAll();
      }).catch(function () {});
  }
  section.hidden = true;
  load().then(startTimer);
  setInterval(load, REFRESH_MS);
  setInterval(function () { if (!busy) renderAll(); }, 30000); // อัปเดตข้อความ "x นาที" ให้ตรงเวลา
})();
