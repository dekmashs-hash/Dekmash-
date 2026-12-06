/* =========================================================
   weekly-best.js — ແຖບ "ສິນຄ້າຍອດນິຍົມ" (Best Seller) ໃນ index.html
   (ຢູ່ລະຫວ່າງ "ສິນຄ້າທີ່ຊື້ລ່າສຸດ" ແລະ "ໝວດໝູ່ແນະນຳ")

   - ດຶງຂໍ້ມູນຈິງຈາກ GET /api/public/weekly-best-sellers (ເຮັດຮຽງຍອດຂາຍຫຼາຍ -> ໜ້ອຍ)
   - ການ໌ດແນວນອນ 1 ໃບ: ຮູບຊ້າຍ · ປ້າຍ "ຍອດນິຍົມ" + ຂາຍແລ້ວ · ຊື່ · ຄົງເຫຼືອ · ຊ່ວງລາຄາ · ປຸ່ມ "ເບິ່ງລາຍລະອຽດ"
   - ປຸ່ມ ກ່ອນໜ້າ/ຖັດໄປ + ຈຸດບອກໜ້າ, ເລື່ອນອັດຕະໂນມັດ, ປັດນິ້ວຊ້າຍ/ຂວາໄດ້
   - ບໍ່ມີຂໍ້ມູນປອມ: ບໍ່ມີຍອດຂາຍ/ດຶງຂໍ້ມູນບໍ່ໄດ້ -> ເຊື່ອງ section ນີ້ທັງໝົດ
   - ສີ/ສະໄຕລ໌ຢູ່ popular-best.css (ໃຊ້ຕົວແປຣທີມເວັບ)
   ========================================================= */

document.addEventListener('DOMContentLoaded', async () => {
  const section = document.getElementById('weeklyBestSection');
  const root = document.getElementById('wbWrap');
  const slidesEl = document.getElementById('wbTrack');
  const dotsEl = document.getElementById('wbDots');
  const prevBtn = document.getElementById('wbPrev');
  const nextBtn = document.getElementById('wbNext');
  const card = document.getElementById('wbCard');
  if (!section || !root || !slidesEl || !dotsEl || !prevBtn || !nextBtn || !card) return;

  const INTERVAL_MS = 4000;

  const TREND_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>';
  const CHEV_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>';
  const IMG_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5-9 9"/></svg>';

  let resellerInfo = { isReseller: false, discountPercent: 0 };

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }
  function num(n) { return Number(n || 0).toLocaleString('en-US'); }
  function kipNum(n) { return Number(n || 0).toLocaleString('de-DE'); }
  function formatKip(n) {
    if (window.StorefrontData && typeof window.StorefrontData.formatKip === 'function') return window.StorefrontData.formatKip(n);
    return `₭ ${kipNum(n)}`;
  }

  // ຊ່ວງລາຄາ: ຕ່ຳສຸດ - ສູງສຸດ (ສິນຄ້າມີຫຼາຍໄລຍະເວລາ) ຫຼື ລາຄາດຽວ
  function priceText(product) {
    const SD = window.StorefrontData;
    let prices = [];
    if (product.duration_enabled && Array.isArray(product.durations)) {
      prices = product.durations
        .map((d) => (SD.productDisplayPrice ? SD.productDisplayPrice({ ...product, duration_enabled: true, durations: [d] }, resellerInfo) : Number(d.price)))
        .filter((n) => Number.isFinite(n) && n > 0);
    } else {
      const p = SD.productDisplayPrice(product, resellerInfo);
      if (Number.isFinite(p)) prices = [p];
    }
    if (!prices.length) return '₭ 0';
    const lo = Math.min(...prices);
    const hi = Math.max(...prices);
    return lo === hi ? formatKip(lo) : `${formatKip(lo)} - ${kipNum(hi)}`;
  }

  function imgHTML(product) {
    const logo = (window.StorefrontData && window.StorefrontData.storeLogoUrl && window.StorefrontData.storeLogoUrl()) || '';
    const src = product.image_url || logo;
    if (!src) return IMG_SVG;
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(product.name)}" class="${product.image_url ? '' : 'is-logo-fallback'}" loading="lazy" decoding="async" draggable="false">`;
  }

  function slideHTML(it) {
    const p = it.product;
    const stock = window.StorefrontData.productTotalStock(p);
    const sold = Number(p.soldCount) || Number(it.soldThisWeek) || 0;
    return `<a class="pb-slide" href="product.html?pid=${encodeURIComponent(p.id)}" draggable="false">
      <div class="pb-img">${imgHTML(p)}</div>
      <div class="pb-info">
        <div class="pb-row"><span class="pb-hot">${TREND_SVG}ຍອດນິຍົມ</span><span class="pb-sold">ຂາຍແລ້ວ ${num(sold)} ຊິ້ນ</span></div>
        <div class="pb-name" title="${escapeHtml(p.name || '')}">${escapeHtml(p.name || 'ໃສ່ຊື່ສິນຄ້າ')}</div>
        <div class="pb-left">ຄົງເຫຼືອ ${num(stock)} ຊິ້ນ</div>
        <div class="pb-price">${escapeHtml(priceText(p))}</div>
        <span class="pb-btn">ເບິ່ງລາຍລະອຽດ ${CHEV_SVG}</span>
      </div>
    </a>`;
  }

  function hideSection() { section.style.display = 'none'; }

  function init(items) {
    const n = items.length;
    slidesEl.innerHTML = items.map(slideHTML).join('');
    dotsEl.innerHTML = items.map((_, i) => `<i data-i="${i}"></i>`).join('');
    // ຕ້ອງລຶບ class u-hidden ອອກ (style.css: .u-hidden{display:none})
    section.classList.remove('u-hidden');
    section.style.display = '';
    root.classList.toggle('has-nav', n > 1);

    let cur = 0;
    let timer = null;
    let paused = false;
    function go(i) {
      cur = (i + n) % n;
      slidesEl.style.transform = `translateX(-${cur * 100}%)`;
      [...dotsEl.children].forEach((d, k) => d.classList.toggle('on', k === cur));
    }
    go(0);
    if (n < 2) return;

    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function start() {
      stop();
      if (reduce) return;
      timer = setInterval(() => { if (!paused && !document.hidden) go(cur + 1); }, INTERVAL_MS);
    }
    prevBtn.addEventListener('click', () => { go(cur - 1); start(); });
    nextBtn.addEventListener('click', () => { go(cur + 1); start(); });
    dotsEl.addEventListener('click', (e) => {
      const i = e.target && e.target.dataset ? e.target.dataset.i : null;
      if (i != null) { go(+i); start(); }
    });

    // ປັດນິ້ວຊ້າຍ/ຂວາ (ປັດແລ້ວບໍ່ໃຫ້ກົດເປີດລິ້ງ)
    let sx = 0, sy = 0, moved = false;
    card.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; moved = false; paused = true; }, { passive: true });
    card.addEventListener('touchend', (e) => {
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { moved = true; go(cur + (dx < 0 ? 1 : -1)); start(); }
      setTimeout(() => { paused = false; }, 1500);
    }, { passive: true });
    card.addEventListener('click', (e) => { if (moved) { e.preventDefault(); moved = false; } });
    card.addEventListener('pointerenter', () => { paused = true; });
    card.addEventListener('pointerleave', () => { paused = false; });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) start(); });
    start();
  }

  try {
    if (!window.StorefrontData) throw new Error('StorefrontData missing');
    const [res, storeData, rInfo] = await Promise.all([
      fetch('/api/public/weekly-best-sellers', { headers: { Accept: 'application/json' }, cache: 'no-store' }),
      window.StorefrontData.fetchData(),
      window.StorefrontData.fetchResellerInfo().catch(() => null),
    ]);
    if (!res.ok) throw new Error(`weekly-best-sellers endpoint responded ${res.status}`);
    if (rInfo && rInfo.isReseller) resellerInfo = rInfo;
    const data = await res.json();
    // ສະແດງສະເພາະສິນຄ້າທີ່ມີຢູ່ໃນຮ້ານຈິງ (ຂໍ້ມູນຊຸດດຽວກັບໜ້າຮ້ານ)
    const byId = new Map(((storeData && storeData.products) || []).map((p) => [String(p.id), p]));
    const items = ((data && data.items) || [])
      .map((it) => ({ ...it, product: byId.get(String(it.productId)) }))
      .filter((it) => it.product);
    if (!items.length) { hideSection(); return; }
    init(items);
  } catch (err) {
    console.error('weekly-best: fetch failed', err);
    hideSection();
  }
});
