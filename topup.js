/* ---------- helper: บีบรูปที่ใหญ่เกินก่อนอัปโหลด ----------
   Netlify Functions รับ request ได้ไม่เกิน ~6MB (รูปที่ส่งแบบไฟล์จะกินราว 4.5MB จริง)
   รูปจากมือถือมักใหญ่กว่านั้น จึงย่อ/บีบใน browser ก่อนส่งเสมอถ้าไฟล์ใหญ่เกิน 3.5MB
   ถ้าบีบไม่สำเร็จด้วยเหตุใดก็ตาม จะส่งไฟล์เดิมไปตามปกติ (ไม่ทำให้ flow เดิมพัง) */
async function compressImageIfLarge(file, maxBytes) {
  const LIMIT = maxBytes || 3.5 * 1024 * 1024;
  try {
    if (!file || !file.type || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    if (file.size <= LIMIT) return file;

    const bitmapUrl = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = bitmapUrl;
    });
    URL.revokeObjectURL(bitmapUrl);

    const isPng = file.type === 'image/png';
    let maxDim = 2000;
    let quality = 0.85;
    for (let attempt = 0; attempt < 5; attempt++) {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);

      // PNG อาจโปร่งใส -> ลอง webp ก่อน (รองรับ alpha) ที่เหลือใช้ jpeg
      const wantType = isPng ? 'image/webp' : 'image/jpeg';
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, wantType, quality));
      if (blob && blob.type === wantType && blob.size > 0 && blob.size <= LIMIT) {
        const ext = wantType === 'image/webp' ? 'webp' : 'jpg';
        const base = (file.name || 'image').replace(/\.[^.]+$/, '');
        return new File([blob], `${base}.${ext}`, { type: wantType });
      }
      maxDim = Math.round(maxDim * 0.75);
      quality = Math.max(0.6, quality - 0.05);
    }
  } catch (err) {
    console.warn('compressImageIfLarge: บีบรูปไม่สำเร็จ ใช้ไฟล์เดิม', err);
  }
  return file;
}

/* =========================================================
   topup.js — ການເຮັດວຽກຂອງໜ້າ topup.html
   1) ເລືອກທະນາຄານ + ຈຳນວນເງິນ (preset ຫຼືພິມເອງ)
   2) ສ້າງ QR (ຮ້ອງ API) + ອັບໂຫຼດສະລິບ
   3) ຢືນຢັນການໂອນ -> ໜ້າລໍຖ້າກວດສອບ

   ໝາຍເຫດ: ຈຸດທີ່ໝາຍ TODO ຍັງເປັນ client-side stub ຢູ່ — ໃຫ້ຕໍ່ກັບ backend
   ຈິງ (Worker ໃນ src/index.js) ເມື່ອທ່ານພ້ອມ:
     - POST /api/topup/create   -> ສ້າງລາຍການເຕີມເງິນ + ຄືນ QR ຮັບເງິນ
     - POST /api/topup/confirm  -> ອັບໂຫຼດສະລິບ + ຢືນຢັນລາຍການ
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {

  const stepAmount = document.querySelector('#topupStepAmount');
  const stepPay = document.querySelector('#topupStepPay');
  const stepWaiting = document.querySelector('#topupStepWaiting');
  if (!stepAmount || !stepPay || !stepWaiting) return; // ไม่ใช่หน้า topup

  // ชื่อร้าน/โลโก้/แถบประกาศ — หน้านี้เคยลืมเรียก ทำให้ชื่อร้านไม่ขึ้นและโลโก้ท้ายหน้าว่างเปล่า
  if (window.StorefrontData) {
    window.StorefrontData.fetchData()
      .then((data) => window.StorefrontData.applyStoreBranding(data.store))
      .catch((err) => console.error('topup.js: applyStoreBranding failed', err));
  }

  const methods = document.querySelectorAll('.topup-method');
  const bankTitle = document.querySelector('#topupBankTitle');
  const bankDesc = document.querySelector('#topupBankDesc');
  const presetsBox = document.querySelector('#topupPresets');
  const presets = document.querySelectorAll('.topup-preset');
  const firstPreset = document.querySelector('.topup-preset.first');
  const pickerHint = document.querySelector('#topupPickerHint');
  const sumValueEl = document.querySelector('#topupSumValue');
  const createQrBtn = document.querySelector('#topupCreateQrBtn');

  const payAmountEl = document.querySelector('#topupPayAmount');
  const qrBox = document.querySelector('#topupQrBox');
  const uploadLabel = document.querySelector('#topupUploadLabel');
  const slipInput = document.querySelector('#topupSlipInput');
  const slipName = document.querySelector('#topupSlipName');
  const uploadIcon = document.querySelector('#topupUploadIcon');
  const uploadPreviewImg = document.querySelector('#topupUploadPreviewImg');
  const confirmBtn = document.querySelector('#topupConfirmBtn');

  const refEl = document.querySelector('#topupRef');
  const waitAmountEl = document.querySelector('#topupWaitAmount');

  // ---- ອົງປະກອບການ໌ດ "ລໍຖ້າກວດສອບ" ແບບ premium + realtime (ເບິ່ງ topup-waiting.css) ----
  const tuwCard = document.querySelector('#tuwCard');
  const tuwIcon = document.querySelector('#tuwIcon');
  const tuwHeadline = document.querySelector('#tuwHeadline');
  const tuwSub = document.querySelector('#tuwSub');
  const tuwStatusChip = document.querySelector('#tuwStatusChip');
  const tuwNode2 = document.querySelector('#tuwNode2');
  const tuwNode3 = document.querySelector('#tuwNode3');
  const tuwLine2 = document.querySelector('#tuwLine2');
  const tuwStep2Label = document.querySelector('#tuwStep2Label');
  const tuwToast = document.querySelector('#tuwToast');
  const tuwToastIcon = document.querySelector('#tuwToastIcon');
  const tuwToastText = document.querySelector('#tuwToastText');

  /* ---------- toast ຂໍ້ຄວາມແຈ້ງເຕືອນ (ຂຽນເອງໃນນີ້ເລີຍ ເພາະໜ້ານີ້ບໍ່ໄດ້ link auth.css
     ທີ່ມີ .toast ຢູ່) ---------- */
  let toastTimer = null;
  function showToast(message, isError = false) { window.SFX && SFX.play(isError ? 'error' : 'notify');
    let toast = document.querySelector('.topup-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'topup-toast';
      toast.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translate(-50%,12px);'
        + 'max-width:90vw;padding:12px 18px;border-radius:12px;background:rgba(20,20,24,.96);'
        + 'border:1px solid rgba(255,255,255,.12);color:#fff;font-size:14px;z-index:9999;opacity:0;'
        + 'transition:opacity .25s ease, transform .25s ease;pointer-events:none;'
        + 'box-shadow:0 8px 24px rgba(0,0,0,.4);';
      document.body.appendChild(toast);
    }
    toast.style.borderColor = isError ? 'rgba(255,0,1,.5)' : 'rgba(255,255,255,.12)';
    toast.textContent = message;
    toast.style.opacity = '1';
    toast.style.transform = 'translate(-50%, 0)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translate(-50%, 12px)';
    }, 3200);
  }

  function redirectToLogin() {
    window.location.href = '/login.html?next=' + encodeURIComponent('/topup.html');
  }

  /* =========================================================
     ການ໌ດ "ລໍຖ້າກວດສອບ" ແບບ premium + realtime
     ---------------------------------------------------------
     ບໍ່ໄດ້ໃຊ້ Supabase Realtime (websocket) ໂດຍກົງຈາກ browser ຝັ່ງລູກຄ້າ
     ເພາະທຸກຄຳຮ້ອງຂໍ Supabase ຂອງເວັບນີ້ຖືກ proxy ຜ່ານ Worker ດ້ວຍ service_role
     key ຫມົດ (ເບິ່ງ admin-supabase-config.js) — ແທນທີ່ຈະເປີດຊ່ອງທາງໃໝ່,
     ໃຊ້ວິທີ poll endpoint ທີ່ມີຢູ່ແລ້ວ (/api/topup/history) ທຸກ 4 ວິນາທີ
     ແທນ ເຊິ່ງໃຫ້ຄວາມຮູ້ສຶກ "ອັບເດດສົດ" ເໝືອນກັນ ໂດຍບໍ່ຕ້ອງເປີດ endpoint/
     ຊ່ອງທາງໃໝ່ທີ່ຍັງບໍ່ໄດ້ກວດສອບຄວາມປອດໄພ

     ຄໍລໍາ viewed_at (ແອດມິນເປີດເບິ່ງສະລິບແລ້ວ) ເປັນຄໍລໍາໃໝ່ທີ່ຕ້ອງຣັນ
     migration_add_topup_viewed_at.sql ໃນ Supabase ກ່ອນ + deploy src/index.js
     ອັນໃໝ່ (ເພີ່ມ viewed_at ເຂົ້າ select ຂອງ handleTopupHistory) ບໍ່ຢ່າງນັ້ນ
     ຄ່ານີ້ຈະບໍ່ມາ ແລະ state ຈະຄ້າງຢູ່ "ລໍຖ້າກວດສອບ" ຈົນກວ່າແອດມິນຈະ
     ຢືນຢັນ/ປະຕິເສດ (ຍັງໃຊ້ໄດ້ປົກກະຕິ ພຽງແຕ່ບໍ່ມີຂັ້ນ "ກຳລັງກວດສອບ") */

  const TUW_ICONS = {
    pending: `
      <div class="ring ring-outer"></div>
      <div class="ring ring-mid"></div>
      <div class="wave"></div>
      <div class="tuw-icon-core">
        <svg viewBox="0 0 24 24" fill="none" stroke="var(--tuw-a)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 1.8"/></svg>
      </div>`,
    reviewing: `
      <div class="ring ring-outer" style="border-top-color:#7aa2ff;border-right-color:#7aa2ff;"></div>
      <div class="ring ring-mid" style="border-color:#7aa2ff;"></div>
      <div class="wave" style="border-color:#7aa2ff;"></div>
      <div class="tuw-icon-core" style="box-shadow:0 0 0 1px rgba(255,255,255,.06) inset, 0 0 22px -4px #7aa2ff;">
        <svg viewBox="0 0 24 24" fill="none" stroke="#7aa2ff" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.4"/><path d="M4 16l5-4 4 3 3-2 4 3"/></svg>
      </div>`,
    success: `
      <div class="ring ring-mid" style="animation:none;opacity:.3;"></div>
      <div class="wave"></div>
      <div class="tuw-icon-core">
        <svg viewBox="0 0 24 24" fill="none" stroke="var(--green)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M5 13l4.5 4.5L19 7" style="stroke-dasharray:24;stroke-dashoffset:24;animation:tuwDraw 550ms 150ms ease forwards;"/>
        </svg>
      </div>`,
    failed: `
      <div class="ring ring-mid" style="animation:none;opacity:.3;"></div>
      <div class="tuw-icon-core">
        <svg viewBox="0 0 24 24" fill="none" stroke="var(--tu-red)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7l10 10M17 7L7 17"/></svg>
      </div>`,
  };
  if (!document.getElementById('tuwDrawKeyframe')) {
    const s = document.createElement('style');
    s.id = 'tuwDrawKeyframe';
    s.textContent = '@keyframes tuwDraw{ to{ stroke-dashoffset:0; } }';
    document.head.appendChild(s);
  }

  const TUW_CONTENT = {
    pending: {
      headline: 'ກຳລັງລໍຖ້າການກວດສອບ',
      sub: 'ແອດມິນຈະກວດສະລິບການໂອນຂອງທ່ານ<br>ແລະຢືນຢັນຍອດເງິນເຂົ້າບັນຊີໃນໄວໆນີ້',
      chip: 'ລໍຖ້າກວດສອບ', step2Label: 'ກຳລັງກວດສອບ',
    },
    reviewing: {
      headline: 'ແອດມິນກຳລັງກວດສອບ',
      sub: 'ແອດມິນກຳລັງເປີດເບິ່ງສະລິບໂອນເງິນ<br>ຂອງທ່ານຢູ່ ກະລຸນາລໍຖ້າສັກຄູ່',
      chip: 'ກຳລັງກວດສອບ', step2Label: 'ກຳລັງກວດສອບ',
    },
    success: {
      headline: 'ເຕີມເງິນສຳເລັດ',
      sub: 'ລະບົບໄດ້ເຕີມເງິນເຂົ້າບັນຊີຂອງທ່ານ<br>ຮຽບຮ້ອຍແລ້ວ ຂອບໃຈທີ່ໃຊ້ບໍລິການ',
      chip: 'ສຳເລັດ', step2Label: 'ກວດສອບແລ້ວ',
    },
    failed: {
      headline: 'ລາຍການບໍ່ຜ່ານການກວດສອບ',
      sub: 'ກະລຸນາກວດສອບຂໍ້ມູນການໂອນເງິນ<br>ຫຼືຕິດຕໍ່ຝ່າຍບໍລິການລູກຄ້າ',
      chip: 'ບໍ່ສຳເລັດ', step2Label: 'ກວດສອບບໍ່ຜ່ານ',
    },
  };

  function setTuwState(state) {
    if (!tuwCard) return;
    tuwCard.dataset.state = state;
    if (tuwIcon) tuwIcon.innerHTML = TUW_ICONS[state] || TUW_ICONS.pending;
    const c = TUW_CONTENT[state] || TUW_CONTENT.pending;
    if (tuwHeadline) tuwHeadline.innerHTML = c.headline;
    if (tuwSub) tuwSub.innerHTML = c.sub;
    if (tuwStatusChip) tuwStatusChip.textContent = c.chip;
    if (tuwStep2Label) tuwStep2Label.textContent = c.step2Label;

    if (!tuwNode2 || !tuwNode3 || !tuwLine2) return;
    if (state === 'success') {
      tuwNode2.className = 'tuw-node done';
      tuwNode2.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#2ecc71" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      tuwNode3.className = 'tuw-node done';
      tuwNode3.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4 4L19 7" stroke="#2ecc71" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      tuwLine2.className = 'tuw-line lit';
    } else if (state === 'failed') {
      tuwNode2.className = 'tuw-node failed';
      tuwNode2.innerHTML = '<svg viewBox="0 0 24 24" fill="none"><path d="M7 7l10 10M17 7L7 17" stroke="#ff0001" stroke-width="2.2" stroke-linecap="round"/></svg>';
      tuwNode3.className = 'tuw-node';
      tuwLine2.className = 'tuw-line';
    } else {
      const dotColor = state === 'reviewing' ? '#7aa2ff' : '#ffb020';
      tuwNode2.className = 'tuw-node current';
      tuwNode2.innerHTML = `<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="4" fill="${dotColor}"/></svg>`;
      tuwNode3.className = 'tuw-node';
      tuwLine2.className = 'tuw-line';
    }
  }

  function showTuwToast(text, kind) {
    if (!tuwToast) return;
    tuwToastText.textContent = text;
    tuwToast.className = 'tuw-toast show' + (kind ? ' ' + kind : '');
    if (kind === 'success') tuwToastIcon.setAttribute('d', 'M5 13l4 4L19 7');
    else if (kind === 'failed') tuwToastIcon.setAttribute('d', 'M7 7l10 10M17 7L7 17');
    else tuwToastIcon.setAttribute('d', 'M12 9v4M12 17h.01M10.3 3.9L2.8 17a2 2 0 001.7 3h15a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z');
    clearTimeout(showTuwToast._t);
    showTuwToast._t = setTimeout(() => { tuwToast.className = 'tuw-toast'; }, 5000);
  }

  // ดึงยอดเงินล่าสุดจาก /api/me แล้วอัปเดตชิปหัวเว็บ + เมนูข้าง ทันที (ไม่ต้องรีเฟรชหน้า)
  function shortKip(n) {
    n = Number(n || 0);
    const a = Math.abs(n);
    let v, u;
    if (a >= 1e9) { v = n / 1e9; u = 'B'; }
    else if (a >= 1e6) { v = n / 1e6; u = 'M'; }
    else if (a >= 1e3) { v = n / 1e3; u = 'K'; }
    else return String(Math.round(n));
    return String(Math.floor(Math.abs(v) * 100) / 100 * (v < 0 ? -1 : 1)) + u;
  }
  async function refreshBalance() {
    try {
      const res = await fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' });
      const d = await res.json().catch(() => ({}));
      if (!d || !d.loggedIn || !d.user) return;
      const bal = Number(d.user.balance || 0);
      const txt = document.querySelector('#trialBalText');
      if (txt) txt.textContent = shortKip(bal);
      const chip = document.querySelector('#trialBal');
      if (chip) chip.setAttribute('title', bal.toLocaleString('en-US') + ' ₭');
      if (window.StoreMenu && window.StoreMenu.setBalance) window.StoreMenu.setBalance(bal);
      const acct = document.querySelector('#acctBal');
      if (acct) acct.textContent = bal.toLocaleString('de-DE') + ' ₭';
    } catch (e) { console.error('refreshBalance failed', e); }
  }

  let tuwPollTimer = null;
  let tuwLastKey = null; // ກັນອັບເດດ UI ຊ້ຳໆ ຖ້າຂໍ້ມູນຍັງບໍ່ປ່ຽນຈາກຮອບກ່ອນ

  async function pollTopupStatus() {
    if (!currentTopupId) return;
    try {
      const res = await fetch('/api/topup/history');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return; // ງຽບໄວ້ — ຮອບໜ້າ poll ໃໝ່ອີກ

      const item = (data.items || []).find((r) => String(r.id) === String(currentTopupId));
      if (!item) return;

      const key = item.status + '|' + (item.viewed_at || '');
      if (key === tuwLastKey) return;
      tuwLastKey = key;

      if (item.status === 'approved') {
        setTuwState('success');
        showTuwToast('ເຕີມເງິນສຳເລັດ! ຍອດເຂົ້າບັນຊີແລ້ວ', 'success');
        if (window.LoginSuccess) window.LoginSuccess.ding(); // เสียงเหมือนตอนเข้าสู่ระบบสำเร็จ
        refreshBalance(); // อัปเดตยอดเงินทันที
        stopTuwPolling();
      } else if (item.status === 'rejected') {
        setTuwState('failed');
        showTuwToast('ລາຍການບໍ່ຜ່ານການກວດສອບ', 'failed');
        if (window.LoginSuccess) window.LoginSuccess.error(); // เสียงเหมือนตอนเข้าสู่ระบบไม่สำเร็จ
        stopTuwPolling();
      } else if (item.viewed_at) {
        setTuwState('reviewing');
        showTuwToast('ແອດມິນກຳລັງກວດສະລິບຂອງທ່ານ', 'reviewing');
      } else {
        setTuwState('pending');
      }
    } catch (err) {
      console.error('ກວດສະຖານະເຕີມເງິນບໍ່ສຳເລັດ', err);
    }
  }

  function startTuwPolling() {
    stopTuwPolling();
    setTuwState('pending');
    pollTopupStatus();
    tuwPollTimer = setInterval(pollTopupStatus, 4000);
  }
  function stopTuwPolling() {
    if (tuwPollTimer) { clearInterval(tuwPollTimer); tuwPollTimer = null; }
  }

  // ພັກ poll ຕອນສະລັບແທັບ/ຍໍ້ໜ້າຈໍໄປ ແລ້ວກັບມາ poll ຕໍ່ອັດຕະໂນມັດຕອນກັບມາເບິ່ງໜ້ານີ້
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopTuwPolling();
    } else if (stepWaiting && !stepWaiting.classList.contains('u-hidden')) {
      startTuwPolling();
    }
  });

  const BANKS = {
    1: { name: 'ບັນຊີທະນາຄານ 1' },
    2: { name: 'ບັນຊີທະນາຄານ 2' },
    3: { name: 'umoney' },
    4: { name: 'LAO QR' },
  };
  const QR_IMAGES = { 1: null, 2: null, 3: null, 4: null };

  // ปุ่มพรีเซ็ตเก็บ "จำนวนแสดงผลแบบย่อ" ไว้ใน data-amount (หน่วย: พันกีบ, ดูป้าย K บนปุ่ม)
  // ส่วน selectedAmount ที่ใช้จริงทั้งหมด (ยอดที่ต้องโอน / ยอดที่ส่งให้ backend / ยอดที่เติมเข้ากระเป๋า)
  // ต้องเป็นจำนวนเงินกีบจริงเสมอ (ย่อ x 1000) กันลูกค้าโอนเงินผิดจำนวนจากที่เห็นบนจอ
  const DISPLAY_UNIT = 1000;

  let selectedBank = 1;
  let selectedDisplayAmount = 0; // ค่าย่อที่ตรงกับ data-amount ของปุ่ม (ใช้เทียบ active state เท่านั้น)
  let selectedAmount = 0;        // ยอดเงินจริง (กีบ) — ใช้แสดงผล/ส่ง backend ทุกจุด
  let selectedSlip = null;
  let selectedQr = '';
  let topupMode = 'admin'; // 'admin' = ແອດມິນຢືນຢັນ, 'auto' = ກວດສະລິບອັດຕະໂນມັດ
  let currentTopupId = null;

  function formatKip(n) {
    return Number(n || 0).toLocaleString('de-DE') + ' ₭';
  }

  function updateBankText() {
    const b = BANKS[selectedBank];
    bankTitle.textContent = `ໂອນ QR ${b.name}`;
    bankDesc.textContent = topupMode === 'auto'
      ? `ສະແກນ QR ຮັບເງິນຂອງຮ້ານ (${b.name}) ແລ້ວອັບໂຫຼດສະລິບ ລະບົບຈະກວດ ແລະ ເຕີມເງິນໃຫ້ອັດຕະໂນມັດ`
      : `ສະແກນ QR ຮັບເງິນຂອງຮ້ານ (${b.name}) ຜ່ານແອັບທະນາຄານ ແລ້ວອັບໂຫຼດສະລິບເພື່ອລໍຖ້າແອດມິນກວດສອບ`;
  }

  // ---- ดึงข้อความกำกับ QR + รูป QR จริงที่แอดมินตั้งไว้ (ตั้งค่าร้าน > QR โอนเงิน) ----
  // ก่อนหน้านี้หน้านี้เป็นข้อความคงที่ ไม่ได้ต่อกับข้อมูลจริงเลย จึงแก้ในแอดมินแล้วไม่มีอะไรเปลี่ยน
  async function loadRealQrSettings() {
    if (!window.StorefrontData) return;
    try {
      const data = await window.StorefrontData.fetchData();
      const store = data.store || {};

      BANKS[1].name = store.qrLabel1 || 'ບັນຊີທະນາຄານ 1';
      QR_IMAGES[1] = store.qrUrl1 || null;

      const method2Btn = document.querySelector('#topupMethod2');
      const name2El = document.querySelector('#topupMethodName2');
      // ตามที่ระบุในห้องแอดมิน: ถ้าไม่ได้ใส่รูป QR อันที่ 2 ไว้ ให้โชว์แต่ QR อันที่ 1 เหมือนเดิม
      if (store.qrUrl2) {
        BANKS[2].name = store.qrLabel2 || 'ບັນຊີທະນາຄານ 2';
        QR_IMAGES[2] = store.qrUrl2;
        if (name2El) name2El.textContent = BANKS[2].name;
        if (method2Btn) { method2Btn.classList.remove('u-hidden'); method2Btn.style.display = ''; }
      } else if (method2Btn) {
        method2Btn.classList.add('u-hidden');
        method2Btn.style.display = 'none';
      }

      // ຊ່ອງ 3 (umoney) ແລະ 4 (LAO QR): ເປີດໃຫ້ກົດໄດ້ກໍຕໍ່ເມື່ອແອດມິນໃສ່ຮູບ QR ແລ້ວ
      [[3, store.qrLabel3, store.qrUrl3], [4, store.qrLabel4, store.qrUrl4]].forEach(function (it) {
        var n = it[0], btn = document.querySelector('#topupMethod' + n), nameEl = document.querySelector('#topupMethodName' + n);
        if (it[2]) {
          if (it[1]) BANKS[n].name = it[1];
          QR_IMAGES[n] = it[2];
          if (nameEl) nameEl.textContent = BANKS[n].name;
          if (btn) { btn.classList.remove('u-hidden'); btn.style.display = ''; }
        } else if (btn) {
          btn.classList.add('u-hidden');
          btn.style.display = 'none';
        }
      });

      const name1El = document.querySelector('#topupMethodName1');
      if (name1El) name1El.textContent = BANKS[1].name;
      closedSettingsLoaded = true;
      applyClosedChannels();

      // ຊື່ / ຂໍ້ຄວາມໃຕ້ຊື່ / ຮູບໂລໂກ້ ຂອງການ໌ດທັງ 4 — ແອດມິນແກ້ໄດ້ (ຕັ້ງຄ່າຮ້ານ > QR ໂອນເງິນ); ຖ້າບໍ່ໃສ່ໃຊ້ຄ່າເລີ່ມຕົ້ນ
      [1, 2, 3, 4].forEach(function (n) {
        var title = store['qrLabel' + n], sub = store['qrSub' + n], badge = store['qrBadge' + n], icon = store['qrIcon' + n];
        var tEl = document.getElementById('tcTitle' + n), sEl = document.getElementById('tcSub' + n),
            bEl = document.getElementById('tcBadge' + n), iEl = document.getElementById('tcImg' + n);
        if (title && tEl) { tEl.textContent = title; if (iEl) iEl.alt = title; }
        if (sub && sEl) sEl.textContent = sub;
        else if (title && sEl) sEl.textContent = 'ຊຳລະດ້ວຍ ' + title + ' QR';
        var isAuto = store['qrAuto' + n] === true;
        window.__tcAuto = window.__tcAuto || {};
        window.__tcAuto[n] = isAuto; // topup-cards.js ໃຊ້ເລືອກໂໝດ ອັດຕະໂນມັດ/ແອດມິນ ຕາມສະວິດໃນແອດມິນ
        if (badge && bEl) bEl.textContent = badge;
        else if (bEl) bEl.textContent = isAuto ? 'ຮອງຮັບລະບົບແນບສະລິບເຕີມເງິນອໍໂຕ້' : 'ຮອງຮັບແບບແອດມິນຢືນຢັນ';
        if (icon && iEl) iEl.src = icon;
      });

      updateBankText();
    } catch (err) {
      console.error('ດຶງຂໍ້ມູນ QR ຈິງບໍ່ສຳເລັດ', err);
      const name1El = document.querySelector('#topupMethodName1');
      if (name1El) name1El.textContent = BANKS[1].name;
      closedSettingsLoaded = true;
      applyClosedChannels();
      updateBankText();
    }
  }

  document.querySelectorAll('.topup-mode-btn').forEach((mb) => {
    mb.addEventListener('click', () => {
      document.querySelectorAll('.topup-mode-btn').forEach((x) => x.classList.remove('active'));
      mb.classList.add('active');
      topupMode = mb.dataset.mode === 'auto' ? 'auto' : 'admin';
      const hint = document.querySelector('#topupModeHint');
      if (hint) hint.textContent = topupMode === 'auto'
        ? 'ໂອນແລ້ວສົ່ງສະລິບ ລະບົບກວດ ແລະ ເຕີມເງິນໃຫ້ເອງ (ຖ້າກວດບໍ່ໄດ້ ແອດມິນຈະກວດໃຫ້)'
        : 'ສົ່ງສະລິບ ແລ້ວລໍຖ້າແອດມິນກວດສອບ';
      updateBankText();
      updateRefWrap();
    });
  });

  // ແອດມິນປິດຮັບເຕີມເງິນເປັນລາຍຊ່ອງ: ເຊື່ອງການ໌ດຊ່ອງທີ່ປິດ (ເຊີບເວີກັນຊ້ຳອີກຊັ້ນ ຈຶ່ງເຕີມຜ່ານຊ່ອງນັ້ນບໍ່ໄດ້ແທ້)
  // ຖ້າຊ່ອງທີ່ເຫຼືອປິດໝົດ ໂຊວ໌ປ້າຍ "ປິດຮັບເຕີມເງິນຊົ່ວຄາວ"
  let closedCh = {};
  let closedLinksLoaded = false, closedSettingsLoaded = false;
  function applyClosedChannels() {
    let any = false;
    ['1', '2', '3', '4'].forEach((n) => {
      if (closedCh[n] !== false) return;
      any = true;
      const b = document.querySelector('#topupMethod' + n) || document.querySelector('.topup-method[data-bank="' + n + '"]');
      if (b) { b.classList.add('u-hidden'); b.style.display = 'none'; }
    });
    // ตัดสินป้าย "ปิดรับเติมเงิน" ต่อเมื่อโหลดทั้งสถานะช่อง + ตั้งค่า QR เสร็จแล้วเท่านั้น
    // (ช่อง 2-4 ซ่อนอยู่ก่อนจนกว่าจะโหลดรูป QR — ถ้าเช็กเร็วเกินไปจะเข้าใจผิดว่าปิดหมด)
    if (!closedLinksLoaded || !closedSettingsLoaded) return;
    const stillOpen = [1, 2, 3, 4].filter((n) => closedCh[String(n)] !== false && (n === 1 || QR_IMAGES[n]));
    if (any && stillOpen.length === 0 && !window.__hasAcct) applyTopupClosed(); else removeTopupClosed();
  }
  function removeTopupClosed() {
    const b = document.getElementById('topupClosedBanner');
    if (b) b.remove();
    document.body.classList.remove('topup-closed');
  }
  function applyTopupClosed() {
    if (document.getElementById('topupClosedBanner')) return;
    const st = document.createElement('style');
    st.textContent = 'body.topup-closed .topup-label,body.topup-closed #tcGrid,body.topup-closed #tcSheet,body.topup-closed #tcOverlay,body.topup-closed #topupMethods,body.topup-closed #topupStepPay{display:none!important}' +
      '#topupClosedBanner{margin:14px 0;padding:18px 16px;border-radius:16px;border:1px solid rgba(255,176,32,.4);background:rgba(255,176,32,.08);text-align:center;color:#ffd27a;font-family:inherit}' +
      '#topupClosedBanner b{display:block;font-size:1.05rem;margin-bottom:6px}#topupClosedBanner span{font-size:.88rem;opacity:.9}';
    document.head.appendChild(st);
    document.body.classList.add('topup-closed');
    const b = document.createElement('div');
    b.id = 'topupClosedBanner';
    b.innerHTML = '<b>⛔ ປິດຮັບເຕີມເງິນຊົ່ວຄາວ</b><span>ຂໍອະໄພ ຕອນນີ້ຍັງເຕີມເງິນບໍ່ໄດ້ ກະລຸນາລອງໃໝ່ພາຍຫຼັງ</span>';
    const anchor = document.querySelector('#tcGrid');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor);
  }

  // ช่อง "ເລກອ້າງອີງ": แอดมินเปิดทีละช่องทาง (ตั้งค่าร้าน > สวิตช์ "ເປີດຊ່ອງໃສ່ເລກອ້າງອີງ")
  let refEnabled = {};
  let qrMissing = false; // อ่าน QR จากสลิปไม่ได้ -> เปิดช่องเลขอ้างอิงให้กรอกเอง (ไม่ต้องรอแอดมินเปิดสวิตช์)
  function updateRefWrap() {
    const refWrap = document.querySelector('#topupRefWrap');
    const adminOn = refEnabled[selectedBank] === true; // แอดมินติ๊ก = บังคับกรอก
    if (refWrap) {
      refWrap.classList.toggle('u-hidden', topupMode !== 'auto'); // โหมดออโต้ = มีช่องเลขอ้างอิงเสมอ (ไม่บังคับ ยกเว้นแอดมินติ๊ก)
      const hint = refWrap.querySelector('.tref-hint');
      if (hint) hint.innerHTML = adminOn
        ? 'ເລກອ້າງອີງຢູ່ໃນສະລິບການໂອນ — <b>ຕ້ອງໃສ່ກ່ອນກົດຢືນຢັນ</b> ເພື່ອໃຫ້ລະບົບກວດໄດ້ໄວ ແລະ ແນ່ນອນຂຶ້ນ'
        : qrMissing
          ? 'ອ່ານ QR ໃນສະລິບບໍ່ໄດ້ — ໃສ່ <b>ເລກອ້າງອີງ</b> ຈາກສະລິບ ເພື່ອໃຫ້ລະບົບເຕີມເງິນໃຫ້ເອງ (ບໍ່ໃສ່ກໍ່ໄດ້ ແອດມິນຈະກວດໃຫ້)'
          : 'ເລກອ້າງອີງຈາກສະລິບ (ບໍ່ບັງຄັບ) — ໃສ່ໄວ້ຊ່ວຍໃຫ້ກວດອັດຕະໂນມັດໄດ້ແມ່ນຍຳຂຶ້ນ ຖ້າອ່ານ QR ບໍ່ໄດ້';
    }
    syncConfirmVisibility();
  }
  // ຖ້າຊ່ອງທາງນີ້ເປີດຊ່ອງເລກອ້າງອີງ: ປຸ່ມ "ຢືນຢັນການໂອນເງິນ" ຈະບໍ່ໂຜ່ ຈົນກວ່າຈະໃສ່ເລກອ້າງອີງຄົບ
  // (ຮູບແບບດຽວກັບທີ່ເຊີບເວີຮັບ: ຕົວເລກ/ຕົວອັກສອນ 6-40 ໂຕ, ຕັດຊ່ອງວ່າງ/ຂີດອອກ)
  function refIsValid() {
    const el = document.querySelector('#topupSlipRef');
    const v = el ? String(el.value || '').replace(/[\s-]+/g, '') : '';
    return /^[A-Za-z0-9]{6,40}$/.test(v);
  }
  function syncConfirmVisibility() {
    const refWrap = document.querySelector('#topupRefWrap');
    const refRequired = !!refWrap && !refWrap.classList.contains('u-hidden') && refEnabled[selectedBank] === true;
    confirmBtn.style.display = (refRequired && !refIsValid()) ? 'none' : '';
  }
  {
    const refInputEl = document.querySelector('#topupSlipRef');
    if (refInputEl) refInputEl.addEventListener('input', syncConfirmVisibility);
  }
  fetch('/api/topup-links', { cache: 'no-store' })
    .then((r) => r.json())
    .then((d) => { refEnabled = (d && d.refs) || {}; updateRefWrap(); closedCh = (d && d.channels) || {}; window.__hasAcct = !!(d && d.account); closedLinksLoaded = true; applyClosedChannels(); })
    .catch(() => {});

  methods.forEach((btn) => {
    btn.addEventListener('click', () => {
      methods.forEach((m) => m.classList.remove('active'));
      btn.classList.add('active');
      selectedBank = Number(btn.dataset.bank);
      if (typeof resetIfChanged === 'function') resetIfChanged();
      updateRefWrap();
      updateBankText();
    });
  });

  function setAmount(val) {
    selectedDisplayAmount = Math.max(0, Number(val) || 0);
    selectedAmount = selectedDisplayAmount * DISPLAY_UNIT; // แปลงเป็นยอดเงินจริงทันที
    presets.forEach((p) => {
      p.classList.toggle('active', Number(p.dataset.amount) === selectedDisplayAmount);
    });
    if (selectedAmount > 0) {
      sumValueEl.textContent = selectedAmount.toLocaleString('de-DE') + ' ₭';
      sumValueEl.classList.add('picked');
    } else {
      sumValueEl.textContent = '— ₭';
      sumValueEl.classList.remove('picked');
    }
    // ซิงค์ตัวเลขในช่องพิมพ์ให้ตรงกับปุ่มที่กด (ไม่ไปรบกวนตอนผู้ใช้กำลังพิมพ์เอง)
    const amtInput = document.querySelector('#topupCustomAmount');
    if (amtInput && document.activeElement !== amtInput) {
      amtInput.value = selectedDisplayAmount > 0 ? String(selectedDisplayAmount) : '';
    }
    createQrBtn.disabled = selectedAmount < 1;
    if (typeof resetIfChanged === 'function') resetIfChanged();
  }

  // ---- ปุ่ม ₭20 ตัวแรกโชว์ตัวเดียวก่อน พอกดแล้วตัวเลือกที่เหลือค่อยๆ โผล่ออกมาทีละใบ ----
  let presetsRevealed = false;
  function revealOtherPresets() {
    if (presetsRevealed) return;
    presetsRevealed = true;
    if (pickerHint) pickerHint.classList.add('gone');
    if (presetsBox) presetsBox.classList.add('expanded');
    const rest = Array.from(presets).filter((p) => p !== firstPreset);
    rest.forEach((p, i) => {
      setTimeout(() => p.classList.add('shown'), 90 * (i + 1));
    });
  }

  if (firstPreset) {
    firstPreset.addEventListener('click', () => {
      setAmount(firstPreset.dataset.amount);
      revealOtherPresets();
    });
  }
  presets.forEach((p) => {
    if (p === firstPreset) return;
    p.addEventListener('click', () => {
      if (!presetsRevealed) return; // ยังไม่โผล่มา กดไม่ได้ (มองไม่เห็นอยู่แล้ว)
      setAmount(p.dataset.amount);
    });
  });

  /* ---------- ช่องพิมพ์จำนวนเงินเอง ----------
     ผู้ใช้พิมพ์ได้แค่ตัวเลข (ถือเป็นหน่วย "พัน") ตัวต่อท้าย ".000" ถูกตรึงไว้ใน UI เสมอ
     เมื่อคำนวณจริง setAmount() จะคูณ 1000 ให้อัตโนมัติ (เหมือนปุ่ม preset ทุกปุ่ม)
     จึงรับประกันว่ายอดเงินจริงลงท้ายด้วย 000 เสมอ ไม่มีทางพิมพ์เศษสตางค์เข้ามาได้ */
  const customAmountInput = document.querySelector('#topupCustomAmount');
  if (customAmountInput) {
    const MAX_DIGITS = 6; // ป้องกันพิมพ์ยอดเงินสูงเกินจริง (สูงสุด 999,999K)

    customAmountInput.addEventListener('input', () => {
      let digits = customAmountInput.value.replace(/[^0-9]/g, '');
      if (digits.length > 1) digits = digits.replace(/^0+/, '') || '0'; // ตัดเลข 0 นำหน้าทิ้ง
      if (digits.length > MAX_DIGITS) digits = digits.slice(0, MAX_DIGITS);
      customAmountInput.value = digits;

      if (digits === '' || digits === '0') {
        setAmount(0);
        return;
      }
      setAmount(digits);
    });

    customAmountInput.addEventListener('focus', () => {
      revealOtherPresets();
    });
  }

  /* ---------- QR ຮັບເງິນແບບສ້າງໃໝ່ຕາມຍອດ (dynamic) ----------
     ອ່ານຂໍ້ມູນຈາກຮູບ QR ທີ່ແອດມິນອັບໄວ້ -> ໃສ່ຍອດເງິນ + ຄຳນວນ CRC ໃໝ່ -> ແຕ້ມ QR ໃໝ່ໃນໜ້າເຕີມເງິນ
     ຖ້າຂັ້ນຕອນໃດບໍ່ສຳເລັດ ຈະສະແດງຮູບ QR ເດີມຄືເກົ່າ (ບໍ່ເສຍຫາຍ). ປິດໄດ້ໂດຍປ່ຽນເປັນ false */
  const DYNAMIC_QR = true;

  function emvParse(s) {
    const out = [];
    let i = 0;
    while (i + 4 <= s.length) {
      const id = s.slice(i, i + 2);
      const len = parseInt(s.slice(i + 2, i + 4), 10);
      if (!Number.isFinite(len) || i + 4 + len > s.length) return null;
      out.push([id, s.slice(i + 4, i + 4 + len)]);
      i += 4 + len;
    }
    return i === s.length ? out : null;
  }

  function crc16ccitt(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  // ຮັບ payload ຂອງ QR ຖາວອນ (tag 01 = 11) -> ຄືນ payload ໃໝ່ທີ່ມີຍອດເງິນ (tag 54) + CRC ໃໝ່; ບໍ່ຜ່ານເງື່ອນໄຂ = null
  function buildDynamicPayload(payload, amount) {
    const tags = emvParse(payload);
    if (!tags || tags.length < 4) return null;
    const last = tags[tags.length - 1];
    if (last[0] !== '63' || last[1].length !== 4) return null;
    if (crc16ccitt(payload.slice(0, -4)) !== last[1].toUpperCase()) return null; // CRC ເດີມຕ້ອງຖືກ
    const body = tags.slice(0, -1);
    const t01 = body.find(([id]) => id === '01');
    if (!t01 || t01[1] !== '11') return null; // ຮອງຮັບສະເພາະ QR ຖາວອນ
    if (body.some(([id]) => id === '54')) return null; // ມີຍອດຢູ່ແລ້ວ ບໍ່ແກ້
    const amt = String(Math.round(amount));
    const out = [];
    let inserted = false;
    for (const [id, v] of body) {
      if (id === '01') { out.push(['01', '12']); continue; }
      if (!inserted && Number(id) > 54) { out.push(['54', amt]); inserted = true; }
      out.push([id, v]);
    }
    if (!inserted) out.push(['54', amt]);
    const raw = out.map(([id, v]) => id + String(v.length).padStart(2, '0') + v).join('') + '6304';
    return raw + crc16ccitt(raw);
  }

  async function getShopQrPayload(url) {
    const key = 'shopqr:' + url;
    try { const c = sessionStorage.getItem(key); if (c) return c; } catch { /* ຂ້າມ */ }
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return '';
    const blob = await res.blob();
    const text = await decodeSlipQr(blob); // ໃຊ້ຕົວອ່ານ QR ດຽວກັບສະລິບ
    if (text) { try { sessionStorage.setItem(key, text); } catch { /* ຂ້າມ */ } }
    return text || '';
  }

  async function renderShopQr(url, amount) {
    qrBox.innerHTML = `<img src="${url}" alt="QR ຮັບເງິນ">`; // ສະແດງຮູບເດີມກ່ອນ
    // ເປີດໜ້ານີ້ດ້ວຍ ?qrdebug=1 ເພື່ອໃຫ້ສະແດງເຫດຜົນຢູ່ໃຕ້ QR ເມື່ອສ້າງ QR ຝັງຍອດບໍ່ໄດ້
    const debug = /[?&]qrdebug=1/.test(location.search);
    const why = (msg) => {
      console.warn('dynamic QR skipped:', msg);
      if (!debug) return;
      const p = document.createElement('p');
      p.style.cssText = 'font:12px/1.5 monospace;color:#ffb4b4;word-break:break-all;margin:8px 0 0';
      p.textContent = 'qrdebug: ' + msg;
      qrBox.appendChild(p);
    };
    if (!DYNAMIC_QR) return why('DYNAMIC_QR off');
    if (!window.QRCode) return why('ໄຟລ໌ qr-encode.js ບໍ່ໄດ້ໂຫຼດ (ກວດວ່າອັບໂຫຼດແລ້ວ)');
    if (!window.jsQR) return why('ໄລບຣາຣີ jsQR ບໍ່ໄດ້ໂຫຼດ (cdn.jsdelivr.net/npm/jsqr)');
    try {
      let payload = '';
      try { payload = await getShopQrPayload(url); } catch (e) { return why('ດຶງຮູບ QR ບໍ່ໄດ້: ' + (e && e.message)); }
      if (!payload) return why('ອ່ານ QR ໃນຮູບບໍ່ໄດ້ (fetch ຫຼື decode ລົ້ມ)');
      const dyn = buildDynamicPayload(payload, amount);
      if (!dyn) return why('QR ບໍ່ຜ່ານເງື່ອນໄຂຝັງຍອດ; payload=' + payload.slice(0, 60) + '…');
      const canvas = document.createElement('canvas');
      await window.QRCode.toCanvas(canvas, dyn, { width: 300, margin: 2, errorCorrectionLevel: 'M' });
      canvas.style.cssText = 'width:100%;max-width:300px;height:auto;border-radius:14px;display:block;margin:0 auto;background:#fff';
      canvas.setAttribute('aria-label', 'QR ຮັບເງິນ ຍອດ ' + amount);
      qrBox.innerHTML = '';
      qrBox.appendChild(canvas);
    } catch (e) { console.error('dynamic QR failed', e); why('ວາດ QR ບໍ່ສຳເລັດ: ' + (e && e.message)); }
  }

  /* ---------- QR ຢູ່ໜ້າດຽວກັນ: ເບລີຕອນກຳລັງສ້າງ ແລ້ວເຄລຍເມື່ອສຳເລັດ ---------- */
  const tcSheetEl = document.querySelector('#tcSheet');
  const qrFrame = document.querySelector('#topupQrFrame');
  let createdAmount = 0, createdBank = 0;
  function qrPlaceholder() {
    // ລາຍ QR ຈຳລອງ (ແຕ່ງໄວ້ຕອນລໍຖ້າ — ສະແກນບໍ່ໄດ້)
    const N = 29; let h = 2463534242;
    const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
    const g = Array.from({ length: N }, () => Array(N).fill(0)), res = Array.from({ length: N }, () => Array(N).fill(0));
    const box = (x, y, w, v) => { for (let i = 0; i < w; i++) for (let k = 0; k < w; k++) { g[y + k][x + i] = v; res[y + k][x + i] = 1; } };
    [[0, 0], [N - 7, 0], [0, N - 7]].forEach(([x, y]) => {
      for (let i = -1; i < 8; i++) for (let k = -1; k < 8; k++) { const X = x + i, Y = y + k; if (X >= 0 && Y >= 0 && X < N && Y < N) { res[Y][X] = 1; g[Y][X] = 0; } }
      box(x, y, 7, 1); box(x + 1, y + 1, 5, 0); box(x + 2, y + 2, 3, 1);
    });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!res[y][x]) g[y][x] = rnd() < .5 ? 1 : 0;
    let d = ''; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g[y][x]) d += 'M' + (x + 2) + ' ' + (y + 2) + 'h1v1h-1z';
    return '<svg viewBox="0 0 33 33" shape-rendering="crispEdges" style="width:100%;height:100%;display:block;fill:#111" aria-hidden="true"><path d="' + d + '"/></svg>';
  }
  function qrLoading(on) {
    if (!qrFrame) return;
    if (on) { qrBox.innerHTML = qrPlaceholder(); qrFrame.classList.add('tu-blur'); }
    else requestAnimationFrame(() => qrFrame.classList.remove('tu-blur'));
  }
  function hidePayInline() {
    stepPay.classList.add('u-hidden');
    stepPay.style.display = 'none';
    if (qrFrame) qrFrame.classList.remove('tu-blur');
    if (tcSheetEl) tcSheetEl.classList.remove('qr-ready');
    createdAmount = 0; createdBank = 0;
  }
  // ປ່ຽນຍອດເງິນ ຫຼື ຊ່ອງທາງຫຼັງສ້າງ QR ແລ້ວ -> ຕ້ອງສ້າງ QR ໃໝ່ (ຍອດໃນລາຍການເກົ່າບໍ່ຖືກຕ້ອງ)
  function resetIfChanged() {
    if (createdAmount && (createdAmount !== selectedAmount || createdBank !== selectedBank)) hidePayInline();
  }

  /* ---------- ສ້າງ QR (ສະແດງໃນໜ້າດຽວກັນ) ---------- */
  createQrBtn.addEventListener('click', async () => {
    if (selectedAmount < 1) return;

    createQrBtn.disabled = true;
    const originalHtml = createQrBtn.innerHTML;
    createQrBtn.innerHTML = 'ກຳລັງສ້າງ QR...';
    // ສະແດງສ່ວນ QR ຢູ່ໜ້າເດີມທັນທີ (ເບລີກ່ອນ) ແລ້ວຄ່ອຍເຄລຍເມື່ອສ້າງສຳເລັດ
    qrLoading(true);
    stepPay.classList.remove('u-hidden');
    stepPay.style.display = '';
    stepPay.scrollIntoView({ behavior: 'smooth', block: 'start' });
    let qrOk = false;

    try {
      const res = await fetch('/api/topup/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bank: selectedBank, amount: selectedAmount }),
      });
      const data = await res.json().catch(() => ({}));

      // ບໍ່ໄດ້ login -> ພາໄປໜ້າ login ເລີຍ ດີກວ່າປ່ອຍໃຫ້ເຮັດຕໍ່ໄປແລ້ວມາຄ້າງຢູ່ຂັ້ນ
      // ອັບໂຫຼດສະລິບ (ຈະບັນທຶກລົງ topup_requests ບໍ່ໄດ້ ເພາະບໍ່ຮູ້ວ່າເປັນລູກຄ້າຄົນໃດ)
      if (res.status === 401 || data.requireLogin) {
        showToast('ກະລຸນາລ໋ອກອິນກ່ອນເຕີມເງິນ', true);
        redirectToLogin();
        return;
      }
      if (!res.ok) {
        showToast(data.error || 'ສ້າງລາຍການເຕີມເງິນບໍ່ສຳເລັດ, ລອງໃໝ່ອີກຄັ້ງ', true);
        return;
      }
      createdAmount = selectedAmount; createdBank = selectedBank;

      currentTopupId = data.topupId || null;

      payAmountEl.textContent = formatKip(selectedAmount);
      const realQrUrl = QR_IMAGES[selectedBank];
      const qa = document.querySelector('#tuQrAmt');
      if (qa) qa.textContent = 'ຈຳນວນ ' + formatKip(selectedAmount);
      if (realQrUrl) {
        await renderShopQr(realQrUrl, selectedAmount);
      } else {
        qrBox.textContent = `[ ຍັງບໍ່ໄດ້ຕັ້ງຮູບ QR — ໄປໃສ່ໃນຫ້ອງແອດມິນ > ຕັ້ງຄ່າຮ້ານ > QR ໂອນເງິນ ]`;
      }

      qrOk = true;
      tcSheetEl && tcSheetEl.classList.add('qr-ready'); // ຊ່ອນປຸ່ມສ້າງ QR ຈົນກວ່າຈະປ່ຽນຍອດ/ຊ່ອງທາງ
    } catch (err) {
      console.error('ສ້າງ QR ບໍ່ສຳເລັດ', err);
      showToast('ເຊື່ອມຕໍ່ເຊີບເວີບໍ່ໄດ້, ລອງໃໝ່ພາຍຫຼັງ', true);
    } finally {
      if (qrOk) qrLoading(false); else hidePayInline();
      createQrBtn.disabled = false;
      createQrBtn.innerHTML = originalHtml;
    }
  });


  // ---- ອ່ານ QR ໃນຮູບສະລິບ (ຝັ່ງ browser ດ້ວຍ jsQR) ----
  async function decodeSlipQr(file) {
    try {
      if (!window.createImageBitmap) return '';
      const bmp = await createImageBitmap(file);
      const W = bmp.width, H = bmp.height;
      // ตัวอ่านของเบราว์เซอร์ (Chrome/Android) ถ้ามี
      if (window.BarcodeDetector) {
        try {
          const det = new window.BarcodeDetector({ formats: ['qr_code'] });
          const f = await det.detect(bmp);
          if (f && f[0] && f[0].rawValue) return f[0].rawValue;
        } catch (e) { /* ใช้ jsQR ต่อ */ }
      }
      if (!window.jsQR) return '';
      // ພື້ນທີ່ທີ່ລອງສະແກນ: ທັງຮູບ, ເຄິ່ງລຸ່ມ, ມຸມລຸ່ມຂວາ (QR ຂອງ BCEL ຢູ່ມຸມລຸ່ມຂວາ) + ກາງ/ລຸ່ມຊ້າຍ
      const regions = [
        [0, 0, W, H],
        [0, H * 0.5, W, H * 0.5],
        [W * 0.45, H * 0.55, W * 0.55, H * 0.45],
        [W * 0.5, H * 0.7, W * 0.5, H * 0.3],
        [0, H * 0.3, W, H * 0.5],
        [0, H * 0.55, W * 0.6, H * 0.45],
        [W * 0.2, H * 0.25, W * 0.6, H * 0.5],
      ];
      for (const [sx, sy, sw, sh] of regions) {
        for (const maxSide of [1400, 900, 600, 2200]) {
          const k = Math.min(maxSide / Math.max(sw, sh), 3); // ຂະຫຍາຍໄດ້ສູງສຸດ 3 ເທົ່າ ເມື່ອຄອບຮູບນ້ອຍ
          const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // พื้นขาว กันภาพโปร่งใสทำให้ QR ดำล้วน
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
          const r = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' });
          if (r && r.data) return r.data;
          await new Promise((res) => setTimeout(res, 0)); // ปล่อยให้หน้าเว็บไม่ค้าง
        }
      }
    } catch (e) { console.error('decode QR failed', e); }
    return '';
  }

  /* ---------- Step 2: ອັບໂຫຼດສະລິບ ---------- */
  slipInput.addEventListener('change', () => {
    const file = slipInput.files && slipInput.files[0];
    selectedSlip = file || null;
    selectedQr = '';
    qrMissing = false; updateRefWrap();
    if (file && topupMode === 'auto') {
      decodeSlipQr(file).then((q) => {
        if (selectedSlip !== file) return; // เลือกรูปใหม่แล้ว
        selectedQr = q; qrMissing = !q; updateRefWrap();
      });
    }
    if (file) {
      uploadLabel.classList.add('has-file');
      slipName.textContent = file.name;
      confirmBtn.disabled = false;
      if (uploadPreviewImg) {
        const reader = new FileReader();
        reader.onload = (e) => {
          uploadPreviewImg.src = e.target.result;
          uploadPreviewImg.classList.add('show');
          if (uploadIcon) uploadIcon.style.display = 'none';
        };
        reader.readAsDataURL(file);
      }
    } else {
      uploadLabel.classList.remove('has-file');
      slipName.textContent = 'ກົດເພື່ອເລືອກຮູບສະລິບ';
      confirmBtn.disabled = true;
      if (uploadPreviewImg) uploadPreviewImg.classList.remove('show');
      if (uploadIcon) uploadIcon.style.display = '';
    }
  });

  /* ---------- Step 2 -> Step 3: ຢືນຢັນການໂອນ ---------- */
  confirmBtn.addEventListener('click', async () => {
    if (!selectedSlip) return;
    if (window.LoginSuccess) window.LoginSuccess.unlock(); // ปลดล็อกเสียงตอนกดปุ่ม (เบราว์เซอร์บังคับ)

    confirmBtn.disabled = true;
    const originalHtml = confirmBtn.innerHTML;
    confirmBtn.innerHTML = 'ກຳລັງສົ່ງ...';

    try {
      // ອັບໂຫຼດ selectedSlip ໄປ Supabase storage bucket "topup-slips" ຜ່ານ Worker
      // (ຄືກັນກັບ product-images) ແລ້ວບັນທຶກລາຍການເຂົ້າ topup_requests ຈິງ
      const form = new FormData();
      form.append('topupId', currentTopupId || '');
      form.append('bank', String(selectedBank));
      form.append('amount', String(selectedAmount));
      form.append('mode', topupMode);
      if (topupMode === 'auto') {
        if (!selectedQr) selectedQr = await decodeSlipQr(selectedSlip); // เผื่อยังอ่านไม่เสร็จ
        form.append('qr', selectedQr || '');
      }
      {
        const refInput = document.querySelector('#topupSlipRef');
        const refWrapEl = document.querySelector('#topupRefWrap');
        const refVal = refInput && refWrapEl && !refWrapEl.classList.contains('u-hidden') ? refInput.value.trim() : '';
        form.append('ref', refVal);
      }
      const slipToSend = await compressImageIfLarge(selectedSlip);
      form.append('slip', slipToSend, slipToSend.name);

      const res = await fetch('/api/topup/confirm', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 || data.requireLogin) {
        showToast('ກະລຸນາລ໋ອກອິນກ່ອນເຕີມເງິນ', true);
        redirectToLogin();
        return;
      }
      if (!res.ok || !data.ok) {
        // ສົ່ງບໍ່ສຳເລັດຈິງ -> ຢູ່ໜ້າເດີມ ບໍ່ພາໄປໜ້າ "ລໍຖ້າກວດສອບ" ຫຼອກໆ ຄືເມື່ອກ່ອນ
        showToast(data.error || 'ຢືນຢັນການໂອນບໍ່ສຳເລັດ, ລອງໃໝ່ອີກຄັ້ງ', true);
        if (window.LoginSuccess) window.LoginSuccess.error();
        return;
      }

      // ບັນທຶກເຂົ້າ topup_requests ສຳເລັດແລ້ວແທ້ໆ -> ຫ້ອງແອດມິນຈະເຫັນລາຍການນີ້ທັນທີ
      // ໃຊ້ id ແຖວຈິງທີ່ backend ຄືນມາ (ອາດຕ່າງຈາກ topupId ຊົ່ວຄາວຕອນ step ກ່ອນ)
      // ເປັນຕົວອ້າງອີງໃນການ poll ສະຖານະຕໍ່ໄປ
      currentTopupId = data.id || currentTopupId;
      if (data.auto && data.status === 'approved') showToast('ເຕີມເງິນສຳເລັດ ✅');
      else if (data.note) showToast(data.note);
      refEl.textContent = currentTopupId || '-';
      waitAmountEl.textContent = formatKip(selectedAmount);
      stepAmount.style.display = 'none';
      stepWaiting.classList.remove('u-hidden');
      stepWaiting.style.display = '';
      window.scrollTo({ top: 0, behavior: 'smooth' });
      startTuwPolling();
    } catch (err) {
      console.error('ຢືນຢັນການໂອນບໍ່ສຳເລັດ', err);
      showToast('ເຊື່ອມຕໍ່ເຊີບເວີບໍ່ໄດ້, ລອງໃໝ່ພາຍຫຼັງ', true);
      if (window.LoginSuccess) window.LoginSuccess.error();
    } finally {
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = originalHtml;
    }
  });

  // ---- ตั้งค่าเริ่มต้น: ดึงชื่อธนาคาร/รูป QR จริงจากแอดมินมาแสดง ----
  loadRealQrSettings();
});
