/* shop-coupons.js — หน้า "จัดการคูปอง & โค้ดฟรี" (แอดมินเท่านั้น)
   ข้อมูลจริงจาก Supabase ผ่าน proxy /api/admin/supabase (supabaseClient จาก admin-supabase-config.js)
   ตาราง: coupons (+ view coupon_stats) · topup_codes (+ view topup_code_stats) · products (ตัวเลือกสินค้า)
   การคิด/บังคับใช้คูปองตอนซื้อ อยู่ที่ฟังก์ชัน purchase_product (SQL); โค้ดฟรีเคลมผ่าน RPC redeem_topup_code */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  var UNLIM = 999999; /* uses_per_account เป็น NOT NULL — ใช้ค่านี้แทน "ไม่จำกัด" */
  var rental = { expires_at: null, renew_url: null }, shopName = 'DEK MASH';
  var products = [], picked = {}, toastT = null, msgT = null, busy = false;

  function num(n) { return Number(n) || 0; }
  function money(n) { return '₭' + num(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function txt(id, t) { var e = $(id); if (e) e.textContent = t; }
  function p2(x) { return String(x).padStart(2, '0'); }
  function thDateTime(iso) { var d = new Date(iso); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + (d.getFullYear() + 543) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; }
  function toast(m) { var t = $('ssToast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2200); }
  function say(m) { var e = $('cpMsg'); e.textContent = m; e.hidden = false; clearTimeout(msgT); msgT = setTimeout(function () { e.hidden = true; }, 4000); }
  function db() { return supabaseClient; }
  function ck(r) { if (r && r.error) throw r.error; return r; }
  function api(url) {
    return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw new Error('forbidden'); }
      return r.json();
    });
  }
  function showErr(e) { var m = e && e.message ? e.message : String(e); if (m === 'forbidden') return; var b = $('spErr'); b.textContent = m; b.hidden = false; }
  function intOrNull(id) { var v = parseInt($(id).value, 10); return v > 0 ? v : null; }
  function isoOrNull(id) { var v = $(id).value; if (!v) return null; var d = new Date(v); return isNaN(d) ? null : d.toISOString(); }
  function cleanCode(id) { return $(id).value.trim().toUpperCase(); }
  var CODE_RE = /^[A-Z0-9_-]{2,32}$/;

  /* ---------- แบนเนอร์ต่ออายุ + ส่วนหัว (เหมือนหน้า shop อื่น) ---------- */
  function renderRental() {
    var pill = $('spPill'); pill.className = 'sp-pill';
    if (!rental.expires_at) { pill.classList.add('warn'); txt('spPillTxt', 'WEBSITE STATUS: UNSET'); txt('spLeft', 'ยังไม่ได้ตั้งวันหมดอายุ'); txt('spLeftSub', 'ตั้งค่า SHOP_EXPIRES_AT ใน Cloudflare เพื่อแสดงเวลาที่เหลือของแพ็กเกจร้าน'); return; }
    var exp = new Date(rental.expires_at), ms = exp - Date.now();
    var when = exp.getDate() + ' ' + TH_M[exp.getMonth()] + ' ' + (exp.getFullYear() + 543) + ' เวลา ' + p2(exp.getHours()) + ':' + p2(exp.getMinutes()) + ' น.';
    if (ms <= 0) { pill.classList.add('bad'); txt('spPillTxt', 'WEBSITE STATUS: EXPIRED'); txt('spLeft', 'แพ็กเกจหมดอายุแล้ว'); txt('spLeftSub', 'แพ็กเกจร้าน ' + shopName + ' หมดอายุ ' + when + ' กรุณาต่ออายุ'); return; }
    var d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    var left = d > 0 ? d + ' วัน ' + h + ' ชั่วโมง' : (h > 0 ? h + ' ชั่วโมง ' + m + ' นาที' : m + ' นาที');
    if (d < 3) pill.classList.add('warn');
    txt('spPillTxt', 'WEBSITE STATUS: ACTIVE'); txt('spLeft', 'เหลือเวลาอีก ' + left);
    txt('spLeftSub', 'แพ็กเกจร้าน ' + shopName + ' หมดอายุ ' + when + ' · คงเหลือ ' + left + ' จากวันเช่าใน Portal');
  }
  function loadShop() {
    return api('/api/admin/shop-stats').then(function (j) {
      shopName = (j.shop && j.shop.name) || shopName; txt('spName', shopName);
      var logo = j.shop && j.shop.logo, box = $('spLogo');
      if (logo && /^(https:|\/)/.test(logo)) { box.textContent = ''; var im = new Image(); im.alt = ''; im.src = logo; box.appendChild(im); } else { txt('spLogoTxt', shopName.charAt(0).toUpperCase()); }
      txt('spAvatar', String((j.admin && j.admin.name) || 'A').charAt(0).toUpperCase());
      rental = j.rental || rental; renderRental();
    }).catch(function () {});
  }

  /* ---------- ตัวเลือกสินค้า ---------- */
  var CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
  function renderPick() {
    var q = $('cSearch').value.trim().toLowerCase(), box = $('cPick'); box.textContent = '';
    var list = products.filter(function (p) { return !q || (p.name + ' ' + (p.category || '')).toLowerCase().indexOf(q) > -1; });
    if (!list.length) { box.appendChild(el('span', 'cp-none', 'ไม่พบสินค้า')); return; }
    list.forEach(function (p) {
      var b = el('button', 'cp-tile' + (picked[p.id] ? ' on' : '')); b.type = 'button';
      var c = el('span', 'cp-ck'); c.innerHTML = CHECK; b.appendChild(c); b.appendChild(el('span', null, p.name));
      b.onclick = function () { if (picked[p.id]) delete picked[p.id]; else picked[p.id] = true; b.classList.toggle('on', !!picked[p.id]); };
      box.appendChild(b);
    });
  }

  /* ---------- ตาราง ---------- */
  function expCell(iso) {
    var td = el('td', 'cp-ex');
    if (!iso) { td.textContent = 'ไม่หมดอายุ'; return td; }
    var dead = new Date(iso) <= new Date();
    if (dead) { td.appendChild(el('s', null, thDateTime(iso))); td.appendChild(el('em', null, '(หมดอายุ)')); } else td.textContent = thDateTime(iso);
    return td;
  }
  function delCell(label, run) {
    var td = el('td'), b = el('button', 'cp-del'); b.type = 'button';
    b.innerHTML = $('icTrash').innerHTML + '<span>ลบ</span>';
    b.onclick = function () {
      if (!confirm('ลบ ' + label + ' ?')) return;
      b.disabled = true;
      run().then(function () { toast('ลบแล้ว'); }).catch(function (e) { b.disabled = false; showErr(e); });
    };
    td.appendChild(b); return td;
  }
  function emptyRow(tb, n) { var tr = el('tr'), td = el('td', 'cp-empty', 'ยังไม่มีรายการ'); td.colSpan = n; tr.appendChild(td); tb.appendChild(tr); }

  function loadCoupons() {
    var c = db();
    return Promise.all([
      c.from('coupons').select('*').order('created_at', { ascending: false }).limit(500),
      c.from('coupon_stats').select('*')
    ]).then(function (r) {
      var rows = ck(r[0]).data || [], st = {}; (ck(r[1]).data || []).forEach(function (s) { st[s.code] = s; });
      var tb = $('cList'); tb.textContent = '';
      if (!rows.length) return emptyRow(tb, 7);
      rows.forEach(function (x) {
        var tr = el('tr'), used = st[x.code] ? num(st[x.code].accounts_used) : 0;
        tr.appendChild(el('td', 'cp-code', x.code));
        tr.appendChild(el('td', null, x.type === 'percent' ? num(x.value) + '%' : money(x.value)));
        tr.appendChild(el('td', null, money(x.min_purchase)));
        tr.appendChild(el('td', null, used + ' / ' + (x.max_accounts ? x.max_accounts : '∞')));
        var pu = el('td'); pu.appendChild(el('span', 'cp-badge', num(x.uses_per_account) >= UNLIM ? 'ไม่จำกัด' : x.uses_per_account + ' ครั้ง/คน')); tr.appendChild(pu);
        tr.appendChild(expCell(x.expires_at));
        tr.appendChild(delCell('คูปอง ' + x.code, function () { return Promise.resolve(c.from('coupons').delete().eq('code', x.code)).then(ck).then(loadCoupons); }));
        tb.appendChild(tr);
      });
    });
  }
  function loadFree() {
    var c = db();
    return Promise.all([
      c.from('topup_codes').select('*').order('created_at', { ascending: false }).limit(500),
      c.from('topup_code_stats').select('*')
    ]).then(function (r) {
      var rows = ck(r[0]).data || [], st = {}; (ck(r[1]).data || []).forEach(function (s) { st[s.code] = s; });
      var tb = $('fList'); tb.textContent = '';
      if (!rows.length) return emptyRow(tb, 6);
      rows.forEach(function (x) {
        var tr = el('tr'), used = st[x.code] ? num(st[x.code].total_claims) : 0;
        tr.appendChild(el('td', 'cp-code', x.code));
        tr.appendChild(el('td', null, money(x.amount)));
        tr.appendChild(el('td', null, used + ' / ' + (x.max_claims ? x.max_claims : '∞')));
        var pu = el('td'); pu.appendChild(el('span', 'cp-badge', x.uses_per_user ? x.uses_per_user + ' ครั้ง/คน' : 'ไม่จำกัด')); tr.appendChild(pu);
        tr.appendChild(expCell(x.expires_at));
        tr.appendChild(delCell('โค้ด ' + x.code, function () { return Promise.resolve(c.from('topup_codes').delete().eq('code', x.code)).then(ck).then(loadFree); }));
        tb.appendChild(tr);
      });
    });
  }
  function loadProducts() {
    return db().from('products').select('id,name,category,archived').order('created_at', { ascending: true }).then(function (r) {
      products = (ck(r).data || []).filter(function (p) { return !p.archived; }); renderPick();
    });
  }

  /* ---------- บันทึก ---------- */
  function dupMsg(e) { return e && (e.code === '23505' || /duplicate key/i.test(e.message || '')); }
  function save(btn, fn) {
    if (busy) return; busy = true; btn.disabled = true;
    Promise.resolve().then(fn).catch(function (e) { say(e && e.message ? e.message : 'บันทึกไม่สำเร็จ'); }).then(function () { busy = false; btn.disabled = false; });
  }
  function createCoupon() {
    var code = cleanCode('cCode'), type = $('cType').value, val = num($('cVal').value);
    if (!CODE_RE.test(code)) return say('รหัสคูปองต้องมี 2-32 ตัว (A-Z 0-9 _ -)');
    if (val <= 0) return say('กรุณาใส่มูลค่าส่วนลด');
    if (type === 'percent' && val > 100) return say('เปอร์เซ็นต์ต้องไม่เกิน 100');
    var ids = Object.keys(picked);
    var row = { code: code, type: type, value: val, max_accounts: intOrNull('cMax'), uses_per_account: intOrNull('cPer') || UNLIM,
      min_purchase: Math.max(0, num($('cMin').value)), product_ids: ids.length ? ids : null, expires_at: isoOrNull('cExp'), active: true };
    return Promise.resolve(db().from('coupons').insert(row)).then(function (r) {
      if (r.error) throw new Error(dupMsg(r.error) ? 'มีรหัสคูปองนี้อยู่แล้ว' : 'สร้างคูปองไม่สำเร็จ: ' + r.error.message);
      ['cCode', 'cMax', 'cPer', 'cExp', 'cSearch'].forEach(function (i) { $(i).value = ''; }); $('cVal').value = '0'; $('cMin').value = '0'; picked = {}; renderPick();
      say('สร้างคูปองสำเร็จ'); return loadCoupons();
    });
  }
  function createFree() {
    var code = cleanCode('fCode'), amt = num($('fAmt').value);
    if (!CODE_RE.test(code)) return say('รหัสโค้ดต้องมี 2-32 ตัว (A-Z 0-9 _ -)');
    if (amt <= 0) return say('กรุณาใส่จำนวนเครดิต');
    var row = { code: code, amount: amt, uses_per_user: intOrNull('fPer'), max_claims: intOrNull('fMax'), expires_at: isoOrNull('fExp'), active: true };
    return Promise.resolve(db().from('topup_codes').insert(row)).then(function (r) {
      if (r.error) throw new Error(dupMsg(r.error) ? 'มีรหัสโค้ดนี้อยู่แล้ว' : 'สร้างโค้ดไม่สำเร็จ: ' + r.error.message);
      ['fCode', 'fMax', 'fExp'].forEach(function (i) { $(i).value = ''; }); $('fAmt').value = '0'; $('fPer').value = '0';
      say('สร้างโค้ดฟรีสำเร็จ'); return loadFree();
    });
  }

  /* ---------- เริ่มต้น ---------- */
  function init() {
    var burger = $('spBurger'), menu = $('spSheet');
    function setGrp(w, o) { w.classList.toggle('open', o); var b = w.querySelector('.grp'); if (b) b.setAttribute('aria-expanded', String(o)); }
    menu.querySelectorAll('.grpw').forEach(function (w) {
      w.querySelector('.grp').addEventListener('click', function () {
        var o = !w.classList.contains('open');
        menu.querySelectorAll('.grpw.open').forEach(function (x) { if (x !== w) setGrp(x, false); });
        setGrp(w, o);
      });
    });
    function setMenu(o) {
      menu.classList.toggle('open', o); menu.setAttribute('aria-hidden', String(!o));
      if (o) menu.removeAttribute('inert'); else { menu.setAttribute('inert', ''); menu.querySelectorAll('.grpw.open').forEach(function (w) { setGrp(w, false); }); }
      burger.setAttribute('aria-expanded', String(o));
    }
    menu.querySelectorAll('[data-href]').forEach(function (b) { b.addEventListener('click', function () { location.href = b.getAttribute('data-href'); }); });
    burger.addEventListener('click', function (e) { e.stopPropagation(); setMenu(!menu.classList.contains('open')); });
    document.addEventListener('click', function (e) { if (menu.classList.contains('open') && !menu.contains(e.target)) setMenu(false); });
    var dash = $('spMenuDash'); if (dash) { dash.setAttribute('href', 'shop-panel.html'); dash.removeAttribute('aria-current'); dash.classList.remove('active'); }
    var me = menu.querySelector('[data-href="shop-coupons.html"]'); if (me) { me.classList.add('active'); }
    $('spRenew').addEventListener('click', function () {
      if (rental.renew_url) { window.open(rental.renew_url, '_blank', 'noopener'); return; }
      var e = $('spErr'); e.textContent = 'ยังไม่ได้ตั้งลิงก์ต่ออายุ (SHOP_RENEW_URL) — ติดต่อผู้ให้เช่าเว็บเพื่อต่ออายุ'; e.hidden = false; setTimeout(function () { e.hidden = true; }, 5000);
    });
    document.querySelectorAll('.cp-tab').forEach(function (t) {
      t.addEventListener('click', function () {
        var k = t.getAttribute('data-tab');
        document.querySelectorAll('.cp-tab').forEach(function (x) { x.classList.toggle('on', x === t); });
        $('paneCoupon').hidden = k !== 'coupon'; $('paneFree').hidden = k !== 'free';
      });
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
    $('cSearch').addEventListener('input', renderPick);
    $('cSave').addEventListener('click', function () { save($('cSave'), createCoupon); });
    $('fSave').addEventListener('click', function () { save($('fSave'), createFree); });
    api('/api/me').then(function (j) {
      if (!j || !j.loggedIn || !j.user || !j.user.isAdmin) { location.replace('index.html'); return; }
      loadShop();
      Promise.all([loadCoupons(), loadFree(), loadProducts()]).then(function () { $('spErr').hidden = true; }).catch(showErr);
    }).catch(function () { location.replace('index.html'); });
    setInterval(renderRental, 30000);
  }
  init();
})();
