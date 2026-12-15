/* shop-music.js — หน้าแอดมินจัดการเพลงพื้นหลัง (shop-music.html)
   อ่าน/เขียน Supabase ผ่าน supabaseClient (admin-supabase-config.js -> Worker proxy ตรวจสิทธิ์แอดมินให้)
   ตาราง: music_tracks (รายการเพลง) · music_settings (id=1, cfg = ตั้งค่าทั้งหมดเป็น JSON) */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var fmt = function (s) { if (!isFinite(s) || s < 0) s = 0; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var ic = function (n) { return '<svg class="i" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // admin-supabase-config.js ประกาศด้วย const (ไม่อยู่บน window) จึงต้องอ้างชื่อตัวแปรตรงๆ
  var sb = (typeof supabaseClient !== 'undefined') ? supabaseClient : null;

  var RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  var DEF = { enabled: true, autoplay: true, vol: 70, speed: 1, mode: 'all', shuffle: false, fadeIn: 2, fadeOut: 2, duck: true, pages: 'all', remember: true,
    perm: { show: true, vol: true, speed: true, skip: true, timer: true } };
  var S = JSON.parse(JSON.stringify(DEF));
  var T = [], uid = 0, origIds = [], dirty = false, saving = false;

  /* ---------- ข้อความ / toast ---------- */
  var toastT;
  function toast(m, k) { var el = $('#toast'); el.textContent = m; el.className = 'on ' + (k || ''); clearTimeout(toastT); toastT = setTimeout(function () { el.className = ''; }, 2600); }
  function topErr(m) { var e = $('#muErr'); e.textContent = m || ''; e.hidden = !m; }
  function setDirty(v) { dirty = v; $('.savebar').classList.toggle('dirty', v); $('#saveBtn').textContent = v ? 'บันทึก (มีการแก้ไข)' : 'บันทึก'; }
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- แปลงลิงก์ YouTube ---------- */
  function ytTime(v) {
    if (!v) return 0; if (/^\d+$/.test(v)) return +v;
    var m = String(v).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) : 0;
  }
  function ytParse(raw) {
    raw = String(raw || '').trim(); if (!raw) return null;
    if (/^[\w-]{11}$/.test(raw)) return { id: raw, start: 0 };
    var u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch (e) { return null; }
    var h = u.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, ''), id = null, m;
    if (h === 'youtu.be') id = u.pathname.split('/')[1];
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else if ((m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/))) id = m[1];
    }
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return { id: id, start: ytTime(u.searchParams.get('t') || u.searchParams.get('start')) };
  }
  /* "1:10", "1:02:03", "70", "" -> วินาที (0 = จนจบเพลง) · NaN = รูปแบบผิด */
  function parseTime(s) {
    s = String(s || '').trim();
    if (!s || /^(จบ|จบเพลง|end)$/i.test(s)) return 0;
    if (/^\d+(\.\d+)?$/.test(s)) return +s;
    var m = s.split(':'); if (m.length > 3 || m.some(function (x) { return !/^\d+$/.test(x); })) return NaN;
    return m.reduce(function (a, x) { return a * 60 + (+x); }, 0);
  }

  /* ---------- รายการเพลง ---------- */
  function hueOf(id) { var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360; return h; }
  function addTrack(o) {
    o.uid = ++uid; o.visible = o.visible !== false; o.start = +o.start || 0; o.end = +o.end || 0; o.dur = +o.dur || 0;
    o.title = o.title || ''; o.artist = o.artist || ''; o.confirm = false; o.hue = hueOf(o.vid);
    T.push(o); return o;
  }
  function fetchMeta(t) {
    var u = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + t.vid);
    fetch(u).then(function (r) {
      if (r.status === 401 || r.status === 403 || r.status === 404) { t.noembed = true; throw 0; }
      if (!r.ok) throw 0; return r.json();
    }).then(function (j) { if (!t.edited) { t.title = j.title || t.title; t.artist = j.author_name || t.artist; } renderAdmin(); })
      .catch(function () {
        if (t.loadingTitle) { t.title = 'YouTube · ' + t.vid; }
        if (t.noembed) toast('วิดีโอนี้อาจไม่อนุญาตให้ฝัง หรือเป็นส่วนตัว: ' + t.vid, 'err');
        renderAdmin();
      })
      .then(function () { t.loadingTitle = false; });
  }
  function segStart(t) { return t && t.start > 0 ? t.start : 0; }
  function segEndUI(t) { return t ? (t.end > 0 ? t.end : (t.dur || 0)) : 0; }
  function segLen(t) { var e = segEndUI(t), s = segStart(t); return e > s ? e - s : 0; }
  function rangeLabel(t) { return (t.start > 0 || t.end > 0) ? 'ท่อน ' + fmt(t.start) + '–' + (t.end > 0 ? fmt(t.end) : 'จบ') : 'เล่นทั้งเพลง'; }
  function coverBg(t) { return 'url(https://i.ytimg.com/vi/' + t.vid + '/mqdefault.jpg) center/cover no-repeat,linear-gradient(135deg,hsl(' + t.hue + ' 78% 42%),hsl(' + ((t.hue + 40) % 360) + ' 70% 22%))'; }

  var pendingRender = false;
  $('#tlist').addEventListener('focusout', function () { setTimeout(function () { if (pendingRender && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#tlist') && document.activeElement.tagName === 'INPUT')) { pendingRender = false; renderAdmin(); } }, 0); });
  function renderAdmin() {
    var ae = document.activeElement;
    if (ae && ae.tagName === 'INPUT' && ae.closest && ae.closest('#tlist')) { pendingRender = true; return; } // อย่าวาดทับช่องที่กำลังพิมพ์
    pendingRender = false;
    var box = $('#tlist'); $('#cnt').textContent = T.length + ' เพลง';
    if (!T.length) { box.innerHTML = '<div class="empty">ยังไม่มีเพลง วางลิงก์ YouTube ด้านบนเพื่อเพิ่ม</div>'; return; }
    box.innerHTML = T.map(function (t, i) {
      var meta = '<span class="meta">' + (t.dur ? fmt(t.dur) : '--:--') + ' · YouTube' + (t.err ? ' · <b class="bad">เล่นไม่ได้</b>' : '') + '</span>';
      var del = t.confirm ? '<button class="ibtn ask" data-act="del" type="button">ลบจริงไหม?</button>' : '<button class="ibtn del" data-act="del" type="button" aria-label="ลบ" title="ลบ">' + ic('trash') + '</button>';
      return '<div class="trk' + (t.visible ? '' : ' hid') + '" data-id="' + t.uid + '">' +
        '<div class="ord"><button data-act="up" type="button" aria-label="ย้ายขึ้น"' + (i === 0 ? ' disabled' : '') + '>' + ic('up') + '</button><em class="num">' + (i + 1) + '</em><button data-act="down" type="button" aria-label="ย้ายลง"' + (i === T.length - 1 ? ' disabled' : '') + '>' + ic('down') + '</button></div>' +
        '<button class="cov" data-act="play" type="button" style="background:' + coverBg(t) + '" aria-label="ฟังทดลอง">' + ic('play') + '</button>' +
        '<div class="txt"><input class="ti" data-f="title" value="' + esc(t.loadingTitle ? 'กำลังดึงชื่อวิดีโอ…' : t.title) + '" placeholder="ชื่อเพลง" aria-label="ชื่อเพลง" maxlength="150"><input class="ar" data-f="artist" value="' + esc(t.artist) + '" placeholder="ศิลปิน / แหล่งที่มา" aria-label="ศิลปิน" maxlength="100"></div>' +
        '<div class="act">' + meta + '<button class="ibtn" data-act="vis" type="button" aria-label="' + (t.visible ? 'ซ่อน' : 'แสดง') + '" title="' + (t.visible ? 'ซ่อนจากลูกค้า' : 'แสดงให้ลูกค้า') + '">' + ic(t.visible ? 'eye' : 'eyeoff') + '</button>' + del + '</div>' +
        '<div class="trim"><label>เริ่มที่<input data-tf="start" inputmode="numeric" value="' + fmt(t.start) + '" aria-label="จุดเริ่มเพลง"></label>' +
        '<label>จบที่<input data-tf="end" inputmode="numeric" value="' + (t.end > 0 ? fmt(t.end) : '') + '" placeholder="จบเพลง" aria-label="จุดจบเพลง"></label>' +
        '<span class="rng">' + rangeLabel(t) + '</span></div></div>';
    }).join('');
    syncPlaying();
  }
  function trackOf(el) { var r = el.closest('.trk'); return r ? T.filter(function (t) { return t.uid === +r.dataset.id; })[0] : null; }

  $('#tlist').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'); if (!b) return; var t = trackOf(b); if (!t) return;
    var i = T.indexOf(t), a = b.dataset.act;
    T.forEach(function (x) { if (x !== t) x.confirm = false; });
    if (a === 'play') { if (cur === t && !t.err) togglePrev(); else { if (!t.visible) toast('เพลงนี้ถูกซ่อน ลูกค้าจะไม่ได้ยิน (ฟังทดลองได้)'); t.err = 0; loadPrev(t); } return; }
    if (a === 'up' && i > 0) { T.splice(i, 1); T.splice(i - 1, 0, t); setDirty(true); }
    if (a === 'down' && i < T.length - 1) { T.splice(i, 1); T.splice(i + 1, 0, t); setDirty(true); }
    if (a === 'vis') { t.visible = !t.visible; setDirty(true); }
    if (a === 'del') {
      if (!t.confirm) { t.confirm = true; renderAdmin(); clearTimeout(t.ct); t.ct = setTimeout(function () { t.confirm = false; renderAdmin(); }, 3000); return; }
      T.splice(i, 1); if (cur === t) { stopPrev(); } setDirty(true); toast('ลบเพลงแล้ว (กดบันทึกเพื่อยืนยัน)');
    }
    renderAdmin();
  });
  $('#tlist').addEventListener('input', function (e) {
    var f = e.target.dataset.f; if (!f) return; var t = trackOf(e.target); if (!t) return;
    t[f] = e.target.value; if (f === 'title') t.edited = true; t.loadingTitle = false; setDirty(true);
    if (cur === t) $('#a_title').textContent = t.title || t.vid;
  });
  $('#tlist').addEventListener('change', function (e) {
    var f = e.target.dataset.tf; if (!f) return; var t = trackOf(e.target); if (!t) return;
    var v = parseTime(e.target.value), s = f === 'start' ? v : t.start, en = f === 'end' ? v : t.end, bad = null;
    if (isNaN(v)) bad = 'รูปแบบเวลาไม่ถูกต้อง ใช้แบบ 1:10 (นาที:วินาที)';
    else if (en > 0 && en <= s + 0.5) bad = 'จุดจบต้องอยู่หลังจุดเริ่ม';
    else if (t.dur > 0 && s >= t.dur - 1) bad = 'จุดเริ่มเกินความยาวเพลง (' + fmt(t.dur) + ')';
    if (bad) { toast(bad, 'err'); renderAdmin(); return; }
    t.start = s; t.end = en; setDirty(true);
    // อัปเดตเฉพาะแถวนี้ (ไม่วาดทั้งรายการใหม่ เพราะผู้ใช้อาจกำลังคลิกไปช่องถัดไปอยู่)
    var row = e.target.closest('.trk');
    e.target.value = f === 'start' ? fmt(s) : (en > 0 ? fmt(en) : '');
    $('.rng', row).textContent = rangeLabel(t);
    if (cur === t && isPrevPlaying()) loadPrev(t);
  });
  $('#tlist').addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.dataset.tf) e.target.blur(); });

  /* ---------- เพิ่มจากลิงก์ ---------- */
  var ytMsg = $('#ytMsg'), ytUrl = $('#ytUrl');
  function say(m, k) { ytMsg.textContent = m || ''; ytMsg.className = 'ytmsg' + (k ? ' ' + k : ''); }
  function addLink(raw) {
    var p = ytParse(raw);
    if (!p) { say('ไม่ใช่ลิงก์ YouTube ที่ถูกต้อง: ' + String(raw).slice(0, 60), 'err'); return false; }
    var dup = T.some(function (t) { return t.vid === p.id; });
    var t = addTrack({ vid: p.id, title: '', artist: 'YouTube', start: p.start }); t.loadingTitle = true;
    fetchMeta(t); setDirty(true); renderAdmin(); probeNext();
    say((dup ? 'เพลงนี้มีในรายการแล้ว แต่เพิ่มอีกอัน · ' : 'เพิ่มแล้ว · ') + 'รหัสวิดีโอ ' + p.id + ' (กดบันทึกด้านล่างเพื่อใช้งานจริง)', 'ok');
    return true;
  }
  $('#ytForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var parts = ytUrl.value.split(/[\s,]+/).filter(Boolean);
    if (!parts.length) { say('วางลิงก์ YouTube ก่อน', 'err'); return; }
    var ok = 0; parts.forEach(function (x) { if (addLink(x)) ok++; });
    if (ok) { ytUrl.value = ''; if (ok > 1) say('เพิ่มแล้ว ' + ok + ' เพลง (กดบันทึกด้านล่างเพื่อใช้งานจริง)', 'ok'); }
  });
  ytUrl.addEventListener('input', function () { if (ytMsg.className.indexOf('err') > -1) say(''); });

  /* ---------- ตัวเล่นทดลองฟัง (YouTube IFrame API) ---------- */
  var yt = null, ytReady = false, ytState = -1, cur = null, probing = null, queued = [];
  function whenReady(fn) { if (ytReady) fn(); else queued.push(fn); }
  window.onYouTubeIframeAPIReady = function () {
    var vars = { playsinline: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, modestbranding: 1 };
    if (/^https?:$/.test(location.protocol)) vars.origin = location.origin;
    yt = new YT.Player('ytPlayer', { width: 200, height: 200, playerVars: vars, events: {
      onReady: function () { ytReady = true; var q = queued; queued = []; q.forEach(function (f) { f(); }); probeNext(); },
      onStateChange: onState, onError: onError } });
  };
  (function () { var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = function () { toast('โหลด YouTube Player ไม่ได้ (ฟังทดลองไม่ได้)', 'err'); }; document.head.appendChild(s); })();

  function isPrevPlaying() { return ytState === 1 || ytState === 3; }
  function loadPrev(t) {
    cur = t; probing = null;
    whenReady(function () {
      var o = { videoId: t.vid, startSeconds: segStart(t) }; if (t.end > 0) o.endSeconds = t.end;
      yt.loadVideoById(o);
      try { yt.setVolume(clamp(+S.vol, 0, 100)); yt.setPlaybackRate(+S.speed || 1); } catch (e) {}
    });
    syncPrev();
  }
  function togglePrev() { if (!ytReady || !cur) return; if (isPrevPlaying()) yt.pauseVideo(); else if (ytState === 0) loadPrev(cur); else yt.playVideo(); }
  function stopPrev() { cur = null; if (ytReady) try { yt.stopVideo(); } catch (e) {} ytState = -1; syncPrev(); }
  function onState(e) {
    ytState = e.data;
    if (probing && e.data === 5) { readDur(probing); probing = null; setTimeout(probeNext, 150); return; }
    if ((e.data === 1 || e.data === 5) && cur) readDur(cur);
    syncPrev();
  }
  function readDur(t) {
    var d = 0; try { d = yt.getDuration(); } catch (x) {}
    if (d > 0 && Math.abs(d - t.dur) > .5) { t.dur = d; renderAdmin(); }
    else if (!(d > 0)) { t.probed = (t.probed || 0) + 1; }
  }
  function onError() {
    var t = probing || cur; if (!t) return;
    t.err = 1; if (probing) { probing = null; setTimeout(probeNext, 150); }
    renderAdmin(); toast('เล่นเพลง "' + (t.title || t.vid) + '" ไม่ได้ (ถูกลบ/ปิดการฝัง/จำกัดอายุ)', 'err');
    syncPrev();
  }
  /* ดึงความยาวเพลงของเพลงที่ยังไม่รู้ ทีละเพลง (cue เฉยๆ ไม่เล่นเสียง) */
  function probeNext() {
    if (!ytReady || probing || isPrevPlaying()) return;
    var t = T.filter(function (x) { return !x.dur && !x.err && (x.probed || 0) < 2; })[0]; if (!t) return;
    probing = t; t.probed = (t.probed || 0) + 1;
    try { yt.cueVideoById({ videoId: t.vid }); } catch (e) { probing = null; }
  }
  setInterval(function () {
    if (!ytReady) return;
    var L = cur ? segLen(cur) : 0, rel = 0;
    if (cur && L && ytState !== 5 && ytState !== -1) { try { rel = ytState === 0 ? L : clamp(yt.getCurrentTime() - segStart(cur), 0, L); } catch (e) {} }
    $('#a_bar').style.width = (L ? rel / L * 100 : 0) + '%'; $('#a_time').textContent = fmt(rel) + ' / ' + (L ? fmt(L) : '--:--');
  }, 300);
  function setIcon(btn, name) { var u = btn.querySelector('use'), h = '#i-' + name; if (u && u.getAttribute('href') !== h) u.setAttribute('href', h); }
  function syncPlaying() {
    var pl = isPrevPlaying();
    $$('.trk').forEach(function (r) { var on = cur && +r.dataset.id === cur.uid; r.classList.toggle('is-cur', !!on); var u = r.querySelector('.cov use'), h = '#i-' + (on && pl ? 'pause' : 'play'); if (u && u.getAttribute('href') !== h) u.setAttribute('href', h); });
  }
  function syncPrev() { setIcon($('#a_play'), isPrevPlaying() ? 'pause' : 'play'); $('#a_title').textContent = cur ? (cur.title || cur.vid) : 'ยังไม่ได้เลือกเพลง (กดปุ่มเล่นที่เพลงเพื่อฟังทดลอง)'; syncPlaying(); }
  $('#a_play').addEventListener('click', function () { if (cur) togglePrev(); else if (T.length) loadPrev(T[0]); });

  /* ---------- ผูกค่าตั้งค่ากับหน้าจอ ---------- */
  function rng(el) { el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min) * 100) + '%'); }
  var pct = function (v) { return Math.round(v) + '%'; }, xs = function (v) { return v + '×'; }, secs = function (v) { return v === 0 ? 'ปิด' : v + ' วิ'; };
  function bindRange(id, key, f, after) {
    var el = $('#' + id), lab = $('#' + id + '_v');
    function upd() { rng(el); lab.textContent = f(+el.value); }
    el.addEventListener('input', function () { S[key] = +el.value; upd(); setDirty(true); if (after) after(); });
    el._set = function () { el.value = S[key]; upd(); };
  }
  function bindSw(id, get, set, after) {
    var el = $('#' + id);
    el.addEventListener('change', function () { set(el.checked); setDirty(true); if (after) after(); });
    el._set = function () { el.checked = !!get(); };
  }
  function bindChips(id, key) {
    var box = $('#' + id);
    function upd() { $$('button', box).forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === S[key])); }); }
    box.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; S[key] = b.dataset.v; upd(); setDirty(true); });
    box._set = upd;
  }
  bindRange('s_vol', 'vol', pct, function () { try { if (ytReady) yt.setVolume(S.vol); } catch (e) {} });
  bindRange('s_speed', 'speed', xs, function () { try { if (ytReady) yt.setPlaybackRate(S.speed); } catch (e) {} });
  bindRange('s_fadein', 'fadeIn', secs); bindRange('s_fadeout', 'fadeOut', secs);
  bindSw('s_enabled', function () { return S.enabled; }, function (v) { S.enabled = v; }, function () { $('#admin').classList.toggle('off', !S.enabled); });
  bindSw('s_autoplay', function () { return S.autoplay; }, function (v) { S.autoplay = v; });
  bindSw('s_shuffle', function () { return S.shuffle; }, function (v) { S.shuffle = v; });
  bindSw('s_duck', function () { return S.duck; }, function (v) { S.duck = v; });
  bindSw('s_remember', function () { return S.remember; }, function (v) { S.remember = v; });
  ['show', 'vol', 'speed', 'skip', 'timer'].forEach(function (k) { bindSw('p_' + k, function () { return S.perm[k]; }, function (v) { S.perm[k] = v; }); });
  bindChips('s_mode', 'mode'); bindChips('s_pages', 'pages');
  function paintSettings() {
    ['s_vol', 's_speed', 's_fadein', 's_fadeout', 's_enabled', 's_autoplay', 's_shuffle', 's_duck', 's_remember', 'p_show', 'p_vol', 'p_speed', 'p_skip', 'p_timer', 's_mode', 's_pages'].forEach(function (id) { var el = $('#' + id); if (el && el._set) el._set(); });
    $('#admin').classList.toggle('off', !S.enabled);
  }
  function mergeCfg(c) {
    S = JSON.parse(JSON.stringify(DEF)); c = c || {};
    Object.keys(DEF).forEach(function (k) { if (k !== 'perm' && c[k] !== undefined && c[k] !== null) S[k] = c[k]; });
    if (c.perm && typeof c.perm === 'object') Object.keys(DEF.perm).forEach(function (k) { if (typeof c.perm[k] === 'boolean') S.perm[k] = c.perm[k]; });
    var sp = +S.speed || 1; S.speed = RATES.reduce(function (a, b) { return Math.abs(b - sp) < Math.abs(a - sp) ? b : a; });
  }
  $('#resetBtn').addEventListener('click', function () { mergeCfg({}); paintSettings(); setDirty(true); toast('คืนค่าเริ่มต้นแล้ว (ยังไม่ได้บันทึก)'); });

  /* ---------- โหลด / บันทึก Supabase ---------- */
  function load() {
    if (!sb) { topErr('ไม่พบ supabaseClient — ตรวจว่าโหลด admin-supabase-config.js แล้ว'); return; }
    Promise.all([
      sb.from('music_settings').select('cfg').eq('id', 1).maybeSingle(),
      sb.from('music_tracks').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true })
    ]).then(function (r) {
      var a = r[0], b = r[1];
      if (a.error || b.error) throw (a.error || b.error);
      mergeCfg(a.data && a.data.cfg); paintSettings();
      T = []; origIds = [];
      (b.data || []).forEach(function (x) {
        var t = addTrack({ dbid: x.id, vid: x.vid, title: x.title, artist: x.artist, start: x.start_sec, end: x.end_sec, dur: x.dur, visible: x.visible });
        t.edited = true; origIds.push(x.id);
      });
      renderAdmin(); setDirty(false); probeNext();
    }).catch(function (e) {
      var m = (e && e.message) || String(e);
      if (/403|ບໍ່ມີສິດ|forbidden/i.test(m)) { location.replace('index.html'); return; }
      topErr('โหลดข้อมูลไม่สำเร็จ: ' + m); paintSettings(); renderAdmin();
    });
  }
  function rowOf(t, i) { return { vid: t.vid, title: String(t.title || '').slice(0, 150), artist: String(t.artist || '').slice(0, 100), start_sec: t.start || 0, end_sec: t.end || 0, dur: Math.round((t.dur || 0) * 100) / 100, visible: !!t.visible, sort_order: i }; }
  function save() {
    if (saving || !sb) return;
    saving = true; topErr(''); var btn = $('#saveBtn'); btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
    var keep = T.filter(function (t) { return t.dbid; }).map(function (t) { return t.dbid; });
    var gone = origIds.filter(function (id) { return keep.indexOf(id) < 0; });
    var chain = Promise.resolve();
    // 1) ตั้งค่า
    chain = chain.then(function () { return sb.from('music_settings').upsert({ id: 1, cfg: S, updated_at: new Date().toISOString() }); }).then(chk);
    // 2) ลบเพลงที่เอาออก
    if (gone.length) chain = chain.then(function () { return sb.from('music_tracks').delete().in('id', gone); }).then(chk);
    // 3) อัปเดตเพลงเดิม (รวมลำดับ)
    var oldRows = T.map(function (t, i) { return t.dbid ? Object.assign({ id: t.dbid }, rowOf(t, i)) : null; }).filter(Boolean);
    if (oldRows.length) chain = chain.then(function () { return sb.from('music_tracks').upsert(oldRows); }).then(chk);
    // 4) เพิ่มเพลงใหม่ (ได้ id กลับมาตามลำดับที่ส่ง)
    var news = T.map(function (t, i) { return t.dbid ? null : { t: t, row: rowOf(t, i) }; }).filter(Boolean);
    if (news.length) chain = chain.then(function () { return sb.from('music_tracks').insert(news.map(function (n) { return n.row; })).select('id'); }).then(function (r) {
      chk(r); (r.data || []).forEach(function (x, k) { if (news[k]) news[k].t.dbid = x.id; });
    });
    chain.then(function () {
      origIds = T.map(function (t) { return t.dbid; }).filter(Boolean);
      setDirty(false); toast('บันทึกแล้ว', 'ok');
    }).catch(function (e) {
      var m = (e && e.message) || String(e); topErr('บันทึกไม่สำเร็จ: ' + m); toast('บันทึกไม่สำเร็จ', 'err'); setDirty(true);
    }).then(function () { saving = false; btn.disabled = false; setDirty(dirty); });
    function chk(r) { if (r && r.error) throw r.error; }
  }
  $('#saveBtn').addEventListener('click', save);

  paintSettings(); renderAdmin(); load();
})();
