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
    card.tabIndex = 0; card.setAttribute('role', 'button'); card.style.cursor = 'pointer';
    if (a.logo) { var im = el('img', '', '', el('div', 'tc-img', '', card)); im.src = a.logo; im.alt = a.name; }
    el('h3', 'tc-title', 'ໂອນເລກບັນຊີ', card);
    var main = document.getElementById('tcSheet');
    el('style', '', '.ac-panel{margin-top:13px;padding:20px;background:#121214;border:1px solid #27272a;border-radius:14px;color:#fff;font-size:14px;line-height:1.5}' +
      '.ac-panel .box{background:#18181b;border:1px solid #2c2c30;border-radius:12px;padding:16px}.ac-panel small{display:block;color:#a1a1aa;font-size:12px}' +
      '.ac-panel .num{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:20px;padding:12px;background:#101012;border:1px solid #27272a;border-radius:8px}' +
      '.ac-panel .num b{display:block;font-size:19px;font-weight:400;word-break:break-all}' +
      '.ac-panel button{font:inherit;color:inherit;cursor:pointer}.ac-panel .copy{display:flex;gap:7px;align-items:center;flex:none;padding:5px 13px;font-size:12px;background:#1f1f23;border:1px solid #36363b;border-radius:6px}' +
      '.ac-panel .cap{margin:20px 0 6px;font-size:13px;color:#e4e4e7}.ac-panel .chips{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}' +
      '.ac-panel .chip,.ac-panel .other{padding:9px 4px;background:#18181b;border:1px solid #2c2c30;border-radius:8px;font-size:13px}.ac-panel .chip.on{border-color:#e11d2a;background:#3a1014}' +
      '.ac-panel .other{width:100%;margin-top:8px;padding:9px 12px;color:#fff;font-size:16px;box-sizing:border-box}' +
      '.ac-panel .drop{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:193px;padding:16px;text-align:center;border:1px dashed #3f3f46;border-radius:12px;cursor:pointer;font-size:12.5px}' +
      '.ac-panel .drop input{position:absolute;width:1px;height:1px;opacity:0}.ac-panel .ico{display:flex;align-items:center;justify-content:center;width:46px;height:46px;margin-bottom:14px;border-radius:50%;background:#27272a}' +
      '.ac-panel .drop img{max-width:100%;max-height:220px;border-radius:8px}.ac-panel .drop [hidden]{display:none}' +
      '.ac-panel .warn{display:flex;gap:10px;margin-top:20px;padding:13px 14px;background:#1c1710;border:1px solid #4a3512;border-radius:8px;color:#fbbf54;font-size:12.5px}.ac-panel .warn svg{flex:none;margin-top:2px}' +
      '.ac-panel .ok{display:flex;gap:9px;align-items:center;justify-content:center;width:100%;height:43px;margin-top:20px;border:0;border-radius:8px;background:#d5141c}.ac-panel .ok:disabled{background:#646467;color:#9f9fa2;cursor:not-allowed}', document.head);
    function icon(d, size) { return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
    var sheet = el('div', 'ac-panel'); sheet.style.display = 'none'; main.after(sheet);

    el('div', 'cap', 'ເລືອກຈຳນວນເງິນ', sheet).style.marginTop = '0';
    var row = el('div', 'chips', '', sheet), amount = 0;
    var chips = [].map.call(document.querySelectorAll('[data-amount]'), function (p) {
      var v = Number(p.dataset.amount) * 1000, b = el('button', 'chip', v.toLocaleString('de-DE') + ' ₭', row);
      b.type = 'button'; b.onclick = function () { other.value = ''; pick(v, b); };
      return b;
    });
    var other = el('input', 'other', '', sheet); other.type = 'number'; other.inputMode = 'numeric'; other.placeholder = 'ຫຼື ໃສ່ຈຳນວນເອງ (ກີບ)';
    other.oninput = function () { pick(Math.round(Number(other.value)) || 0); };

    var info = el('div', 'box', '', sheet); info.style.marginTop = '20px';
    if (a.bank) { el('small', '', 'ທະນາຄານ', info); el('div', '', a.bank, info).style.marginBottom = '10px'; }
    el('small', '', 'ຊື່ບັນຊີ', info); el('div', '', a.name, info);
    var nb = el('div', 'num', '', info), left = el('div', '', '', nb);
    el('small', '', 'ເລກທີບັນຊີ', left); el('b', '', a.number, left);
    var copy = el('button', 'copy', '', nb); copy.type = 'button';
    copy.innerHTML = icon('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>', 14);
    var copyText = el('span', '', 'ຄັດລອກ', copy);
    copy.onclick = function () {
      navigator.clipboard.writeText(a.number).then(function () { copyText.textContent = 'ຄັດລອກແລ້ວ'; }, function () { copyText.textContent = 'ກົດຄ້າງທີ່ເລກ'; });
    };

    el('div', 'cap', 'ອັບໂຫຼດຮູບສະລິບໂອນເງິນ', sheet);
    var drop = el('label', 'drop', '', sheet), hint = el('div', '', '', drop);
    hint.innerHTML = '<div style="display:flex;justify-content:center"><span class="ico">' + icon('<path d="M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>', 21) + '</span></div>';
    el('div', '', 'ກົດເພື່ອເລືອກໄຟລ໌ ຫຼື ລາກຮູບສະລິບມາວາງທີ່ນີ້', hint);
    el('small', '', 'ຮອງຮັບຮູບ JPG, PNG, WEBP (ສູງສຸດ 8MB)', hint).style.marginTop = '4px';
    var preview = el('img', '', '', drop); preview.hidden = true; preview.alt = '';
    var file = el('input', '', '', drop); file.type = 'file'; file.accept = 'image/jpeg,image/png,image/webp';
    var slip = null;
    function take(f) {
      if (!f || !/^image\/(jpeg|png|webp)$/.test(f.type)) return;
      slip = f; preview.src = URL.createObjectURL(f); preview.hidden = false; hint.hidden = true; ready();
    }
    file.onchange = function () { take(file.files[0]); };
    drop.ondragover = function (e) { e.preventDefault(); };
    drop.ondrop = function (e) { e.preventDefault(); take(e.dataTransfer.files[0]); };

    var warn = el('div', 'warn', '', sheet);
    warn.innerHTML = icon('<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>', 17);
    el('span', '', 'ກະລຸນາໂອນເງິນເຂົ້າບັນຊີທີ່ລະບຸໄວ້ເທົ່ານັ້ນ ແລະ ອັບໂຫຼດສະລິບທີ່ຊັດເຈນ ແອດມິນຈະກວດສອບ ແລະ ເຕີມເງິນໃຫ້', warn);
    var ok = el('button', 'ok', '', sheet); ok.type = 'button';
    ok.innerHTML = icon('<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>', 17) + 'ຢືນຢັນການເຕີມເງິນ';
    var msg = el('p', '', '', sheet), busy = false;

    function ready() { ok.disabled = busy || amount < 1000 || !slip; }
    function pick(v, on) { amount = v; chips.forEach(function (c) { c.classList.toggle('on', c === on); }); ready(); }
    function toggle(on) {
      sheet.style.display = on ? '' : 'none';
      main.style.display = on ? 'none' : '';
      card.classList.toggle('on', on);
    }
    card.onclick = function () {
      [].forEach.call(grid.querySelectorAll('.tc-card'), function (c) { c.classList.remove('on'); });
      toggle(true);
    };
    card.onkeydown = function (e) { if (e.key === 'Enter') card.onclick(); };
    grid.addEventListener('click', function (e) { if (e.target.closest('.tc-btn')) toggle(false); });
    // ถ้าช่องอื่นปิดหมด ให้เลือกช่องนี้เลย
    setTimeout(function () {
      var others = [].some.call(grid.querySelectorAll('.tc-btn'), function (b) { return b.closest('.tc-card').style.display !== 'none' && !document.querySelector('.tc-card.on'); });
      if (!others && !document.querySelector('.tc-card.on')) card.onclick();
    }, 4000);
    ok.onclick = async function () {
      busy = true; ready(); msg.textContent = 'ກຳລັງສົ່ງ...';
      try {
        var form = new FormData();
        form.append('bank', '5'); form.append('mode', 'admin'); form.append('amount', amount); form.append('slip', slip);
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
