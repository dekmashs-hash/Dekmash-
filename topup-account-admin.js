/* ตั้งค่าร้าน: ช่องที่ 5 โอนเข้าบัญชี (โลโก้ / ชื่อบัญชี / เลขบัญชี) */
(function () {
  var cards = document.querySelectorAll('.qr-slot-card');
  if (!cards.length) return;
  var box = document.createElement('div');
  box.className = 'qr-slot-card';
  box.style.cssText = cards[0].style.cssText;
  box.innerHTML = '<div style="font-weight:700;margin-bottom:8px">ຊ່ອງທີ 5 — ໂອນເຂົ້າບັນຊີ (ແອດມິນຢືນຢັນ)</div>' +
    '<div class="gx-field"><label>ໂລໂກ້</label><img alt="" hidden style="max-width:96px;display:block;margin-bottom:6px"><input type="file" accept="image/*" disabled></div>' +
    '<div class="gx-field"><label>ຊື່ທະນາຄານ</label><div class="gx-input-wrap"><input class="ac-bank" type="text" disabled></div></div>' +
    '<div class="gx-field"><label>ຊື່ບັນຊີ</label><div class="gx-input-wrap"><input class="ac-name" type="text" disabled></div></div>' +
    '<div class="gx-field"><label>ເລກບັນຊີ (ເວັ້ນວ່າງ = ປິດຊ່ອງນີ້)</label><div class="gx-input-wrap"><input class="ac-num" type="text" inputmode="numeric" disabled></div></div>' +
    '<button type="button" class="gx-add-link-btn" disabled>ບັນທຶກຊ່ອງທີ 5</button><div class="gx-msg"></div>';
  cards[cards.length - 1].after(box);
  var img = box.querySelector('img'), file = box.querySelector('[type=file]'), name = box.querySelector('.ac-name'),
    num = box.querySelector('.ac-num'), btn = box.querySelector('button'), msg = box.querySelector('.gx-msg'), logo = '',
    bank = box.querySelector('.ac-bank');
  function show(u) { logo = u || ''; img.hidden = !logo; if (logo) img.src = logo; }
  fetch('/api/topup-links', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
    var a = d.account || {};
    show(a.logo); bank.value = a.bank || ''; name.value = a.name || ''; num.value = a.number || '';
    [file, bank, name, num, btn].forEach(function (el) { el.disabled = false; });
  }).catch(function () { msg.textContent = 'ໂຫຼດຂໍ້ມູນບໍ່ໄດ້ ກະລຸນາໂຫຼດໜ້າໃໝ່'; });
  btn.addEventListener('click', async function () {
    btn.disabled = true; msg.textContent = 'ກຳລັງບັນທຶກ...';
    try {
      if (file.files[0]) { show(await uploadSiteAsset(file.files[0], 'qr-icon')); file.value = ''; }
      var res = await fetch('/api/topup-links', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: { logo: logo, bank: bank.value, name: name.value, number: num.value } }) });
      var d = await res.json();
      if (!d.ok) throw new Error(d.error);
      msg.textContent = 'ບັນທຶກແລ້ວ ✅';
    } catch (e) { msg.textContent = 'ບັນທຶກບໍ່ສຳເລັດ: ' + e.message; }
    btn.disabled = false;
  });
})();
