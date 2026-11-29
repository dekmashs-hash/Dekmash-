/* header-style.js — ใช้ดีไซน์แถบเมนูหัวเว็บที่แอดมินเลือก (ตั้งค่าเว็บไซต์ > แถบเมนูหัวเว็บ) */
(function () {
  'use strict';
  var KEY = 'dm_hdr_cfg', DEF = { style: 'classic', bgA: '#eceef2', bgB: '#e4202f', transparent: false, alpha: 35, font: 'default', theme: { main: '#ff0001', bg: '#000000', mode: 'solid' } };
  var hex = function (v, d) { return /^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v).toLowerCase() : d; };
  function norm(c) {
    c = c && typeof c === 'object' ? c : {};
    var th = c.theme && typeof c.theme === 'object' ? c.theme : {};
    var a = Math.round(Number(c.alpha)); if (!isFinite(a)) a = DEF.alpha;
    return { style: c.style === 'a' || c.style === 'b' ? c.style : 'classic', bgA: hex(c.bgA, DEF.bgA), bgB: hex(c.bgB, DEF.bgB), transparent: c.transparent === true, alpha: Math.min(90, Math.max(0, a)), font: /^[a-z0-9-]{1,24}$/.test(String(c.font)) ? String(c.font) : 'default', theme: { main: hex(th.main, DEF.theme.main), bg: hex(th.bg, DEF.theme.bg), mode: th.mode === 'gradient' ? 'gradient' : 'solid' } };
  }
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function mix(h, t, k) { var a = rgb(h), b = t === 'w' ? [255, 255, 255] : [0, 0, 0]; return a.map(function (v, i) { return Math.round(v + (b[i] - v) * k); }); }
  function css(c, al) { return al === undefined ? 'rgb(' + c.join(',') + ')' : 'rgba(' + c.join(',') + ',' + al + ')'; }
  function lum(h) { var c = rgb(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  function paint(el, cfg) {
    if (!el) return; cfg = norm(cfg);
    el.classList.remove('hs', 'hs-a', 'hs-b');
    var names = ['top', 'bot', 'slot', 'sd', 'in', 'ink', 'key', 'blur', 'e1', 'e2', 'e3', 'e4', 'e5'];
    names.forEach(function (n) { el.style.removeProperty('--hs-' + n); });
    if (cfg.style === 'classic') return;
    var a = cfg.style === 'a', bg = a ? cfg.bgA : cfg.bgB, al = cfg.transparent ? +(1 - cfg.alpha / 100).toFixed(2) : 1, v = {};
    v.top = css(mix(bg, 'w', a ? 0.6 : 0.12), al); v.bot = css(mix(bg, 'k', a ? 0.08 : 0.12), al);
    v.slot = css(mix(bg, 'k', 0.07), Math.max(al, 0.5));
    v.sd = css(mix(bg, 'k', 0.45), 0.55); v['in'] = css(mix(bg, 'k', 0.35), 0.4);
    v.ink = lum(bg) > 0.55 ? '#16171c' : '#ffffff'; v.key = css(mix(bg, 'k', 0.12));
    v.blur = cfg.transparent ? '12px' : '0px';
    [0.22, 0.3, 0.38, 0.46, 0.54].forEach(function (k, i) { v['e' + (i + 1)] = css(mix(bg, 'k', k)); });
    el.classList.add('hs', 'hs-' + cfg.style);
    Object.keys(v).forEach(function (n) { el.style.setProperty('--hs-' + n, v[n]); });
  }
  function apply(cfg) { paint(document.querySelector('header.trial-hdr'), cfg); }
  window.HeaderStyle = { norm: norm, paint: paint, apply: apply, DEF: DEF };
  var hdr = document.querySelector('header.trial-hdr'); if (!hdr) return;
  try { var raw = localStorage.getItem(KEY); if (raw) apply(JSON.parse(raw)); } catch (e) {}
  if (window.StorefrontData && typeof window.StorefrontData.fetchData === 'function') {
    window.StorefrontData.fetchData().then(function (d) {
      var s = d && d.store; if (!s) return;
      var c = norm(s.headerCfg); apply(c);
      try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {}
    }).catch(function () {});
  }
})();
