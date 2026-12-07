// leaderboard.js — ดึงข้อมูลจริงจาก GET /api/public/top-spenders?period=month|all (ข้อมูลตัวอย่างด้านล่างใช้เฉพาะตอนเปิด ?demo=1)
// avatar: ใส่ path รูป เช่น 'assets/avatars/nac.png' ถ้าเป็น null จะแสดงตัวอักษรแรกแทน
var LEADERBOARD = [
  { rank:1,  name:'NAC***', amount:10000000, count:15, joined:'20/06/2026', avatar:null },
  { rank:2,  name:'cry***', amount:5989000,  count:8,  joined:'17/06/2026', avatar:null },
  { rank:3,  name:'yun***', amount:5675470,  count:4,  joined:'29/09/2026', avatar:null },
  { rank:4,  name:'kha***', amount:3185270,  count:8,  joined:'13/09/2026', avatar:null },
  { rank:5,  name:'MAF***', amount:2482540,  count:4,  joined:'12/08/2026', avatar:null },
  { rank:6,  name:'pht***', amount:2182000,  count:2,  joined:'21/09/2026', avatar:null },
  { rank:7,  name:'CRA***', amount:1599630,  count:2,  joined:'13/09/2026', avatar:null },
  { rank:8,  name:'Ray***', amount:1358620,  count:3,  joined:'04/10/2026', avatar:null },
  { rank:9,  name:'POO***', amount:1165000,  count:2,  joined:'30/09/2026', avatar:null },
  { rank:10, name:'KIL***', amount:1115610,  count:2,  joined:'01/10/2026', avatar:null }
];

(function () {
  'use strict';

  /* ===================================================================
     หน้าจัดอันดับ "สด": โพล /api/public/top-spenders เป็นระยะ (เฉพาะตอนแท็บเปิดอยู่)
     - แท็บ ประจำเดือนนี้ (month) / ตลอดการ (all) → ส่ง ?period= ไปที่ API
     - อันดับเปลี่ยน → การ์ดสลับตำแหน่งแบบเลื่อน (FLIP), ตัวเลขเงินวิ่งไปค่าใหม่, คนใหม่เด้งเข้า, คนที่อันดับขึ้นมี ▲
     - ไม่โพลซ้อนกัน, ทิ้งผลลัพธ์เก่าที่มาช้ากว่า/ของแท็บเก่า, เน็ตหลุดแล้วคงข้อมูลเดิม + ลองใหม่เอง (backoff)
     =================================================================== */
  var POLL_MS = 8000, MAX_BACKOFF_MS = 30000, INTRO_MS = 1500, FETCH_TIMEOUT_MS = 8000;
  var MONTHS = ['ມັງກອນ','ກຸມພາ','ມີນາ','ເມສາ','ພຶດສະພາ','ມິຖຸນາ','ກໍລະກົດ','ສິງຫາ','ກັນຍາ','ຕຸລາ','ພະຈິກ','ທັນວາ'];
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var demo = /[?&]demo=1/.test(location.search);
  var PERIOD = /[?&]period=all/.test(location.search) ? 'all' : 'month';

  function cacheKey(){ return 'lb:top:v2:' + PERIOD; }
  // เก็บอันดับล่าสุดไว้ในเครื่อง → เปิดหน้าครั้งต่อไปเห็นอันดับทันที (ไม่ต้องรอเน็ต) แล้วค่อยอัปเดตเป็นข้อมูลสด
  function loadCache(){
    try {
      var c = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
      if (c && Array.isArray(c.items) && c.items.length && Date.now() - c.t < 24 * 3600 * 1000) {
        // อันดับประจำเดือน: ถ้าแคชเป็นของเดือนก่อน ห้ามโชว์
        if (PERIOD === 'month' && c.m !== monthKey()) return null;
        return c.items;
      }
    } catch (e) {}
    return null;
  }
  function saveCache(items){
    try { localStorage.setItem(cacheKey(), JSON.stringify({ t: Date.now(), m: monthKey(), items: items })); } catch (e) {}
  }
  function laoNow(){ return new Date(Date.now() + 7 * 3600 * 1000); }
  function monthKey(){ var d = laoNow(); return d.getUTCFullYear() + '-' + (d.getUTCMonth() + 1); }

  var S = { version: null, items: null, seq: 0, applied: 0, gen: 0, busy: false, timer: null, fails: 0, introDone: false, introTimer: null, pending: null, ctrl: null };

  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function money(n){ return Number(n || 0).toLocaleString('de-DE', { maximumFractionDigits:0 }) + ' ₭'; }
  function keyOf(u){ return u.key || (u.name + '|' + u.joined); }
  function timesText(u){ return u.count > 0 ? 'ເຕີມ ' + u.count + ' ຄັ້ງ' : ''; }
  function icon(id){ return '<svg viewBox="0 0 24 24"><use href="#' + id + '"/></svg>'; }

  function avatarInner(u){
    return u.avatar
      ? '<img src="' + esc(u.avatar) + '" alt="" loading="lazy" referrerpolicy="no-referrer"/>'
      : '<b>' + esc(u.name.charAt(0).toUpperCase()) + '</b>';
  }

  // การ์ดโพเดียม (อันดับ 1-3)
  function podCard(u){
    var r = u.rank;
    return '<article class="lb-card pc r' + r + '" data-key="' + esc(keyOf(u)) + '">' +
      '<div class="fr">' + (r === 1 ? '<span class="crown">' + icon('i-crown') + '</span>' : '') +
        '<div class="avatar">' + avatarInner(u) + '</div><b class="bd">' + r + '</b></div>' +
      '<div class="nm">' + esc(u.name) + '</div>' +
      '<div class="hd">@' + esc(u.name) + '</div><i class="ln"></i>' +
      '<div class="tm">' + timesText(u) + '</div>' +
      '<div class="am amt">' + money(u.amount) + '</div>' +
      '<div class="bt">' + icon(r === 1 ? 'i-crown' : 'i-medal') + 'ອັນດັບ ' + r + '</div></article>';
  }

  // แถวตาราง (อันดับ 4-10)
  function rowCard(u){
    var t = timesText(u);
    return '<div class="lb-card rw r' + u.rank + '" data-key="' + esc(keyOf(u)) + '">' +
      '<span class="ch">#' + u.rank + '</span>' +
      '<div class="av avatar">' + avatarInner(u) + '</div>' +
      '<div class="tx"><b>' + esc(u.name) + '</b><span>@' + esc(u.name) + (t ? '<i>•</i>' + t : '') + '</span></div>' +
      '<em class="amt">' + money(u.amount) + '</em></div>';
  }

  function render(list){
    var top = list.filter(function(u){ return u.rank <= 3; });
    var by = {}; top.forEach(function(u){ by[u.rank] = u; });
    // โพเดียมเรียง 2 - 1 - 3
    document.getElementById('top3').innerHTML = [2, 1, 3].filter(function(r){ return by[r]; }).map(function(r){ return podCard(by[r]); }).join('');
    var rest = list.filter(function(u){ return u.rank > 3; });
    var box = document.getElementById('rest');
    if (rest.length) {
      box.innerHTML = '<div class="th"><span>ອັນດັບ 4 - 10</span><span>ຍອດເຕີມເງິນລວມ</span></div>' + rest.map(rowCard).join('');
      box.hidden = false;
    } else { box.innerHTML = ''; box.hidden = true; }
    // รูปโหลดไม่ได้ -> กลับไปใช้ตัวอักษรแรกของชื่อ
    document.querySelectorAll('.avatar img').forEach(function(img){
      img.addEventListener('error', function(){
        var card = img.closest('.lb-card'), nm = card && card.querySelector('.nm, .tx b');
        var b = document.createElement('b');
        b.textContent = (nm ? nm.textContent : '?').charAt(0).toUpperCase();
        img.replaceWith(b);
      });
    });
  }

  // ตัวเลขเงินในโพเดียมยาวเกินช่อง: ลดขนาดตัวอักษรอัตโนมัติให้อยู่ในกรอบการ์ด (ไม่ล้นออก)
  function fitAmounts(){
    document.querySelectorAll('.pc .amt').forEach(function(amt){
      var u = amt.dataset.final; if (u) amt.textContent = u;
      amt.style.fontSize = '';
      var size = parseFloat(getComputedStyle(amt).fontSize);
      while (amt.scrollWidth > amt.clientWidth + 0.5 && size > 9) { size -= 0.5; amt.style.fontSize = size + 'px'; }
    });
  }
  window.fitAmounts = fitAmounts;
  window.addEventListener('resize', fitAmounts);

  function countAmount(el, from, to, delay, onDone){
    var dur = 900, t0 = performance.now() + (delay || 0);
    (function tick(now){
      var p = Math.max(0, Math.min(1, (now - t0) / dur));
      el.textContent = money(from + (to - from) * (1 - Math.pow(1 - p, 4)));
      if (p < 1) requestAnimationFrame(tick); else { el.textContent = money(to); if (onDone) onDone(); }
    })(performance.now());
  }

  function byKey(list){ var m = {}; list.forEach(function(u){ m[keyOf(u)] = u; }); return m; }

  /* ---------- ฉากเปิดหน้า (ครั้งแรก/ตอนสลับแท็บ) ---------- */
  function intro(list){
    var map = byKey(list);
    document.querySelectorAll('.lb-card').forEach(function(el){
      var u = map[el.dataset.key]; if (!u) return;
      var d = u.rank === 1 ? 0 : u.rank === 2 ? 140 : u.rank === 3 ? 260 : 380 + (u.rank - 4) * 70;
      el.style.setProperty('--d', d);
      var amt = el.querySelector('.amt');
      if (reduce || !amt) return;
      amt.dataset.final = money(u.amount);
      amt.textContent = money(0);
      countAmount(amt, 0, u.amount, 250 + d, function(){ delete amt.dataset.final; });
    });
    // หลังฉากเปิดจบ: ปิดอนิเมชันเข้าฉากของการ์ด (กันเล่นซ้ำเวลาอัปเดตสด) แล้วรับอัปเดตที่รออยู่
    clearTimeout(S.introTimer);
    S.introTimer = setTimeout(function(){
      S.introDone = true;
      document.body.classList.add('lb-live');
      if (S.pending) { var p = S.pending; S.pending = null; applyUpdate(p); }
    }, INTRO_MS + (list.length * 70));
  }

  /* ---------- อัปเดตสด: FLIP + เอฟเฟกต์ ---------- */
  function snapshot(){
    var m = {};
    document.querySelectorAll('.lb-card').forEach(function(el){
      var r = el.getBoundingClientRect();
      m[el.dataset.key] = { top: r.top, left: r.left };
    });
    return m;
  }

  function applyUpdate(list){
    var prev = S.items || [];
    var prevByKey = byKey(prev);
    var before = snapshot();

    render(list);
    S.items = list;
    var cur = byKey(list);
    // ใส่ค่าสุดท้ายไว้ก่อน แล้ว fit ให้ขนาดตัวอักษรพอดีกับ "ตัวเลขใหม่" (กันล้นกรอบ)
    document.querySelectorAll('.lb-card .amt').forEach(function(a){ a.dataset.final = a.textContent; });
    fitAmounts();

    document.querySelectorAll('.lb-card').forEach(function(el){
      var k = el.dataset.key, u = cur[k]; if (!u) return;
      var old = prevByKey[k], amt = el.querySelector('.amt');
      var final = money(u.amount);
      if (!old) {
        // คนใหม่เข้าติดอันดับ
        if (!reduce && el.animate) {
          el.animate(
            [{ opacity: 0, transform: 'translateX(60px) scale(.92)' }, { opacity: 1, transform: 'none' }],
            { duration: 700, easing: 'cubic-bezier(.2,.9,.25,1)' });
          el.classList.add('lb-new');
          setTimeout(function(){ el.classList.remove('lb-new'); }, 2600);
        }
        delete amt.dataset.final;
        return;
      }
      // สลับตำแหน่ง (FLIP): เลื่อนจากที่เดิมมาที่ใหม่
      var b = before[k];
      if (b && !reduce && el.animate) {
        var r = el.getBoundingClientRect();
        var dy = b.top - r.top, dx = b.left - r.left;
        if (Math.abs(dy) > 2 || Math.abs(dx) > 2) {
          el.style.zIndex = '5';
          var anim = el.animate(
            [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }],
            { duration: 750, easing: 'cubic-bezier(.2,.9,.25,1)' });
          anim.onfinish = anim.oncancel = function(){ el.style.zIndex = ''; };
        }
      }
      // อันดับขึ้น → ลูกศร ▲
      if (u.rank < old.rank) {
        var chip = document.createElement('i');
        chip.className = 'lb-up';
        chip.textContent = '▲ ' + (old.rank - u.rank);
        el.appendChild(chip);
        setTimeout(function(){ chip.remove(); }, 4200);
      }
      // ยอดเปลี่ยน → ตัวเลขวิ่งไปค่าใหม่ + การ์ดเรืองแสงชั่วครู่
      if (old.amount !== u.amount) {
        if (!reduce) {
          countAmount(amt, old.amount, u.amount, 150, function(){ delete amt.dataset.final; });
          el.classList.add('lb-bump');
          setTimeout(function(){ el.classList.remove('lb-bump'); }, 2000);
        } else { amt.textContent = final; delete amt.dataset.final; }
      } else {
        amt.textContent = final;
        delete amt.dataset.final;
      }
    });
  }

  function sameData(a, b){
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (keyOf(a[i]) !== keyOf(b[i]) || a[i].amount !== b[i].amount || a[i].count !== b[i].count || a[i].avatar !== b[i].avatar || a[i].name !== b[i].name) return false;
    }
    return true;
  }

  function setLive(on){
    var el = document.getElementById('lbLive');
    if (el) el.classList.toggle('off', !on);
  }

  function showMessage(text){
    document.getElementById('top3').innerHTML = '<p class="lb-empty">' + esc(text) + '</p>';
    var box = document.getElementById('rest'); box.innerHTML = ''; box.hidden = true;
  }

  function emptyText(){ return PERIOD === 'month' ? 'ເດືອນນີ້ຍັງບໍ່ມີຜູ້ເຕີມເງິນ' : 'ຍັງບໍ່ມີຂໍ້ມູນອັນດັບ'; }

  function onData(list, version, seq){
    if (seq < S.applied) return;           // ผลลัพธ์เก่าที่มาช้ากว่าคำขอใหม่ → ทิ้ง
    S.applied = seq;
    S.version = version || S.version;
    if (seq > 0 && list.length) saveCache(list);
    if (!list.length) {
      S.items = []; showMessage(emptyText());
      return;
    }
    if (!S.items || !S.items.length) {     // ครั้งแรก (หรือเพิ่งมีข้อมูลหลังว่าง)
      var first = !S.introDone && !document.querySelector('.lb-card');
      S.items = list;
      render(list);
      if (first) { document.querySelectorAll('.lb-card .amt').forEach(function(a){ a.dataset.final = a.textContent; }); fitAmounts(); intro(list); }
      else { fitAmounts(); S.introDone = true; document.body.classList.add('lb-live'); }
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function(){ if (!S.pending) fitAmounts(); });
      return;
    }
    if (sameData(S.items, list)) return;
    if (!S.introDone) { S.pending = list; return; }   // รอฉากเปิดหน้าจบก่อน แล้วค่อยใส่ข้อมูลล่าสุด
    applyUpdate(list);
  }

  function schedule(ms){
    clearTimeout(S.timer);
    S.timer = setTimeout(poll, ms);
  }

  function poll(){
    if (demo) return;
    if (document.hidden) return;           // แท็บซ่อนอยู่ → หยุดโพล (กลับมาแล้วเริ่มใหม่ทันทีใน visibilitychange)
    if (S.busy) return;
    S.busy = true;
    var seq = ++S.seq, gen = S.gen, period = PERIOD;
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    S.ctrl = ctrl;
    var timeout = setTimeout(function(){ if (ctrl) ctrl.abort(); }, FETCH_TIMEOUT_MS);
    var url = '/api/public/top-spenders?period=' + period + (S.version ? '&v=' + encodeURIComponent(S.version) : '');
    fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
      .then(function(r){ if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function(d){
        if (gen !== S.gen) return;         // ผู้ใช้สลับแท็บไปแล้ว → ทิ้งผลของแท็บเก่า
        S.fails = 0; setLive(true);
        if (d && d.unchanged) { S.applied = Math.max(S.applied, seq); return; }
        onData((d && d.items) || [], d && d.version, seq);
      })
      .catch(function(){
        if (gen !== S.gen) return;
        S.fails++; setLive(false);
        // ยังไม่เคยได้ข้อมูลเลย → แจ้งผู้ใช้ ; ถ้ามีข้อมูลแล้ว → คงข้อมูลเดิมไว้เงียบ ๆ
        if (!S.items) showMessage('ໂຫຼດຂໍ້ມູນອັນດັບບໍ່ສຳເລັດ ລອງໃໝ່ອີກຄັ້ງ');
      })
      .then(function(){
        clearTimeout(timeout);
        if (gen !== S.gen) return;         // คำขอของแท็บเก่า: อย่ายุ่งกับสถานะของคำขอใหม่
        S.busy = false;
        if (!document.hidden) {
          // ยังไม่มีข้อมูลขึ้นจอเลย → ลองใหม่เร็วๆ (2.5 วิ, 5 วิ, ...) ; มีข้อมูลแล้ว → โพลปกติ/ถอยหลังเมื่อเน็ตมีปัญหา
          var wait = (S.items && S.items.length)
            ? Math.min(POLL_MS * Math.pow(2, Math.min(S.fails, 4)), MAX_BACKOFF_MS)
            : Math.min(2500 * Math.max(S.fails, 1), 8000);
          schedule(wait);
        }
      });
  }

  // เริ่มโพลใหม่ทันที (สลับแท็บ / กดรีเฟรช): ยกเลิกคำขอค้าง, ทิ้งผลของรุ่นเก่า
  function restartPoll(){
    clearTimeout(S.timer);
    if (S.ctrl) { try { S.ctrl.abort(); } catch (e) {} }
    S.gen++; S.busy = false;
    poll();
  }

  document.addEventListener('visibilitychange', function(){
    if (document.hidden) { clearTimeout(S.timer); }
    else { clearTimeout(S.timer); poll(); }
  });
  window.addEventListener('online', function(){ clearTimeout(S.timer); poll(); });
  window.addEventListener('pageshow', function(e){ if (e.persisted) { clearTimeout(S.timer); poll(); } });

  /* ---------- หัวข้อรอง + แท็บ ---------- */
  function updateSub(){
    var el = document.getElementById('lbSub'); if (!el) return;
    if (PERIOD === 'month') { var d = laoNow(); el.textContent = 'ຈັດອັນດັບ 10 ຜູ້ເຕີມເງິນສູງສຸດປະຈຳເດືອນ ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
    else el.textContent = 'ຈັດອັນດັບ 10 ຜູ້ເຕີມເງິນສູງສຸດຕະຫຼອດການ';
  }

  function resetView(){
    clearTimeout(S.introTimer);
    S.items = null; S.version = null; S.pending = null; S.applied = 0; S.fails = 0; S.introDone = false;
    document.body.classList.remove('lb-live');
    document.getElementById('top3').innerHTML = '';
    var box = document.getElementById('rest'); box.innerHTML = ''; box.hidden = true;
  }

  function startData(){
    if (demo) {
      var list = LEADERBOARD.map(function(u, i){ return Object.assign({ key: 'demo' + i }, u); });
      onData(list, 'demo', 1);
      return;
    }
    var cached = loadCache();
    if (cached) onData(cached, null, 0);   // แสดงอันดับที่จำไว้ทันที (seq 0 = ไม่ทับข้อมูลสดที่มาทีหลัง)
    restartPoll();
  }

  function setPeriod(p){
    if (p === PERIOD) return;
    PERIOD = p;
    document.querySelectorAll('.lb-seg button').forEach(function(b){
      var on = b.dataset.p === p;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    updateSub(); resetView(); startData();
  }

  document.querySelectorAll('.lb-seg button').forEach(function(b){
    b.addEventListener('click', function(){ setPeriod(b.dataset.p); });
  });
  var rf = document.getElementById('lbRefresh');
  if (rf) rf.addEventListener('click', function(){
    rf.classList.remove('spin'); void rf.offsetWidth; rf.classList.add('spin');
    if (!demo) { S.version = null; restartPoll(); }
  });

  // แท็บเริ่มต้นตาม ?period=all (ถ้ามี)
  document.querySelectorAll('.lb-seg button').forEach(function(b){
    var on = b.dataset.p === PERIOD; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  updateSub();
  startData();

  // โหมดทดลอง: ?demo=1 → จำลองการแซงอันดับทุก 5 วินาที เพื่อดูอนิเมชัน
  if (demo) {
    setInterval(function(){
      if (!S.introDone || !S.items || S.items.length < 2) return;
      var l = S.items.map(function(u){ return Object.assign({}, u); });
      var i = 1 + Math.floor(Math.random() * (l.length - 1));
      l[i].amount += Math.floor(Math.random() * 900000) + 200000; l[i].count = (l[i].count || 0) + 1;
      l.sort(function(a, b){ return b.amount - a.amount; }).forEach(function(u, k){ u.rank = k + 1; });
      applyUpdate(l);
    }, 5000);
  }

  // ຊື່ຮ້ານ/ໂລໂກ້ ໃນ header + footer (ຄືກັນກັບໜ້າອື່ນ)
  if (window.StorefrontData) {
    window.StorefrontData.fetchData()
      .then(function(data){ window.StorefrontData.applyStoreBranding(data.store); })
      .catch(function(err){ console.error('leaderboard.js: applyStoreBranding failed', err); });
  }
})();
