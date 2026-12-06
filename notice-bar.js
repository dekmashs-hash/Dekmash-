/* notice-bar.js — เพิ่มแถบประกาศใต้ header (หน้าไหนอยากให้มี: ใส่ notice-bar.css + notice-bar.js) */
(function () {
  // ข้อความประกาศ — แก้ตรงนี้
  var NOTICE_TEXT = 'ເຕີມເງິນຊື້ສິນຄ້າແລ້ວ ບໍ່ມີນະໂຍບາຍ ຄືນເງິນທຸກກໍລະນີ';
  var BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  function init() {
    var hdr = document.querySelector('header.trial-hdr');
    if (!hdr || hdr.querySelector('.hdr-notice')) return;
    var item = '<span class="nb-item">' + BELL + '<span>' + NOTICE_TEXT + '</span></span>';
    var box = document.createElement('div');
    box.className = 'hdr-notice';
    box.setAttribute('role', 'status');
    box.innerHTML = '<div class="nb-track">' + item + item + item + item + '</div>';
    hdr.appendChild(box);
    hdr.classList.add('has-notice');
    document.body.classList.add('has-notice');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
