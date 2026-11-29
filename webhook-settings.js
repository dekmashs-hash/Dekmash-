/* webhook-settings.js — หน้า "Webhook Discord" (เฉพาะแอดมิน) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function toast(msg) { var t = $('ssToast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2800); }
  function showErr(m) { var e = $('spErr'); e.textContent = m; e.hidden = false; }

  /* ---------- เมนู (เหมือนหน้า shop-panel) ---------- */
  function initMenu() {
    var burger = $('spBurger'), menu = $('spSheet');
    function setGrp(w, open) { w.classList.toggle('open', open); var b = w.querySelector('.grp'); if (b) b.setAttribute('aria-expanded', String(open)); }
    function collapseAll() { menu.querySelectorAll('.grpw.open').forEach(function (w) { setGrp(w, false); }); }
    function setMenu(open) {
      menu.classList.toggle('open', open);
      menu.setAttribute('aria-hidden', String(!open));
      if (open) menu.removeAttribute('inert'); else menu.setAttribute('inert', '');
      if (!open) collapseAll();
      burger.setAttribute('aria-expanded', String(open));
      burger.setAttribute('aria-label', open ? 'ปิดเมนู' : 'เมนู');
    }
    menu.querySelectorAll('.grpw').forEach(function (w) {
      w.querySelector('.grp').addEventListener('click', function () {
        if (w.hasAttribute('data-empty')) return;
        var willOpen = !w.classList.contains('open');
        menu.querySelectorAll('.grpw.open').forEach(function (o) { if (o !== w) setGrp(o, false); });
        setGrp(w, willOpen);
        if (willOpen) setTimeout(function () { w.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 120);
      });
    });
    menu.querySelectorAll('[data-href]').forEach(function (b) {
      b.addEventListener('click', function () {
        var to = b.getAttribute('data-href');
        if (to === location.pathname.split('/').pop()) { setMenu(false); return; }
        location.href = to;
      });
    });
    burger.addEventListener('click', function (e) { e.stopPropagation(); setMenu(!menu.classList.contains('open')); });
    document.addEventListener('click', function (e) { if (menu.classList.contains('open') && !menu.contains(e.target)) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  }

  var I = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var CARDS = [
    { key: 'low_stock', col: '#f5a623', t: 'เตือนสินค้าใกล้หมด', s: 'แจ้งเมื่อสต็อกเหลือน้อยกว่าที่กำหนด · เลือกสินค้าได้', ico: I('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'),
      pv: ['⚠️ ສິນຄ້າໃກ້ຈະໝົດສະຕັອກ', 'ສິນຄ້າ **Free Fire Hack 7 ວັນ** ເຫຼືອສະຕັອກໜ້ອຍແລ້ວ', '📉 ເຫຼືອສະຕັອກ: 3 ຊິ້ນ · 🔔 ເກນ: ≤ 3 ຊິ້ນ'] },
    { key: 'out_of_stock', col: '#e53935', t: 'เตือนสินค้าหมด', s: 'แจ้งทันทีที่สินค้าหมดสต็อก · เลือกสินค้าได้', ico: I('<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>'),
      pv: ['🚫 ສິນຄ້າໝົດສະຕັອກແລ້ວ', 'ສິນຄ້າ **Free Fire Hack 7 ວັນ** ໝົດສະຕັອກແລ້ວ!', '📉 ສະຕັອກ: 0 ຊິ້ນ'] },
    { key: 'signup', col: '#2ecc71', t: 'เตือนสมาชิกใหม่', s: 'แจ้งเมื่อมีคนสมัครสมาชิกใหม่ (อีเมล)', ico: I('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>'),
      pv: ['🎉 ມີສະມາຊິກໃໝ່ສະໝັກ!', '👤 ຊື່ຜູ້ໃຊ້: dekmash01 · 📧 ອີເມວ: user@mail.com', '📅 ສະໝັກມື້ນີ້: 5 ຄົນ'] },
    { key: 'purchase_fail', col: '#ff5a4d', t: 'เตือนลูกค้าซื้อไม่สำเร็จ', s: 'แจ้งพร้อมยอดเงิน/ราคา · เลือกกรณีที่อยากให้เตือน', ico: I('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/><path d="m11 9 4 4m0-4-4 4"/>'),
      pv: ['❌ ລູກຄ້າສັ່ງຊື້ບໍ່ສຳເລັດ', '❗ ເຫດຜົນ: ຍອດເງິນບໍ່ພຽງພໍ', '💰 ຍອດເຫຼືອ 20.000 ₭ · 🏷️ ລາຄາ 50.000 ₭ · ➖ ຂາດອີກ 30.000 ₭'] },
    { key: 'topup_fail', col: '#ff7043', t: 'เตือนเติมเงินออโต้ไม่สำเร็จ', s: 'เฉพาะการเติมเงินอัตโนมัติ (ตรวจสลิป) ที่ขึ้น error', ico: I('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M10 15l4 0"/><path d="m16 14 4 4m0-4-4 4" />'),
      pv: ['💸 ເຕີມເງິນອັດຕະໂນມັດບໍ່ສຳເລັດ', '💵 ຈຳນວນເງິນ: 100.000 ₭', '❗ ເຫດຜົນ: ສະລິບໃບນີ້ຖືກໃຊ້ແລ້ວ · 🛠️ Error: HTTP 409'] },
    { key: 'daily', col: '#4da3ff', t: 'สรุปยอดรายวัน', s: 'รายงานยอดขาย เติมเงิน สมาชิก สินค้าขายดี ละเอียด', ico: I('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>'),
      pv: ['📊 ສະຫຼຸບຍອດປະຈຳວັນ • 30/11/2026', '💰 ຍອດຂາຍລວມ 1.250.000 ₭ · 🧾 38 ອໍເດີ · ↕️ 🔺 +12.4%', '🏆 Top 5 ສິນຄ້າຂາຍດີ · 💳 ຍອດເຕີມເງິນ · 👥 ສະມາຊິກໃໝ່'] },
  ];
  var RECOMMEND = { INSUFFICIENT_BALANCE: 1, OUT_OF_STOCK: 1, SYSTEM: 1 };
  var REASON_HINT = { INSUFFICIENT_BALANCE: 'เงินในกระเป๋าไม่พอ (พร้อมแสดงยอดที่ขาด)', OUT_OF_STOCK: 'ลูกค้ากดซื้อแต่สินค้าหมด', SYSTEM: 'ระบบ/ฐานข้อมูลขัดข้องที่ไม่ทราบสาเหตุ', PRODUCT_NOT_FOUND: 'สินค้า/ระยะเวลาที่เลือกถูกลบไปแล้ว', PRODUCT_PAUSED: 'สินค้าที่หยุดขายชั่วคราว', COUPON: 'โค้ดส่วนลดหมดอายุ/ใช้ครบสิทธิ์ (ไม่ค่อยสำคัญ)' };
  var cfg = null, products = [], reasons = [], clearUrl = {};

  function hourOpts(sel) { var h = '', i; for (i = 0; i < 24; i++) h += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + (i < 10 ? '0' : '') + i + ':00' + (i === 0 ? ' (สรุปของมื้อวานทั้งวัน)' : '') + '</option>'; return h; }

  function optionsHtml(k) {
    var c = cfg[k], h = '';
    if (k === 'low_stock') h += '<div class="wh-opt"><label>เตือนเมื่อสต็อกเหลือไม่เกิน</label><div class="wh-num"><button type="button" data-step="-1" aria-label="ลด">−</button><input type="number" inputmode="numeric" min="1" max="1000" id="wh-th" value="' + (c.threshold || 3) + '"/><button type="button" data-step="1" aria-label="เพิ่ม">+</button><span>ชิ้น</span></div></div>';
    if (k === 'low_stock' || k === 'out_of_stock') h += '<div class="wh-opt"><label>เลือกสินค้าที่ต้องการให้เตือน</label>' +
      '<label class="wh-all"><input type="checkbox" data-all="' + k + '"' + (c.all ? ' checked' : '') + '/><i></i><span>ทุกสินค้า <small>(รวมสินค้าที่เพิ่มใหม่ภายหลัง)</small></span></label>' +
      '<div class="wh-pick' + (c.all ? ' dis' : '') + '" id="wh-pick-' + k + '"><div class="wh-pick-bar"><input type="search" placeholder="ค้นหาสินค้า…" data-q="' + k + '"/><button type="button" data-pa="' + k + '">เลือกทั้งหมด</button><button type="button" data-pc="' + k + '">ล้าง</button></div><div class="wh-pick-cnt" id="wh-cnt-' + k + '"></div><div class="wh-pick-list" id="wh-list-' + k + '"></div></div></div>';
    if (k === 'purchase_fail') h += '<div class="wh-opt"><label>เลือกกรณีที่ต้องการให้เตือน</label><div class="wh-reasons">' + reasons.map(function (r) {
      return '<label class="wh-rs"><input type="checkbox" data-rs="' + r.key + '"' + ((c.reasons || []).indexOf(r.key) > -1 ? ' checked' : '') + '/><i></i><span><b>' + esc(r.label) + (RECOMMEND[r.key] ? ' <em>แนะนำ</em>' : '') + '</b><small>' + (REASON_HINT[r.key] || '') + '</small></span></label>'; }).join('') + '</div></div>';
    if (k === 'daily') h += '<div class="wh-opt"><label>ส่งรายงานทุกวันเวลา (เวลาลาว/ไทย)</label><div class="wh-sel"><select id="wh-hour">' + hourOpts(Number(c.hour) || 0) + '</select></div><p class="wh-note">รายงานละเอียด: ยอดขาย · จำนวนออเดอร์ · ค่าเฉลี่ย · เทียบเมื่อวาน · ยอดเติมเงิน · สมาชิกใหม่ · ช่วงเวลาขายดี · สินค้าขายดี Top 5 · จำนวนครั้งที่ซื้อ/เติมเงินไม่สำเร็จ</p></div>';
    return h;
  }

  function cardHtml(d) {
    var k = d.key, c = cfg[k];
    var urlNote = c.url_set ? '<div class="wh-saved"><span>✓ บันทึกลิงก์แล้ว</span><code>' + esc(c.url_mask) + '</code><button type="button" data-clear="' + k + '">ลบลิงก์</button></div>' : '';
    return '<section class="ss-card wh-card" data-k="' + k + '" style="--wc:' + d.col + '">' +
      '<div class="wh-head"><span class="wh-ico">' + d.ico + '</span><div class="wh-ttl"><h3>' + d.t + '</h3><p>' + d.s + '</p></div>' +
      '<label class="wh-sw" aria-label="เปิด/ปิด"><input type="checkbox" data-on="' + k + '"' + (c.on ? ' checked' : '') + '/><i></i></label></div>' +
      '<div class="wh-body">' +
      '<div class="wh-opt"><label for="wh-url-' + k + '">ลิงก์ Discord Webhook</label><div class="wh-urlrow"><input id="wh-url-' + k + '" type="url" autocomplete="off" spellcheck="false" placeholder="' + (c.url_set ? 'วางลิงก์ใหม่เพื่อเปลี่ยน' : 'https://discord.com/api/webhooks/…') + '"/>' +
      '<button type="button" class="wh-test" data-test="' + k + '">' + I('<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>') + '<span>ทดสอบ</span></button></div>' + urlNote + '</div>' +
      optionsHtml(k) +
      '<details class="wh-pv"><summary>ดูตัวอย่างข้อความที่จะส่งเข้า Discord</summary><div class="wh-embed"><div class="wh-bar"></div><div class="wh-emb-in"><b>' + esc(d.pv[0]) + '</b><p>' + esc(d.pv[1]) + '</p><p>' + esc(d.pv[2]) + '</p><small>DEKMASH STORE • ລະບົບແຈ້ງເຕືອນອັດຕະໂນມັດ</small></div></div></details>' +
      '</div></section>';
  }

  function sel(k) { if (!cfg[k]._set) cfg[k]._set = new Set((cfg[k].products || []).map(String)); return cfg[k]._set; }
  function renderPick(k) {
    var qEl = document.querySelector('[data-q="' + k + '"]'), q = qEl ? qEl.value.trim().toLowerCase() : '', S = sel(k), list = $('wh-list-' + k);
    if (!list) return;
    var rows = products.filter(function (p) { return !q || (p.name + ' ' + p.category).toLowerCase().indexOf(q) > -1; });
    list.innerHTML = rows.length ? rows.map(function (p) {
      var st = p.stock <= 0 ? 'out' : (p.stock <= 5 ? 'low' : '');
      return '<label class="wh-pi"><input type="checkbox" data-pid="' + esc(p.id) + '" data-pk="' + k + '"' + (S.has(String(p.id)) ? ' checked' : '') + '/><i></i><span class="n">' + esc(p.name) + (p.category ? '<small>' + esc(p.category) + '</small>' : '') + '</span><span class="st ' + st + '">' + p.stock + '</span></label>'; }).join('') : '<div class="wh-empty">ไม่พบสินค้า</div>';
    $('wh-cnt-' + k).textContent = 'เลือกแล้ว ' + S.size + ' / ' + products.length + ' สินค้า';
  }

  function render() {
    $('whList').innerHTML = CARDS.map(cardHtml).join('');
    ['low_stock', 'out_of_stock'].forEach(renderPick);
  }

  function load() {
    return fetch('/api/admin/webhooks', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw new Error('forbidden'); } return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'โหลดข้อมูลไม่สำเร็จ');
        $('spErr').hidden = true; cfg = j.cfg; products = j.products || []; reasons = j.reasons || []; clearUrl = {}; render();
      })
      .catch(function (e) { if (e && e.message !== 'forbidden') { showErr(e.message || 'โหลดข้อมูลไม่สำเร็จ'); $('whList').innerHTML = ''; } });
  }
  function loadHead() {
    fetch('/api/admin/shop-stats?lite=1', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) return;
      var n = (j.shop && j.shop.name) || 'DEK MASH'; $('spName').textContent = n;
      var logo = j.shop && j.shop.logo;
      if (logo && /^(https:|\/)/.test(logo)) { var b = $('spLogo'); b.textContent = ''; b.classList.add('has-img'); var im = new Image(); im.alt = ''; im.src = logo; b.appendChild(im); } else $('spLogoTxt').textContent = n.charAt(0).toUpperCase();
      $('spAvatar').textContent = String((j.admin && j.admin.name) || 'A').charAt(0).toUpperCase();
    }).catch(function () {});
  }

  function collect() {
    var out = {};
    CARDS.forEach(function (d) {
      var k = d.key, c = cfg[k], o = { on: !!document.querySelector('[data-on="' + k + '"]').checked }, u = $('wh-url-' + k).value.trim();
      if (u) o.url = u; else if (clearUrl[k]) o.url = null;
      if (k === 'low_stock') o.threshold = +$('wh-th').value;
      if (k === 'low_stock' || k === 'out_of_stock') { o.all = !!document.querySelector('[data-all="' + k + '"]').checked; o.products = Array.from(sel(k)); }
      if (k === 'purchase_fail') o.reasons = Array.prototype.map.call(document.querySelectorAll('[data-rs]:checked'), function (x) { return x.getAttribute('data-rs'); });
      if (k === 'daily') o.hour = +$('wh-hour').value;
      out[k] = o;
    });
    return out;
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); });
  }

  function bind() {
    var L = $('whList');
    L.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      var k;
      if ((k = t.getAttribute('data-test'))) {
        var first = '', S = (k === 'low_stock' || k === 'out_of_stock') ? sel(k) : null;
        if (S && S.size) { var p = products.filter(function (x) { return S.has(String(x.id)); })[0]; first = p ? p.name : ''; }
        t.disabled = true; t.classList.add('busy');
        post('/api/admin/webhooks/test', { key: k, url: $('wh-url-' + k).value.trim(), product: first })
          .then(function (x) { toast(x.ok && x.j.ok ? '✅ ส่งข้อความทดสอบเข้า Discord แล้ว' : ((x.j && x.j.error) || 'ส่งไม่สำเร็จ')); })
          .catch(function () { toast('ส่งไม่สำเร็จ ลองใหม่อีกครั้ง'); })
          .then(function () { t.disabled = false; t.classList.remove('busy'); });
      } else if ((k = t.getAttribute('data-clear'))) {
        clearUrl[k] = true; var box = t.closest('.wh-saved'); if (box) box.remove(); $('wh-url-' + k).placeholder = 'https://discord.com/api/webhooks/…'; toast('ลบลิงก์แล้ว — กด "บันทึกการตั้งค่า" เพื่อยืนยัน');
      } else if ((k = t.getAttribute('data-pa'))) { var q = document.querySelector('[data-q="' + k + '"]').value.trim().toLowerCase(); products.forEach(function (p) { if (!q || (p.name + ' ' + p.category).toLowerCase().indexOf(q) > -1) sel(k).add(String(p.id)); }); renderPick(k); }
      else if ((k = t.getAttribute('data-pc'))) { sel(k).clear(); renderPick(k); }
      else if (t.hasAttribute('data-step')) { var inp = $('wh-th'); inp.value = Math.min(1000, Math.max(1, (+inp.value || 3) + (+t.getAttribute('data-step')))); }
    });
    L.addEventListener('change', function (e) {
      var t = e.target, k;
      if (t.hasAttribute('data-pid')) { var S = sel(t.getAttribute('data-pk')); if (t.checked) S.add(t.getAttribute('data-pid')); else S.delete(t.getAttribute('data-pid')); $('wh-cnt-' + t.getAttribute('data-pk')).textContent = 'เลือกแล้ว ' + S.size + ' / ' + products.length + ' สินค้า'; }
      else if ((k = t.getAttribute('data-all'))) $('wh-pick-' + k).classList.toggle('dis', t.checked);
    });
    L.addEventListener('input', function (e) { var k = e.target.getAttribute('data-q'); if (k) renderPick(k); });
    $('whSave').addEventListener('click', function () {
      var btn = this; btn.disabled = true;
      post('/api/admin/webhooks', { cfg: collect() })
        .then(function (x) { if (!x.ok || !x.j || !x.j.ok) throw new Error((x.j && x.j.error) || 'บันทึกไม่สำเร็จ'); toast('✅ บันทึกการตั้งค่า Webhook แล้ว'); return load(); })
        .catch(function (e) { toast(e.message || 'บันทึกไม่สำเร็จ'); })
        .then(function () { btn.disabled = false; });
    });
  }

  initMenu(); bind(); loadHead(); load();
})();
