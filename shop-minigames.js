/* shop-minigames.js — สวิตช์เปิด/ปิดมินิเกมแต่ละเกม (เฉพาะแอดมิน) · API: /api/admin/minigames */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var rows = {}, toastT = null;
  [].forEach.call(document.querySelectorAll('.mg-row'), function (r) { rows[r.dataset.g] = r; });

  function toast(m) { var t = $('mgToast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 1800); }
  function err(m) { var e = $('mgErr'); e.textContent = m || ''; e.hidden = !m; }
  function paint(games) {
    Object.keys(rows).forEach(function (g) {
      var on = games[g] !== false, r = rows[g];
      r.classList.toggle('on', on);
      var c = r.querySelector('.mg-sw'); c.checked = on; c.disabled = false;
    });
  }
  function api(method, body) {
    return fetch('/api/admin/minigames', {
      method: method, credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      if (r.status === 401 || r.status === 403) { location.replace('index.html'); throw new Error('forbidden'); }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'เกิดข้อผิดพลาด'); return j; });
    });
  }

  Object.keys(rows).forEach(function (g) {
    var r = rows[g], c = r.querySelector('.mg-sw');
    c.addEventListener('change', function () {
      var want = c.checked; r.classList.toggle('on', want); r.classList.add('busy'); err('');
      var b = {}; b[g] = want;
      api('POST', b).then(function (j) { paint(j.games); toast(want ? 'เปิดเกมแล้ว' : 'ปิดเกมแล้ว'); })
        .catch(function (e) { if (e.message === 'forbidden') return; r.classList.toggle('on', !want); c.checked = !want; err(e.message); })
        .then(function () { r.classList.remove('busy'); });
    });
  });

  api('GET').then(function (j) { paint(j.games || {}); }).catch(function (e) { if (e.message !== 'forbidden') err(e.message); });
})();
