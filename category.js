/* =========================================================
   category.js — ໜ້າສະແດງສິນຄ້າຕາມໝວດໝູ່ (category.html)
   ອ່ານ ?cat=1..4 ຈາກ URL (ເລກຊ່ອງໝວດໝູ່ ຄືກັນກັບ category_1..4_name
   ໃນການຕັ້ງຄ່າຮ້ານ) ແລ້ວດຶງສິນຄ້າຈິງຂອງໝວດນັ້ນຈາກ /api/public/storefront
   (ຊື່/ລາຄາ/ສະຕັອກ/ຮູບ ຈິງ 100% — ບໍ່ໃຊ້ລະບົບ demo localStorage ອີກຕໍ່ໄປ)
   ໄຟລ໌ນີ້ຄຸມທັງການສ້າງກາຕູນ ແລະ ການເຮັດວຽກ (ຄົ້ນຫາ/ປຸ່ມຊື້) ດ້ວຍຕົນເອງທັງໝົດ
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const catIndex = Number(params.get('cat')) || 1;

  const titleEl = document.querySelector('#cat-title');
  const descEl = document.querySelector('#cat-desc');
  const breadcrumbCurrent = document.querySelector('#breadcrumbCurrent');
  const grid = document.querySelector('#prod-grid');
  const emptyEl = document.querySelector('#empty-state');
  const searchBox = document.querySelector('.search-box');
  const searchInput = document.querySelector('#search-input');

  if (!grid || !window.StorefrontData) return;

  // ຄ່າຮາຄາຕົວແທນ (ຖ້າມີ) — ອັບເດດຫຼັງໂຫຼດ, ຄ່າເລີ່ມຕົ້ນ = ບໍ່ແມ່ນຕົວແທນ (ໂຊວ໌ຮາຄາປົກກະຕິກ່ອນ)
  let resellerInfo = { isReseller: false, discountPercent: 0 };

  // ຄຳອະທິບາຍປະຈຳຊ່ອງ (ຄ່າສຳຮອງ) — ໃຊ້ພຽງຖ້າແອດມິນຍັງບໍ່ໄດ້ຕັ້ງຄ່າ category_{i}_desc ເອງ
  const SLOT_DESC = {
    1: '',
    2: '',
    3: '',
    4: '',
  };

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function showEmpty(message) {
    // ໝາຍເຫດ: ບໍ່ເຊື່ອງ .search-box ອີກຕໍ່ໄປ (ບໍ່ວ່າຈະໂຫຼດຍັງບໍ່ສຳເລັດ ຫຼື ໝວດນີ້
    // ຍັງບໍ່ມີສິນຄ້າ) — ໃຫ້ box + icon ຄົ້ນຫາຄົງຢູ່ໜ້າຈໍສະເໝີ ບໍ່ຫາຍ/ບໍ່ກະພິບ
    if (grid) grid.innerHTML = '';
    if (emptyEl) {
      emptyEl.style.display = 'flex';
      const p = emptyEl.querySelector('p');
      if (p && message) p.innerHTML = message;
    }
  }

  // ໄອຄອນທີ່ໃຊ້ໃນອນິເມຊັນ 2 ສະຖານະ: "ຢຸດຂາຍຊົ່ວຄາວ" (ແອດມິນປິດເອງ) ແລະ "ສິນຄ້າໝົດ" (ໝົດແທ້)
  const GEAR_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.04 1.56V19.5a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.96 17.85a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.04H2.5a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.15 6.99a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H8.6a1.7 1.7 0 0 0 1.04-1.56V.5a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.04 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V6.6a1.7 1.7 0 0 0 1.56 1.04h.09a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.04Z"/></svg>`;
  const WRENCH_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L2 19l3 3 7.3-7.3a4 4 0 0 0 5.4-5.4l-2.8 2.8-2-2Z"/></svg>`;
  const LOCK_SVG = `<svg class="soldout-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`;
  // ໄອຄອນເປວໄຟ ໃຊ້ໃນປ້າຍ "ຂາຍແລ້ວ" — SVG ລ້ວນ, ບໍ່ໃຊ້ emoji
  const FLAME_SVG = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c1 3-2 4-2 7a3 3 0 0 0 6 0c2 2 3 4 3 6.5A7 7 0 1 1 8 15.5c0-2 1-3 2-4.5.5 1 1.5 1.5 2 1 1-1 0-2.5-1-4.5C10 5.5 11 3.5 12 2Z"/></svg>`;

  // ສະຖານະຂອງສິນຄ້າ: 'ok' ພ້ອມຂາຍ, 'paused' ແອດມິນປິດຂາຍເອງ, 'soldout' ສິນຄ້າໝົດແທ້ໆ
  function stockState(product, stock) {
    if (product.paused) return 'paused';
    if (!(stock > 0)) return 'soldout';
    return 'ok';
  }

  function mediaHTML(product) {
    // ບໍ່ມີຮູບສິນຄ້າ -> ໃຊ້ໂລໂກ້ຮ້ານທີ່ຕັ້ງໃນຫ້ອງແອດມິນແທນ (ຮູບໂຫຼດບໍ່ຂຶ້ນກໍ່ປ່ຽນເປັນໂລໂກ້ ເບິ່ງ storefront-data.js)
    const logoFallback = (window.StorefrontData && window.StorefrontData.storeLogoUrl && window.StorefrontData.storeLogoUrl()) || '';
    const imgSrc = product.image_url || logoFallback;
    if (imgSrc) {
      return `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(product.name)}" class="prod-img${product.image_url ? '' : ' is-logo-fallback'}" loading="lazy" decoding="async">`;
    }
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
        <rect x="3" y="4" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5-9 9"/>
      </svg>`;
  }

  // stable pseudo-random 0..-2.5s delay per product id, so cards in the same
  // grid don't all pulse/rotate in perfect unison
  function fxDelay(id) {
    const str = String(id || '');
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return -(h % 250) / 100; // 0 .. -2.5s
  }

  // ບໍລິເວນຮູບສິນຄ້າ (v5): "ພ້ອມຂາຍ" ໂຊວ໌ຮູບ/ໄອຄອນປົກກະຕິ,
  // "ປັບປຸງ" ໂຊວ໌ໄອຄອນຟັນເຟືອງ+ປະແຈກາງກ່ອງ + ແຖບໂຫລດຄືບໜ້າ (ບໍ່ມີຮູບສິນຄ້າ),
  // "ໝົດ" ໂຊວ໌ ໂບ hazard-tape "SOLD OUT" ພາດມຸມ + ໄອຄອນລັອກ (ນິລະໄພປິດຜະນຶກ)
  function mediaBodyHTML(product, state, id) {
    const d = fxDelay(id);
    if (state === 'paused') {
      return `
        <div class="paused-icon">
          <div class="gear" style="animation-delay:${d}s;">${GEAR_SVG}</div>
          <div class="wrench" style="animation-delay:${d * 0.4}s;">${WRENCH_SVG}</div>
        </div>
        <div class="paused-title">ປັບປຸງ / ລໍຖ້າອັບເດດ</div>
        <div class="paused-sub">${product.paused_note ? escapeHtml(product.paused_note) : 'ກຳລັງສ້ອມແປງ..'}</div>
        <div class="paused-bar"><i style="animation-delay:${d}s;"></i></div>`;
    }
    if (state === 'soldout') {
      return `
        <div class="soldout-ribbon"><span>SOLD OUT</span></div>
        <div class="soldout-wrap">
          ${LOCK_SVG}
          <div class="soldout-title">ໝົດແລ້ວ</div>
          <div class="soldout-sub">ລໍຖ້າຮອບຕໍ່ໄປ</div>
        </div>`;
    }
    return mediaHTML(product);
  }

  function buyLabel(state) {
    if (state === 'paused') return 'ກຳລັງປັບປຸງ';
    if (state === 'soldout') return 'ສິນຄ້າໝົດ';
    return 'ລາຍລະອຽດ';
  }

  // ຫາສິນຄ້າທີ່ "ຂາຍດີສຸດ" ໃນລາຍການທີ່ກຳລັງໂຊວ໌ (soldCount ສູງສຸດ ແລະ ຕ້ອງ > 0 ຈຶ່ງຈະຕິດປ້າຍ) —
  // ຄິດແຍກຕໍ່ໜ້າ/ຕໍ່ໝວດ ບໍ່ແມ່ນຕາຍຕົວທັງຮ້ານ, ຖ້າຂາຍທຽບກັນ 0 ໝົດຈະບໍ່ມີໃຜຕິດຕາປັ໊ມ
  // เกณฑ์สินค้ายอดนิยม: ขายแล้วมากกว่า 40 ชิ้น -> ติดป้าย "ຍອດນິຍົມ" ทันที (ปรับเลขนี้ได้)
  const POPULAR_MIN_SOLD = 40;

  function findTopSellerId(products) {
    let topId = null;
    let topCount = 0;
    products.forEach((p) => {
      const c = Number(p.soldCount) || 0;
      if (c > topCount) { topCount = c; topId = p.id; }
    });
    return topId;
  }

  // ລຳດັບສິນຄ້າ: ແອດມິນປັກໝຸດ (featured) ຂຶ້ນກ່ອນ -> ຂາຍດີ (soldCount ຫຼາຍ) -> ສະຕັອກຫຼາຍ -> ລຳດັບເດີມ
  const isAdminPinned = (p) => !!p.featured;
  function orderProducts(products) {
    const adminPinned = products.filter(isAdminPinned);
    const rest = products
      .map((p, i) => ({ p, i }))
      .filter((x) => !isAdminPinned(x.p))
      .sort((a, b) => {
        const sa = Number(a.p.soldCount) || 0;
        const sb = Number(b.p.soldCount) || 0;
        if (sb !== sa) return sb - sa;
        const ka = window.StorefrontData.productTotalStock(a.p);
        const kb = window.StorefrontData.productTotalStock(b.p);
        if (kb !== ka) return kb - ka;
        return a.i - b.i;
      })
      .map((x) => x.p);
    return [...adminPinned, ...rest];
  }


  // ===== การ์ดสินค้าดีไซน์ใหม่ (เหมือนหน้าหลัก "สินค้าทั้งหมด" / all-products-trial.js) =====
  const CHEV_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>`;
  const nfmt = (v) => Number(v || 0).toLocaleString('en-US');

  function newPriceHTML(product) {
    const SD = window.StorefrontData;
    const price = SD.productDisplayPrice(product, resellerInfo);
    if (price === null) return `<b>₭ 0</b>`;
    const pp = SD.productPromo(product, resellerInfo);
    if (pp) return `<b>${SD.formatKip(pp.newPrice)}</b><s class="apc-old">${SD.formatKip(pp.oldPrice)}</s>`;
    const from = product.duration_enabled ? '<small>ເລີ່ມ</small>' : '';
    const tag = resellerInfo.isReseller ? '<span class="apc-tag">ຕົວແທນ</span>' : '';
    return `${from}<b>${SD.formatKip(price)}</b>${tag}`;
  }

  function saleChipHTML(product) {
    const pp = window.StorefrontData.productPromo(product, resellerInfo);
    if (!pp) return '';
    const txt = pp.pct >= 1 ? `${pp.upTo ? 'ເຖິງ ' : ''}-${pp.pct}%` : pp.label;
    return `<span class="apc-sale">${escapeHtml(txt)}</span>`;
  }

  function cardHTML(product, topSellerId) {
    const stock = window.StorefrontData.productTotalStock(product);
    const buyable = window.StorefrontData.isProductBuyable(product);
    const state = stockState(product, stock);
    const mediaClass = state === 'ok' ? 'prod-media' : `prod-media is-${state}`;
    const isTopSeller = (Number(product.soldCount) || 0) > POPULAR_MIN_SOLD; // ขายเกิน 40 ชิ้น = ຍອດນິຍົມ ทันที (ทุกชิ้นที่ถึงเกณฑ์ ไม่ใช่แค่อันดับ 1)
    const cardClass = ['prod-card', 'apc', state === 'ok' ? '' : `is-${state}`, isTopSeller ? 'is-top-seller' : ''].filter(Boolean).join(' ');
    const sold = Number(product.soldCount) || 0;
    const name = escapeHtml(product.name || '');
    return `
      <article class="${cardClass}" data-pid="${escapeHtml(product.id)}" data-beam-skip>
        ${isTopSeller ? `<span class="apc-badge">${FLAME_SVG}ຍອດນິຍົມ</span>` : ''}
        ${saleChipHTML(product)}
        <div class="${mediaClass}">${mediaBodyHTML(product, state, product.id)}</div>
        <div class="apc-nm" title="${name}">${name}</div>
        <div class="apc-dv"></div>
        <div class="apc-pr">${newPriceHTML(product)}</div>
        <div class="apc-st"><span>ຄົງເຫຼືອ <em>${nfmt(stock)}</em></span><i></i><span>ຂາຍແລ້ວ <span class="dm">${nfmt(sold)}</span></span></div>
        <button type="button" class="apc-btn" ${buyable ? '' : 'disabled'}>${buyLabel(state)}${state === 'ok' ? CHEV_SVG : ''}</button>
      </article>`;
  }

  // ກົດ "ຊື້ເລີຍ" -> ໄປໜ້າ product.html ເພື່ອເລືອກໄລຍະເວລາ/ຈຳນວນ ແລະ ຢືນຢັນສັ່ງຊື້ຢູ່ນັ້ນ
  // (ການສັ່ງຊື້ຈິງ + POST /api/orders/create ຄຸມຢູ່ product.js ແທນ)
  function wireBuyButtons(products) {
    grid.querySelectorAll('.prod-card[data-pid]').forEach((card) => {
      const btn = card.querySelector('.apc-btn');
      if (btn && btn.disabled) return;
      card.style.cursor = 'pointer';
      card.addEventListener('click', () => {
        window.location.href = `product.html?pid=${encodeURIComponent(card.dataset.pid)}&cat=${encodeURIComponent(catIndex)}`;
      });
    });
  }

  function wireSearch(allProducts) {
    if (!searchInput) return;
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      let visibleCount = 0;
      grid.querySelectorAll('.prod-card').forEach((card) => {
        const name = card.querySelector('.apc-nm')?.textContent.toLowerCase() || '';
        const match = name.includes(q);
        card.style.display = match ? '' : 'none';
        if (match) visibleCount++;
      });
      if (emptyEl) {
        if (visibleCount === 0 && allProducts.length > 0) {
          emptyEl.style.display = 'flex';
          const p = emptyEl.querySelector('p');
          if (p) p.innerHTML = 'ບໍ່ພົບສິນຄ້າທີ່ຄົ້ນຫາ<br>ລອງຄຳອື່ນ';
        } else {
          emptyEl.style.display = 'none';
        }
      }
    });
  }

  window.StorefrontData.fetchData()
    .then((data) => {
      const category = window.StorefrontData.categoryByIndex(data, catIndex)
        || { index: catIndex, name: `ໝວດໝູ່ ${catIndex}` };

      const { name } = window.StorefrontData.applyStoreBranding(data.store);
      if (titleEl) { titleEl.textContent = category.name; titleEl.classList.remove('is-loading'); }
      if (breadcrumbCurrent) breadcrumbCurrent.textContent = category.name;
      if (descEl) {
        descEl.textContent = (category.desc && String(category.desc).trim()) || SLOT_DESC[catIndex] || '';
        descEl.classList.remove('is-loading');
      }
      document.title = `${category.name} — ${name}`;

      const products = window.StorefrontData.productsByCategoryName(data, category.name);

      // ---- Hero (รูปปก+ชื่อหมวด+จำนวนรายการ) และแถบหมวดหมู่ ----
      (function () {
        const hTitle = document.querySelector('#hero-title');
        const hCount = document.querySelector('#hero-count');
        const hImg = document.querySelector('#hero-img');
        const chips = document.querySelector('#cat-chips');
        if (hTitle) hTitle.textContent = category.name;
        if (hCount) hCount.textContent = products.length + ' ລາຍການ';
        if (descEl && !descEl.textContent.trim()) descEl.textContent = 'ພົບ ' + products.length + ' ລາຍການໃນໝວດໝູ່ນີ້';
        const heroSrc = category.image; // รูปปกของหมวดนั้น (ตั้งในห้องแอดมิน) — ไม่มีรูป = ใช้ลายแดงดำแทน
        if (hImg && heroSrc) {
          // กรอบรูปปกปรับตามสัดส่วนรูปจริงอัตโนมัติ (พอดีเป๊ะ ไม่โดนครอป) — ระหว่างรอโหลดใช้สัดส่วนเริ่มต้นใน CSS
          const fitHero = () => {
            const w = hImg.naturalWidth, h = hImg.naturalHeight;
            if (!w || !h) return;
            const ar = Math.min(4, Math.max(1.2, w / h)); // กันรูปแคบ/ยาวผิดปกติ
            hImg.parentElement.style.setProperty('--hero-ar', ar.toFixed(4));
          };
          hImg.addEventListener('load', fitHero);
          hImg.src = heroSrc;
          hImg.hidden = false;
          if (hImg.complete) fitHero();
        }
        if (!chips) return;
        const cats = (data.categories || []).filter((c) => c && c.name);
        const all = (data.products || []).length;
        chips.innerHTML = `<a class="cat-chip" href="categories.html">ທັງໝົດ (${all})</a>` + cats.map((c) => {
          const n = window.StorefrontData.productsByCategoryName(data, c.name).length;
          const on = c.index === catIndex;
          return `<a class="cat-chip${on ? ' on' : ''}" href="category.html?cat=${encodeURIComponent(c.index)}"${on ? ' aria-current="page"' : ''}>${escapeHtml(c.name)} (${n})</a>`;
        }).join('');
        const active = chips.querySelector('.cat-chip.on');
        if (active) chips.scrollLeft = Math.max(0, active.offsetLeft - (chips.clientWidth - active.offsetWidth) / 2);
      })();

      if (!products.length) {
        showEmpty('ຍັງບໍ່ມີສິນຄ້າໃນໝວດນີ້<br>ກະລຸນາກັບມາເບິ່ງພາຍຫຼັງ');
        return;
      }

      const topSellerId = findTopSellerId(products);

      // ---- เรียงลำดับ (ค่าเริ่มต้น / ราคา / ชื่อ) ----
      let sortMode = 'default';
      function sortProducts(list) {
        if (sortMode === 'default') return list;
        const arr = list.slice();
        const priceOf = (p) => {
          const v = window.StorefrontData.productDisplayPrice(p, resellerInfo);
          return v === null || v === undefined ? Infinity : Number(v);
        };
        const nameOf = (p) => String(p.name || '');
        if (sortMode === 'price-asc') arr.sort((x, y) => priceOf(x) - priceOf(y));
        else if (sortMode === 'price-desc') arr.sort((x, y) => {
          const px = priceOf(x), py = priceOf(y);
          if (px === Infinity && py === Infinity) return 0;
          if (px === Infinity) return 1;
          if (py === Infinity) return -1;
          return py - px;
        });
        else if (sortMode === 'name-asc') arr.sort((x, y) => nameOf(x).localeCompare(nameOf(y), 'lo'));
        else if (sortMode === 'name-desc') arr.sort((x, y) => nameOf(y).localeCompare(nameOf(x), 'lo'));
        return arr;
      }
      (function wireSort() {
        const dd = document.querySelector('#sortDd');
        const btn = document.querySelector('#sortBtn');
        const menu = document.querySelector('#sortMenu');
        const label = document.querySelector('#sortLabel');
        if (!dd || !btn || !menu) return;
        const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        function setOpen(open) {
          menu.hidden = !open;
          dd.classList.toggle('open', open);
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
        function mark() {
          menu.querySelectorAll('.sort-opt').forEach((o) => {
            const on = o.dataset.sort === sortMode;
            o.classList.toggle('on', on);
            o.setAttribute('aria-selected', on ? 'true' : 'false');
            const c = o.querySelector('svg');
            if (on && !c) o.insertAdjacentHTML('beforeend', CHECK);
            if (!on && c) c.remove();
          });
        }
        mark();
        btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(menu.hidden); });
        menu.addEventListener('click', (e) => {
          const o = e.target.closest('.sort-opt');
          if (!o) return;
          sortMode = o.dataset.sort;
          label.textContent = o.childNodes[0].textContent.trim();
          mark();
          setOpen(false);
          renderGrid();
        });
        document.addEventListener('click', (e) => { if (!dd.contains(e.target)) setOpen(false); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
      })();

      // ສ້າງກຣິດໃໝ່ (ສິນຄ້າທີ່ແອດມິນປັກໝຸດຂຶ້ນກ່ອນ) + ຄົງຄ່າຄົ້ນຫາທີ່ພິມຄ້າງໄວ້
      function renderGrid() {
        grid.innerHTML = sortProducts(orderProducts(products)).map((p) => cardHTML(p, topSellerId)).join('');
        if (emptyEl) emptyEl.style.display = 'none';
        wireBuyButtons(products);
        if (searchInput && searchInput.value.trim()) searchInput.dispatchEvent(new Event('input'));
      }
      renderGrid();
      wireSearch(products);

      // ---- ຍິງເຊັກລາຄາຕົວແທນຕໍ່ (ບໍ່ບລັອກການເຣນເດີຄັ້ງທຳອິດ) ຖ້າເປັນຕົວແທນຄ່ອຍເຣນເດີການ໌ດໃໝ່ ----
      window.StorefrontData.fetchResellerInfo().then((info) => {
        if (!info.isReseller) return;
        resellerInfo = info;
        renderGrid();
      });
    })
    .catch(() => {
      if (titleEl) { titleEl.textContent = 'ໝວດໝູ່ສິນຄ້າ'; titleEl.classList.remove('is-loading'); }
      if (descEl) descEl.classList.remove('is-loading');
      showEmpty('ດຶງຂໍ້ມູນສິນຄ້າບໍ່ສຳເລັດ<br>ກະລຸນາໂຫຼດໜ້ານີ້ໃໝ່ພາຍຫຼັງ');
    });
});
