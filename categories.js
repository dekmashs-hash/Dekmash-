/* =========================================================
   categories.js — หน้า "เลือกหมวดหมู่สินค้า" (categories.html)
   ดึงหมวดหมู่จริงจาก StorefrontData แล้วสร้างการ์ดชุดเดียวกับหน้าแรก (.cat-item)
   + ค้นหาหมวดหมู่
   ========================================================= */
document.addEventListener('DOMContentLoaded', () => {
  const stack = document.querySelector('#cat-stack');
  const searchInput = document.querySelector('#search-input');
  const emptyEl = document.querySelector('#empty-state');
  if (!stack || !window.StorefrontData) return;

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function showEmpty(msg) {
    stack.innerHTML = '';
    if (emptyEl) {
      emptyEl.style.display = 'flex';
      const p = emptyEl.querySelector('p');
      if (p && msg) p.innerHTML = msg;
    }
  }

  function cardHTML(category, count) {
    const media = category.image
      ? `<img src="${escapeHtml(category.image)}" alt="${escapeHtml(category.name)}" decoding="async">`
      : `<div class="cat-img-placeholder"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3" y="4" width="18" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5-9 9"/></svg></div>`;
    return `
      <a class="cat-item cat-in-view" href="category.html?cat=${encodeURIComponent(category.index)}" data-name="${escapeHtml(String(category.name).toLowerCase())}">
        <div class="cat-banner${category.image ? ' fit-img' : ''}">
          <div class="cat-banner-bg"></div>
          <div class="cat-banner-media${category.image ? ' has-image' : ''}">${media}</div>
          <div class="cat-glare"></div>
        </div>
        <div class="cat-meta">
          <div class="cat-meta-text">
            <div class="cat-meta-name">${escapeHtml(category.name)}</div>
            <div class="cat-meta-count">${count.toLocaleString('en-US')} ສິນຄ້າໃນໝວດໝູ່ນີ້</div>
          </div>
          <span class="cat-go" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>
          </span>
        </div>
      </a>`;
  }

  function wireSearch() {
    if (!searchInput) return;
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      let shown = 0;
      stack.querySelectorAll('.cat-item').forEach((el) => {
        const ok = !q || (el.dataset.name || '').includes(q);
        el.style.display = ok ? '' : 'none';
        if (ok) shown++;
      });
      if (emptyEl) {
        if (!shown) {
          emptyEl.style.display = 'flex';
          const p = emptyEl.querySelector('p');
          if (p) p.innerHTML = 'ບໍ່ພົບໝວດໝູ່ທີ່ຄົ້ນຫາ<br>ລອງຄຳອື່ນ';
        } else {
          emptyEl.style.display = 'none';
        }
      }
    });
  }

  window.StorefrontData.fetchData()
    .then((data) => {
      const { name } = window.StorefrontData.applyStoreBranding(data.store);
      document.title = `ໝວດໝູ່ສິນຄ້າ — ${name}`;
      const cats = (data.categories || []).filter((c) => c && c.name);
      if (!cats.length) { showEmpty('ຍັງບໍ່ມີໝວດໝູ່ສິນຄ້າ<br>ກະລຸນາກັບມາເບິ່ງພາຍຫຼັງ'); return; }
      stack.innerHTML = cats.map((c) => cardHTML(c, window.StorefrontData.productsByCategoryName(data, c.name).length)).join('');
      if (emptyEl) emptyEl.style.display = 'none';
      wireSearch();
    })
    .catch(() => showEmpty('ດຶງຂໍ້ມູນບໍ່ສຳເລັດ<br>ກະລຸນາໂຫຼດໜ້ານີ້ໃໝ່ພາຍຫຼັງ'));
});
