/* admin-deeplink.js — เปิดแผงตามลิงก์จากเมนู V2: admin.html?go=panelXxx[&th=auto|confirm]
   ใช้การคลิกการ์ด .d2-fn-card[data-goto] เดิม (ไม่แตะตรรกะ admin.js) */
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  var go = q.get('go'), th = q.get('th');
  if (!go || !/^panel\w+$/.test(go)) return;
  var tries = 0;
  function run() {
    var card = document.querySelector('.d2-fn-card[data-goto="' + go + '"]');
    if (!card) { if (++tries < 40) setTimeout(run, 150); return; }
    card.click();
    if (th && /^(pending|auto|confirm)$/.test(th)) {
      var t2 = 0;
      (function tab() {
        var b = document.querySelector('#' + go + ' [data-th="' + th + '"]');
        if (b) { b.click(); return; }
        if (++t2 < 40) setTimeout(tab, 150);
      })();
    }
  }
  if (document.readyState === 'complete') setTimeout(run, 250);
  else window.addEventListener('load', function () { setTimeout(run, 250); });
})();
