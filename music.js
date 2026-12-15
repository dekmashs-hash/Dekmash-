/* music.js — เพลงพื้นหลังของเว็บ (ฝั่งลูกค้า)
   ใส่ทุกหน้าที่อยากให้มีเพลงด้วยบรรทัดเดียวก่อน </body>:  <script src="music.js?v=1" defer></script>
   - อ่านรายการเพลง + ตั้งค่า จาก GET /api/public/music (Worker อ่านจาก Supabase: music_tracks / music_settings)
   - เพลงเล่นผ่าน YouTube IFrame API (ไม่มีไฟล์เสียง) โหลดตัวเล่นก็ต่อเมื่อลูกค้ากดเล่นเท่านั้น
   - เล่นต่อข้ามหน้าได้ (จำเพลง/ตำแหน่งใน sessionStorage) · ค่าที่ลูกค้าปรับจำใน localStorage (ถ้าแอดมินเปิด "จำค่า")
   - ลดเสียงเพลงอัตโนมัติเมื่อ sfx.js เล่นเสียงแจ้งเตือน */
(function () {
  'use strict';
  if (window.__dkMusic) return;
  window.__dkMusic = 1;

  var file = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
  if (/^(admin|shop-|login|signup|maintenance)/.test(file)) return; // ไม่เล่นในห้องแอดมิน/หน้าล็อกอิน

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fmt = function (s) { if (!isFinite(s) || s < 0) s = 0; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ic = function (n, c) { return '<svg class="i ' + (c || '') + '" aria-hidden="true"><use href="#dkm-i-' + n + '"/></svg>'; };

  var RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  var snap = function (v) { return RATES.reduce(function (a, b) { return Math.abs(b - v) < Math.abs(a - v) ? b : a; }); };
  var DEF = { enabled: true, autoplay: true, vol: 70, speed: 1, mode: 'all', shuffle: false, fadeIn: 2, fadeOut: 2, duck: true, pages: 'all', remember: true,
    perm: { show: true, vol: true, speed: true, skip: true, timer: true } };
  var S, P, T = [], cur = null, loadedId = null, pendingPos = 0;

  /* ---------- ที่เก็บค่า ---------- */
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ssGet(k) { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function savePrefs() { if (S && S.remember) lsSet('dkm_prefs', { vol: P.vol, muted: P.muted, speed: P.speed, mode: P.mode, shuffle: P.shuffle }); }

  function pageAllowed(pages) {
    if (pages === 'home') return file === '' || file === 'index' || file === 'index-trial';
    if (pages === 'nopay') return !/^(topup|shop-topup)/.test(file);
    return true;
  }

  // ===== เล่นต่อข้ามหน้าให้ไม่สะดุด: ลดเวลา "ช่องว่าง" ตอนเปลี่ยนหน้าให้เหลือน้อยที่สุด =====
  var resumeSt = ssGet('dkm_st');
  var resuming = !!(resumeSt && resumeSt.playing && Date.now() - resumeSt.ts < 30 * 60000);
  if (resuming) {
    try {
      ['preconnect', 'dns-prefetch'].forEach(function (rel) {
        var l = document.createElement('link'); l.rel = rel; l.href = 'https://www.youtube.com'; document.head.appendChild(l);
      });
      window.__dkmYtScript = true;
      var ys = document.createElement('script'); ys.src = 'https://www.youtube.com/iframe_api'; ys.async = true;
      document.head.appendChild(ys);
    } catch (e) {}
  }
  var inited = false;
  function initOnce(j) { if (inited) return; inited = true; init(j); }
  var cachedApi = ssGet('dkm_api');
  // ใช้ข้อมูลที่จำไว้ ไม่ต้องรอ API (เลื่อนไปหลังสคริปต์ทั้งไฟล์ประกาศตัวแปรครบ)
  if (resuming && cachedApi) Promise.resolve().then(function () { initOnce(cachedApi); });
  fetch('/api/public/music', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) { if (j) { ssSet('dkm_api', j); initOnce(j); } })
    .catch(function () {});

  function init(j) {
    var c = j.settings || {};
    S = JSON.parse(JSON.stringify(DEF));
    Object.keys(c).forEach(function (k) { if (k !== 'perm' && c[k] !== undefined && c[k] !== null) S[k] = c[k]; });
    if (c.perm && typeof c.perm === 'object') Object.keys(S.perm).forEach(function (k) { if (typeof c.perm[k] === 'boolean') S.perm[k] = c.perm[k]; });
    S.speed = snap(+S.speed || 1);
    T = (j.tracks || []).map(function (t) {
      return { id: +t.id, vid: String(t.vid), title: t.title || '', artist: t.artist || '', start: +t.start_sec || 0, end: +t.end_sec || 0, dur: +t.dur || 0 };
    }).filter(function (t) { return /^[\w-]{11}$/.test(t.vid); });
    if (!S.enabled || !T.length || !S.perm.show || !pageAllowed(S.pages)) return;

    P = { vol: clamp(+S.vol, 0, 100), muted: false, speed: S.speed, mode: S.mode, shuffle: !!S.shuffle, timerMin: 0 };
    if (S.remember) {
      var sv = lsGet('dkm_prefs');
      if (sv) {
        if (typeof sv.vol === 'number') P.vol = clamp(sv.vol, 0, 100);
        P.muted = !!sv.muted;
        if (typeof sv.speed === 'number') P.speed = snap(sv.speed);
        if (/^(all|one|off)$/.test(sv.mode)) P.mode = sv.mode;
        P.shuffle = !!sv.shuffle;
      }
    }
    if (!S.perm.vol) { P.vol = clamp(+S.vol, 0, 100); P.muted = false; }
    if (!S.perm.speed) P.speed = S.speed;
    if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
  }

  /* ---------- DOM ---------- */
  var root, mp, sheet, shade, seek, wrap, vidBox, seeking = false;
  function build() {
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'music.css?v=3'; document.head.appendChild(l);
    root = document.createElement('div'); root.id = 'dkm';
    root.innerHTML =
      '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
      '<symbol id="dkm-i-play" viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/></symbol>' +
      '<symbol id="dkm-i-pause" viewBox="0 0 24 24"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" fill="currentColor" stroke="none"/></symbol>' +
      '<symbol id="dkm-i-next" viewBox="0 0 24 24"><path d="M5 5.5v13l10-6.5z" fill="currentColor" stroke="none"/><rect x="16.5" y="5" width="2.6" height="14" rx="1.1" fill="currentColor" stroke="none"/></symbol>' +
      '<symbol id="dkm-i-prev" viewBox="0 0 24 24"><path d="M19 5.5v13L9 12z" fill="currentColor" stroke="none"/><rect x="4.9" y="5" width="2.6" height="14" rx="1.1" fill="currentColor" stroke="none"/></symbol>' +
      '<symbol id="dkm-i-shuffle" viewBox="0 0 24 24"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></symbol>' +
      '<symbol id="dkm-i-repeat" viewBox="0 0 24 24"><path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></symbol>' +
      '<symbol id="dkm-i-repeat1" viewBox="0 0 24 24"><path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/><path d="M11 10.5 12.5 9.5v5"/></symbol>' +
      '<symbol id="dkm-i-vol" viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.6 5.4a9 9 0 0 1 0 13.2"/></symbol>' +
      '<symbol id="dkm-i-mute" viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></symbol>' +
      '<symbol id="dkm-i-down" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></symbol>' +
      '<symbol id="dkm-i-x" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></symbol>' +
      '<symbol id="dkm-i-music" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></symbol>' +
      '<symbol id="dkm-i-lock" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></symbol>' +
      '<symbol id="dkm-i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>' +
      '<symbol id="dkm-i-gauge" viewBox="0 0 24 24"><path d="M12 14l4-5"/><path d="M3.5 17a9 9 0 1 1 17 0"/></symbol>' +
      '</defs></svg>' +
      '<div class="dkm-mp" id="dkmMp">' +
        '<button class="dkm-disc dkm-fab" id="dkmFab" type="button" aria-label="ເປີດເຄື່ອງຫຼິ້ນເພງ">' + '<span class="dkm-cv"></span><span class="dkm-eq" aria-hidden="true"><i></i><i></i><i></i></span>' + '</button>' +
        '<div class="dkm-bar">' +
          '<span class="dkm-disc" id="dkmDisc">' + '<span class="dkm-cv"></span><span class="dkm-eq" aria-hidden="true"><i></i><i></i><i></i></span>' + '</span>' +
          '<button class="dkm-mt" id="dkmOpen" type="button" aria-label="ເປີດເຄື່ອງຫຼິ້ນເຕັມ"><b id="dkmTitle">—</b><span id="dkmArtist"></span></button>' +
          '<button class="dkm-cb pp" id="dkmPlay" type="button" aria-label="ຫຼິ້ນ / ຢຸດ">' + ic('play') + '</button>' +
          '<button class="dkm-cb" id="dkmNext" type="button" aria-label="ເພງຖັດໄປ">' + ic('next') + '</button>' +
          '<button class="dkm-cb" id="dkmMin" type="button" aria-label="ຫຍໍ້ເຄື່ອງຫຼິ້ນ">' + ic('x') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="dkm-hint" id="dkmHint" hidden>' + ic('music', 'sm') + 'ແຕະໜ້າຈໍເພື່ອເປີດສຽງເພງ</div>' +
      '<div class="dkm-shade" id="dkmShade"></div>' +
      '<div class="dkm-sheet" id="dkmSheet" role="dialog" aria-label="ເຄື່ອງຫຼິ້ນເພງ" aria-hidden="true">' +
        '<div class="dkm-grab"></div>' +
        '<div class="dkm-hd"><b>ເຄື່ອງຫຼິ້ນເພງ</b><button class="dkm-ib" id="dkmClose" type="button" aria-label="ປິດ">' + ic('down') + '</button></div>' +
        '<div class="dkm-np"><div class="dkm-vid" id="dkmVid"></div><div class="t"><b id="dkmNpT">—</b><span id="dkmNpA"></span><em class="p" id="dkmNpS">ຢຸດຊົ່ວຄາວ</em></div></div>' +
        '<div class="dkm-seg" id="dkmSeg" role="tablist"><button type="button" role="tab" data-pane="ctl" aria-selected="true">ຄວບຄຸມ</button><button type="button" role="tab" data-pane="tm" aria-selected="false" id="dkmSegTm">ຕັ້ງເວລາ</button><button type="button" role="tab" data-pane="list" aria-selected="false">ລາຍການ</button></div>' +
        '<div class="dkm-panes">' +
          '<div data-pane="ctl">' +
            '<div class="dkm-seekrow"><span id="dkmTcur">0:00</span><input type="range" id="dkmSeek" min="0" max="1000" value="0" aria-label="ເວລາເພງ"><span id="dkmTdur">0:00</span></div>' +
            '<div class="dkm-tr">' +
              '<button class="tg" id="dkmShuf" type="button" aria-pressed="false" aria-label="ສຸ່ມ">' + ic('shuffle') + '</button>' +
              '<button id="dkmPrev" type="button" aria-label="ເພງກ່ອນໜ້າ">' + ic('prev', 'lg') + '</button>' +
              '<button class="pp" id="dkmBPlay" type="button" aria-label="ຫຼິ້ນ / ຢຸດ">' + ic('play') + '</button>' +
              '<button id="dkmBNext" type="button" aria-label="ເພງຖັດໄປ">' + ic('next', 'lg') + '</button>' +
              '<button class="tg" id="dkmLoop" type="button" aria-pressed="false" aria-label="ວົນຊ້ຳ">' + ic('repeat') + '</button>' +
            '</div>' +
            '<div class="dkm-blk" id="dkmBlkVol"><div class="bh"><b>' + ic('vol', 'sm') + 'ຄວາມດັງ</b><span class="num" id="dkmVolV"></span></div>' +
              '<div class="pbody sl"><button id="dkmMute" type="button" aria-pressed="false" aria-label="ປິດສຽງ">' + ic('vol') + '</button><input type="range" id="dkmVol" min="0" max="100" step="1" aria-label="ຄວາມດັງ"></div>' +
              '<div class="dkm-plock">' + ic('lock', 'sm') + 'ຄວາມດັງ · ແອດມິນລັອກໄວ້</div></div>' +
            '<div class="dkm-blk" id="dkmBlkSpeed"><div class="bh"><b>' + ic('gauge', 'sm') + 'ຄວາມໄວເພງ</b><span class="num" id="dkmSpeedV"></span></div>' +
              '<div class="pbody"><div class="dkm-chips n" id="dkmSpeedChips"></div><div class="dkm-note">ປັບໄດ້ສະເພາະຂັ້ນທີ່ YouTube ກຳນົດ (0.25× – 2×)</div></div>' +
              '<div class="dkm-plock">' + ic('lock', 'sm') + 'ຄວາມໄວເພງ · ແອດມິນລັອກໄວ້</div></div>' +
          '</div>' +
          '<div data-pane="tm" hidden>' +
            '<div class="dkm-blk" id="dkmBlkTimer" style="border-top:0;padding-top:0"><div class="bh"><b>' + ic('clock', 'sm') + 'ຕັ້ງເວລາປິດເພງ</b></div>' +
              '<div class="pbody"><div class="dkm-chips" id="dkmTimerChips"><button type="button" data-m="0" aria-pressed="true">ປິດ</button><button type="button" data-m="15" aria-pressed="false">15 ນາທີ</button><button type="button" data-m="30" aria-pressed="false">30 ນາທີ</button><button type="button" data-m="60" aria-pressed="false">60 ນາທີ</button></div><div class="dkm-timer-left" id="dkmTimerLeft"></div></div>' +
              '<div class="dkm-plock">' + ic('lock', 'sm') + 'ຕັ້ງເວລາປິດ · ແອດມິນລັອກໄວ້</div></div>' +
          '</div>' +
          '<div data-pane="list" hidden><div id="dkmList"></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="dkm-toast" id="dkmToast" role="status" aria-live="polite"></div>' +
      '<div class="dkm-yt" id="dkmYt" aria-hidden="true"><div id="dkmYtp"></div></div>';
    document.body.appendChild(root);
    mp = $('#dkmMp'); sheet = $('#dkmSheet'); shade = $('#dkmShade'); seek = $('#dkmSeek'); wrap = $('#dkmYt'); vidBox = $('#dkmVid');
    wire();
    $('#dkmSpeedChips').innerHTML = RATES.map(function (v) { return '<button type="button" data-v="' + v + '" aria-pressed="false">' + v + '×</button>'; }).join('');
    if (lsGet('dkm_min')) mp.classList.add('min');
    renderList(); syncCust();
    startup();
    // โหลดตัวเล่น YouTube ไว้ล่วงหน้า (เงียบๆ) — มือถือ/Safari จะเล่นเสียงได้ก็ต่อเมื่อสั่งเล่นทันทีตอนแตะ ถ้ารอโหลดหลังแตะจะโดนบล็อก
    setTimeout(function () { ensureYT(true); }, 600);
  }

  /* ---------- toast ---------- */
  var toastT;
  function toast(m, k) { var el = $('#dkmToast'); el.textContent = m; el.className = 'dkm-toast on ' + (k || ''); clearTimeout(toastT); toastT = setTimeout(function () { el.className = 'dkm-toast'; }, 2600); }

  /* ---------- ช่วงเวลาของแต่ละเพลง ---------- */
  function segStart(t) { return t && t.start > 0 ? t.start : 0; }
  function segEndUI(t) { return t ? (t.end > 0 ? t.end : (t.dur || 0)) : 0; }
  function segLen(t) { var e = segEndUI(t), s = segStart(t); return e > s ? e - s : 0; }
  function queue() { return T.filter(function (t) { return !t.err; }); }

  /* ---------- YouTube engine (โหลดเมื่อลูกค้ากดเล่นครั้งแรกเท่านั้น) ---------- */
  var yt = null, ytReady = false, ytState = -1, ytLoading = false, queued = [];
  var autoMuted = false, readyAt = 0; // autoMuted = เริ่มเล่นแบบปิดเสียงไว้ก่อน (เบราว์เซอร์อนุญาตเสมอ) แล้วเปิดเสียงตอนแตะครั้งแรก
  var pausing = false, pauseT = 0, endFading = false, armed = false, needFadeIn = false, duckT = 0;
  function whenReady(fn) { if (ytReady) fn(); else { queued.push(fn); ensureYT(); } }
  function ensureYT(quiet) {
    if (ytLoading) return; ytLoading = true;
    var make = function () {
      if (yt) return;
      var host = document.getElementById('dkmYtp');
      if (!host) { ytLoading = false; return; }
      // สร้าง iframe เองเพื่อใส่ allow="autoplay" + referrerpolicy ก่อนที่จะโหลด (ใส่ทีหลังไม่มีผลกับ iframe ที่โหลดไปแล้ว → autoplay โดนบล็อก)
      var v0 = cur ? cur.vid : (T[0] ? T[0].vid : '');
      var q0 = 'enablejsapi=1&playsinline=1&controls=0&disablekb=1&fs=0&rel=0&iv_load_policy=3&modestbranding=1';
      if (/^https?:$/.test(location.protocol)) q0 += '&origin=' + encodeURIComponent(location.origin);
      var fr = document.createElement('iframe');
      fr.id = 'dkmYtp'; fr.title = 'music'; fr.width = 200; fr.height = 200; fr.setAttribute('frameborder', '0');
      fr.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
      fr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      fr.src = 'https://www.youtube.com/embed/' + v0 + '?' + q0;
      host.parentNode.replaceChild(fr, host);
      yt = new YT.Player(fr, { events: {
        onReady: function () { ytReady = true; readyAt = Date.now(); applyVolume(); var q = queued; queued = []; q.forEach(function (f) { f(); }); sync(); },
        onStateChange: onYtState, onError: onYtError } });
    };
    if (window.YT && window.YT.Player) { make(); return; }
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { if (typeof prev === 'function') try { prev(); } catch (e) {} make(); };
    if (window.__dkmYtScript) return;
    window.__dkmYtScript = true;
    var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = function () { ytLoading = false; if (!quiet) toast('ໂຫຼດ YouTube Player ບໍ່ໄດ້ ກວດອິນເຕີເນັດ', 'err'); };
    document.head.appendChild(s);
  }

  var FX = { fade: { v: 1, i: 0 }, duck: { v: 1, i: 0 } };
  function applyVolume() {
    if (!ytReady) return;
    var v = P.muted ? 0 : P.vol * FX.fade.v * FX.duck.v;
    try { yt.setVolume(Math.round(clamp(v, 0, 100))); } catch (e) {}
  }
  function rampFx(k, to, sec) {
    var f = FX[k]; clearInterval(f.i); var from = f.v, t0 = Date.now(), d = Math.max(.02, sec) * 1000;
    f.i = setInterval(function () { var r = Math.min(1, (Date.now() - t0) / d); f.v = from + (to - from) * r; applyVolume(); if (r >= 1) clearInterval(f.i); }, 40);
  }
  function setFx(k, v) { clearInterval(FX[k].i); FX[k].v = v; applyVolume(); }
  function applyRate() {
    if (!ytReady) return;
    var av = RATES; try { var a = yt.getAvailablePlaybackRates(); if (a && a.length) av = a; } catch (e) {}
    var r = av.reduce(function (x, y) { return Math.abs(y - P.speed) < Math.abs(x - P.speed) ? y : x; });
    try { yt.setPlaybackRate(r); } catch (e) {}
  }
  function isPlaying() { return (ytState === 1 || ytState === 3) && !pausing; }
  function curPos() { try { return ytReady && cur ? yt.getCurrentTime() : 0; } catch (e) { return 0; } }

  function load(t, play, pos, wallTs) {
    if (!t) return;
    if (play !== false) wantPlay = true;
    cur = t; loadedId = t.id; endFading = false; clearTimeout(pauseT); pausing = false; if (!autoMuted) armed = false;
    needFadeIn = play !== false && !wallTs; setFx('fade', needFadeIn && S.fadeIn > 0 ? 0 : 1);
    var from = pos > segStart(t) ? pos : segStart(t);
    var o = { videoId: t.vid, startSeconds: from }; if (t.end > 0) o.endSeconds = t.end;
    whenReady(function () {
      if (wallTs) { // เล่นต่อจากหน้าที่แล้ว: ชดเชยเวลาที่ผ่านไประหว่างโหลดหน้าใหม่ เพลงจะต่อจากจุดที่ควรจะอยู่พอดี
        var f2 = from + (Date.now() - wallTs) / 1000 * P.speed, eEnd = segEndUI(t);
        if (eEnd > 0 && f2 >= eEnd - 1) { if (queue().length > 1 || P.mode === 'one') { if (P.mode === 'one') { f2 = segStart(t); } else { go(1, true); return; } } else f2 = segStart(t); }
        o.startSeconds = f2;
      }
      if (autoMuted) { try { yt.mute(); } catch (e) {} } if (play === false) yt.cueVideoById(o); else yt.loadVideoById(o); applyVolume(); applyRate(); });
    sync();
  }
  function select(t) { if (!t) return; userPaused = false; if (cur !== t || loadedId !== t.id) load(t, true); else start(); }
  function unmuteAuto() {
    if (!autoMuted) return;
    autoMuted = false;
    if (ytReady) { try { yt.unMute(); } catch (e) {} applyVolume(); }
    armed = false; sync();
    // ถ้าหลังเปิดเสียงเบราว์เซอร์หยุดวิดีโอเอง ให้สั่งเล่นซ้ำ
    setTimeout(function () { if (!userPaused && !isPlaying() && ytReady) { try { yt.unMute(); } catch (e) {} start(); } }, 900);
  }
  var verifyT = 0;
  function verifyPlay(n) {
    clearTimeout(verifyT);
    verifyT = setTimeout(function () {
      if (userPaused || pausing || isPlaying()) return;
      if (!ytReady && (n || 0) < 6) { verifyPlay((n || 0) + 1); return; }
      armed = true; toast('ແຕະອີກຄັ້ງເພື່ອເປີດເພງ'); sync();
    }, 2500);
  }
  function start() {
    verifyPlay(0);
    clearTimeout(pauseT); pausing = false; armed = false;
    if (!cur) { var q = queue(); if (q.length) load(q[0], true); return; }
    if (loadedId !== cur.id) { var p = pendingPos; pendingPos = 0; load(cur, true, p); return; }
    if (ytState === 0 || cur.err) { cur.err = 0; load(cur, true); return; }
    needFadeIn = true; setFx('fade', S.fadeIn > 0 ? 0 : 1);
    whenReady(function () { yt.playVideo(); applyRate(); });
    sync();
  }
  function pause() {
    if (!ytReady || pausing) return; clearTimeout(pauseT);
    var f = Math.min(S.fadeOut, 3);
    if (f > 0 && isPlaying()) {
      pausing = true; rampFx('fade', 0, f);
      pauseT = setTimeout(function () { try { yt.pauseVideo(); } catch (e) {} pausing = false; setFx('fade', 1); sync(); }, f * 1000);
    } else { try { yt.pauseVideo(); } catch (e) {} }
    sync();
  }
  function stopPlayback() { clearTimeout(pauseT); pausing = false; cur = null; loadedId = null; if (ytReady) { try { yt.stopVideo(); } catch (e) {} } ytState = -1; setFx('fade', 1); }
  var userPaused = false;
  var wantPlay = false, skipToggle = false; // wantPlay = ลูกค้า/ระบบตั้งใจให้เพลงเล่น (ยังไม่ได้กดหยุดเอง) → แตะตรงไหนก็เริ่มเล่น
  function go(dir, auto) {
    if (!auto) userPaused = false;
    var q = queue(); if (!q.length) { stopPlayback(); sync(); return; }
    var i = q.indexOf(cur), j;
    if (P.shuffle && q.length > 1) { do { j = Math.floor(Math.random() * q.length); } while (j === i); }
    else {
      j = i + dir;
      if (j >= q.length) { if (P.mode === 'all' || !auto) j = 0; else { userPaused = true; load(cur, false); return; } }
      if (j < 0) j = q.length - 1;
    }
    load(q[j], true);
  }
  function onYtState(e) {
    ytState = e.data;
    if ((e.data === 1 || e.data === 5) && cur) {
      var d = 0; try { d = yt.getDuration(); } catch (x) {}
      if (d > 0 && Math.abs(d - cur.dur) > .5) { cur.dur = d; renderList(); }
    }
    if (e.data === 1) {
      applyRate();
      if (needFadeIn) { needFadeIn = false; if (S.fadeIn > 0) rampFx('fade', 1, S.fadeIn); else setFx('fade', 1); }
    }
    if (e.data === 0 && cur) { if (P.mode === 'one') load(cur, true); else go(1, true); }
    sync();
  }
  function onYtError(e) {
    if (!cur) return;
    if (e.data === 5 && !cur.retried) { cur.retried = 1; load(cur, true, curPos()); return; }
    cur.err = e.data || 1; renderList();
    toast('ຫຼິ້ນເພງ "' + (cur.title || cur.vid) + '" ບໍ່ໄດ້ ຂ້າມໄປເພງຖັດໄປ', 'err');
    var q = queue(); if (q.length) go(1, true); else { stopPlayback(); sync(); }
  }

  /* ---------- ติดตามตำแหน่ง + fade ท้ายเพลง + จำสถานะข้ามหน้า ---------- */
  setInterval(function () {
    if (!root) return;
    tick();
    if (ytReady && cur && S.fadeOut > 0 && isPlaying() && P.mode !== 'one' && ytState === 1) {
      var e = segEndUI(cur);
      if (e > 0 && segLen(cur) > S.fadeOut * 2) {
        var rem = (e - curPos()) / P.speed;
        if (rem <= S.fadeOut && !endFading) { endFading = true; rampFx('fade', 0, Math.max(.1, rem)); }
        else if (rem > S.fadeOut + .4 && endFading) { endFading = false; rampFx('fade', 1, .25); }
      }
    }
  }, 250);
  function saveState() {
    if (!cur || !S) return;
    var now = Date.now(), prev = ssGet('dkm_st'), pos, ts = now;
    var live = ytReady && loadedId === cur.id && (ytState === 1 || ytState === 2 || ytState === 3);
    if (live) pos = curPos();
    else if (prev && prev.id === cur.id) { pos = +prev.pos || 0; ts = +prev.ts || now; } // ตัวเล่นยังไม่พร้อม: คงตำแหน่งเดิมไว้ ห้ามเขียนทับเป็น 0
    else pos = pendingPos || segStart(cur);
    ssSet('dkm_st', { id: cur.id, pos: pos, playing: !userPaused, ts: ts });
  }
  setInterval(saveState, 1000);
  window.addEventListener('pagehide', saveState);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') saveState(); });
  // กลับมาจาก bfcache (ปุ่มย้อนกลับ): ตัวเล่นเก่าที่แช่แข็งไว้อาจค้าง/เงียบ → ซิงก์ใหม่จากสถานะล่าสุดของแท็บ
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted || !root || !S) return;
    var rs = ssGet('dkm_st'), t = rs ? T.filter(function (x) { return x.id === rs.id; })[0] : null;
    if (!t) return;
    if (rs.playing) { userPaused = false; load(t, true, +rs.pos || 0, Date.now() - rs.ts < 20000 ? +rs.ts : 0); }
    else { userPaused = true; if (ytReady) { try { yt.pauseVideo(); } catch (x) {} } cur = t; pendingPos = +rs.pos || 0; sync(); }
  });

  /* ---------- watchdog: ถ้าเพลงโดนหยุดเอง (OS/เบราว์เซอร์/YouTube) ทั้งที่ลูกค้าไม่ได้กดหยุด → สั่งเล่นต่อ ---------- */
  var wdTries = 0;
  setInterval(function () {
    if (!root || !ytReady || !cur || loadedId !== cur.id || userPaused || pausing || armed || autoMuted || document.hidden) { return; }
    if (ytState === 1 || ytState === 3) { wdTries = 0; return; }
    if (ytState === 2 || ytState === 5 || ytState === -1) {
      if (wdTries++ < 4) { try { yt.playVideo(); } catch (x) {} } else if (wdTries === 5) { armed = true; sync(); }
    }
  }, 2000);

  /* ---------- ตั้งเวลาปิด ---------- */
  var timerEnd = 0, timerI = 0;
  function setTimer(m) {
    P.timerMin = m; clearInterval(timerI); timerEnd = 0;
    $$('#dkmTimerChips button').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.m === m)); });
    if (m > 0) { timerEnd = Date.now() + m * 60000; timerI = setInterval(timerTick, 500); }
    timerTick();
  }
  function timerTick() {
    var el = $('#dkmTimerLeft'); if (!timerEnd) { el.textContent = ''; return; }
    var left = timerEnd - Date.now();
    if (left <= 0) { clearInterval(timerI); timerEnd = 0; setTimer(0); userPaused = true; pause(); toast('ເພງປິດຕາມເວລາທີ່ຕັ້ງໄວ້'); return; }
    el.textContent = 'ຈະປິດໃນ ' + fmt(left / 1000);
  }

  /* ---------- ลดเสียงเพลงเมื่อมีเสียงแจ้งเตือนของเว็บ (sfx.js) ---------- */
  function duck(level, ms) {
    if (!S.duck || !ytReady) return;
    rampFx('duck', level, .08); clearTimeout(duckT); duckT = setTimeout(function () { rampFx('duck', 1, .7); }, ms);
  }
  function hookSfx() {
    var s = window.SFX; if (!s || s.__dkm || typeof s.play !== 'function') return !!(s && s.__dkm);
    var orig = s.play; s.__dkm = 1;
    s.play = function (name) {
      var r = orig.apply(this, arguments);
      try { if (isPlaying() && !(s.isMuted && s.isMuted())) { if (name === 'notify' || name === 'error') duck(.22, 900); else if (name !== 'tick' && name !== 'snap') duck(.6, 350); } } catch (e) {}
      return r;
    };
    return true;
  }
  var hookTries = 0; (function tryHook() { if (!hookSfx() && ++hookTries < 20) setTimeout(tryHook, 500); })();

  /* ---------- sheet เต็ม ---------- */
  var vidRaf = 0;
  function openSheet() { sheet.classList.add('on'); shade.classList.add('on'); sheet.setAttribute('aria-hidden', 'false'); vidOn(); }
  function closeSheet() { sheet.classList.remove('on'); shade.classList.remove('on'); sheet.setAttribute('aria-hidden', 'true'); }
  function vidOff() { wrap.className = 'dkm-yt'; wrap.removeAttribute('style'); }
  function vidOn() {
    if (vidRaf) return;
    (function loop() {
      if (!sheet.classList.contains('on')) { vidRaf = 0; vidOff(); return; }
      vidRaf = requestAnimationFrame(loop);
      var r = vidBox.getBoundingClientRect();
      if (r.width < 2) { vidOff(); return; }
      wrap.className = 'dkm-yt show'; wrap.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    })();
  }
  function showPane(p) {
    $$('#dkmSeg button').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.pane === p)); });
    $$('.dkm-panes>[data-pane]').forEach(function (x) { x.hidden = x.dataset.pane !== p; });
  }

  /* ---------- ปุ่มต่างๆ ---------- */
  function rng(el) { el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }
  function wire() {
    $$('input[type=range]', root).forEach(function (el) { el.addEventListener('input', function () { rng(el); }); });
    $('#dkmPlay').addEventListener('click', function () { toggleUser(); });
    $('#dkmBPlay').addEventListener('click', function () { toggleUser(); });
    $('#dkmNext').addEventListener('click', function () { go(1, false); });
    $('#dkmBNext').addEventListener('click', function () { go(1, false); });
    $('#dkmPrev').addEventListener('click', function () { if (cur && ytReady && loadedId === cur.id && curPos() - segStart(cur) > 3) yt.seekTo(segStart(cur), true); else go(-1, false); });
    $('#dkmShuf').addEventListener('click', function () { P.shuffle = !P.shuffle; savePrefs(); syncCust(); });
    $('#dkmLoop').addEventListener('click', function () { P.mode = P.mode === 'all' ? 'one' : P.mode === 'one' ? 'off' : 'all'; savePrefs(); syncCust(); });
    $('#dkmVol').addEventListener('input', function () { if (!S.perm.vol) return; P.vol = +this.value; P.muted = false; applyVolume(); savePrefs(); syncCust(); });
    $('#dkmMute').addEventListener('click', function () { P.muted = !P.muted; applyVolume(); savePrefs(); syncCust(); });
    $('#dkmSpeedChips').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || !S.perm.speed) return; P.speed = +b.dataset.v; applyRate(); savePrefs(); syncCust(); });
    $('#dkmTimerChips').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || !S.perm.timer) return; setTimer(+b.dataset.m); });
    seek.addEventListener('input', function () { seeking = true; var L = cur ? segLen(cur) : 0; if (L) $('#dkmTcur').textContent = fmt(seek.value / 1000 * L); });
    seek.addEventListener('change', function () {
      var L = cur ? segLen(cur) : 0;
      if (L && S.perm.skip) {
        var to = segStart(cur) + seek.value / 1000 * L;
        if (ytReady && loadedId === cur.id) yt.seekTo(to, true); else { pendingPos = to; start(); }
      }
      seeking = false;
    });
    $('#dkmOpen').addEventListener('click', openSheet); $('#dkmClose').addEventListener('click', closeSheet); shade.addEventListener('click', closeSheet);
    $('#dkmMin').addEventListener('click', function () { mp.classList.add('min'); lsSet('dkm_min', 1); });
    $('#dkmFab').addEventListener('click', function () { mp.classList.remove('min'); lsSet('dkm_min', 0); });
    $('#dkmSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) showPane(b.dataset.pane); });
    $('#dkmList').addEventListener('click', function (e) { var b = e.target.closest('.dkm-pl'); if (!b) return; var t = T.filter(function (x) { return x.id === +b.dataset.id; })[0]; if (t) { if (cur === t && loadedId === t.id) toggleUser(); else select(t); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
    // แตะ/คลิก/กดคีย์ตรงไหนก็ได้ → เริ่มเพลงทันที (เบราว์เซอร์ไม่ให้เล่นเสียงเองก่อนมีการแตะ) ทำงานทุกสถานะ ไม่ว่าตัวเล่นพร้อมหรือยัง
    var OWN = '#dkmPlay,#dkmBPlay,#dkmNext,#dkmBNext,#dkmPrev,#dkmList,#dkmSeek';
    var gestureStart = function (e) {
      if (!S || !P || !root || !wantPlay || userPaused) return;
      if (e && e.type === 'keydown' && /^(Shift|Control|Alt|Meta|Escape|CapsLock)$/.test(e.key)) return;
      var tg = e && e.target;
      if (tg && tg.closest && tg.closest('#dkm') && tg.closest(OWN)) return; // ปุ่มควบคุมเพลงจัดการเอง
      if (autoMuted) { // กำลังเล่นแบบปิดเสียงรออยู่ → เปิดเสียง
        unmuteAuto();
        if (!isPlaying()) start();
        return;
      }
      if (isPlaying()) return; // เล่นมีเสียงอยู่แล้ว
      armed = false; sync();
      try { if (ytReady) yt.unMute(); } catch (x) {}
      start();
    };
    ['click', 'pointerup', 'touchend', 'keydown'].forEach(function (ev) { document.addEventListener(ev, gestureStart, true); });
    // กดปุ่มไหนในตัวเล่นก็ถือว่าเปิดเสียงแล้ว (และถ้ากำลังเล่นแบบปิดเสียงอยู่ ปุ่มเล่น/หยุดจะแค่เปิดเสียง ไม่หยุดเพลง)
    root.addEventListener('click', function () {
      if (autoMuted) { skipToggle = true; setTimeout(function () { skipToggle = false; }, 0); }
      unmuteAuto();
    }, true);
  }
  function toggleUser() { if (skipToggle) { skipToggle = false; return; } var was = isPlaying(); if (was) { userPaused = true; pause(); } else { userPaused = false; start(); } }

  /* ---------- ซิงก์หน้าจอ ---------- */
  function setIcon(btn, name) { var u = btn.querySelector('use'), h = '#dkm-i-' + name; if (u && u.getAttribute('href') !== h) u.setAttribute('href', h); }
  function renderList() {
    var q = queue(), box = $('#dkmList');
    if (!q.length) { box.innerHTML = '<div class="dkm-empty">ຍັງບໍ່ມີເພງ</div>'; return; }
    box.innerHTML = q.map(function (t, i) { var L = segLen(t); return '<button class="dkm-pl" data-id="' + t.id + '" type="button"><span class="n">' + (i + 1) + '</span><span class="t"><b>' + esc(t.title || 'ບໍ່ມີຊື່') + '</b><span>' + esc(t.artist) + '</span></span><span class="dkm-eqb"><i></i><i></i><i></i></span><span class="d">' + (L ? fmt(L) : '--:--') + '</span></button>'; }).join('');
    syncPlaying();
  }
  function syncPlaying() {
    var pl = isPlaying();
    $$('.dkm-pl').forEach(function (r) { var on = cur && +r.dataset.id === cur.id; r.classList.toggle('is-cur', !!on); r.classList.toggle('is-playing', !!(on && pl)); });
  }
  var cvShown = null;
  function sync() {
    if (!root) return;
    var pl = isPlaying(), ttl = cur ? (cur.title || 'ບໍ່ມີຊື່') : '—', art = cur ? cur.artist : '';
    $('#dkmTitle').textContent = cur ? ttl : 'ແຕະເພື່ອຫຼິ້ນເພງ'; $('#dkmArtist').textContent = art;
    $('#dkmNpT').textContent = ttl; $('#dkmNpA').textContent = art;
    [$('#dkmPlay'), $('#dkmBPlay')].forEach(function (b) { setIcon(b, pl ? 'pause' : 'play'); b.setAttribute('aria-label', pl ? 'ຢຸດ' : 'ຫຼິ້ນ'); });
    ['dkmDisc', 'dkmFab'].forEach(function (id) { $('#' + id).classList.toggle('spin', pl); });
    /* รูปปกวิดีโอกลางจาน (ถ้าไม่มีเพลง/โหลดรูปไม่ได้ จะใช้หน้าตาแผ่นเสียงเดิม) */
    var cvVid = cur ? cur.vid : '';
    if (cvVid !== cvShown) {
      cvShown = cvVid;
      $$('#dkm .dkm-cv').forEach(function (el) { el.style.backgroundImage = cvVid ? 'url(https://i.ytimg.com/vi/' + cvVid + '/mqdefault.jpg)' : ''; });
    }
    var st = $('#dkmNpS'); st.textContent = pl ? 'ກຳລັງຫຼິ້ນ' : 'ຢຸດຊົ່ວຄາວ'; st.className = pl ? '' : 'p';
    $('#dkmHint').hidden = !(armed && (!pl || autoMuted));
    syncPlaying(); tick();
  }
  function tick() {
    if (!root) return;
    var L = cur ? segLen(cur) : 0, rel = 0;
    if (cur && L && ytReady && loadedId === cur.id && ytState !== 5 && ytState !== -1) rel = ytState === 0 ? L : clamp(curPos() - segStart(cur), 0, L);
    else if (cur && L && loadedId !== cur.id && pendingPos) rel = clamp(pendingPos - segStart(cur), 0, L);
    if (!seeking) { seek.value = L ? Math.round(rel / L * 1000) : 0; rng(seek); $('#dkmTcur').textContent = fmt(rel); }
    $('#dkmTdur').textContent = L ? fmt(L) : '--:--';
  }
  function syncCust() {
    var pm = S.perm;
    [['dkmBlkVol', 'vol'], ['dkmBlkSpeed', 'speed'], ['dkmBlkTimer', 'timer']].forEach(function (p) { $('#' + p[0]).classList.toggle('locked', !pm[p[1]]); });
    $('#dkmPrev').disabled = !pm.skip; $('#dkmBNext').disabled = !pm.skip; $('#dkmNext').disabled = !pm.skip; seek.disabled = !pm.skip;
    var vv = P.muted ? 0 : P.vol;
    $('#dkmVol').value = P.vol; rng($('#dkmVol')); $('#dkmVolV').textContent = Math.round(vv) + '%';
    var mb = $('#dkmMute'); mb.setAttribute('aria-pressed', String(P.muted)); setIcon(mb, P.muted || P.vol === 0 ? 'mute' : 'vol');
    $('#dkmSpeedV').textContent = P.speed + '×';
    $$('#dkmSpeedChips button').forEach(function (b) { b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.v - P.speed) < .001)); });
    $('#dkmShuf').setAttribute('aria-pressed', String(P.shuffle));
    var lp = $('#dkmLoop'); lp.setAttribute('aria-pressed', String(P.mode !== 'off')); setIcon(lp, P.mode === 'one' ? 'repeat1' : 'repeat');
    lp.setAttribute('aria-label', P.mode === 'one' ? 'ວົນເພງດຽວ' : P.mode === 'all' ? 'ວົນທັງໝົດ' : 'ຫຼິ້ນຈົບແລ້ວຢຸດ');
    $('#dkmSegTm').hidden = !pm.timer; if (!pm.timer && !$('.dkm-panes>[data-pane="tm"]').hidden) showPane('ctl');
    applyVolume(); applyRate(); sync();
  }

  /* ---------- เริ่มต้น: เล่นต่อจากหน้าก่อน / เล่นอัตโนมัติ ---------- */
  function autoStart(t, pos, wallTs) {
    // 1) ลองเล่นแบบมีเสียงทันที (ได้เฉพาะเบราว์เซอร์ที่ยอม เช่น เคยเล่นเว็บนี้บ่อย)
    load(t, true, pos || 0, wallTs); pendingPos = 0;
    // 2) ถ้า ~2 วิหลังตัวเล่นพร้อมแล้วยังไม่เล่น (ถูกบล็อก) → เล่นแบบปิดเสียงก่อน แล้วรอแตะครั้งแรกค่อยเปิดเสียง
    var tries = 0, iv = setInterval(function () {
      if (userPaused || isPlaying() || ++tries > 120) { clearInterval(iv); return; }
      if (ytReady && Date.now() - readyAt > 2000) {
        clearInterval(iv);
        autoMuted = true; armed = true;
        try { yt.mute(); yt.playVideo(); } catch (e) {}
        sync();
      }
    }, 500);
  }
  function startup() {
    var q = queue(), rs = ssGet('dkm_st'), rt = rs ? T.filter(function (t) { return t.id === rs.id; })[0] : null;
    if (rt) {
      cur = rt; pendingPos = +rs.pos || 0;
      if (rs.playing) { autoStart(rt, pendingPos, Date.now() - rs.ts < 20000 ? (+rs.ts || 0) : 0); }
      else { userPaused = true; sync(); }
      return;
    }
    if (S.autoplay && q.length) { cur = null; autoStart(P.shuffle ? q[Math.floor(Math.random() * q.length)] : q[0], 0); }
  }
})();
