/* shop-flash.js — หน้า "จัดการ Flash Sale" (แอดมิน V2) · ใช้ตาราง promotions/promotion_items เดิม (Supabase ผ่าน proxy)
   ราคาลดจริงคิดใน SQL promo_discount · หยุดก่อนกำหนด = active:false + ends_at:now */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  var rental = { expires_at: null, renew_url: null }, shopName = 'DEK MASH';
  var products = [], toastT = null, msgT = null, busy = false;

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
  function isoOrNull(id) { var v = $(id).value; if (!v) return null; var d = new Date(v); return isNaN(d) ? null : d.toISOString(); }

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

  /* ---------- Flash Sale (ตาราง promotions + promotion_items, mode 'fixed', title 'Flash Sale')
     ราคาที่หักจริงตอนซื้อคิดใน SQL promo_discount เหมือนโปรเดิม ---------- */
  var FS = 'Flash Sale', durs = {}, sale = {}, off = {}, promo = null;
  function rowsOf(p) { var d = p.duration_enabled ? (durs[p.id] || []) : []; return d.length ? d.map(function (x) { return { k: 'd:' + x.id, did: x.id, label: x.label, price: num(x.price) }; }) : [{ k: 'p:' + p.id, did: null, label: '', price: num(p.price) }]; }
  function pctVal() { var v = parseFloat($('fsPct').value); return v > 0 && v < 100 ? v : 0; }
  function calc(price, pct) { return Math.max(0, Math.round(price * (1 - pct / 100))); }
  function localVal(iso) { var d = new Date(iso); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); }
  function offCount() { return products.filter(function (p) { return off[p.id]; }).length; }
  function renderHint() {
    txt('fsHint', 'คิดจากราคาปกติ · ติ๊กแล้ว ' + offCount() + ' รายการไม่ลด');
    var live = $('fsLive'); live.hidden = !promo;
    if (promo) txt('fsLiveTxt', 'กำลังลดอยู่ ' + (promo.percent ? num(promo.percent) + '% ' : '') + '· สิ้นสุด ' + thDateTime(promo.ends_at));
    var all = $('fsAll'); all.checked = products.length > 0 && offCount() === products.length;
  }
  var IMG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v9.6l3.4-3.4a1 1 0 0 1 1.4 0L13 15.4l1.8-1.8a1 1 0 0 1 1.4 0L19 16.4V6H5zm10 2a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 15 8z"/></svg>';
  function render() {
    txt('fsCnt', '(' + products.length + ')');
    var q = $('fsQ').value.trim().toLowerCase(), body = $('fsBody'); body.textContent = '';
    var list = products.filter(function (p) { return !q || (p.name + ' ' + (p.category || '')).toLowerCase().indexOf(q) > -1; });
    if (!list.length) { var tr0 = el('tr', 'mb-empty'), td0 = el('td', null, products.length ? 'ไม่พบสินค้า' : 'ยังไม่มีสินค้า'); td0.colSpan = 4; tr0.appendChild(td0); body.appendChild(tr0); }
    list.forEach(function (p) {
      var tr = el('tr', off[p.id] ? 'is-off' : ''), rs = rowsOf(p);
      var c1 = el('td'), lb = el('label', 'fs-ck'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !!off[p.id];
      cb.onchange = function () { setOff(p, cb.checked); };
      lb.appendChild(cb); lb.appendChild(el('span', null, 'ไม่ลด')); c1.appendChild(lb);
      var c2 = el('td'), pr = el('div', 'fs-prod'), im = el('span', 'fs-img');
      if (p.image_url && /^(https:|\/)/.test(p.image_url)) { var i = new Image(); i.alt = ''; i.loading = 'lazy'; i.src = p.image_url; im.appendChild(i); } else im.innerHTML = IMG;
      pr.appendChild(im); pr.appendChild(el('span', 'fs-name', p.name)); c2.appendChild(pr);
      var c3 = el('td', 'fs-col'), c4 = el('td', 'fs-col');
      rs.forEach(function (r) {
        c3.appendChild(el('span', 'fs-base', (r.label ? r.label + ' · ' : '') + money(r.price)));
        var inp = el('input', 'fs-in'); inp.type = 'number'; inp.inputMode = 'numeric'; inp.min = '0'; inp.max = String(r.price);
        inp.disabled = !promo || !!off[p.id];
        inp.value = promo && !off[p.id] && sale[r.k] != null ? sale[r.k] : '';
        inp.placeholder = promo ? (off[p.id] ? 'ไม่ลด' : money(r.price)) : 'ตั้ง % ก่อน';
        inp.onchange = function () { setPrice(p, r, inp); };
        c4.appendChild(inp);
      });
      tr.appendChild(c1); tr.appendChild(c2); tr.appendChild(c3); tr.appendChild(c4); body.appendChild(tr);
    });
    renderHint();
  }
  function item(p, r, price) { var a = r.price - price; return a > 0 ? { promotion_id: promo.id, product_id: p.id, duration_id: r.did, amount: a } : null; }
  function delItems(p, r) { var qq = db().from('promotion_items').delete().eq('promotion_id', promo.id).eq('product_id', p.id); qq = r ? (r.did ? qq.eq('duration_id', r.did) : qq.is('duration_id', null)) : qq; return Promise.resolve(qq).then(ck); }
  function setOff(p, on) {
    if (on) off[p.id] = true; else delete off[p.id];
    if (!promo) { render(); return; }
    var pct = num(promo.percent) || pctVal();
    delItems(p).then(function () {
      if (on) return;
      var its = rowsOf(p).map(function (r) { sale[r.k] = calc(r.price, pct); return item(p, r, sale[r.k]); }).filter(Boolean);
      if (its.length) return Promise.resolve(db().from('promotion_items').insert(its)).then(ck);
    }).then(function () { toast(on ? 'ไม่ลดสินค้านี้แล้ว' : 'ร่วมลดแล้ว'); }).catch(function (e) { say(e.message || 'บันทึกไม่สำเร็จ'); }).then(render);
  }
  function setPrice(p, r, inp) {
    var v = Math.round(parseFloat(inp.value));
    if (!(v >= 0) || v > r.price) { say('ราคา Flash Sale ต้องอยู่ระหว่าง 0 - ' + money(r.price)); inp.value = sale[r.k] != null ? sale[r.k] : ''; return; }
    inp.disabled = true;
    delItems(p, r).then(function () { var it = item(p, r, v); if (it) return Promise.resolve(db().from('promotion_items').insert(it)).then(ck); })
      .then(function () { sale[r.k] = v; toast('บันทึกราคาแล้ว'); }).catch(function (e) { say(e.message || 'บันทึกไม่สำเร็จ'); }).then(function () { inp.disabled = false; });
  }
  function load() {
    var c = db(), now = new Date().toISOString();
    return Promise.all([
      c.from('products').select('id,name,category,price,image_url,duration_enabled,archived').order('created_at', { ascending: false }),
      c.from('product_durations').select('id,product_id,label,price,sort_order').order('sort_order', { ascending: true }),
      c.from('promotions').select('id,percent,ends_at,promotion_items(product_id,duration_id,amount)').eq('title', FS).eq('active', true).gt('ends_at', now).order('created_at', { ascending: false }).limit(1)
    ]).then(function (r) {
      r.forEach(ck);
      products = (r[0].data || []).filter(function (p) { return !p.archived; });
      durs = {}; (r[1].data || []).forEach(function (d) { (durs[d.product_id] = durs[d.product_id] || []).push(d); });
      promo = (r[2].data || [])[0] || null; sale = {};
      if (promo) {
        var its = promo.promotion_items || [], has = {};
        its.forEach(function (it) { has[it.product_id] = true; });
        off = {};
        products.forEach(function (p) {
          if (!has[p.id]) { off[p.id] = true; return; }
          rowsOf(p).forEach(function (r) { var it = its.filter(function (x) { return x.product_id === p.id && (x.duration_id || null) === r.did; })[0]; sale[r.k] = it ? Math.max(0, r.price - num(it.amount)) : r.price; });
        });
        if (promo.percent) $('fsPct').value = num(promo.percent);
        $('fsEnd').value = localVal(promo.ends_at);
      }
      render();
    });
  }
  function apply() {
    var pct = pctVal(), end = isoOrNull('fsEnd');
    if (!pct) throw new Error('ใส่ % ส่วนลด 1 - 99');
    if (!end || new Date(end) <= new Date()) throw new Error('กรุณาเลือกเวลาสิ้นสุดที่เป็นอนาคต');
    var its = [];
    products.forEach(function (p) { if (!off[p.id]) rowsOf(p).forEach(function (r) { var a = r.price - calc(r.price, pct); if (a > 0) its.push({ product_id: p.id, duration_id: r.did, amount: a }); }); });
    if (!its.length) throw new Error('ไม่มีสินค้าที่ร่วมลด');
    var c = db();
    return Promise.resolve(c.from('promotions').update({ active: false }).eq('title', FS).eq('active', true)).then(ck)
      .then(function () { return c.from('promotions').insert({ title: FS, badge_text: 'FLASH SALE', mode: 'fixed', percent: pct, apply_all: false, starts_at: new Date().toISOString(), ends_at: end, active: true }).select('id').single(); })
      .then(function (r) {
        ck(r); var id = r.data.id;
        return Promise.resolve(c.from('promotion_items').insert(its.map(function (x) { x.promotion_id = id; return x; }))).then(function (r2) {
          if (r2.error) return Promise.resolve(c.from('promotions').delete().eq('id', id)).then(function () { throw r2.error; });
        });
      }).then(load).then(function () { toast('เริ่ม Flash Sale ' + pct + '% แล้ว'); });
  }
  function stop() {
    if (!promo || !confirm('หยุด Flash Sale ตอนนี้? ราคาจะกลับเป็นราคาปกติทันที')) return;
    return Promise.resolve(db().from('promotions').update({ active: false, ends_at: new Date().toISOString() }).eq('id', promo.id)).then(ck)
      .then(function () { off = {}; $('fsEnd').value = ''; return load(); }).then(function () { toast('หยุด Flash Sale แล้ว'); });
  }
  function run(btn, fn) {
    if (busy) return; busy = true; btn.disabled = true;
    Promise.resolve().then(fn).catch(function (e) { say(e && e.message ? e.message : 'บันทึกไม่สำเร็จ'); }).then(function () { busy = false; btn.disabled = false; });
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
    var me = menu.querySelector('[data-href="shop-flash.html"]'); if (me) { me.classList.add('active'); }
    $('spRenew').addEventListener('click', function () {
      if (rental.renew_url) { window.open(rental.renew_url, '_blank', 'noopener'); return; }
      var e = $('spErr'); e.textContent = 'ยังไม่ได้ตั้งลิงก์ต่ออายุ (SHOP_RENEW_URL) — ติดต่อผู้ให้เช่าเว็บเพื่อต่ออายุ'; e.hidden = false; setTimeout(function () { e.hidden = true; }, 5000);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
    $('fsQ').addEventListener('input', render);
    $('fsApply').addEventListener('click', function () { run($('fsApply'), apply); });
    $('fsStop').addEventListener('click', function () { run($('fsStop'), stop); });
    $('fsAll').addEventListener('change', function () { var on = $('fsAll').checked; products.forEach(function (p) { if (!!off[p.id] !== on) setOff(p, on); }); if (!promo) render(); });
    api('/api/me').then(function (j) {
      if (!j || !j.loggedIn || !j.user || !j.user.isAdmin) { location.replace('index.html'); return; }
      loadShop();
      load().then(function () { $('spErr').hidden = true; }).catch(showErr);
    }).catch(function () { location.replace('index.html'); });
    setInterval(renderRental, 30000);
  }
  init();
})();
