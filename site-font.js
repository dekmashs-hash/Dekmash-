/* site-font.js — ฟอนต์เว็บไซต์ที่แอดมินเลือก (ตั้งค่าเว็บไซต์ > ฟอนต์เว็บไซต์)
   - เก็บค่าใน header_cfg.font (ไม่ต้องแก้ฐานข้อมูล) และจำไว้ใน localStorage กันฟอนต์กระพริบตอนเปิดหน้า
   - ฟอนต์ภาษาไทย/อังกฤษ/ตัวเลข ถ้าฟอนต์นั้นไม่มีตัวอักษรลาว จะใช้ Noto Sans Lao แทนเฉพาะตัวลาวอัตโนมัติ */
(function () {
  'use strict';
  var KEY = 'dm_site_font';
  var TAIL = ",'Noto Sans Lao','Noto Sans Thai Looped',sans-serif";
  var LIST = [
    { k: 'default', n: 'Noto Sans Lao', g: null, tag: 'ค่าเริ่มต้น' },
    { k: 'lao-looped', n: 'Noto Sans Lao Looped', g: 'Noto+Sans+Lao+Looped:wght@400;500;600;700;800', tag: 'ลาว · มีหัว' },
    { k: 'lao-serif', n: 'Noto Serif Lao', g: 'Noto+Serif+Lao:wght@400;500;600;700;800', tag: 'ลาว · มีเชิง' },
    { k: 'phetsarath', n: 'Phetsarath', g: 'Phetsarath:wght@400;700', tag: 'ลาว · ทางการ' },
    { k: 'prompt', n: 'Prompt', g: 'Prompt:wght@400;500;600;700;800', tag: 'ไทย · ทันสมัย' },
    { k: 'kanit', n: 'Kanit', g: 'Kanit:wght@400;500;600;700;800', tag: 'ไทย · เหลี่ยมหนา' },
    { k: 'mitr', n: 'Mitr', g: 'Mitr:wght@400;500;600;700', tag: 'ไทย · โค้งมน' },
    { k: 'sarabun', n: 'Sarabun', g: 'Sarabun:wght@400;500;600;700;800', tag: 'ไทย · อ่านง่าย' },
    { k: 'chakra', n: 'Chakra Petch', g: 'Chakra+Petch:wght@400;500;600;700', tag: 'ไทย · เกมมิ่ง' },
    { k: 'k2d', n: 'K2D', g: 'K2D:wght@400;500;600;700;800', tag: 'ไทย · เรียบคม' },
    { k: 'bai', n: 'Bai Jamjuree', g: 'Bai+Jamjuree:wght@400;500;600;700', tag: 'ไทย · สปอร์ต' },
    { k: 'pridi', n: 'Pridi', g: 'Pridi:wght@400;500;600;700', tag: 'ไทย · มีเชิง' }
  ];
  function find(k) { for (var i = 0; i < LIST.length; i++) if (LIST[i].k === k) return LIST[i]; return null; }
  function stack(f) { return "'" + f.n + "'" + TAIL; }
  function cssUrl(fs) {
    var p = fs.filter(function (f) { return f.g; }).map(function (f) { return 'family=' + f.g; });
    return p.length ? 'https://fonts.googleapis.com/css2?' + p.join('&') + '&display=swap' : '';
  }
  function remove() {
    ['dm-site-font-css', 'dm-site-font-link'].forEach(function (id) { var e = document.getElementById(id); if (e && e.parentNode) e.parentNode.removeChild(e); });
  }
  function apply(k, noSave) {
    var f = find(k); if (!f) { f = LIST[0]; k = 'default'; }
    if (!noSave) { try { localStorage.setItem(KEY, k); } catch (e) {} }
    var cur = document.documentElement.getAttribute('data-site-font') || 'default';
    if (cur === k && (k === 'default' || document.getElementById('dm-site-font-css'))) return;
    document.documentElement.setAttribute('data-site-font', k);
    remove();
    if (!f.g) return;
    var l = document.createElement('link'); l.id = 'dm-site-font-link'; l.rel = 'stylesheet'; l.href = cssUrl([f]);
    var s = document.createElement('style'); s.id = 'dm-site-font-css';
    s.textContent = 'html body,html body *:not(svg):not(svg *):not(code):not(pre){font-family:' + stack(f) + ' !important}';
    (document.head || document.documentElement).appendChild(l);
    (document.head || document.documentElement).appendChild(s);
  }
  window.SiteFont = { LIST: LIST, find: find, stack: stack, cssUrl: cssUrl, apply: apply };

  var cs = document.currentScript;
  if (cs && cs.hasAttribute('data-noauto')) return;   // หน้าแอดมิน: ใช้แค่รายการฟอนต์ ไม่เปลี่ยนฟอนต์ของหน้าแอดมินเอง
  try { var saved = localStorage.getItem(KEY); if (saved) apply(saved, true); } catch (e) {}
  function sync() {
    if (!window.StorefrontData || typeof window.StorefrontData.fetchData !== 'function') return;
    window.StorefrontData.fetchData().then(function (d) {
      var s = d && d.store; if (!s) return;
      var c = s.headerCfg, k = c && typeof c === 'object' && /^[a-z0-9-]{1,24}$/.test(String(c.font)) ? c.font : 'default';
      apply(k);
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync();
})();
