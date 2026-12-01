/* topup-redeem.js — ช่องใส่โค้ดเติมเงินฟรี · POST /api/topup/redeem-code */
(function () {
  var root = document.getElementById('rdm');
  if (!root) return;
  var input = document.getElementById('rdmInput');
  var btn = document.getElementById('rdmBtn');
  var msg = document.getElementById('rdmMsg');
  var busy = false;

  function show(kind, html) {
    msg.className = 'rdm-msg show ' + kind;
    msg.innerHTML = html;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function shortKip(n) {
    var a = Math.abs(n);
    if (a >= 1e9) return Math.floor(n / 1e7) / 100 + 'B';
    if (a >= 1e6) return Math.floor(n / 1e4) / 100 + 'M';
    if (a >= 1e3) return Math.floor(n / 10) / 100 + 'K';
    return String(Math.round(n));
  }
  function refreshBalance() {
    fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d || !d.loggedIn || !d.user) return;
        var bal = Number(d.user.balance || 0);
        var t = document.querySelector('#trialBalText'); if (t) t.textContent = shortKip(bal);
        var c = document.querySelector('#trialBal'); if (c) c.setAttribute('title', bal.toLocaleString('en-US') + ' ₭');
        if (window.StoreMenu && window.StoreMenu.setBalance) window.StoreMenu.setBalance(bal);
      }).catch(function () {});
  }

  input.addEventListener('input', function () {
    var p = input.selectionStart;
    input.value = input.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    try { input.setSelectionRange(p, p); } catch (e) {}
    msg.className = 'rdm-msg';
  });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  btn.addEventListener('click', submit);

  function submit() {
    if (busy) return;
    var code = input.value.trim();
    if (!code) { show('err', 'ກະລຸນາໃສ່ໂຄ້ດກ່ອນ'); input.focus(); return; }
    busy = true; btn.disabled = true; root.classList.add('loading');
    fetch('/api/topup/redeem-code', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: code })
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { r: r, d: d }; }); })
      .then(function (x) {
        if (x.r.ok && x.d && x.d.ok) {
          var amt = Number(x.d.amount || 0).toLocaleString('en-US');
          show('ok', '🎉 ຮັບໂຄ້ດສຳເລັດ! ເຕີມເງິນ <b>+' + esc(amt) + ' ₭</b> ເຂົ້າບັນຊີແລ້ວ');
          input.value = '';
          root.classList.remove('success'); void root.offsetWidth; root.classList.add('success');
          refreshBalance();
        } else if (x.d && x.d.requireLogin) {
          show('err', 'ກະລຸນາລ໋ອກອິນກ່ອນໃຊ້ໂຄ້ດ');
        } else {
          show('err', esc((x.d && x.d.error) || 'ໃຊ້ໂຄ້ດບໍ່ສຳເລັດ, ລອງໃໝ່ອີກຄັ້ງ'));
        }
      })
      .catch(function () { show('err', 'ເຊື່ອມຕໍ່ບໍ່ໄດ້ ກະລຸນາລອງໃໝ່'); })
      .then(function () { busy = false; btn.disabled = false; root.classList.remove('loading'); });
  }
})();
