/* =========================================================
   topup-history.js — หน้า topup-history.html (ดีไซน์ใหม่)
   ดึงประวัติเติมเงินจริงของลูกค้าที่ login อยู่ (GET /api/topup/history)
   + นับจำนวนออเดอร์จริงสำหรับป้ายตัวเลขบนแท็บ "ການສັ່ງຊື້" (GET /api/orders/history)
   + ช่องค้นหา: กรองจากข้อมูลที่ดึงมาแล้ว (ยอดเงิน / รหัสอ้างอิง / วันที่ / สถานะ)
   ไม่ hardcode ข้อมูลใดๆ — ถ้ายังไม่มีรายการจะแสดงหน้าว่าง (empty state) ตามแบบ
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {

  const loadingEl = document.querySelector('#thLoading');
  const emptyEl = document.querySelector('#thEmpty');
  const listEl = document.querySelector('#thList');
  if (!loadingEl || !emptyEl || !listEl) return; // ไม่ใช่หน้า topup-history

  // ชื่อร้าน/โลโก้/แถบประกาศ
  if (window.StorefrontData) {
    window.StorefrontData.fetchData()
      .then((data) => window.StorefrontData.applyStoreBranding(data.store))
      .catch((err) => console.error('topup-history.js: applyStoreBranding failed', err));
  }

  const cntTopupEl = document.querySelector('#thCntTopup');
  const cntOrdersEl = document.querySelector('#thCntOrders');
  const searchEl = document.querySelector('#thSearch');

  const STATUS_LABEL = {
    pending: 'ລໍຖ້າກວດສອບ',
    approved: 'ສຳເລັດແລ້ວ',
    rejected: 'ຖືກປະຕິເສດ',
  };

  function formatKip(n) {
    return Number(n || 0).toLocaleString('de-DE') + ' ₭';
  }

  function formatDate(iso) {
    try {
      return new Date(iso).toLocaleString('lo-LA', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    } catch {
      return iso || '-';
    }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let ALL = [];

  function renderList(items) {
    if (!items.length) {
      listEl.innerHTML = '<div class="th-noresult">ບໍ່ພົບລາຍການທີ່ຄົ້ນຫາ</div>';
      return;
    }
    listEl.innerHTML = items.map((r, i) => `
      <div class="th-item" style="--i:${Math.min(i, 12)}">
        <div class="th-ico">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a1 1 0 0 1 1 1v3"/><path d="M3 5v13a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3"/><path d="M21 12v4h-4a2 2 0 0 1 0-4z"/></svg>
        </div>
        <div class="th-body">
          <div class="th-amt">${esc(formatKip(r.amount))}</div>
          <div class="th-date">${esc(formatDate(r.created_at))}</div>
          ${r.ref_no ? `<div class="th-ref">${esc(String(r.ref_no))}</div>` : ''}
        </div>
        <span class="th-st ${esc(r.status)}">${esc(STATUS_LABEL[r.status] || r.status)}</span>
      </div>
    `).join('');
  }

  // ค้นหา: ยอดเงิน (มี/ไม่มีจุดคั่น), รหัสอ้างอิง, วันที่, ป้ายสถานะ
  function applySearch() {
    const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    if (!ALL.length) return;
    if (!q) { renderList(ALL); return; }
    const qDigits = q.replace(/[^\d]/g, '');
    renderList(ALL.filter((r) => {
      const hay = [
        r.ref_no, r.status, STATUS_LABEL[r.status], formatDate(r.created_at),
        formatKip(r.amount), String(r.amount),
      ].join(' ').toLowerCase();
      if (hay.indexOf(q) !== -1) return true;
      return qDigits.length >= 2 && String(Math.round(Number(r.amount) || 0)).indexOf(qDigits) !== -1;
    }));
  }
  if (searchEl) searchEl.addEventListener('input', applySearch);

  // จำนวนออเดอร์ (ป้ายบนแท็บ) — โหลดเงียบๆ ถ้าล้มเหลวไม่กระทบหน้านี้
  (async () => {
    try {
      const res = await fetch('/api/orders/history', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok && Array.isArray(data.items) && cntOrdersEl) {
        cntOrdersEl.textContent = data.items.length.toLocaleString('en-US');
      } else if (cntOrdersEl) {
        cntOrdersEl.textContent = '–';
      }
    } catch {
      if (cntOrdersEl) cntOrdersEl.textContent = '–';
    }
  })();

  (async () => {
    try {
      const res = await fetch('/api/topup/history', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 || data.requireLogin) {
        window.location.href = '/login.html?next=' + encodeURIComponent('/topup-history.html');
        return;
      }
      if (!res.ok || !data.ok) {
        loadingEl.textContent = data.error || 'ດຶງປະຫວັດການເຕີມເງິນບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ';
        loadingEl.classList.add('th-error');
        return;
      }

      ALL = data.items || [];
      if (cntTopupEl) cntTopupEl.textContent = ALL.length.toLocaleString('en-US');

      loadingEl.hidden = true;

      if (!ALL.length) {
        emptyEl.hidden = false;
        return;
      }

      listEl.hidden = false;
      applySearch(); // ถ้ามีคำค้นค้างอยู่ก็กรองให้เลย ไม่งั้นแสดงทั้งหมด
    } catch (err) {
      console.error('ດຶງປະຫວັດການເຕີມເງິນບໍ່ສຳເລັດ', err);
      loadingEl.textContent = 'ເຊື່ອມຕໍ່ເຊີບເວີບໍ່ໄດ້, ລອງໃໝ່ພາຍຫຼັງ';
      loadingEl.classList.add('th-error');
    }
  })();
});
