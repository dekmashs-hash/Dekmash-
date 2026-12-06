/* =========================================================
   store-menu.js — "ເມນູຮ້ານຄ້າ" แบบแผงเลื่อนขึ้นจากด้านล่าง (bottom sheet) ตามรูปอ้างอิง
   เรียกใช้: window.StoreMenu.mount({ loginBtn, user:{username,avatar,isAdmin,isReseller,balance} })
            (ยังไม่ล็อกอิน: mount({ loginBtn, guest:true }) -> โชว์ปุ่มเข้าสู่ระบบ/สมัครสมาชิกแทนการ์ดโปรไฟล์)
   - กดปุ่มเมนูในหัวเว็บ -> แผงเลื่อนขึ้นจากด้านล่าง
   - ปิดได้ด้วย: ปุ่ม X, กดพื้นที่มืด, ปัดลง, ปุ่ม Esc
   - ปุ่ม "ໂໝດສະຫວ່າງ/ໂໝດມືດ" สลับธีมเว็บ (ใช้ระบบ dk-theme เดียวกับปุ่มพระอาทิตย์ในหัวเว็บ)
   แก้ข้อความ/ลิงก์เมนูได้ที่ตัวแปร MAIN ด้านล่าง
   ========================================================= */
(function () {
  'use strict';

  var svg = function (d) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  };
  var I = {
    x:      svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
    home:   svg('<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    cart:   svg('<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>'),
    trophy: svg('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'),
    card:   svg('<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>'),
    hist:   svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>'),
    chat:   svg('<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>'),
    sun:    svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'),
    moon:   svg('<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'),
    out:    svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>'),
    tag:    svg('<line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>'),
    shield: svg('<path d="M12 2.8 4 6v5.5c0 4.7 3.3 8.3 8 9.7 4.7-1.4 8-5 8-9.7V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>'),
    shop3d: '<svg viewBox="0 0 24 24" aria-hidden="true"><defs>' +
      '<linearGradient id="smgRoof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd27a"/><stop offset="1" stop-color="#ff7a18"/></linearGradient>' +
      '<linearGradient id="smgRoofS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9a3c"/><stop offset="1" stop-color="#c2410c"/></linearGradient>' +
      '<linearGradient id="smgFront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb8ff"/><stop offset="1" stop-color="#3b6df0"/></linearGradient>' +
      '<linearGradient id="smgSide" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2f56d6"/><stop offset="1" stop-color="#1b2f86"/></linearGradient>' +
      '<linearGradient id="smgDoor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#b9cffc"/></linearGradient>' +
      '</defs>' +
      '<ellipse cx="12" cy="21.6" rx="8.600" ry="1.400" fill="#000" opacity=".28"/>' +
      '<path d="M17 10.300 21.200 8.600V18.600L17 20.600Z" fill="url(#smgSide)"/>' +
      '<rect x="3.800" y="10.300" width="13.200" height="10.300" rx="1.100" fill="url(#smgFront)"/>' +
      '<path d="M16.600 4.400 20.800 2.900 22.200 8.600 17.600 10.300Z" fill="url(#smgRoofS)"/>' +
      '<path d="M2.600 10.300 4.200 4.400H16.600L17.800 10.300Z" fill="url(#smgRoof)"/>' +
      '<path d="M7.400 4.400 6.800 10.300M11.200 4.400 11.100 10.300M14.900 4.400 15.400 10.300" stroke="#fff" stroke-width="1.300" stroke-linecap="round" opacity=".85"/>' +
      '<path d="M2.600 10.300Q4 12.200 5.400 10.300Q6.800 12.200 8.200 10.300Q9.600 12.200 11 10.300Q12.400 12.200 13.800 10.300Q15.200 12.200 16.600 10.300L17.800 10.300" fill="none" stroke="#c2410c" stroke-width=".7" opacity=".55"/>' +
      '<rect x="8.200" y="14.200" width="4.400" height="6.400" rx=".9" fill="url(#smgDoor)"/>' +
      '<rect x="5" y="13.800" width="2" height="2.200" rx=".5" fill="#fff" opacity=".55"/>' +
      '<path d="M4.600 5.400H12" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".5"/></svg>'
  };

  /* ---------- รายการเมนู (แก้ข้อความ/ลิงก์ได้ที่นี่) ---------- */
  var MAIN = [
    { key: 'home',    label: 'ໜ້າຫຼັກ',            href: 'index.html',         icon: I.home },
    { key: 'shop',    label: 'ຮ້ານຄ້າ',            href: 'categories.html',    icon: I.cart },
    { key: 'rank',    label: 'ຈັດອັນດັບເຕີມເງິນ',   href: 'leaderboard.html',   icon: I.trophy },
    { key: 'topup',   label: 'ເຕີມເງິນ',           href: 'topup.html',         icon: I.card,  authOnly: true },
    { key: 'orders',  label: 'ປະຫວັດການສັ່ງຊື້',    href: 'orders.html',        icon: I.hist,  authOnly: true },
    { key: 'history', label: 'ປະຫວັດເຕີມເງິນ',      href: 'topup-history.html', icon: I.hist,  authOnly: true },
    { key: 'reseller',label: 'ຕົວແທນ',              href: 'reseller.html',      icon: I.tag,   authOnly: true },
    { key: 'admin',   label: 'ແອດມິນ',              href: 'admin.html',         icon: I.shield, adminOnly: true },
    { key: 'shopmanage', label: 'ຈັດການແຜງຮ້ານ',    href: 'shop-panel.html',    icon: I.shop3d, ico3d: true, adminOnly: true }
  ];
  var T = {
    member: 'ສະມາຊິກ', reseller: 'ຕົວແທນ', admin: 'ແອດມິນ', balance: 'ຍອດເງິນຄົງເຫຼືອ',
    main: 'ເມນູຫຼັກ', contact: 'ຕິດຕໍ່', logout: 'ອອກຈາກລະບົບ', close: 'ປິດ',
    welcome: 'ຍິນດີຕ້ອນຮັບສູ່', login: 'ເຂົ້າສູ່ລະບົບ', signup: 'ສະໝັກສະມາຊິກ',
    toLight: 'ໂໝດສະຫວ່າງ', toDark: 'ໂໝດມືດ'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function kip(n) { return Number(n || 0).toLocaleString('de-DE'); }

  // หน้าปัจจุบัน -> แถวไหนต้องไฮไลต์
  function currentKey() {
    var page = (location.pathname.split('/').pop() || '').replace(/\.html$/i, '').toLowerCase();
    switch (page) {
      case '': case 'index': case 'index-trial': return location.hash === '#categories' ? 'shop' : 'home';
      case 'category': case 'categories': case 'product': return 'shop';
      case 'leaderboard': return 'rank';
      case 'topup': return 'topup';
      case 'orders': return 'orders';
      case 'topup-history': return 'history';
      case 'reseller': return 'reseller';
      case 'admin': return 'admin';
      case 'shop-panel': return 'shopmanage';
      default: return null;
    }
  }

  function row(it, active) {
    var cls = 'ms-item' + (active ? ' is-active' : '');
    return '<a class="' + cls + '" href="' + it.href + '" data-key="' + it.key + '"' + (active ? ' aria-current="page"' : '') + '>' +
      '<span class="ms-ico' + (it.ico3d ? ' ms-3d' : '') + '">' + it.icon + '</span><span class="ms-lbl">' + esc(it.label) + '</span></a>';
  }

  // สลับธีม: ใช้ปุ่มพระอาทิตย์ในหัวเว็บถ้ามี (ให้สถานะตรงกัน) ไม่งั้นตั้งค่าเองด้วย dk-theme
  function isLight() { return document.documentElement.getAttribute('data-theme') === 'light'; }
  function toggleTheme() {
    var b = document.getElementById('trialTheme');
    if (b) { b.click(); return; }
    var t = isLight() ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('dk-theme', t); } catch (e) {}
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = t === 'light' ? '#f5f5f8' : '#000000';
  }

  function mount(opts) {
    if (document.getElementById('storeMenu')) return window.StoreMenu;
    opts = opts || {};
    var user = opts.user || {};
    var guest = !!opts.guest;
    var loginBtn = opts.loginBtn;
    var cur = opts.active || currentKey();

    var logoEl = document.querySelector('.logo img, .brand img');
    var nameEl = document.querySelector('.brand-name, .brand-name-inline');
    var storeName = (nameEl && nameEl.textContent.trim()) || document.title.split(/[|\-–—]/)[0].trim() || 'ເມນູ';
    var logo = logoEl ? '<img class="ms-logo" src="' + esc(logoEl.currentSrc || logoEl.src) + '" alt="">' : '<span class="ms-logo"></span>';

    var role = user.isAdmin ? T.admin : (user.isReseller ? T.reseller : T.member);
    var ava = user.avatar
      ? '<img src="' + esc(user.avatar) + '" alt="">'
      : esc((user.username || '?').trim().slice(0, 1).toUpperCase());

    var items = MAIN.filter(function (it) {
      if (it.adminOnly) return !guest && user.isAdmin;
      if (it.authOnly) return !guest;
      return true;
    });
    var card = guest
      ? '<div class="ms-card guest"><div class="ms-wl">' + T.welcome + ' <em>' + esc(storeName) + '</em></div>' +
          '<div class="ms-bt"><a class="ms-b1" href="/login.html">' + T.login + '</a><a class="ms-b2" href="signup.html">' + T.signup + '</a></div></div>'
      : '<div class="ms-card"><a class="ms-uh" href="profile.html"><span class="ms-ava">' + ava + '</span>' +
          '<span><div class="ms-uname">' + esc(user.username) + '</div><div class="ms-urole' + (user.isAdmin ? ' is-admin' : '') + '">' + role + '</div></span></a>' +
          '<div class="ms-bal"><div class="ms-bal-l">' + T.balance + '</div><div class="ms-bal-n" id="smBal">0 ₭</div></div></div>';

    var root = document.createElement('div');
    root.className = 'sm-root';
    root.id = 'storeMenu';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML =
      '<div class="ms-back" data-sm-close></div>' +
      '<aside class="ms-sheet" role="dialog" aria-modal="true" aria-label="' + esc(storeName) + '">' +
        '<div class="ms-grab"></div>' +
        '<div class="ms-top">' + logo + '<h2 class="ms-title">' + esc(storeName) + '</h2>' +
          '<button type="button" class="ms-x" data-sm-close aria-label="' + T.close + '">' + I.x + '</button></div>' +
        '<div class="ms-body">' + card +
          '<div class="ms-sec">' + T.main + '</div>' +
          '<nav>' + items.map(function (it) { return row(it, it.key === cur); }).join('') +
            '<button type="button" class="ms-item" id="smContact"><span class="ms-ico">' + I.chat + '</span><span class="ms-lbl">' + T.contact + '</span></button>' +
          '</nav>' +
        '</div>' +
        '<div class="ms-ft"><button type="button" class="ms-theme" id="smTheme"></button>' +
          (guest ? '' : '<button type="button" class="ms-out" id="smLogout">' + I.out + T.logout + '</button>') +
        '</div>' +
      '</aside>';
    document.body.appendChild(root);
    document.body.classList.add('sm-on');

    var sheet = root.querySelector('.ms-sheet');
    var balEl = root.querySelector('#smBal');
    var themeBtn = root.querySelector('#smTheme');
    var reduce = function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; };

    function paintTheme() {
      themeBtn.innerHTML = (isLight() ? I.moon : I.sun) + (isLight() ? T.toDark : T.toLight);
    }
    paintTheme();

    function countUp() {
      if (!balEl) return;
      var target = Number(user.balance || 0);
      cancelAnimationFrame(balEl._raf || 0);
      if (reduce() || !target) { balEl.textContent = kip(target) + ' ₭'; return; }
      var t0 = performance.now(), dur = 900;
      (function step(t) {
        var p = Math.min(1, (t - t0) / dur);
        balEl.textContent = kip(Math.round(target * (1 - Math.pow(1 - p, 4)))) + ' ₭';
        if (p < 1) balEl._raf = requestAnimationFrame(step);
      })(t0);
    }

    function isOpen() { return root.classList.contains('is-open'); }
    function open() {
      paintTheme();
      root.classList.add('is-open');
      root.setAttribute('aria-hidden', 'false');
      document.body.classList.add('sm-lock');
      if (loginBtn) loginBtn.setAttribute('aria-expanded', 'true');
      setTimeout(countUp, 150);
    }
    function close() {
      if (!isOpen()) return;
      root.classList.remove('is-open');
      root.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('sm-lock');
      if (loginBtn) loginBtn.setAttribute('aria-expanded', 'false');
    }

    if (loginBtn) {
      loginBtn.setAttribute('aria-haspopup', 'dialog');
      loginBtn.setAttribute('aria-controls', 'storeMenu');
      loginBtn.addEventListener('click', function (e) { e.stopPropagation(); isOpen() ? close() : open(); });
    }
    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-sm-close]')) { close(); return; }
      var a = e.target.closest('a[href]');
      if (a && a.classList.contains('ms-item')) {
        // อยู่หน้านี้อยู่แล้ว: ไม่โหลดซ้ำ แค่ปิดเมนู
        if (a.classList.contains('is-active') && (a.getAttribute('href') || '').indexOf('#') < 0) e.preventDefault();
        close();
      } else if (a) { close(); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    themeBtn.addEventListener('click', function () { toggleTheme(); setTimeout(paintTheme, 30); });
    root.querySelector('#smContact').addEventListener('click', function () {
      close();
      var fab = document.querySelector('.chat-fab');
      if (fab) setTimeout(function () { fab.click(); }, 260);
      else location.href = 'index.html#footer-social';
    });
    var lo = root.querySelector('#smLogout');
    if (lo) lo.addEventListener('click', function () { location.href = '/auth/logout'; });

    // ปัดลงที่แท่งจับ/หัวแผงเพื่อปิด
    var sy = 0, dy = 0, drag = false;
    var handle = root.querySelector('.ms-grab'), head = root.querySelector('.ms-top');
    function start(e) { sy = e.touches[0].clientY; dy = 0; drag = true; }
    function move(e) {
      if (!drag) return;
      dy = Math.max(0, e.touches[0].clientY - sy);
      sheet.style.transition = 'none';
      sheet.style.transform = 'translate(-50%,' + dy + 'px)';
    }
    function end() {
      if (!drag) return;
      drag = false;
      sheet.style.transition = '';
      sheet.style.transform = '';
      if (dy > 80) close();
      dy = 0;
    }
    [handle, head].forEach(function (el) {
      el.addEventListener('touchstart', start, { passive: true });
      el.addEventListener('touchmove', move, { passive: true });
      el.addEventListener('touchend', end);
      el.addEventListener('touchcancel', end);
    });

    window.StoreMenu = { mount: mount, open: open, close: close, isOpen: isOpen, setBalance: function (n) { user.balance = n; if (balEl) balEl.textContent = kip(n) + ' ₭'; } };
    return window.StoreMenu;
  }

  window.StoreMenu = { mount: mount };
})();
