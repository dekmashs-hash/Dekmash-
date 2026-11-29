/* shop-topup-history.js — ໜ້າປະຫວັດເຕີມເງິນ (ແຜງ V2): ?tab=auto | confirm
   ອ່ານຢ່າງດຽວຈາກ topup_requests + user_profiles ຜ່ານ supabaseClient (Worker proxy, ກວດສິດແອດມິນ) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var PAGE = 30;
  var TABS = { auto: { t: 'ປະຫວັດເຕີມເງິນອັດຕະໂນມັດ', s: 'ລາຍການທີ່ລະບົບກວດສະລິບແລ້ວເຕີມໃຫ້ເອງ (ສຳເລັດ/ຖືກປະຕິເສດ)' },
               confirm: { t: 'ປະຫວັດເຕີມເງິນຢືນຢັນ', s: 'ລາຍການທີ່ແອດມິນກົດຢືນຢັນ ຫຼື ປະຕິເສດເອງ' } };
  var name = new URLSearchParams(location.search).get('tab') === 'confirm' ? 'confirm' : 'auto';
  var state = {
    auto:    { rows: [], from: 0, done: false, loading: false, loaded: false, q: '', f: 'all' },
    confirm: { rows: [], from: 0, done: false, loading: false, loaded: false, q: '', f: 'all' }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function kip(n) { return Number(n || 0).toLocaleString('de-DE') + ' ກີບ'; }

  /* ---------- ເມນູຂ້າງ ---------- */
  var menu = $('spSheet'), burger = $('spBurger');
  function setGrp(w, o) { w.classList.toggle('open', o); var b = w.querySelector('.grp'); if (b) b.setAttribute('aria-expanded', String(o)); }
  function openPay() { var w = menu.querySelector('#sub-pay'); w = w && w.closest('.grpw'); if (w) setGrp(w, true); }
  function setMenu(o) {
    menu.classList.toggle('open', o); menu.setAttribute('aria-hidden', String(!o));
    if (o) { menu.removeAttribute('inert'); openPay(); } else { menu.setAttribute('inert', ''); menu.querySelectorAll('.grpw.open').forEach(function (w) { setGrp(w, false); }); }
    burger.setAttribute('aria-expanded', String(o));
  }
  menu.querySelectorAll('.grpw').forEach(function (w) {
    w.querySelector('.grp').addEventListener('click', function () {
      var o = !w.classList.contains('open');
      menu.querySelectorAll('.grpw.open').forEach(function (x) { if (x !== w) setGrp(x, false); });
      setGrp(w, o);
    });
  });
  menu.querySelectorAll('[data-href]').forEach(function (b) { b.addEventListener('click', function () { location.href = b.getAttribute('data-href'); }); });
  burger.addEventListener('click', function (e) { e.stopPropagation(); setMenu(!menu.classList.contains('open')); });
  document.addEventListener('click', function (e) { if (menu.classList.contains('open') && !menu.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  menu.querySelectorAll('.srow[data-href]').forEach(function (b) { if (b.getAttribute('data-href').indexOf('tab=' + name) > -1) b.classList.add('cur'); });

  /* ---------- ແຖບ + ຊື່ແຜງ + ສິດແອດມິນ ---------- */
  document.querySelectorAll('#thSeg button').forEach(function (b) {
    b.addEventListener('click', function () { location.replace('shop-topup-history.html?tab=' + b.getAttribute('data-tab')); });
  });
  fetch('/api/admin/shop-stats', { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw 0; } return r.json(); })
    .then(function (j) {
      if (!j || !j.ok) return;
      var n = (j.shop && j.shop.name) || 'DEK MASH';
      if ($('spName')) $('spName').textContent = n;
      var logo = j.shop && j.shop.logo, box = $('spLogo');
      if (box && logo && /^(https:|\/)/.test(logo)) { box.textContent = ''; var im = new Image(); im.alt = ''; im.src = logo; box.appendChild(im); }
      else if ($('spLogoTxt')) $('spLogoTxt').textContent = n.charAt(0).toUpperCase();
      if ($('spAvatar')) $('spAvatar').textContent = String((j.admin && j.admin.name) || 'A').charAt(0).toUpperCase();
    }).catch(function () {});

  /* ---------- ไอคอน SVG (แทนอิโมจิ) ---------- */
  var IC = {
    ok:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7.5"/></svg>',
    bad:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    shield:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
    bot:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/></svg>',
    admin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg>'
  };

  /* ---------- โปรไฟล์ลูกค้า (user_profiles) — ไม่ select avatar_b64 เพราะไฟล์ใหญ่ ---------- */
  var profiles = {};   // user_id -> { username, src } | null
  async function loadProfiles(rows) {
    var ids = [];
    rows.forEach(function (r) {
      var id = r.user_id ? String(r.user_id) : '';
      if (id && !(id in profiles) && ids.indexOf(id) < 0) ids.push(id);
    });
    if (!ids.length) return;
    try {
      for (var i = 0; i < ids.length; i += 100) {
        var chunk = ids.slice(i, i + 100);
        var res = await supabaseClient.from('user_profiles')
          .select('user_id,username,avatar_hash,avatar_version').in('user_id', chunk);
        var got = {};
        (res.data || []).forEach(function (p) {
          got[String(p.user_id)] = {
            username: p.username || '',
            src: p.avatar_hash && /^[0-9a-f]{24}$/.test(p.avatar_hash)
              ? '/api/public/avatar/' + p.avatar_hash + '?v=' + (Number(p.avatar_version) || 0) : ''
          };
        });
        chunk.forEach(function (id) { profiles[id] = got[id] || null; });
      }
    } catch (e) { console.error('topup history profiles:', e); }
  }
  function initials(s) { s = String(s || '?').trim(); return esc(s.charAt(0).toUpperCase() || '?'); }

  function render(name) {
    var st = state[name];
    var all = st.rows, nOk = 0, nBad = 0;
    all.forEach(function (r) { if (r.status === 'approved') nOk++; else nBad++; });
    var rate = all.length ? Math.round(nOk * 100 / all.length) : 0;
    var h = document.getElementById('thHead');
    var chip = function (f, t, n) { return '<button type="button" class="thx-chip' + (st.f === f ? ' on' : '') + '" data-f="' + f + '">' + t + '<em>' + n + '</em></button>'; };
    h.innerHTML =
      '<div class="thx-hero"><div class="thx-hl"><small>ລາຍການທີ່ໂຫຼດແລ້ວ</small><b>' + all.length + '</b>' +
      '<span class="thx-rate">ອັດຕາສຳເລັດ ' + rate + '%</span></div>' +
      '<div class="thx-ring" style="--p:' + rate + '"><span>' + IC.shield + '</span></div></div>' +
      '<div class="thx-stats"><div class="thx-st ok"><i>' + IC.ok + '</i><b>' + nOk + '</b><span>ສຳເລັດ</span></div>' +
      '<div class="thx-st bad"><i>' + IC.bad + '</i><b>' + nBad + '</b><span>ປະຕິເສດ</span></div></div>' +
      '<div class="thx-chips">' + chip('all', 'ທັງໝົດ', all.length) + chip('approved', 'ສຳເລັດ', nOk) + chip('rejected', 'ປະຕິເສດ', nBad) + '</div>';

    var term = (st.q || '').trim().toLowerCase();
    var rows = all.filter(function (r) {
      if (st.f === 'approved' && r.status !== 'approved') return false;
      if (st.f === 'rejected' && r.status === 'approved') return false;
      if (!term) return true;
      var p = profiles[String(r.user_id)] || {};
      return [r.user_email, r.email, p.username, r.ref_no, r.slip_ref, r.amount].join(' ').toLowerCase().indexOf(term) >= 0;
    });
    var el = document.getElementById('thList');
    if (!rows.length) {
      el.innerHTML = '<div class="empty-note">' + (term ? 'ບໍ່ພົບລາຍການທີ່ຄົ້ນຫາ' : 'ຍັງບໍ່ມີປະຫວັດ') + '</div>';
    } else {
      var lastDay = '';
      el.innerHTML = rows.map(function (r) {
        var ok = r.status === 'approved';
        var cls = ok ? 'ok' : 'bad';
        var tag = '<span class="thx-tag ' + cls + '">' + (ok ? 'ສຳເລັດ' : (r.status === 'rejected' ? 'ປະຕິເສດ' : esc(r.status || '-'))) + '</span>';
        var p = profiles[String(r.user_id)] || null;
        var email = r.user_email || r.email || '';
        var who = (p && p.username) || email || 'ບໍ່ມີຂໍ້ມູນ';
        var av = (p && p.src)
          ? '<img src="' + esc(p.src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement(\'b\'),{textContent:\'' + initials(who) + '\'}))">'
          : '<b>' + initials(who) + '</b>';
        var ref = (name === 'auto' ? (r.slip_ref || r.ref_no) : r.ref_no) || '';
        var d = r.created_at ? new Date(r.created_at) : null;
        var day = d ? d.toLocaleDateString('lo-LA', { day: '2-digit', month: 'long', year: 'numeric' }) : '-';
        var time = d ? d.toLocaleTimeString('lo-LA', { hour: '2-digit', minute: '2-digit' }) : '';
        var sep = day !== lastDay ? '<div class="thx-day">' + esc(day) + '</div>' : '';
        lastDay = day;
        return sep + '<div class="thx-item ' + cls + '">' +
          '<div class="thx-av">' + av + '<span class="thx-badge ' + cls + '">' + (ok ? IC.ok : IC.bad) + '</span></div>' +
          '<div class="thx-mid"><b>' + esc(who) + '</b>' +
          '<small>' + (email && email !== who ? esc(email) + ' · ' : '') + esc(time) + (ref ? ' · ' + esc(ref) : '') + '</small>' +
          '<span class="thx-how">' + (name === 'auto' ? IC.bot + 'ເຕີມອັດຕະໂນມັດ' : IC.admin + 'ແອດມິນຢືນຢັນ') + '</span></div>' +
          '<div class="thx-rt"><div class="thx-amt">' + kip(r.amount) + '</div>' + tag + '</div></div>';
      }).join('');
    }
    var mb = document.getElementById('thMore');
    if (mb) mb.style.display = st.done ? 'none' : '';
  }

  async function load(reset) {
    var st = state[name];
    if (st.loading || typeof supabaseClient === 'undefined') return;
    st.loading = true;
    if (reset) { st.rows = []; st.from = 0; st.done = false; $('thList').innerHTML = '<div class="empty-note">ກຳລັງໂຫຼດ...</div>'; }
    var q = supabaseClient.from('topup_requests').select('*').neq('status', 'pending')
      .order('created_at', { ascending: false }).range(st.from, st.from + PAGE - 1);
    q = name === 'auto' ? q.eq('method', 'auto') : q.or('method.is.null,method.neq.auto');
    var res = await q;
    st.loading = false;
    if (res.error) { $('thList').innerHTML = '<div class="empty-note">ໂຫຼດຂໍ້ມູນຜິດພາດ: ' + esc(res.error.message || '') + '</div>'; return; }
    var data = res.data || [];
    st.rows = st.rows.concat(data); st.from += data.length; st.done = data.length < PAGE; st.loaded = true;
    render(name);
    await loadProfiles(data);
    render(name);
  }

  $('thTitle').textContent = TABS[name].t; $('thSub').textContent = TABS[name].s;
  document.querySelectorAll('#thSeg button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
  $('thMore').addEventListener('click', function () { load(false); });
  $('thRefresh').addEventListener('click', function () { load(true); });
  $('thSearch').addEventListener('input', function () { state[name].q = this.value; render(name); });
  $('thHead').addEventListener('click', function (e) {
    var c = e.target.closest('[data-f]'); if (!c) return;
    state[name].f = c.getAttribute('data-f'); render(name);
  });
  load(true);
})();
