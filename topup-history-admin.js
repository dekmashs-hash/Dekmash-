/* topup-history-admin.js — ตัวเลือกย่อยในแผง "ຄຳຂໍເຕີມເງິນ" (panelTopup)
   3 แท็บ: ຄຳຂໍລໍຖ້າ (ของเดิม) · ປະຫວັດອັດຕະໂນມັດ · ປະຫວັດຢືນຢັນ
   - อัตโนมัติ  = topup_requests ที่ method = 'auto' และ status ไม่ใช่ pending
   - ยืนยัน     = topup_requests ที่ method ว่าง/ไม่ใช่ auto (แอดมินกดยืนยัน/ปฏิเสธเอง) และ status ไม่ใช่ pending
   อ่านอย่างเดียว ไม่แก้ข้อมูล ไม่แตะตรรกะ admin.js */
(function () {
  'use strict';
  var panel = document.getElementById('panelTopup');
  if (!panel) return;
  var bar = panel.querySelector('.th-tabs');
  if (!bar) return;

  var PAGE = 30;
  var tabs = Array.prototype.slice.call(bar.querySelectorAll('[data-th]'));
  var state = {
    auto:    { rows: [], from: 0, done: false, loading: false, loaded: false, q: '' },
    confirm: { rows: [], from: 0, done: false, loading: false, loaded: false, q: '' }
  };

  function esc(s) {
    if (typeof escapeHtmlAdmin === 'function') return escapeHtmlAdmin(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function kip(n) {
    if (typeof formatKipAdmin === 'function') return formatKipAdmin(n);
    return Number(n || 0).toLocaleString('de-DE') + ' ກີບ';
  }

  function setTab(name) {
    panel.setAttribute('data-th-now', name);
    tabs.forEach(function (b) {
      var on = b.getAttribute('data-th') === name;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if ((name === 'auto' || name === 'confirm') && !state[name].loaded) load(name, true);
    var sc = panel.closest('.xp-scroll');
    if (sc) sc.scrollTo({ top: 0 });
  }
  tabs.forEach(function (b) {
    b.addEventListener('click', function () { setTab(b.getAttribute('data-th')); });
  });

  function box(name)  { return document.getElementById(name === 'auto' ? 'thAutoList' : 'thConfirmList'); }
  function more(name) { return document.getElementById(name === 'auto' ? 'thAutoMore' : 'thConfirmMore'); }

  async function load(name, reset) {
    var st = state[name];
    if (st.loading) return;
    if (typeof supabaseClient === 'undefined') return;
    st.loading = true;
    if (reset) { st.rows = []; st.from = 0; st.done = false; box(name).innerHTML = '<div class="empty-note">ກຳລັງໂຫຼດ...</div>'; }

    var q = supabaseClient.from('topup_requests').select('*')
      .neq('status', 'pending')
      .order('created_at', { ascending: false })
      .range(st.from, st.from + PAGE - 1);
    if (name === 'auto') q = q.eq('method', 'auto');
    else q = q.or('method.is.null,method.neq.auto');

    var res = await q;
    st.loading = false;
    if (res.error) {
      console.error('topup history:', res.error);
      box(name).innerHTML = '<div class="empty-note">ໂຫຼດຂໍ້ມູນຜິດພາດ: ' + esc(res.error.message || '') + '</div>';
      return;
    }
    var data = res.data || [];
    st.rows = st.rows.concat(data);
    st.from += data.length;
    st.done = data.length < PAGE;
    st.loaded = true;
    render(name);
  }

  function render(name) {
    var st = state[name];
    var term = (st.q || '').trim().toLowerCase();
    var rows = !term ? st.rows : st.rows.filter(function (r) {
      var hay = [r.user_email, r.email, r.ref_no, r.slip_ref, r.amount].join(' ').toLowerCase();
      return hay.indexOf(term) >= 0;
    });
    var el = box(name);
    if (!rows.length) {
      el.innerHTML = '<div class="empty-note">' + (term ? 'ບໍ່ພົບລາຍການທີ່ຄົ້ນຫາ' : 'ຍັງບໍ່ມີປະຫວັດ') + '</div>';
    } else {
      el.innerHTML = rows.map(function (r) {
        var ok = r.status === 'approved';
        var tag = ok ? '<span class="th-tag ok">ສຳເລັດ</span>'
                     : '<span class="th-tag bad">' + (r.status === 'rejected' ? 'ປະຕິເສດ' : esc(r.status || '-')) + '</span>';
        var who = r.user_email || r.email || 'ບໍ່ມີອີເມວ';
        var ref = (name === 'auto' ? (r.slip_ref || r.ref_no) : r.ref_no) || '';
        var when = r.created_at ? new Date(r.created_at).toLocaleString('lo-LA') : '-';
        return '<div class="th-card">' +
          '<div class="th-row"><div class="th-amount">' + kip(r.amount) + '</div>' + tag + '</div>' +
          '<div class="th-meta">' + esc(who) + '<br><span class="th-ref">' + esc(when) + (ref ? ' • ' + esc(ref) : '') + '</span></div>' +
          '<div class="th-how">' + (name === 'auto' ? '🤖 ເຕີມອັດຕະໂນມັດ' : '👤 ແອດມິນຢືນຢັນ') + '</div>' +
          '</div>';
      }).join('');
    }
    var mb = more(name);
    if (mb) mb.style.display = st.done ? 'none' : '';
  }

  ['auto', 'confirm'].forEach(function (name) {
    var mb = more(name);
    if (mb) mb.addEventListener('click', function () { load(name, false); });
    var rf = document.getElementById(name === 'auto' ? 'thAutoRefresh' : 'thConfirmRefresh');
    if (rf) rf.addEventListener('click', function () { load(name, true); });
    var sr = document.getElementById(name === 'auto' ? 'thAutoSearch' : 'thConfirmSearch');
    if (sr) sr.addEventListener('input', function () { state[name].q = sr.value; render(name); });
  });

  setTab('pending');
})();
