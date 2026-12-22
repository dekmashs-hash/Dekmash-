/* =========================================================
   product.js — ໜ້າລາຍລະອຽດ/ຢືນຢັນສັ່ງຊື້ສິນຄ້າ (product.html)
   ອ່ານ ?pid= ຈາກ URL, ດຶງສິນຄ້ານັ້ນຈາກ /api/public/storefront (ຂໍ້ມູນຈິງ),
   ໃຫ້ເລືອກໄລຍະເວລາ (ຖ້າມີ) + ຈຳນວນ ແລ້ວກົດ "ຊື້ເລີຍ" -> ຮຽກ /api/orders/create
   ຄັ້ງລະ 1 ຫົວ (ຊ້ຳຕາມຈຳນວນ) ຄືກັນກັບທີ່ category.js ເຄີຍເຮັດ
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const pid = params.get('pid');

  const loadingState = document.getElementById('loadingState');
  const errorState = document.getElementById('errorState');
  const errorMsg = document.getElementById('errorMsg');
  const prodContent = document.getElementById('prodContent');
  const backLink = document.getElementById('backLink');
  const breadcrumbCatSep = document.getElementById('breadcrumbCatSep');
  const breadcrumbCatLink = document.getElementById('breadcrumbCatLink');
  const breadcrumbCurrent = document.getElementById('breadcrumbCurrent');

  const prodImg = document.getElementById('prodImg');
  const prodImgPlaceholder = document.getElementById('prodImgPlaceholder');

  /* หาขอบเนื้อหาจริงของรูป (ตัดขอบดำ/โปร่งใสที่ฝังมาในไฟล์) แล้วซูม+เลื่อนให้เนื้อหาเต็มกรอบการ์ดพอดี
     ใช้ Image แยกแบบ CORS เพื่ออ่านพิกเซล — ถ้าอ่านไม่ได้ก็ไม่แตะอะไร (ใช้ซูมค่าเริ่มต้นใน product.css) */
  function fitHeroImage(url) {
    try {
      const probe = new Image();
      probe.crossOrigin = 'anonymous';
      probe.onload = function () {
        try {
          const W = probe.naturalWidth, H = probe.naturalHeight;
          if (!W || !H) return;
          const SCALE = 160 / Math.max(W, H);
          const cw = Math.max(1, Math.round(W * SCALE)), ch = Math.max(1, Math.round(H * SCALE));
          const cv = document.createElement('canvas');
          cv.width = cw; cv.height = ch;
          const ctx = cv.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(probe, 0, 0, cw, ch);
          const d = ctx.getImageData(0, 0, cw, ch).data;
          const isContent = (i) => d[i + 3] > 40 && (d[i] + d[i + 1] + d[i + 2]) / 3 > 28; // ไม่ใช่ดำ/โปร่งใส
          const colHits = new Array(cw).fill(0), rowHits = new Array(ch).fill(0);
          for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
            if (isContent((y * cw + x) * 4)) { colHits[x]++; rowHits[y]++; }
          }
          const minCol = Math.max(2, ch * 0.03), minRow = Math.max(2, cw * 0.03); // กันจุดรบกวน
          let x0 = 0, x1 = cw - 1, y0 = 0, y1 = ch - 1;
          while (x0 < x1 && colHits[x0] < minCol) x0++;
          while (x1 > x0 && colHits[x1] < minCol) x1--;
          while (y0 < y1 && rowHits[y0] < minRow) y0++;
          while (y1 > y0 && rowHits[y1] < minRow) y1--;
          const bw = (x1 - x0 + 1) / cw, bh = (y1 - y0 + 1) / ch; // สัดส่วนเนื้อหาเทียบทั้งรูป
          if (bw < 0.15 || bh < 0.15) return; // รูปเกือบดำล้วน/ตรวจผิด -> ไม่แตะ
          // แปลงเป็นพิกัดในกรอบการ์ด (กรอบสี่เหลี่ยมจัตุรัส + object-fit:cover)
          const k = Math.max(1 / W, 1 / H) * 1; // หน่วยสัมพัทธ์: ขนาดการ์ด = 1
          const rw = W * k, rh = H * k, ox = (1 - rw) / 2, oy = (1 - rh) / 2;
          const bx0 = ox + (x0 / cw) * rw, bx1 = ox + ((x1 + 1) / cw) * rw;
          const by0 = oy + (y0 / ch) * rh, by1 = oy + ((y1 + 1) / ch) * rh;
          const bboxW = Math.min(1, bx1) - Math.max(0, bx0), bboxH = Math.min(1, by1) - Math.max(0, by0);
          if (bboxW <= 0 || bboxH <= 0) return;
          let s = Math.max(1 / bboxW, 1 / bboxH);
          s = Math.min(Math.max(s, 1), 4);
          const cx = (Math.max(0, bx0) + Math.min(1, bx1)) / 2, cy = (Math.max(0, by0) + Math.min(1, by1)) / 2;
          prodImg.style.setProperty('--hero-zoom', s.toFixed(3));
          prodImg.style.setProperty('--hero-tx', (-s * (cx - 0.5) * 100).toFixed(2) + '%');
          prodImg.style.setProperty('--hero-ty', (-s * (cy - 0.5) * 100).toFixed(2) + '%');
        } catch (e) { /* canvas โดนบล็อก (CORS) -> ใช้ซูมค่าเริ่มต้น */ }
      };
      probe.src = url;
    } catch (e) { /* ข้าม */ }
  }
  const prodTitle = document.getElementById('prodTitle');
  const badgeRow = document.getElementById('badgeRow');

  const optionsSection = document.getElementById('optionsSection');
  const optList = document.getElementById('optList');
  const optCount = document.getElementById('optCount');
  const selectedLabel = document.getElementById('selectedLabel');

  const priceValue = document.getElementById('priceValue');
  const totalValue = document.getElementById('totalValue');
  const qtyValue = document.getElementById('qtyValue');
  const qtyMinus = document.getElementById('qtyMinus');
  const qtyPlus = document.getElementById('qtyPlus');
  const stockNote = document.getElementById('stockNote');
  const buyBtn = document.getElementById('buyBtn');
  const buyBtnText = document.getElementById('buyBtnText');
  const prodDescBox = document.getElementById('prodDescBox');

  const couponInput = document.getElementById('couponInput');
  const couponBtn = document.getElementById('couponBtn');
  const couponField = document.getElementById('couponField');
  // ຕົວແທນບໍ່ມີຊ່ອງໃສ່ໂຄ້ດສ່ວນຫຼຸດ — ເຊື່ອງໄວ້ກ່ອນ (ຍັງຈອງບ່ອນໄວ້ ບໍ່ໃຫ້ໜ້າກະຕຸກ) ຈົນກວ່າຈະຮູ້ວ່າຜູ້ໃຊ້ເປັນຕົວແທນບໍ່
  const couponBox = document.getElementById('couponBox');
  if (couponBox) couponBox.style.visibility = 'hidden';
  const couponMsg = document.getElementById('couponMsg');
  const totalOld = document.getElementById('totalOld');

  if (!window.StorefrontData || !pid) {
    showError('ບໍ່ພົບສິນຄ້ານີ້ (ລິ້ງບໍ່ຖືກຕ້ອງ)');
    return;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function showError(message) {
    loadingState.style.display = 'none';
    prodContent.classList.add('u-hidden');
    prodContent.style.display = 'none';
    errorState.classList.remove('u-hidden');
    errorState.style.display = 'block';
    errorMsg.textContent = message;
  }

  /* =========================================================
     Code-receiving sheet — ແທນ alert() ເກົ່າ
     ຫຼັງສັ່ງຊື້ສຳເລັດ: ໂຊວ໌ລະຫັດ + ນັບຖອຍຫຼັງເດັ້ງໄປ orders.html ອັດຕະໂນມັດ
     ========================================================= */
  const csOverlay = document.getElementById('codeSheetOverlay');
  const csScroll = document.getElementById('codeSheetScroll');
  let csRedirectTimer = null;

  function csOpen(html) {
    csScroll.innerHTML = html;
    csOverlay.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function csClose() {
    if (csRedirectTimer) clearInterval(csRedirectTimer);
    delete csOverlay.dataset.lock;
    csOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }
  csOverlay.addEventListener('click', (e) => { if (e.target === csOverlay && !csOverlay.dataset.lock) { csClose(); window.location.reload(); } });

  function csSuccessHTML(codes, total) {
    const multi = codes.length > 1;
    return `
      <div class="cs-ok-wrap">
        <div class="cs-ok-ring">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
        </div>
        <div class="cs-ok-title">ສັ່ງຊື້ສຳເລັດ</div>
        <div class="cs-ok-sub">ລະຫັດຂອງທ່ານພ້ອມໃຊ້ງານແລ້ວ</div>
      </div>
      <div class="cs-order-line">
        <div>
          <div class="p-name">${escapeHtml(product.name)}${currentDuration() && product.duration_enabled ? ' ' + escapeHtml(currentDuration().label) : ''}</div>
          <div class="p-meta">${codes.length} ອັນ</div>
        </div>
        <div class="p-total en">${formatKip(total)}</div>
      </div>
      <div class="cs-stub-label">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="1.5"/><path d="M3 7 12 3l9 4"/></svg>
        ລະຫັດສິນຄ້າ${multi ? ` (${codes.length})` : ''}
      </div>
      <div class="cs-stub">
        ${codes.map((c, i) => `
          <div class="cs-stub-item" style="animation-delay:${i * 0.08}s">
            <div class="cs-stub-idx">${i + 1}</div>
            <div class="cs-stub-code en">${escapeHtml(c)}</div>
            <button type="button" class="cs-copy-btn" data-code="${escapeHtml(c)}" title="ຄັດລອກ">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
          </div>
        `).join('')}
      </div>
      ${multi ? `<button type="button" class="cs-copy-all" id="csCopyAllBtn">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        ຄັດລອກທັງໝົດ
      </button>` : ''}
      <div class="cs-warn-note">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><circle cx="12" cy="12" r="10"/></svg>
        ບັນທຶກລະຫັດນີ້ໄວ້ໃຫ້ດີ, ສາມາດເບິ່ງຄືນໄດ້ທີ່ໜ້າ "ປະຫວັດການສັ່ງຊື້" ຕະຫຼອດເວລາ
      </div>
      <div class="cs-redirect-note">ກຳລັງໄປໜ້າ "ປະຫວັດການສັ່ງຊື້" ໃນ <span class="n" id="csCountdown">3</span> ວິ...</div>
      <button type="button" class="cs-cancel-link" id="csCancelBtn">ຍົກເລີກ, ຢູ່ໜ້ານີ້ຕໍ່</button>
    `;
  }

  function csErrorHTML(message, partialCodes) {
    return `
      <div class="cs-ok-wrap">
        <div class="cs-err-ring">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </div>
        <div class="cs-ok-title">ສັ່ງຊື້ບໍ່ສຳເລັດ</div>
        <div class="cs-ok-sub">${escapeHtml(message)}</div>
      </div>
      ${partialCodes && partialCodes.length ? `
      <div class="cs-stub-label">ລະຫັດທີ່ໄດ້ຮັບກ່ອນຈະຕິດຂັດ (${partialCodes.length})</div>
      <div class="cs-stub">
        ${partialCodes.map((c, i) => `
          <div class="cs-stub-item" style="animation-delay:${i * 0.08}s">
            <div class="cs-stub-idx">${i + 1}</div>
            <div class="cs-stub-code en">${escapeHtml(c)}</div>
          </div>
        `).join('')}
      </div>` : ''}
      <div class="cs-warn-note">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><circle cx="12" cy="12" r="10"/></svg>
        ຖ້າຖືກຫັກເງິນໄປແລ້ວແຕ່ບໍ່ໄດ້ຮັບລະຫັດຄົບ, ກະລຸນາຕິດຕໍ່ແອດມິນພ້ອມແນບໃບຄິວອໍເດີ
      </div>
      <div class="cs-actions">
        <button type="button" class="cs-btn-ghost" id="csCloseBtn">ປິດ</button>
        ${partialCodes && partialCodes.length ? `<button type="button" class="cs-btn-primary" id="csHistoryBtn">ເບິ່ງປະຫວັດ</button>` : ''}
      </div>
    `;
  }

  function csBindCopyButtons() {
    csScroll.querySelectorAll('.cs-copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.code;
        try { await navigator.clipboard.writeText(code); } catch (e) {}
        btn.classList.add('copied');
        btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
        setTimeout(() => {
          btn.classList.remove('copied');
          btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
        }, 1400);
      });
    });
    const copyAllBtn = document.getElementById('csCopyAllBtn');
    if (copyAllBtn) {
      copyAllBtn.addEventListener('click', async () => {
        const codes = Array.from(csScroll.querySelectorAll('.cs-stub-code')).map((el) => el.textContent);
        try { await navigator.clipboard.writeText(codes.join('\n')); } catch (e) {}
        const original = copyAllBtn.innerHTML;
        copyAllBtn.classList.add('copied');
        copyAllBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg> ຄັດລອກແລ້ວ`;
        setTimeout(() => { copyAllBtn.classList.remove('copied'); copyAllBtn.innerHTML = original; }, 1400);
      });
    }
  }

  /* =========================================================
     ໜ້າສະຫຼຸບຜົນການສັ່ງຊື້ (rs-*) — ສະແດງຫຼັງຊື້ສຳເລັດ ແລ້ວນັບຖອຍຫຼັງ 30 ວິ ຈຶ່ງໄປ orders.html
     ========================================================= */
  const RS_REDIRECT_SECONDS = 30;
  const ICO_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

  function rsHTML(codes, spent, remain) {
    const nm = escapeHtml(product.name) + (currentDuration() && product.duration_enabled ? ' · ' + escapeHtml(currentDuration().label) : '');
    return `
      <div class="rs-top">
        <span class="rs-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>ຜົນລັບ: ສັ່ງຊື້ ແລະ ສ້າງລະຫັດສຳເລັດ</span>
        <button type="button" class="rs-x" id="rsClose" aria-label="ປິດ"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
      </div>
      <div class="rs-prod">
        <div class="rs-thumb">${product.image_url ? `<img src="${escapeHtml(product.image_url)}" alt="">` : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5-9 9"/></svg>'}</div>
        <div class="rs-prod-t">
          <h2 class="rs-title">ສະຫຼຸບຜົນການສັ່ງຊື້ສິນຄ້າ</h2>
          <div class="rs-prod-name">${nm}</div>
        </div>
      </div>
      <div class="rs-stats">
        <div class="rs-stat">
          <div class="rs-stat-h"><span>ສ້າງສຳເລັດ</span><i class="rs-stat-ico ok"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg></i></div>
          <div class="rs-stat-v">${codes.length} <small>ລາຍການ</small></div>
          <div class="rs-stat-s ok en">${spent == null ? '' : 'ຍອດເງິນທີ່ໃຊ້ ' + formatKip(spent)}</div>
        </div>
        <div class="rs-stat">
          <div class="rs-stat-h"><span>ເຄຣດິດຄົງເຫຼືອ</span><i class="rs-stat-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/></svg></i></div>
          <div class="rs-stat-v en" id="rsRemain">${remain == null ? '-' : formatKip(remain)}</div>
          <div class="rs-stat-s">ພ້ອມສຳລັບການສັ່ງຊື້ຄັ້ງຕໍ່ໄປ</div>
        </div>
      </div>
      <div class="rs-keys-h">
        <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8"/><path d="m16 7 3 3"/></svg>ລາຍການລະຫັດທີ່ໄດ້ຮັບ</span>
        <b>${codes.length} ລາຍການ</b>
      </div>
      <div class="rs-keys">
        <div class="rs-keys-top">
          <span class="rs-ready"><i></i>ລະຫັດສິນຄ້າພ້ອມໃຊ້ງານ</span>
          <button type="button" class="rs-copyall" id="rsCopyAll">${ICO_COPY}<span>ຄັດລອກທັງໝົດ</span></button>
        </div>
        <div class="rs-keylist">
          <div class="rs-keylist-h"><span>ລະຫັດສິນຄ້າ</span><span>ກົດທີ່ລະຫັດເພື່ອຄັດລອກ</span></div>
          <ol>
            ${codes.map((c, i) => `
              <li><span class="rs-n">${i + 1}.</span>
                <button type="button" class="rs-key en" data-code="${escapeHtml(c)}">${escapeHtml(c)}<em class="rs-copied u-hidden">ຄັດລອກແລ້ວ</em></button>
              </li>`).join('')}
          </ol>
        </div>
      </div>
      <div class="rs-foot">
      <div class="rs-redirect" role="status">
        <div class="rs-redirect-t">ກຳລັງໄປໜ້າ "ປະຫວັດການສັ່ງຊື້" ໃນ <b id="rsCount">${RS_REDIRECT_SECONDS}</b> ວິ...
          <button type="button" class="rs-stay" id="rsStay">ຢູ່ໜ້ານີ້ຕໍ່</button></div>
        <div class="rs-bar"><i id="rsBar"></i></div>
      </div>
      <div class="rs-actions">
        <button type="button" class="rs-btn rs-more" id="rsMore"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/></svg>ສັ່ງຊື້ເພີ່ມ</button>
        <button type="button" class="rs-btn rs-done" id="rsDone">ເສັດສິ້ນ<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></button>
      </div>
      </div>
    `;
  }

  function rsGoHistory() { window.location.href = 'orders.html'; }

  async function showSuccessSheet(codes, total) {
    // ຍອດເງິນຄົງເຫຼືອ: ດຶງໃໝ່ຈາກ /api/me (ຖ້າບໍ່ໄດ້ ໃຊ້ຍອດກ່ອນຊື້ - ຍອດທີ່ຈ່າຍ)
    const before = cfBalance;
    let remain = null;
    try {
      const r = await fetch('/api/me', { cache: 'no-store', credentials: 'same-origin' });
      const d = await r.json();
      if (d && d.loggedIn && d.user) remain = Number(d.user.balance);
    } catch (e) {}
    if (remain == null && before != null) remain = Math.max(0, before - total);
    const spent = (before != null && remain != null && before >= remain) ? (before - remain) : total;

    csOpen(rsHTML(codes, spent, remain));
    csOverlay.dataset.lock = '1'; // ກົດພື້ນຫຼັງບໍ່ປິດ ເພື່ອບໍ່ໃຫ້ລະຫັດຫາຍໂດຍບໍ່ຕັ້ງໃຈ

    // --- ຄັດລອກ ---
    csScroll.querySelectorAll('.rs-key').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(btn.dataset.code); } catch (e) {}
        const tag = btn.querySelector('.rs-copied');
        tag.classList.remove('u-hidden');
        setTimeout(() => tag.classList.add('u-hidden'), 1400);
      });
    });
    const copyAll = document.getElementById('rsCopyAll');
    copyAll.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(codes.join('\n')); } catch (e) {}
      const t = copyAll.querySelector('span');
      t.textContent = 'ຄັດລອກແລ້ວ';
      setTimeout(() => { t.textContent = 'ຄັດລອກທັງໝົດ'; }, 1400);
    });

    // --- ນັບຖອຍຫຼັງ 30 ວິ (ຄິດຈາກເວລາສິ້ນສຸດ ບໍ່ຊ້າລົງເມື່ອແທັບຢູ່ພື້ນຫຼັງ) ---
    const endAt = Date.now() + RS_REDIRECT_SECONDS * 1000;
    const countEl = document.getElementById('rsCount');
    const barEl = document.getElementById('rsBar');
    const redirectBox = csScroll.querySelector('.rs-redirect');
    function tick() {
      const left = Math.max(0, endAt - Date.now());
      countEl.textContent = Math.ceil(left / 1000);
      barEl.style.width = (left / (RS_REDIRECT_SECONDS * 1000) * 100) + '%';
      if (left <= 0) { clearInterval(csRedirectTimer); rsGoHistory(); }
    }
    tick();
    csRedirectTimer = setInterval(tick, 250);
    document.getElementById('rsStay').addEventListener('click', () => {
      clearInterval(csRedirectTimer);
      redirectBox.classList.add('is-stopped');
      redirectBox.querySelector('.rs-redirect-t').innerHTML = 'ຢຸດນັບຖອຍຫຼັງແລ້ວ — ສາມາດເບິ່ງລະຫັດຄືນໄດ້ທີ່ໜ້າ "ປະຫວັດການສັ່ງຊື້"';
    });

    // --- ປຸ່ມ ---
    document.getElementById('rsDone').addEventListener('click', rsGoHistory);
    document.getElementById('rsMore').addEventListener('click', () => { csClose(); window.location.reload(); });
    document.getElementById('rsClose').addEventListener('click', rsGoHistory);
  }

  function showErrorSheet(message, partialCodes) {
    csOpen(csErrorHTML(message, partialCodes));
    document.getElementById('csCloseBtn').addEventListener('click', () => {
      csClose();
      window.location.reload();
    });
    const historyBtn = document.getElementById('csHistoryBtn');
    if (historyBtn) historyBtn.addEventListener('click', () => { window.location.href = 'orders.html'; });
  }

  let product = null;
  let durations = [];       // ລາຍການໄລຍະເວລາ (ຫຼືລາຍການດຽວ ຖ້າສິນຄ້າບໍ່ມີໄລຍະເວລາ)
  let selectedIndex = 0;
  let qty = 1;
  let resellerActive = false; // true ຫຼັງຈາກ applyResellerPricing() ພົບວ່າຄົນນີ້ເປັນຕົວແທນ
  let coupon = null;          // { code, type: 'percent'|'fixed', value, remaining } ຫຼັງ validate ຜ່ານ
  let couponChecking = false;

  function formatKip(n) { return window.StorefrontData.formatKip(n); }

  function currentDuration() { return durations[selectedIndex] || null; }

  /* ---------- ໂຄ້ດສ່ວນຫຼຸດ ----------
     ສ່ວນຫຼຸດຄິດ "ຕໍ່ອັນ" (ຕາມທີ່ແອດມິນຕັ້ງ: ລົດ X ຕໍ່ອັນ) ແລະ 1 ອໍເດີ = 1 ການໃຊ້ສິດ
     ຖ້າຊື້ຫຼາຍກວ່າສິດທີ່ເຫຼືອ ຈະລົດສະເພາະ N ອັນທຳອິດ (ສ່ວນທີ່ເຫຼືອຄິດລາຄາເຕັມ)
     ຕົວເລກຝັ່ງນີ້ເປັນການຄາດຄະເນເພື່ອສະແດງ — ຍອດຈິງທີ່ຫັກເງິນຄິດໂດຍ purchase_product ຝັ່ງເຊີບເວີ */
  function discountPerUnit(unitPrice) {
    if (!coupon) return 0;
    const v = Number(coupon.value) || 0;
    const off = coupon.type === 'percent'
      ? Math.round(unitPrice * Math.min(v, 100) / 100)
      : v;
    return Math.max(0, Math.min(off, unitPrice));
  }

  function couponUnits() {
    return coupon ? Math.max(0, Math.min(qty, Number(coupon.remaining) || 0)) : 0;
  }

  function couponLabel() {
    if (!coupon) return '';
    return coupon.type === 'percent' ? `${coupon.value}%` : formatKip(coupon.value);
  }

  function setCouponMsg(kind, html) {
    couponMsg.className = 'coupon-msg' + (html ? ' show ' + kind : '');
    couponMsg.innerHTML = html || '';
  }

  function renderCouponState() {
    const applied = !!coupon;
    couponInput.readOnly = applied;
    couponInput.value = applied ? coupon.code : couponInput.value;
    couponField.classList.toggle('is-ok', applied);
    couponBtn.textContent = applied ? 'ຍົກເລີກ' : 'ໃຊ້ໂຄ້ດ';
    couponBtn.classList.toggle('is-remove', applied);
    couponBtn.disabled = couponChecking;

    if (!applied) return;
    const units = couponUnits();
    const unitPrice = currentDuration() ? currentDuration().price : 0;
    const off = discountPerUnit(unitPrice) * units;
    let html = `ໃຊ້ໂຄ້ດ <b class="en">${escapeHtml(coupon.code)}</b> ແລ້ວ — ລົດ ${escapeHtml(couponLabel())} ຕໍ່ອັນ`;
    if (off > 0) html += ` (ປະຢັດ ${escapeHtml(formatKip(off))})`;
    if (qty > coupon.remaining) {
      html += `<br>ໂຄ້ດນີ້ໃຊ້ໄດ້ອີກ ${coupon.remaining} ຄັ້ງ — ຈະລົດສະເພາະ ${coupon.remaining} ອັນທຳອິດ`;
    }
    setCouponMsg('ok', html);
  }

  function clearCoupon(silent) {
    coupon = null;
    couponInput.value = '';
    couponInput.readOnly = false;
    if (!silent) setCouponMsg('', '');
    renderSummary();
  }

  function couponFail(message, loginLink) {
    couponField.classList.remove('is-error'); void couponField.offsetWidth;
    couponField.classList.add('is-error');
    setTimeout(() => couponField.classList.remove('is-error'), 500);
    let html = escapeHtml(message);
    if (loginLink) {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      html += ` <a href="/login.html?next=${next}">ເຂົ້າສູ່ລະບົບ</a>`;
    }
    setCouponMsg('err', html);
  }

  async function applyCoupon() {
    if (couponChecking) return;
    if (resellerActive) { couponFail('ຕົວແທນບໍ່ສາມາດໃຊ້ໂຄ້ດສ່ວນຫຼຸດໄດ້'); return; }
    const code = couponInput.value.trim().toUpperCase();
    if (!code) { couponFail('ກະລຸນາໃສ່ໂຄ້ດສ່ວນຫຼຸດ'); couponInput.focus(); return; }
    if (!/^[A-Z0-9_-]{2,32}$/.test(code)) { couponFail('ໂຄ້ດບໍ່ຖືກຕ້ອງ ຫຼືໝົດອາຍຸແລ້ວ'); return; }

    couponChecking = true;
    couponBtn.disabled = true;
    couponBtn.textContent = 'ກຳລັງກວດ...';
    setCouponMsg('', '');
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data.requireLogin) {
        couponFail('ກະລຸນາລ໋ອກອິນກ່ອນໃຊ້ໂຄ້ດສ່ວນຫຼຸດ', true);
        return;
      }
      if (!res.ok || !data.ok) {
        couponFail(data.error || 'ກວດໂຄ້ດບໍ່ສຳເລັດ ລອງໃໝ່ພາຍຫຼັງ');
        return;
      }
      coupon = {
        code: data.code || code,
        type: data.type === 'percent' ? 'percent' : 'fixed',
        value: Number(data.value) || 0,
        remaining: Math.max(0, Number(data.remaining) || 0),
      };
    } catch (err) {
      console.error('product.js: validate coupon failed', err);
      couponFail('ເຊື່ອມຕໍ່ບໍ່ໄດ້ ກະລຸນາລອງໃໝ່');
      return;
    } finally {
      couponChecking = false;
      couponBtn.disabled = false;
      couponBtn.textContent = coupon ? 'ຍົກເລີກ' : 'ໃຊ້ໂຄ້ດ';
    }
    renderSummary();
  }

  couponBtn.addEventListener('click', () => {
    if (coupon) clearCoupon(); else applyCoupon();
  });
  couponInput.addEventListener('input', () => {
    couponInput.value = couponInput.value.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase();
    if (couponMsg.classList.contains('err')) setCouponMsg('', '');
  });
  couponInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (!coupon) applyCoupon(); }
  });

  function renderBadges() {
    const d = currentDuration();
    const stock = d ? d.stock : 0;
    const cats = String(product.category || '').split('|').map((c) => c.trim()).filter(Boolean);
    const elCat = document.getElementById('ppCat');
    const elStock = document.getElementById('ppStock');
    const elStatus = document.getElementById('ppStatus');
    if (elCat) elCat.textContent = cats.join(' • ') || '-';
    if (elStock) elStock.textContent = stock > 0 ? String(stock) : '0';
    if (elStatus) {
      const ok = !product.paused && stock > 0;
      const txt = product.paused ? 'ຢຸດຂາຍຊົ່ວຄາວ' : (stock > 0 ? 'ພ້ອມຂາຍ' : 'ບໍ່ພ້ອມຂາຍ');
      elStatus.className = 'v ' + (ok ? 'ready' : 'out');
      elStatus.innerHTML = '<i class="pp-dot"></i><span>' + txt + '</span>';
    }
  }

  function renderOptions() {
    const ppFrom = document.getElementById('ppFrom');
    const ppChip = document.getElementById('ppOptChip');
    if (!product.duration_enabled) {
      optionsSection.classList.add('u-hidden'); optionsSection.style.display = 'none';
      if (ppChip) ppChip.style.display = 'none';
      if (ppFrom && currentDuration()) ppFrom.textContent = formatKip(currentDuration().price);
      return;
    }
    if (ppChip) ppChip.style.display = '';
    const ppChipT = document.getElementById('ppOptChipT');
    if (ppChipT) ppChipT.textContent = durations.length + ' ຕົວເລືອກ';
    if (ppFrom && durations.length) ppFrom.textContent = formatKip(Math.min(...durations.map((x) => x.price)));
    optionsSection.classList.remove('u-hidden'); optionsSection.style.display = 'block';
    optCount.textContent = durations.length;
    optList.innerHTML = durations.map((d, i) => {
      const outOfStock = !(d.stock > 0);
      return `
      <button type="button" class="opt-card ${i === selectedIndex ? 'selected' : ''}" data-i="${i}" ${outOfStock ? 'disabled' : ''}>
        <span class="opt-name">${escapeHtml(d.label)}</span>
        <span class="opt-price">${d.orig != null ? `<s class="pp-old">${formatKip(d.orig)}</s> ` : ''}${formatKip(d.price)}</span>
      </button>
    `;
    }).join('');

    // ແຖບລຸ່ມ: ຕົວເລືອກທີ່ເລືອກ · ສະຖານະ · ຈຳນວນຄົງເຫຼືອ
    const optFoot = document.getElementById('optFoot');
    const cur = durations[selectedIndex];
    if (optFoot && cur) {
      optFoot.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/></svg>
        <span>${escapeHtml(cur.label)} · ${cur.stock > 0 ? `ພ້ອມສົ່ງ ເຫຼືອ ${cur.stock}` : 'ໝົດແລ້ວ'}</span>`;
    }

    optList.querySelectorAll('.opt-card').forEach((el) => {
      el.addEventListener('click', () => {
        if (el.disabled) return;
        selectedIndex = Number(el.dataset.i);
        qty = 1;
        renderOptions();
        renderBadges();
        renderSummary();
      });
    });
  }

  function renderSummary() {
    const d = currentDuration();
    const price = d ? d.price : 0;
    const stock = d ? d.stock : 0;

    selectedLabel.textContent = d && product.duration_enabled ? d.label : '';
    priceValue.textContent = formatKip(price);
    priceValue.classList.toggle('is-reseller-glow', resellerActive);
    const oldPromoEl = priceValue.parentElement && priceValue.parentElement.querySelector('.pp-old-sum');
    if (oldPromoEl) oldPromoEl.remove();
    const oldPctEl = priceValue.parentElement && priceValue.parentElement.querySelector('.pp-pct-pill');
    if (oldPctEl) oldPctEl.remove();
    if (d && d.orig != null && d.orig > d.price) {
      const o = document.createElement('s');
      o.className = 'pp-old pp-old-sum';
      o.textContent = formatKip(d.orig);
      priceValue.insertAdjacentElement('beforebegin', o);
      const pct = window.StorefrontData.discountPct(d.orig, d.price);
      if (pct >= 1) {
        const pill = document.createElement('span');
        pill.className = 'pp-pct-pill';
        pill.textContent = `-${pct}%`;
        priceValue.insertAdjacentElement('beforebegin', pill);
      }
    }
    priceValue.nextElementSibling?.classList?.contains('reseller-price-tag') && priceValue.nextElementSibling.remove();
    if (resellerActive) {
      const tag = document.createElement('span');
      tag.className = 'reseller-price-tag';
      tag.textContent = 'ລາຄາຕົວແທນ';
      tag.style.cssText = 'display:inline-block;margin-left:8px;font-size:11px;font-weight:700;color:var(--red-glow,#ff0001);border:1px solid var(--red-glow,#ff0001);border-radius:6px;padding:2px 7px;vertical-align:middle;text-shadow:0 0 6px rgba(255,0,1,.5);';
      priceValue.insertAdjacentElement('afterend', tag);
    }
    const fullTotal = price * qty;
    const couponOff = discountPerUnit(price) * couponUnits();
    totalValue.textContent = formatKip(Math.max(0, fullTotal - couponOff));
    if (totalOld) {
      totalOld.textContent = formatKip(fullTotal);
      totalOld.classList.toggle('u-hidden', couponOff <= 0);
    }
    qtyValue.textContent = qty;
    renderCouponState();

    const buyable = !product.paused && stock > 0;
    if (!buyable) {
      stockNote.textContent = product.paused ? 'ສິນຄ້ານີ້ຢຸດຂາຍຊົ່ວຄາວ' : 'ສິນຄ້ານີ້ໝົດສະຕັອກ';
    } else {
      stockNote.textContent = `ຄົງເຫຼືອ ${stock} ອັນ ໃນຕົວເລືອກນີ້`;
    }

    qtyMinus.disabled = qty <= 1;
    qtyPlus.disabled = !buyable || qty >= stock;
    buyBtn.disabled = !buyable;
    renderConfirm(); // ຊິງຄ໌ປ໊ອບອັບຢືນຢັນ (ຖ້າເປີດຢູ່)
  }

  qtyMinus.addEventListener('click', () => { if (qty > 1) { qty--; renderSummary(); } });
  qtyPlus.addEventListener('click', () => {
    const d = currentDuration();
    if (d && qty < d.stock) { qty++; renderSummary(); }
  });

  async function purchaseOne(couponCode) {
    const d = currentDuration();
    const payload = {
      productId: product.id,
      durationId: product.duration_enabled ? d.id : null,
    };
    if (couponCode) payload.couponCode = couponCode;
    const send = async () => {
      const r = await fetch('/api/orders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      return { res: r, data: await r.json().catch(() => ({})) };
    };
    let { res, data } = await send();
    // เซิร์ฟเวอร์บอก retryable = ล้มก่อนถึงขั้นหักเงิน/ออกรหัส จึงลองใหม่เองอัตโนมัติ 1 ครั้งได้อย่างปลอดภัย
    if (data && data.retryable) {
      await new Promise((r) => setTimeout(r, 600));
      ({ res, data } = await send());
    }

    if (res.status === 401 || data.requireLogin) {
      { const _n = window.location.pathname + window.location.search; if (window.LoginModal) window.LoginModal.open({ tab: 'login', next: _n }); else window.location.href = '/login.html?next=' + encodeURIComponent(_n); }
      throw new Error('__redirecting__');
    }
    if (!res.ok || !data.ok) {
      const e = new Error(data.error || 'ສັ່ງຊື້ບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ');
      e.code = data.code || null;
      throw e;
    }
    return data.code;
  }

  // กด "ຊື້ເລີຍ" -> เปิดป๊อปอัพยืนยัน (cfOpen) / กด "ຢືນຢັນການສັ່ງຊື້" ในป๊อปอัพ -> startPurchase() สั่งซื้อจริง
  async function startPurchase() {
    if (buyBtn.disabled || cfBusy) return;
    if (window.LoginSuccess) window.LoginSuccess.unlock(); // ปลดล็อกเสียงตอนกดปุ่ม (เบราว์เซอร์บังคับ)
    cfSetBusy(true, 'ກຳລັງສັ່ງຊື້...');
    const wantQty = qty;
    buyBtn.disabled = true;
    qtyMinus.disabled = true;
    qtyPlus.disabled = true;

    const codes = [];
    const unitPrice = currentDuration() ? currentDuration().price : 0;
    // ໂຄ້ດສ່ວນຫຼຸດ: ສົ່ງສະເພາະ N ອັນທຳອິດ (N = ສິດທີ່ເຫຼືອ) ອັນທີ່ເກີນຄິດລາຄາເຕັມ ບໍ່ໃຫ້ຕິດ COUPON_USER_LIMIT
    const couponCode = (coupon && !resellerActive) ? coupon.code : null;
    const couponN = couponUnits();
    qtyMinus.disabled = true;
    couponBtn.disabled = true;
    couponInput.readOnly = true;
    try {
      for (let i = 0; i < wantQty; i++) {
        const progressTxt = wantQty > 1 ? `ກຳລັງສັ່ງຊື້... (${i + 1}/${wantQty})` : 'ກຳລັງສັ່ງຊື້...';
        buyBtnText.textContent = progressTxt;
        cfSetBusy(true, progressTxt);
        const code = await purchaseOne(i < couponN ? couponCode : null);
        codes.push(code);
      }
      cfClose(true);
      showSuccessSheet(codes, unitPrice * codes.length);
      if (window.LoginSuccess) window.LoginSuccess.ding(); // เสียงตอนซื้อสำเร็จ
    } catch (err) {
      cfClose(true);
      if (err && err.message === '__redirecting__') {
        // เปิดหน้าล็อกอินแล้ว — คืนสถานะปุ่มให้กดซื้อต่อได้เมื่อกลับมา
        buyBtnText.textContent = 'ຊື້ເລີຍ';
        couponBtn.disabled = false;
        renderSummary();
        return;
      }
      console.error('purchase failed:', err);
      // เสียงเตือนเฉพาะกรณีเงินไม่พอ (ดูจาก code ที่เซิร์ฟเวอร์ส่งมา หรือข้อความ "ບໍ່ພຽງພໍ")
      if (window.LoginSuccess && err && (err.code === 'INSUFFICIENT_BALANCE' || /ບໍ່ພຽງພໍ|ບໍ່ພໍ/.test(err.message || ''))) {
        window.LoginSuccess.error();
      }
      if (codes.length) {
        showErrorSheet(`ຊື້ໄດ້ ${codes.length}/${wantQty} ອັນ ກ່ອນຈະຕິດຂັດ — ${err.message}`, codes);
      } else {
        showErrorSheet(err.message || 'ສິນຄ້ານີ້ອາດໝົດສະຕັອກ ຫຼືເກີດຂໍ້ຜິດພາດຊົ່ວຄາວ');
      }
    }
  }

  /* =========================================================
     ປ໊ອບອັບຢືນຢັນການສັ່ງຊື້ (cf-*)
     - ໃຊ້ qty / ລາຄາ / ໂຄ້ດສ່ວນຫຼຸດ ຕົວດຽວກັນກັບໜ້າ (ສະແດງເປັນການຄາດຄະເນ — ຍອດຈິງຄິດຝັ່ງເຊີບເວີ)
     - ຍອດເງິນດຶງຈາກ /api/me ທຸກຄັ້ງທີ່ເປີດ; ຖ້າຍອດບໍ່ພໍພຽງແຕ່ເຕືອນ ບໍ່ບລັອກ (ໃຫ້ເຊີບເວີຕັດສິນ)
     ========================================================= */
  const cfOverlay = document.getElementById('cfOverlay');
  const cfEl = (id) => document.getElementById(id);
  const cfThumb = cfEl('cfThumb'), cfThumbImg = cfEl('cfThumbImg');
  const cfName = cfEl('cfName'), cfStock = cfEl('cfStock');
  const cfMinus = cfEl('cfMinus'), cfPlus = cfEl('cfPlus'), cfQty = cfEl('cfQty');
  const cfUnit = cfEl('cfUnit'), cfQtyLine = cfEl('cfQtyLine');
  const cfDiscRow = cfEl('cfDiscRow'), cfDisc = cfEl('cfDisc');
  const cfTotal = cfEl('cfTotal'), cfBal = cfEl('cfBal'), cfWarn = cfEl('cfWarn');
  const cfCancel = cfEl('cfCancel'), cfOk = cfEl('cfOk'), cfOkText = cfEl('cfOkText'), cfSpin = cfEl('cfSpin');
  let cfBusy = false;
  let cfBalance = null;    // null = ບໍ່ຮູ້ (ຍັງໂຫຼດ / ຍັງບໍ່ລ໊ອກອິນ)
  let cfLoggedIn = null;   // null = ຍັງບໍ່ຮູ້
  let cfLastFocus = null;
  let cfLoadId = 0;

  function cfSetBusy(on, text) {
    cfBusy = on;
    cfSpin.classList.toggle('u-hidden', !on);
    cfOkText.textContent = on ? (text || 'ກຳລັງສັ່ງຊື້...') : 'ຢືນຢັນການສັ່ງຊື້';
    cfOk.disabled = on;
    cfCancel.disabled = on;
    cfEl('cfClose').disabled = on;
    renderConfirm();
  }

  function renderConfirm() {
    if (!cfOverlay.classList.contains('open')) return;
    const d = currentDuration();
    const price = d ? d.price : 0;
    const stock = d ? d.stock : 0;
    const full = price * qty;
    const off = discountPerUnit(price) * couponUnits();
    const total = Math.max(0, full - off);

    cfName.textContent = (product.name || '') + (product.duration_enabled && d && d.label ? ' · ' + d.label : '');
    cfStock.textContent = `ສະຕັອກຄົງເຫຼືອ ${stock} ອັນ`;
    cfQty.textContent = qty;
    cfQtyLine.textContent = `${qty} ອັນ`;
    cfUnit.textContent = formatKip(price);
    cfDiscRow.classList.toggle('u-hidden', !(off > 0));
    cfDisc.textContent = off > 0 ? `− ${formatKip(off)}` : '';
    cfTotal.textContent = formatKip(total);
    cfMinus.disabled = cfBusy || qty <= 1;
    cfPlus.disabled = cfBusy || qty >= stock;

    const low = cfBalance != null && cfBalance < total;
    cfBal.classList.toggle('is-low', low);
    if (cfBalance != null) cfBal.textContent = formatKip(cfBalance);
    else cfBal.textContent = cfLoggedIn === false ? 'ຍັງບໍ່ໄດ້ເຂົ້າສູ່ລະບົບ' : '...';

    if (low) {
      cfWarn.innerHTML = 'ຍອດເງິນບໍ່ພຽງພໍ — <a href="topup.html">ເຕີມເງິນ</a>';
    } else if (cfLoggedIn === false) {
      cfWarn.textContent = 'ກະລຸນາເຂົ້າສູ່ລະບົບກ່ອນສັ່ງຊື້';
    } else {
      cfWarn.textContent = '';
    }
    cfWarn.classList.toggle('u-hidden', !cfWarn.textContent);
  }

  async function cfLoadBalance() {
    const myId = ++cfLoadId;
    cfBalance = null; cfLoggedIn = null;
    try {
      const r = await fetch('/api/me', { cache: 'no-store', credentials: 'same-origin' });
      const data = await r.json();
      if (myId !== cfLoadId) return;
      if (data && data.loggedIn && data.user) { cfLoggedIn = true; cfBalance = Number(data.user.balance) || 0; }
      else { cfLoggedIn = false; }
    } catch (e) {
      if (myId !== cfLoadId) return;
      cfLoggedIn = null; // ໂຫຼດບໍ່ໄດ້ — ບໍ່ເຕືອນຫຍັງ ປ່ອຍໃຫ້ເຊີບເວີຕັດສິນຕອນສັ່ງຊື້
    }
    renderConfirm();
  }

  function cfOpen() {
    if (buyBtn.disabled || !product) return;
    if (window.LoginSuccess) window.LoginSuccess.unlock();
    cfLastFocus = document.activeElement;
    const heroLogo = (window.StorefrontData.storeLogoUrl && window.StorefrontData.storeLogoUrl()) || '';
    const imgSrc = product.image_url || heroLogo;
    if (imgSrc) { cfThumbImg.src = imgSrc; cfThumbImg.classList.remove('u-hidden'); cfThumb.classList.add('has-img'); }
    else { cfThumbImg.classList.add('u-hidden'); cfThumb.classList.remove('has-img'); }
    cfBusy = false;
    cfSpin.classList.add('u-hidden');
    cfOkText.textContent = 'ຢືນຢັນການສັ່ງຊື້';
    cfOk.disabled = false; cfCancel.disabled = false; cfEl('cfClose').disabled = false;
    cfOverlay.classList.add('open');
    cfOverlay.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    renderConfirm();
    cfLoadBalance();
    setTimeout(() => { try { cfOk.focus({ preventScroll: true }); } catch (e) {} }, 60);
  }

  function cfClose(force) {
    if (cfBusy && !force) return;
    cfBusy = false;
    cfLoadId++;
    cfOverlay.classList.remove('open');
    cfOverlay.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (cfLastFocus && cfLastFocus.focus && !force) { try { cfLastFocus.focus({ preventScroll: true }); } catch (e) {} }
    cfLastFocus = null;
  }

  buyBtn.addEventListener('click', cfOpen);
  cfOk.addEventListener('click', startPurchase);
  cfCancel.addEventListener('click', () => cfClose());
  cfEl('cfClose').addEventListener('click', () => cfClose());
  cfOverlay.addEventListener('click', (e) => { if (e.target === cfOverlay) cfClose(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cfOverlay.classList.contains('open')) cfClose();
  });
  cfMinus.addEventListener('click', () => { if (!cfBusy && qty > 1) { qty--; renderSummary(); } });
  cfPlus.addEventListener('click', () => {
    const d = currentDuration();
    if (!cfBusy && d && qty < d.stock) { qty++; renderSummary(); }
  });

  window.StorefrontData.fetchData()
    .then((data) => {
      const { name } = window.StorefrontData.applyStoreBranding(data.store);
      product = (data.products || []).find((p) => String(p.id) === String(pid));

      if (!product) {
        showError('ບໍ່ພົບສິນຄ້ານີ້ (ອາດຖືກລຶບ/ເຊື່ອງໄປແລ້ວ)');
        return;
      }

      document.title = `${product.name} — ${name}`;
      prodTitle.textContent = product.name || '';
      if (breadcrumbCurrent) breadcrumbCurrent.textContent = product.name || '';

      // ---- Breadcrumb ระดับกลาง (หมวดหมู่): เอาชื่อหมวดจริงจาก ?cat= ถ้ามี ไม่งั้นใช้ product.category ----
      const catIndexParam = params.get('cat');
      const categoryFromIndex = catIndexParam
        ? window.StorefrontData.categoryByIndex(data, Number(catIndexParam))
        : null;
      const breadcrumbCatName = (categoryFromIndex && categoryFromIndex.name) || String(product.category || '').split('|')[0].trim() || '';
      // ถ้าเข้าหน้านี้โดยไม่มี ?cat= (เช่นมาจากหน้าแรก) ให้หาเลขหมวดจากชื่อหมวดของสินค้าเอง
      // เพื่อให้ปุ่มย้อนกลับพาไปหน้าหมวด (เช่น Ad & iOS) ก่อนเสมอ
      const matchedCat = (data.categories || []).find((c) => c && c.name && c.name === breadcrumbCatName);
      const resolvedCatIndex = catIndexParam || (matchedCat ? String(matchedCat.index) : '');
      if (breadcrumbCatName && breadcrumbCatLink && breadcrumbCatSep) {
        breadcrumbCatLink.textContent = breadcrumbCatName;
        breadcrumbCatLink.href = resolvedCatIndex
          ? `category.html?cat=${encodeURIComponent(resolvedCatIndex)}`
          : 'categories.html';
        breadcrumbCatLink.style.display = '';
        breadcrumbCatSep.style.display = '';
        breadcrumbCatLink.classList.remove('u-hidden');
        breadcrumbCatSep.classList.remove('u-hidden');
      }

      // รูปหัวหน้า: ต้องถอดคลาส u-hidden ออกด้วย (body.product-page .u-hidden เป็น !important จึงซ่อนรูปตลอดถ้าไม่ถอด)
      // ไม่มีรูปสินค้า -> ใช้โลโก้ร้านแทน
      const heroLogo = (window.StorefrontData.storeLogoUrl && window.StorefrontData.storeLogoUrl()) || '';
      const heroSrc = product.image_url || heroLogo;
      if (heroSrc) {
        prodImg.src = heroSrc;
        prodImg.alt = product.name || '';
        if (product.image_url) fitHeroImage(product.image_url); // ตัดขอบดำ/ขอบว่างรอบรูปออก ให้รูปเต็มการ์ด
        else prodImg.classList.add('is-logo-fallback');
        prodImg.classList.remove('u-hidden');
        prodImg.style.display = 'block';
        prodImgPlaceholder.style.display = 'none';
      }

      const descText = (product.description || '').trim();
      if (prodDescBox) {
        if (/<[a-z][\s\S]*>/i.test(descText)) {
          // คำอธิบายที่เขียนจากตัวแก้ไข HTML (shop-products) — ล้าง script/on*/javascript: ก่อนแสดง
          const tpl = document.createElement('template'); tpl.innerHTML = descText;
          tpl.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form').forEach((n) => n.remove());
          tpl.content.querySelectorAll('*').forEach((n) => [...n.attributes].forEach((a) => {
            if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
          }));
          prodDescBox.replaceChildren(tpl.content);
        } else {
          prodDescBox.textContent = descText || 'ບໍ່ມີລາຍລະອຽດສິນຄ້າ';
        }
        prodDescBox.classList.toggle('is-empty', !descText);
      }

      // ໝາຍເຫດ: ຄ່າກັບໄປ — ຖ້າມາຈາກ category.html?cat=N ໃຫ້ກັບໄປໝວດນັ້ນເລີຍ ບໍ່ແມ່ນໜ້າຫຼັກ
      const backCat = resolvedCatIndex;
      if (backCat) backLink.href = `category.html?cat=${encodeURIComponent(backCat)}`;

      if (product.duration_enabled) {
        durations = (product.durations || []).map((d) => ({ id: d.id, label: d.label, price: d.price, resellerPrice: d.resellerPrice, resellerPrice2: d.resellerPrice2, stock: d.stock || 0 }));
        // ເລືອກໄລຍະທຳອິດທີ່ຍັງມີສະຕັອກເປັນຄ່າເລີ່ມຕົ້ນ (ຖ້າມີ)
        const firstInStock = durations.findIndex((d) => d.stock > 0);
        selectedIndex = firstInStock >= 0 ? firstInStock : 0;
      } else {
        durations = [{ id: null, label: null, price: Number(product.price) || 0, resellerPrice: product.resellerPrice, resellerPrice2: product.resellerPrice2, stock: product.stock || 0 }];
        selectedIndex = 0;
      }

      // โปรโมชั่น: ลูกค้าทั่วไปได้ราคาโปร (ตัวแทนจะถูกคืนเป็นราคาตัวแทนใน applyResellerPricing)
      // d.orig = ราคาปกติ (ไว้ขีดทับ) — ราคาที่หักจริงคิดใน SQL get_effective_price ตรงกับสูตรนี้
      if (product.promos && product.promos.length) {
        durations.forEach((d) => {
          const np = window.StorefrontData.promoPrice(d.price, product.promos, product.duration_enabled ? d.id : null);
          if (np < d.price) { d.orig = d.price; d.price = np; }
        });
      }

      loadingState.style.display = 'none';
      // body.product-page .u-hidden เป็น display:none !important -> ต้องถอดคลาสออก ไม่งั้น style inline ไม่มีผล (หน้ายืนยันสั่งซื้อไม่โผล่)
      prodContent.classList.remove('u-hidden');
      prodContent.style.display = 'block';

      renderBadges();
      renderOptions();
      renderSummary();

      // ---- เช็คว่าคนที่ login อยู่เป็นตัวแทนไหม ถ้าใช่ คำนวณราคาตัวแทนมาทับราคาปกติ ----
      applyResellerPricing();
    })
    .catch((err) => {
      console.error('product.js: fetchData failed', err);
      showError('ດຶງຂໍ້ມູນສິນຄ້າບໍ່ສຳເລັດ, ກະລຸນາໂຫຼດໜ້ານີ້ໃໝ່ພາຍຫຼັງ');
    });

  async function applyResellerPricing() {
    try {
      const info = await window.StorefrontData.fetchResellerInfo();
      if (!info.isReseller) { if (couponBox) couponBox.style.visibility = ''; return; }

      durations.forEach((d) => {
        if (d.orig != null) { d.price = d.orig; d.orig = null; } // ตัวแทนไม่ได้ราคาโปร
        d.price = window.StorefrontData.effectivePrice(d.price, d.resellerPrice, info, { productId: product && product.id, durationId: product && product.duration_enabled ? d.id : null, resellerPrice2: d.resellerPrice2 });
      });

      resellerActive = true;
      // ຕົວແທນ: ບໍ່ມີຊ່ອງໂຄ້ດສ່ວນຫຼຸດເລີຍ
      clearCoupon(true);
      if (couponBox) couponBox.style.display = 'none';
      document.querySelector('.prod-hero')?.classList.add('is-reseller');
      renderOptions();
      renderSummary();
    } catch (err) {
      console.error('product.js: ດຶງລາຄາຕົວແທນບໍ່ສຳເລັດ', err);
      if (couponBox && !resellerActive) couponBox.style.visibility = '';
    }
  }
});
