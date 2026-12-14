/* minigame-extras.js — ส่วนเสริมสำหรับหน้ามินิเกมแยกเกม (window.__MG_GAME = wheel|reel|box|scratch)
   • ปุ่มกลับหน้าแรก + ลิงก์ไปเล่นเกมอื่น (ซ่อนเกมที่แอดมินปิด)
   • "วิธีเล่น" สั้นๆ ของแต่ละเกม
   • สถิติ + ประวัติรางวัลที่ค้างอยู่แม้รีเฟรช (เก็บในเครื่องลูกค้า localStorage — ไม่ส่งไปไหน)
   • เสียง/สั่นเมื่อได้รางวัล (ผู้เล่นเลือกเปิด/ปิดเอง) — เกมหลักเรียก window.__mgSave(game, prize) ตอนเปิดรางวัล */
(function () {
  'use strict';
  var G = window.__MG_GAME; if (!G) return;
  var NAMES = { wheel: 'วงล้อนำโชค', reel: 'สุ่มของแบบเลื่อน', box: 'การ์ดสุ่มปริศนา', scratch: 'บัตรขูดลุ้นโชค' };
  var ORDER = ['wheel', 'reel', 'box', 'scratch'];
  var TIER = ['ธรรมดา', 'หายาก', 'มหากาพย์', 'ตำนาน'], TC = ['#a9a9ae', '#4a8ff7', '#a56cff', '#f5b324'];
  var HOW = {
    wheel: ['กดปุ่ม “หมุนวงล้อ”', 'รอวงล้อหยุด เข็มชี้ช่องไหนได้รางวัลช่องนั้น', 'ถ้าวงล้อมีราคา ต้องเข้าสู่ระบบและมียอดเงินพอ ระบบหักเงินแล้วสุ่มผลที่เซิร์ฟเวอร์'],
    reel: ['กดปุ่มสุ่ม', 'แถบรางวัลจะเลื่อนแล้วค่อยๆ ช้าลง', 'ชิ้นที่หยุดตรงเส้นกลางคือรางวัลของคุณ'],
    box: ['กดสับการ์ด รอการ์ดสลับตำแหน่ง', 'แตะเลือกการ์ด 1 ใบจาก 3 ใบ', 'การ์ดจะพลิกเปิดรางวัล'],
    scratch: ['ใช้นิ้ว (หรือเมาส์) ขูดบนบัตร', 'ขูดประมาณครึ่งใบ รางวัลจะเปิดให้อัตโนมัติ', 'ขี้เกียจขูด? กด “เปิดทั้งหมด” ได้เลย']
  };
  var KEY = 'dm_minigame_v1';
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function load() {
    try { var d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && typeof d === 'object') return d; } catch (e) { }
    return {};
  }
  function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { } }
  var db = load(); db.pref = db.pref || { snd: false, vib: true };
  function slot() { var s = db[G] = db[G] || {}; s.n = s.n || 0; s.t = s.t && s.t.length === 4 ? s.t : [0, 0, 0, 0]; s.log = s.log || []; return s; }
  function ago(ts) {
    var s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'เมื่อสักครู่';
    if (s < 3600) return Math.floor(s / 60) + ' นาทีที่แล้ว';
    if (s < 86400) return Math.floor(s / 3600) + ' ชม.ที่แล้ว';
    return Math.floor(s / 86400) + ' วันที่แล้ว';
  }

  /* ---------- เสียง / สั่น ---------- */
  var ac = null;
  function beep(tier) { if (window.SFX && SFX.isMuted()) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ac = ac || new AC(); if (ac.state === 'suspended') ac.resume();
      var f = [523, 659, 784, 1047].slice(0, tier + 1), t0 = ac.currentTime;
      f.forEach(function (hz, i) {
        var o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = hz; o.connect(g); g.connect(ac.destination);
        var a = t0 + i * 0.11; g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(0.18, a + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, a + 0.3);
        o.start(a); o.stop(a + 0.32);
      });
    } catch (e) { }
  }
  function buzz(tier) {
    try { if (navigator.vibrate) navigator.vibrate([[40], [40, 50, 40], [60, 50, 60, 50, 120], [90, 60, 90, 60, 90, 60, 200]][tier] || [40]); } catch (e) { }
  }

  /* ---------- เรียกจากเกมตอนเปิดรางวัล ---------- */
  window.__mgSave = function (game, p) {
    if (game !== G || !p) return;
    var t = Math.max(0, Math.min(3, +p.t || 0)), s = slot();
    s.n++; s.t[t]++;
    s.log.unshift({ n: String(p.name || p.s || ''), t: t, at: Date.now() });
    if (s.log.length > 20) s.log.length = 20;
    if (!(s.best >= 0) || t >= s.best) { s.best = t; s.bestN = String(p.name || p.s || ''); }
    save(db);
    if (db.pref.snd) beep(t);
    if (db.pref.vib) buzz(t);
    renderStats();
  };

  /* ---------- สร้างส่วนเสริมบนหน้า ---------- */
  var wrap = document.querySelector('.wrap'); if (!wrap) return;
  var cards = wrap.querySelectorAll('.card'), firstCard = cards[0] || null;

  var back = document.createElement('a');
  back.className = 'mgx-back'; back.href = 'index.html#minigameHome';
  back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>หน้าแรก';
  wrap.insertBefore(back, wrap.firstChild);

  var how = document.createElement('details');
  how.className = 'card mgx-how';
  how.innerHTML = '<summary>วิธีเล่น<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><ol>' +
    HOW[G].map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' +
    '<p class="tip">ดูอัตราการออกรางวัลได้ที่การ์ด “อัตราการออกรางวัล” ด้านล่าง</p>';
  if (firstCard) wrap.insertBefore(how, firstCard); else wrap.appendChild(how);

  var st = document.createElement('section'); st.className = 'card mgx-st';
  wrap.appendChild(st);
  function renderStats() {
    var s = slot(), h = '<h3>สถิติของคุณ <small>เก็บไว้ในเครื่องนี้</small></h3>';
    h += '<div class="mgx-sum">' + TIER.map(function (n, i) { return '<div style="--c:' + TC[i] + '"><b>' + s.t[i] + '</b><span>' + n + '</span></div>'; }).join('') + '</div>';
    if (s.n) {
      h += '<p class="mgx-line">เล่นแล้ว <b>' + s.n + '</b> ครั้ง · รางวัลระดับสูงสุดที่เคยได้: <b style="color:' + TC[s.best] + '">' + esc(s.bestN) + '</b></p>';
      h += '<ul class="mgx-log">' + s.log.slice(0, 10).map(function (x) { return '<li style="--c:' + TC[x.t] + '"><span><i></i>' + esc(x.n) + '</span><em>' + ago(x.at) + '</em></li>'; }).join('') + '</ul>';
    } else h += '<p class="mgx-line mgx-none">ยังไม่มีสถิติ เล่นสักรอบแล้วผลจะมาแสดงตรงนี้</p>';
    h += '<div class="mgx-ctl"><button type="button" data-a="snd" aria-pressed="' + !!db.pref.snd + '">เสียง ' + (db.pref.snd ? 'เปิด' : 'ปิด') + '</button>' +
      '<button type="button" data-a="vib" aria-pressed="' + !!db.pref.vib + '">สั่น ' + (db.pref.vib ? 'เปิด' : 'ปิด') + '</button>' +
      (s.n ? '<button type="button" class="clr" data-a="clr">ล้างสถิติ</button>' : '') + '</div>';
    st.innerHTML = h;
  }
  st.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button[data-a]') : null; if (!b) return;
    var a = b.dataset.a;
    if (a === 'snd' || a === 'vib') { db.pref[a] = !db.pref[a]; save(db); if (a === 'snd' && db.pref.snd) beep(1); if (a === 'vib' && db.pref.vib) buzz(1); }
    else if (a === 'clr') { if (!confirm('ล้างสถิติของ' + NAMES[G] + 'ในเครื่องนี้?')) return; db[G] = { n: 0, t: [0, 0, 0, 0], log: [] }; save(db); }
    renderStats();
  });
  renderStats();

  /* ---------- สลับไปเล่นเกมอื่น ---------- */
  var sw = document.createElement('nav'); sw.className = 'mgx-sw'; sw.setAttribute('aria-label', 'เล่นเกมอื่น');
  sw.innerHTML = '<h3>เล่นเกมอื่น</h3><div>' + ORDER.filter(function (g) { return g !== G; }).map(function (g) {
    return '<a href="minigame-' + g + '.html" data-g="' + g + '">' + NAMES[g] + '</a>';
  }).join('') + '</div>';
  wrap.appendChild(sw);
  fetch('/api/public/minigames', { cache: 'no-store', credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) { if (!j || !j.games) return; [].forEach.call(sw.querySelectorAll('a'), function (a) { a.hidden = j.games[a.dataset.g] === false; }); })
    .catch(function () { });
})();
