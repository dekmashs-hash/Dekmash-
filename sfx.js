/* sfx.js — เสียงกด/เลื่อน สร้างจากโค้ด (Web Audio) ไม่ใช้ไฟล์เสียง
   เปลี่ยนแนวเสียงที่ THEME: 'soft' | 'arcade' | 'glass' · เรียกเอง: SFX.play('error') */
(function () {
  'use strict';
  if (window.SFX) return;
  var THEME = 'soft', VOL = 0.6, KEY = 'sfx_muted';
  var T = { soft: { w: 'sine', m: 1, d: 1, g: 1 }, arcade: { w: 'square', m: 1, d: .8, g: .4 }, glass: { w: 'triangle', m: 2, d: 1.8, g: 1 } }[THEME];
  var ac, out, muted = false, ready = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) {}
  function ctx() {
    if (!ac) {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ac = new AC(); out = ac.createGain(); out.gain.value = VOL; out.connect(ac.destination);
    }
    if (ac.state !== 'running') ac.resume();
    return ac;
  }
  function tone(f, to, len, g, at) {
    var t = ac.currentTime + (at || 0), L = len * T.d, o = ac.createOscillator(), a = ac.createGain();
    o.type = T.w; o.frequency.setValueAtTime(f * T.m, t); o.frequency.exponentialRampToValueAtTime(to * T.m, t + L);
    a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(g * T.g, t + .005); a.gain.exponentialRampToValueAtTime(.0001, t + L);
    o.connect(a); a.connect(out); o.start(t); o.stop(t + L + .02);
  }
  function seq(n, step, len, g) { n.forEach(function (f, i) { tone(f, f, len, g, i * step); }); }
  var S = {
    tap: function () { tone(620, 420, .07, .22); },
    tab: function () { tone(500, 760, .08, .2); },
    card: function () { tone(330, 520, .1, .22); tone(990, 990, .08, .07, .04); },
    hold: function () { seq([260, 350, 440, 530], .09, .09, .14); },
    open: function () { tone(300, 900, .18, .16); },
    close: function () { tone(800, 260, .14, .14); },
    on: function () { seq([520, 780], .06, .08, .2); },
    off: function () { seq([780, 520], .06, .08, .2); },
    copy: function () { seq([1200, 1600], .05, .05, .14); },
    error: function () { tone(220, 180, .14, .28); tone(180, 140, .2, .28, .15); },
    notify: function () { seq([880, 1175], .13, .3, .18); },
    tick: function () { tone(1800, 1200, .025, .04); },
    snap: function () { tone(700, 500, .05, .1); }
  };
  function play(name) {
    if (muted || !ready || !S[name] || !ctx()) return;
    if (name !== 'error' && name !== 'notify') { try { S[name](); } catch (e) {} return; }
    /* ถ้า login-success.js เล่นเสียงของเหตุการณ์เดียวกันอยู่แล้ว ไม่เล่นซ้อน */
    setTimeout(function () { if (Date.now() - (window.__sfxFx || 0) > 300) try { S[name](); } catch (e) {} }, 60);
  }
  window.SFX = { play: play, isMuted: function () { return muted; } };

  function unlock() { ready = true; if (!muted) ctx(); }
  ['pointerdown', 'touchend', 'keydown'].forEach(function (v) { document.addEventListener(v, unlock, true); });

  var holdT;
  function cancelHold() { clearTimeout(holdT); }
  document.addEventListener('pointerdown', function (e) {
    cancelHold();
    if (e.target.closest && e.target.closest('.prod-card')) holdT = setTimeout(function () { play('hold'); }, 350);
  }, true);
  ['pointerup', 'pointercancel', 'scroll'].forEach(function (v) { document.addEventListener(v, cancelHold, true); });

  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('a[href],button,[role="button"],[onclick],summary,.prod-card,.mgh-card,input[type="submit"]');
    if (!el || el.disabled || el.id === 'sfxBtn') return;
    var hint = (el.id + ' ' + el.getAttribute('class') + ' ' + el.getAttribute('aria-label')).toLowerCase();
    if (/close|cancel|dismiss/.test(hint)) play('close');
    else if (/copy/.test(hint)) play('copy');
    else if (/burger|menu|drawer/.test(hint)) play('open');
    else if (el.closest('#bbar')) play('tab');
    else if (el.closest('.prod-card,.mgh-card')) play('card');
    else play('tap');
  }, true);
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.type === 'checkbox') play(t.checked ? 'on' : 'off');
    else if (t.type === 'radio' || t.tagName === 'SELECT') play('tab');
  }, true);

  var seen = new WeakMap(), lastTick = 0;
  document.addEventListener('scroll', function (e) {
    var el = e.target === document ? document.scrollingElement : e.target, now = Date.now();
    var p = { x: el.scrollLeft, y: el.scrollTop }, s = seen.get(el);
    if (!s) { seen.set(el, p); return; }
    var side = Math.abs(p.x - s.x) > 140, down = Math.abs(p.y - s.y) > 120;
    if (!side && !down) return;
    seen.set(el, p);
    /* เล่นเฉพาะตอนนิ้วแตะ/หมุนล้อ กันแบนเนอร์เลื่อนเองแล้วมีเสียง */
    if (now - lastTick > 70 && now - lastInput < 1200) { lastTick = now; play(side ? 'snap' : 'tick'); }
  }, true);
  var lastInput = 0;
  ['touchstart', 'touchmove', 'wheel', 'pointerdown'].forEach(function (v) {
    document.addEventListener(v, function () { lastInput = Date.now(); }, { capture: true, passive: true });
  });

  function button() {
    var b = document.createElement('button');
    b.id = 'sfxBtn'; b.type = 'button';
    b.style.cssText = 'position:fixed;left:10px;bottom:calc(92px + env(safe-area-inset-bottom,0px));z-index:900;width:36px;height:36px;border-radius:50%;border:1px solid #333;background:rgba(10,10,10,.85);color:#fff;font-size:16px;padding:0;cursor:pointer';
    function draw() { b.textContent = muted ? '🔇' : '🔊'; b.setAttribute('aria-label', muted ? 'ເປີດສຽງ' : 'ປິດສຽງ'); }
    b.onclick = function () {
      muted = !muted; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) {}
      draw(); play('on');
    };
    draw(); document.body.appendChild(b);
  }
  if (document.body) button(); else document.addEventListener('DOMContentLoaded', button);
})();
