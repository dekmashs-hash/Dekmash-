/* shop-members.js — หน้า "จัดการผู้ใช้" (แอดมินเท่านั้น) · ข้อมูลจริงจาก Supabase ผ่าน Worker
   GET/POST /api/admin/members · ลบ: POST /api/admin/customers/delete */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  var EN_M = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var rental = { expires_at: null, renew_url: null }, shopName = 'DEK MASH';
  var items = [], editing = null, timer = null, toastT = null;

  function num(n) { return Number(n) || 0; }
  function money(n) { return '₭' + num(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function txt(id, t) { var e = $(id); if (e) e.textContent = t; }
  function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; }
  function p2(x) { return String(x).padStart(2, '0'); }
  function thDate(iso) { if (!iso) return '-'; var d = new Date(iso); return isNaN(d) ? '-' : p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + (d.getFullYear() + 543); }
  function toast(m) { var t = $('ssToast') || document.querySelector('.mb-toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2200); }
  function api(url, opt) {
    opt = opt || {}; opt.credentials = 'same-origin'; opt.cache = 'no-store';
    return fetch(url, opt).then(function (r) {
      if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw new Error('forbidden'); }
      return r.json().then(function (j) { if (!r.ok || (j && j.error)) throw new Error((j && j.error) || 'เกิดข้อผิดพลาด'); return j; });
    });
  }
  function post(url, body) { return api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }

  /* ---------- สถานะแพ็กเกจ ---------- */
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

  /* ---------- รายชื่อ ---------- */
  var ICON_USER = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="7.5" r="4.2"/><path d="M4 20.5c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5v.5H4z"/></svg>';
  var ICON_ED = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zM20.7 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
  var ICON_RM = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
  function render() {
    var tb = $('mbBody'); tb.textContent = '';
    if (!items.length) { var tr = el('tr', 'mb-empty'), td = el('td', null, 'ไม่พบผู้ใช้'); td.colSpan = 6; tr.appendChild(td); tb.appendChild(tr); return; }
    items.forEach(function (u) {
      var name = u.username || (u.email ? u.email.split('@')[0] : u.user_id), tr = el('tr');
      var c1 = el('td'), wrap = el('div', 'mb-user'), info = el('div');
      wrap.appendChild(el('span', 'mb-av', String(name).charAt(0).toUpperCase()));
      info.appendChild(el('span', 'mb-un', name)); info.appendChild(el('span', 'mb-em', u.email && !/@noemail\.local$/i.test(u.email) ? u.email : '-'));
      wrap.appendChild(info); c1.appendChild(wrap); tr.appendChild(c1);
      var c2 = el('td'), role = el('span', 'mb-role' + (u.is_admin ? ' adm' : '')); role.innerHTML = ICON_USER;
      role.appendChild(el('span', null, u.is_admin ? 'ผู้ดูแลระบบ' : 'ผู้ใช้ทั่วไป')); c2.appendChild(role); tr.appendChild(c2);
      tr.appendChild(el('td')).appendChild(el('span', 'mb-money', money(u.balance)));
      tr.appendChild(el('td')).appendChild(el('span', 'mb-money', money(u.total_topup)));
      tr.appendChild(el('td')).appendChild(el('span', 'mb-date', thDate(u.created_at)));
      var c6 = el('td'), act = el('div', 'mb-act'), be = el('button', 'ed'), br = el('button', 'rm');
      be.type = br.type = 'button'; be.innerHTML = ICON_ED; br.innerHTML = ICON_RM;
      be.appendChild(el('span', null, 'แก้ไข')); br.appendChild(el('span', null, 'ลบ'));
      be.onclick = function () { openModal(u); }; br.onclick = function () { remove(u, name); };
      act.appendChild(be); act.appendChild(br); c6.appendChild(act); tr.appendChild(c6); tb.appendChild(tr);
    });
  }
  function load() {
    var d = new Date(); txt('mbSub', 'จัดการข้อมูลผู้ใช้งานในระบบ • ' + d.getDate() + ' ' + EN_M[d.getMonth()] + ' ' + d.getFullYear());
    return api('/api/admin/members?q=' + encodeURIComponent($('mbQ').value.trim())).then(function (j) {
      $('spErr').hidden = true; items = j.items || [];
      var s = j.stats || {};
      txt('stTotal', num(s.total).toLocaleString('en-US')); txt('stAdmin', num(s.admins).toLocaleString('en-US'));
      txt('stUser', Math.max(0, num(s.total) - num(s.admins)).toLocaleString('en-US')); txt('stBal', money(s.balance));
      txt('mbCount', items.length + ' รายการ'); render();
    }).catch(function (e) { if (e.message === 'forbidden') return; var b = $('spErr'); b.textContent = e.message; b.hidden = false; });
  }

  /* ---------- เพิ่ม / แก้ไข / ลบ ---------- */
  function openModal(u) {
    editing = u || null;
    txt('mbTitle', u ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้ใหม่');
    $('fUser').value = u ? (u.username || '') : ''; $('fMail').value = u ? (u.email || '') : ''; $('fMail').disabled = !!u;
    $('fPass').value = ''; $('fPass').placeholder = u ? 'ใส่รหัสใหม่เมื่อต้องการเปลี่ยน' : 'อย่างน้อย 4 ตัวอักษร'; $('fPassHint').hidden = !u;
    $('fRole').value = u && u.is_admin ? 'admin' : 'user'; $('fBal').value = u ? Math.round(u.balance) : 0;
    $('mbMsg').hidden = true; $('mbModal').hidden = false; setTimeout(function () { $('fUser').focus(); }, 50);
  }
  function closeModal() { $('mbModal').hidden = true; editing = null; }
  function save() {
    var b = $('mbSave'), body = { username: $('fUser').value.trim(), password: $('fPass').value, balance: $('fBal').value };
    if (editing) { body.action = 'update'; body.user_id = editing.user_id; body.email = editing.email; }
    else { body.action = 'create'; body.email = $('fMail').value.trim(); }
    b.disabled = true;
    post('/api/admin/members', body).then(function () { closeModal(); toast('บันทึกแล้ว'); return load(); })
      .catch(function (e) { var m = $('mbMsg'); m.textContent = e.message; m.hidden = false; })
      .then(function () { b.disabled = false; });
  }
  function remove(u, name) {
    if (!confirm('ลบผู้ใช้ "' + name + '" ?\n(ประวัติการสั่งซื้อ/เติมเงินจะยังคงอยู่)')) return;
    post('/api/admin/customers/delete', { user_id: u.user_id, email: u.email, delete_history: false, also_ban: false })
      .then(function () { toast('ลบแล้ว'); return load(); }).catch(function (e) { toast(e.message); });
  }

  /* ---------- เมนู + เริ่มต้น ---------- */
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
    var mem = menu.querySelector('[data-href="shop-members.html"]'); if (mem) mem.classList.add('active');
    $('spRenew').addEventListener('click', function () {
      if (rental.renew_url) { window.open(rental.renew_url, '_blank', 'noopener'); return; }
      var e = $('spErr'); e.textContent = 'ยังไม่ได้ตั้งลิงก์ต่ออายุ (SHOP_RENEW_URL) — ติดต่อผู้ให้เช่าเว็บเพื่อต่ออายุ'; e.hidden = false; setTimeout(function () { e.hidden = true; }, 5000);
    });
    $('mbAdd').addEventListener('click', function () { openModal(null); });
    $('mbClose').addEventListener('click', closeModal); $('mbCancel').addEventListener('click', closeModal);
    $('mbModal').addEventListener('click', function (e) { if (e.target === $('mbModal')) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeModal(); setMenu(false); } });
    $('mbSave').addEventListener('click', save);
    $('mbQ').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(load, 300); });
    fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.loggedIn || !j.user || !j.user.isAdmin) { location.replace('index.html'); return; }
      loadShop(); load();
    }).catch(function () { location.replace('index.html'); });
    setInterval(renderRental, 30000);
  }
  init();
})();
