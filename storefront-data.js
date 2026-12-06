/* =========================================================
   storefront-data.js
   -------------------------------------------------------
   ຊັ້ນຂໍ້ມູນທີ່ໃຊ້ຮ່ວມກັນລະຫວ່າງ index.html (storefront.js) ແລະ
   category.html (category.js) — ດຶງຂໍ້ມູນຮ້ານ (ໝວດໝູ່/ສິນຄ້າ/ສະຕັອກ)
   ຈິງຈາກ Worker (GET /api/public/storefront) ແທນລະບົບ demo ເກົ່າທີ່
   ເກັບໄວ້ໃນ localStorage ຂອງ browser (store-data.js)

   Worker ເປັນຄົນໄປດຶງຈາກ Supabase ດ້ວຍ service_role key ເອງ (key ບໍ່ເຄີຍ
   ຫຼຸດມາຮອດ browser) ແລ້ວຄັດກອງສະເພາະຟິວທີ່ຈຳເປັນສຳລັບໜ້າຮ້ານກ່ອນສົ່ງກັບມາ
   — ບໍ່ມີ service key ແລະ ບໍ່ມີລະຫັດສິນຄ້າຈິງ (product_codes) ຫຼຸດອອກມາ
   ========================================================= */

(function (global) {
  const ENDPOINT = '/api/public/storefront';

  let cachedPromise = null;

  // ---------- ໂລໂກ້ຮ້ານ (ຈາກ "ຕັ້ງຄ່າຮ້ານ") — ໃຊ້ແທນຮູບສິນຄ້າເມື່ອສິນຄ້າບໍ່ມີຮູບ ຫຼືຮູບໂຫຼດບໍ່ຂຶ້ນ ----------
  let storeLogo = '';
  function storeLogoUrl() {
    if (storeLogo) return storeLogo;
    // ສຳຮອງ: ຖ້າຍັງບໍ່ໄດ້ດຶງຂໍ້ມູນຮ້ານ ໃຫ້ເອົາຈາກໂລໂກ້ທີ່ສະແດງຢູ່ header ຂອງໜ້ານັ້ນ
    const el = document.querySelector('.logo img');
    return (el && el.getAttribute('src')) || 'assets/logo.png';
  }

  (function setupProductImageFallback() {
    const st = document.createElement('style');
    st.textContent = '.prod-img.is-logo-fallback,#prodImg.is-logo-fallback{object-fit:contain!important;padding:14%;box-sizing:border-box}';
    document.head.appendChild(st);
    // error ຂອງ <img> ບໍ່ bubble ຈຶ່ງຟັງແບບ capture — (CSP ບລັອກ onerror ໃນ HTML ຈຶ່ງໃຊ້ວິທີນີ້)
    function handleImgFail(img) {
      if (!img || img.tagName !== 'IMG') return;
      if (!(img.classList.contains('prod-img') || img.id === 'prodImg')) return;
      if (img.dataset.fb) return; // ໂລໂກ້ກໍ່ໂຫຼດບໍ່ໄດ້ ຢຸດ ບໍ່ວົນລູບ
      const logo = storeLogoUrl();
      const cur = img.currentSrc || img.src;
      if (!img.dataset.retried && cur !== logo) {
        // ລອງໂຫຼດຮູບສິນຄ້າອີກ 1 ຄັ້ງກ່ອນ (ກັນເນັດສະດຸດຊົ່ວຄາວ)
        img.dataset.retried = '1';
        img.src = cur + (cur.indexOf('?') >= 0 ? '&' : '?') + 'r=' + Date.now();
        return;
      }
      toLogo(img);
    }

    // สลับเป็นโลโก้ร้านทันที (ใช้ทั้งตอน error และตอนรูปค้างโหลดไม่ขึ้น)
    function toLogo(img) {
      if (!img || img.dataset.fb) return;
      const logo = storeLogoUrl();
      img.dataset.fb = '1';
      if (logo) {
        img.removeAttribute('srcset');
        img.loading = 'eager';
        img.classList.add('is-logo-fallback');
        img.src = logo;
      }
    }
    document.addEventListener('error', (e) => handleImgFail(e.target), true);

    // ກວດຮູບທີ່ເພິ່ນພັງໄປແລ້ວກ່ອນ listener ເຮັດວຽກ (complete ແຕ່ກວ້າງ 0) — ເຊັ່ນ ຮູບທີ່ error ຕອນໜ້າກຳລັງສ້າງ
    function sweep(root) {
      const now = Date.now();
      (root || document).querySelectorAll('img.prod-img, img#prodImg').forEach((img) => {
        if (!img.getAttribute('src') || img.dataset.fb) return;
        if (img.complete && img.naturalWidth === 0) { handleImgFail(img); return; }
        if (img.complete) return; // โหลดสำเร็จแล้ว
        // รูปค้าง (ไม่มี error ไม่มี load — เกิดบ่อยบน iOS/เน็ตมือถือ แสดงเป็นไอคอน ? สีฟ้า)
        // รอบแรก: บังคับโหลดเลย (กัน lazy ค้าง) · ถ้ายังไม่มาอีก ~6 วิ -> ใช้โลโก้ร้านแทน
        if (!img.dataset.seen) { img.dataset.seen = String(now); if (img.loading === 'lazy') img.loading = 'eager'; return; }
        if (now - Number(img.dataset.seen) > 6000) toLogo(img);
      });
    }
    setInterval(() => { if (!document.hidden) sweep(); }, 2000);
    window.addEventListener('load', () => { sweep(); setTimeout(sweep, 1500); setTimeout(sweep, 4000); setTimeout(sweep, 8000); });
    try {
      let t = null;
      new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => sweep(), 2500); })
        .observe(document.documentElement, { childList: true, subtree: true });
    } catch (_) { /* ບໍ່ຮອງຮັບ ກໍ່ຂ້າມໄປ */ }
  })();

  // ດຶງຂໍ້ມູນຮ້ານ (cache ໄວ້ໃນ session ນີ້ — ຮຽກຫຼາຍບ່ອນໃນໜ້າດຽວກັນຈະບໍ່ຍິງຊ້ຳ)
  // ໃສ່ force = true ເພື່ອບັງຄັບດຶງໃໝ່ (ເຊັ່ນ ຫຼັງ retry)
  function fetchData(force) {
    if (!cachedPromise || force) {
      // cache: 'no-store' — บังคับให้ browser ไปดึงข้อมูลจาก network จริงทุกครั้ง
      // ห้ามใช้ response เก่าที่ browser เคย cache ไว้ (สาเหตุที่ข้อมูลเก่าเคยโผล่มา
      // แวบหนึ่งตอนรีเฟรชหน้าเว็บ ก่อนจะถูกแทนที่ด้วยข้อมูลจริง)
      cachedPromise = fetch(ENDPOINT, { headers: { Accept: 'application/json' }, cache: 'no-store' })
        .then((res) => {
          if (!res.ok) throw new Error(`storefront endpoint responded ${res.status}`);
          return res.json();
        })
        .then((data) => {
          if (data && data.error) throw new Error(data.error);
          if (data && data.store && data.store.logoUrl) storeLogo = String(data.store.logoUrl).trim();
          return data;
        })
        .catch((err) => {
          cachedPromise = null; // ບໍ່ cache ຄວາມຜິດພາດ — ໃຫ້ຮຽກໃໝ່ໄດ້ຄັ້ງໜ້າ
          console.error('StorefrontData: fetchData failed', err);
          throw err;
        });
    }
    return cachedPromise;
  }

  function formatKip(amount) {
    return `₭ ${Number(amount || 0).toLocaleString('de-DE')}`;
  }

  /* ---------- ราคาตัวแทน (reseller pricing) ----------
     ดึงสถานะตัวแทนของคนที่ login อยู่ (GET /api/account/reseller-status) แค่ครั้งเดียวต่อ
     session แล้วนำสูตรเดียวกับ RPC get_effective_price ของฝั่ง Supabase มาคิดราคาที่จะโชว์
     บนการ์ดสินค้า/หน้ารายละเอียด: มี reseller_price เฉพาะตัวไหม -> ใช้เลย, ไม่มี -> เอา
     ราคาปกติ x (1 - discount_percent/100) ปัดเศษ ถ้าไม่ใช่ตัวแทนหรือยังไม่ login คืนราคาปกติ */
  let resellerInfoPromise = null;
  function fetchResellerInfo(force) {
    if (!resellerInfoPromise || force) {
      resellerInfoPromise = fetch('/api/account/reseller-status', { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          const status = data && data.status;
          if (status && status.is_reseller) {
            // customPrices: ລາຄາທີ່ແອດມິນຕັ້ງສະເພາະຕົວແທນຄົນນີ້ — map ຂອງ scope_key ('p:<productId>' / 'd:<durationId>') -> ລາຄາ
            const customPrices = {};
            ((data && data.customPrices) || []).forEach((r) => {
              if (r && r.scope_key && r.price !== null && r.price !== undefined) {
                customPrices[r.scope_key] = Number(r.price);
              }
            });
            return { isReseller: true, group2: !!status.group2, noShared: status.use_shared_price === false, discountPercent: Number(status.discount_percent) || 0, customPrices };
          }
          return { isReseller: false, discountPercent: 0, customPrices: {} };
        })
        .catch(() => ({ isReseller: false, discountPercent: 0, customPrices: {} }));
    }
    return resellerInfoPromise;
  }

  // basePrice + resellerPrice (คอลัมน์เฉพาะสินค้า/ระยะเวลานั้น, อาจเป็น null) + resellerInfo
  // ({isReseller, discountPercent} จาก fetchResellerInfo()) -> ราคาที่จะโชว์จริง
  // ids (optional) = { productId, durationId } — ถ้าส่งมา และแอดมินตั้งราคาเฉพาะตัวแทนคนนี้ไว้ จะใช้ราคานั้นก่อนเสมอ
  function effectivePrice(basePrice, resellerPrice, resellerInfo, ids) {
    const base = Number(basePrice) || 0;
    if (!resellerInfo || !resellerInfo.isReseller) return promoPrice(base, ids && ids.promos, ids && ids.durationId);
    if (ids && resellerInfo.customPrices) {
      const key = ids.durationId ? `d:${ids.durationId}` : `p:${ids.productId}`;
      const custom = resellerInfo.customPrices[key];
      if (custom !== undefined && Number.isFinite(custom)) return custom;
    }
    // ตัวแทน 2 (ตั้งชื่อแล้ว): ใช้ resellerPrice2 ถ้ามี ก่อนราคาตัวแทนปกติ (ตรงกับ get_effective_price)
    const p2 = ids && ids.resellerPrice2;
    if (resellerInfo.noShared) return Math.round(base * (1 - (resellerInfo.discountPercent || 0) / 100)); // ปิดใช้ราคากลาง
    if (resellerInfo.group2 && p2 !== null && p2 !== undefined && p2 !== '') {
      return Number(p2);
    }
    if (resellerPrice !== null && resellerPrice !== undefined && resellerPrice !== '') {
      // resellerPrice ຄືລາຄາສຸດທ້າຍທີ່ຕົວແທນຈ່າຍໂດຍກົງ (ບໍ່ແມ່ນຈຳນວນທີ່ລົດ)
      return Number(resellerPrice);
    }
    return Math.round(base * (1 - (resellerInfo.discountPercent || 0) / 100));
  }


  /* ---------- โปรโมชั่น (promotions) ----------
     Worker ส่ง product.promos = [{ id, mode: 'percent'|'fixed', percent, amount, endsAt }] มาให้เฉพาะโปรที่กำลังใช้งานอยู่
     ฝั่งนี้คิดราคาโชว์ด้วยสูตรเดียวกับ SQL promo_discount (เลือกส่วนลดที่มากที่สุด) — ราคาที่หักจริงตอนซื้อคิดใน Supabase
     ตัวแทน (reseller) ไม่ได้ราคาโปร (ใช้ราคาตัวแทนเหมือนเดิม) */
  // durationId (optional): โปรที่ผูกกับระยะเวลาเฉพาะ (pr.durationId) ใช้ได้เฉพาะระยะนั้น ; ไม่ผูก = ใช้ทุกระยะ
  function promoOff(price, promos, durationId) {
    const now = Date.now();
    let best = 0;
    let bestPromo = null;
    (promos || []).forEach((pr) => {
      if (pr.durationId && pr.durationId !== durationId) return; // โปรของระยะอื่น
      if (pr.endsAt && new Date(pr.endsAt).getTime() <= now) return; // หมดเวลาแล้ว (นาฬิกาฝั่งลูกค้า)
      const off = pr.mode === 'percent'
        ? Math.round((Number(price) || 0) * (Number(pr.percent) || 0) / 100)
        : (Number(pr.amount) || 0);
      if (off > best) { best = off; bestPromo = pr; }
    });
    best = Math.min(best, Number(price) || 0);
    return { off: best, promo: bestPromo };
  }
  function promoPrice(price, promos, durationId) {
    const p = Number(price) || 0;
    return Math.max(0, p - promoOff(p, promos, durationId).off);
  }

  function fmtDots(n) { return Number(n || 0).toLocaleString('de-DE'); }

  // ข้อมูลโปรของสินค้า 1 ชิ้นสำหรับการ์ด: { oldPrice, newPrice, off, label, kind, endsAt } หรือ null (ไม่มีโปร / เป็นตัวแทน)
  // label: ลด % -> "11%" , ลดเป็นราคา -> "-5.000"
  function productPromo(product, resellerInfo) {
    if (!product || (resellerInfo && resellerInfo.isReseller)) return null;
    const promos = product.promos;
    if (!promos || !promos.length) return null;
    const rows = product.duration_enabled
      ? (product.durations || []).map((d) => ({ base: Number(d.price), did: d.id })).filter((r) => Number.isFinite(r.base) && r.base > 0)
      : [{ base: Number(product.price) || 0, did: null }];
    let pick = null;
    let maxPct = 0;
    let minPct = Infinity;
    let hits = 0;
    rows.forEach(({ base, did }) => {
      const r = promoOff(base, promos, did);
      if (r.off <= 0 || !r.promo) return;
      const np = base - r.off;
      // % ที่ลดจริงของแถวนี้ (ปัดเศษ) — ใช้โชว์บนป้าย
      const rowPct = r.promo.mode === 'percent' ? Number(r.promo.percent) || 0 : Math.round((r.off / base) * 100);
      hits++;
      maxPct = Math.max(maxPct, rowPct);
      minPct = Math.min(minPct, rowPct);
      if (!pick || np < pick.newPrice) pick = { oldPrice: base, newPrice: np, off: r.off, promo: r.promo };
    });
    if (!pick) return null;
    const isPct = pick.promo.mode === 'percent';
    return {
      oldPrice: pick.oldPrice,
      newPrice: pick.newPrice,
      off: pick.off,
      kind: isPct ? 'percent' : 'fixed',
      label: isPct ? `${Number(pick.promo.percent)}%` : `-${fmtDots(pick.off)}`,
      pct: maxPct,                          // % สูงสุดที่ลดได้ (0 = ลดน้อยกว่า 1% -> ป้ายโชว์เป็นจำนวนเงินแทน)
      upTo: hits > 1 && maxPct !== minPct,  // หลายระยะเวลาที่ % ไม่เท่ากัน -> ป้ายขึ้นคำว่า "ເຖິງ" (สูงสุด)
      endsAt: pick.promo.endsAt,
    };
  }

  // % ที่ลดจากราคาเดิม -> ราคาใหม่ (ใช้บนหน้ารายละเอียดสินค้า)
  function discountPct(oldPrice, newPrice) {
    const o = Number(oldPrice) || 0;
    if (o <= 0) return 0;
    return Math.round(((o - (Number(newPrice) || 0)) / o) * 100);
  }

  // ป้ายลดราคา: ริบบิ้นแดงห้อยมุมซ้ายบนของการ์ด (หัวทอง + แสงวิบวับ) โชว์ "SALE" + % ที่ลด
  // - ลดเป็น % หรือลดเป็นจำนวนเงิน -> โชว์เป็น "-NN%" เสมอ (ปัดเศษ) ; ถ้าลดน้อยกว่า 1% โชว์จำนวนเงินแทน
  // - สินค้าหลายระยะเวลาที่ % ไม่เท่ากัน -> หัวป้ายขึ้น "ເຖິງ" (สูงสุด)
  // สไตล์อยู่ใน promo.css (.prod-promo-badge)
  function promoBadgeHTML(pp) {
    if (!pp) return '';
    const showPct = pp.pct >= 1;
    const big = showPct ? `-${pp.pct}<small>%</small>` : escapeHtmlLocal(`-${fmtDots(pp.off)}`);
    const cls = ['prod-promo-badge', showPct ? '' : 'is-amount', pp.pct >= 100 ? 'is-wide' : ''].filter(Boolean).join(' ');
    const top = pp.upTo ? 'ເຖິງ' : 'SALE';
    return `<div class="${cls}" role="img" aria-label="ລົດລາຄາ ${escapeHtmlLocal(showPct ? pp.pct + '%' : fmtDots(pp.off))}"><span class="ppb-in"><span class="ppb-top">${top}</span><span class="ppb-num">${big}</span></span></div>`;
  }
  // ราคาบนการ์ด: ราคาเดิมขีดทับ + ราคาใหม่สีแดง
  function promoPriceHTML(pp) {
    return `<div class="prod-price has-promo"><s class="pp-old">${formatKip(pp.oldPrice)}</s><span class="pp-new">${formatKip(pp.newPrice)}</span></div>`;
  }

  // ລາຄາທີ່ຈະໂຊວ໌ໃນກາຕູນ: ສິນຄ້າທຳມະດາ = price ຂອງມັນເລີຍ,
  // ສິນຄ້າແບບມີໄລຍະເວລາ (duration_enabled) = ລາຄາຕ່ຳສຸດໃນບັນດາໄລຍະທີ່ຕັ້ງໄວ້ (null ຖ້າຍັງບໍ່ຕັ້ງລາຄາໃດເລີຍ)
  // resellerInfo (optional): ถ้าส่งมา จะคำนวณเป็นราคาตัวแทนแทนราคาปกติ (ดู effectivePrice ด้านบน)
  function productDisplayPrice(product, resellerInfo) {
    if (!product) return null;
    if (product.duration_enabled) {
      const prices = (product.durations || [])
        .map((d) => effectivePrice(d.price, d.resellerPrice, resellerInfo, { productId: product.id, durationId: d.id, resellerPrice2: d.resellerPrice2, promos: product.promos }))
        .filter((n) => Number.isFinite(n) && n > 0);
      return prices.length ? Math.min(...prices) : null;
    }
    return effectivePrice(product.price, product.resellerPrice, resellerInfo, { productId: product.id, durationId: null, resellerPrice2: product.resellerPrice2, promos: product.promos });
  }

  // ສະຕັອກລວມທີ່ຈະໂຊວ໌: ສິນຄ້າແບບມີໄລຍະເວລາ = ລວມສະຕັອກທຸກໄລຍະ, ທຳມະດາ = stock ຂອງມັນເລີຍ
  function productTotalStock(product) {
    if (!product) return 0;
    if (product.duration_enabled) {
      return (product.durations || []).reduce((sum, d) => sum + (d.stock || 0), 0);
    }
    return product.stock || 0;
  }

  function isProductBuyable(product) {
    if (!product) return false;
    if (product.paused) return false;
    return productTotalStock(product) > 0;
  }

  function productsByCategoryName(data, categoryName) {
    const target = (categoryName || '').trim();
    if (!target) return [];
    // สินค้าหนึ่งตัวอยู่ได้หลายหมวด (เก็บใน products.category คั่นด้วย "|")
    return (data.products || []).filter((p) =>
      String(p.category || '').split('|').some((c) => c.trim() === target)
    );
  }

  function categoryByIndex(data, index) {
    const idx = Number(index);
    return (data.categories || []).find((c) => c.index === idx) || null;
  }

  // ຄ່າເລີ່ມຕົ້ນ (ໃຊ້ຕອນແອດມິນຍັງບໍ່ໄດ້ຕັ້ງຊື່ຮ້ານ/ຄຳອະທິບາຍໃນ "ຕັ້ງຄ່າຮ້ານ") — ປ່ອຍວ່າງໄວ້
  // ບໍ່ໃສ່ຂໍ້ມູນຮ້ານເດີມ ເພື່ອບໍ່ໃຫ້ຂໍ້ມູນເກົ່າໂຜ່ອອກມາຖ້າແອດມິນຍັງບໍ່ໄດ້ຕັ້ງ
  const DEFAULT_STORE_NAME = '';
  const DEFAULT_TAGLINE = '';

  function escapeHtmlLocal(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // ເອົາຊື່ຮ້ານ/ຄຳອະທິບາຍທີ່ແອດມິນຕັ້ງໄວ້ (ຈາກ /api/public/storefront -> store.name / store.tagline)
  // ໄປໃສ່ທຸກຈຸດທີ່ມີໃນໜ້ານັ້ນ (header, hero, footer, ...) ໃຫ້ອັດຕະໂນມັດ — ບໍ່ວ່າຈະເປັນ index.html
  // ຫຼື category.html ກໍ່ໃຊ້ຟັງຊັນດຽວກັນນີ້ໄດ້ເລີຍ (element ໃດບໍ່ມີໃນໜ້ານັ້ນຈະຖືກຂ້າມແບບປອດໄພ)
  function applyStoreBranding(store) {
    const name = (store && store.name && String(store.name).trim()) || DEFAULT_STORE_NAME;
    const tagline = (store && store.tagline && String(store.tagline).trim()) || DEFAULT_TAGLINE;
    const taglineHTML = tagline.split('\n').map(escapeHtmlLocal).join('<br>');

    // ชื่อบนแท็บเบราว์เซอร์ — ใช้ชื่อร้านที่ตั้งใน "ຕັ້ງຄ່າຮ້ານ" (ถ้าไม่ได้ตั้งไว้ จะคง <title> เดิมของหน้าไว้)
    if (store && store.name && String(store.name).trim()) {
      document.title = name;
    }

    // ໂລໂກ້ຮ້ານ (settings.logo_url ຈາກ "ຕັ້ງຄ່າຮ້ານ") — ຖ້າແອດມິນອັບໂຫລດໄວ້ ໃຫ້ສະແດງແທນໄອຄອນເລີ່ມຕົ້ນ
    // (svg ຖົງເລີ່ມຕົ້ນ) ໃນທຸກບ່ອນທີ່ມີ .logo (header ຂອງ index.html / category.html)
    const logoUrl = store && store.logoUrl ? String(store.logoUrl).trim() : '';
    if (logoUrl) {
      document.querySelectorAll('.logo').forEach((el) => {
        el.classList.add('has-custom-logo');
        el.innerHTML = `<img src="${escapeHtmlLocal(logoUrl)}" alt="${escapeHtmlLocal(name)}">`;
      });
    }


    document.querySelectorAll('.brand-name, .brand-name-inline, .eyebrow-text, .headline .hl, footer .fname, footer .fcopy-name, .auth-brand')
      .forEach((el) => { el.textContent = name; });
    document.querySelectorAll('.sub')
      .forEach((el) => { el.innerHTML = taglineHTML; });

    applyAnnouncementBar(store && store.announcement);

    return { name, tagline };
  }

  // ---------- ແຖບປະກາດ (settings.announcement_text ຈາກ "ຕັ້ງຄ່າຮ້ານ") ----------
  // ແອດມິນຕັ້ງຄ່ານີ້ໄດ້ຢູ່ແລ້ວ (ຫ້ອງແອດມິນ -> ຕັ້ງຄ່າຮ້ານ -> ຂໍ້ຄວາມປະກາດ) ແຕ່ບໍ່ມີບ່ອນໃດໃນເວັບ
  // ໄຊທ໌ເອົາໄປໂຊວ໌ໃຫ້ລູກຄ້າເຫັນເລີຍ — ຟັງຊັນນີ້ສ້າງແຖບປະກາດເລັກໆໄວ້ເທິງສຸດຂອງໜ້າໃຫ້ອັດຕະໂນມັດ
  // (ສ້າງ style ໃນຕົວເອງ ບໍ່ອີງໃສ່ style.css ເພື່ອໃຫ້ໃຊ້ໄດ້ທຸກໜ້າ ລວມທັງ login.html/signup.html
  // ທີ່ໃຊ້ auth.css ແທນ) — ຖ້າແອດມິນປ່ອຍວ່າງ ຈະບໍ່ໂຊວ໌ຫຍັງເລີຍ, ລູກຄ້າກົດ × ປິດໄດ້ (ຈື່ໄວ້ດ້ວຍ
  // sessionStorage ຈົນກວ່າຈະປິດ browser ຫຼືຂໍ້ຄວາມປະກາດປ່ຽນໄປ)
  function applyAnnouncementBar(rawText) {
    // ปิดแถบประกาศสีแดงด้านบน: ลบแถบทิ้งเสมอ (อยากเปิดกลับ ให้ลบ 3 บรรทัดนี้)
    const oldBar = document.querySelector('.site-announcement-bar'); if (oldBar) oldBar.remove();
    return;
    const text = (rawText && String(rawText).trim()) || '';
    let bar = document.querySelector('.site-announcement-bar');

    if (!text) {
      if (bar) bar.remove();
      return;
    }

    if (!document.getElementById('site-announcement-style')) {
      const style = document.createElement('style');
      style.id = 'site-announcement-style';
      style.textContent = `
        .site-announcement-bar{position:relative;display:flex;align-items:center;gap:10px;
          background:linear-gradient(90deg,#990001,#ff0001);color:#fff;font-size:13px;
          font-weight:600;line-height:1.5;padding:9px 40px 9px 16px;text-align:center;
          justify-content:center;}
        .site-announcement-bar.is-hidden{display:none;}
        .site-announcement-close{position:absolute;right:8px;top:50%;transform:translateY(-50%);
          background:rgba(0,0,0,.18);border:none;color:#fff;width:22px;height:22px;border-radius:50%;
          font-size:15px;line-height:1;cursor:pointer;}
        .site-announcement-close:hover{background:rgba(0,0,0,.32);}
      `;
      document.head.appendChild(style);
    }

    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'site-announcement-bar';
      bar.innerHTML = '<span class="site-announcement-text"></span><button type="button" class="site-announcement-close" aria-label="ປິດ">×</button>';
      document.body.prepend(bar);
      bar.querySelector('.site-announcement-close').addEventListener('click', () => {
        bar.classList.add('is-hidden');
        try { sessionStorage.setItem('site_announcement_dismissed', text); } catch { /* private mode ฯลฯ ก็ปล่อยผ่าน ไม่ใช่ฟีเจอร์จำเป็น */ }
      });
    }

    bar.querySelector('.site-announcement-text').textContent = text;
    let dismissed = '';
    try { dismissed = sessionStorage.getItem('site_announcement_dismissed') || ''; } catch { /* private mode ฯลฯ ก็ปล่อยผ่าน */ }
    bar.classList.toggle('is-hidden', dismissed === text);
  }

  global.StorefrontData = {
    fetchData,
    storeLogoUrl,
    fetchResellerInfo,
    effectivePrice,
    formatKip,
    productDisplayPrice,
    promoPrice,
    promoOff,
    productPromo,
    discountPct,
    promoBadgeHTML,
    promoPriceHTML,
    productTotalStock,
    isProductBuyable,
    productsByCategoryName,
    categoryByIndex,
    applyStoreBranding,
  };
})(window);
