/* shop-wheel-admin.js — ตั้งค่าวงล้อนำโชค (เฉพาะแอดมิน) · API: /api/admin/wheel
   8 ช่อง: รูป (ไม่ใส่ก็ได้) · ข้อความบนวงล้อ · ชื่อรางวัล · % โอกาส  +  แถบเลื่อนความเร็วการหมุน
   + ราคาต่อการหมุน (₭, 0 = ฟรี) + การันตีรางวัลใหญ่ (หมุนครบ N ครั้งได้แน่นอน / เลือกช่องรางวัลใหญ่ได้หลายช่อง)
   + ปุ่ม "ตั้งค่า" บนการ์ดวงล้อ กดแล้วการ์ดขยายยืดลง */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var card = $('whCard'); if (!card) return;
  var DEF = [
    { name: 'เครดิต ₭5,000', s: '₭5K', w: 30 }, { name: 'Key 7 วัน', s: '7 วัน', w: 5 },
    { name: 'คูปองลด 10%', s: '-10%', w: 24 }, { name: 'เครดิต ₭20,000', s: '₭20K', w: 12 },
    { name: 'Key 1 วัน', s: '1 วัน', w: 18 }, { name: 'Key 30 วัน', s: '30 วัน', w: 0.5 },
    { name: 'คูปองลด 25%', s: '-25%', w: 8 }, { name: 'เครดิต ₭100,000', s: '₭100K', w: 2.5 }
  ];
  var IMG_W = 304, IMG_H = 380, IMG_MAX = 130000;
  var st = { prizes: [], speed: 6, price: 0, pity: { on: false, every: 50, slots: [7] } }, rows = [], pickK = -1, toastT = null;
  var row = $('whRow'), openBtn = $('whOpen'), panel = $('whPanel');
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }

  function toast(m) { var t = $('mgToast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 1800); }
  function err(m) { var e = $('mgErr'); e.textContent = m || ''; e.hidden = !m; if (m) e.scrollIntoView({ block: 'nearest' }); }
  function api(method, body) {
    return fetch('/api/admin/wheel', {
      method: method, credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw new Error('forbidden'); }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'เกิดข้อผิดพลาด'); return j; });
    });
  }
  function defaults() { return { speed: 6, price: 0, pity: { on: false, every: 50, slots: [7] }, prizes: DEF.map(function (d) { return { name: d.name, s: d.s, w: d.w, img: '' }; }) }; }

  /* ---------- ปุ่ม "ตั้งค่า": การ์ดขยายลง / หุบกลับ ---------- */
  function setOpen(o) {
    row.classList.toggle('open', o);
    openBtn.setAttribute('aria-expanded', o ? 'true' : 'false');
    if (o) panel.removeAttribute('inert'); else panel.setAttribute('inert', '');
    if (o) setTimeout(function () { try { row.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (x) { row.scrollIntoView(); } }, 140);
  }
  openBtn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); setOpen(!row.classList.contains('open')); });

  /* ---------- ราคา + การันตี ---------- */
  function digits(v, max) { var n = parseInt(String(v).replace(/[^0-9]/g, ''), 10); if (!isFinite(n)) n = 0; return Math.min(max, n); }
  function paintBigs() {
    var h = '';
    for (var k = 0; k < 8; k++) {
      var p = st.prizes[k] || {}, on = st.pity.slots.indexOf(k) > -1, lb = (p.s || p.name || ('ช่อง ' + (k + 1)));
      h += '<button type="button" data-k="' + k + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '"><em>' + (k + 1) + '</em><span>' + esc(lb) + '</span></button>';
    }
    $('whBigs').innerHTML = h;
  }
  function paintPityNote() {
    var pt = st.pity, el = $('whPityNote');
    if (!pt.on) { el.textContent = ''; return; }
    var t = 'ถ้าหมุนไปแล้ว ' + Math.max(0, pt.every - 1) + ' ครั้งยังไม่ได้รางวัลใหญ่ ครั้งที่ ' + pt.every + ' จะได้แน่นอน · นับแยกลูกค้าแต่ละคน · พอได้รางวัลใหญ่ (สุ่มได้เองก็นับ) ตัวนับเริ่มใหม่';
    if (st.price > 0 && pt.every >= 2) t += ' · ลูกค้าจ่ายสูงสุด <b>₭' + fmt(pt.every * st.price) + '</b> ก็ได้รางวัลใหญ่แน่นอน';
    el.innerHTML = t;
  }
  function paintEco() {
    var pr = st.price | 0;
    $('whPriceV').textContent = pr > 0 ? '₭' + fmt(pr) + ' / ครั้ง' : 'ฟรี';
    [].forEach.call($('whPriceChips').children, function (b) { b.classList.toggle('on', +b.getAttribute('data-v') === pr); });
    $('whPityOn').checked = !!st.pity.on;
    $('whPityBox').classList.toggle('on', !!st.pity.on);
    paintBigs(); paintPityNote();
  }
  $('whPrice').addEventListener('input', function () { st.price = digits(this.value, 100000000); $('whPriceV').textContent = st.price > 0 ? '₭' + fmt(st.price) + ' / ครั้ง' : 'ฟรี'; [].forEach.call($('whPriceChips').children, function (b) { b.classList.toggle('on', +b.getAttribute('data-v') === st.price); }); paintPityNote(); });
  $('whPrice').addEventListener('change', function () { this.value = st.price ? fmt(st.price) : ''; });
  $('whPriceChips').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; st.price = +b.getAttribute('data-v'); $('whPrice').value = st.price ? fmt(st.price) : ''; paintEco(); });
  $('whPityOn').addEventListener('change', function () { st.pity.on = this.checked; paintEco(); });
  $('whEvery').addEventListener('input', function () { st.pity.every = digits(this.value, 1000); paintPityNote(); });
  $('whEvery').addEventListener('change', function () { st.pity.every = Math.max(2, st.pity.every || 2); this.value = st.pity.every; paintPityNote(); });
  $('whBigs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var k = +b.getAttribute('data-k'), i = st.pity.slots.indexOf(k);
    if (i > -1) st.pity.slots.splice(i, 1); else st.pity.slots.push(k);
    st.pity.slots.sort(function (a, c) { return a - c; });
    paintBigs(); paintPityNote();
  });

  /* ---------- ความเร็ว ---------- */
  function secs(v) { return (9500 - (v - 1) * 7000 / 9) / 1000; }
  function speedWord(v) { return v <= 2 ? 'ช้ามาก' : v <= 4 ? 'ช้า' : v <= 7 ? 'ปานกลาง' : v <= 9 ? 'เร็ว' : 'เร็วมาก'; }
  function paintSpeed() {
    var r = $('whSpeed'); r.value = st.speed;
    r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%');
    $('whSpV').textContent = speedWord(st.speed) + ' · ' + st.speed + '/10';
    $('whSpS').textContent = 'หมุนนานประมาณ ' + secs(st.speed).toFixed(1) + ' วินาที';
  }
  $('whSpeed').addEventListener('input', function () { st.speed = +this.value; paintSpeed(); });

  /* ---------- แถว 8 ช่อง ---------- */
  function build() {
    var h = '';
    for (var k = 0; k < 8; k++) {
      h += '<div class="wh-slot" data-k="' + k + '">' +
        '<div class="wh-pic"><button type="button" class="wh-pbtn" data-a="pick" aria-label="เลือกรูปช่อง ' + (k + 1) + '"><img alt=""/><span class="wh-plus"><b>+</b>รูป</span></button>' +
        '<button type="button" class="wh-x" data-a="clr" hidden>ลบรูป</button></div>' +
        '<div class="wh-f"><div class="wh-n">ช่อง ' + (k + 1) + '</div>' +
        '<input class="wh-in" data-f="s" maxlength="14" placeholder="ข้อความบนวงล้อ" aria-label="ข้อความบนวงล้อ ช่อง ' + (k + 1) + '"/>' +
        '<input class="wh-in" data-f="name" maxlength="40" placeholder="ชื่อรางวัล" aria-label="ชื่อรางวัล ช่อง ' + (k + 1) + '"/></div>' +
        '<label class="wh-pct"><input class="wh-in" data-f="w" type="text" inputmode="decimal" aria-label="เปอร์เซ็นต์ ช่อง ' + (k + 1) + '"/><span>%</span></label></div>';
    }
    $('whList').innerHTML = h;
    rows = [].slice.call($('whList').children);
  }
  function paintRow(k) {
    var r = rows[k], p = st.prizes[k], b = r.querySelector('.wh-pbtn'), im = b.querySelector('img');
    if (p.img) { im.src = p.img; b.classList.add('has'); } else { im.removeAttribute('src'); b.classList.remove('has'); }
    r.querySelector('.wh-x').hidden = !p.img;
  }
  function writeInputs() {
    rows.forEach(function (r, k) {
      var p = st.prizes[k];
      r.querySelector('[data-f=s]').value = p.s; r.querySelector('[data-f=name]').value = p.name; r.querySelector('[data-f=w]').value = p.w;
      paintRow(k);
    });
    $('whPrice').value = st.price ? fmt(st.price) : ''; $('whEvery').value = st.pity.every;
    paintEco(); paintSum();
  }
  function total() { return Math.round(st.prizes.reduce(function (a, p) { return a + (p.w || 0); }, 0) * 100) / 100; }
  function paintSum() {
    var t = total(), ok = Math.abs(t - 100) < 0.005, box = $('whTot'), hint = $('whHint');
    $('whSum').textContent = (Math.round(t * 100) / 100) + '%';
    box.classList.toggle('bad', !ok);
    hint.hidden = ok;
    if (!ok) hint.textContent = t > 100 ? 'รวมเกิน 100% อยู่ ' + (Math.round((t - 100) * 100) / 100) + '% — ลดตัวเลขลง หรือกด "ปรับให้รวม 100%"' : 'รวมขาดอีก ' + (Math.round((100 - t) * 100) / 100) + '% — เพิ่มตัวเลข หรือกด "ปรับให้รวม 100%"';
    $('whSave').disabled = !ok;
  }
  function parsePct(v) { var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) && n > 0 ? Math.min(100, Math.round(n * 100) / 100) : 0; }

  $('whList').addEventListener('input', function (e) {
    var f = e.target.getAttribute('data-f'); if (!f) return;
    var k = +e.target.closest('.wh-slot').dataset.k;
    if (f === 'w') st.prizes[k].w = parsePct(e.target.value); else st.prizes[k][f] = e.target.value;
    if (f === 'w') paintSum(); else paintBigs();
  });
  $('whList').addEventListener('change', function (e) { if (e.target.getAttribute('data-f') === 'w') { var k = +e.target.closest('.wh-slot').dataset.k; e.target.value = st.prizes[k].w; } });
  $('whList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'); if (!b) return;
    var k = +b.closest('.wh-slot').dataset.k;
    if (b.dataset.a === 'pick') { pickK = k; $('whFile').click(); }
    else if (b.dataset.a === 'clr') { st.prizes[k].img = ''; paintRow(k); }
  });

  /* ---------- รูป: ย่อ/ครอปให้พอดีช่อง แล้วเก็บเป็น data URL ---------- */
  function toData(img) {
    var cv = document.createElement('canvas'); cv.width = IMG_W; cv.height = IMG_H;
    var g = cv.getContext('2d'), sc = Math.max(IMG_W / img.width, IMG_H / img.height), w = img.width * sc, h = img.height * sc;
    g.drawImage(img, (IMG_W - w) / 2, (IMG_H - h) / 2, w, h);
    var out = cv.toDataURL('image/webp', 0.85);
    if (out.indexOf('data:image/webp') === 0 && out.length <= IMG_MAX) return out;
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, IMG_W, IMG_H);
    out = cv.toDataURL('image/jpeg', 0.82);
    if (out.length > IMG_MAX) out = cv.toDataURL('image/jpeg', 0.6);
    return out.length <= IMG_MAX ? out : '';
  }
  $('whFile').addEventListener('change', function () {
    var f = this.files && this.files[0], k = pickK; this.value = ''; if (!f || k < 0) return;
    if (!/^image\//.test(f.type)) { err('เลือกได้เฉพาะไฟล์รูปภาพ'); return; }
    err('');
    var url = URL.createObjectURL(f), im = new Image();
    im.onload = function () {
      var d = ''; try { d = toData(im); } catch (x) { d = ''; }
      URL.revokeObjectURL(url);
      if (!d) { err('ย่อรูปไม่สำเร็จ ลองรูปอื่น'); return; }
      st.prizes[k].img = d; paintRow(k);
    };
    im.onerror = function () { URL.revokeObjectURL(url); err('เปิดรูปนี้ไม่ได้ ลองรูปอื่น (JPG/PNG/WebP)'); };
    im.src = url;
  });

  /* ---------- ปุ่ม ---------- */
  $('whBal').addEventListener('click', function () {
    var P = st.prizes, sum = total();
    if (sum <= 0) { P.forEach(function (p) { p.w = 12.5; }); }
    else {
      var f = 100 / sum, acc = 0, mi = 0;
      P.forEach(function (p, i) { p.w = Math.round(p.w * f * 10) / 10; acc += p.w; if (p.w > P[mi].w) mi = i; });
      P[mi].w = Math.round((P[mi].w + 100 - acc) * 10) / 10;
    }
    writeInputs();
  });
  $('whReset').addEventListener('click', function () {
    if (!confirm('คืนค่าเริ่มต้นทั้งหมด (ลบรูป ข้อความ % ความเร็ว ราคา และการันตี)? ต้องกดบันทึกอีกครั้งถึงจะมีผล')) return;
    st = defaults(); paintSpeed(); writeInputs();
  });
  $('whSave').addEventListener('click', function () {
    err(''); if (Math.abs(total() - 100) >= 0.005) { paintSum(); return; }
    if (st.pity.on) {
      if (!st.pity.slots.length) { err('เปิดการันตีอยู่ — เลือกช่องรางวัลใหญ่อย่างน้อย 1 ช่อง'); return; }
      if (!(st.pity.every >= 2)) { err('การันตีต้องตั้งอย่างน้อย 2 ครั้ง'); return; }
    }
    var body = { speed: st.speed, price: st.price | 0, pity: { on: !!st.pity.on, every: Math.max(2, st.pity.every | 0), slots: st.pity.slots.slice() }, prizes: st.prizes.map(function (p, i) { return { name: (p.name || '').trim() || (p.s || '').trim() || ('ช่อง ' + (i + 1)), s: (p.s || '').trim(), w: p.w, img: p.img || '' }; }) };
    card.classList.add('busy');
    api('POST', body).then(function () { toast('บันทึกวงล้อแล้ว'); })
      .catch(function (e) { if (e.message !== 'forbidden') err(e.message); })
      .then(function () { card.classList.remove('busy'); });
  });

  /* ---------- โหลดค่าที่ตั้งไว้ ---------- */
  build(); st = defaults(); paintSpeed(); writeInputs();
  card.classList.add('busy');
  api('GET').then(function (j) {
    var w = j && j.wheel;
    if (w && Array.isArray(w.prizes) && w.prizes.length === 8) {
      var pt = w.pity || {}, sl = Array.isArray(pt.slots) ? pt.slots.filter(function (n) { return n >= 0 && n < 8; }) : [];
      st = {
        speed: Math.min(10, Math.max(1, Math.round(+w.speed || 6))),
        price: Math.max(0, Math.round(+w.price || 0)),
        pity: { on: !!pt.on, every: Math.max(2, Math.round(+pt.every || 50)), slots: sl.length ? sl : [7] },
        prizes: w.prizes.map(function (p) { return { name: p.name || '', s: p.s || '', w: +p.w || 0, img: p.img || '' }; })
      };
      paintSpeed(); writeInputs();
    }
  }).catch(function (e) { if (e.message !== 'forbidden') err(e.message); })
    .then(function () { card.classList.remove('busy'); });
})();
