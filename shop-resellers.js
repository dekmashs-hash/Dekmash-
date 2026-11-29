/* shop-resellers.js — หน้า "ตัวแทนจำหน่าย" (แอดมินเท่านั้น)
   ข้อมูลจริงจาก Supabase ผ่าน proxy /api/admin/supabase (supabaseClient จาก admin-supabase-config.js)
   ราคา: ราคากลาง = products/product_durations.reseller_price · ราคาแยกคีย์ = reseller_key_prices
   (trigger ซิงก์ไป reseller_custom_prices) · สวิตช์ use_shared_price = ตัวแทนคนนี้ใช้ราคากลางหรือไม่ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  var rental = { expires_at: null, renew_url: null }, shopName = 'DEK MASH';
  var keys = [], statuses = [], tiers = {}, products = [], openIds = {}, toastT = null;
  var curKey = null, curSaved = {};

  function num(n) { return Number(n) || 0; }
  function money(n) { return '₭' + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function txt(id, t) { var e = $(id); if (e) e.textContent = t; }
  function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; }
  function p2(x) { return String(x).padStart(2, '0'); }
  function thDateTime(iso) {
    if (!iso) return '-'; var d = new Date(iso); if (isNaN(d)) return '-';
    return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + (d.getFullYear() + 543) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function toast(m) { var t = $('ssToast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2200); }
  function showErr(e) { var m = e && e.message ? e.message : String(e); if (m === 'forbidden') return; var b = $('spErr'); b.textContent = m; b.hidden = false; }
  function db() { return supabaseClient; }
  function ck(r) { if (r && r.error) throw r.error; return r; }
  function api(url) {
    return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw new Error('forbidden'); }
      return r.json();
    });
  }
  function svg(path, extra) { return '<svg viewBox="0 0 24 24" ' + (extra || 'fill="currentColor"') + ' aria-hidden="true">' + path + '</svg>'; }
  var I_CHECK = svg('<circle cx="12" cy="12" r="10"/><path d="M7.500 12.300l3 3 6-6.300" stroke="#0a0a0a" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" fill="none"/>');
  var I_X = svg('<path d="M6 6l12 12M18 6 6 18"/>', 'fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"');
  var I_TRASH = svg('<path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.500l-1-1h-5l-1 1H5v2h14V4z"/>');
  var I_CHEV = svg('<path d="m9 5 7 7-7 7"/>', 'fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"');
  var I_BOX = svg('<path d="M3 8h18v3H3zM4 12h16v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM10 14.500h4v1.500h-4zM5 3h14l2 4H3z"/>');
  var I_CUBE = svg('<path d="M12 2 3 6.500v11L12 22l9-4.500v-11L12 2zm0 2.200 5.800 2.900L12 10 6.200 7.100 12 4.200zM5 8.800l6 3v7.400l-6-3V8.800zm14 0v7.400l-6 3v-7.400l6-3z"/>');

  /* ---------- สถานะแพ็กเกจ (เหมือนหน้าอื่น) ---------- */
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

  /* ---------- ข้อมูล ---------- */
  function statusOf(k) { return statuses.filter(function (s) { return s.key_id === k.id; })[0] || null; }
  function isOff(k) { var s = statusOf(k); return !!k.disabled || (k.status === 'used' && s && !s.is_reseller); }
  function discOf(k) { var t = tiers[k.duration_type]; var v = k.discount_percent != null ? k.discount_percent : (t ? t.discount_percent : 0); return num(v); }
  function quotaOf(k) { var t = tiers[k.duration_type]; return num(k.quota_weekly != null ? k.quota_weekly : (t ? t.quota_amount : 0)); }
  function sharedOf(k) { var s = statusOf(k); return s ? s.use_shared_price !== false : k.use_shared_price !== false; }

  function load() {
    var c = db();
    return Promise.all([
      c.from('reseller_keys').select('*').order('created_at', { ascending: false }).limit(500),
      c.from('reseller_status').select('user_id,user_email,is_reseller,key_id,use_shared_price'),
      c.from('reseller_tiers').select('duration_type,quota_amount,discount_percent'),
      c.from('products').select('id,name,category,price,image_url,reseller_price,duration_enabled,archived').order('created_at', { ascending: true }),
      c.from('product_durations').select('id,product_id,label,price,reseller_price,sort_order').order('sort_order', { ascending: true }),
      c.from('coupons').select('code', { count: 'exact', head: true }).eq('active', true)
    ]).then(function (r) {
      keys = ck(r[0]).data || []; statuses = ck(r[1]).data || [];
      tiers = {}; (ck(r[2]).data || []).forEach(function (t) { tiers[t.duration_type] = t; });
      var durs = ck(r[4]).data || [];
      products = (ck(r[3]).data || []).filter(function (p) { return !p.archived; }).map(function (p) {
        p.durations = durs.filter(function (d) { return d.product_id === p.id; }); return p;
      });
      $('spErr').hidden = true;
      txt('stKeys', keys.length);
      txt('stAct', statuses.filter(function (s) { return s.is_reseller; }).length);
      txt('stCpn', r[5].error ? 0 : num(r[5].count));
      renderKeys(); renderProds();
    }).catch(showErr);
  }

  /* ---------- แท็บ API Keys ---------- */
  function renderKeys() {
    var tb = $('rsKeys'); tb.textContent = ''; txt('tbKeys', keys.length);
    if (!keys.length) { var tr0 = el('tr', 'mb-empty'), td0 = el('td', null, 'ยังไม่มี API Key'); td0.colSpan = 8; tr0.appendChild(td0); tb.appendChild(tr0); return; }
    keys.forEach(function (k) {
      var tr = el('tr'), st = statusOf(k), off = isOff(k);
      var c1 = el('td'), chip = el('span', 'rs-key', k.code); chip.title = 'คัดลอก';
      chip.onclick = function () { copy(k.code); }; c1.appendChild(chip); tr.appendChild(c1);
      tr.appendChild(el('td', null, k.note || '-'));
      tr.appendChild(el('td')).appendChild(el('span', 'rs-pct', '% ' + discOf(k).toFixed(2)));
      tr.appendChild(el('td')).appendChild(el('span', 'rs-quota', money(quotaOf(k))));
      var c5 = el('td'), pill = el('span', 'rs-st' + (off ? ' off' : (k.status === 'used' ? ' used' : '')));
      pill.innerHTML = off ? I_X : I_CHECK; pill.appendChild(el('span', null, off ? 'ปิดแล้ว' : (k.status === 'used' ? 'ใช้แล้ว' : 'พร้อมใช้')));
      c5.appendChild(pill); tr.appendChild(c5);
      var who = st && st.user_email ? st.user_email : (k.used_by ? String(k.used_by).slice(0, 8) + '…' : '-');
      tr.appendChild(el('td')).appendChild(el('span', 'rs-dim', who));
      tr.appendChild(el('td')).appendChild(el('span', 'rs-date', thDateTime(k.created_at)));
      var c8 = el('td'), act = el('div', 'mb-act');
      var b1 = btn('ed', '% ส่วนลด'), b2 = btn('pr', 'จัดการราคา'), b3 = btn('cl', off ? '✓ เปิด' : '× ปิด'), b4 = btn('rm', '');
      b4.innerHTML = I_TRASH; b4.setAttribute('aria-label', 'ลบ');
      b1.onclick = function () { openDisc(k); }; b2.onclick = function () { openPrice(k); };
      b3.onclick = function () { toggleKey(k, off); }; b4.onclick = function () { removeKey(k); };
      [b1, b2, b3, b4].forEach(function (b) { act.appendChild(b); }); c8.appendChild(act); tr.appendChild(c8); tb.appendChild(tr);
    });
  }
  function btn(cls, t) { var b = el('button', cls, t); b.type = 'button'; return b; }
  function copy(code) {
    (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(function () { toast('คัดลอกแล้ว'); }, function () { toast(code); });
  }

  function toggleKey(k, off) {
    var c = db(), nowOff = !off;
    c.from('reseller_keys').update({ disabled: nowOff }).eq('id', k.id).then(function (r) {
      ck(r);
      if (k.status !== 'used') return;
      return c.from('reseller_status').update({ is_reseller: !nowOff, updated_at: new Date().toISOString() }).eq('key_id', k.id).then(ck);
    }).then(function () { toast(nowOff ? 'ปิดแล้ว' : 'เปิดแล้ว'); return load(); }).catch(function (e) { toast(e.message); });
  }
  function removeKey(k) {
    var used = k.status === 'used', c = db();
    if (!confirm('ลบ API Key "' + k.code + '" ?' + (used ? '\n(คีย์นี้ถูกใช้แล้ว — จะลบข้อมูลตัวแทนและราคาเฉพาะของคนนี้ด้วย ส่วนบัญชีลูกค้า/ประวัติสั่งซื้อไม่ถูกลบ)' : ''))) return;
    var uids = statuses.filter(function (s) { return s.key_id === k.id; }).map(function (s) { return s.user_id; });
    var p = Promise.resolve();
    if (uids.length) {
      p = c.from('reseller_custom_prices').delete().in('user_id', uids).then(ck)
        .then(function () { return c.from('reseller_status').delete().eq('key_id', k.id).then(ck); });
    }
    p.then(function () { return c.from('reseller_keys').delete().eq('id', k.id).then(ck); })
      .then(function () { toast('ลบแล้ว'); return load(); }).catch(function (e) { toast(e.message); });
  }

  /* ---------- modal พื้นฐาน ---------- */
  function openM(id) { $(id).hidden = false; }
  function closeM() { ['mCreate', 'mDisc', 'mPrice'].forEach(function (i) { $(i).hidden = true; }); curKey = null; }
  function msg(id, t) { var m = $(id); m.textContent = t || ''; m.hidden = !t; }

  /* สร้างคีย์ */
  function openCreate() { $('cNote').value = ''; $('cCount').value = 1; $('cDisc').value = 50; $('cQuota').value = 0; msg('cMsg'); openM('mCreate'); setTimeout(function () { $('cNote').focus(); }, 50); }
  function createKeys() {
    var n = Math.floor(num($('cCount').value)), d = num($('cDisc').value), q = num($('cQuota').value), note = $('cNote').value.trim();
    if (n < 1 || n > 50) return msg('cMsg', 'จำนวน Key ต้องอยู่ระหว่าง 1–50');
    if (d < 0 || d > 100) return msg('cMsg', 'ส่วนลดต้องอยู่ระหว่าง 0–100');
    if (q < 0) return msg('cMsg', 'โควตาต้องไม่ติดลบ');
    var b = $('cSave'), c = db(); b.disabled = true; msg('cMsg');
    var gen = []; for (var i = 0; i < n; i++) gen.push(c.rpc('generate_reseller_code'));
    Promise.all(gen).then(function (rs) {
      var rows = rs.map(function (r) { ck(r); return { code: r.data, duration_type: q > 0 ? '7d' : 'lifetime', note: note || null, discount_percent: d, quota_weekly: q > 0 ? q : null }; });
      return c.from('reseller_keys').insert(rows).then(ck);
    }).then(function () { closeM(); toast('สร้าง ' + n + ' Key แล้ว'); return load(); })
      .catch(function (e) { msg('cMsg', e.message); }).then(function () { b.disabled = false; });
  }

  /* แก้ส่วนลด */
  function openDisc(k) { curKey = k; txt('dCode', k.code); $('dVal').value = discOf(k); msg('dMsg'); openM('mDisc'); }
  function saveDisc() {
    var v = num($('dVal').value), k = curKey; if (!k) return;
    if ($('dVal').value === '' || v < 0 || v > 100) return msg('dMsg', 'ส่วนลดต้องอยู่ระหว่าง 0–100');
    var b = $('dSave'), c = db(); b.disabled = true;
    c.from('reseller_keys').update({ discount_percent: v }).eq('id', k.id).then(ck)
      .then(function () { return c.from('reseller_status').update({ discount_percent: v, updated_at: new Date().toISOString() }).eq('key_id', k.id).then(ck); })
      .then(function () { closeM(); toast('บันทึกแล้ว'); return load(); })
      .catch(function (e) { msg('dMsg', e.message); }).then(function () { b.disabled = false; });
  }

  /* จัดการราคาของคีย์นี้ */
  function priceInputs() { return $('pList').querySelectorAll('input[data-scope]'); }
  function sharedFor(scope) {
    var id = scope.slice(2);
    if (scope.charAt(0) === 'd') { for (var i = 0; i < products.length; i++) { var d = products[i].durations.filter(function (x) { return x.id === id; })[0]; if (d) return d.reseller_price; } return null; }
    var p = products.filter(function (x) { return x.id === id; })[0]; return p ? p.reseller_price : null;
  }
  function setPlaceholders() {
    var on = $('pShared').checked;
    priceInputs().forEach(function (i) { var s = sharedFor(i.getAttribute('data-scope')); i.placeholder = on && s != null ? 'ตามราคากลาง ' + money(s) : 'ตาม %'; });
  }
  function openPrice(k) {
    curKey = k; curSaved = {}; msg('pMsg');
    txt('pSub', (k.note || k.code) + ' · ส่วนลด ' + discOf(k) + '% ใช้เมื่อช่องว่าง');
    $('pShared').checked = sharedOf(k); $('pList').textContent = 'กำลังโหลด...'; openM('mPrice');
    db().from('reseller_key_prices').select('scope_key,price').eq('key_id', k.id).then(function (r) {
      ck(r); (r.data || []).forEach(function (x) { curSaved[x.scope_key] = x.price; });
      var box = $('pList'); box.textContent = '';
      if (!products.length) { box.appendChild(el('div', 'rs-empty', 'ยังไม่มีสินค้า')); return; }
      products.forEach(function (p) {
        var g = el('div', 'rs-pg'); g.appendChild(el('b', null, p.name));
        var list = p.duration_enabled && p.durations.length ? p.durations.map(function (d) { return { scope: 'd:' + d.id, label: d.label, pid: p.id, did: d.id }; }) : [{ scope: 'p:' + p.id, label: null, pid: p.id, did: null }];
        list.forEach(function (o) {
          if (o.label) g.appendChild(el('label', null, o.label));
          var inp = el('input'); inp.type = 'number'; inp.min = '0'; inp.step = '1'; inp.inputMode = 'numeric';
          inp.setAttribute('data-scope', o.scope); inp.setAttribute('data-pid', o.pid); if (o.did) inp.setAttribute('data-did', o.did);
          inp.setAttribute('data-orig', curSaved[o.scope] != null ? String(num(curSaved[o.scope])) : ''); inp.value = curSaved[o.scope] != null ? num(curSaved[o.scope]) : '';
          g.appendChild(inp);
        });
        box.appendChild(g);
      });
      setPlaceholders();
    }).catch(function (e) { $('pList').textContent = ''; msg('pMsg', e.message); });
  }
  function savePrice() {
    var k = curKey; if (!k) return;
    var ups = [], rms = [], bad = false;
    priceInputs().forEach(function (i) {
      var v = i.value.trim(), orig = i.getAttribute('data-orig'), sc = i.getAttribute('data-scope');
      if (v === '') { if (orig !== '') rms.push(sc); return; }
      var n = Number(v); if (!isFinite(n) || n < 0) { bad = true; return; }
      if (String(n) === orig) return;
      ups.push({ key_id: k.id, scope_key: sc, product_id: sc.charAt(0) === 'p' ? i.getAttribute('data-pid') : null, duration_id: i.getAttribute('data-did') || null, price: n, updated_at: new Date().toISOString() });
    });
    if (bad) return msg('pMsg', 'ราคาไม่ถูกต้อง — ต้องเป็นตัวเลข 0 ขึ้นไป');
    var shared = $('pShared').checked, b = $('pSave'), c = db(); b.disabled = true; msg('pMsg');
    var p = Promise.resolve();
    if (ups.length) p = p.then(function () { return c.from('reseller_key_prices').upsert(ups, { onConflict: 'key_id,scope_key' }).then(ck); });
    if (rms.length) p = p.then(function () { return c.from('reseller_key_prices').delete().eq('key_id', k.id).in('scope_key', rms).then(ck); });
    p = p.then(function () { return c.from('reseller_keys').update({ use_shared_price: shared }).eq('id', k.id).then(ck); })
      .then(function () { return c.from('reseller_status').update({ use_shared_price: shared, updated_at: new Date().toISOString() }).eq('key_id', k.id).then(ck); });
    p.then(function () { closeM(); toast('บันทึกแล้ว'); return load(); })
      .catch(function (e) { msg('pMsg', e.message); }).then(function () { b.disabled = false; });
  }

  /* ---------- แท็บ ราคาสินค้าตัวแทน (ราคากลาง) ---------- */
  function hasMany(p) { return p.duration_enabled && p.durations.length > 0; }
  function setCount(p) { return hasMany(p) ? p.durations.filter(function (d) { return d.reseller_price != null; }).length : (p.reseller_price != null ? 1 : 0); }
  function updBadge() { txt('tbPrices', products.filter(function (p) { return setCount(p) > 0; }).length + '/' + products.length); }
  function savePrice1(table, row, val, input) {
    var v = input.value.trim(), n = v === '' ? null : Number(v);
    if (n !== null && (!isFinite(n) || n < 0)) { toast('ราคาไม่ถูกต้อง'); input.value = row.reseller_price != null ? num(row.reseller_price) : ''; return; }
    if ((row.reseller_price == null ? null : num(row.reseller_price)) === n) return;
    db().from(table).update({ reseller_price: n }).eq('id', row.id).then(function (r) {
      ck(r); row.reseller_price = n; toast('บันทึกแล้ว'); updBadge();
    }).catch(function (e) { toast(e.message); input.value = row.reseller_price != null ? num(row.reseller_price) : ''; });
  }
  function priceInput(table, row) {
    var i = el('input', 'rs-in'); i.type = 'number'; i.min = '0'; i.step = '1'; i.inputMode = 'numeric'; i.placeholder = 'ราคาตัวแทน';
    i.value = row.reseller_price != null ? num(row.reseller_price) : '';
    i.addEventListener('change', function () { savePrice1(table, row, null, i); });
    return i;
  }
  function renderProds() {
    var tb = $('rsProds'); tb.textContent = ''; updBadge();
    if (!products.length) { var t0 = el('tr', 'mb-empty'), d0 = el('td', null, 'ยังไม่มีสินค้า'); d0.colSpan = 4; t0.appendChild(d0); tb.appendChild(t0); return; }
    products.forEach(function (p) {
      var many = hasMany(p), open = !!openIds[p.id], tr = el('tr', 'rs-pr');
      var c1 = el('td'), w = el('div', 'rs-pn'), cv = el('button', 'rs-chev' + (open ? ' on' : '') + (many ? '' : ' sp')); cv.type = 'button'; cv.innerHTML = I_CHEV; cv.setAttribute('aria-label', 'เปิด/ปิด');
      var ic = el('span', 'rs-pic');
      if (p.image_url && /^(https:|\/)/.test(p.image_url)) { var im = new Image(); im.alt = ''; im.src = p.image_url; ic.appendChild(im); } else ic.innerHTML = I_BOX;
      var pt = el('span', 'rs-pt'); pt.appendChild(el('b', null, p.name)); if (many) pt.appendChild(el('small', null, p.durations.length + ' ตัวเลือกแพ็กเกจ'));
      w.appendChild(cv); w.appendChild(ic); w.appendChild(pt); c1.appendChild(w); tr.appendChild(c1);
      var c2 = el('td'), c3 = el('td');
      if (many) {
        c2.appendChild(el('span', 'rs-hint' + (setCount(p) ? ' ok' : ''), setCount(p) ? 'ตั้งราคาแล้ว ' + setCount(p) + '/' + p.durations.length + ' ตัวเลือก' : '(กรุณากดเปิดเพื่อตั้งราคาแพ็กเกจย่อย)'));
        c3.appendChild(el('span', 'rs-hint', '(กรุณากดเปิดเพื่อตั้งราคาแพ็กเกจย่อย)'));
      } else {
        c2.appendChild(el('span', 'rs-quota', money(p.price)));
        if (open) c3.appendChild(priceInput('products', p)); else c3.appendChild(el('span', p.reseller_price != null ? 'rs-pct' : 'rs-hint', p.reseller_price != null ? money(p.reseller_price) : '(กรุณากดเปิดเพื่อตั้งราคา)'));
      }
      tr.appendChild(c2); tr.appendChild(c3);
      var c4 = el('td'), tg = el('button', 'rs-tg', open ? 'ปิด' : 'เปิดตั้งราคา'); tg.type = 'button'; c4.appendChild(tg); tr.appendChild(c4);
      var flip = function () { openIds[p.id] = !open; renderProds(); };
      tg.onclick = flip; if (many) cv.onclick = flip;
      tb.appendChild(tr);
      if (many && open) p.durations.forEach(function (d) {
        var r = el('tr', 'rs-subrow'), a = el('td'), o = el('div', 'rs-opt'); o.innerHTML = I_CUBE; o.appendChild(el('span', null, d.label)); a.appendChild(o); r.appendChild(a);
        r.appendChild(el('td')).appendChild(el('span', 'rs-quota', money(d.price)));
        r.appendChild(el('td')).appendChild(priceInput('product_durations', d)); r.appendChild(el('td')); tb.appendChild(r);
      });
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
    var me = menu.querySelector('[data-href="shop-resellers.html"]'); if (me) { me.classList.add('active'); var g = me.closest('.grpw'); if (g) setGrp(g, false); }
    $('spRenew').addEventListener('click', function () {
      if (rental.renew_url) { window.open(rental.renew_url, '_blank', 'noopener'); return; }
      var e = $('spErr'); e.textContent = 'ยังไม่ได้ตั้งลิงก์ต่ออายุ (SHOP_RENEW_URL) — ติดต่อผู้ให้เช่าเว็บเพื่อต่ออายุ'; e.hidden = false; setTimeout(function () { e.hidden = true; }, 5000);
    });
    document.querySelectorAll('.rs-tab').forEach(function (t) {
      t.addEventListener('click', function () {
        var k = t.getAttribute('data-tab');
        document.querySelectorAll('.rs-tab').forEach(function (x) { x.classList.toggle('on', x === t); });
        $('paneKeys').hidden = k !== 'keys'; $('panePrices').hidden = k !== 'prices';
      });
    });
    $('rsAdd').addEventListener('click', openCreate);
    document.querySelectorAll('.rs-close').forEach(function (b) { b.addEventListener('click', closeM); });
    document.querySelectorAll('.mb-modal').forEach(function (m) { m.addEventListener('click', function (e) { if (e.target === m) closeM(); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeM(); setMenu(false); } });
    $('cSave').addEventListener('click', createKeys); $('dSave').addEventListener('click', saveDisc); $('pSave').addEventListener('click', savePrice);
    $('pShared').addEventListener('change', setPlaceholders);
    api('/api/me').then(function (j) {
      if (!j || !j.loggedIn || !j.user || !j.user.isAdmin) { location.replace('index.html'); return; }
      loadShop(); load();
    }).catch(function () { location.replace('index.html'); });
    setInterval(renderRental, 30000);
  }
  init();
})();
