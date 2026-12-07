/* bottom-bar.js — แถบเมนูล่าง: ไอคอน+ป้าย+จุดบอกหน้า, เลื่อนลง = ซ่อน / เลื่อนขึ้น = กลับมา
   แก้ข้อความ/ลิงก์ได้ที่ตัวแปร TABS · แท็บ "ເມນູທັງໝົດ" เปิดลิ้นชักเมนูเดิม (store-menu.js) */
(function () {
  'use strict';
  if (document.getElementById('bbar')) return;
  var s = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; };
  var TABS = [
    { key: 'home',   label: 'ໜ້າຫຼັກ',      href: 'index.html',      icon: s('<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>') },
    { key: 'shop',   label: 'ຮ້ານຄ້າ',      href: 'categories.html', icon: s('<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>') },
    { key: 'topup',  label: 'ເຕີມເງິນ',     href: 'topup.html',      icon: s('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>') },
    { key: 'orders', label: 'ຄຳສັ່ງຊື້',    href: 'orders.html',     icon: s('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>') },
    { key: 'menu',   label: 'ເມນູທັງໝົດ',   href: '#',               icon: s('<path d="M4 6h16M4 12h16M4 18h16"/>'), menu: true }
  ];
  function currentKey() {
    if (window.BB_ACTIVE) return window.BB_ACTIVE;
    var p = (location.pathname.split('/').pop() || '').replace(/\.html$/i, '').toLowerCase();
    if (p === '' || p === 'index' || p === 'index-trial') return location.hash === '#categories' ? 'shop' : 'home';
    if (p === 'category' || p === 'categories' || p === 'product') return 'shop';
    return p === 'topup' ? 'topup' : (p === 'orders' ? 'orders' : null);
  }
  function openMenu() {
    if (window.StoreMenu && window.StoreMenu.open) { window.StoreMenu.open(); return; }
    var b = document.querySelector('header .login-btn');
    if (b) b.click(); else location.href = '/login.html';
  }
  function build() {
    var cur = currentKey();
    var bar = document.createElement('nav');
    bar.className = 'bbar'; bar.id = 'bbar'; bar.setAttribute('aria-label', 'ເມນູຫຼັກ');
    bar.innerHTML = '<div class="bb-tabs">' + TABS.map(function (t) {
      var on = t.key === cur;
      return '<' + (t.menu ? 'button type="button"' : 'a href="' + t.href + '"') + ' class="bb-tab' + (on ? ' on' : '') + '" data-key="' + t.key + '"' + (on ? ' aria-current="page"' : '') + '>' +
        '<span class="bb-pill">' + t.icon + '</span><span class="bb-lb">' + t.label + '</span><i class="bb-dot"></i></' + (t.menu ? 'button' : 'a') + '>';
    }).join('') + '</div>';
    document.body.appendChild(bar);
    document.documentElement.classList.add('bb-on');
    bar.querySelector('[data-key="menu"]').addEventListener('click', function (e) { e.preventDefault(); openMenu(); });

    var root = document.documentElement, hidden = false, ticking = false, acc = 0, last = Math.max(0, window.scrollY);
    var HIDE = 14, SHOW = 8, TOP = 40;
    function set(h) { if (h !== hidden) { hidden = h; bar.classList.toggle('is-hidden', h); root.classList.toggle('bb-hid', h); } }
    function update() {
      ticking = false;
      var max = Math.max(0, root.scrollHeight - window.innerHeight);
      var y = Math.min(Math.max(0, window.scrollY), max), d = y - last; last = y;
      if (y <= TOP || max - y <= 2) { acc = 0; set(false); return; }
      if (d === 0) return;
      if ((d > 0) !== (acc > 0)) acc = 0;
      acc += d;
      if (acc > HIDE) set(true); else if (acc < -SHOW) set(false);
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    // คีย์บอร์ดขึ้น (กรอกช่อง) -> ซ่อนแถบ กันลอยทับ/เด้งตามคีย์บอร์ดบนมือถือ
    var kb = function (e) { return e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !/^(checkbox|radio|button|submit|range|file)$/.test(e.target.type || ''); };
    document.addEventListener('focusin', function (e) { if (kb(e)) set(true); });
    document.addEventListener('focusout', function (e) { if (kb(e)) set(false); });
  }
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();
