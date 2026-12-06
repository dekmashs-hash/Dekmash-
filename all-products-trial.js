/* all-products-trial.js — "สินค้าทั้งหมด": แถวสินค้าแยกตามหมวดหมู่ เลื่อนซ้าย-ขวาได้ 2 การ์ดต่อหน้าจอ
   v5: เปลี่ยนการ์ดและหัวหมวดเป็นดีไซน์ใหม่ตามไฟล์จำลอง (สีทั้งหมดอยู่ใน all-products-trial.css ผูกกับธีมเว็บ)
   - ยังคงคลาส .prod-card / .prod-media ไว้ เพื่อให้เอฟเฟกต์กดค้าง (prod-press-fx) และสถานะ "ปรับปรุง/หมด" ทำงานต่อได้
   - เรียงลำดับ: ขายดี (soldCount มาก) ก่อน -> รองลงมาสต็อกเยอะ -> ชื่อ */
document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('allProducts');
  if (!root || !window.StorefrontData) return;
  const SD = window.StorefrontData;

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const n = (v) => Number(v || 0).toLocaleString('en-US');

  let resellerInfo = { isReseller: false, discountPercent: 0 };

  // ไอคอน (SVG ล้วน ไม่ใช้ emoji) — stroke/fill เป็น currentColor เพื่อเปลี่ยนสีตามธีมได้
  const GEAR_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.04 1.56V19.5a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.96 17.85a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.04H2.5a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.15 6.99a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H8.6a1.7 1.7 0 0 0 1.04-1.56V.5a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.04 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V6.6a1.7 1.7 0 0 0 1.56 1.04h.09a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.04Z"/></svg>`;
  const WRENCH_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L2 19l3 3 7.3-7.3a4 4 0 0 0 5.4-5.4l-2.8 2.8-2-2Z"/></svg>`;
  const LOCK_SVG = `<svg class="soldout-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`;
  const BOX_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>`;
  const FLAME_SVG = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.6 1.5c.4 2.6-.9 4.2-2.3 5.9C8.7 9.3 7 11.2 7 14.3a5.5 5.5 0 0 0 5.3 5.7c3.2.1 5.7-2.3 5.7-5.5 0-2.1-.9-3.7-2-5 .1 1.6-.5 2.7-1.5 3.3.6-3.5-.5-8-1.9-11.3Z"/></svg>`;
  const CHEV_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>`;

  // สถานะของสินค้า: 'ok' พร้อมขาย, 'paused' แอดมินปิดขายเอง, 'soldout' สินค้าหมดจริง
  function stockState(product, stock) {
    if (product.paused) return 'paused';
    if (!(stock > 0)) return 'soldout';
    return 'ok';
  }

  function mediaHTML(product) {
    // ไม่มีรูปสินค้า -> ใช้โลโก้ร้านที่ตั้งในห้องแอดมินแทน (รูปโหลดไม่ขึ้นก็เปลี่ยนเป็นโลโก้ ดู storefront-data.js)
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

  // สุ่มดีเลย์ 0..-2.5s ต่อสินค้า เพื่อไม่ให้การ์ดในแถวเดียวกันขยับพร้อมกันเป๊ะ
  function fxDelay(id) {
    const str = String(id || '');
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return -(h % 250) / 100;
  }

  // บริเวณรูปสินค้า: "พร้อมขาย" โชว์รูป/ไอคอนปกติ,
  // "ปรับปรุง" โชว์ฟันเฟือง+ประแจ + แถบโหลด, "หมด" โชว์โบ SOLD OUT + ไอคอนล็อก (สไตล์อยู่ใน style.css)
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

  // แถวราคา: มีโปร -> ราคาใหม่ + ราคาเดิมขีดทับ ; สินค้าแบบมีหลายระยะเวลา -> ขึ้นคำว่า "ເລີ່ມ" (ราคาเริ่มต้น)
  function priceHTML(product) {
    const price = SD.productDisplayPrice(product, resellerInfo);
    if (price === null) return `<b>₭ 0</b>`;
    const pp = SD.productPromo(product, resellerInfo);
    if (pp) return `<b>${SD.formatKip(pp.newPrice)}</b><s class="apc-old">${SD.formatKip(pp.oldPrice)}</s>`;
    const from = product.duration_enabled ? '<small>ເລີ່ມ</small>' : '';
    const tag = resellerInfo.isReseller ? '<span class="apc-tag">ຕົວແທນ</span>' : '';
    return `${from}<b>${SD.formatKip(price)}</b>${tag}`;
  }

  // ป้ายลดราคามุมขวาบนของรูป (โชว์เป็น % ; ลดน้อยกว่า 1% โชว์เป็นจำนวนเงินแทน)
  function saleChipHTML(product) {
    const pp = SD.productPromo(product, resellerInfo);
    if (!pp) return '';
    const txt = pp.pct >= 1 ? `${pp.upTo ? 'ເຖິງ ' : ''}-${pp.pct}%` : pp.label;
    return `<span class="apc-sale">${escapeHtml(txt)}</span>`;
  }

  // หาสินค้าที่ "ขายดีสุด" ในรายการที่กำลังโชว์ (soldCount สูงสุด และต้อง > 0 จึงจะติดป้าย "ຍອດນິຍົມ")
  // คิดแยกต่อหมวด ไม่ใช่ทั้งร้าน ถ้ายอดขายเป็น 0 หมดจะไม่มีใครติดป้าย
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

  function sortProducts(list) {
    return list.slice().sort((a, b) =>
      (Number(b.soldCount) || 0) - (Number(a.soldCount) || 0) ||
      SD.productTotalStock(b) - SD.productTotalStock(a) ||
      String(a.name).localeCompare(String(b.name)));
  }

  function cardHTML(product, topSellerId) {
    const stock = SD.productTotalStock(product);
    const buyable = SD.isProductBuyable(product);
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
        <div class="apc-pr">${priceHTML(product)}</div>
        <div class="apc-st"><span>ຄົງເຫຼືອ <em>${n(stock)}</em></span><i></i><span>ຂາຍແລ້ວ <span class="dm">${n(sold)}</span></span></div>
        <button type="button" class="apc-btn" ${buyable ? '' : 'disabled'}>${buyLabel(state)}${state === 'ok' ? CHEV_SVG : ''}</button>
      </article>`;
  }

  function render(data) {
    const html = (data.categories || []).map((c) => {
      const items = sortProducts(SD.productsByCategoryName(data, c.name));
      if (!items.length) return '';
      const topId = findTopSellerId(items);
      return `<div class="ap-cat">
        <div class="ap-cat-head">
          <span class="ap-h-ico">${BOX_SVG}</span>
          <div class="ap-h-ttl" title="${escapeHtml(c.name)}">${escapeHtml(c.name)}</div>
          <span class="ap-h-rule"></span>
          <a class="ap-h-all" href="category.html?cat=${c.index}">ເບິ່ງທັງໝົດ ${CHEV_SVG}</a>
        </div>
        <div class="ap-row">${items.map((p) => cardHTML(p, topId)).join('')}</div>
      </div>`;
    }).join('');
    root.innerHTML = html || '<div class="ap-empty">ຍັງບໍ່ມີສິນຄ້າ</div>';
  }

  // กดการ์ด/ปุ่ม "ລາຍລະອຽດ" -> ไปหน้าสินค้า (เหมือนหน้าหมวดหมู่)
  root.addEventListener('click', (e) => {
    const card = e.target.closest('.prod-card[data-pid]');
    if (!card) return;
    const btn = e.target.closest('.apc-btn');
    if (btn && btn.disabled) return;
    window.location.href = `product.html?pid=${encodeURIComponent(card.dataset.pid)}`;
  });

  SD.fetchData().then(render).catch(() => {
    root.innerHTML = '<div class="ap-empty">ດຶງຂໍ້ມູນສິນຄ້າບໍ່ສຳເລັດ, ກະລຸນາໂຫຼດໜ້ານີ້ໃໝ່</div>';
  });
});
