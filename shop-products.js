/* shop-products.js — หน้า "จัดการสินค้า & หมวดหมู่" (แอดมินเท่านั้น)
   ใช้ตารางเดิม: products · product_durations (ตัวเลือก/ราคา) · product_codes (สต็อก) · product_links (ไฟล์ดาวน์โหลด)
   หมวดหมู่ = site_settings.category_1..4_* (ตามที่หน้าร้านอ่าน) · ผ่าน proxy /api/admin/supabase เหมือนหน้าอื่น */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  var rental = { expires_at: null, renew_url: null }, shopName = 'DEK MASH';
  function num(n) { return Number(n) || 0; }
  function txt(id, t) { var e = $(id); if (e) e.textContent = t; }
  function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; }
  function p2(x) { return String(x).padStart(2, '0'); }
  function toast(m) { var t = $('ssToast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2400); }
  function showErr(e) { var m = e && e.message ? e.message : String(e); if (m === 'forbidden') return; var b = $('spErr'); b.textContent = m; b.hidden = false; }
  function db() { return supabaseClient; }
  function ck(r) { if (r && r.error) throw r.error; return r; }
  function api(url) {
    return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw new Error('forbidden'); }
      return r.json();
    });
  }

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

  var CUR = '₭'; /* สัญลักษณ์สกุลเงินบนการ์ดสินค้า — เปลี่ยนที่นี่ที่เดียว */
  var products = [], durs = [], codes = [], links = [], cats = [], stk = {}, q = '', fcat = '', toastT = null;
  var ed = null, opts = [], imgFile = null, dlMode = 'file', dlFile = null, stockP = null, cEdit = null, cImgFile = null, busy = false;

  function svg(path, extra) { return '<svg viewBox="0 0 24 24" ' + (extra || 'fill="currentColor"') + ' aria-hidden="true">' + path + '</svg>'; }
  var ST = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
  var I_IMG = svg('<path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm1.5 14h11l-3.5-5-2.5 3.200L9.500 12.500zM8 7.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z"/>');
  var I_PLUS = svg('<path d="M12 5v14M5 12h14"/>', 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"');
  var I_COG = svg('<path d="M19.140 12.940c.04-.3.06-.610.06-.940 0-.320-.020-.640-.070-.940l2.030-1.580a.5.5 0 0 0 .12-.640l-1.920-3.320a.5.5 0 0 0-.610-.220l-2.390.960a7 7 0 0 0-1.620-.940l-.360-2.540A.5.5 0 0 0 13.900 2h-3.840a.5.5 0 0 0-.490.420l-.360 2.540c-.590.240-1.130.560-1.620.940l-2.390-.960a.5.5 0 0 0-.610.220L2.670 8.480a.5.5 0 0 0 .12.640l2.030 1.580c-.05.300-.07.620-.07.940s.02.640.07.940l-2.030 1.580a.5.5 0 0 0-.12.640l1.920 3.320c.12.220.37.290.610.220l2.390-.960c.5.380 1.030.700 1.620.940l.360 2.540c.05.240.25.420.490.420h3.840c.24 0 .45-.180.490-.420l.360-2.540c.590-.240 1.130-.560 1.620-.940l2.390.960c.22.090.49 0 .610-.220l1.920-3.320a.5.5 0 0 0-.12-.640zM12 15.500a3.500 3.500 0 1 1 0-7 3.500 3.500 0 0 1 0 7z"/>');
  var I_PEN = svg('<path d="M3 17.250V21h3.750L17.810 9.940l-3.750-3.750zM20.710 7.040a1 1 0 0 0 0-1.410l-2.340-2.340a1 1 0 0 0-1.410 0l-1.830 1.830 3.750 3.750z"/>');
  var I_TRASH = svg('<path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.500l-1-1h-5l-1 1H5v2h14V4z"/>');
  var I_GRID = svg('<rect x="3.500" y="3.500" width="7" height="7" rx="1"/><rect x="13.500" y="3.500" width="7" height="7" rx="1"/><rect x="3.500" y="13.500" width="7" height="7" rx="1"/><rect x="13.500" y="13.500" width="7" height="7" rx="1"/>', 'fill="none" stroke="currentColor" stroke-width="2"');
  var I_CUP = svg('<path d="M19.350 10.040A7.490 7.490 0 0 0 12 4C9.110 4 6.600 5.640 5.350 8.040A5.994 5.994 0 0 0 0 14c0 3.310 2.690 6 6 6h13c2.760 0 5-2.240 5-5 0-2.640-2.050-4.780-4.650-4.960zM14 13v4h-4v-4H7l5-5 5 5h-3z"/>');
  var TB = [['undo', svg('<path d="M1 4v6h6M3.510 15a9 9 0 1 0 2.130-9.360L1 10"/>', ST)], ['redo', svg('<path d="M23 4v6h-6M20.490 15a9 9 0 1 1-2.120-9.360L23 10"/>', ST)], '|', 'fmt', '|',
    ['bold', '<b>B</b>'], ['italic', '<i style="font-family:serif;font-size:18px">I</i>'], ['underline', '<u>U</u>'], ['strikeThrough', '<s>S</s>'], '|',
    ['foreColor', '<span style="font-weight:600;font-size:15px;border-bottom:3px solid #f5b324;line-height:1">A</span>', 1], ['hiliteColor', svg('<path d="m9 11-6 6v3h9l3-3M22 12l-4.600 4.600a2 2 0 0 1-2.800 0l-5.200-5.200a2 2 0 0 1 0-2.800L14 4"/>', ST), 1], '|',
    ['justifyLeft', svg('<path d="M3 6h18M3 12h12M3 18h16"/>', ST)], ['justifyCenter', svg('<path d="M3 6h18M6 12h12M4 18h16"/>', ST)], ['justifyRight', svg('<path d="M3 6h18M9 12h12M5 18h16"/>', ST)], ['justifyFull', svg('<path d="M3 6h18M3 10h18M3 14h18M3 18h18"/>', ST)], '|',
    ['insertUnorderedList', svg('<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>', ST)], ['insertOrderedList', svg('<path d="M10 6h11M10 12h11M10 18h11M3.500 4.500 5 4v4M3.500 14h3L3.500 17H7"/>', ST)]];

  /* ---------- ข้อมูล ---------- */
  function all(mk) {
    var out = [];
    function pg(f) { return mk().range(f, f + 999).then(function (r) { var d = ck(r).data || []; out = out.concat(d); return d.length < 1000 ? out : pg(f + 1000); }); }
    return pg(0);
  }
  function load() {
    var c = db(), bad = [];
    function sf(name, pr, dflt) { return Promise.resolve(pr).then(function (r) { if (Array.isArray(r)) return r; if (r && r.error) throw r.error; return r; }).catch(function (e) { console.error(name, e); bad.push(name + ': ' + (e && e.message || e)); return dflt; }); }
    return Promise.all([
      sf('products', all(function () { return c.from('products').select('*').order('created_at', { ascending: false }); }), []),
      sf('product_durations', all(function () { return c.from('product_durations').select('*').order('sort_order', { ascending: true }); }), []),
      sf('product_codes', all(function () { return c.from('product_codes').select('id,product_id,duration_id,code,is_used').order('id', { ascending: true }); }), []),
      sf('product_links', all(function () { return c.from('product_links').select('*').order('sort_order', { ascending: true }); }), []),
      sf('site_settings', c.from('site_settings').select('*').eq('id', 1).limit(1), { data: [] })
    ]).then(function (r) {
      products = r[0]; durs = r[1]; codes = r[2]; links = r[3];
      var s = (r[4].data || [])[0] || {};
      cats = [1, 2, 3, 4].map(function (i) { return { i: i, name: String(s['category_' + i + '_name'] || '').trim(), desc: s['category_' + i + '_desc'] || '', img: s['category_' + i + '_image'] || '', on: s['category_' + i + '_enabled'] !== false }; });
      stk = {};
      codes.forEach(function (k) {
        var a = stk[k.product_id] || (stk[k.product_id] = { free: 0, used: 0, d: {} }), d = a.d[k.duration_id] || (a.d[k.duration_id] = { free: 0, used: 0 });
        if (k.is_used) { a.used++; d.used++; } else { a.free++; d.free++; }
      });
      var eb = $('spErr'); eb.textContent = bad.length ? 'โหลดข้อมูลไม่สำเร็จ — ' + bad.join(' | ') : ''; eb.hidden = !bad.length;
      renderProds(); renderCats();
    }).catch(showErr);
  }
  function durOf(pid) { return durs.filter(function (d) { return d.product_id === pid; }); }
  function stOf(pid, did) { var a = stk[pid] || { free: 0, used: 0, d: {} }; if (did === undefined) return a; return a.d[did] || { free: 0, used: 0 }; }
  function priceOf(p) { var d = p.duration_enabled ? durOf(p.id) : []; return d.length ? Math.min.apply(null, d.map(function (x) { return num(x.price); })) : num(p.price); }
  function stateOf(p) { return p.archived ? ['ซ่อน', 'hid'] : (p.paused ? ['ปิดปรับปรุง', 'off'] : ['เปิดขาย', '']); }
  function fmt(n) { return CUR + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function catNames() { return cats.filter(function (c) { return c.name; }).map(function (c) { return c.name; }); }
  function inCat(p, n) { return String(p.category || '').split('|').map(function (x) { return x.trim(); }).indexOf(n) >= 0; }
  function msg(id, m) { var e = $(id); e.textContent = m || ''; e.hidden = !m; }
  function mkBtn(cls, ico, label, fn) { var b = el('button', cls); b.type = 'button'; b.innerHTML = ico + (label ? '<span>' + label + '</span>' : ''); b.onclick = fn; return b; }
  function upl(bucket, prefix, file) {
    var ext = (file.name.split('.').pop() || 'bin').replace(/[^\w]/g, '').slice(0, 8) || 'bin';
    var path = prefix + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    return db().storage.from(bucket).upload(path, file).then(function (r) { ck(r); return db().storage.from(bucket).getPublicUrl(path).data.publicUrl; });
  }
  function pickImg(file, max) { if (file && file.size > max * 1048576) { toast('ไฟล์ใหญ่เกิน ' + max + 'MB'); return null; } return file || null; }
  function setDrop(pre, url) {
    var d = $(pre + 'Drop'), im = d.querySelector('img');
    if (!url) { if (im) im.remove(); d.classList.remove('has'); return; }
    if (!im) { im = new Image(); im.alt = ''; d.appendChild(im); } im.src = url; d.classList.add('has');
  }
  function bindDrop(pre, onFile) {
    var f = $(pre + 'File'), u = $(pre + 'Url');
    $(pre + 'Drop').onclick = $(pre + 'Up').onclick = function () { f.click(); };
    f.onchange = function () { var x = pickImg(f.files[0], 10); f.value = ''; if (!x) return; onFile(x); setDrop(pre, URL.createObjectURL(x)); u.value = ''; };
    u.oninput = function () { onFile(null); setDrop(pre, /^(https?:|\/)/.test(u.value.trim()) ? u.value.trim() : ''); };
  }

  /* ---------- แท็บสินค้า ---------- */
  function renderProds() {
    var ch = $('pmChips'), g = $('pmGrid'); ch.textContent = ''; g.textContent = '';
    var mk = function (label, val, n) {
      var b = el('button', 'pm-chip' + (fcat === val ? ' on' : '')); b.type = 'button'; b.innerHTML = I_GRID; b.appendChild(el('span', null, label + ' (' + n + ')'));
      b.onclick = function () { fcat = val; renderProds(); }; ch.appendChild(b);
    };
    mk('ทั้งหมด', '', products.length);
    catNames().forEach(function (n) { mk(n, n, products.filter(function (p) { return inCat(p, n); }).length); });
    var list = products.filter(function (p) { return (!q || String(p.name).toLowerCase().indexOf(q) >= 0) && (!fcat || inCat(p, fcat)); });
    if (!list.length) { g.appendChild(el('div', 'pm-empty', products.length ? 'ไม่พบสินค้า' : 'ยังไม่มีสินค้า')); return; }
    list.forEach(function (p) {
      var s = stateOf(p), a = stOf(p.id), card = el('article', 'pm-card'), im = el('div', 'pm-img');
      im.innerHTML = I_IMG;
      if (p.image_url && /^(https?:|\/)/.test(p.image_url)) { var i = new Image(); i.alt = ''; i.loading = 'lazy'; i.src = p.image_url; im.appendChild(i); }
      var bd = el('span', 'pm-badge ' + s[1]); bd.appendChild(el('i')); bd.appendChild(el('span', null, s[0])); im.appendChild(bd); card.appendChild(im);
      var inf = el('div', 'pm-info'); inf.appendChild(el('h3', 'pm-name', p.name)); inf.appendChild(el('p', 'pm-price', fmt(priceOf(p))));
      var tg = el('div', 'pm-tags'); tg.appendChild(el('span', 'pm-tag', s[0])); tg.appendChild(el('span', 'pm-tag g', a.free + ' ชิ้น')); inf.appendChild(tg);
      inf.appendChild(el('p', 'pm-sold', 'ขายแล้ว ' + (a.used + num(p.fake_sold))));
      var bt = el('div', 'pm-btns');
      var b1 = mkBtn('pm-b full', I_PLUS, 'เพิ่มสต็อก', function () { openStock(p); });
      bt.appendChild(b1);
      bt.appendChild(mkBtn('pm-b', I_COG, 'ตัวเลือกสต็อก', function () { openOpts(p); }));
      bt.appendChild(mkBtn('pm-b', I_PEN, 'แก้ไขสินค้า', function () { openProd(p); }));
      bt.appendChild(mkBtn('pm-b del full', I_TRASH, 'ลบสินค้า', function () { delProd(p); }));
      inf.appendChild(bt); card.appendChild(inf); g.appendChild(card);
    });
  }

  /* ---------- ฟอร์มสินค้า ---------- */
  function openM(id) { $(id).hidden = false; document.body.style.overflow = 'hidden'; }
  function closeM() { document.querySelectorAll('.mb-modal').forEach(function (m) { m.hidden = true; }); document.body.style.overflow = ''; }
  function setDl(m) { dlMode = m; document.querySelectorAll('[data-dl]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-dl') === m); }); $('pDlUrl').hidden = m !== 'url'; $('pDlBox').hidden = m !== 'file'; }
  function fillCatSel(cur) {
    var s = $('pCat'); s.textContent = ''; var o0 = el('option', null, '— ไม่ระบุ —'); o0.value = ''; s.appendChild(o0);
    var ns = catNames(); if (cur && ns.indexOf(cur) < 0) ns.push(cur);
    ns.forEach(function (n) { var o = el('option', null, n); o.value = n; s.appendChild(o); }); s.value = cur || '';
  }
  function openProd(p) {
    ed = p || null; imgFile = null; dlFile = null; msg('pMsg', '');
    var lk = p ? links.filter(function (l) { return l.product_id === p.id; })[0] : null;
    $('pTitle').textContent = p ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า';
    $('pName').value = p ? p.name : ''; fillCatSel(p ? (p.category || '') : '');
    $('pUrl').value = p && p.image_url || ''; setDrop('p', p && p.image_url);
    $('pWarn').value = p && p.paused_note || ''; $('pSort').value = p ? num(p.sort_order) : 0; $('pFake').value = p ? num(p.fake_sold) : 0;
    $('pStatus').value = p ? (p.archived ? 'hidden' : (p.paused ? 'paused' : 'live')) : 'live';
    $('pEd').innerHTML = p && p.description ? (/</.test(p.description) ? p.description : p.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')) : '';
    $('pDlUrl').value = lk ? lk.url : ''; $('pDlTxt').textContent = 'คลิกเลือกไฟล์ (สูงสุด 500MB)'; setDl(lk ? 'url' : 'file');
    var d = p ? durOf(p.id) : [];
    if (p && (!p.duration_enabled || !d.length)) opts = [{ id: null, label: 'ตัวเลือก 1', price: num(p.price), legacy: true }];
    else opts = d.length ? d.map(function (x) { return { id: x.id, label: x.label, price: num(x.price) }; }) : [{ id: null, label: 'ตัวเลือก 1', price: 0 }];
    renderOpts(); openM('mProd');
  }
  function renderOpts() {
    var w = $('pOpts'); w.textContent = ''; var lg = opts[0] && opts[0].legacy; $('pAddOpt').hidden = !!lg;
    opts.forEach(function (o, i) {
      var row = el('div', 'pm-opt'), c = el('div'), a = el('input', 'pm-in'), b = el('input', 'pm-in');
      a.type = 'text'; a.value = o.label; a.placeholder = 'ชื่อตัวเลือก'; a.oninput = function () { o.label = a.value; };
      b.type = 'number'; b.min = '0'; b.step = 'any'; b.inputMode = 'decimal'; b.value = o.price; b.placeholder = 'ราคา'; b.oninput = function () { o.price = b.value; };
      c.appendChild(a); c.appendChild(b); row.appendChild(c);
      if (opts.length > 1 && !lg) row.appendChild(mkBtn('pm-rm', I_TRASH, '', function () { opts.splice(i, 1); renderOpts(); }));
      w.appendChild(row);
    });
  }
  function tryW(mk, base, extra) {
    var ex = {}; Object.keys(extra).forEach(function (k) { if (k in (products[0] || {}) || num(extra[k]) !== 0) ex[k] = extra[k]; });
    return mk(Object.assign({}, base, ex)).then(function (r) {
      if (r.error && /column|schema cache/i.test(r.error.message) && Object.keys(ex).length) { toast('ลำดับ/ยอดขายจำลอง: ฐานข้อมูลยังไม่มีคอลัมน์ จึงข้ามค่านี้'); return mk(base); }
      return r;
    });
  }
  async function saveProd() {
    if (busy) return; var c = db(), b = $('pSave'); msg('pMsg', '');
    var name = $('pName').value.trim(); if (!name) return msg('pMsg', 'กรุณาใส่ชื่อสินค้า');
    var os = opts.map(function (o) { return { id: o.id, label: String(o.label).trim(), price: Number(o.price) }; });
    for (var i = 0; i < os.length; i++) { if (!os[i].label) return msg('pMsg', 'กรุณาใส่ชื่อตัวเลือกให้ครบ'); if (!isFinite(os[i].price) || os[i].price < 0) return msg('pMsg', 'ราคาไม่ถูกต้อง'); }
    busy = true; b.disabled = true; b.textContent = 'กำลังบันทึก...';
    try {
      var img = $('pUrl').value.trim() || null, st = $('pStatus').value, lg = opts[0] && opts[0].legacy;
      if (imgFile) img = await upl('product-images', 'products', imgFile);
      var plain = $('pEd').textContent.trim(), html = $('pEd').innerHTML.replace(/<br\s*\/?>$/i, '').trim();
      var base = { name: name, category: $('pCat').value || null, image_url: img, description: plain || /<(img|ul|ol)/i.test(html) ? html : null, paused: st === 'paused', paused_note: $('pWarn').value.trim() || null, archived: st === 'hidden', duration_enabled: !lg, price: lg ? os[0].price : 0 };
      var extra = { sort_order: Number($('pSort').value) || 0, fake_sold: Number($('pFake').value) || 0 };
      var r = await tryW(function (o) { return ed ? c.from('products').update(o).eq('id', ed.id).select().single() : c.from('products').insert(o).select().single(); }, base, extra);
      ck(r); var pid = r.data.id;
      if (!lg) {
        var keep = os.filter(function (o) { return o.id; }).map(function (o) { return o.id; });
        if (ed) {
          var gone = durOf(ed.id).filter(function (d) { return keep.indexOf(d.id) < 0; });
          for (var g = 0; g < gone.length; g++) {
            ck(await c.from('product_codes').delete().eq('duration_id', gone[g].id).eq('is_used', false));
            ck(await c.from('product_durations').delete().eq('id', gone[g].id));
          }
        }
        for (var k = 0; k < os.length; k++) if (os[k].id) ck(await c.from('product_durations').update({ label: os[k].label, price: os[k].price, sort_order: k }).eq('id', os[k].id));
        var nw = []; os.forEach(function (o, k) { if (!o.id) nw.push({ product_id: pid, label: o.label, price: o.price, sort_order: k }); });
        if (nw.length) ck(await c.from('product_durations').insert(nw));
      }
      var lk = links.filter(function (l) { return l.product_id === pid; })[0], url;
      if (dlMode === 'url') url = $('pDlUrl').value.trim(); else if (dlFile) url = await upl('product-images', 'files', dlFile);
      if (url !== undefined) {
        if (url && lk) ck(await c.from('product_links').update({ url: url }).eq('id', lk.id));
        else if (url) ck(await c.from('product_links').insert({ product_id: pid, label: 'ดาวน์โหลด', url: url, sort_order: 0 }));
        else if (lk) ck(await c.from('product_links').delete().eq('id', lk.id));
      }
      closeM(); toast('บันทึกแล้ว'); await load();
    } catch (e) { msg('pMsg', e.message || String(e)); }
    busy = false; b.disabled = false; b.textContent = 'บันทึก';
  }
  async function delProd(p) {
    if (!confirm('ลบสินค้า "' + p.name + '" ?\nสต็อกที่ยังไม่ขายและตัวเลือกจะถูกลบด้วย')) return;
    var c = db();
    try {
      ck(await c.from('product_codes').delete().eq('product_id', p.id).eq('is_used', false));
      ck(await c.from('product_links').delete().eq('product_id', p.id));
      ck(await c.from('product_durations').delete().eq('product_id', p.id));
      ck(await c.from('products').delete().eq('id', p.id)); toast('ลบสินค้าแล้ว');
    } catch (e) {
      try { ck(await c.from('products').update({ archived: true }).eq('id', p.id)); toast('มีประวัติการขาย — ซ่อนสินค้าแทนการลบ'); } catch (e2) { toast(e2.message); }
    }
    load();
  }

  /* ---------- สต็อก ---------- */
  function optsOf(p) { var d = p.duration_enabled ? durOf(p.id) : []; return d.length ? d : [{ id: null, label: 'ปกติ', price: p.price }]; }
  function openStock(p, did) {
    stockP = p; $('sTitle').textContent = 'เพิ่มสต็อก — ' + p.name; $('sCodes').value = ''; msg('sMsg', '');
    var s = $('sOpt'); s.textContent = '';
    optsOf(p).forEach(function (o) { var x = el('option', null, o.label + ' — ' + CUR + num(o.price) + ' (' + stOf(p.id, o.id).free + ' ชิ้น)'); x.value = o.id || ''; s.appendChild(x); });
    if (did) s.value = did; renderStock(); openM('mStock');
  }
  function renderStock() {
    var p = stockP, l = $('sList'); l.textContent = '';
    var s = $('sOpt'), cur = s.value, os = optsOf(p);
    Array.prototype.forEach.call(s.options, function (x, i) { x.textContent = os[i].label + ' — ' + CUR + num(os[i].price) + ' (' + stOf(p.id, os[i].id).free + ' ชิ้น)'; });
    s.value = cur;
    var free = codes.filter(function (k) { return k.product_id === p.id && !k.is_used; });
    $('sHead').textContent = 'สต็อกคงเหลือ (' + free.length + ')';
    free.forEach(function (k) {
      var o = os.filter(function (x) { return (x.id || null) === (k.duration_id || null); })[0], row = el('div', 'pm-stk'), t = el('div');
      var tr = el('button', 'tr'); tr.type = 'button'; tr.innerHTML = I_TRASH; tr.setAttribute('aria-label', 'ลบ');
      tr.onclick = async function () { if (!confirm('ลบรายการนี้?')) return; try { ck(await db().from('product_codes').delete().eq('id', k.id)); toast('ลบแล้ว'); await load(); renderStock(); } catch (e) { toast(e.message); } };
      t.appendChild(el('b', null, k.code)); t.appendChild(el('small', null, (o ? o.label : '-') + ' · available'));
      row.appendChild(tr); row.appendChild(t); l.appendChild(row);
    });
  }
  async function saveStock() {
    if (busy) return; var lines = $('sCodes').value.split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (!lines.length) return msg('sMsg', 'กรุณาใส่คีย์/โค้ดอย่างน้อย 1 รายการ');
    var b = $('sSave'), did = $('sOpt').value || null; busy = true; b.disabled = true; msg('sMsg', '');
    try {
      var rows = lines.map(function (c) { return { product_id: stockP.id, code: c, duration_id: did }; });
      for (var i = 0; i < rows.length; i += 500) ck(await db().from('product_codes').insert(rows.slice(i, i + 500)));
      $('sCodes').value = ''; toast('เพิ่มสต็อก ' + rows.length + ' รายการ'); await load(); renderStock();
    } catch (e) { msg('sMsg', e.message || String(e)); }
    busy = false; b.disabled = false;
  }
  function openOpts(p) {
    $('oTitle').textContent = 'ตัวเลือกสต็อก — ' + p.name; var l = $('oList'); l.textContent = '';
    optsOf(p).forEach(function (o) {
      var a = stOf(p.id, o.id), row = el('div', 'pm-orow'), t = el('div'); t.appendChild(el('b', null, o.label)); t.appendChild(el('small', null, fmt(o.price) + ' · เหลือ ' + a.free + ' · ขายแล้ว ' + a.used));
      row.appendChild(t); row.appendChild(mkBtn('pm-b', I_PLUS, '', function () { closeM(); openStock(p, o.id); })); row.lastChild.style.width = '40px'; l.appendChild(row);
    });
    openM('mOpts');
  }

  /* ---------- แท็บหมวดหมู่ ---------- */
  function setSite(f) { f.id = 1; f.updated_at = new Date().toISOString(); return db().from('site_settings').upsert(f, { onConflict: 'id' }).then(ck); }
  function reCat(from, to) {
    var c = db(), jobs = products.filter(function (p) { return inCat(p, from); }).map(function (p) {
      var a = String(p.category).split('|').map(function (x) { return x.trim(); }).map(function (x) { return x === from ? to : x; }).filter(Boolean);
      return c.from('products').update({ category: a.join('|') || null }).eq('id', p.id).then(ck);
    });
    return Promise.all(jobs);
  }
  function resetCat() { cEdit = null; cImgFile = null; $('cHead').textContent = 'เพิ่มหมวดหมู่ใหม่'; $('cName').value = ''; $('cDesc').value = ''; $('cUrl').value = ''; setDrop('c', ''); $('cCancel').hidden = true; msg('cMsg', ''); $('cSave').textContent = '+ บันทึกและสร้างหมวดหมู่'; }
  function renderCats() {
    var l = $('cList'); l.textContent = '';
    cats.filter(function (c) { return c.name; }).forEach(function (c) {
      var row = el('div', 'pm-crow'), th = el('div', 'pm-cth'), bd = el('div', 'pm-cb'), ac = el('div', 'pm-ca');
      th.innerHTML = I_IMG; if (c.img) { var i = new Image(); i.alt = ''; i.src = c.img; th.textContent = ''; th.appendChild(i); }
      bd.appendChild(el('b', null, c.name)); bd.appendChild(el('small', null, (c.desc ? c.desc + ' · ' : '') + products.filter(function (p) { return inCat(p, c.name); }).length + ' สินค้า'));
      var sw = el('label', 'pm-sw'), ip = el('input'), ii = el('i'); ip.type = 'checkbox'; ip.checked = c.on; sw.title = 'แสดงบนหน้าร้าน'; sw.appendChild(ip); sw.appendChild(ii);
      ip.onchange = async function () { try { var f = {}; f['category_' + c.i + '_enabled'] = ip.checked; await setSite(f); toast('บันทึกแล้ว'); load(); } catch (e) { toast(e.message); ip.checked = !ip.checked; } };
      ac.appendChild(sw);
      ac.appendChild(mkBtn('pm-b', I_PEN, '', function () { cEdit = c.i; cImgFile = null; $('cHead').textContent = 'แก้ไขหมวดหมู่'; $('cName').value = c.name; $('cDesc').value = c.desc; $('cUrl').value = c.img; setDrop('c', c.img); $('cCancel').hidden = false; $('cSave').textContent = 'บันทึกการแก้ไข'; $('paneCat').scrollIntoView({ behavior: 'smooth' }); }));
      ac.appendChild(mkBtn('pm-b del', I_TRASH, '', function () { delCat(c); }));
      row.appendChild(th); row.appendChild(bd); row.appendChild(ac); l.appendChild(row);
    });
    if (!l.firstChild) l.appendChild(el('div', 'pm-empty', 'ยังไม่มีหมวดหมู่'));
  }
  async function saveCat() {
    if (busy) return; var name = $('cName').value.trim(); if (!name) return msg('cMsg', 'กรุณาใส่ชื่อหมวดหมู่');
    if (cats.some(function (c) { return c.name.toLowerCase() === name.toLowerCase() && c.i !== cEdit; })) return msg('cMsg', 'ชื่อหมวดหมู่ซ้ำ');
    var slot = cEdit || (cats.filter(function (c) { return !c.name; })[0] || {}).i;
    if (!slot) return msg('cMsg', 'หมวดหมู่เต็ม (สูงสุด 4 หมวด) — ลบหมวดเดิมก่อน');
    var b = $('cSave'); busy = true; b.disabled = true; msg('cMsg', '');
    try {
      var img = $('cUrl').value.trim() || null; if (cImgFile) img = await upl('site-assets', 'category-' + slot, cImgFile);
      var f = {}; f['category_' + slot + '_name'] = name; f['category_' + slot + '_desc'] = $('cDesc').value.trim() || null; f['category_' + slot + '_image'] = img;
      if (!cEdit) f['category_' + slot + '_enabled'] = true;
      var old = cEdit ? cats[slot - 1].name : ''; await setSite(f); if (old && old !== name) await reCat(old, name);
      toast('บันทึกแล้ว'); resetCat(); await load();
    } catch (e) { msg('cMsg', e.message || String(e)); }
    busy = false; b.disabled = false;
  }
  async function delCat(c) {
    if (!confirm('ลบหมวดหมู่ "' + c.name + '" ?\nสินค้าในหมวดนี้จะไม่ถูกลบ')) return;
    try {
      var f = {}; f['category_' + c.i + '_name'] = null; f['category_' + c.i + '_desc'] = null; f['category_' + c.i + '_image'] = null; f['category_' + c.i + '_enabled'] = true;
      await setSite(f); await reCat(c.name, ''); if (cEdit === c.i) resetCat(); toast('ลบแล้ว'); load();
    } catch (e) { toast(e.message); }
  }

  /* ---------- เริ่มต้น ---------- */
  function buildTb() {
    var tb = $('pTb'), e = $('pEd');
    var ex = function (c, v) { e.focus(); document.execCommand(c, false, v || null); };
    TB.forEach(function (t) {
      if (t === '|') { tb.appendChild(el('span', 'pm-sep')); return; }
      if (t === 'fmt') {
        var s = el('select', 'pm-in'); [['p', 'Paragraph'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['blockquote', 'Quote']].forEach(function (o) { var x = el('option', null, o[1]); x.value = o[0]; s.appendChild(x); });
        s.onchange = function () { ex('formatBlock', s.value); }; tb.appendChild(s); return;
      }
      var b = el('button'); b.type = 'button'; b.innerHTML = t[1]; b.setAttribute('aria-label', t[0]);
      if (t[2]) { var ci = el('input'); ci.type = 'color'; ci.value = t[0] === 'foreColor' ? '#ffffff' : '#f5b324'; ci.oninput = function () { ex(t[0], ci.value); }; b.appendChild(ci); }
      else { b.onmousedown = function (ev) { ev.preventDefault(); }; b.onclick = function () { ex(t[0]); }; }
      tb.appendChild(b);
    });
    e.addEventListener('paste', function (ev) { ev.preventDefault(); document.execCommand('insertText', false, (ev.clipboardData || window.clipboardData).getData('text/plain')); });
  }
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
    var me = menu.querySelector('[data-href="shop-products.html"]'); if (me) { me.classList.add('active'); var g = me.closest('.grpw'); if (g) setGrp(g, false); }
    $('spRenew').addEventListener('click', function () {
      if (rental.renew_url) { window.open(rental.renew_url, '_blank', 'noopener'); return; }
      var e = $('spErr'); e.textContent = 'ยังไม่ได้ตั้งลิงก์ต่ออายุ (SHOP_RENEW_URL) — ติดต่อผู้ให้เช่าเว็บเพื่อต่ออายุ'; e.hidden = false; setTimeout(function () { e.hidden = true; }, 5000);
    });

    document.querySelectorAll('.pm-tab').forEach(function (t) {
      t.addEventListener('click', function () {
        var k = t.getAttribute('data-tab');
        document.querySelectorAll('.pm-tab').forEach(function (x) { x.classList.toggle('on', x === t); });
        $('paneProd').hidden = k !== 'prod'; $('paneCat').hidden = k !== 'cat';
      });
    });
    buildTb();
    $('pmQ').addEventListener('input', function () { q = this.value.trim().toLowerCase(); renderProds(); });
    $('pmAdd').addEventListener('click', function () { openProd(null); });
    $('pSave').addEventListener('click', saveProd); $('sSave').addEventListener('click', saveStock); $('cSave').addEventListener('click', saveCat);
    $('cCancel').addEventListener('click', resetCat);
    $('pAddOpt').addEventListener('click', function () { opts.push({ id: null, label: 'ตัวเลือก ' + (opts.length + 1), price: 0 }); renderOpts(); });
    bindDrop('p', function (f) { imgFile = f; }); bindDrop('c', function (f) { cImgFile = f; });
    document.querySelectorAll('[data-dl]').forEach(function (b) { b.addEventListener('click', function () { setDl(b.getAttribute('data-dl')); }); });
    $('pDlFile').addEventListener('change', function () {
      var f = this.files[0]; if (!f) return; if (f.size > 500 * 1048576) { toast('ไฟล์ใหญ่เกิน 500MB'); this.value = ''; return; }
      dlFile = f; $('pDlTxt').textContent = f.name;
    });
    document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', closeM); });
    document.querySelectorAll('.mb-modal').forEach(function (m) { m.addEventListener('mousedown', function (e) { if (e.target === m) closeM(); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeM(); });
    $('pmGrid').appendChild(el('div', 'pm-empty', 'กำลังโหลดข้อมูล...')); $('cList').appendChild(el('div', 'pm-empty', 'กำลังโหลดข้อมูล...'));
    api('/api/me').then(function (j) {
      if (!j || !j.loggedIn || !j.user || !j.user.isAdmin) { location.replace('index.html'); return; }
      loadShop(); load();
    }).catch(function () { location.replace('index.html'); });
    setInterval(renderRental, 30000);
  }
  init();
})();
