/* หน้าเติมเงิน ช่องที่ 5: บัญชี -> เลือกยอด -> แนบสลิป -> ยืนยัน (แอดมินตรวจ) */
(function () {
  var grid = document.getElementById('tcGrid');
  if (!grid) return;
  function el(tag, cls, text, parent) {
    var e = document.createElement(tag); e.className = cls || ''; if (text) e.textContent = text; if (parent) parent.appendChild(e); return e;
  }
  fetch('/api/topup-links', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    var a = d && d.account;
    if (!a) return;
    var card = el('article', 'tc-card', '', grid);
    if (a.logo) { var im = el('img', '', '', el('div', 'tc-img', '', card)); im.src = a.logo; im.alt = a.name; }
    el('h3', 'tc-title', 'ໂອນເຂົ້າບັນຊີ', card);
    el('p', 'tc-sub', a.name, card);
    var open = el('button', 'tc-btn', 'ເຕີມເງິນເຂົ້າເວັບ', card); open.type = 'button';

    var ov = el('div', 'tc-overlay', '', document.body), sheet = el('div', 'tc-sheet', '', document.body);
    var x = el('button', 'tc-close', '×', sheet); x.type = 'button';
    var box = 'border:1px solid rgba(128,128,128,.35);border-radius:14px;padding:14px;margin:10px 0';
    var info = el('div', '', '', sheet); info.style.cssText = box + ';margin-top:44px';
    if (a.logo) { var lg = el('img', '', '', info); lg.src = a.logo; lg.alt = ''; lg.style.cssText = 'height:48px;display:block;margin-bottom:8px'; }
    el('small', '', 'ຊື່ບັນຊີ', info); el('div', '', a.name, info);
    el('small', '', 'ເລກບັນຊີ', info); el('div', '', a.number, info).style.fontSize = '24px';
    var copy = el('button', 'tc-btn', 'ຄັດລອກເລກບັນຊີ', info); copy.type = 'button';
    copy.onclick = function () {
      navigator.clipboard.writeText(a.number).then(function () { copy.textContent = 'ຄັດລອກແລ້ວ ✅'; }, function () { copy.textContent = 'ກົດຄ້າງທີ່ເລກເພື່ອຄັດລອກ'; });
    };

    el('p', '', 'ເລືອກຈຳນວນເງິນ', sheet);
    var row = el('div', '', '', sheet); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
    var amount = 0, chip = 'flex:1 0 30%;padding:10px;border-radius:10px;border:1px solid rgba(128,128,128,.4);background:none;color:inherit';
    var values = [].map.call(document.querySelectorAll('[data-amount]'), function (p) { return Number(p.dataset.amount) * 1000; });
    var chips = values.map(function (v) {
      var b = el('button', '', v.toLocaleString('de-DE') + ' ₭', row); b.type = 'button'; b.style.cssText = chip;
      b.onclick = function () { other.value = ''; pick(v, b); };
      return b;
    });
    var other = el('input', '', '', sheet); other.type = 'number'; other.inputMode = 'numeric'; other.placeholder = 'ຫຼື ໃສ່ຈຳນວນເອງ (ກີບ)';
    other.style.cssText = chip + ';width:100%;margin-top:8px;font-size:16px';
    other.oninput = function () { pick(Math.round(Number(other.value)) || 0); };

    el('p', '', 'ແນບສະລິບການໂອນ', sheet);
    var file = el('input', '', '', sheet); file.type = 'file'; file.accept = 'image/jpeg,image/png,image/webp';
    var preview = el('img', '', '', sheet); preview.hidden = true; preview.style.cssText = 'max-width:100%;max-height:220px;margin-top:8px';
    el('p', '', '⚠️ ໂອນເຂົ້າບັນຊີທີ່ລະບຸເທົ່ານັ້ນ ແອດມິນຈະກວດສະລິບກ່ອນເຕີມເງິນໃຫ້', sheet).style.cssText = box;
    var ok = el('button', 'tc-btn', 'ຢືນຢັນການເຕີມເງິນ', sheet); ok.type = 'button';
    var msg = el('p', '', '', sheet), busy = false;

    function ready() { ok.disabled = busy || amount < 1000 || !file.files[0]; ok.style.opacity = ok.disabled ? '.45' : '1'; }
    function pick(v, on) {
      amount = v;
      chips.forEach(function (c) { c.style.background = c === on ? 'rgba(220,40,40,.6)' : 'none'; });
      ready();
    }
    file.onchange = function () {
      var f = file.files[0]; preview.hidden = !f; if (f) preview.src = URL.createObjectURL(f); ready();
    };
    function toggle(on) { sheet.classList.toggle('open', on); ov.classList.toggle('open', on); document.body.classList.toggle('tc-lock', on); }
    open.onclick = function (e) { e.stopPropagation(); toggle(true); };
    x.onclick = ov.onclick = function () { toggle(false); };
    ok.onclick = async function () {
      busy = true; ready(); msg.textContent = 'ກຳລັງສົ່ງ...';
      try {
        var form = new FormData();
        form.append('bank', '5'); form.append('mode', 'admin'); form.append('amount', amount); form.append('slip', file.files[0]);
        var res = await fetch('/api/topup/confirm', { method: 'POST', body: form });
        var r = await res.json();
        if (res.status === 401) { location.href = 'login.html'; return; }
        if (!res.ok || !r.ok) throw new Error(r.error);
        msg.textContent = 'ສົ່ງສະລິບແລ້ວ ✅ ລໍຖ້າແອດມິນກວດສອບ';
        location.href = 'topup-history.html';
      } catch (e) { busy = false; ready(); msg.textContent = e.message || 'ສົ່ງບໍ່ສຳເລັດ ລອງໃໝ່ອີກຄັ້ງ'; }
    };
    ready();
  }).catch(function (e) { console.error('topup account', e); });
})();
