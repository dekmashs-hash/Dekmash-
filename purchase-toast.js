/* =========================================================
   purchase-toast.js — ການ໌ດແຈ້ງເຕືອນ "ຄຸນ xxx*** ເພິ່ງສັ່ງຊື້" (ມຸມລຸ່ມຊ້າຍ, ເໜືອ tabbar)
   - ໂຫຼດໃນທຸກໜ້າຮ້ານ (index / categories / category / product / orders / profile / topup ...)
     ໄປໜ້າໃດກໍ່ເຕືອນເລື້ອຍໆ: ເດັ້ງຄັ້ງທຳອິດຫຼັງເປີດໜ້າ ~2 ວິ, ຢູ່ 5 ວິ, ຫາຍ, ເວັ້ນ 4.5 ວິ ແລ້ວເດັ້ງລາຍການຕໍ່ໄປວົນໄປ
   - ກົດ ✕ = ປິດ ແລະ ບໍ່ເດັ້ງອີກຕະຫຼອດທີ່ຍັງຢູ່ໃນເວັບ (ທຸກໜ້າ) · ຣີເວັບ/ເປີດເວັບໃໝ່ -> ກັບມາເດັ້ງອີກ
     (ເກັບໃນ sessionStorage ແລະ ລ້າງເມື່ອໜ້າຖືກ reload)
   - ຂໍ້ມູນຈິງຈາກ GET /api/public/recent-purchases (ສັ່ງຊື້ສຳເລັດແລ້ວ) — ບໍ່ມີຂໍ້ມູນປອມ, ບໍ່ມີອໍເດີ = ບໍ່ສະແດງ
   - ອະນິເມຊັນເຂົ້າ/ອອກ: ຈາງ + ເບລີ (opacity/transform/filter ລ້ວນ ລື່ນ ບໍ່ກະຕຸກ)
   - CSS ຢູ່ໃນໄຟລ໌ນີ້ເລີຍ (ສີຕາມຕົວແປຣທີມເວັບ ດຳ/ແດງ + ທີມສະຫວ່າງ)
   ========================================================= */
(function () {
  'use strict';
  if (window.__dkPurchaseToast || window.top !== window.self) return;
  window.__dkPurchaseToast = true;

  var KEY_OFF = 'dk_pt_off', KEY_IDX = 'dk_pt_idx';
  var FIRST_MS = 2000, STAY_MS = 5000, GAP_MS = 4500, OUT_MS = 300, EMPTY_RETRY_MS = 30000;

  function ss(op, k, v) {
    try {
      if (op === 'get') return sessionStorage.getItem(k);
      if (op === 'set') sessionStorage.setItem(k, v);
      if (op === 'del') sessionStorage.removeItem(k);
    } catch (e) { /* private mode ฯລຯ — ໃຊ້ໃນໜ່ວຍຄວາມຈຳແທນ */ }
    return null;
  }
  var memOff = false;

  // ຣີເວັບ (reload) -> ລ້າງການປິດ ເພື່ອໃຫ້ກັບມາເດັ້ງອີກ
  try {
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    var isReload = nav ? nav.type === 'reload' : (performance.navigation && performance.navigation.type === 1);
    if (isReload) { ss('del', KEY_OFF); ss('del', KEY_IDX); }
  } catch (e) {}

  function dismissed() { return memOff || ss('get', KEY_OFF) === '1'; }

  var CSS = '' +
    '.dk-pt{position:fixed;z-index:1090;left:max(16.5px,calc(50% - 223.5px));bottom:96px;width:251px;max-width:calc(100vw - 33px);height:72px;display:flex;align-items:center;padding:0 12px 0 11px;' +
    'background:var(--card,#101012);border:1px solid rgba(var(--t-rgb,255,0,1),.2);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.45);color:var(--text,#f4f4f5);' +
    'font-family:inherit;will-change:transform,opacity,filter;backface-visibility:hidden;opacity:0;pointer-events:none;-webkit-tap-highlight-color:transparent}' +
    '.dk-pt[hidden]{display:none}' +
    '.dk-pt.in{opacity:1;pointer-events:auto;animation:dkPtIn .4s cubic-bezier(.22,1,.36,1) both}' +
    '.dk-pt.out{animation:dkPtOut .3s ease-in both}' +
    '@keyframes dkPtIn{0%{opacity:0;filter:blur(10px);transform:translate3d(0,10px,0) scale(.97)}100%{opacity:1;filter:blur(0);transform:none}}' +
    '@keyframes dkPtOut{0%{opacity:1;filter:blur(0);transform:none}100%{opacity:0;filter:blur(10px);transform:translate3d(0,-8px,0) scale(.97)}}' +
    '.dk-pt-th{width:44px;height:44px;flex:none;border-radius:10px;overflow:hidden;border:1px solid rgba(255,255,255,.08);background:#0a0a0c;display:grid;place-items:center;color:var(--text-faint,#666)}' +
    '.dk-pt-th img{display:block;width:100%;height:100%;object-fit:cover}' +
    '.dk-pt-th svg{width:20px;height:20px}' +
    '.dk-pt-tx{flex:1;min-width:0;margin-left:11px;display:flex;flex-direction:column}' +
    '.dk-pt-r1{display:flex;align-items:center;gap:6px;height:18px;font-size:11.5px;color:var(--text-dim,#8e8e93);white-space:nowrap}' +
    '.dk-pt-r1 i{width:8px;height:8px;border-radius:50%;background:#02bc7d;flex:none}' +
    '.dk-pt-r1 span{overflow:hidden;text-overflow:ellipsis;padding-right:20px}' +
    '.dk-pt-nm{height:19px;line-height:19px;font-size:12.5px;color:var(--text,#f4f4f5);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:6px}' +
    '.dk-pt-r3{display:flex;align-items:center;gap:4px;height:17px;font-size:10.5px;color:var(--text-dim,#8e8e93);white-space:nowrap}' +
    '.dk-pt-r3 svg{width:10px;height:10px;flex:none}' +
    '.dk-pt-ok{display:inline-flex;align-items:center;gap:4px;margin-left:5px;color:#22c996}' +
    '.dk-pt-x{position:absolute;right:15px;top:14px;width:16px;height:16px;border:0;background:none;color:#8b8b8d;cursor:pointer;display:grid;place-items:center;padding:0;-webkit-tap-highlight-color:transparent}' +
    '.dk-pt-x svg{width:10px;height:10px}' +
    ':root[data-theme="light"] .dk-pt{background:#fff;border-color:#e4e4ea;box-shadow:0 10px 26px -10px rgba(20,20,40,.35);color:#1c1f2e}' +
    ':root[data-theme="light"] .dk-pt-nm{color:#1c1f2e}' +
    ':root[data-theme="light"] .dk-pt-r1,:root[data-theme="light"] .dk-pt-r3{color:#5c5c66}' +
    '@media (prefers-reduced-motion:reduce){.dk-pt.in,.dk-pt.out{animation-duration:.01s}}';

  var BOX = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>';
  var CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.5 2"/></svg>';
  var CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12.5 5 5L20 6.5"/></svg>';
  var XICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 5l14 14M19 5 5 19"/></svg>';

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeImg(u) { return /^(https?:)?\/\//i.test(u || '') || /^\/[^/]/.test(u || '') || /^data:image\//i.test(u || '') ? u : ''; }
  function ago(iso) {
    var t = new Date(iso).getTime(); if (!iso || isNaN(t)) return '';
    var s = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (s < 60) return 'ຫາກໍ່ນີ້';
    var m = Math.floor(s / 60); if (m < 60) return 'ເມື່ອ ' + m + ' ນາທີ ກ່ອນ';
    var h = Math.floor(m / 60); if (h < 24) return 'ເມື່ອ ' + h + ' ຊມ. ກ່ອນ';
    return 'ເມື່ອ ' + Math.floor(h / 24) + ' ມື້ ກ່ອນ';
  }

  var items = [], el = null, timer = null, started = false;

  function place() {
    // ວາງເໜືອ tabbar ~10px ຕາມຮູບ; ຖ້າ tabbar ປິດ/ບໍ່ມີ ໃຫ້ຢູ່ລຸ່ມສຸດ
    var bottom = 24;
    try {
      var tb = document.querySelector('.bbar') || document.querySelector('.tabbar');
      if (tb) {
        var cs = getComputedStyle(tb);
        if (cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.5) {
          var r = tb.getBoundingClientRect();
          if (r.height > 0) bottom = Math.max(12, Math.round(window.innerHeight - r.top + 10));
        }
      }
    } catch (e) {}
    el.style.bottom = bottom + 'px';
  }

  function build() {
    if (el) return el;
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    el = document.createElement('div');
    el.className = 'dk-pt'; el.hidden = true;
    el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.addEventListener('click', function (e) {
      if (e.target.closest('.dk-pt-x')) { memOff = true; ss('set', KEY_OFF, '1'); hide(false); }
    });
    document.body.appendChild(el);
    window.addEventListener('resize', function () { if (!el.hidden) place(); });
    // แถบเมนูล่าง (.bbar) ซ่อน/โชว์ตอนเลื่อน -> ขยับการ์ดตามเสมอ ไม่ให้ซ้อนกัน
    window.addEventListener('scroll', function () { if (!el.hidden) place(); }, { passive: true });
    var bb = document.querySelector('.bbar');
    if (bb) {
      try { new MutationObserver(function () { if (!el.hidden) place(); }).observe(bb, { attributes: true, attributeFilter: ['class'] }); } catch (e) {}
      bb.addEventListener('transitionend', function () { if (!el.hidden) place(); });
    }
    return el;
  }

  function hide(next) {
    clearTimeout(timer);
    if (!el || el.hidden) { if (next && !dismissed()) timer = setTimeout(show, GAP_MS); return; }
    el.classList.remove('in'); el.classList.add('out');
    timer = setTimeout(function () {
      el.hidden = true; el.classList.remove('out');
      if (next && !dismissed()) timer = setTimeout(show, GAP_MS);
    }, OUT_MS);
  }

  function show() {
    clearTimeout(timer);
    if (dismissed()) return;
    if (!items.length) { timer = setTimeout(load, EMPTY_RETRY_MS); return; }
    if (document.hidden) { timer = setTimeout(show, 4000); return; }
    var i = parseInt(ss('get', KEY_IDX), 10); if (isNaN(i)) i = Math.floor(Math.random() * items.length);
    i = (i + 1) % items.length; ss('set', KEY_IDX, String(i));
    var it = items[i], u = safeImg(it.image), box = build();
    box.innerHTML =
      '<span class="dk-pt-th">' + (u ? '<img src="' + esc(u) + '" alt="" decoding="async">' : BOX) + '</span>' +
      '<span class="dk-pt-tx">' +
        '<span class="dk-pt-r1"><i></i><span>ຄຸນ ' + esc(it.buyer || 'ລູກຄ້າ') + ' ເພິ່ງສັ່ງຊື້</span></span>' +
        '<span class="dk-pt-nm">' + esc(it.productName) + '</span>' +
        '<span class="dk-pt-r3">' + CLOCK + '<span>' + esc(ago(it.createdAt)) + '</span><span class="dk-pt-ok">' + CHECK + 'ຢືນຢັນແລ້ວ</span></span>' +
      '</span>' +
      '<button class="dk-pt-x" type="button" aria-label="ປິດ">' + XICON + '</button>';
    place();
    box.classList.remove('in', 'out'); box.hidden = false;
    void box.offsetWidth;
    box.classList.add('in');
    timer = setTimeout(function () { hide(true); }, STAY_MS);
  }

  function load() {
    return fetch('/api/public/recent-purchases', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        items = d && Array.isArray(d.items) ? d.items.filter(function (x) { return x && x.productName; }) : [];
        if (!started) { started = true; timer = setTimeout(show, FIRST_MS); }
        else if (items.length) timer = setTimeout(show, 1000);
        else timer = setTimeout(load, EMPTY_RETRY_MS);
      })
      .catch(function () { timer = setTimeout(load, EMPTY_RETRY_MS); });
  }

  function init() { if (!dismissed()) load(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
