/* =========================================================
   topup-history.js — หน้า topup-history.html (ดีไซน์ใหม่ + 2 แท็บในหน้าเดียว)
   แท็บ "ການເຕີມເງິນ": ประวัติเติมเงินจริง (GET /api/topup/history)
   แท็บ "ການສັ່ງຊື້":  ประวัติสั่งซื้อจริง + ป๊อปอัปดูคีย์/ลิ้งดาวน์โหลด (GET /api/orders/history)
   กดสลับแท็บ = สลับเนื้อหาในหน้าเดิม ไม่เปลี่ยนหน้า (เปิด ?tab=orders เพื่อเข้าแท็บสั่งซื้อตรงๆ)
   ช่องค้นหากรองจากข้อมูลที่ดึงมาแล้วของแท็บที่เปิดอยู่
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
  const titleEl = document.querySelector('#thTitle');
  const subEl = document.querySelector('#thSubtitle');
  const panelTopup = document.querySelector('#thPanelTopup');
  const panelOrders = document.querySelector('#thPanelOrders');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* =====================================================
     แท็บ การเติมเงิน
     ===================================================== */
  const Topup = (() => {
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
    function search(all, q) {
      if (!q) return all;
      const qDigits = q.replace(/[^\d]/g, '');
      return all.filter((r) => {
        const hay = [
          r.ref_no, r.status, STATUS_LABEL[r.status], formatDate(r.created_at),
          formatKip(r.amount), String(r.amount),
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) !== -1) return true;
        return qDigits.length >= 2 && String(Math.round(Number(r.amount) || 0)).indexOf(qDigits) !== -1;
      });
    }

    return { render: renderList, search };
  })();

  /* =====================================================
     แท็บ การสั่งซื้อ (ย้ายมาจาก orders.js — ลอจิกเดิม: จัดกลุ่มออเดอร์ชุดเดียวกัน,
     ป๊อปอัปดูคีย์ + คัดลอก + ลิ้งดาวน์โหลด)
     ===================================================== */
  const Orders = (() => {
    const loadingEl = document.querySelector('#ohLoading');
    const listEl = document.querySelector('#ohList');

  // รหัสอ้างอิงที่โชว์ลูกค้า เช่น DEKMASH-48213907 (ออกโดยฐานข้อมูลตอนสร้างออเดอร์ — ดู migration_add_ref_no.sql)
  // กันเหนียว: ถ้าแถวเก่ายังไม่มี ref_no ให้สร้างเลข 8 หลักคงที่จาก id (ไม่ให้เห็น UUID ยาวๆ)
  function refOf(r) {
    if (r && r.ref_no) return r.ref_no;
    let h = 0;
    const id = String((r && r.id) || '');
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 100000000;
    return 'DEKMASH-' + String(h).padStart(8, '0');
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // สกุลเงินกีบ (₭) — รูปแบบเดียวกับหน้าอื่นของร้าน เช่น 20.000 ₭
  function formatMoney(n) {
    return Math.round(Number(n || 0)).toLocaleString('de-DE') + ' ₭';
  }

  // วันที่รูปแบบ 10/10/2026 21:47 ตามภาพอ้างอิง
  function formatDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return iso || '-';
    const p = (x) => String(x).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  const STATUS_LABEL = {
    completed: 'ສຳເລັດແລ້ວ',
    failed: 'ລົ້ມເຫຼວ',
  };

  // ຖ້າແຖວ 2 ອັນ ຊື້ຕິດກັນ (product/duration/status ຄືກັນ) ຫ່າງກັນບໍ່ເກີນ 90 ວິນາທີ
  // ຖືວ່າແມ່ນການສັ່ງຊື້ຊຸດດຽວກັນ (ຈາກການກົດ "ຊື້ເລີຍ" ຄັ້ງດຽວ ຫຼາຍຈຳນວນ) -> ລວມກາດດຽວກັນ
  const GROUP_WINDOW_MS = 90 * 1000;

  function groupOrders(items) {
    const groups = [];
    items.forEach((r) => {
      const last = groups[groups.length - 1];
      const sameBatch = last
        && last.product_name === (r.product_name || '')
        && last.duration_label === (r.duration_label || '')
        && last.status === r.status
        && Math.abs(new Date(last.earliestAt) - new Date(r.created_at)) <= GROUP_WINDOW_MS;

      if (sameBatch) {
        last.rows.push(r);
        last.earliestAt = r.created_at; // ຂໍ້ມູນຮຽງ created_at ໃໝ່ -> ເກົ່າ, ຂະຫຍາຍຂອບເຂດຕໍ່ໄປເລື່ອຍໆ
      } else {
        groups.push({
          product_name: r.product_name || '',
          duration_label: r.duration_label || '',
          status: r.status,
          image_url: r.image_url || '',
          links: Array.isArray(r.links) ? r.links : [],
          rows: [r],
          earliestAt: r.created_at,
        });
      }
    });
    return groups;
  }

  const ICON = {
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 7v5l3.2 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 15a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>',
    mark: '<svg class="oh-mh-logo" viewBox="0 0 40 40"><path d="M20 3 36 12 31 18 20 12 9 18 4 12Z M8 22l12 6 12-6 2 5-14 9L6 27Z" fill="#e0261a"/><path d="M20 15l6 4-6 4-6-4Z" fill="#ff5a4a"/></svg>',
    // รูปสำรองเมื่อสินค้าไม่มีรูป (กล่องสีแดง-ดำ)
    art: '<svg viewBox="0 0 60 60"><rect width="60" height="60" fill="#0b0303"/><rect x="9" y="5" width="42" height="50" rx="3" fill="#1b0606" stroke="#e0261a" stroke-width="1.4"/><path d="M30 14l12 7-4 5-8-4-8 4-4-5Z M20 31l10 5 10-5 2 4-12 8-12-8Z" fill="#ff3b2d" opacity=".9"/><rect x="17" y="44" width="26" height="4" rx="1" fill="#ff3b2d" opacity=".7"/></svg>',
  };

  function thumbHTML(g) {
    // หมายเหตุ: CSP ของเว็บบล็อก inline handler (onerror) จึงใช้ class + listener ด้านล่างแทน
    const inner = g.image_url
      ? `<img class="oh-img" src="${escapeHtml(g.image_url)}" alt="${escapeHtml(g.product_name)}" loading="lazy"/>`
      : ICON.art;
    return `<div class="oh-thumb">${inner}</div>`;
  }

  // รูปสินค้าโหลดไม่ได้ -> สลับเป็นรูปสำรอง
  function bindImgFallback(root) {
    root.querySelectorAll('img.oh-img').forEach((img) => {
      const swap = () => { img.outerHTML = ICON.art; };
      img.addEventListener('error', swap, { once: true });
      if (img.complete && img.naturalWidth === 0) swap();
    });
  }

  // เก็บกลุ่มทั้งหมดไว้ให้ป๊อปอัปอ้างอิงตาม index
  let currentGroups = [];

  function groupHTML(g, i) {
    const head = g.rows[0]; // แถวแรก (ใหม่สุดในกลุ่ม) — ใช้แสดงเลขออเดอร์/วันที่
    const qty = g.rows.length;
    const totalPrice = g.rows.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
    const pill = g.duration_label
      ? `<span class="oh-pill${g.status === 'failed' ? ' is-failed' : ''}">${escapeHtml(g.duration_label)}</span>` : '';

    return `
      <div class="oh-item" style="--i:${i}">
        <div class="oh-item-main">
          ${thumbHTML(g)}
          <div class="oh-item-body">
            <div class="oh-item-top"><h3 class="oh-item-name">${escapeHtml(g.product_name || 'ສິນຄ້າ')}</h3>${pill}</div>
            <div class="oh-item-meta">${escapeHtml(refOf(head))} <span>•</span> ${ICON.clock}${formatDate(head.created_at)}</div>
            <div class="oh-item-lbl oh-lo">ລາຄາຈ່າຍ</div>
            <div class="oh-item-price" data-amount="${totalPrice}">${formatMoney(totalPrice)}</div>
          </div>
        </div>
        <button type="button" class="oh-view oh-lo" data-i="${i}">ເບິ່ງຄີ ${ICON.arrow}</button>
      </div>`;
  }

  /* ---------- ตัวเลขนับขึ้น ---------- */
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function countUp(el, to, ms) {
    if (reduceMotion()) { el.textContent = formatMoney(to); return; }
    const t0 = performance.now();
    (function tick(t) {
      const k = Math.min((t - t0) / ms, 1);
      el.textContent = formatMoney(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(tick);
    })(t0);
  }

  /* ---------- คัดลอก (มี fallback สำหรับ iOS/เบราว์เซอร์เก่า) ---------- */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch { return false; }
    }
  }

  /* ---------- ป๊อปอัปรายละเอียด ---------- */
  const modalEl = document.querySelector('#ohModal');
  const modalBody = document.querySelector('#ohModalBody');

  function openModal(g) {
    if (!modalEl || !modalBody) return;
    const head = g.rows[0];
    const qty = g.rows.length;
    const total = g.rows.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
    const unit = qty ? total / qty : 0;
    const keys = g.rows.map((r) => r.code).filter(Boolean);
    const failed = g.status === 'failed';
    const optLine = g.duration_label ? `<div class="oh-sub oh-lo">ຕົວເລືອກ: ${escapeHtml(g.duration_label)}</div>` : '';

    const keyBlock = keys.length
      ? keys.map((k) => `<div class="oh-key"><span>${escapeHtml(k)}</span><button type="button" class="oh-key-copy" data-code="${escapeHtml(k)}" aria-label="ຄັດລອກ">${ICON.copy}</button></div>`).join('')
        + `<button type="button" class="oh-cp oh-lo" id="ohCopyAll">${ICON.copy}<span>ຄັດລອກລະຫັດຄີ</span></button>`
      : `<div class="oh-nokey oh-lo">ບໍ່ມີຄີສຳລັບລາຍການນີ້</div>`;

    // ລິ້ງດາວໂຫຼດທີ່ແອັດມິນໃສ່ໃນສິນຄ້າ — ຮັບປະກັນເປັນ http(s) ເທົ່ານັ້ນ ກັນ javascript: ຕ່າງໆ
    const safeLinks = (g.links || []).filter((l) => /^https?:\/\//i.test(String(l.url || '').trim()));
    const linksBlock = safeLinks.length
      ? `<div class="oh-lbl oh-lo">ລິ້ງດາວໂຫຼດ</div><div class="oh-links">`
        + safeLinks.map((l) => `<a class="oh-link" href="${escapeHtml(String(l.url).trim())}" target="_blank" rel="noopener noreferrer">${ICON.link}<span>${escapeHtml(l.label || l.url)}</span>${ICON.arrow}</a>`).join('')
        + `</div>`
      : '';

    modalBody.innerHTML = `
      <div class="oh-mh">${ICON.mark}<h2>${escapeHtml(refOf(head))}</h2><button type="button" class="oh-x" id="ohClose" aria-label="ປິດ">${ICON.close}</button></div>
      <div class="oh-prod">${thumbHTML(g)}<div><h3>${escapeHtml(g.product_name || 'ສິນຄ້າ')}</h3>${optLine}
        <div class="oh-sub oh-lo">${qty} ຊິ້ນ - ${formatMoney(unit)}/ຊິ້ນ <em class="${failed ? 'is-failed' : ''}">${STATUS_LABEL[g.status] ? (failed ? STATUS_LABEL.failed : 'ສຳເລັດ') : escapeHtml(g.status)}</em></div></div></div>
      <div class="oh-lbl oh-lo">ຄີທີ່ໄດ້ຮັບ (${keys.length} ຄີ)</div>
      <div>${keyBlock}</div>
      ${linksBlock}
      <div class="oh-lbl oh-lo">ສະຫຼຸບຄຳສັ່ງຊື້</div>
      <div class="oh-line"><span class="oh-lo">ວັນທີສັ່ງຊື້</span><b>${formatDate(head.created_at)}</b></div>
      <div class="oh-tot"><span class="oh-lo">ຍອດລວມທັງໝົດ</span><b id="ohTotal">${formatMoney(0)}</b></div>`;

    bindImgFallback(modalBody);
    modalEl.classList.add('open');
    modalEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('oh-lock');
    setTimeout(() => countUp(modalBody.querySelector('#ohTotal'), total, 800), 550);

    modalBody.querySelector('#ohClose').addEventListener('click', closeModal);

    const flash = (el) => { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 700); };
    modalBody.querySelectorAll('.oh-key-copy').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (await copyText(btn.dataset.code || '')) flash(btn.closest('.oh-key'));
      });
    });
    const all = modalBody.querySelector('#ohCopyAll');
    if (all) {
      all.addEventListener('click', async () => {
        if (!(await copyText(keys.join('\n')))) return;
        const label = all.querySelector('span');
        all.classList.add('ok'); label.textContent = 'ຄັດລອກແລ້ວ ✓';
        modalBody.querySelectorAll('.oh-key').forEach(flash);
        setTimeout(() => { all.classList.remove('ok'); label.textContent = 'ຄັດລອກລະຫັດຄີ'; }, 1400);
      });
    }
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.remove('open');
    modalEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('oh-lock');
  }
  if (modalEl) {
    modalEl.addEventListener('click', (e) => { if (e.target === modalEl) closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  }


    function renderList(items, animate) {
      if (!items.length) {
        listEl.innerHTML = '<div class="th-noresult">ບໍ່ພົບລາຍການທີ່ຄົ້ນຫາ</div>';
        currentGroups = [];
        return;
      }
      currentGroups = groupOrders(items);
      listEl.innerHTML = currentGroups.map(groupHTML).join('');
      bindImgFallback(listEl);

      // ราคานับขึ้นตอนการ์ดเข้า (เฉพาะครั้งแรกที่แสดง ไม่นับซ้ำทุกครั้งที่พิมพ์ค้นหา)
      listEl.querySelectorAll('.oh-item-price').forEach((el, i) => {
        const to = Number(el.dataset.amount) || 0;
        if (!animate) { el.textContent = formatMoney(to); return; }
        el.textContent = formatMoney(0);
        setTimeout(() => countUp(el, to, 900), 450 + i * 120);
      });

      listEl.querySelectorAll('.oh-view').forEach((btn) => {
        btn.addEventListener('click', () => {
          const g = currentGroups[Number(btn.dataset.i)];
          if (g) openModal(g);
        });
      });
    }

    // ค้นหา: ชื่อสินค้า, ตัวเลือก, รหัสออเดอร์, คีย์, ราคา, วันที่
    function search(all, q) {
      if (!q) return all;
      const qDigits = q.replace(/[^\d]/g, '');
      return all.filter((r) => {
        const hay = [
          r.product_name, r.duration_label, refOf(r), r.code, formatDate(r.created_at), formatMoney(r.price), String(r.price),
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) !== -1) return true;
        return qDigits.length >= 2 && String(Math.round(Number(r.price) || 0)).indexOf(qDigits) !== -1;
      });
    }

    return { render: renderList, search, closeModal };
  })();

  /* =====================================================
     สถานะหน้า + แท็บ (ไม่เปลี่ยนหน้า)
     ===================================================== */
  const DATA = { topup: null, orders: null };   // null = ยังไม่โหลด/โหลดไม่สำเร็จ
  let TAB = 'topup';

  const TAB_TEXT = {
    topup: {
      title: 'ປະຫວັດເຕີມເງິນ',
      sub: 'ບັນທຶກລາຍການເຕີມເງິນ ແລະ ປະຫວັດທຸລະກຳທັງໝົດຂອງທ່ານ',
      ph: 'ຄົ້ນຫາຊ່ອງທາງ, ລະຫັດທຸລະກຳ...',
    },
    orders: {
      title: 'ປະຫວັດສັ່ງຊື້',
      sub: 'ລາຍການສັ່ງຊື້ ແລະ ສະຖານະສິນຄ້າຂອງທ່ານ',
      ph: 'ຄົ້ນຫາສິນຄ້າ, ລະຫັດສັ່ງຊື້...',
    },
  };

  function renderActive(animate) {
    const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
    const items = DATA[TAB];
    if (!items || !items.length) return; // ยังโหลดอยู่/ว่าง: หน้าว่างจัดการแยกแล้ว
    if (TAB === 'topup') Topup.render(Topup.search(items, q));
    else Orders.render(Orders.search(items, q), !!animate);
  }

  function setTab(tab, opts) {
    if (tab !== 'topup' && tab !== 'orders') tab = 'topup';
    const changed = tab !== TAB;
    TAB = tab;
    Orders.closeModal();
    document.querySelectorAll('.th-tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    panelTopup.hidden = tab !== 'topup';
    panelOrders.hidden = tab !== 'orders';
    const t = TAB_TEXT[tab];
    titleEl.textContent = t.title;
    subEl.textContent = t.sub;
    if (searchEl) { searchEl.placeholder = t.ph; if (changed) searchEl.value = ''; }
    const panel = tab === 'topup' ? panelTopup : panelOrders;
    panel.classList.remove('th-panel-in'); void panel.offsetWidth; panel.classList.add('th-panel-in');
    renderActive(true);
    // จำแท็บไว้ใน URL (รีเฟรช/แชร์ลิ้งแล้วยังอยู่แท็บเดิม) โดยไม่โหลดหน้าใหม่
    if (!(opts && opts.noUrl)) {
      try { history.replaceState(null, '', tab === 'orders' ? 'topup-history.html?tab=orders' : 'topup-history.html'); } catch (e) {}
    }
  }

  document.querySelectorAll('[data-tab]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      setTab(el.dataset.tab);
    });
  });
  if (searchEl) searchEl.addEventListener('input', () => renderActive(false));

  function loginRedirect() {
    window.location.href = '/login.html?next=' + encodeURIComponent('/topup-history.html' + (TAB === 'orders' ? '?tab=orders' : ''));
  }

  // เริ่มที่แท็บจาก ?tab=orders หรือ #orders
  const qs = new URLSearchParams(location.search);
  setTab(qs.get('tab') === 'orders' || location.hash === '#orders' ? 'orders' : 'topup', { noUrl: true });

  // ---- โหลดข้อมูลเติมเงิน ----
  (async () => {
    try {
      const res = await fetch('/api/topup/history', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 || data.requireLogin) { loginRedirect(); return; }
      if (!res.ok || !data.ok) {
        loadingEl.textContent = data.error || 'ດຶງປະຫວັດການເຕີມເງິນບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ';
        loadingEl.classList.add('th-error');
        if (cntTopupEl) cntTopupEl.textContent = '–';
        return;
      }

      const items = data.items || [];
      DATA.topup = items;
      if (cntTopupEl) cntTopupEl.textContent = items.length.toLocaleString('en-US');
      loadingEl.hidden = true;

      if (!items.length) { emptyEl.hidden = false; return; }
      listEl.hidden = false;
      if (TAB === 'topup') renderActive(true);
    } catch (err) {
      console.error('ດຶງປະຫວັດການເຕີມເງິນບໍ່ສຳເລັດ', err);
      loadingEl.textContent = 'ເຊື່ອມຕໍ່ເຊີບເວີບໍ່ໄດ້, ລອງໃໝ່ພາຍຫຼັງ';
      loadingEl.classList.add('th-error');
      if (cntTopupEl) cntTopupEl.textContent = '–';
    }
  })();

  // ---- โหลดข้อมูลสั่งซื้อ ----
  (async () => {
    const oLoading = document.querySelector('#ohLoading');
    const oEmpty = document.querySelector('#ohEmpty');
    const oList = document.querySelector('#ohList');
    try {
      const res = await fetch('/api/orders/history', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));

      if (res.status === 401 || data.requireLogin) { loginRedirect(); return; }
      if (!res.ok || !data.ok) {
        oLoading.textContent = data.error || 'ດຶງປະຫວັດການສັ່ງຊື້ບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ';
        oLoading.classList.add('th-error');
        if (cntOrdersEl) cntOrdersEl.textContent = '–';
        return;
      }

      const items = data.items || [];
      DATA.orders = items;
      if (cntOrdersEl) cntOrdersEl.textContent = items.length.toLocaleString('en-US');
      oLoading.hidden = true;

      if (!items.length) { oEmpty.hidden = false; return; }
      oList.hidden = false;
      if (TAB === 'orders') renderActive(true);
    } catch (err) {
      console.error('ດຶງປະຫວັດການສັ່ງຊື້ບໍ່ສຳເລັດ', err);
      oLoading.textContent = 'ເຊື່ອມຕໍ່ເຊີບເວີບໍ່ໄດ້, ລອງໃໝ່ພາຍຫຼັງ';
      oLoading.classList.add('th-error');
      if (cntOrdersEl) cntOrdersEl.textContent = '–';
    }
  })();
});
