/* =========================================================
   worker/src/index.js
   Cloudflare Worker — ระบบล็อกอินผ่าน Discord (OAuth2) + Supabase proxy ห้องแอดมิน
   Route ที่มี:
     GET  /auth/discord/login     -> เด้งไปหน้า Discord authorize (รับ ?next= ปลายทางหลังล็อกอินสำเร็จ)
     GET  /auth/discord/callback  -> Discord เด้งกลับมาที่นี่พร้อม ?code=
     GET  /auth/google/login      -> เด้งไปหน้า Google consent (รับ ?next= เหมือนกัน)
     GET  /auth/google/callback   -> Google เด้งกลับมาที่นี่พร้อม ?code=
     GET  /auth/logout            -> ล้าง session cookie
     GET  /api/me                 -> เช็คว่า login อยู่ไหม คืนข้อมูล user (รวมสถานะ isAdmin)
     POST /api/auth/signup        -> สมัครสมาชิกด้วยอีเมล/รหัสผ่าน (ผ่าน Supabase Auth Admin API)
     POST /api/auth/login         -> ล็อกอินด้วยอีเมล/รหัสผ่าน (ผ่าน Supabase Auth token endpoint,
                                      จำกัดจำนวนครั้งที่ลองผิดต่ออีเมลกัน brute-force)
     POST /api/account/change-password -> ลูกค้า (ต้อง login ด้วยอีเมล/รหัสผ่าน) เปลี่ยนรหัสผ่าน
                                      ต้องส่ง currentPassword มา verify กับ Supabase ก่อนเสมอ
     ALL  /api/admin/supabase/*   -> proxy ไป Supabase จริง ด้วย service_role key (ดูรายละเอียดด้านล่าง)
     GET  /api/public/storefront  -> ข้อมูลหน้าร้านสาธารณะ (หมวดหมู่/สินค้า/สต็อกจริง) ดูรายละเอียดด้านล่าง
     POST /api/topup/create       -> ลูกค้า (ต้อง login) เริ่มรายการเติมเงิน คืน topupId ชั่วคราว
     POST /api/topup/confirm      -> ลูกค้าอัพโหลดสลิป -> เก็บขึ้น storage + insert แถวจริงใน
                                      topup_requests (status: pending) ให้ห้องแอดมินเห็น/อนุมัติได้
     GET  /api/topup/history      -> ลูกค้า (ต้อง login) ดึงประวัติการเติมเงินของตัวเองเท่านั้น
                                      (topup-history.html)
     POST /api/orders/create      -> ลูกค้า (ต้อง login) กด "ซื้อเลย" ใน category.html —
                                      เรียก RPC purchase_product แบบ atomic (เช็คสต็อก/ยอดเงิน,
                                      หักเงิน, ออกรหัส, insert แถวใน orders) ดู SQL ท้ายไฟล์นี้
     POST /api/coupons/validate   -> ลูกค้า (ต้อง login) เช็คโค้ดส่วนลดก่อนซื้อ (คืน type/value/จำนวนสิทธิ์ที่เหลือของบัญชีนี้)
     GET  /api/orders/history     -> ลูกค้า (ต้อง login) ดึงประวัติการสั่งซื้อของตัวเองเท่านั้น
                                      (orders.html)
     GET  /api/public/top-spenders -> (public) อันดับ 1-10 ยอดเติมสะสมสูงสุด จาก topup_requests (approved) ชื่อถูกปิดบังบางส่วน
     GET  /api/account/stats      -> ลูกค้า (ต้อง login) สรุปยอดสั่งซื้อสำเร็จ/ยอดใช้จ่ายรวม
                                      (ยังไม่มีหน้าเรียกใช้จริงตอนนี้ เก็บ endpoint ไว้เผื่อทำหน้าบัญชีทีหลัง)
     GET  /api/account/reseller-status  -> ลูกค้า (ต้อง login) ดูสถานะตัวแทนของตัวเอง (ถ้ามี)
                                      อ่านจากตาราง reseller_status ด้วย service_role key (เผื่อใช้ทีหลัง —
                                      reseller.html ตอนนี้ไม่ได้เรียก เพราะแค่ให้กรอกคีย์อย่างเดียว)
     POST /api/account/redeem-reseller-key -> ลูกค้า (ต้อง login) กรอกคีย์ตัวแทนที่หน้า reseller.html ->
                                      เรียก RPC redeem_reseller_key ด้วย user.id/user.email ของ
                                      คนที่ login อยู่ (ห้ามรับ user id จาก body เด็ดขาด กันสวมรอย)
     GET  /api/account/reseller-dashboard -> ลูกค้า (ต้อง login + เป็นตัวแทนอยู่แล้ว) ดึงสรุปยอด
                                      จริง (โควตาเทียบเป้า/ยอดวันนี้/ยอดสะสม) จาก orders + topup_requests
                                      + wallets มาให้หน้า reseller.html แสดงเป็นแดชบอร์ด
     อื่นๆ ทั้งหมด                 -> ส่งต่อให้ env.ASSETS (ไฟล์ static เดิม)

   ---- ระบบแอดมิน ----
   ห้องแอดมิน (admin.html) ไม่ใช้รหัสผ่านอีกต่อไป — ผู้ใช้ต้องล็อกอินด้วย
   Discord แล้วอีเมลของบัญชี Discord นั้นต้องตรงกับ ADMIN_EMAIL ด้านล่าง
   ถึงจะได้สิทธิ์ isAdmin: true (อีเมลต้องยืนยันแล้วในฝั่ง Discord ด้วย)

   ---- Supabase proxy (/api/admin/supabase/*) ----
   admin.js (ผ่าน admin-supabase-config.js) ไม่ถือ Supabase key จริงในเบราว์เซอร์อีกต่อไป
   ทุกคำขอที่ supabase-js สร้าง (.from().select/insert/update/delete, .rpc(), .storage...)
   จะวิ่งมาที่ path นี้บนโดเมนตัวเอง (same-origin จึงพ่วง session cookie มาด้วยอัตโนมัติ)
   ก่อน forward ไป Supabase จริง Worker จะ:
     1) เช็ค session cookie -> ต้อง isAdmin: true เท่านั้น (ยกเว้น GET รูปจาก storage bucket
        ที่ตั้งเป็น public ไว้ ซึ่งเปิดให้อ่านได้อยู่แล้วโดยไม่ต้องมี key ใดๆ)
     2) ทิ้ง apikey/authorization ที่เบราว์เซอร์ส่งมา แล้วใส่ SUPABASE_SERVICE_ROLE_KEY แทนเสมอ
   ต้องตั้งค่า secret ก่อนใช้งาน (ดูคำแนะนำท้ายไฟล์นี้ / ที่แชท):
     wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   และตั้ง SUPABASE_URL ไว้ใน wrangler.toml [vars] (ไม่ใช่ secret เพราะไม่ใช่ข้อมูลลับ)

   ---- หน้าร้านสาธารณะ (/api/public/storefront) ----
   index.html (ผ่าน storefront-data.js + storefront.js) และ category.html (ผ่าน category.js)
   ไม่ได้อ่านข้อมูลตรงจาก Supabase อีกต่อไป (เดิมเป็น demo ที่ปั้นข้อมูลไว้ใน localStorage ฝั่ง
   browser เท่านั้น) แต่เรียก endpoint นี้แทน ซึ่ง Worker จะเป็นคนไปดึงข้อมูลจริงจาก Supabase
   ด้วย SUPABASE_SERVICE_ROLE_KEY เอง (คีย์ไม่เคยหลุดไปถึง browser) แล้วคัดกรองเฉพาะฟิลด์ที่
   ปลอดภัย/จำเป็นสำหรับหน้าร้านเท่านั้นก่อนส่งกลับไป (ชื่อ/ราคา/รูป/จำนวนสต็อกคงเหลือ) —
   ไม่ดึง/ไม่ส่ง service key และไม่ดึงตาราง product_codes (รหัสสินค้าจริงที่ยังไม่ถูกขาย) ออกไปเด็ดขาด
   สินค้าที่ archived = true (ถูกซ่อนจากหน้าร้านโดยแอดมิน) จะไม่ถูกส่งออกไปเลย
   Endpoint นี้เป็น public (GET อย่างเดียว, ไม่ต้อง login) เพราะเป็นข้อมูลที่ลูกค้าทุกคนควรเห็นอยู่แล้ว
   ========================================================= */

// อีเมล Discord ที่อนุญาตให้เข้าห้องแอดมินได้ (เพิ่มได้หลายคนโดยเติมในลิสต์นี้)
const ADMIN_EMAILS = ['bhchhhyggg@gmail.com', 'nuanmm12233@gmail.com'];

const SUPABASE_PROXY_PREFIX = '/api/admin/supabase';

/* ---------- security headers: ใส่ให้ทุก response ที่ตอบกลับ ---------- */
function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net https://www.youtube.com https://s.ytimg.com; " +
      // เพลงพื้นหลัง (music.js): ตัวเล่น YouTube ฝังด้วย iframe
      "frame-src https://www.youtube.com https://www.youtube-nocookie.com; " +
      // อนุญาตเฉพาะ onload="this.media='all'" ที่ใช้โหลดฟอนต์ Google (ถ้าไม่มีบรรทัดนี้ CSP จะบล็อก
      // ทำให้ฟอนต์ไม่ถูกใช้ ทั้งฟอนต์หน้าเว็บและฟอนต์ชื่อร้านเปลี่ยนเป็นฟอนต์สำรอง)
      "script-src-attr 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; " +
      "connect-src 'self' https://*.supabase.co https://discord.com https://www.youtube.com; frame-ancestors 'none'; base-uri 'self'; " +
      "form-action 'self'"
  );
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function route(request, env, ctx) {
  {
    const url = new URL(request.url);

    // ปุ่มปิด/เปิดเว็บ (โหมดปิดปรับปรุง) — เฉพาะแอดมิน
    if (url.pathname === '/api/admin/maintenance') {
      return handleMaintenance(request, env);
    }

    // บอท Discord กดอนุมัติ/ปฏิเสธเติมเงิน (ป้องกันด้วย Bearer BOT_API_SECRET) — ต้องอยู่ก่อน maintenanceGate
    // เพื่อให้กดปุ่มในดิสได้แม้เว็บปิดปรับปรุงอยู่
    if (url.pathname === '/api/bot/topup-decision') {
      return handleBotTopupDecision(request, env);
    }

    // หน้า "ຈັດການແຜງຮ້ານ" (shop-panel.html) — สถิติสรุปของร้าน เฉพาะแอดมิน
    if (url.pathname === '/api/admin/shop-stats') {
      return handleShopStats(request, env);
    }

    // หน้า "ตั้งค่าเว็บไซต์" (shop-settings.html) — บันทึกชื่อเว็บไซต์ เฉพาะแอดมิน
    if (url.pathname === '/api/admin/webhooks' || url.pathname === '/api/admin/webhooks/test') {
      return handleAdminWebhooks(request, env, url);
    }
    if (url.pathname === '/api/admin/site-settings') {
      return handleSiteSettings(request, env);
    }
    // ส่งรูปโลโก้ (ต้นฉบับ/ปัจจุบัน) ให้หน้าตั้งค่าผ่านโดเมนเดียวกัน — กัน CORS ทำให้ปรับขนาดไม่ได้
    if (url.pathname === '/api/admin/home-stats') {
      return handleHomeStats(request, env);
    }
    if (url.pathname === '/api/admin/site-logo') {
      return handleSiteLogo(request, env, url);
    }

    // webhook จาก topup.com.la (ผลออเดอร์) — ตอนนี้แค่รับ + log ไม่แตะเงิน/ออเดอร์ใดๆ
    if (url.pathname === '/webhook/topup') {
      return handleTopupWebhook(request);
    }

    // เช็คสถานะปิด/เปิดเว็บ (public) — ต้องอยู่ก่อน maintenanceGate เพื่อให้หน้าปิดปรับปรุงเช็คได้ว่าเว็บเปิดกลับมาหรือยัง
    if (url.pathname === '/api/maintenance-status') {
      return handleMaintenanceStatus(request, env);
    }

    // ถ้าเว็บปิดปรับปรุงอยู่ และไม่ใช่แอดมิน -> โชว์หน้าปิดปรับปรุงแทน
    {
      const blocked = await maintenanceGate(request, env, url);
      if (blocked) return blocked;
    }

    if (url.pathname === '/auth/discord/login') {
      return handleLogin(request, env);
    }
    if (url.pathname === '/auth/discord/callback') {
      return safeAuthCallback(handleCallback, request, env);
    }
    if (url.pathname === '/auth/google/login') {
      return handleGoogleLogin(request, env);
    }
    if (url.pathname === '/auth/google/callback') {
      return safeAuthCallback(handleGoogleCallback, request, env);
    }
    if (url.pathname === '/auth/logout') {
      return handleLogout();
    }
    if (url.pathname === '/api/me') {
      return handleMe(request, env);
    }
    if (url.pathname === '/api/auth/signup' && request.method === 'POST') {
      return handlePasswordSignup(request, env);
    }
    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      return handlePasswordLogin(request, env);
    }
    if (url.pathname === '/api/account/change-password' && request.method === 'POST') {
      return handleChangePassword(request, env);
    }
    if (url.pathname === '/api/account/set-username' && request.method === 'POST') {
      return handleSetUsername(request, env);
    }
    if (url.pathname === '/api/account/check-username' && request.method === 'GET') {
      return handleCheckUsername(request, env, url);
    }
    if (url.pathname === '/api/account/update-profile' && request.method === 'POST') {
      return handleUpdateProfile(request, env);
    }
    if (url.pathname === '/api/account/avatar' && request.method === 'POST') {
      return handleUpdateAvatar(request, env);
    }
    if (url.pathname.startsWith('/api/public/avatar/') && request.method === 'GET') {
      return handlePublicAvatar(env, url);
    }
    if (url.pathname.startsWith(SUPABASE_PROXY_PREFIX + '/')) {
      return handleSupabaseProxy(request, env, url);
    }
    if (url.pathname === '/api/public/storefront') {
      return withEdgeCache(request, ctx, 45, () => handlePublicStorefront(request, env));
    }
    if (url.pathname === '/api/public/recent-purchases') {
      return withEdgeCache(request, ctx, 45, () => handleRecentPurchases(request, env));
    }
    if (url.pathname === '/api/public/activity-feed') {
      return withEdgeCache(request, ctx, 45, () => handleActivityFeed(request, env));
    }
    if (url.pathname === '/api/public/weekly-best-sellers') {
      return withEdgeCache(request, ctx, 120, () => handleWeeklyBestSellers(request, env));
    }
    if (url.pathname === '/api/public/music') {
      return withEdgeCache(request, ctx, 30, () => handlePublicMusic(request, env));
    }
    if (url.pathname === '/api/public/top-spenders') {
      return handleTopSpenders(request, env, ctx);
    }
    if (url.pathname.startsWith('/api/admin/customers')) {
      return handleAdminCustomers(request, env, url);
    }
    if (url.pathname === '/api/admin/members') {
      return handleAdminMembers(request, env, url);
    }
    if (url.pathname === '/api/topup-links') {
      return handleTopupLinks(request, env);
    }
    if (url.pathname === '/api/topup/create') {
      return handleTopupCreate(request, env);
    }
    if (url.pathname === '/api/topup/confirm') {
      return handleTopupConfirm(request, env);
    }
    if (url.pathname === '/api/topup/history') {
      return handleTopupHistory(request, env);
    }
    if (url.pathname === '/api/admin/topup-decision') {
      return handleAdminTopupDecision(request, env);
    }
    if (url.pathname === '/api/orders/create') {
      return handleOrderCreate(request, env, ctx);
    }
    if (url.pathname === '/api/orders/history') {
      return handleOrdersHistory(request, env);
    }
    if (url.pathname === '/api/coupons/validate') {
      return handleCouponValidate(request, env);
    }
    if (url.pathname === '/api/account/stats') {
      return handleAccountStats(request, env);
    }
    if (url.pathname === '/api/account/reseller-status') {
      return handleResellerStatusGet(request, env);
    }
    if (url.pathname === '/api/topup/redeem-code') {
      return handleRedeemTopupCode(request, env);
    }
    if (url.pathname === '/api/account/redeem-reseller-key') {
      return handleRedeemResellerKey(request, env);
    }
    if (url.pathname === '/api/account/reseller-dashboard') {
      return handleResellerDashboard(request, env);
    }

    // /assets/logo.png — ทุกหน้าอ้างถึงไฟล์นี้ แต่ไม่มีไฟล์จริงใน repo (โลโก้ตั้งผ่านห้องแอดมิน -> site_settings.logo_url)
    // เดิมได้ 404 + ไอคอนรูปแตกก่อน JS สลับโลโก้ -> ส่งต่อไปยังโลโก้ร้านจริง ถ้ายังไม่ได้ตั้งให้เป็นไอคอนสำรอง
    if (url.pathname === '/assets/logo.png' && (request.method === 'GET' || request.method === 'HEAD')) {
      return handleDefaultLogo(env);
    }

    // path อื่นๆ ทั้งหมด -> เสิร์ฟไฟล์ static เดิม (index.html, style.css, script.js, ...)
    return env.ASSETS.fetch(request);
  }
}

// ຈັດລຽງໄລຍະເວລາ ນ້ອຍ -> ຫຼາຍ (ຊມ < ວັນ < ອາທິດ < ເດືອນ)
function durationToHours(label) {
  const m = String(label || '').match(/(\d+(?:\.\d+)?)\s*(.*)/);
  if (!m) return Number.MAX_SAFE_INTEGER;
  const n = parseFloat(m[1]);
  const u = (m[2] || '').trim().toLowerCase();
  if (/ຊມ|ຊົ່ວໂມງ|^h/.test(u)) return n;
  if (/ອາທິດ|ສັບປະດາ|^w/.test(u)) return n * 24 * 7;
  if (/ເດືອນ|^m/.test(u)) return n * 24 * 30;
  return n * 24;
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(whCron(env)); },
  async fetch(request, env, ctx) {
    let response;
    try {
      response = await route(request, env, ctx);
    } catch (err) {
      // กัน Worker พังเป็นหน้า error ดิบ (เช่น KV โควต้าเต็ม / Supabase ล่ม) — ตอบ JSON/ข้อความอ่านง่ายแทน
      console.error('route crashed:', err && err.stack ? err.stack : err);
      const path = new URL(request.url).pathname;
      if (path.startsWith('/api/')) {
        response = new Response(JSON.stringify({ error: 'ລະບົບຂັດຂ້ອງຊົ່ວຄາວ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      } else if (path.startsWith('/auth/')) {
        response = authFailRedirect('server');
      } else {
        response = new Response('Server error — please try again', {
          status: 500,
          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
    }
    return withSecurityHeaders(response);
  },
};

/* ---------- โหมดปิดปรับปรุง (maintenance) ----------
   สถานะหลักเก็บใน Supabase ตาราง site_settings (key = 'maintenance') เพราะอ่านแล้วได้ค่าล่าสุดทันที
   (เดิมเก็บใน KV อย่างเดียว ซึ่ง KV เป็น eventual consistency: edge cache อ่านค่าเก่านาน 30-60 วินาที
   ทำให้กดปิด/เปิดแล้วสถานะสลับไปมา บางคนเห็นเว็บเปิด บางคนเห็นหน้าปิด และปุ่มในห้องแอดมินโชว์ค่าเก่า)
   KV (SESSIONS key 'maintenance:on') ยังเขียนคู่ไว้เป็น fallback ถ้ายังไม่ได้สร้างตาราง (ดู supabase-site-settings.sql)
   - GET  /api/admin/maintenance   -> { on, at, by, consistency }   (เฉพาะแอดมิน)
   - POST /api/admin/maintenance   -> body { on: true/false }        (เฉพาะแอดมิน)
   - GET  /api/maintenance-status  -> { on, blocked }  (public — หน้าเว็บใช้เช็คเองเพื่อรีโหลดอัตโนมัติ)
   ระหว่างปิดเว็บ: ลูกค้าเห็นหน้า "ปิดปรับปรุง" (HTTP 503) ส่วนแอดมินที่ล็อกอินอยู่ใช้งานได้ปกติ */
const MAINTENANCE_KEY = 'maintenance:on';
const MAINT_DB_KEY = 'maintenance';
const MAINT_CACHE_MS = 4000;       // cache ต่อ isolate สั้นๆ กัน Supabase โดนยิงทุก request
const MAINT_DB_SKIP_MS = 30000;    // ถ้าตารางยังไม่มี/Supabase ล่ม ข้ามไปใช้ KV สักพัก ไม่ต้องรอ timeout ทุกครั้ง
let maintCache = null;             // { at, state }
let maintDbSkipUntil = 0;

function maintSupabaseReady(env) {
  return !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

function maintSupabaseHeaders(env, extra) {
  return Object.assign({
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  }, extra || {});
}

/* อ่านจาก Supabase: คืน state ถ้าตารางมีอยู่, คืน null ถ้าอ่านไม่ได้/ตารางยังไม่ถูกสร้าง (ให้ไปใช้ KV แทน) */
async function readMaintenanceFromDb(env) {
  if (!maintSupabaseReady(env)) return null;
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const res = await fetch(
    `${base}/rest/v1/site_settings?key=eq.${MAINT_DB_KEY}&select=value,updated_at&limit=1`,
    { headers: maintSupabaseHeaders(env), signal: AbortSignal.timeout(2500) }
  );
  if (!res.ok) {
    console.error('read maintenance from db failed:', res.status);
    return null;
  }
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  const v = (row && row.value) || {};
  return { on: v.on === true, at: (row && row.updated_at) || v.at || null, by: v.by || null, source: 'db' };
}

async function getMaintenanceState(env, fresh) {
  // บังคับปิดเว็บด้วยตัวแปร MAINTENANCE_FORCE = "1" (ตั้งใน wrangler.toml [vars])
  // ไม่ต้องอ่าน Supabase/KV เลย — ใช้ตอน Supabase ล่ม/โดนจำกัดโควตา จะได้ไม่ยิง Supabase ทุกครั้งที่มีคนเข้าเว็บ
  // เปิดเว็บกลับ: เปลี่ยนเป็น "0" (หรือลบบรรทัดนี้) แล้ว deploy ใหม่
  if (env.MAINTENANCE_FORCE === '1' || env.MAINTENANCE_FORCE === 'true') {
    return { on: true, at: null, by: 'env', source: 'env' };
  }
  const now = Date.now();
  if (!fresh && maintCache && now - maintCache.at < MAINT_CACHE_MS) return maintCache.state;

  let state = null;
  if (fresh || now >= maintDbSkipUntil) {
    try {
      state = await readMaintenanceFromDb(env);
    } catch (err) {
      console.error('read maintenance from db failed:', err);
    }
    if (!state) maintDbSkipUntil = now + MAINT_DB_SKIP_MS;
  }
  if (!state) {
    try {
      state = { on: (await env.SESSIONS.get(MAINTENANCE_KEY)) === '1', at: null, by: null, source: 'kv' };
    } catch (err) {
      console.error('read maintenance flag from kv failed:', err);
    }
  }
  // อ่านพลาดทั้งคู่ -> ใช้ค่าล่าสุดที่รู้อยู่ (ไม่สลับเป็น "เปิดเว็บ" เพราะเน็ตกระตุกครั้งเดียว)
  if (!state) state = maintCache ? maintCache.state : { on: false, at: null, by: null, source: 'none' };

  maintCache = { at: now, state };
  return state;
}

/* บันทึกสถานะ: คืน { state, consistency } หรือ null ถ้าบันทึกไม่ได้ */
async function setMaintenanceState(env, on, by) {
  const at = new Date().toISOString();
  let dbOk = false;
  let tableMissing = !maintSupabaseReady(env);

  if (maintSupabaseReady(env)) {
    try {
      const base = env.SUPABASE_URL.replace(/\/$/, '');
      const res = await fetch(`${base}/rest/v1/site_settings?on_conflict=key`, {
        method: 'POST',
        headers: maintSupabaseHeaders(env, {
          'content-type': 'application/json',
          prefer: 'resolution=merge-duplicates,return=minimal',
        }),
        body: JSON.stringify([{ key: MAINT_DB_KEY, value: { on, by, at }, updated_at: at }]),
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        dbOk = true;
      } else {
        const text = await res.text();
        console.error('write maintenance to db failed:', res.status, text);
        // 404 = ยังไม่ได้สร้างตาราง site_settings -> ใช้ KV อย่างเดียวได้ (ยังเป็นแบบเดิม)
        if (res.status === 404) tableMissing = true;
      }
    } catch (err) {
      console.error('write maintenance to db failed:', err);
    }
    // ตารางมีอยู่แต่เขียนไม่สำเร็จ (timeout/5xx): ห้ามเขียน KV อย่างเดียว ไม่งั้น DB กับ KV จะขัดกัน -> ให้แอดมินลองใหม่
    if (!dbOk && !tableMissing) return null;
  }

  let kvOk = false;
  try {
    if (on) await env.SESSIONS.put(MAINTENANCE_KEY, '1');
    else await env.SESSIONS.delete(MAINTENANCE_KEY);
    kvOk = true;
  } catch (err) {
    console.error('write maintenance flag to kv failed:', err);
  }
  if (!dbOk && !kvOk) return null;

  const state = { on, at, by, source: dbOk ? 'db' : 'kv' };
  maintCache = { at: Date.now(), state };
  maintDbSkipUntil = 0;
  return { state, consistency: dbOk ? 'strong' : 'eventual' };
}

/* อ่าน session แบบไม่ throw (session เสีย/JSON เพี้ยน ต้องไม่ทำให้ทั้งเว็บ 500 ตอนปิดปรับปรุง) */
async function getSessionUserSafe(request, env) {
  try {
    return await getSessionUser(request, env);
  } catch (err) {
    console.error('read session failed:', err);
    return null;
  }
}

async function handleMaintenance(request, env) {
  const user = await getSessionUserSafe(request, env);
  if (!user || !user.isAdmin) {
    return json({ error: 'ບໍ່ມີສິດເຂົ້າເຖິງ — ຕ້ອງລ໋ອກອິນເປັນແອດມິນກ່ອນ' }, 403);
  }

  if (request.method === 'GET') {
    const s = await getMaintenanceState(env, true);
    const res = json({ on: s.on, at: s.at, by: s.by, consistency: s.source === 'db' ? 'strong' : 'eventual' });
    res.headers.set('Cache-Control', 'no-store');
    return res;
  }

  if (request.method === 'POST') {
    let body;
    try { body = await request.json(); } catch { body = null; }
    if (!body || typeof body.on !== 'boolean') {
      return json({ error: 'ຂໍ້ມູນບໍ່ຖືກຕ້ອງ (ຕ້ອງສົ່ງ on: true/false)' }, 400);
    }
    const result = await setMaintenanceState(env, body.on, user.username || user.email || null);
    if (!result) {
      return json({ error: 'ບັນທຶກສະຖານະບໍ່ໄດ້ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' }, 502);
    }
    const s = result.state;
    return json({ on: s.on, at: s.at, by: s.by, consistency: result.consistency });
  }

  return json({ error: 'Method not allowed' }, 405);
}

/* public: หน้าเว็บ/หน้าปิดปรับปรุงเรียกเช็คเอง (ดู maintenance-watch.js)
   blocked = เว็บปิดอยู่ "และ" คนนี้ไม่ใช่แอดมิน (แอดมินเข้าเว็บได้ตามปกติ จึงไม่ถูกรีโหลดวน) */
async function handleMaintenanceStatus(request, env) {
  const s = await getMaintenanceState(env, false);
  let blocked = s.on;
  if (blocked) {
    const user = await getSessionUserSafe(request, env);
    if (user && user.isAdmin) blocked = false;
  }
  const res = json({ on: s.on, blocked });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

const MAINTENANCE_HTML = `<!doctype html>
<html lang="lo" data-maintenance><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#000000">
<meta http-equiv="refresh" content="300">
<title>DEK MASH SHOP — ປິດປັບປຸງລະບົບ</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Lao:wght@400;600;800&family=Orbitron:wght@700;900&display=swap" rel="stylesheet">
<style>
  :root{
    --ink:#000;
    --panel:#0b0b0d;
    --line:#26262b;
    --red:#ff0001;
    --red-deep:#8a0001;
    --gold:#e8b34a;
    --text:#fff;
    --dim:#a4a4ab;
    --lao:"Noto Sans Lao","Noto Sans Thai",system-ui,-apple-system,sans-serif;
    --num:"Orbitron","Noto Sans Lao",system-ui,sans-serif;
  }
  *{box-sizing:border-box}
  html,body{margin:0;min-height:100%}
  body{
    background:var(--ink);color:var(--text);font-family:var(--lao);
    min-height:100vh;min-height:100dvh;
    padding:max(28px,env(safe-area-inset-top)) 22px max(28px,env(safe-area-inset-bottom));
    display:flex;align-items:center;justify-content:center;
    background-image:
      radial-gradient(60% 45% at 50% 0%,rgba(255,0,1,.22),transparent 70%),
      radial-gradient(rgba(255,255,255,.07) 1px,transparent 1.4px);
    background-size:100% 100%,22px 22px;
  }
  .wrap{width:100%;max-width:520px}

  .brand{font-family:var(--num);font-weight:900;font-size:13px;letter-spacing:.32em;color:var(--dim);margin:0 0 26px}
  .brand b{color:var(--red);font-weight:900}

  /* ===== ໜ້າຈໍເກມ: ຈຸດເດັ່ນຂອງໜ້ານີ້ ===== */
  .screen{
    position:relative;border:2px solid var(--line);border-radius:22px;background:var(--panel);
    padding:26px 22px 22px;box-shadow:0 0 0 6px #000,0 0 0 8px var(--red-deep),0 18px 50px rgba(255,0,1,.18);
  }
  .screen::before{
    content:"";position:absolute;left:50%;top:-5px;width:46px;height:8px;margin-left:-23px;border-radius:0 0 8px 8px;background:var(--red);
  }
  .label{margin:0;color:var(--dim);font-size:14px;font-weight:600}
  .big{
    display:flex;align-items:baseline;gap:12px;margin:6px 0 4px;
    font-family:var(--num);font-weight:900;line-height:1;
  }
  .big .n{font-size:clamp(76px,22vw,112px);letter-spacing:-.02em;color:var(--text);text-shadow:4px 4px 0 var(--red)}
  .big .u{font-family:var(--lao);font-weight:800;font-size:clamp(24px,7vw,34px);color:var(--gold)}

  /* ແຖບ 9 ວັນ: 8 ຊ່ອງເຕັມ + 1 ຊ່ອງເສັ້ນປະ = 8–9 ວັນ */
  .days{display:grid;grid-template-columns:repeat(9,1fr);gap:6px;margin:20px 0 6px;padding:0;list-style:none}
  .days li{position:relative;height:30px;border-radius:5px;background:#1a1a1f;overflow:hidden}
  .days li:last-child{background:transparent;border:2px dashed #4a4a52}
  .days li::after{
    content:"";position:absolute;inset:0;background:var(--red);transform:translateX(-101%);
    animation:fill 3.6s cubic-bezier(.6,0,.3,1) infinite;animation-delay:calc(var(--i)*.16s);
  }
  .days li:last-child::after{background:var(--gold);opacity:.85}
  @keyframes fill{0%{transform:translateX(-101%)}22%,62%{transform:translateX(0)}86%,100%{transform:translateX(101%)}}
  .ticks{display:grid;grid-template-columns:repeat(9,1fr);gap:6px;margin:0;padding:0;list-style:none;
         font-family:var(--num);font-size:11px;font-weight:700;color:#6a6a72;text-align:center}
  .ticks li:last-child{color:var(--gold)}

  h1{margin:30px 0 12px;font-size:clamp(25px,6.6vw,32px);font-weight:800;line-height:1.4}
  .msg{margin:0;color:var(--dim);font-size:16px;line-height:1.85}
  .msg strong{color:var(--text);font-weight:600}

  .foot{margin:26px 0 0;padding-top:18px;border-top:1px solid var(--line);color:var(--dim);font-size:14px;line-height:1.8}
  .foot b{color:var(--gold);font-weight:600}

  @media (min-width:700px){
    .wrap{max-width:560px}
    .screen{padding:32px 30px 28px}
  }
  @media (prefers-reduced-motion:reduce){
    .days li::after{animation:none;transform:translateX(0)}
    .days li:last-child::after{opacity:.4}
  }
</style></head>
<body>
<main class="wrap">
  <p class="brand">DEK <b>MASH</b> SHOP</p>

  <section class="screen" aria-label="ເວລາທີ່ຂໍປັບປຸງ">
    <p class="label">ເວລາທີ່ຂໍປັບປຸງລະບົບ</p>
    <div class="big"><span class="n">8–9</span><span class="u">ວັນ</span></div>
    <ol class="days" aria-hidden="true">
      <li style="--i:0"></li><li style="--i:1"></li><li style="--i:2"></li><li style="--i:3"></li><li style="--i:4"></li>
      <li style="--i:5"></li><li style="--i:6"></li><li style="--i:7"></li><li style="--i:8"></li>
    </ol>
    <ol class="ticks" aria-hidden="true"><li>1</li><li>2</li><li>3</li><li>4</li><li>5</li><li>6</li><li>7</li><li>8</li><li>9</li></ol>
  </section>

  <h1>ຂໍອະໄພ ລະບົບຂອງເຮົາມີບັນຫາ</h1>
  <p class="msg">ທີມງານກຳລັງແກ້ໄຂ ແລະ ປັບປຸງລະບົບຢູ່ <strong>ຂໍເວລາ 8–9 ວັນ</strong> ເພື່ອກັບມາໃຫ້ບໍລິການຕາມປົກກະຕິ ໃນລະຫວ່າງນີ້ຍັງບໍ່ສາມາດສັ່ງຊື້ ຫຼື ເຕີມເງິນໄດ້</p>

  <p class="foot"><b>ຂອບໃຈທີ່ລໍຖ້າ</b> ແລະ ຂໍອະໄພໃນຄວາມບໍ່ສະດວກ ເມື່ອເວັບກັບມາ ໜ້ານີ້ຈະພາທ່ານເຂົ້າຮ້ານອັດຕະໂນມັດ</p>
</main>
<script src="/maintenance-watch.js?v=20261014a"></script>
</body></html>`;


/* ---------- cache ที่ edge ของ Cloudflare สำหรับ endpoint สาธารณะ (GET) ----------
   ข้อมูลหน้าร้านเหมือนกันทุกคน จึงเก็บผลไว้ไม่กี่สิบวินาที — ต่อให้มีคนเข้าพร้อมกันกี่ร้อยคน
   Worker ก็ยิง Supabase แค่ครั้งเดียวต่อ ttl วินาที (ลด Egress/โควตา) เก็บเฉพาะคำตอบ 200 เท่านั้น */
async function withEdgeCache(request, ctx, ttlSeconds, producer) {
  if (request.method !== 'GET' || typeof caches === 'undefined' || !caches.default) return producer();
  const u = new URL(request.url);
  const cacheKey = new Request(u.origin + u.pathname + u.search, { method: 'GET' });
  try {
    const hit = await caches.default.match(cacheKey);
    if (hit) return hit;
  } catch (e) { /* cache อ่านไม่ได้ก็ไปดึงของจริง */ }
  const res = await producer();
  if (res && res.status === 200) {
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', `public, max-age=${ttlSeconds}`);
    try {
      const put = caches.default.put(cacheKey, out.clone());
      if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
    } catch (e) { /* เก็บไม่ได้ก็ข้าม */ }
    return out;
  }
  return res;
}

/* คืน Response (หน้าปิดปรับปรุง/JSON 503) ถ้าต้องบล็อก, คืน null ถ้าปล่อยผ่าน */
async function maintenanceGate(request, env, url) {
  const path = url.pathname;

  // ไฟล์ static (css/js/รูป/ฟอนต์) ปล่อยผ่านเสมอ — หน้าปิดปรับปรุงและหน้า login ต้องใช้
  const lastSeg = path.split('/').pop() || '';
  if (lastSeg.includes('.') && !lastSeg.endsWith('.html')) return null;

  // ต้องปล่อยให้แอดมินล็อกอินได้ แม้เว็บปิดอยู่
  if (path.startsWith('/auth/')) return null;
  if (path === '/api/me') return null;
  if (path === '/login.html' || path === '/admin.html') return null;
  // กรณี Cloudflare redirect /login.html -> /login (clean URL) แอดมินต้องยังเข้าได้
  if (path === '/login' || path === '/admin') return null;

  const state = await getMaintenanceState(env, false);
  if (!state.on) return null;

  const user = await getSessionUserSafe(request, env);
  if (user && user.isAdmin) return null;

  const headers = { 'Cache-Control': 'no-store', 'Retry-After': '300' };
  if (path.startsWith('/api/')) {
    return new Response(
      JSON.stringify({ error: 'ເວັບປິດປັບປຸງຢູ່ຊົ່ວຄາວ', maintenance: true }),
      { status: 503, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
  return new Response(MAINTENANCE_HTML, {
    status: 503,
    headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/* ---------- helper: อ่านค่า cookie จาก request ---------- */
function getCookie(request, name) {
  const cookieHeader = request.headers.get('Cookie') || '';
  const match = cookieHeader.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}

/* ---------- helper: ปลายทางหลังล็อกอิน ต้องเป็น path ภายในเว็บเราเท่านั้น ----------
   กัน open redirect: ?next=//evil.com หรือ /\\evil.com เดิมผ่านเช็ค startsWith('/') ได้ แล้วถูกเด้งออกนอกเว็บหลังล็อกอิน */
function safeNextPath(raw) {
  if (typeof raw !== 'string' || raw.length > 512) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/' + String.fromCharCode(92))) return '/';
  if (/[\u0000-\u001f\u007f]/.test(raw)) return '/';
  return raw;
}

/* ---------- helper: ล็อกอินไม่สำเร็จ -> กลับหน้า login พร้อมรหัส error (หน้า login แสดงข้อความให้ผู้ใช้เอง) ---------- */
function authFailRedirect(code) {
  const headers = new Headers({
    Location: `/login.html?error=${encodeURIComponent(code)}`,
    'Cache-Control': 'no-store',
  });
  headers.append('Set-Cookie', 'oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  headers.append('Set-Cookie', 'oauth_next=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers });
}

/* ---------- helper: ครอบ callback ของ OAuth — เกิด exception (เน็ตตัด/JSON เพี้ยน) ต้องไม่ขึ้นหน้า error ดิบ ---------- */
async function safeAuthCallback(fn, request, env) {
  try {
    return await fn(request, env);
  } catch (err) {
    console.error('OAuth callback crashed:', err && err.message ? err.message : err);
    return authFailRedirect('server');
  }
}

/* ---------- helper: ผู้ใช้กดยกเลิก/ผู้ให้บริการส่ง ?error= กลับมา ---------- */
function oauthProviderErrorRedirect(url) {
  const err = url.searchParams.get('error');
  if (!err) return null;
  return authFailRedirect(err === 'access_denied' ? 'cancelled' : 'provider');
}

/* ---------- 1) /auth/discord/login ----------
   สร้างค่า "state" แบบสุ่ม (กัน CSRF), เก็บไว้ใน cookie ชั่วคราว,
   แล้วเด้งผู้ใช้ไปหน้า authorize ของ Discord */
async function handleLogin(request, env) {
  const state = crypto.randomUUID();
  const url = new URL(request.url);
  const redirectUri = `${url.origin}/auth/discord/callback`;

  // ปลายทางที่จะเด้งกลับไปหลังล็อกอินสำเร็จ (เช่น /admin.html) — กันเปิดลิงก์ไปเว็บอื่น
  const next = safeNextPath(url.searchParams.get('next') || '/');

  const params = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'identify email', // ต้องมี email เพื่อเอาไว้เช็คสิทธิ์แอดมิน
    state,
  });

  const headers = new Headers({
    Location: `https://discord.com/api/oauth2/authorize?${params.toString()}`,
  });
  headers.append(
    'Set-Cookie',
    `oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
  );
  headers.append(
    'Set-Cookie',
    `oauth_next=${encodeURIComponent(next)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
  );

  return new Response(null, { status: 302, headers });
}

/* ---------- 2) /auth/discord/callback ----------
   Discord ส่ง ?code=...&state=... กลับมาที่นี่
   ขั้นตอน: ตรวจ state -> แลก code เป็น token -> ดึงข้อมูลผู้ใช้ -> สร้าง session */
async function handleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const savedState = getCookie(request, 'oauth_state');

  const providerErr = oauthProviderErrorRedirect(url);
  if (providerErr) return providerErr;

  if (!code || !state || !savedState || state !== savedState) {
    return authFailRedirect('state');
  }

  const redirectUri = `${url.origin}/auth/discord/callback`;
  const nextPath = safeNextPath(getCookie(request, 'oauth_next') || '/');

  // ---- แลก code เป็น access_token (ต้องทำฝั่ง server เท่านั้น เพราะใช้ client_secret) ----
  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    console.error('Discord token exchange failed:', errText);
    return authFailRedirect('provider');
  }
  const tokenData = await tokenRes.json();

  // ---- ใช้ access_token ดึงข้อมูลผู้ใช้ ----
  const userRes = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const discordUser = await userRes.json().catch(() => null);
  if (!userRes.ok || !discordUser || !discordUser.id) {
    console.error('Discord userinfo failed: status', userRes.status);
    return authFailRedirect('profile');
  }

  // ---- เช็คสิทธิ์แอดมิน: อีเมล Discord ต้องอยู่ใน ADMIN_EMAILS และต้องยืนยันแล้ว ----
  const isAdmin =
    !!discordUser.email &&
    discordUser.verified === true &&
    ADMIN_EMAILS.some(e => e.toLowerCase() === discordUser.email.toLowerCase());

  // ---- สร้าง session (คุกกี้ลงลายเซ็น — ไม่พึ่ง KV) อายุ 7 วัน ----
  const sessionData = {
    id: discordUser.id,
    username: discordUser.global_name || discordUser.username,
    email: discordUser.email || null,
    avatar: discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png`
      : null,
    isAdmin,
    discordLinked: true,
    createdAt: Date.now(),
  };

  const sessionId = await createSession(env, sessionData);

  // ---- แจ้งเตือนเข้า Discord: มีคนล็อกอินผ่าน Discord ----
  await sendDiscordAlert(env, {
    title: '🔐 ລ໋ອກອິນສຳເລັດ (Discord)',
    color: 0x5865f2, // สี Discord blurple
    fields: [
      { name: 'ຊື່', value: sessionData.username || '-', inline: true },
      { name: 'ອີເມວ', value: sessionData.email || '-', inline: true },
      { name: 'Discord ID', value: sessionData.id || '-', inline: true },
      { name: 'ແອດມິນ?', value: isAdmin ? 'ແມ່ນ ✅' : 'ບໍ່ແມ່ນ', inline: true },
    ],
  });

  // ---- ปิด session ด้วย cookie แล้วเด้งกลับไปยังปลายทางเดิม (เช่น /admin.html) ----
  const headers = new Headers({ Location: nextPath, 'Cache-Control': 'no-store' });
  headers.append(
    'Set-Cookie',
    `session=${sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`
  );
  headers.append('Set-Cookie', 'oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'); // ล้าง state cookie ทิ้ง
  headers.append('Set-Cookie', 'oauth_next=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'); // ล้าง next cookie ทิ้ง

  return new Response(null, { status: 302, headers });
}

/* ---------- 2.5) /auth/google/login ----------
   ทำงานแบบเดียวกับ /auth/discord/login เป๊ะๆ: สร้าง "state" กัน CSRF,
   เก็บไว้ใน cookie ชั่วคราว แล้วเด้งผู้ใช้ไปหน้า consent ของ Google */
async function handleGoogleLogin(request, env) {
  const state = crypto.randomUUID();
  const url = new URL(request.url);
  const redirectUri = `${url.origin}/auth/google/callback`;

  const next = safeNextPath(url.searchParams.get('next') || '/');

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile', // ขอ email มาด้วยเพื่อไว้เช็คสิทธิ์แอดมิน เหมือนฝั่ง Discord
    state,
    access_type: 'online',
    prompt: 'select_account', // บังคับให้เลือกบัญชีทุกครั้ง กันกรณีเบราว์เซอร์จำบัญชี Google ไว้หลายอัน
  });

  const headers = new Headers({
    Location: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  });
  headers.append(
    'Set-Cookie',
    `oauth_state=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
  );
  headers.append(
    'Set-Cookie',
    `oauth_next=${encodeURIComponent(next)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
  );

  return new Response(null, { status: 302, headers });
}

/* ---------- 2.6) /auth/google/callback ----------
   Google ส่ง ?code=...&state=... กลับมาที่นี่
   ขั้นตอน: ตรวจ state -> แลก code เป็น token -> ดึงข้อมูลผู้ใช้จาก userinfo endpoint
   -> สร้าง session (ใช้ helper createSession ตัวเดียวกับ email login เพื่อลดโค้ดซ้ำ) */
async function handleGoogleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const savedState = getCookie(request, 'oauth_state');

  const providerErr = oauthProviderErrorRedirect(url);
  if (providerErr) { dbgAuth('google.callback.provider_error', { err: url.searchParams.get('error') }); return providerErr; }

  if (!code || !state || !savedState || state !== savedState) {
    dbgAuth('google.callback.state_fail', { hasCode: !!code, hasState: !!state, hasSavedState: !!savedState, match: state === savedState, host: url.host, ua: (request.headers.get('User-Agent') || '').slice(0, 80) });
    return authFailRedirect('state');
  }

  const redirectUri = `${url.origin}/auth/google/callback`;
  const nextPath = safeNextPath(getCookie(request, 'oauth_next') || '/');

  // ---- แลก code เป็น access_token (ต้องทำฝั่ง server เท่านั้น เพราะใช้ client_secret) ----
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    console.error('Google token exchange failed:', tokenRes.status, errText);
    dbgAuth('google.callback.token_fail', { status: tokenRes.status, redirectUri });
    return authFailRedirect('provider');
  }
  const tokenData = await tokenRes.json();

  // ---- ใช้ access_token ดึงข้อมูลผู้ใช้ ----
  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const googleUser = await userRes.json().catch(() => null);
  if (!userRes.ok || !googleUser || !googleUser.sub) {
    console.error('Google userinfo failed: status', userRes.status);
    return authFailRedirect('profile');
  }

  // ---- เช็คสิทธิ์แอดมิน: ใช้ ADMIN_EMAILS ลิสต์เดียวกับฝั่ง Discord ----
  const isAdmin =
    !!googleUser.email &&
    googleUser.email_verified === true &&
    ADMIN_EMAILS.some(e => e.toLowerCase() === googleUser.email.toLowerCase());

  const sessionId = await createSession(env, {
    id: googleUser.sub,
    username: googleUser.name || (googleUser.email || '').split('@')[0],
    email: googleUser.email || null,
    avatar: googleUser.picture || null,
    isAdmin,
    discordLinked: false,
    googleLinked: true,
    createdAt: Date.now(),
  });

  // ---- แจ้งเตือนเข้า Discord: มีคนล็อกอินผ่าน Google ----
  await sendDiscordAlert(env, {
    title: '🔐 ລ໋ອກອິນສຳເລັດ (Google)',
    color: 0x4285f4, // สี Google blue
    fields: [
      { name: 'ຊື່', value: googleUser.name || '-', inline: true },
      { name: 'ອີເມວ', value: googleUser.email || '-', inline: true },
      { name: 'ແອດມິນ?', value: isAdmin ? 'ແມ່ນ ✅' : 'ບໍ່ແມ່ນ', inline: true },
    ],
  });

  dbgAuth('google.callback.ok', {
    sub: String(googleUser.sub).slice(-4),
    signed: String(sessionId).startsWith(SESSION_PREFIX),   // false = ไม่มี secret -> ใช้ KV
    cookieLen: String(sessionId).length,                    // ถ้าเกิน ~3800 เสี่ยงเบราว์เซอร์ทิ้งคุกกี้
    hasSecret: !!(env.SESSION_SECRET || env.SUPABASE_SERVICE_ROLE_KEY),
    next: nextPath,
    host: url.host,
    ua: (request.headers.get('User-Agent') || '').slice(0, 80),
  });

  const headers = new Headers({ Location: nextPath, 'Cache-Control': 'no-store' });
  headers.append(
    'Set-Cookie',
    `session=${sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`
  );
  headers.append('Set-Cookie', 'oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  headers.append('Set-Cookie', 'oauth_next=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');

  return new Response(null, { status: 302, headers });
}

/* ---------- 3) /auth/logout ---------- */
async function handleLogout() {
  const headers = new Headers({ Location: '/', 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers });
}

/* ---------- 4) /api/me ----------
   หน้าเว็บเรียก endpoint นี้ตอนโหลด เพื่อเช็คว่า login ค้างอยู่ไหม
   ก่อนหน้านี้ user object ที่คืนกลับไปมาจาก session อย่างเดียว ไม่เคยมีฟิลด์
   "balance" เลย (เมนู dropdown/หน้าโปรไฟล์ที่อ่าน user.balance เลยเห็นเป็น 0
   ตลอด ต่อให้แอดมินกด "ยืนยัน" เติมเงินแล้ว wallets ในฐานข้อมูลบวกเพิ่มจริงก็ตาม)
   ตอนนี้ดึงยอดจริงจากตาราง wallets มาแนบให้ทุกครั้งที่เรียก */
async function handleMe(request, env) {
  const sessionUser = await getSessionUser(request, env);
  if (!sessionUser) {
    dbgAuth('me.loggedOut', { ua: (request.headers.get('User-Agent') || '').slice(0, 80) });
    return json({ loggedIn: false });
  }
  dbgAuth('me.loggedIn', { sub: String(sessionUser.id).slice(-4), admin: !!sessionUser.isAdmin });

  // จำรูปโปรไฟล์ไว้ใน KV (profile:<id>) ให้หน้าจัดอันดับ — ไม่ block response ถ้าพลาด
  try { await rememberProfile(env, sessionUser); } catch (err) { console.error('rememberProfile failed:', err); }

  let balance = 0;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const rows = await supabaseSelect(env, 'wallets', {
        select: 'balance',
        user_id: `eq.${sessionUser.id}`,
        limit: '1',
      });
      balance = (rows && rows[0] && Number(rows[0].balance)) || 0;
    } catch (err) {
      console.error('handleMe: ดึงຍອດເງິນຈາກ wallets ບໍ່ສຳເລັດ', err);
    }
  }

  // hasPassword: ໜ້າໂປຣໄຟລ໌ໃຊ້ຄ່ານີ້ຕັດສິນວ່າຈະໂຊວ໌ຟອມ "ຕັ້ງລະຫັດຜ່ານ" (ບັນຊີ Discord/Google
  // ລ້ວນໆ) ຫຼື "ປ່ຽນລະຫັດຜ່ານ" (ຕ້ອງໃສ່ລະຫັດເກົ່າກ່ອນ, ບັນຊີອີເມວ/ລະຫັດຜ່ານ) — ເບິ່ງ
  // handleChangePassword ດ້ານລຸ່ມ
  const hasPassword = !!sessionUser.passwordAuth;
  // โปรไฟล์ที่ผู้ใช้แก้เอง (ชื่อ/รูปอัปโหลด) ทับค่าจาก session
  const custom = await readCustom(env, sessionUser.id);
  const merged = { ...sessionUser };
  if (typeof custom.username === 'string' && custom.username) merged.username = custom.username;
  if (isAvatarUrl(custom.avatar)) merged.avatar = custom.avatar;
  // needsUsername: ยังไม่มีชื่อที่ตั้งเอง -> หน้าเว็บ (name-gate.js) จะบังคับให้ตั้งชื่อก่อนใช้งาน
  // (แอดมินไม่โดนบังคับ ; บัญชีอีเมลที่ตั้งชื่อตอนสมัครแล้ว = nameChosen)
  const needsUsername = !sessionUser.isAdmin
    && !(typeof custom.username === 'string' && custom.username)
    && !sessionUser.nameChosen;
  merged.email = publicEmail(merged.email); // ซ่อนอีเมลสำรองของบัญชีที่สมัครโดยไม่ใส่อีเมล
  return json({ loggedIn: true, user: { ...merged, balance, hasPassword, needsUsername } });
}

/* ---------- helper: จำรูปโปรไฟล์ผู้ใช้ (KV: profile:<user.id>) ----------
   รูปโปรไฟล์มาจาก Discord/Google ตอน login และอยู่ใน session เท่านั้น (ไม่มีตาราง profiles ใน Supabase)
   หน้าจัดอันดับต้องเห็นรูปของ "คนอื่น" จึงบันทึกลง KV แยกต่างหากทุกครั้งที่ /api/me ถูกเรียก
   (เขียนเฉพาะตอนค่าเปลี่ยน/ยังไม่มี — ไม่มี TTL) ; เก็บเฉพาะ URL รูปสาธารณะ ไม่เก็บอีเมล */
async function rememberProfile(env, user) {
  if (!user || !user.id) return;
  const avatar = typeof user.avatar === 'string' && /^https:\/\//.test(user.avatar) ? user.avatar : null;
  if (!avatar) return;
  // profile:<id> = รูปจาก Discord/Google เท่านั้น ({ avatar }) — ข้อมูลที่ผู้ใช้แก้เอง (ชื่อ/รูปอัปโหลด) อยู่คนละ key
  // (pcustom:<id>) เพื่อไม่ให้ "อ่านค่าเก่าจาก KV (eventual consistency) แล้วเขียนทับ" ทำให้รูปที่เพิ่งอัปโหลดหาย
  let cur = null;
  try { const raw = await env.SESSIONS.get(`profile:${user.id}`); cur = raw ? JSON.parse(raw) : null; } catch { cur = null; }
  if (cur && cur.avatar === avatar) return;
  await env.SESSIONS.put(`profile:${user.id}`, JSON.stringify({ avatar }));
}

/* ---------- ข้อมูลที่ผู้ใช้แก้เอง (KV: pcustom:<id>) = { username?, avatar? } เขียนโดย handleUpdateProfile/Avatar เท่านั้น ---------- */
async function readCustom(env, userId, pre) {
  let c = {};
  // 1) Supabase (ตาราง user_profiles) = แหล่งจริง — อ่านสดทุกครั้ง ไม่มีแคช จึงไม่เกิดอาการรูป/ชื่อ "เด้งกลับ" หลังรีเฟรช
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      let r;
      if (pre !== undefined) r = pre;   // มีแถวที่ดึงมาล่วงหน้าแล้ว (หรือ null = ไม่มีแถว) → ไม่ต้องยิง query ซ้ำ
      else {
        const rows = await supabaseSelect(env, 'user_profiles', {
          select: 'username,avatar_hash,avatar_version',
          user_id: `eq.${userId}`,
          limit: '1',
        });
        r = rows && rows[0];
      }
      if (r) {
        if (r.username) c.username = r.username;
        if (r.avatar_hash && /^[0-9a-f]{24}$/.test(r.avatar_hash)) {
          c.avatar = `/api/public/avatar/${r.avatar_hash}?v=${Number(r.avatar_version) || 0}`;
        }
      }
    } catch (err) { console.error('readCustom: อ่าน user_profiles ไม่สำเร็จ', err); }
    if (c.avatar && c.username) return c;
  }
  // 2) KV รุ่นเก่า (สำรอง — ผู้ใช้ที่เคยอัปโหลดไว้ก่อนย้ายมา Supabase)
  try {
    const raw = await env.SESSIONS.get(`pcustom:${userId}`);
    const p = raw ? JSON.parse(raw) : null;
    if (p && typeof p === 'object') c = { ...p, ...c };
  } catch { /* ใช้ค่าว่าง */ }
  // รองรับข้อมูลเดิมที่เคยเก็บใน profile:<id> (รุ่นก่อน: custom:true / username)
  if (!c.avatar || !c.username) {
    try {
      const raw = await env.SESSIONS.get(`profile:${userId}`);
      const old = raw ? JSON.parse(raw) : null;
      if (old) {
        if (!c.username && typeof old.username === 'string' && old.username) c.username = old.username;
        if (!c.avatar && old.custom && isAvatarUrl(old.avatar)) c.avatar = old.avatar;
      }
    } catch { /* ข้าม */ }
  }
  return c;
}

function isAvatarUrl(a) {
  return typeof a === 'string' && (/^https:\/\//.test(a) || /^\/api\/public\/avatar\/[0-9a-f]{24}(\?v=\d+)?$/.test(a));
}
async function avatarHash(userId) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('avatar:' + userId));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- POST /api/account/update-profile  { username } ----------
   เปลี่ยนชื่อที่แสดง — เก็บใน KV profile:<id>.username แล้ว /api/me เอาไปทับชื่อจาก session/Discord/Google
   (ใช้ได้ทุกบัญชีและมีผลทุกเครื่อง) ; จำกัด 5 ครั้ง/ชั่วโมง */
async function handleUpdateProfile(request, env) {
  // ล็อกชื่อแล้ว: ตั้งชื่อได้ครั้งเดียวตอนสมัคร (อังกฤษเท่านั้น) และเปลี่ยนภายหลังไม่ได้
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  return json({ error: 'Username cannot be changed' }, 403);
}

/* ---------- บังคับตั้งชื่อ (ครั้งแรก/ครั้งเดียว) ----------
   ใช้กับบัญชีที่ยังไม่มีชื่อ (ส่วนมาก = สมัครผ่าน Discord/Google) — หน้าเว็บ name-gate.js เรียก 2 เส้นนี้
     GET  /api/account/check-username?u=xxx  -> { available, reason? }   (ต้อง login)
     POST /api/account/set-username {username} -> { ok, username }       (ตั้งได้ครั้งเดียว เฉพาะคนที่ยังไม่มีชื่อ)
   เก็บลง user_profiles.username (แหล่งเดียวกับที่ /api/me อ่านไปทับชื่อ) — แนะนำให้สร้าง unique index กันชื่อซ้ำตอนกดพร้อมกัน (ดู SQL ที่ให้ไว้) */
const RESERVED_USERNAMES = new Set(['admin', 'administrator', 'root', 'system', 'support', 'moderator', 'mod', 'owner', 'staff', 'beertj', 'dekmash', 'dekmashshop']);
async function isUsernameTaken(env, username) {
  // ilike = ไม่สนตัวพิมพ์เล็ก/ใหญ่ ; "_" เป็น wildcard ของ LIKE จึงต้อง escape ให้เทียบตรงตัว
  const rows = await supabaseSelect(env, 'user_profiles', {
    select: 'user_id',
    username: 'ilike.' + username.replace(/_/g, '\\_'),
    limit: '1',
  });
  return !!(rows && rows.length);
}
/* แนะนำชื่อที่ยังว่าง (ตรวจกับฐานข้อมูลแล้ว) — ใช้ตอนชื่อที่ลูกค้าพิมพ์ซ้ำ */
async function suggestUsernames(env, base) {
  const clean = String(base || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 18) || 'user';
  const r = (n) => Math.floor(Math.random() * n);
  const two = () => String(10 + r(90));
  const three = () => String(100 + r(900));
  const cands = [...new Set([clean + two(), clean + '_' + two(), clean + three(), clean + '.' + two(), clean + '_FF', clean + '_' + three(), clean + '99'])]
    .filter((c) => /^[A-Za-z0-9._-]{3,24}$/.test(c) && !RESERVED_USERNAMES.has(c.toLowerCase()));
  const checked = await Promise.all(cands.map((c) => isUsernameTaken(env, c).then((t) => (t ? null : c)).catch(() => null)));
  return checked.filter(Boolean).slice(0, 3);
}
async function handleCheckUsername(request, env, url) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'ລະບົບຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Supabase' }, 500);
  const limitKey = `chknamelimit:${user.id}`;
  if (await isRateLimited(env, limitKey, 60, 5 * 60)) return json({ error: 'ກວດຊື່ຖີ່ເກີນໄປ ກະລຸນາລໍຖ້າສັກຄູ່' }, 429);
  await bumpRateLimit(env, limitKey, 5 * 60);
  const u = String(url.searchParams.get('u') || '').trim();
  if (!/^[A-Za-z0-9._-]{3,24}$/.test(u)) return json({ available: false, reason: 'format' });
  if (RESERVED_USERNAMES.has(u.toLowerCase())) return json({ available: false, reason: 'reserved' });
  try {
    if (await isUsernameTaken(env, u)) return json({ available: false, reason: 'taken', suggestions: await suggestUsernames(env, u) });
  } catch (err) {
    console.error('handleCheckUsername failed:', err);
    return json({ error: 'ກວດຊື່ບໍ່ສຳເລັດ' }, 502);
  }
  return json({ available: true });
}
async function handleSetUsername(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  if (user.isAdmin) return json({ error: 'ບັນຊີແອດມິນບໍ່ຕ້ອງຕັ້ງຊື່' }, 403);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'ລະບົບຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Supabase' }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'ຂໍ້ມູນທີ່ສົ່ງມາບໍ່ຖືກຕ້ອງ' }, 400); }
  const username = String((body && body.username) || '').trim();
  if (!/^[A-Za-z0-9._-]{3,24}$/.test(username)) return json({ error: 'Username must be 3-24 characters: English letters, numbers, . _ - only' }, 400);
  if (RESERVED_USERNAMES.has(username.toLowerCase())) return json({ error: 'ຊື່ນີ້ຖືກສະຫງວນໄວ້ ກະລຸນາໃຊ້ຊື່ອື່ນ' }, 409);
  const limitKey = `setnamelimit:${user.id}`;
  if (await isRateLimited(env, limitKey, 10, 10 * 60)) return json({ error: 'ລອງຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 10 ນາທີ' }, 429);
  await bumpRateLimit(env, limitKey, 10 * 60);

  // ตั้งได้ครั้งเดียว: ถ้ามีชื่ออยู่แล้ว (ใน user_profiles หรือสมัครอีเมลพร้อมชื่อ) ห้ามทับ
  const custom = await readCustom(env, user.id);
  if ((custom && custom.username) || user.nameChosen) return json({ error: 'ບັນຊີນີ້ຕັ້ງຊື່ແລ້ວ', alreadySet: true }, 403);

  try {
    if (await isUsernameTaken(env, username)) return json({ error: 'ຊື່ນີ້ມີຄົນໃຊ້ແລ້ວ ລອງຊື່ອື່ນ', taken: true, suggestions: await suggestUsernames(env, username) }, 409);
    await supabaseUpsert(env, 'user_profiles', 'user_id', { user_id: String(user.id), username, updated_at: new Date().toISOString() });
  } catch (err) {
    console.error('handleSetUsername failed:', err);
    if (/23505|duplicate key|unique/i.test(String(err && err.message))) return json({ error: 'ຊື່ນີ້ມີຄົນໃຊ້ແລ້ວ ລອງຊື່ອື່ນ' }, 409);
    return json({ error: 'ບັນທຶກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່' }, 500);
  }
  return json({ ok: true, username });
}

/* ---------- POST /api/account/avatar  { image: "data:image/jpeg;base64,..." } หรือ { remove: true } ----------
   หน้าเว็บย่อรูปเป็น JPEG สี่เหลี่ยมจัตุรัส ~256px ก่อนส่ง ; ฝั่งนี้ตรวจซ้ำ (ชนิด/magic bytes/ขนาด ≤ ~120KB)
   เก็บ base64 ใน KV avatarimg:<hash> (hash มาจาก user id — ไม่เปิดเผย id) แล้วเสิร์ฟผ่าน /api/public/avatar/<hash>
   remove: ลบรูปที่อัปโหลด กลับไปใช้รูปจาก Discord/Google (ถ้ามี) ; จำกัด 10 ครั้ง/ชั่วโมง */
async function handleUpdateAvatar(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'ຂໍ້ມູນທີ່ສົ່ງມາບໍ່ຖືກຕ້ອງ' }, 400); }
  if (await isRateLimited(env, `pfavatarlimit:${user.id}`, 10, 60 * 60)) {
    return json({ error: 'ປ່ຽນຮູບຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 1 ຊົ່ວໂມງ' }, 429);
  }
  const hash = await avatarHash(user.id);
  const custom = await readCustom(env, user.id);

  const useDb = !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);

  if (body.remove) {
    if (useDb) {
      try {
        await supabaseUpsert(env, 'user_profiles', 'user_id', {
          user_id: String(user.id), avatar_b64: null, avatar_hash: null, avatar_version: null, updated_at: new Date().toISOString(),
        });
      } catch (err) {
        console.error('avatar remove: เขียน user_profiles ไม่สำเร็จ', err);
        return json({ error: 'ບັນທຶກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່' }, 500);
      }
    }
    await env.SESSIONS.delete(`avatarimg:${hash}`);
    const provider = typeof user.avatar === 'string' && /^https:\/\//.test(user.avatar) ? user.avatar : null;
    const { avatar: _drop, ...rest } = custom;
    await env.SESSIONS.put(`pcustom:${user.id}`, JSON.stringify(rest));
    // ข้อมูลเดิมรุ่นก่อนที่เคยเก็บ custom ใน profile:<id> ต้องล้างด้วย ไม่งั้น readCustom จะอ่านกลับมา
    await env.SESSIONS.put(`profile:${user.id}`, JSON.stringify({ avatar: provider }));
    await bumpRateLimit(env, `pfavatarlimit:${user.id}`, 60 * 60);
    return json({ ok: true, avatar: provider });
  }

  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(body.image || ''));
  if (!m) return json({ error: 'ຮອງຮັບສະເພາະຮູບ JPEG ທີ່ຍ່ອມາຈາກໜ້າເວັບ' }, 400);
  const b64 = m[1];
  if (b64.length > 160000) return json({ error: 'ຮູບໃຫຍ່ເກີນໄປ' }, 413);
  let head;
  try { head = atob(b64.slice(0, 8)); } catch { return json({ error: 'ຮູບບໍ່ຖືກຕ້ອງ' }, 400); }
  if (b64.length < 200 || head.charCodeAt(0) !== 0xff || head.charCodeAt(1) !== 0xd8 || head.charCodeAt(2) !== 0xff) {
    return json({ error: 'ຮູບບໍ່ຖືກຕ້ອງ' }, 400);
  }

  const version = Date.now();
  const url = `/api/public/avatar/${hash}?v=${version}`;
  if (useDb) {
    try {
      await supabaseUpsert(env, 'user_profiles', 'user_id', {
        user_id: String(user.id), avatar_b64: b64, avatar_hash: hash, avatar_version: version, updated_at: new Date().toISOString(),
      });
    } catch (err) {
      console.error('avatar upload: เขียน user_profiles ไม่สำเร็จ', err);
      return json({ error: 'ບັນທຶກຮູບບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່' }, 500);
    }
  } else {
    await env.SESSIONS.put(`avatarimg:${hash}`, b64);
    await env.SESSIONS.put(`pcustom:${user.id}`, JSON.stringify({ ...custom, avatar: url }));
  }
  await bumpRateLimit(env, `pfavatarlimit:${user.id}`, 60 * 60);
  return json({ ok: true, avatar: url });
}

/* ---------- GET /api/public/avatar/<hash> : เสิร์ฟรูปที่ผู้ใช้อัปโหลด (ใช้ในหน้าจัดอันดับ/เมนู) ---------- */
async function handlePublicAvatar(env, url) {
  const hash = url.pathname.split('/').pop();
  if (!/^[0-9a-f]{24}$/.test(hash)) return new Response('Not found', { status: 404 });
  let raw = null;
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const rows = await supabaseSelect(env, 'user_profiles', { select: 'avatar_b64', avatar_hash: `eq.${hash}`, limit: '1' });
      raw = rows && rows[0] && rows[0].avatar_b64 ? rows[0].avatar_b64 : null;
    } catch (err) { console.error('public avatar: อ่าน user_profiles ไม่สำเร็จ', err); }
  }
  if (!raw) raw = await env.SESSIONS.get(`avatarimg:${hash}`); // สำรอง: รูปเก่าใน KV
  if (!raw) return new Response('Not found', { status: 404 });
  const bin = atob(raw);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {
    status: 200,
    headers: {
      'content-type': 'image/jpeg',
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    },
  });
}

/* ---------- helper: ดึงรูปโปรไฟล์ย้อนหลังจาก session ที่ยัง active (ใช้ตอนคนใน top 10 ยังไม่มี profile:<id>) ----------
   session เก็บใน KV (อายุ 7 วัน) พร้อม avatar อยู่แล้ว แต่ไม่มี index ตาม user id จึงไล่ list แล้วหาตัวที่ id ตรง
   - อ่านไม่เกิน MAX_READS session ต่อครั้ง (กัน subrequest limit ของ Worker) ; พลาดตรงไหนข้ามไป ไม่ให้หน้าอันดับพัง
   - คนที่หาไม่เจอ จะจดผลว่า "ยังไม่มีรูป" ไว้ 1 ชั่วโมง (TTL) กันสแกนซ้ำทุกครั้ง ;
     พอคนนั้น login/เข้าเว็บ rememberProfile จะเขียนทับด้วยรูปจริงทันที */
async function backfillProfiles(env, wanted) {
  const found = new Map();
  if (!wanted.size) return found;
  const MAX_READS = 400;
  let reads = 0, cursor;
  try {
    do {
      const page = await env.SESSIONS.list({ cursor, limit: 1000 });
      const names = page.keys.map((k) => k.name).filter((n) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(n));
      for (let i = 0; i < names.length && reads < MAX_READS && found.size < wanted.size; i += 50) {
        const chunk = names.slice(i, Math.min(i + 50, i + (MAX_READS - reads)));
        reads += chunk.length;
        await Promise.all(chunk.map(async (n) => {
          try {
            const raw = await env.SESSIONS.get(n);
            if (!raw) return;
            const u = JSON.parse(raw);
            const id = u && u.id != null ? String(u.id) : '';
            if (wanted.has(id) && typeof u.avatar === 'string' && /^https:\/\//.test(u.avatar)) found.set(id, u.avatar);
          } catch { /* ข้าม */ }
        }));
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor && reads < MAX_READS && found.size < wanted.size);
  } catch (err) {
    console.error('backfillProfiles failed:', err);
  }
  return found;
}

/* ---------- helper: อ่าน session cookie -> ผู้ใช้ปัจจุบัน (หรือ null) ---------- */
async function getSessionUser(request, env) {
  const sessionId = getCookie(request, 'session');
  if (!sessionId) { dbgAuth('session.none', { path: new URL(request.url).pathname, hasCookieHeader: !!request.headers.get('Cookie') }); return null; }

  let user = null;
  if (sessionId.startsWith(SESSION_PREFIX)) {
    // session แบบใหม่: คุกกี้ลงลายเซ็น HMAC — ตรวจในตัว Worker เลย ไม่ต้องอ่าน KV (ไม่มี eventual consistency / โควต้า KV)
    user = await verifySession(env, sessionId);
    if (!user) { dbgAuth('session.verify_fail', { len: sessionId.length, hasSecret: !!(env.SESSION_SECRET || env.SUPABASE_SERVICE_ROLE_KEY) }); return null; }
  } else {
    // session แบบเก่า (UUID ใน KV) — รองรับไว้ให้คนที่ล็อกอินค้างอยู่ก่อนอัปเดตไม่โดนเด้งออก
    let raw = null;
    try { raw = await env.SESSIONS.get(sessionId); } catch (err) { console.error('getSessionUser: อ่าน KV ไม่ได้', err); return null; }
    if (!raw) { dbgAuth('session.kv_miss', { len: sessionId.length }); return null; }
    try { user = JSON.parse(raw); } catch { return null; }
  }
  // บัญชีที่ถูกแอดมินแบน = ถือว่า "ไม่ได้ล็อกอิน" ทุกที่ (สั่งซื้อ/เติมเงิน/โปรไฟล์ใช้ไม่ได้) ; แอดมินไม่โดนแบน
  if (user && !user.isAdmin && user.id != null && await isUserBanned(env, String(user.id))) {
    dbgAuth('session.banned', { sub: String(user.id).slice(-4) });
    return null;
  }
  return user;
}

/* ---------- รายชื่อบัญชีที่ถูกแบน (ตาราง banned_users) — แคชใน isolate 10 วินาที ----------
   ถ้าอ่านฐานข้อมูลไม่ได้ จะใช้รายการเดิมที่แคชไว้ (ไม่ทำให้ลูกค้าทุกคนล็อกอินไม่ได้) */
/* หมายเหตุสำคัญ (แก้บั๊ก "ລະບົບຂັດຂ້ອງຊົ່ວຄາວ" ตอนสั่งซื้อ):
   ห้ามเก็บ Promise ที่กำลัง fetch ไว้ในตัวแปรระดับโมดูลแล้วให้ request อื่นมา await ต่อ —
   Cloudflare Workers ถือว่า I/O ผูกกับ request ที่สร้างมัน ถ้า request อื่นไป await จะ throw
   "Cannot perform I/O on behalf of a different request" ซึ่งหลุดไปเป็น route crashed (500)
   จึงเก็บแค่ "ผลลัพธ์" (Set + เวลา) ไว้แคช ส่วนการ fetch ให้แต่ละ request ทำของตัวเอง */
let BANNED_CACHE = { at: 0, set: new Set() };
async function getBannedSet(env) {
  if (Date.now() - BANNED_CACHE.at < 10000) return BANNED_CACHE.set;
  try {
    const rows = await supabaseSelect(env, 'banned_users', { select: 'user_id', limit: '10000' }, { timeoutMs: 4000 });
    BANNED_CACHE.set = new Set((rows || []).map((r) => String(r.user_id)));
  } catch (err) {
    console.error('getBannedSet failed:', err);
  }
  BANNED_CACHE.at = Date.now();
  return BANNED_CACHE.set;
}
async function isUserBanned(env, userId) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return false;
  return (await getBannedSet(env)).has(String(userId));
}

/* ---------- 4.5) /api/auth/signup + /api/auth/login (ອີເມວ/ລະຫັດຜ່ານ) ----------
   ໜ້າ signup.html / login.html (ຜ່ານ auth.js) ຍິງມາທີ່ path ພວກນີ້ຢູ່ແລ້ວ ແຕ່ເມື່ອກ່ອນ
   Worker ບໍ່ມີ route ພວກນີ້ເລີຍ (ມີແຕ່ Discord OAuth) → request ຕົກໄປໃສ່ env.ASSETS.fetch()
   ເຊິ່ງບໍ່ຮູ້ຈັກ path ນີ້ ແລ້ວຄືນ error ແປກໆ ("The string did not match the expected
   pattern.") ອອກມາແທນ — ນີ້ຄືສາເຫດຕົວຈິງທີ່ສະໝັກ/ລ໋ອກອິນດ້ວຍອີເມວບໍ່ໄດ້
   ຂ້າງລຸ່ມນີ້ໃຊ້ Supabase Auth Admin API ຝັ່ງ server ດ້ວຍ SUPABASE_SERVICE_ROLE_KEY
   (ບໍ່ເຄີຍສົ່ງ key ອອກໄປຫາ browser) ເພື່ອສ້າງ/ກວດຜູ້ໃຊ້ ແລ້ວອອກ session cookie
   ແບບດຽວກັນກັບ Discord login (ເກັບໃນ env.SESSIONS) ເພື່ອໃຫ້ /api/me, wallets,
   topup, orders ໃຊ້ user id ດຽວກັນໄດ້ທັນທີ */

/* ---------- สมัครโดยไม่ใส่อีเมล ----------
   Supabase Auth บังคับให้ทุก user มีอีเมล จึงสร้างอีเมลสำรอง "<username>@noemail.local" ให้บัญชีที่ไม่กรอกอีเมล
   (ไม่ส่งเมลจริง ใช้ email_confirm:true) — ซ่อนจากหน้าเว็บ/แจ้งเตือน ผู้ใช้ล็อกอินด้วยชื่อผู้ใช้แทน */
const PLACEHOLDER_EMAIL_DOMAIN = '@noemail.local';
const isPlaceholderEmail = (e) => String(e || '').toLowerCase().endsWith(PLACEHOLDER_EMAIL_DOMAIN);
const publicEmail = (e) => (isPlaceholderEmail(e) ? null : e || null);

/* หาอีเมล (สำหรับ Supabase Auth) ของชื่อผู้ใช้ — อาจมีหลายบัญชีชื่อเดียวกัน (ข้อมูลเก่า) จึงคืนเป็นลิสต์ */
async function resolveLoginEmails(env, username) {
  const out = [];
  try {
    const rows = await supabaseSelect(env, 'user_profiles', {
      select: 'user_id',
      username: 'ilike.' + username.replace(/([_%\\])/g, '\\$1'),
      limit: '5',
    }, { timeoutMs: 8000 });
    await Promise.all((rows || []).map(async (r) => {
      try {
        const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(r.user_id)}`, {
          headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return; // ไม่ใช่บัญชี Supabase Auth (เช่น Discord/Google) -> ข้าม
        const u = await res.json().catch(() => null);
        if (u && u.email) out.push(String(u.email).toLowerCase());
      } catch { /* ข้าม */ }
    }));
  } catch (err) { console.error('resolveLoginEmails: อ่าน user_profiles ไม่สำเร็จ', err); }
  const synthetic = username.toLowerCase() + PLACEHOLDER_EMAIL_DOMAIN;
  if (!out.includes(synthetic)) out.push(synthetic);
  return [...new Set(out)];
}

async function handlePasswordSignup(request, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'ລະບົບຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Supabase (SUPABASE_SERVICE_ROLE_KEY)' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'ຂໍ້ມູນທີ່ສົ່ງມາບໍ່ຖືກຕ້ອງ' }, 400);
  }

  const username = (body.username || '').trim();
  const realEmail = (body.email || '').trim().toLowerCase(); // ไม่บังคับ — เว้นว่างได้
  const password = body.password || '';

  if (!/^[A-Za-z0-9._-]{3,24}$/.test(username)) return json({ error: 'Username must be 3-24 characters: English letters, numbers, . _ - only' }, 400);
  if (realEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(realEmail) || isPlaceholderEmail(realEmail))) return json({ error: 'ອີເມວບໍ່ຖືກຕ້ອງ' }, 400);
  if (password.length < 6) return json({ error: 'ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 6 ໂຕ' }, 400);
  if (RESERVED_USERNAMES.has(username.toLowerCase())) return json({ error: 'ຊື່ຜູ້ໃຊ້ນີ້ຖືກຈອງໄວ້ ກະລຸນາເລືອກຊື່ອື່ນ' }, 400);

  // ชื่อผู้ใช้ต้องไม่ซ้ำ (ใช้ล็อกอินแทนอีเมล)
  try {
    if (await isUsernameTaken(env, username)) return json({ error: 'ຊື່ຜູ້ໃຊ້ນີ້ມີຄົນໃຊ້ແລ້ວ ກະລຸນາເລືອກຊື່ອື່ນ' }, 400);
  } catch (err) { console.error('handlePasswordSignup: เช็คชื่อซ้ำไม่สำเร็จ', err); }

  const email = realEmail || (username.toLowerCase() + PLACEHOLDER_EMAIL_DOMAIN);

  // ---- ສ້າງຜູ້ໃຊ້ໃໝ່ຜ່ານ Supabase Auth Admin API (ຢືນຢັນອີເມວທັນທີ ບໍ່ຕ້ອງລໍ email link) ----
  let createRes;
  try {
    createRes = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { username },
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    console.error('handlePasswordSignup: เชื่อมต่อ Supabase ไม่ได้', err);
    return json({ error: 'ເຊື່ອມຕໍ່ຖານຂໍ້ມູນບໍ່ໄດ້ຊົ່ວຄາວ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' }, 502);
  }

  const createData = await createRes.json().catch(() => ({}));

  if (!createRes.ok) {
    const msg = (createData && (createData.msg || createData.message || createData.error_description || createData.error)) || '';
    const code = (createData && (createData.error_code || createData.code)) || '';
    console.error('handlePasswordSignup: Supabase admin create user failed', createRes.status, JSON.stringify(createData));

    // อีเมลซ้ำจริงๆ เท่านั้น (เดิมเหมาทุก 422 ว่า "อีเมลซ้ำ" ทำให้ error อื่นถูกบอกผิดๆ)
    if (code === 'email_exists' || /already been registered|already exists/i.test(msg)) {
      return json({ error: realEmail ? 'ອີເມວນີ້ຖືກສະໝັກໄປແລ້ວ' : 'ຊື່ຜູ້ໃຊ້ນີ້ມີຄົນໃຊ້ແລ້ວ ກະລຸນາເລືອກຊື່ອື່ນ' }, 400);
    }
    if (code === 'weak_password' || /password/i.test(msg)) {
      return json({ error: 'ລະຫັດຜ່ານບໍ່ປອດໄພພໍ ກະລຸນາໃຊ້ລະຫັດທີ່ຍາກຂຶ້ນ' }, 400);
    }
    if (code === 'validation_failed' || /valid email|invalid email/i.test(msg)) {
      return json({ error: 'ອີເມວບໍ່ຖືກຕ້ອງ' }, 400);
    }
    // key ผิด/ไม่มีสิทธิ์ (401/403) = ตั้ง SUPABASE_SERVICE_ROLE_KEY ไม่ถูก
    if (createRes.status === 401 || createRes.status === 403) {
      return json({ error: 'ຕັ້ງຄ່າ SUPABASE_SERVICE_ROLE_KEY ບໍ່ຖືກ (ເບິ່ງ wrangler secret)' }, 500);
    }
    return json({ error: 'ສະໝັກສະມາຊິກບໍ່ສຳເລັດ' + (msg ? ': ' + msg : ''), code }, 502);
  }

  const authUser = createData;
  try {
    await supabaseUpsert(env, 'user_profiles', 'user_id', { user_id: String(authUser.id), username, updated_at: new Date().toISOString() });
  } catch (err) { console.error('signup: เขียน user_profiles ไม่สำเร็จ (ไม่กระทบการสมัคร)', err); }
  const sessionId = await createSession(env, {
    id: authUser.id,
    username,
    email,
    avatar: null,
    isAdmin: false,
    discordLinked: false,
    passwordAuth: true, // ບັນຊີນີ້ມີລະຫັດຜ່ານແທ້ (ໃຊ້ບອກ hasPassword ໃນ /api/me ສຳລັບໜ້າໂປຣໄຟລ໌)
    nameChosen: true, // ตั้งชื่อตอนสมัครแล้ว ไม่ต้องโดนบังคับตั้งชื่อ
    createdAt: Date.now(),
  });

  // ---- แจ้งเตือนเข้า Discord: มีสมาชิกใหม่สมัครด้วยอีเมล ----
  await sendDiscordAlert(env, {
    title: '🆕 ສະໝັກສະມາຊິກໃໝ່ (Email)',
    color: 0xe8b34a, // ทอง
    fields: [
      { name: 'ຊື່', value: username || '-', inline: true },
      { name: 'ອີເມວ', value: realEmail || '-', inline: true },
    ],
  });
  await whNotifySignup(env, { username, email: realEmail });

  return jsonWithSession({ ok: true }, sessionId);
}

async function handlePasswordLogin(request, env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'ລະບົບຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Supabase (SUPABASE_SERVICE_ROLE_KEY)' }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'ຂໍ້ມູນທີ່ສົ່ງມາບໍ່ຖືກຕ້ອງ' }, 400);
  }

  // ຮັບ "ຊື່ຜູ້ໃຊ້" (ຫຼື ອີເມວ ສຳລັບບັນຊີເກົ່າ) ໃນຊ່ອງ identifier — ຍັງຮັບ body.email ເພື່ອໃຫ້ client ເກົ່າໃຊ້ໄດ້
  const identifier = String(body.username || body.identifier || body.email || '').trim();
  const password = body.password || '';
  if (!identifier || !password) return json({ error: 'ກະລຸນາໃສ່ຊື່ຜູ້ໃຊ້ ແລະ ລະຫັດຜ່ານ' }, 400);
  const byEmail = identifier.includes('@');
  if (!byEmail && !/^[A-Za-z0-9._-]{3,24}$/.test(identifier)) return json({ error: 'ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ' }, 400);
  const email = identifier.toLowerCase(); // ใช้เป็นคีย์ rate limit

  // ---- ຄວາມປອດໄພ: ຈຳກັດຈຳນວນຄັ້ງທີ່ພະຍາຍາມລ໋ອກອິນຜິດ (ກັນ brute-force ເດົາລະຫັດຜ່ານ) ----
  // ນັບແຍກຕາມອີເມວ (ບໍ່ແມ່ນ IP ເພາະ Worker ນີ້ບໍ່ໄດ້ເກັບ IP ໄວ້ໃນ KV ຢູ່ແລ້ວ) ໃຊ້
  // env.SESSIONS KV ດຽວກັນ (ບໍ່ຕ້ອງເພີ່ມ binding ໃໝ່) key ແຍກ namespace ຄື "loginlimit:"
  // นับแยกตาม อีเมล + IP (เดิมนับตามอีเมลอย่างเดียว -> ใครก็ได้พิมพ์ผิดใส่อีเมลเราจนเจ้าของบัญชีโดนล็อก 15 นาที)
  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
  const limitKey = `loginlimit:${email}:${clientIp}`;
  const limited = await isRateLimited(env, limitKey, 8, 15 * 60);
  if (limited) {
    return json({ error: 'ພະຍາຍາມລ໋ອກອິນຜິດຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 15 ນາທີແລ້ວລອງໃໝ່' }, 429);
  }

  // ---- ກວດລະຫັດຜ່ານຜ່ານ Supabase Auth token endpoint (ຊື່ຜູ້ໃຊ້ -> ຫາອີເມວຂອງບັນຊີກ່ອນ) ----
  let candidates;
  try {
    candidates = byEmail ? [identifier.toLowerCase()] : await resolveLoginEmails(env, identifier);
  } catch (err) {
    console.error('handlePasswordLogin: resolveLoginEmails ล้มเหลว', err);
    return json({ error: 'ລະບົບຖານຂໍ້ມູນຂັດຂ້ອງຊົ່ວຄາວ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' }, 503);
  }

  let tokenRes, tokenData = {};
  for (const candEmail of candidates) {
    try {
      tokenRes = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: env.SUPABASE_SERVICE_ROLE_KEY },
        body: JSON.stringify({ email: candEmail, password }),
        signal: AbortSignal.timeout(10000),
      });
    } catch (err) {
      console.error('handlePasswordLogin: เชื่อมต่อ Supabase ไม่ได้', err);
      return json({ error: 'ເຊື່ອມຕໍ່ຖານຂໍ້ມູນບໍ່ໄດ້ຊົ່ວຄາວ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' }, 502);
    }
    tokenData = await tokenRes.json().catch(() => ({}));
    if (tokenRes.ok) break;
    // key ผิด / Supabase ล่ม -> หยุดทันที ไม่ต้องลองอีเมลถัดไป
    if (tokenRes.status === 401 || tokenRes.status === 403 || tokenRes.status >= 500 || tokenRes.status === 429) break;
  }

  if (!tokenRes.ok) {
    const code = (tokenData && (tokenData.error_code || tokenData.code)) || '';
    const msg = (tokenData && (tokenData.msg || tokenData.message || tokenData.error_description || tokenData.error)) || '';
    console.error('handlePasswordLogin: Supabase token failed', tokenRes.status, code, msg);
    if (tokenRes.status === 401 || tokenRes.status === 403 || /invalid api key|no api key/i.test(msg)) {
      return json({ error: 'ຕັ້ງຄ່າ SUPABASE_SERVICE_ROLE_KEY ບໍ່ຖືກ (ເບິ່ງ wrangler secret)' }, 500);
    }
    if (tokenRes.status >= 500 || tokenRes.status === 429) {
      return json({ error: 'ລະບົບຖານຂໍ້ມູນຂັດຂ້ອງຊົ່ວຄາວ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' }, 503);
    }
    if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) {
      return json({ error: 'ອີເມວນີ້ຍັງບໍ່ໄດ້ຢືນຢັນ' }, 400);
    }
    await bumpRateLimit(env, limitKey, 15 * 60);
    return json({ error: 'ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ' }, 400);
  }

  const authUser = tokenData.user || {};
  const username =
    (authUser.user_metadata && authUser.user_metadata.username) ||
    (authUser.email || '').split('@')[0];

  const sessionId = await createSession(env, {
    id: authUser.id,
    username,
    email: authUser.email || null,
    avatar: null,
    isAdmin: false,
    discordLinked: false,
    passwordAuth: true,
    nameChosen: !!(authUser.user_metadata && authUser.user_metadata.username),
    createdAt: Date.now(),
  });

  // ---- แจ้งเตือนเข้า Discord: มีคนล็อกอินผ่านอีเมล ----
  await sendDiscordAlert(env, {
    title: '🔐 ລ໋ອກອິນສຳເລັດ (Email)',
    color: 0x2ecc71, // เขียว
    fields: [
      { name: 'ຊື່', value: username || '-', inline: true },
      { name: 'ອີເມວ', value: publicEmail(authUser.email) || '-', inline: true },
    ],
  });

  return jsonWithSession({ ok: true }, sessionId);
}

/* ---------- 4.6) POST /api/account/change-password ----------
   ໜ້າໂປຣໄຟລ໌ (profile.js) ຮຽກຈຸດນີ້ — ກ່ອນໜ້ານີ້ route ນີ້ບໍ່ມີຢູ່ຈິງເລີຍ (frontend ຮຽກແລ້ວ
   ໄດ້ 404 ຕະຫຼອດ, ຟີເจอร์ "ปั่นรหัสผ่าน" ไม่เคยทำงานได้จริง — ผู้ใช้ที่รหัสผ่านหลุด/สงสัยว่าโดน
   ขโมย session ไม่มีทางเปลี่ยนรหัสผ่านได้เลย)
   ---- ຂໍ້ຈຳກັດ: ໃຊ້ໄດ້ສະເພາະບັນຊີທີ່ສະໝັກດ້ວຍອີເມວ/ລະຫັດຜ່ານ (passwordAuth: true) ເທົ່ານັ້ນ ----
   ບັນຊີ Discord/Google login ບໍ່ໄດ້ຜູກກັບຜູ້ໃຊ້ Supabase Auth ຈິງເລີຍ (id ທີ່ໃຊ້ຢູ່ໃນລະບົບນີ້
   ຄື Discord snowflake / Google sub, ບໍ່ແມ່ນ Supabase auth uid) ຈຶ່ງບໍ່ມີບັນຊີໃຫ້ "ຕັ້ງລະຫັດຜ່ານ"
   ໃສ່ໄດ້ຈິງດ້ວຍ API ນີ້ — ຖ້າຈະເຮັດຟີเจอร์ນັ້ນຕ້ອງອອກແບບການຜູກບັນຊີ (account linking) ເພີ່ມ
   ຕ່າງຫາກ (ບອກໄດ້ທີ່ແຊັດຖ້າຢາກເຮັດຕໍ່) ຕອນນີ້ຄືນ error ຊັດເຈນແທນທີ່ຈະປ່ອຍ 404 ງ່ຽງໆ
   ---- ຄວາມປອດໄພ: ຕ້ອງ verify currentPassword ຈິງກັບ Supabase ກ່ອນສະເໝີ (ຄືກັນກັບ login ປົກກະຕິ)
   ຫ້າມເຊື່ອ session cookie ຢ່າງດຽວແລ້ວປ່ຽນລະຫັດຜ່ານເລີຍ ເພາະຖ້າ session ຫຼຸດ (ເຊັ່ນ ລືມ log out
   ຄອມສາທາລະນະ) ຄົນອື່ນຈະບໍ່ສາມາດຍຶດບັນຊີຖາວອນໄດ້ດ້ວຍການປ່ຽນລະຫັດຜ່ານທັບໂດຍບໍ່ຮູ້ລະຫັດເກົ່າ */
async function handleChangePassword(request, env) {
  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'ລະບົບຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Supabase (SUPABASE_SERVICE_ROLE_KEY)' }, 500);
  }
  if (!user.passwordAuth || !user.email) {
    return json({ error: 'ບັນຊີນີ້ລ໋ອກອິນດ້ວຍ Discord/Google, ຍັງບໍ່ຮອງຮັບການຕັ້ງລະຫັດຜ່ານ' }, 400);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'ຂໍ້ມູນທີ່ສົ່ງມາບໍ່ຖືກຕ້ອງ' }, 400);
  }

  const currentPassword = body.currentPassword || '';
  const newPassword = body.newPassword || '';
  if (!currentPassword) {
    return json({ error: 'ກະລຸນາໃສ່ລະຫັດຜ່ານປັດຈຸບັນ' }, 400);
  }
  if (newPassword.length < 6) {
    return json({ error: 'ລະຫັດຜ່ານໃໝ່ຕ້ອງມີຢ່າງໜ້ອຍ 6 ໂຕ' }, 400);
  }

  const limited = await isRateLimited(env, `pwchangelimit:${user.id}`, 8, 15 * 60);
  if (limited) {
    return json({ error: 'ພະຍາຍາມຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 15 ນາທີແລ້ວລອງໃໝ່' }, 429);
  }

  // ---- ຂັ້ນທີ 1: verify ວ່າ currentPassword ຖືກຕ້ອງແທ້ (ຍິງ token endpoint ຄືກັນກັບ login) ----
  const verifyRes = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    },
    body: JSON.stringify({ email: user.email, password: currentPassword }),
  });
  if (!verifyRes.ok) {
    await bumpRateLimit(env, `pwchangelimit:${user.id}`, 15 * 60);
    return json({ error: 'ລະຫັດຜ່ານປັດຈຸບັນບໍ່ຖືກຕ້ອງ' }, 400);
  }

  // ---- ຂັ້ນທີ 2: ອັບເດດລະຫັດຜ່ານຈິງດ້ວຍ Supabase Auth Admin API (service_role, ຝັ່ງ Worker ເທົ່ານັ້ນ) ----
  const updateRes = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify({ password: newPassword }),
  });
  if (!updateRes.ok) {
    const errText = await updateRes.text();
    console.error('handleChangePassword: update failed', updateRes.status, errText);
    return json({ error: 'ປ່ຽນລະຫັດຜ່ານບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 502);
  }

  await sendDiscordAlert(env, {
    title: '🔑 ມີການປ່ຽນລະຫັດຜ່ານບັນຊີ',
    color: 0xf39c12,
    fields: [{ name: 'ອີເມວ', value: publicEmail(user.email) || '-', inline: true }],
  });

  return json({ ok: true });
}

/* ---------- helper: rate limit ແບບງ່າຍໆດ້ວຍ KV (ນັບຈຳນວນຄັ້ງພາຍໃນຊ່ວງເວລາ windowSeconds) ----------
   ບໍ່ແມ່ນ atomic ຮ້ອຍເປີເຊັນ (KV read-then-write ມີ race ນ້ອຍໆໄດ້ຖ້າຍິງພ້ອມກັນຫຼາຍຫົວ) ແຕ່ພຽງພໍ
   ສຳລັບກັນ brute-force ທົ່ວໄປ (ບໍ່ໄດ້ອອກແບບມາຮັບການໂຈມຕີລະດັບ botnet ຂະໜາດໃຫຍ່) */
async function isRateLimited(env, key, maxAttempts, windowSeconds) {
  try {
    const raw = await env.SESSIONS.get(key);
    const count = raw ? Number(raw) || 0 : 0;
    return count >= maxAttempts;
  } catch (err) {
    console.error('isRateLimited: อ่าน KV ไม่ได้ (ปล่อยผ่าน ไม่ให้ลูกค้าล็อกอินไม่ได้)', err);
    return false;
  }
}
async function bumpRateLimit(env, key, windowSeconds) {
  try {
    const raw = await env.SESSIONS.get(key);
    const count = raw ? Number(raw) || 0 : 0;
    // KV ต้อง expirationTtl >= 60 วินาที
    await env.SESSIONS.put(key, String(count + 1), { expirationTtl: Math.max(60, windowSeconds) });
  } catch (err) {
    console.error('bumpRateLimit: เขียน KV ไม่ได้ (ข้าม)', err);
  }
}

/* ---------- helper: ສ້າງ session ໃໝ່ (KV + cookie) ໃຊ້ຮ່ວມກັນທັງ Discord ແລະ ອີເມວ/ລະຫັດຜ່ານ ---------- */
async function createSession(env, sessionData) {
  let sessionId = await signSession(env, sessionData);
  if (!sessionId) {
    // ไม่มี secret สำหรับเซ็นชื่อ (ไม่มีทั้ง SESSION_SECRET และ SUPABASE_SERVICE_ROLE_KEY) -> ใช้วิธีเก่า (KV)
    sessionId = crypto.randomUUID();
    await env.SESSIONS.put(sessionId, JSON.stringify(sessionData), {
      expirationTtl: SESSION_TTL_S,
    });
  }
  try { await rememberProfile(env, sessionData); } catch (err) { console.error('rememberProfile failed:', err); }
  return sessionId;
}

/* ---------- session แบบคุกกี้ลงลายเซ็น (stateless) ----------
   เดิมเก็บ session ใน Cloudflare KV ซึ่งทำให้ล็อกอินพังเป็นระยะ:
     1) KV เป็น eventual consistency — ล็อกอินเสร็จแล้วเด้งไปหน้าถัดไป อ่านไม่เจอ (ดูเหมือนล็อกอินไม่สำเร็จ)
     2) KV แพ็กเกจฟรีเขียนได้ 1,000 ครั้ง/วัน — เต็มแล้ว put() error -> ล็อกอินพังทั้งเว็บ
   ตอนนี้ข้อมูล session อยู่ในคุกกี้เลย เซ็นด้วย HMAC-SHA256 (ปลอมไม่ได้) ไม่ต้องใช้ KV
   Secret ใช้ SESSION_SECRET ถ้าตั้งไว้ ไม่งั้นใช้ SUPABASE_SERVICE_ROLE_KEY (มีอยู่แล้ว ไม่ต้องตั้งเพิ่ม) */
// [DEBUG-AUTH] log สั้นๆ ไม่มีข้อมูลลับ (ไม่ log token/อีเมลเต็ม) — ดูด้วย `wrangler tail` ; ลบทิ้งได้เมื่อแก้เสร็จ
function dbgAuth(tag, info) {
  try { console.log('[auth] ' + tag + ' ' + JSON.stringify(info)); } catch { /* ข้าม */ }
}
const SESSION_PREFIX = 'v1.';
const SESSION_TTL_S = 60 * 60 * 24 * 7;
const _enc = new TextEncoder();
const _dec = new TextDecoder();

function b64urlFromBytes(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function bytesFromB64url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
let _sessKeyCache = { secret: null, key: null };
async function getSessionHmacKey(env) {
  const secret = env.SESSION_SECRET || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  if (_sessKeyCache.secret === secret && _sessKeyCache.key) return _sessKeyCache.key;
  const key = await crypto.subtle.importKey(
    'raw', _enc.encode('dekmash-session-v1:' + secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
  );
  _sessKeyCache = { secret, key };
  return key;
}
async function signSession(env, data) {
  const key = await getSessionHmacKey(env);
  if (!key) return null;
  const build = async (d) => {
    const payload = b64urlFromBytes(_enc.encode(JSON.stringify({ u: d, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_S })));
    const sig = b64urlFromBytes(new Uint8Array(await crypto.subtle.sign('HMAC', key, _enc.encode(payload))));
    return SESSION_PREFIX + payload + '.' + sig;
  };
  let token = await build(data);
  // คุกกี้ต้องไม่เกิน ~4KB — ถ้ายาวเกิน ตัดรูปโปรไฟล์ออก (รูปยังดึงจาก KV/โปรไฟล์ได้)
  if (token.length > 3500) token = await build({ ...data, avatar: null });
  return token;
}
async function verifySession(env, token) {
  try {
    const key = await getSessionHmacKey(env);
    if (!key) return null;
    const parts = token.slice(SESSION_PREFIX.length).split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const ok = await crypto.subtle.verify('HMAC', key, bytesFromB64url(sig), _enc.encode(payload));
    if (!ok) return null;
    const obj = JSON.parse(_dec.decode(bytesFromB64url(payload)));
    if (!obj || !obj.u || typeof obj.exp !== 'number' || obj.exp < Math.floor(Date.now() / 1000)) return null;
    return obj.u;
  } catch {
    return null;
  }
}

/* ---------- helper: ตอบ JSON พร้อมแปะ session cookie (ใช้กับ signup/login ด้วยอีเมล) ---------- */
function jsonWithSession(data, sessionId) {
  const res = json(data);
  res.headers.append(
    'Set-Cookie',
    `session=${sessionId}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`
  );
  return res;
}

/* ---------- 5) /api/admin/supabase/* ----------
   Proxy คำขอทั้งหมดจากห้องแอดมินไป Supabase จริง โดยที่เบราว์เซอร์ไม่ถือ key จริงเลย
   - ต้อง login เป็นแอดมิน (session cookie -> isAdmin: true) ยกเว้นกรณีเดียว:
     GET รูปจาก storage bucket ที่ตั้ง public ไว้ (product-images/site-assets/topup-slips)
     ซึ่งเดิมก็เปิดให้ใครก็อ่านได้อยู่แล้วโดยไม่ต้องมี key ใดๆ (bucket public = true)
     ถ้าไม่เว้นกรณีนี้ รูปสินค้าจะโหลดไม่ขึ้นตอนแสดงในหน้าร้านจริง (ลูกค้าไม่ได้ login แอดมิน) */
async function handleSupabaseProxy(request, env, url) {
  const targetPath = url.pathname.slice(SUPABASE_PROXY_PREFIX.length) || '/';
  const isPublicStorageRead =
    request.method === 'GET' && targetPath.startsWith('/storage/v1/object/public/');

  if (!isPublicStorageRead) {
    const user = await getSessionUser(request, env);
    if (!user || !user.isAdmin) {
      return json({ error: 'ບໍ່ມີສິດເຂົ້າເຖິງ — ຕ້ອງລ໋ອກອິນເປັນແອດມິນກ່ອນ' }, 403);
    }
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(
      { error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (ເບິ່ງ wrangler.toml + wrangler secret)' },
      500
    );
  }

  // header ที่ไม่ควร forward ไปตรงๆ: host เดิม, cookie ของเว็บเรา (ไม่เกี่ยวกับ Supabase),
  // และ apikey/authorization ที่เบราว์เซอร์ส่งมา (จะถูกใส่ค่าจริงทับด้านล่างเสมอ)
  // + header ที่บอกว่าเป็น "เบราว์เซอร์" (origin/referer/user-agent/sec-*): Supabase จะปฏิเสธ secret key
  //   ด้วย error "Forbidden use of secret API key in browser" ถ้าเห็น header พวกนี้ — Worker เป็นฝั่งเซิร์ฟเวอร์ ต้องไม่ส่งต่อ
  const skipHeaders = new Set(['host', 'cookie', 'apikey', 'authorization', 'content-length', 'origin', 'referer', 'user-agent']);
  const headers = new Headers();
  for (const [key, value] of request.headers) {
    const k = key.toLowerCase();
    if (!skipHeaders.has(k) && !k.startsWith('sec-') && !k.startsWith('cf-') && !k.startsWith('x-forwarded-')) headers.set(key, value);
  }
  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY);
  headers.set('authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);

  const targetUrl = env.SUPABASE_URL.replace(/\/$/, '') + targetPath + url.search;
  const hasBody = !['GET', 'HEAD'].includes(request.method);

  // ---- แคชรูป public (สินค้า/แบนเนอร์/QR) ที่ขอบ Cloudflare: ลด egress ของ Supabase ----
  // ชื่อไฟล์มี timestamp+random เสมอ (อัปโหลดใหม่ = URL ใหม่) จึงแคชนานได้อย่างปลอดภัย
  // ไม่แคชสลิป (topup-slips) เพราะถูกลบทิ้งหลังใช้งาน
  const cacheable = isPublicStorageRead && !targetPath.startsWith('/storage/v1/object/public/topup-slips/');
  const edgeCache = cacheable && typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(url.origin + url.pathname + url.search, { method: 'GET' });
  if (edgeCache) {
    try {
      const hit = await edgeCache.match(cacheKey);
      if (hit) return hit;
    } catch { /* ข้าม แล้วไปดึงจริง */ }
  }

  const upstream = await fetch(targetUrl, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    duplex: hasBody ? 'half' : undefined,
  });

  const respHeaders = new Headers(upstream.headers);
  respHeaders.delete('set-cookie'); // กันไม่ให้ response จาก Supabase ไปยุ่งกับ cookie ของเว็บเรา

  if (edgeCache && upstream.status === 200) {
    respHeaders.set('Cache-Control', 'public, max-age=31536000, immutable');
    const out = new Response(upstream.body, { status: 200, headers: respHeaders });
    try { await edgeCache.put(cacheKey, out.clone()); } catch { /* ข้าม */ }
    return out;
  }

  return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
}

/* ---------- GET /api/public/music ----------
   เพลงพื้นหลัง: ส่งเฉพาะเพลงที่แอดมินไม่ได้ซ่อน (music_tracks.visible) เรียงตาม sort_order
   + ค่าตั้งค่า (music_settings.cfg) — อ่านด้วย service_role ฝั่ง Worker, public (GET อย่างเดียว) */
async function handlePublicMusic(request, env) {
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ settings: { enabled: false }, tracks: [] });
  try {
    const [s, t] = await Promise.all([
      sbRaw(env, 'GET', 'music_settings?id=eq.1&select=cfg&limit=1'),
      sbRaw(env, 'GET', 'music_tracks?visible=eq.true&select=id,vid,title,artist,start_sec,end_sec,dur&order=sort_order.asc,id.asc&limit=200'),
    ]);
    const cfg = s.ok && Array.isArray(s.data) && s.data[0] && s.data[0].cfg && typeof s.data[0].cfg === 'object' ? s.data[0].cfg : {};
    const tracks = t.ok && Array.isArray(t.data) ? t.data.filter((r) => /^[\w-]{11}$/.test(String(r.vid))) : [];
    return json({ settings: cfg, tracks });
  } catch (err) {
    console.error('handlePublicMusic failed', err);
    return json({ settings: { enabled: false }, tracks: [] }, 502);
  }
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json',
      // ห้าม browser/Cloudflare cache คำตอบ API ทุกเส้นทาง — ข้อมูลร้าน (สินค้า/สต็อก/
      // สถานะล็อกอิน) ต้องสดใหม่จริงทุกครั้งที่หน้าเว็บเรียก ไม่งั้นข้อมูลเก่าจะค้าง
      // อยู่ใน cache แล้วโผล่มาแวบหนึ่งตอนโหลดหน้าเว็บใหม่ก่อนจะถูกแทนที่
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}

/* ---------- helper: ສົ່ງແຈ້ງເຕືອນເຂົ້າ Discord (webhook) ----------
   ใช้แจ้งเตือนแอดมินในช่อง Discord ทุกครั้งที่มีคน "ล็อกอิน" (ทั้ง Discord OAuth และ
   อีเมล/รหัสผ่าน) หรือ "เติมเงิน" (ส่งสลิปเข้ามารออนุมัติ)
   ต้องตั้งค่า secret ก่อนใช้งาน (รันครั้งเดียว):
     wrangler secret put DISCORD_WEBHOOK_URL
   เอา URL มาจาก: ตั้งค่าช่อง Discord > Integrations > Webhooks > New Webhook > Copy
   Webhook URL
   ถ้ายังไม่ได้ตั้งค่า (env.DISCORD_WEBHOOK_URL ว่าง) ฟังก์ชันนี้จะข้ามเงียบๆ โดยไม่ทำให้
   ระบบล็อกอิน/เติมเงินพังไปด้วย (แจ้งเตือนคือ best-effort เสริม ไม่ใช่ core flow) */
async function sendDiscordAlert(env, { title, description, color, fields }) {
  if (!env.DISCORD_WEBHOOK_URL) {
    // ไม่ตั้งค่า = ไม่เตือน — log ไว้ให้เห็นใน Cloudflare > Workers > Logs ว่าทำไมเงียบ
    console.warn('sendDiscordAlert: DISCORD_WEBHOOK_URL ยังไม่ได้ตั้งค่า (wrangler secret put DISCORD_WEBHOOK_URL)');
    return;
  }

  const embed = {
    title,
    description: description || undefined,
    color: color || 0xff0001, // แดงโทนร้าน (Dekmash) เป็นค่าเริ่มต้น
    fields: fields || [],
    timestamp: new Date().toISOString(),
  };

  try {
    const res = await fetch(env.DISCORD_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed] }),
      signal: AbortSignal.timeout(6000),
    });
    // Discord ตอบ 204 เมื่อสำเร็จ — ถ้า webhook ถูกลบ/ผิด (404/401) หรือโดน rate limit (429) ต้อง log
    if (!res.ok) {
      console.error('sendDiscordAlert: Discord ตอบกลับ', res.status, await res.text());
    }
  } catch (err) {
    // อย่าให้การแจ้งเตือนล้มเหลวไปทำให้ login/topup ของลูกค้าพังตาม — log ไว้เฉยๆ
    console.error('sendDiscordAlert failed:', err);
  }
}

/* ---------- helper: ນັບຈຳນວນສະມາຊິກທີ່ສະໝັກຈິງ (ຜູ້ໃຊ້ງານ) ----------
   ໃຊ້ Supabase Auth Admin API (GET /auth/v1/admin/users) ນັບຈຳນວນບັນຊີທັງໝົດ —
   ນີ້ນັບສະເພາະບັນຊີທີ່ຖືກສ້າງຜ່ານ /api/auth/signup (ອີເມວ/ລະຫັດຜ່ານ) ຫຼື ຜ່ານ
   ຫນ້າແອດມິນ ເນື່ອງຈາກລະບົບ Google/Discord login ຂອງເວັບນີ້ບໍ່ໄດ້ບັນທຶກຜູ້ໃຊ້ລົງຖານ
   ຂໍ້ມູນຖາວອນ (ໃຊ້ແຕ່ session ຊົ່ວຄາວໃນ KV ອາຍຸ 7 ວັນ) — ຖ້າຢາກໃຫ້ນັບຄົນທີ່ login
   ຜ່ານ Google/Discord ດ້ວຍ ຕ້ອງເພີ່ມການບັນທຶກລົງຕາຕະລາງແຍກຕ່າງຫາກ (ບອກໄດ້ທີ່ແຊັດ)
   per_page=1000: ພຽງພໍສຳລັບຮ້ານຂະໜາດນ້ອຍ-ກາງ, ຖ້າສະມາຊິກເກີນ 1000 ຄົນຄ່ອຍປັບເປັນ
   ແບບແບ່ງໜ້າ (pagination) ຕໍ່ໄປ */
async function getRegisteredUserCount(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return 0;
  try {
    const res = await fetch(
      `${env.SUPABASE_URL}/auth/v1/admin/users?per_page=1000`,
      {
        headers: {
          apikey: env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      }
    );
    if (!res.ok) {
      console.error('getRegisteredUserCount failed:', await res.text());
      return 0;
    }
    const data = await res.json();
    const users = Array.isArray(data) ? data : (data.users || []);
    return users.length;
  } catch (err) {
    console.error('getRegisteredUserCount error:', err);
    return 0;
  }
}

/* ---------- helper: ນັບຈຳນວນອໍເດີທີ່ຂາຍສຳເລັດແລ້ວ (ຂາຍແລ້ວ) ----------
   ໃຊ້ Supabase "count=exact" ຜ່ານ header Prefer + Range ແທນການດຶງແຖວທັງໝົດມາ .length
   (ຖ້າອໍເດີເກີນ 1000 ແຖວ ຈະນັບຜິດຖ້າໃຊ້ວິທີເກົ່າ) ນັບສະເພາະ status = completed ເພື່ອໃຫ້
   ຕົງກັບ "ຂາຍແລ້ວ" ຈິງ (ບໍ່ນັບອໍເດີທີ່ຍົກເລີກ/ຄ້າງຈ່າຍ) */
async function getSoldCount(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return 0;
  try {
    const url = new URL(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/orders`);
    url.searchParams.set('select', 'id');
    url.searchParams.set('status', 'eq.completed');
    const res = await fetch(url.toString(), {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Prefer: 'count=exact',
        Range: '0-0',
      },
    });
    if (!res.ok && res.status !== 206) {
      console.error('getSoldCount failed:', await res.text());
      return 0;
    }
    const range = res.headers.get('content-range'); // ຮູບແບບ "0-0/135"
    const total = range ? Number(range.split('/')[1]) : NaN;
    return Number.isFinite(total) ? total : 0;
  } catch (err) {
    console.error('getSoldCount error:', err);
    return 0;
  }
}

/* ---------- 5b) ຈຳນວນ "ຂາຍແລ້ວ" ຂອງແຕ່ລະສິນຄ້າ (ໃຊ້ໂຊວ໌ປ້າຍ "ຂາຍແລ້ວ X ອັນ" ໃນ category.js)
   ນັບຈາກ orders ທີ່ status = completed, ຈັດກຸ່ມຕາມ product_name (orders ບໍ່ມີ product_id ໂດຍກົງ
   ຈຶ່ງອີງຊື່ສິນຄ້າ ຄືກັນກັບ handlePublicRecentPurchases ດ້ານລຸ່ມ) ຄືນເປັນ Map<product_name, count> */
async function getSoldCountsByProductName(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return new Map();
  try {
    // Supabase/PostgREST คืนสูงสุด 1000 แถวต่อคำขอ (max-rows) — ถ้าไม่แบ่งหน้า ออเดอร์ที่เกิน 1000
    // จะไม่ถูกนับ ทำให้ "ขายแล้ว X อัน" ของแต่ละสินค้าต่ำกว่าความจริง (ขณะที่ยอดรวมใช้ count=exact ถูกต้อง)
    // จึงดึงทีละ 1000 แถว เรียงตาม id ให้ลำดับคงที่ แล้วนับต่อจนหมด
    const PAGE = 1000;
    const counts = new Map();
    for (let offset = 0; offset < 200000; offset += PAGE) {
      const rows = await supabaseSelect(env, 'orders', {
        select: 'product_id,product_name',
        status: 'eq.completed',
        order: 'id.asc',
        limit: String(PAGE),
        offset: String(offset),
      });
      (rows || []).forEach((row) => {
        // นับตาม product_id (ไม่ใช่ชื่อ) — ถ้าเปลี่ยนชื่อสินค้าในภายหลัง ออเดอร์เก่าที่เก็บชื่อเดิมไว้จะไม่หลุดไปจากยอด
        // ออเดอร์ที่ไม่มี product_id (สินค้าถูกลบ) ใช้ชื่อเป็นคีย์สำรอง
        const key = row.product_id || (row.product_name ? `name:${row.product_name}` : null);
        if (!key) return;
        counts.set(key, (counts.get(key) || 0) + 1);
      });
      if (!rows || rows.length < PAGE) break;
    }
    return counts;
  } catch (err) {
    console.error('getSoldCountsByProductName error:', err);
    return new Map();
  }
}

/* ---------- helper: โปรโมชั่นที่กำลังใช้งานอยู่ (ตาราง promotions / promotion_items) ----------
   คืน { list: [{id,title,mode,percent,applyAll,startsAt,endsAt,productCount}], byProduct: Map(productId -> [{id,mode,percent,amount,endsAt}]) }
   ถ้ายังไม่ได้รัน migration (ไม่มีตาราง) หรือ query พัง -> คืนค่าว่าง ไม่ให้หน้าร้านพังไปด้วย */
async function getActivePromotions(env) {
  const empty = { list: [], byProduct: new Map() };
  try {
    const nowIso = new Date().toISOString();
    const promos = await supabaseSelect(env, 'promotions', {
      select: 'id,title,mode,percent,apply_all,starts_at,ends_at',
      active: 'eq.true',
      starts_at: `lte.${nowIso}`,
      ends_at: `gt.${nowIso}`,
      order: 'ends_at.asc',
    });
    if (!promos || !promos.length) return empty;
    const items = await supabaseSelect(env, 'promotion_items', {
      select: 'promotion_id,product_id,duration_id,amount',
      promotion_id: `in.(${promos.map((p) => p.id).join(',')})`,
      limit: '5000',
    });
    const itemsByPromo = new Map();
    (items || []).forEach((it) => {
      if (!itemsByPromo.has(it.promotion_id)) itemsByPromo.set(it.promotion_id, []);
      itemsByPromo.get(it.promotion_id).push(it);
    });
    const byProduct = new Map();
    const push = (pid, v) => { if (!byProduct.has(pid)) byProduct.set(pid, []); byProduct.get(pid).push(v); };
    const list = promos.map((pr) => {
      const its = itemsByPromo.get(pr.id) || [];
      const base = { id: pr.id, mode: pr.mode, percent: pr.percent == null ? null : Number(pr.percent), endsAt: pr.ends_at };
      its.forEach((it) => push(it.product_id, { ...base, amount: it.amount == null ? null : Number(it.amount), durationId: it.duration_id || null }));
      return {
        id: pr.id, title: pr.title, mode: pr.mode,
        percent: base.percent, applyAll: !!pr.apply_all,
        startsAt: pr.starts_at, endsAt: pr.ends_at,
        productIds: its.map((it) => it.product_id),
        // โปรแบบ "% ทุกสินค้า" ไม่มีแถวใน promotion_items — ฝั่งหน้าร้านจะถือว่าครอบคลุมทั้งร้าน
      };
    });
    // โปรแบบ % ทุกสินค้า: ต้องใส่ให้ทุกสินค้าด้วย (ทำที่จุดเรียกใช้ เพราะต้องรู้รายการสินค้าทั้งหมด)
    list.forEach((pr) => {
      if (pr.mode === 'percent' && pr.applyAll) {
        byProduct.set('*', (byProduct.get('*') || []).concat([{ id: pr.id, mode: 'percent', percent: pr.percent, amount: null, endsAt: pr.endsAt }]));
      }
    });
    return { list, byProduct };
  } catch (err) {
    console.error('getActivePromotions skipped:', err);
    return empty;
  }
}

/* ---------- 6) /api/public/storefront ----------
   ดึงหมวดหมู่ (category_1..4 name/image จาก site_settings) + สินค้า (products ที่ไม่ถูก
   archived) + สต็อกจริงของแต่ละชิ้น (ผ่าน RPC product_stock / product_duration_stock —
   ตัวเลขคงเหลือเท่านั้น ไม่ใช่รหัสสินค้าจริง) แล้วคืนเป็น JSON ก้อนเดียวให้ทั้ง index.html
   และ category.html ใช้งาน (category.html กรองด้วย ?cat=1..4 เอาเองฝั่ง client จาก
   products[].category ที่ตรงกับ categories[].name) */
async function handlePublicStorefront(request, env, opts) {
  if (request.method !== 'GET') {
    return json({ error: 'Method not allowed' }, 405);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(
      { error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (ເບິ່ງ wrangler.toml + wrangler secret)' },
      500
    );
  }

  const CATEGORY_SLOT_COUNT = 4; // index.html มี 4 การ์ดหมวดหมู่บนหน้าแรกเสมอ

  try {
    const siteSettingsColumns = [
      'store_name', 'tagline', 'announcement_text', 'hero_image', 'logo_url', 'discord_card_style',
      'stats_fake_enabled', 'stats_fake_users', 'stats_fake_products', 'stats_fake_stock', 'stats_fake_sold',
      'qr_label', 'qr_label_2', 'qr_url', 'qr_url_2',
      'qr_label_3', 'qr_url_3', 'qr_label_4', 'qr_url_4',
      ...[1, 2, 3, 4].flatMap((n) => [`qr_sub_${n}`, `qr_badge_${n}`, `qr_icon_${n}`, `qr_auto_${n}`]),
      'social_facebook', 'social_discord', 'social_line', 'social_telegram', 'social_whatsapp',
      'promo_popup_enabled', 'promo_popup_image',
      ...Array.from({ length: CATEGORY_SLOT_COUNT }, (_, i) => `category_${i + 1}_name`),
      ...Array.from({ length: CATEGORY_SLOT_COUNT }, (_, i) => `category_${i + 1}_image`),
      ...Array.from({ length: CATEGORY_SLOT_COUNT }, (_, i) => `category_${i + 1}_title`),
      ...Array.from({ length: CATEGORY_SLOT_COUNT }, (_, i) => `category_${i + 1}_desc`),
      ...Array.from({ length: CATEGORY_SLOT_COUNT }, (_, i) => `category_${i + 1}_tag`),
      ...Array.from({ length: CATEGORY_SLOT_COUNT }, (_, i) => `category_${i + 1}_enabled`),
    ];

    const [settingsRows, products, durations, userCount, totalSold, soldCountsByName, promoData, speedRes, whyStyleRes, hdrRes] = await Promise.all([
      supabaseSelect(env, 'site_settings', {
        select: siteSettingsColumns.join(','),
        id: 'eq.1',
        limit: '1',
      }),
      // archived เป็น null ได้ (แถวเก่าก่อนมีคอลัมน์นี้) จึงต้องรวม is.null ด้วย ไม่ใช่แค่ eq.false
      supabaseSelect(env, 'products', {
        select: 'id,name,category,price,reseller_price,reseller_price_2,image_url,duration_enabled,paused,paused_note,description,featured,created_at',
        or: '(archived.is.null,archived.eq.false)',
        order: 'created_at.desc',
      }),
      supabaseSelect(env, 'product_durations', {
        select: 'id,product_id,label,price,reseller_price,reseller_price_2,sort_order',
        order: 'sort_order.asc',
      }),
      getRegisteredUserCount(env),
      getSoldCount(env),
      // opts.raw = หน้าแอดมินขอแค่ 4 ตัวเลขสถิติ -> ข้าม 2 อย่างนี้ (ไล่นับออเดอร์ทีละ 1000 แถว + โปรโมชั่น) ซึ่งช้ามาก
      (opts && opts.raw) ? Promise.resolve(new Map()) : getSoldCountsByProductName(env),
      (opts && opts.raw) ? Promise.resolve({ list: [], byProduct: new Map() }) : getActivePromotions(env),
      // ความเร็วแถบประกาศ (คอลัมน์ announcement_speed) — แยกดึงแบบไม่ throw: ถ้ายังไม่ได้เพิ่มคอลัมน์ใน Supabase หน้าร้านต้องไม่พัง
      (opts && opts.raw) ? Promise.resolve(null) : sbRaw(env, 'GET', 'site_settings?id=eq.1&select=announcement_speed,announcement_enabled,discord_card_bottom,why_content,recent_speed&limit=1').catch(() => null),
      (opts && opts.raw) ? Promise.resolve(null) : sbRaw(env, 'GET', 'site_settings?id=eq.1&select=why_card_style&limit=1').catch(() => null),
      (opts && opts.raw) ? Promise.resolve(null) : sbRaw(env, 'GET', 'site_settings?id=eq.1&select=header_cfg&limit=1').catch(() => null),
    ]);

    const settings = settingsRows[0] || {};

    // ດຶງສະຕັອກຈິງ (ຕົວເລກເທົ່ານັ້ນ) ຂອງທຸກສິນຄ້າ/ທຸກໄລຍະເວລາ ດ້ວຍ RPC ລວມ 2 ຄັ້ງເທົ່ານັ້ນ
    // (ເມື່ອກ່ອນຍິງ RPC ແຍກທີລະສິນຄ້າ/ທີລະໄລຍະເວລາ ເຮັດໃຫ້ຮ້ານທີ່ມີສິນຄ້າຫຼາຍໆຊົນເພດານ
    // "Too many subrequests" ຂອງ Cloudflare Workers ແຜນ Free (50 ຄັ້ງ/1 request) —
    // ດຽວນີ້ໃຫ້ Postgres ເປັນຄົນວົນ loop ເອງຝັ່ງ server ຜ່ານ get_bulk_product_stock /
    // get_bulk_duration_stock (ຕ້ອງສ້າງໄວ້ໃນ Supabase ກ່ອນ — ເບິ່ງ bulk_stock_functions.sql)
    const productIds = (products || []).map((p) => p.id);
    const durationIds = (durations || []).map((d) => d.id);

    const [bulkProductStock, bulkDurationStock] = await Promise.all([
      productIds.length ? supabaseRpc(env, 'get_bulk_product_stock', { product_ids: productIds }) : [],
      durationIds.length ? supabaseRpc(env, 'get_bulk_duration_stock', { duration_ids: durationIds }) : [],
    ]);

    const productStockMap = new Map((bulkProductStock || []).map((r) => [r.product_id, r.stock ?? 0]));
    const durationStockMap = new Map((bulkDurationStock || []).map((r) => [r.duration_id, r.stock ?? 0]));

    const productsWithStock = (products || []).map((p) => {
      const ownDurations = (durations || []).filter((d) => d.product_id === p.id).sort((a, b) => durationToHours(a.label) - durationToHours(b.label));
      const durationsWithStock = ownDurations.map((d) => ({
        id: d.id,
        label: d.label,
        price: d.price,
        resellerPrice: d.reseller_price,
        resellerPrice2: d.reseller_price_2,
        stock: durationStockMap.get(d.id) ?? 0,
      }));

      return {
        id: p.id,
        name: p.name,
        category: p.category,
        price: p.price,
        resellerPrice: p.reseller_price,
        resellerPrice2: p.reseller_price_2,
        image_url: p.image_url,
        duration_enabled: !!p.duration_enabled,
        paused: !!p.paused,
        paused_note: p.paused_note || null,
        description: p.description || null,
        featured: !!p.featured,
        stock: productStockMap.get(p.id) ?? 0,
        durations: durationsWithStock,
        soldCount: soldCountsByName.get(p.id) || soldCountsByName.get(`name:${p.name}`) || 0,
        // โปรโมชั่นที่ใช้กับสินค้านี้ ณ ตอนนี้ (หน้าร้านคิดราคาโปรจากนี้ — ราคาที่หักจริงคิดใน SQL get_effective_price)
        promos: (promoData.byProduct.get(p.id) || []).concat(promoData.byProduct.get('*') || []),
      };
    });

    // category_{i}_enabled ຄ່າເລີ່ມຕົ້ນ = ເປີດ (true) ຖ້າແອດມິນຍັງບໍ່ເຄີຍປິດ/ຄອລັມຍັງເປັນ null
    // (ແຖວເກົ່າກ່ອນມີຄອລັມນີ້) — ຕ້ອງເປັນ false ຢ່າງຈະແຈ້ງເທົ່ານັ້ນຈຶ່ງຈະຖືວ່າ "ປິດ"
    const allCategories = Array.from({ length: CATEGORY_SLOT_COUNT }, (_, i) => {
      const idx = i + 1;
      return {
        index: idx,
        name: (settings[`category_${idx}_name`] || `ໝວດໝູ່ ${idx}`).trim(),
        image: settings[`category_${idx}_image`] || null,
        title: (settings[`category_${idx}_title`] || '').trim() || null,
        desc: (settings[`category_${idx}_desc`] || '').trim() || null,
        tag: (settings[`category_${idx}_tag`] || '').trim() || null,
        enabled: settings[`category_${idx}_enabled`] !== false,
      };
    });

    // ໝວດໝູ່ທີ່ຖືກປິດ -> ບໍ່ສົ່ງກັບໄປໃນ categories[] (ບໍ່ໂຊວ໌ກາຕູນຢູ່ໜ້າຫຼັກ/category.html)
    // ແລະ ສິນຄ້າທີ່ຢູ່ໃນໝວດນັ້ນກໍ່ຖືກຕັດອອກຈາກ products[] ນຳ (ບໍ່ໂຊວ໌ໃສ່ບ່ອນໃດເລີຍ ລວມທັງ
    // ການເປີດ product.html?pid= ຊື່ໆ ເພາະ product.js ຄົ້ນຫາຈາກ products[] ດຽວກັນນີ້)
    const categories = allCategories.filter((c) => c.enabled);
    const disabledCategoryNames = new Set(
      allCategories.filter((c) => !c.enabled).map((c) => c.name)
    );
    const visibleProductsWithStock = disabledCategoryNames.size
      ? productsWithStock.filter((p) => {
          // สินค้าหลายหมวด ("A|B"): ซ่อนก็ต่อเมื่อทุกหมวดของสินค้าถูกปิด
          const cs = String(p.category || '').split('|').map((c) => c.trim()).filter(Boolean);
          if (!cs.length) return true;
          return cs.some((c) => !disabledCategoryNames.has(c));
        })
      : productsWithStock;

    // ຄັງ/ຈຳນວນສິນຄ້າທີ່ໂຊວ໌ໃນສະຖິຕິໜ້າຮ້ານ ຄິດສະເພາະສິນຄ້າທີ່ຍັງເບິ່ງເຫັນໄດ້ (ຕັດສິນຄ້າ
    // ໃນໝວດທີ່ຖືກປິດອອກ) ໃຫ້ຕົງກັບສິ່ງທີ່ລູກຄ້າເຫັນຈິງໆ
    const totalStock = visibleProductsWithStock.reduce((sum, p) => {
      const pStock = p.duration_enabled
        ? p.durations.reduce((s, d) => s + (d.stock || 0), 0)
        : (p.stock || 0);
      return sum + pStock;
    }, 0);

    return json({
      store: {
        name: settings.store_name || null,
        tagline: settings.tagline || null,
        // สวิตช์ปิดแถบประกาศ (announcement_enabled=false) -> ไม่ส่งข้อความ = หน้าแรกซ่อนแถบ (ข้อความที่พิมพ์ไว้ยังไม่หาย)
        announcement: (speedRes && speedRes.ok && Array.isArray(speedRes.data) && speedRes.data[0] && speedRes.data[0].announcement_enabled === false) ? null : (settings.announcement_text || null),
        announcementSpeed: (speedRes && speedRes.ok && Array.isArray(speedRes.data) && speedRes.data[0] && Number(speedRes.data[0].announcement_speed)) || null,
        heroImage: settings.hero_image || null,
        logoUrl: settings.logo_url || null,
        discordStyle: ['a', 'b'].includes(settings.discord_card_style) ? settings.discord_card_style : 'classic',
        // สวิตช์ "ย้ายการ์ด Discord ไปท้ายเว็บ" (คอลัมน์ discord_card_bottom — ดึงแบบไม่ throw)
        whyContent: (speedRes && speedRes.ok && Array.isArray(speedRes.data) && speedRes.data[0] && speedRes.data[0].why_content && typeof speedRes.data[0].why_content === 'object') ? speedRes.data[0].why_content : null,
        whyStyle: (whyStyleRes && whyStyleRes.ok && Array.isArray(whyStyleRes.data) && whyStyleRes.data[0] && whyStyleRes.data[0].why_card_style === 'b') ? 'b' : 'classic',
        headerCfg: (hdrRes && hdrRes.ok && Array.isArray(hdrRes.data) && hdrRes.data[0] && hdrRes.data[0].header_cfg && typeof hdrRes.data[0].header_cfg === 'object') ? hdrRes.data[0].header_cfg : null,
        recentSpeed: (speedRes && speedRes.ok && Array.isArray(speedRes.data) && speedRes.data[0] && Number(speedRes.data[0].recent_speed)) || null,
        discordBottom: !!(speedRes && speedRes.ok && Array.isArray(speedRes.data) && speedRes.data[0] && speedRes.data[0].discord_card_bottom === true),
        qrLabel1: settings.qr_label || null,
        qrLabel2: settings.qr_label_2 || null,
        qrUrl1: settings.qr_url || null,
        qrUrl2: settings.qr_url_2 || null,
        qrLabel3: settings.qr_label_3 || null,
        qrUrl3: settings.qr_url_3 || null,
        qrLabel4: settings.qr_label_4 || null,
        qrUrl4: settings.qr_url_4 || null,
        qrSub1: settings.qr_sub_1 || null, qrSub2: settings.qr_sub_2 || null, qrSub3: settings.qr_sub_3 || null, qrSub4: settings.qr_sub_4 || null,
        qrBadge1: settings.qr_badge_1 || null, qrBadge2: settings.qr_badge_2 || null, qrBadge3: settings.qr_badge_3 || null, qrBadge4: settings.qr_badge_4 || null,
        qrAuto1: settings.qr_auto_1 === true, qrAuto2: settings.qr_auto_2 === true, qrAuto3: settings.qr_auto_3 === true, qrAuto4: settings.qr_auto_4 === true,
        qrIcon1: settings.qr_icon_1 || null, qrIcon2: settings.qr_icon_2 || null, qrIcon3: settings.qr_icon_3 || null, qrIcon4: settings.qr_icon_4 || null,
        social: {
          facebook: settings.social_facebook || null,
          discord: settings.social_discord || null,
          line: settings.social_line || null,
          telegram: settings.social_telegram || null,
          whatsapp: settings.social_whatsapp || null,
        },
        promoPopup: {
          enabled: !!settings.promo_popup_enabled,
          image: settings.promo_popup_image || null,
        },
      },
      categories,
      promotions: promoData.list,
      // สวิตช์ "ตัวเลขจำลอง" (ตั้งค่าเว็บไซต์): เปิด = ใช้เลขที่แอดมินตั้ง / ปิด = ตัวเลขจริง (opts.raw = หน้าแอดมินขอเลขจริงเสมอ)
      stats: (settings.stats_fake_enabled === true && !(opts && opts.raw)) ? {
        productCount: Number(settings.stats_fake_products) || 0,
        totalStock: Number(settings.stats_fake_stock) || 0,
        userCount: Number(settings.stats_fake_users) || 0,
        totalSold: Number(settings.stats_fake_sold) || 0,
      } : {
        productCount: visibleProductsWithStock.length,
        totalStock,
        userCount,
        totalSold,
      },
      products: visibleProductsWithStock,
    });
  } catch (err) {
    console.error('handlePublicStorefront failed:', err);
    return json({ error: 'ດຶງຂໍ້ມູນຮ້ານບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 502);
  }
}

/* ---------- 6b) GET /api/public/recent-purchases ----------
   ໜ້າແຮກ (index.html -> recent-purchases.js) ໃຊ້ຈຸດນີ້ ເພື່ອໂຊວ໌ແຖບ "ສິນຄ້າທີ່ຊື້ລ່າສຸດ"
   ດຶງແຖວລ່າສຸດຈິງຈາກຕາຕະລາງ orders (ຮຽງ created_at desc) ຈາກນັ້ນ:
     - ຊື່ຮູບສິນຄ້າ: orders ບໍ່ມີຄອລັມ image_url ຂອງມັນເອງ, ຈຶ່ງ join ກັບ products ດ້ວຍ
       product_name (ຄອລັມນີ້ orders ມີແທ້ ເບິ່ງ handleOrdersHistory) ເອົາ image_url ມາໃສ່
       — ຖ້າສິນຄ້ານັ້ນຖືກລຶບ/ປ່ຽນຊື່ໄປແລ້ວ ຈະບໍ່ມີຮູບ (null, ຝັ່ງ frontend ຈະໂຊວ໌ໄອຄອນແທນ)
     - ຊື່ຜູ້ຊື້: ບໍ່ມີຕາຕະລາງ users/profiles ໃນລະບົບນີ້ (ເບິ່ງ getSessionUser -> ມາຈາກ Discord
       ຕອນ login, ບໍ່ໄດ້ບັນທຶກລົງ Supabase) ມີແຕ່ orders.user_email ເທົ່ານັ້ນທີ່ພໍໃຊ້ໄດ້ —
       ຈຶ່ງເອົາ local-part ຂອງອີເມວ (ກ່ອນ @) ມາປິດບັງບາງສ່ວນ (3 ໂຕທຳອິດ + ***) ກ່ອນສົ່ງອອກ
       ໄປ browser (ບໍ່ສົ່ງອີເມວເຕັມອອກໄປເດັດຂາດ, ນີ້ເປັນ public endpoint ບໍ່ຕ້ອງ login ອ່ານໄດ້)
   ເປັນ public/GET ອย่างเดียว (ไม่ต้อง login) เพราะเป็นข้อมูลโชว์หน้าร้านทั่วไปเหมือน storefront */
/* ---------- 6b-1) GET /api/public/activity-feed ----------
   index.html -> activity-feed.js ใช้แสดงการ์ด "ເຕີມສະຕ໋ອກລ່າສຸດ" + "ລາຍການສັ່ງຊື້ລ່າສຸດ"
   - ເຕີມສະຕ໋ອກ: ເອົາຈາກຕາຕະລາງ product_codes (ແຕ່ລະແຖວ = ສະຕ໋ອກ 1 ຊິ້ນ ທີ່ແອດມິນເພີ່ມ)
     ຈັດກຸ່ມແຖວທີ່ເປັນສິນຄ້າ/ໄລຍະເວລາດຽວກັນ ແລະ ເພີ່ມຫ່າງກັນບໍ່ເກີນ 30 ນາທີ ເປັນ 1 ຄັ້ງ (ຈຳນວນ = ຈຳນວນຊິ້ນ)
   - ສັ່ງຊື້: orders status = completed ລ່າສຸດ; ຜູ້ຊື້+ສິນຄ້າ+ໄລຍະເວລາດຽວກັນ ຫ່າງກັນບໍ່ເກີນ 2 ນາທີ ລວມເປັນ x ຈຳນວນ
   - ບໍ່ສົ່ງລະຫັດສິນຄ້າຈິງ ແລະ ປິດບັງອີເມວຜູ້ຊື້ (ສະແດງ 2 ຕົວທຳອິດ + ****) */
async function handleActivityFeed(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }

  const STOCK_MAX = 10;
  const ORDER_MAX = 10;
  const STOCK_GAP_MS = 30 * 60 * 1000;
  const ORDER_GAP_MS = 2 * 60 * 1000;

  function maskBuyer(email) {
    const local = String(email || '').split('@')[0] || '';
    if (!local) return null;
    return local.slice(0, 2) + '****';
  }

  try {
    const [codeRows, orderRows, products, durations] = await Promise.all([
      supabaseSelect(env, 'product_codes', {
        select: 'product_id,duration_id,created_at',
        order: 'created_at.desc',
        limit: '600',
      }),
      supabaseSelect(env, 'orders', {
        select: 'product_id,product_name,duration_id,duration_label,user_email,created_at',
        status: 'eq.completed',
        order: 'created_at.desc',
        limit: '80',
      }),
      supabaseSelect(env, 'products', { select: 'id,name,image_url,archived' }),
      supabaseSelect(env, 'product_durations', { select: 'id,label' }),
    ]);

    const productById = new Map((products || []).map((p) => [p.id, p]));
    const durationLabelById = new Map((durations || []).map((d) => [d.id, d.label]));

    // ---- ເຕີມສະຕ໋ອກ ----
    const batches = [];
    const openByKey = new Map(); // key -> batch ທີ່ຍັງຮັບແຖວເພີ່ມໄດ້
    (codeRows || []).forEach((row) => {
      const p = productById.get(row.product_id);
      if (!p || p.archived) return;
      const t = new Date(row.created_at).getTime();
      if (Number.isNaN(t)) return;
      const key = row.product_id + '|' + (row.duration_id || '');
      const cur = openByKey.get(key);
      if (cur && cur.oldest - t <= STOCK_GAP_MS) {
        cur.qty += 1;
        cur.oldest = t;
        return;
      }
      const batch = {
        productName: p.name,
        durationLabel: (row.duration_id && durationLabelById.get(row.duration_id)) || null,
        image: p.image_url || null,
        qty: 1,
        at: row.created_at,
        oldest: t,
      };
      openByKey.set(key, batch);
      batches.push(batch);
    });
    const stock = batches.slice(0, STOCK_MAX).map((b) => ({
      productName: b.productName,
      durationLabel: b.durationLabel,
      image: b.image,
      qty: b.qty,
      at: b.at,
    }));

    // ---- ສັ່ງຊື້ ----
    const grouped = [];
    (orderRows || []).forEach((o) => {
      const t = new Date(o.created_at).getTime();
      if (Number.isNaN(t)) return;
      const last = grouped[grouped.length - 1];
      if (
        last &&
        last.user === o.user_email &&
        last.pid === o.product_id &&
        (last.did || '') === (o.duration_id || '') &&
        last.oldest - t <= ORDER_GAP_MS
      ) {
        last.qty += 1;
        last.oldest = t;
        return;
      }
      const p = productById.get(o.product_id);
      grouped.push({
        user: o.user_email,
        pid: o.product_id,
        did: o.duration_id,
        productName: o.product_name || (p && p.name) || 'ສິນຄ້າ',
        durationLabel: o.duration_label || null,
        image: (p && p.image_url) || null,
        buyer: maskBuyer(o.user_email),
        qty: 1,
        at: o.created_at,
        oldest: t,
      });
    });
    const orders = grouped.slice(0, ORDER_MAX).map((g) => ({
      productName: g.productName,
      durationLabel: g.durationLabel,
      image: g.image,
      buyer: g.buyer,
      qty: g.qty,
      at: g.at,
    }));

    return json({ ok: true, stock, orders });
  } catch (err) {
    console.error('handleActivityFeed failed:', err);
    return json({ error: 'ດຶງຂໍ້ມູນເຕີມສະຕ໋ອກ/ສັ່ງຊື້ລ່າສຸດບໍ່ສຳເລັດ' }, 502);
  }
}

async function handleRecentPurchases(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(
      { error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' },
      500
    );
  }

  const LIMIT = 20;

  function maskLocalPart(email) {
    const local = String(email || '').split('@')[0] || '';
    if (!local) return null;
    const visible = local.slice(0, 3);
    return (visible || local.slice(0, 1) || '?') + '***';
  }

  try {
    const [orderRows, products] = await Promise.all([
      supabaseSelect(env, 'orders', {
        select: 'product_name,user_email,status,created_at',
        status: 'eq.completed',
        order: 'created_at.desc',
        limit: String(LIMIT),
      }),
      supabaseSelect(env, 'products', {
        select: 'name,image_url',
      }),
    ]);

    const imageByProductName = new Map((products || []).map((p) => [p.name, p.image_url || null]));

    const items = (orderRows || []).map((o) => ({
      productName: o.product_name || 'ສິນຄ້າ',
      image: imageByProductName.get(o.product_name) || null,
      buyer: maskLocalPart(o.user_email),
      createdAt: o.created_at,
    }));

    return json({ ok: true, items });
  } catch (err) {
    console.error('handleRecentPurchases failed:', err);
    return json({ error: 'ດຶງລາຍການສິນຄ້າຊື້ລ່າສຸດບໍ່ສຳເລັດ' }, 502);
  }
}

/* ---------- 6b-2) GET /api/public/weekly-best-sellers ----------
   index.html -> weekly-best.js ใช้แสดงแถบ "สินค้าขายดีประจำสัปดาห์"
   นับจากออเดอร์ status = completed ใน 7 วันล่าสุด (rolling) จัดกลุ่มตาม product_name
   เรียงจากขายได้มากไปน้อย (เท่ากันให้ตัวที่ขายล่าสุดมาก่อน) เอาแค่ TOP_N ตัว
   - join กับ products เพื่อเอา id/รูป/ราคา (สินค้าที่ถูกลบ/archive แล้วจะไม่แสดง)
   - สินค้าในหมวดหมู่ที่แอดมินปิดไว้จะไม่แสดง (ตรงกับที่ลูกค้าเห็นใน storefront)
   - ไม่มียอดขายในสัปดาห์นี้เลย -> คืน items ว่าง (หน้าเว็บจะซ่อน section เอง ไม่สร้างข้อมูลปลอม) */
async function handleWeeklyBestSellers(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(
      { error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' },
      500
    );
  }

  const TOP_N = 6;
  const DAYS = 7;
  const PAGE = 1000;
  const MAX_PAGES = 10;

  try {
    const since = new Date(Date.now() - DAYS * 24 * 60 * 60 * 1000).toISOString();
    const catCols = [1, 2, 3, 4].flatMap((i) => [`category_${i}_name`, `category_${i}_enabled`]);

    const [products, durations, settingsRows] = await Promise.all([
      supabaseSelect(env, 'products', {
        select: 'id,name,category,price,image_url,duration_enabled,paused',
        or: '(archived.is.null,archived.eq.false)',
      }),
      supabaseSelect(env, 'product_durations', { select: 'product_id,price' }),
      supabaseSelect(env, 'site_settings', { select: catCols.join(','), id: 'eq.1', limit: '1' }),
    ]);

    // นับยอดขายรายสินค้าในช่วง 7 วัน (แบ่งหน้าทีละ 1000 แถว เหมือน getSoldCountsByProductName)
    const stats = new Map(); // name -> { count, last }
    for (let page = 0; page < MAX_PAGES; page++) {
      const rows = await supabaseSelect(env, 'orders', {
        select: 'product_id,product_name,created_at',
        status: 'eq.completed',
        created_at: `gte.${since}`,
        order: 'created_at.desc',
        limit: String(PAGE),
        offset: String(page * PAGE),
      });
      (rows || []).forEach((row) => {
        const key = row.product_id || (row.product_name ? `name:${row.product_name}` : null);
        if (!key) return;
        const cur = stats.get(key) || { count: 0, last: row.created_at };
        cur.count += 1;
        stats.set(key, cur);
      });
      if (!rows || rows.length < PAGE) break;
    }

    const settings = (settingsRows && settingsRows[0]) || {};
    const disabledCategoryNames = new Set();
    const enabledCategoryNames = new Set(); // หมวดที่เปิดอยู่จริงบนหน้าร้าน (ตรงกับ categories[] ของ /api/public/storefront)
    [1, 2, 3, 4].forEach((i) => {
      if (settings[`category_${i}_enabled`] === false) {
        disabledCategoryNames.add(String(settings[`category_${i}_name`] || `ໝວດໝູ່ ${i}`).trim());
      }
    });
    [1, 2, 3, 4].forEach((i) => {
      if (settings[`category_${i}_enabled`] !== false) {
        enabledCategoryNames.add(String(settings[`category_${i}_name`] || `ໝວດໝູ່ ${i}`).trim());
      }
    });

    const minDurationPrice = new Map(); // product_id -> ราคาต่ำสุดของแพ็กเกจเวลา
    (durations || []).forEach((d) => {
      const price = Number(d.price);
      if (!Number.isFinite(price)) return;
      const cur = minDurationPrice.get(d.product_id);
      if (cur === undefined || price < cur) minDurationPrice.set(d.product_id, price);
    });

    const productById = new Map((products || []).map((p) => [p.id, p]));
    const productByName = new Map((products || []).map((p) => [`name:${p.name}`, p]));

    const items = [...stats.entries()]
      .map(([key, st]) => { const product = productById.get(key) || productByName.get(key); return { name: product ? product.name : key, st, product }; })
      .filter(({ product }) => {
        if (!product) return false;
        const cats = String(product.category || '').split('|').map((c) => c.trim()).filter(Boolean);
        // ต้องอยู่ในหมวดที่เปิดอยู่บนหน้าร้านจริงเท่านั้น (สินค้าไร้หมวด/หมวดไม่ตรง/หมวดที่ปิด = ลูกค้าไม่เห็นในเว็บ จึงไม่แสดง)
        return cats.some((c) => enabledCategoryNames.has(c) && !disabledCategoryNames.has(c));
      })
      .sort((a, b) => b.st.count - a.st.count || String(b.st.last).localeCompare(String(a.st.last)))
      .slice(0, TOP_N)
      .map(({ name, st, product }, idx) => ({
        rank: idx + 1,
        productId: product.id,
        productName: name,
        image: product.image_url || null,
        price: product.duration_enabled
          ? (minDurationPrice.has(product.id) ? minDurationPrice.get(product.id) : null)
          : product.price,
        fromPrice: !!product.duration_enabled,
        paused: !!product.paused,
        soldThisWeek: st.count,
      }));

    return json({ ok: true, days: DAYS, items });
  } catch (err) {
    console.error('handleWeeklyBestSellers failed:', err);
    return json({ error: 'ດຶງສິນຄ້າຂາຍດີປະຈຳອາທິດບໍ່ສຳເລັດ' }, 502);
  }
}

/* ---------- 6c) GET /api/public/top-spenders ----------
   หน้า leaderboard.html ใช้จัดอันดับ "ຈັດອັນດັບຍອດເຕີມ" — รวมยอด topup_requests ที่ status = approved
   ต่อ user_id แล้วเรียงมาก→น้อย เอา 10 อันดับแรก
   - ไม่ส่ง user_id / อีเมลเต็มออกไปเด็ดขาด (public endpoint): ส่งแค่ชื่อที่ปิดบัง (3 ตัวแรกของอีเมล + ***)
   - ไม่มีตาราง users ที่เก็บวันสมัคร จึงใช้ "วันที่เติมเงินครั้งแรก" ของคนนั้นแทนวันสมัคร (joined)
   - วันที่แสดงตามเวลา UTC+7 รูปแบบ dd/mm/yyyy ; สด: no-store + แคช isolate 2 วินาที (ไคลเอนต์โพลทุก ~4 วินาที) */
/* ซ่อนบัญชีออกจากหน้าจัดอันดับ (เช่น บัญชีเงินทดสอบ/เงินเสก) — คนที่ถูกซ่อนจะไม่ขึ้นเลย และอันดับถัดไปเลื่อนขึ้นมาแทน
   ซ่อนได้ 3 แบบ: user_ids / emails (ตรงตัวเป๊ะ — แม่นที่สุด) หรือ prefixes (ชื่ออีเมลก่อน @ ขึ้นต้นด้วย…)
   ตอนนี้ใช้ prefixes ตามชื่อที่ปิดบังบนหน้าเว็บ (bhc***, nua***) เพราะยังไม่มี user_id/อีเมลเต็ม
   → แนะนำให้ใส่ user_id หรืออีเมลเต็มแทน จะได้ไม่เผลอซ่อนคนอื่นที่ชื่อขึ้นต้นเหมือนกัน
   เพิ่มเองได้โดยไม่ต้องแก้โค้ดผ่าน env LEADERBOARD_HIDE (คั่นด้วย comma: user_id หรืออีเมลเต็ม) */
const LEADERBOARD_HIDE = {
  user_ids: [],
  emails: [],
  prefixes: ['bhc', 'nua'],
};

function isHiddenFromLeaderboard(env, userId, email) {
  const e = String(email || '').toLowerCase();
  const local = e.split('@')[0] || '';
  const extra = String((env && env.LEADERBOARD_HIDE) || '')
    .split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (userId && (LEADERBOARD_HIDE.user_ids.includes(String(userId)) || extra.includes(String(userId).toLowerCase()))) return true;
  if (e && (LEADERBOARD_HIDE.emails.map((x) => x.toLowerCase()).includes(e) || extra.includes(e))) return true;
  if (local && LEADERBOARD_HIDE.prefixes.some((p) => local.startsWith(p.toLowerCase()))) return true;
  return false;
}

/* ---- แคช 3 ชั้น (ทำให้หน้าอันดับตอบเร็วและไม่ค้าง) ----
   1) แคชใน isolate: ใหม่ภายใน 8 วินาที → ตอบทันที
   2) เก่าเกิน 8 วิแต่ไม่เกิน 10 นาที → ตอบข้อมูลเก่า "ทันที" แล้วคำนวณใหม่เบื้องหลัง (stale-while-revalidate)
      ผู้ใช้จึงไม่ต้องรอ Supabase/KV เลย (เดิมทุกคนที่โดนแคชหมดต้องรอคำนวณเต็มๆ ~หลายวินาที)
   3) Cache API ของ Cloudflare (ใช้ร่วมกันทุก isolate ใน datacenter เดียวกัน, อายุ 10 วิ) → isolate ใหม่ไม่ต้องคำนวณตั้งแต่ศูนย์
   + รวม request ที่ยิงพร้อมกันให้ใช้การคำนวณเดียว */
const TOP_FRESH_MS = 8000;
const TOP_STALE_MS = 10 * 60 * 1000;
const TOP_EDGE_KEY = 'https://cache.internal/top-spenders-v2-';
/* แคชแยกตามช่วง: all = ตลอดกาล, month = ประจำเดือนนี้ (เวลาลาว UTC+7) ; m = เดือนที่คำนวณ กันโชว์อันดับเดือนเก่าหลังขึ้นเดือนใหม่ */
let TOP_SPENDERS_CACHE = { all: { at: 0, items: null, m: '' }, month: { at: 0, items: null, m: '' } }; // ห้ามเก็บ Promise ข้าม request (Workers: Cannot perform I/O on behalf of a different request)
let TOP_BACKFILL_BUSY = false;

/* เดือนปัจจุบันตามเวลาลาว/ไทย (UTC+7) รูปแบบ "YYYY-MM" — ใช้กรองอันดับประจำเดือนและรีเซ็ตทุกวันที่ 1 เวลา 00:00 */
function laoMonthKey(ms) {
  const d = new Date((ms == null ? Date.now() : ms) + 7 * 60 * 60 * 1000);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
// เวลาเริ่มต้นเดือนนี้ (00:00 UTC+7) เป็น ISO UTC — ใช้เป็นตัวกรอง created_at ตอนดึงข้อมูลจาก Supabase
function laoMonthStartISO() {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 7 * 60 * 60 * 1000).toISOString();
}
function topPeriod(v) { return v === 'month' ? 'month' : 'all'; }

async function readEdgeTop(period) {
  try {
    const r = await caches.default.match(TOP_EDGE_KEY + period);
    if (!r) return null;
    const o = await r.json();
    return o && Array.isArray(o.items) ? o : null;
  } catch { return null; }
}
async function writeEdgeTop(period, items, m) {
  try {
    await caches.default.put(TOP_EDGE_KEY + period, new Response(JSON.stringify({ m, items }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=10' },
    }));
  } catch { /* ข้าม */ }
}

let TOP_REFRESH_STARTED = { all: 0, month: 0 }; // เวลาเริ่มรีเฟรชล่าสุดของแต่ละช่วง (ตัวเลข ไม่ใช่ Promise) กันยิงคำนวณซ้ำถี่ๆ
async function refreshTopSpenders(env, ctx, period) {
  TOP_REFRESH_STARTED[period] = Date.now();
  const m = laoMonthKey();
  const items = await computeTopSpenders(env, ctx, period);
  TOP_SPENDERS_CACHE[period] = { at: Date.now(), items, m };
  await writeEdgeTop(period, items, m);
  return items;
}

async function getTopSpenders(env, ctx, period) {
  const c = TOP_SPENDERS_CACHE[period];
  const mNow = laoMonthKey();
  // อันดับประจำเดือน: ถ้าแคชเป็นของเดือนก่อน (ขึ้นเดือนใหม่แล้ว) ห้ามใช้
  const monthOk = period !== 'month' || c.m === mNow;
  const age = Date.now() - c.at;
  if (c.items && monthOk && age < TOP_FRESH_MS) return c.items;
  if (c.items && monthOk && age < TOP_STALE_MS) {
    // ตอบข้อมูลเก่าทันที แล้วรีเฟรชเบื้องหลัง
    if (Date.now() - TOP_REFRESH_STARTED[period] > TOP_FRESH_MS) {
      const bg = refreshTopSpenders(env, ctx, period).catch((e) => console.error('top-spenders refresh failed:', e));
      if (ctx && ctx.waitUntil) ctx.waitUntil(bg);
    }
    return c.items;
  }
  // isolate ใหม่/แคชหมดนานแล้ว: ลองอ่านจากแคชกลางของ datacenter ก่อน
  const edge = await readEdgeTop(period);
  if (edge && (period !== 'month' || edge.m === mNow)) {
    TOP_SPENDERS_CACHE[period] = { at: Date.now(), items: edge.items, m: edge.m || mNow };
    return edge.items;
  }
  return refreshTopSpenders(env, ctx, period);
}

// hash สั้น ๆ ไว้เทียบว่าอันดับเปลี่ยนไหม (ไม่ใช่เรื่องความปลอดภัย)
function topSpendersVersion(items, period) {
  const str = period + '#' + items.map((i) => `${i.key}|${i.name}|${i.amount}|${i.count || 0}|${i.avatar || ''}`).join(';');
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(16) + '-' + items.length;
}

/* ดึง topup_requests ที่ approved "ทั้งหมด" แบบแบ่งหน้า — PostgREST/Supabase ตัดผลลัพธ์ที่ max-rows (ปกติ 1000 แถว)
   แม้ส่ง limit มากกว่านั้น ถ้าไม่แบ่งหน้า ยอดรวมจะผิดเมื่อมีรายการเกิน 1000 ; เรียงตาม id เพื่อให้แบ่งหน้าไม่ซ้ำ/ไม่ตกหล่น */
async function fetchAllApprovedTopups(env, sinceISO) {
  const PAGE = 1000, MAX_PAGES = 200;
  const all = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = {
      select: 'id,user_id,user_email,amount,created_at',
      status: 'eq.approved',
      amount: 'gt.0',
      order: 'id.asc',
      limit: String(PAGE),
      offset: String(page * PAGE),
    };
    if (sinceISO) q.created_at = 'gte.' + sinceISO; // อันดับประจำเดือน: ดึงเฉพาะรายการตั้งแต่ต้นเดือนนี้
    const rows = await supabaseSelect(env, 'topup_requests', q, { timeoutMs: 8000 });
    if (!rows || !rows.length) break;
    for (const r of rows) all.push(r);
    if (rows.length < PAGE) break;
  }
  return all;
}

async function computeTopSpenders(env, ctx, period) {
  period = topPeriod(period);
  function maskName(email) {
    const local = String(email || '').split('@')[0] || '';
    if (!local) return '???***';
    return (local.slice(0, 3) || local.slice(0, 1)) + '***';
  }
  function fmtDate(iso) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '-';
    const d = new Date(t + 7 * 60 * 60 * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  }

  let rows = await fetchAllApprovedTopups(env, period === 'month' ? laoMonthStartISO() : null);
  if (period === 'month') { // กรองซ้ำฝั่งโค้ด (กันพลาด): นับเฉพาะรายการที่อยู่ในเดือนนี้ตามเวลา UTC+7
    const mk = laoMonthKey();
    rows = rows.filter((r) => { const t = Date.parse(r.created_at); return Number.isFinite(t) && laoMonthKey(t) === mk; });
  }

  // รอบแรก: หา "คน" ที่ถูกซ่อน (ทุกแถวของคนนั้นต้องหายหมด แม้บางแถวไม่มีอีเมล)
  const hidden = new Set();
  for (const r of rows) {
    if (isHiddenFromLeaderboard(env, r.user_id, r.user_email)) hidden.add(r.user_id || r.user_email);
  }

  const byUser = new Map();
  for (const r of rows) {
    const key = r.user_id || r.user_email;
    const amt = Number(r.amount) || 0;
    if (!key || amt <= 0) continue;
    if (hidden.has(key)) continue;
    const cur = byUser.get(key) || { email: r.user_email, total: 0, count: 0, first: r.created_at };
    cur.total += amt;
    cur.count += 1;
    if (!cur.email && r.user_email) cur.email = r.user_email;
    if (r.created_at && (!cur.first || r.created_at < cur.first)) cur.first = r.created_at;
    byUser.set(key, cur);
  }

  // ยอดเท่ากัน: คนที่เติมครั้งแรกก่อนอยู่เหนือกว่า ; ยังเท่าอีก → เรียงตาม key เพื่อให้ลำดับนิ่ง ไม่สลับไปมาระหว่างการโพล
  const top = [...byUser.entries()]
    .sort((a, b) => (b[1].total - a[1].total)
      || String(a[1].first || '').localeCompare(String(b[1].first || ''))
      || String(a[0]).localeCompare(String(b[0])))
    .slice(0, 10);

  // รูปโปรไฟล์: อัปโหลดเอง (pcustom) > Discord/Google (profile) — ถ้ายังไม่มี = null
  // ดึง user_profiles ของทั้ง 10 คนใน query เดียว (เดิมยิง 10 query ต่อคน) แล้วอ่าน KV พร้อมกัน
  const profRows = new Map();
  let batchOk = false;
  try {
    const ids = top.map(([uid]) => String(uid)).filter((id) => /^[A-Za-z0-9_-]+$/.test(id));
    if (ids.length) {
      const rows = await supabaseSelect(env, 'user_profiles', {
        select: 'user_id,username,avatar_hash,avatar_version',
        user_id: `in.(${ids.join(',')})`,
      }, { timeoutMs: 6000 });
      for (const r of rows || []) profRows.set(String(r.user_id), r);
    }
    batchOk = true;
  } catch (err) { console.error('top-spenders: batch user_profiles failed', err); }
  const stored = await Promise.all(top.map(async ([uid]) => {
    let custom = null;
    try {
      const c = await readCustom(env, uid, batchOk ? (profRows.get(String(uid)) || null) : undefined);
      custom = isAvatarUrl(c.avatar) ? c.avatar : null;
    } catch { custom = null; }
    try {
      const raw = await env.SESSIONS.get(`profile:${uid}`);
      if (!raw) return { known: false, avatar: custom };
      const a = JSON.parse(raw).avatar;
      return { known: true, avatar: custom || (isAvatarUrl(a) ? a : null) };
    } catch { return { known: false, avatar: custom }; }
  }));
  // คนที่ยังไม่เคยจดโปรไฟล์เลย -> หารูปจาก session เบื้องหลัง "ไม่ให้ผู้ใช้ต้องรอ" (สแกน KV ช้า) แล้วจดไว้ให้รอบถัดไป
  const missing = new Set(top.filter((_, i) => !stored[i].known).map(([uid]) => String(uid)));
  if (missing.size && !TOP_BACKFILL_BUSY) {
    TOP_BACKFILL_BUSY = true;
    const job = (async () => {
      try {
        const filled = await backfillProfiles(env, missing);
        await Promise.all([...missing].map(async (uid) => {
          try {
            const av = filled.get(uid) || null;
            await env.SESSIONS.put(`profile:${uid}`, JSON.stringify({ avatar: av }),
              av ? undefined : { expirationTtl: 60 * 60 });
          } catch { /* ข้าม */ }
        }));
      } catch (err) { console.error('top-spenders backfill failed', err); }
      finally { TOP_BACKFILL_BUSY = false; }
    })();
    if (ctx && ctx.waitUntil) ctx.waitUntil(job);
  }

  // key = รหัสทึบของคนนั้น (hash ของ user id) ให้หน้าเว็บจับคู่ "คนเดิม" ข้ามการโพลเพื่อทำอนิเมชันสลับอันดับ — ย้อนกลับเป็น id จริงไม่ได้
  const keys = await Promise.all(top.map(([uid]) => avatarHash(String(uid))));
  return top.map(([, u], i) => ({
    rank: i + 1,
    key: keys[i],
    name: maskName(u.email),
    amount: u.total,
    count: u.count,
    joined: fmtDate(u.first),
    avatar: stored[i].avatar,
  }));
}

async function handleTopSpenders(request, env, ctx) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  };
  try {
    const period = topPeriod(new URL(request.url).searchParams.get('period'));
    const items = await getTopSpenders(env, ctx, period);
    const version = topSpendersVersion(items, period);
    const known = new URL(request.url).searchParams.get('v');
    if (known && known === version) {
      return new Response(JSON.stringify({ ok: true, version, period, unchanged: true }), { status: 200, headers });
    }
    return new Response(JSON.stringify({ ok: true, version, period, items }), { status: 200, headers });
  } catch (err) {
    console.error('handleTopSpenders failed:', err);
    return json({ error: 'ດຶງອັນດັບຍອດເຕີມບໍ່ສຳເລັດ' }, 502);
  }
}

/* ---------- ระบบจัดการลูกค้า (เฉพาะแอดมิน) ----------
   GET  /api/admin/customers?q=&limit=&offset=   -> รายชื่อลูกค้า + ยอดเงิน (ค้นหาด้วยอีเมล/ชื่อ/ID)
   GET  /api/admin/customers/detail?user_id=     -> ประวัติ: ปรับยอดโดยแอดมิน / เติมเงิน / ออเดอร์ / สถานะแบน
   POST /api/admin/customers/adjust  { user_id, amount, mode: 'add'|'sub', reason }  -> บวก/ลบยอด (atomic + บันทึกประวัติ)
   POST /api/admin/customers/ban     { user_id, banned: true|false, reason }         -> แบน/ปลดแบน
   POST /api/admin/customers/delete  { user_id, delete_history, also_ban }           -> ลบบัญชี
   ทุกอย่างทำฝั่ง Worker ด้วย service_role + ตรวจสิทธิ์แอดมินจาก session เสมอ (ไม่เชื่อ browser) */
const CUSTOMER_ID_RE = /^[A-Za-z0-9_.:@-]{1,120}$/;

async function sbRaw(env, method, path, body, extraHeaders) {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    method,
    headers: Object.assign({
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
    }, extraHeaders || {}),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data, text };
}

async function handleAdminCustomers(request, env, url) {
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) {
    return json({ error: 'ບໍ່ມີສິດເຂົ້າເຖິງ — ຕ້ອງລ໋ອກອິນເປັນແອດມິນກ່ອນ' }, 403);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }
  const adminName = String(admin.email || admin.username || admin.id || 'admin');
  const sub = url.pathname.replace(/\/+$/, '').slice('/api/admin/customers'.length) || '/';

  try {
    /* ---- รายชื่อลูกค้า ---- */
    if (sub === '/' && request.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
      const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '30', 10) || 30, 1), 100);
      const offset = Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0);
      const r = await sbRaw(env, 'POST', 'rpc/admin_customers', { p_q: q || null, p_limit: limit, p_offset: offset });
      if (!r.ok) { console.error('admin_customers failed', r.status, r.text); return json({ error: 'ດຶງລາຍຊື່ລູກຄ້າບໍ່ສຳເລັດ' }, 502); }
      const rows = Array.isArray(r.data) ? r.data : [];
      return json({
        ok: true,
        total: rows.length ? Number(rows[0].total_count) : 0,
        items: rows.map((x) => ({
          user_id: x.user_id, email: x.email, username: x.username,
          balance: Number(x.balance) || 0, total_topup: Number(x.total_topup) || 0,
          orders_count: Number(x.orders_count) || 0, banned: !!x.banned, last_activity: x.last_activity,
          is_admin: !!(x.email && ADMIN_EMAILS.includes(String(x.email).toLowerCase())),
        })),
      });
    }

    /* ---- ประวัติของลูกค้าคนหนึ่ง ---- */
    if (sub === '/detail' && request.method === 'GET') {
      const uid = url.searchParams.get('user_id') || '';
      if (!CUSTOMER_ID_RE.test(uid)) return json({ error: 'user_id ບໍ່ຖືກຕ້ອງ' }, 400);
      const eq = `eq.${uid}`;
      const [adj, tops, ords, ban, wal] = await Promise.all([
        supabaseSelect(env, 'wallet_adjustments', { select: 'delta,balance_before,balance_after,reason,admin_email,created_at', user_id: eq, order: 'created_at.desc', limit: '30' }, { timeoutMs: 8000 }),
        supabaseSelect(env, 'topup_requests', { select: 'amount,status,ref_no,created_at', user_id: eq, order: 'created_at.desc', limit: '30' }, { timeoutMs: 8000 }),
        supabaseSelect(env, 'orders', { select: 'product_name,duration_label,price,status,created_at', user_id: eq, order: 'created_at.desc', limit: '30' }, { timeoutMs: 8000 }),
        supabaseSelect(env, 'banned_users', { select: 'reason,banned_by,created_at', user_id: eq, limit: '1' }, { timeoutMs: 8000 }),
        supabaseSelect(env, 'wallets', { select: 'balance', user_id: eq, limit: '1' }, { timeoutMs: 8000 }),
      ]);
      return json({
        ok: true,
        balance: wal && wal[0] ? Number(wal[0].balance) || 0 : 0,
        ban: ban && ban[0] ? ban[0] : null,
        adjustments: adj || [], topups: tops || [], orders: ords || [],
      });
    }

    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    let body = {};
    try { body = await request.json(); } catch { return json({ error: 'ຂໍ້ມູນທີ່ສົ່ງມາບໍ່ຖືກຕ້ອງ' }, 400); }
    const uid = String(body.user_id || '');
    if (!CUSTOMER_ID_RE.test(uid)) return json({ error: 'user_id ບໍ່ຖືກຕ້ອງ' }, 400);
    const email = body.email ? String(body.email).slice(0, 200) : null;
    const targetIsAdmin = String(uid) === String(admin.id) || (email && ADMIN_EMAILS.includes(email.toLowerCase()));

    /* ---- บวก/ลบยอด ---- */
    if (sub === '/adjust') {
      const amount = Number(body.amount);
      if (!Number.isInteger(amount) || amount <= 0 || amount > 1e12) {
        return json({ error: 'ຈຳນວນເງິນຕ້ອງເປັນຕົວເລກເຕັມ ແລະ ຫຼາຍກວ່າ 0' }, 400);
      }
      const delta = body.mode === 'sub' ? -amount : amount;
      const r = await sbRaw(env, 'POST', 'rpc/admin_adjust_balance', {
        p_user_id: uid, p_delta: delta, p_reason: String(body.reason || '').slice(0, 300), p_admin: adminName, p_email: email,
      });
      if (!r.ok) {
        const msg = (r.data && r.data.message) || r.text || '';
        if (/insufficient_balance/.test(msg)) return json({ error: 'ຍອດເງິນບໍ່ພໍໃຫ້ຫັກ (ຍອດຈະຕິດລົບ)' }, 400);
        console.error('admin_adjust_balance failed', r.status, r.text);
        return json({ error: 'ປັບຍອດບໍ່ສຳເລັດ' }, 502);
      }
      const row = Array.isArray(r.data) ? r.data[0] : r.data;
      try {
        await sendDiscordAlert(env, {
          title: delta > 0 ? '➕ แอดมินเพิ่มยอดเงินลูกค้า' : '➖ แอดมินหักยอดเงินลูกค้า',
          color: delta > 0 ? 0x2ecc71 : 0xe67e22,
          fields: [
            { name: 'ลูกค้า', value: email || uid, inline: true },
            { name: 'จำนวน', value: String(delta), inline: true },
            { name: 'ยอดก่อน → หลัง', value: `${row.balance_before} → ${row.balance_after}`, inline: false },
            { name: 'โดยแอดมิน', value: adminName, inline: true },
            { name: 'เหตุผล', value: String(body.reason || '-').slice(0, 200), inline: false },
          ],
        });
      } catch { /* แจ้งเตือนเป็นของเสริม */ }
      return json({ ok: true, balance_before: Number(row.balance_before), balance_after: Number(row.balance_after) });
    }

    /* ---- แบน / ปลดแบน ---- */
    if (sub === '/ban') {
      if (body.banned) {
        if (targetIsAdmin) return json({ error: 'ບໍ່ສາມາດແບນບັນຊີແອດມິນ/ບັນຊີຂອງທ່ານເອງ' }, 400);
        const r = await sbRaw(env, 'POST', 'banned_users?on_conflict=user_id', {
          user_id: uid, email, reason: String(body.reason || '').slice(0, 300) || null, banned_by: adminName,
        }, { prefer: 'resolution=merge-duplicates,return=minimal' });
        if (!r.ok) { console.error('ban failed', r.status, r.text); return json({ error: 'ແບນບໍ່ສຳເລັດ' }, 502); }
      } else {
        const r = await sbRaw(env, 'DELETE', `banned_users?user_id=eq.${encodeURIComponent(uid)}`, undefined, { prefer: 'return=minimal' });
        if (!r.ok) { console.error('unban failed', r.status, r.text); return json({ error: 'ປົດແບນບໍ່ສຳເລັດ' }, 502); }
      }
      BANNED_CACHE.at = 0; // ให้ isolate นี้อ่านรายชื่อแบนใหม่ทันที (isolate อื่นอัปเดตภายใน ~10 วินาที)
      return json({ ok: true, banned: !!body.banned });
    }

    /* ---- ลบบัญชี ---- */
    if (sub === '/delete') {
      if (targetIsAdmin) return json({ error: 'ບໍ່ສາມາດລຶບບັນຊີແອດມິນ/ບັນຊີຂອງທ່ານເອງ' }, 400);
      const r = await sbRaw(env, 'POST', 'rpc/admin_delete_customer', { p_user_id: uid, p_delete_history: !!body.delete_history });
      if (!r.ok) { console.error('admin_delete_customer failed', r.status, r.text); return json({ error: 'ລຶບບັນຊີບໍ່ສຳເລັດ' }, 502); }
      if (body.also_ban) {
        await sbRaw(env, 'POST', 'banned_users?on_conflict=user_id', {
          user_id: uid, email, reason: 'ລຶບບັນຊີໂດຍແອດມິນ', banned_by: adminName,
        }, { prefer: 'resolution=merge-duplicates,return=minimal' });
        BANNED_CACHE.at = 0;
      }
      try { await env.SESSIONS.delete(`profile:${uid}`); await env.SESSIONS.delete(`pcustom:${uid}`); } catch { /* ข้าม */ }
      return json({ ok: true, deleted: r.data, banned: !!body.also_ban });
    }

    return json({ error: 'Not found' }, 404);
  } catch (err) {
    console.error('handleAdminCustomers failed:', err);
    return json({ error: 'ເກີດຂໍ້ຜິດພາດ, ລອງໃໝ່ອີກຄັ້ງ' }, 502);
  }
}

/* ---------- หน้า \"จัดการสมาชิก\" V2 (shop-members.html) — เฉพาะแอดมิน ----------
   GET  /api/admin/members?q=   -> รายชื่อ + สถิติ + วันที่สมัคร
   POST /api/admin/members      { action:'create', username, email, password, balance }
                                { action:'update', user_id, username, password, balance }
   ลบผู้ใช้ใช้ /api/admin/customers/delete เดิม */
async function handleAdminMembers(request, env, url) {
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) return json({ error: 'ບໍ່ມີສິດເຂົ້າເຖິງ — ຕ້ອງລ໋ອກອິນເປັນແອດມິນກ່ອນ' }, 403);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  const adminName = String(admin.email || admin.username || admin.id || 'admin');
  const authHdr = { 'Content-Type': 'application/json', apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const setBalance = async (uid, email, target) => {
    const w = await sbRaw(env, 'GET', `wallets?select=balance&user_id=eq.${encodeURIComponent(uid)}&limit=1`);
    const cur = w.ok && Array.isArray(w.data) && w.data[0] ? Number(w.data[0].balance) || 0 : 0;
    const delta = target - cur;
    if (!delta) return true;
    const r = await sbRaw(env, 'POST', 'rpc/admin_adjust_balance', { p_user_id: uid, p_delta: delta, p_reason: 'ແກ້ໄຂຈາກໜ້າຈັດການສະມາຊິກ', p_admin: adminName, p_email: email || null });
    return r.ok;
  };
  try {
    if (request.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
      const [r, wl, au] = await Promise.all([
        sbRaw(env, 'POST', 'rpc/admin_customers', { p_q: q || null, p_limit: 200, p_offset: 0 }),
        supabaseSelect(env, 'wallets', { select: 'balance', limit: '10000' }, { timeoutMs: 8000 }).catch(() => []),
        fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users?per_page=1000`, { headers: authHdr, signal: AbortSignal.timeout(8000) }).then((x) => x.json()).catch(() => null),
      ]);
      if (!r.ok) { console.error('members list failed', r.status, r.text); return json({ error: 'ດຶງລາຍຊື່ບໍ່ສຳເລັດ' }, 502); }
      const created = {};
      for (const u of (au && au.users) || []) created[u.id] = { at: u.created_at, email: u.email };
      const rows = Array.isArray(r.data) ? r.data : [];
      const items = rows.map((x) => ({
        user_id: x.user_id, username: x.username, email: x.email || (created[x.user_id] && created[x.user_id].email) || null,
        balance: Number(x.balance) || 0, total_topup: Number(x.total_topup) || 0,
        created_at: created[x.user_id] ? created[x.user_id].at : null,
        is_admin: !!(x.email && ADMIN_EMAILS.includes(String(x.email).toLowerCase())),
      }));
      return json({
        ok: true, items,
        stats: {
          total: rows.length ? Number(rows[0].total_count) : 0,
          admins: items.filter((i) => i.is_admin).length,
          balance: (wl || []).reduce((a, b) => a + (Number(b.balance) || 0), 0),
        },
      });
    }
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    let body = {};
    try { body = await request.json(); } catch { return json({ error: 'ຂໍ້ມູນທີ່ສົ່ງມາບໍ່ຖືກຕ້ອງ' }, 400); }
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const email = String(body.email || '').trim().toLowerCase();
    const hasBal = body.balance !== undefined && body.balance !== null && body.balance !== '';
    const balance = hasBal ? Number(body.balance) : null;
    if (hasBal && (!Number.isFinite(balance) || balance < 0 || balance > 1e12)) return json({ error: 'ຍອດເງິນບໍ່ຖືກຕ້ອງ' }, 400);
    if (!/^[A-Za-z0-9._-]{3,24}$/.test(username) && (body.action === 'create' || username)) return json({ error: 'Username must be 3-24 characters: English letters, numbers, . _ - only' }, 400);

    if (body.action === 'create') {
      if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || isPlaceholderEmail(email))) return json({ error: 'ອີເມວບໍ່ຖືກຕ້ອງ' }, 400);
      if (password.length < 4) return json({ error: 'ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 4 ໂຕ' }, 400);
      if (RESERVED_USERNAMES.has(username.toLowerCase())) return json({ error: 'ຊື່ຜູ້ໃຊ້ນີ້ຖືກຈອງໄວ້' }, 400);
      if (await isUsernameTaken(env, username)) return json({ error: 'ຊື່ຜູ້ໃຊ້ນີ້ມີຄົນໃຊ້ແລ້ວ' }, 400);
      const cr = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users`, {
        method: 'POST', headers: authHdr, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ email: email || (username.toLowerCase() + PLACEHOLDER_EMAIL_DOMAIN), password, email_confirm: true, user_metadata: { username } }),
      });
      const cd = await cr.json().catch(() => ({}));
      if (!cr.ok) {
        const msg = (cd && (cd.msg || cd.message || cd.error_description)) || '';
        if (cd.error_code === 'email_exists' || /already/i.test(msg)) return json({ error: 'ອີເມວນີ້ຖືກໃຊ້ແລ້ວ' }, 400);
        if (cd.error_code === 'weak_password') return json({ error: 'ລະຫັດຜ່ານບໍ່ປອດໄພພໍ (ຢ່າງໜ້ອຍ 6 ໂຕ)' }, 400);
        console.error('members create failed', cr.status, JSON.stringify(cd));
        return json({ error: 'ເພີ່ມຜູ້ໃຊ້ບໍ່ສຳເລັດ' + (msg ? ': ' + msg : '') }, 502);
      }
      await supabaseUpsert(env, 'user_profiles', 'user_id', { user_id: String(cd.id), username, updated_at: new Date().toISOString() });
      if (balance) await setBalance(String(cd.id), cd.email, balance);
      return json({ ok: true, user_id: cd.id });
    }

    if (body.action === 'update') {
      const uid = String(body.user_id || '');
      if (!CUSTOMER_ID_RE.test(uid)) return json({ error: 'user_id ບໍ່ຖືກຕ້ອງ' }, 400);
      if (username) {
        const cur = await sbRaw(env, 'GET', `user_profiles?select=username&user_id=eq.${encodeURIComponent(uid)}&limit=1`);
        const old = cur.ok && Array.isArray(cur.data) && cur.data[0] ? cur.data[0].username : null;
        if (old !== username) {
          if (RESERVED_USERNAMES.has(username.toLowerCase())) return json({ error: 'ຊື່ຜູ້ໃຊ້ນີ້ຖືກຈອງໄວ້' }, 400);
          if (await isUsernameTaken(env, username)) return json({ error: 'ຊື່ຜູ້ໃຊ້ນີ້ມີຄົນໃຊ້ແລ້ວ' }, 400);
          await supabaseUpsert(env, 'user_profiles', 'user_id', { user_id: uid, username, updated_at: new Date().toISOString() });
        }
      }
      if (password) {
        if (password.length < 4) return json({ error: 'ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 4 ໂຕ' }, 400);
        const pr = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(uid)}`, {
          method: 'PUT', headers: authHdr, body: JSON.stringify({ password }), signal: AbortSignal.timeout(10000),
        });
        if (!pr.ok) return json({ error: 'ປ່ຽນລະຫັດຜ່ານບໍ່ໄດ້ (ບັນຊີນີ້ອາດລ໋ອກອິນດ້ວຍ Discord/Google)' }, 400);
      }
      if (balance !== null && !(await setBalance(uid, body.email || null, balance))) return json({ error: 'ປັບຍອດເງິນບໍ່ສຳເລັດ' }, 502);
      return json({ ok: true });
    }
    return json({ error: 'Not found' }, 404);
  } catch (err) {
    console.error('handleAdminMembers failed:', err);
    return json({ error: 'ເກີດຂໍ້ຜິດພາດ, ລອງໃໝ່ອີກຄັ້ງ' }, 502);
  }
}

/* ---------- 7) POST /api/topup/create ----------
   ลูกค้ากดสร้างรายการเติมเงิน (ยังไม่มีสลิป) — ก่อนหน้านี้ path นี้ไม่มีอยู่จริงเลย
   (fetch ไปแล้วโดน env.ASSETS ตอบ 404 กลับมา) topup.js เลยเงียบๆ fallback ไปสร้าง
   topupId ปลอมฝั่ง browser เอง ไม่มีอะไรถูกบันทึกจริง — ตอนนี้เช็ค login จริง + คืน
   topupId จริงให้ (แถวจริงใน topup_requests จะถูกสร้างตอน /api/topup/confirm พร้อม
   สลิปเลย ไม่ใช่ตอนนี้ เพราะขั้นนี้ยังไม่มีสลิปให้แอดมินตรวจ) */
/* ---------- ລິ້ງຄລິບສອນເຕີມເງິນ  /api/topup-links ----------
   GET  (ທຸກຄົນ)  -> { links: [{ label, url }] }  ສະແດງໃນໜ້າ topup.html
   POST (ແອດມິນ)  -> body { links: [{ label, url }] } ບັນທຶກທັບທັງຊຸດ
   ເກັບໃນ KV (SESSIONS) key 'topup:links' — ບໍ່ຕ້ອງສ້າງຕາຕະລາງ/ຄໍລໍາໃໝ່ໃນ Supabase */
const TOPUP_LINKS_KEY = 'topup:links';
const TOPUP_REFS_KEY = 'topup:refs'; // { "1": true, ... } ຊ່ອງທີ່ເປີດໃຫ້ໃສ່ເລກອ້າງອີງ
const TOPUP_CHANNELS_KEY = 'topup:channels'; // { "1": false, ... } false = ปิดรับเติมเงินช่องนั้น (ไม่มีค่า = เปิด)
async function getTopupChannels(env) {
  try {
    const raw = await env.SESSIONS.get(TOPUP_CHANNELS_KEY);
    const o = raw ? JSON.parse(raw) : {};
    return o && typeof o === 'object' ? o : {};
  } catch { return {}; }
}
const TOPUP_ACCOUNT_KEY = 'topup:account'; // ช่องที่ 5: โอนเข้าบัญชี (แอดมินยืนยัน)
async function getTopupAccount(env) {
  try {
    const a = JSON.parse(await env.SESSIONS.get(TOPUP_ACCOUNT_KEY));
    return a && a.number ? a : null;
  } catch { return null; }
}
async function isTopupChannelOpen(env, bank) {
  if (String(bank) === '5') return !!(await getTopupAccount(env));
  const n = ['1', '2', '3', '4'].includes(String(bank)) ? String(bank) : '1';
  return (await getTopupChannels(env))[n] !== false;
}
const TOPUP_CLOSED_MSG = 'ຊ່ອງທາງນີ້ປິດຮັບເຕີມເງິນຊົ່ວຄາວ ກະລຸນາເລືອກຊ່ອງທາງອື່ນ ຫຼື ລອງໃໝ່ພາຍຫຼັງ';
async function handleTopupLinks(request, env) {
  if (request.method === 'GET') {
    let links = [];
    let refs = {};
    try {
      const raw = await env.SESSIONS.get(TOPUP_LINKS_KEY);
      if (raw) links = JSON.parse(raw);
    } catch { links = []; }
    try {
      const rawRefs = await env.SESSIONS.get(TOPUP_REFS_KEY);
      if (rawRefs) refs = JSON.parse(rawRefs);
    } catch { refs = {}; }
    return json({ links: Array.isArray(links) ? links : [], refs: refs && typeof refs === 'object' ? refs : {}, channels: await getTopupChannels(env), account: await getTopupAccount(env) });
  }
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) return json({ error: 'ບໍ່ມີສິດເຂົ້າເຖິງ — ຕ້ອງລ໋ອກອິນເປັນແອດມິນກ່ອນ' }, 403);
  let body = {};
  try { body = await request.json(); } catch { /* ตรวจด้านล่าง */ }
  // สวิตช์ เปิด/ปิด การเติมเงิน แยกรายช่อง (ส่งมาเดี่ยวๆ ได้ ไม่ต้องแนบ links) — ส่งเฉพาะช่องที่เปลี่ยน
  if (body && body.account && typeof body.account === 'object') {
    const t = (v, n) => String(v || '').trim().slice(0, n);
    const account = { logo: t(body.account.logo, 1000), bank: t(body.account.bank, 120), name: t(body.account.name, 120), number: t(body.account.number, 40) };
    if (!account.number) account.bank = account.name = account.logo = '';
    else if (!account.name) return json({ error: 'ກະລຸນາໃສ່ຊື່ບັນຊີ' }, 400);
    await env.SESSIONS.put(TOPUP_ACCOUNT_KEY, JSON.stringify(account));
    return json({ ok: true });
  }
  if (body && body.channels && typeof body.channels === 'object') {
    const cur = await getTopupChannels(env);
    for (const n of ['1', '2', '3', '4']) if (typeof body.channels[n] === 'boolean') cur[n] = body.channels[n];
    await env.SESSIONS.put(TOPUP_CHANNELS_KEY, JSON.stringify(cur));
    if (!Array.isArray(body.links)) return json({ ok: true, channels: cur });
  }
  if (!body || !Array.isArray(body.links)) return json({ error: 'ຂໍ້ມູນບໍ່ຖືກຕ້ອງ' }, 400);
  // ຄລິບສອນຕໍ່ຊ່ອງ: ch = 1..4 (ຊ່ອງລະ 1 ຄລິບ)
  const byCh = {};
  for (const it of body.links) {
    const ch = Number(it && it.ch);
    if (!(ch >= 1 && ch <= 4)) continue;
    const label = String((it && it.label) || '').trim().slice(0, 120);
    const u = String((it && it.url) || '').trim().slice(0, 1000);
    if (!label || !u) continue;
    if (!/^https?:\/\//i.test(u)) return json({ error: 'URL ຕ້ອງຂຶ້ນຕົ້ນດ້ວຍ http:// ຫຼື https://' }, 400);
    byCh[ch] = { ch, label, url: u };
  }
  const links = Object.keys(byCh).sort().map((k) => byCh[k]);
  await env.SESSIONS.put(TOPUP_LINKS_KEY, JSON.stringify(links));
  const refs = {};
  if (body.refs && typeof body.refs === 'object') {
    for (const n of ['1', '2', '3', '4']) refs[n] = body.refs[n] === true;
    await env.SESSIONS.put(TOPUP_REFS_KEY, JSON.stringify(refs));
  }
  return json({ ok: true, links, refs });
}

async function handleTopupCreate(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນເຕີມເງິນ', requireLogin: true }, 401);
  }

  let body = {};
  try { body = await request.json(); } catch { /* ignore, amount จะเป็น 0 แล้วโดน validate ด้านล่าง */ }
  if (!(await isTopupChannelOpen(env, body.bank))) return json({ error: TOPUP_CLOSED_MSG, topupClosed: true }, 503);

  const amount = Number(body.amount) || 0;
  if (amount < 1000) {
    return json({ error: 'ຈຳນວນເງິນຕ້ອງບໍ່ຕ່ຳກວ່າ 1,000 ກີບ' }, 400);
  }

  return json({ topupId: crypto.randomUUID() });
}

/* ---------- 8) POST /api/topup/confirm ----------
   ลูกค้าอัพโหลดสลิปตอนกดยืนยันการโอน — จุดนี้คือสาเหตุที่ห้องแอดมินไม่เคยมีรายการ
   ขึ้นมาให้อนุมัติ/ปฏิเสธเลย: เดิม endpoint นี้ไม่มีอยู่จริง fetch จึงล้มเหลวเงียบๆ
   (.catch(() => null)) แล้ว topup.js ก็พาไปหน้า "รอตรวจสอบ" อยู่ดีโดยไม่สนผลลัพธ์
   ทำให้ลูกค้าเข้าใจว่าส่งสำเร็จ ทั้งที่ไม่มีอะไรถูกบันทึกลง Supabase เลยสักแถว
   ตอนนี้: อัพโหลดสลิปขึ้น storage bucket "topup-slips" (public) แล้ว insert แถวจริง
   เข้า topup_requests (status: pending) ด้วย service_role key ฝั่ง Worker เท่านั้น
   (key ไม่เคยหลุดมาถึง browser) ให้ห้องแอดมินอ่านเจอทันทีที่กด "ໂຫຼດຄືນໃໝ່" */
async function handleTopupConfirm(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນເຕີມເງິນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(
      { error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (ເບິ່ງ wrangler.toml + wrangler secret)' },
      500
    );
  }

  let form;
  try {
    form = await request.formData();
  } catch (err) {
    return json({ error: 'ອ່ານຟອມທີ່ສົ່ງມາບໍ່ສຳເລັດ' }, 400);
  }

  const amount = Math.round(Number(form.get('amount')) || 0); // ເງິນກີບເປັນຈຳນວນເຕັມ (ກັນ 1000.4 ທີ່ບັນທຶກກັບທີ່ກວດບໍ່ຕົງກັນ)
  const bank = form.get('bank') != null ? String(form.get('bank')) : null;
  if (!(await isTopupChannelOpen(env, bank))) return json({ error: TOPUP_CLOSED_MSG, topupClosed: true }, 503);
  const slip = form.get('slip');
  let wantAuto = String(form.get('mode') || '') === 'auto';
  // ເຊີບເວີເຊື່ອສະວິດໃນແອດມິນ (ຕັ້ງຄ່າຮ້ານ > QR ໂອນເງິນ) ບໍ່ເຊື່ອ browser: ຖ້າຊ່ອງນັ້ນປິດການກວດສະລິບອັດຕະໂນມັດ ກໍສົ່ງໃຫ້ແອດມິນກວດ
  if (bank === '5') wantAuto = false;
  if (wantAuto) {
    try {
      const bn = ['1', '2', '3', '4'].includes(bank) ? bank : '1';
      const rows = await supabaseSelect(env, 'site_settings', { select: `qr_auto_${bn}`, id: 'eq.1', limit: '1' });
      const v = rows && rows[0] ? rows[0][`qr_auto_${bn}`] : null;
      if (v !== true) wantAuto = false; // ເປີດອັດຕະໂນມັດສະເພາະເມື່ອແອດມິນກົດເປີດໃຊ້ງານເທົ່ານັ້ນ
    } catch (e) { console.error('read qr_auto failed', e); wantAuto = false; }
  }
  const qrText = String(form.get('qr') || '').slice(0, 2000);
  const refText = String(form.get('ref') || '').slice(0, 60);

  if (amount < 1000) {
    return json({ error: 'ຈຳນວນເງິນຕ້ອງບໍ່ຕ່ຳກວ່າ 1,000 ກີບ' }, 400);
  }
  if (amount > 100000000) {
    return json({ error: 'ຈຳນວນເງິນສູງເກີນໄປ' }, 400);
  }
  if (!(slip instanceof File) || slip.size === 0) {
    return json({ error: 'ກະລຸນາອັບໂຫຼດຮູບສະລິບກ່ອນ' }, 400);
  }
  // ---- ຄວາມປອດໄພ: ຈຳກັດໃຫ້ອັບໂຫຼດໄດ້ສະເພາະຮູບພາບ ແລະ ຂະໜາດບໍ່ໃຫຍ່ເກີນໄປ ----
  // slip.type ມາຈາກ browser ຂອງລູກຄ້າ (ບໍ່ໜ້າເຊື່ອຖື 100%) ແຕ່ ext ໃນຊື່ໄຟລ໌ຍິ່ງບໍ່ຄວນເຊື່ອ
  // ຖ້າບໍ່ກັ່ນຕອງເລີຍ ລູກຄ້າສາມາດອັບໂຫຼດໄຟລ໌ໃດກໍ່ໄດ້ (ເຊັ່ນ .html) ຂຶ້ນ storage bucket ທີ່
  // ເປັນ public ຢູ່ (topup-slips) ແລ້ວແຊຣ໌ລິ້ງນັ້ນອອກໄປໄດ້ — ຈຳກັດ MIME type ໄວ້ກັນໄວ້ກ່ອນ
  const ALLOWED_SLIP_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
  const MAX_SLIP_BYTES = 8 * 1024 * 1024; // 8MB
  if (slip.type && !ALLOWED_SLIP_TYPES.has(slip.type)) {
    return json({ error: 'ຮອງຮັບສະເພາະໄຟລ໌ຮູບພາບ (jpg/png/webp/gif) ເທົ່ານັ້ນ' }, 400);
  }
  if (slip.size > MAX_SLIP_BYTES) {
    return json({ error: 'ໄຟລ໌ຮູບໃຫຍ່ເກີນໄປ (ຈຳກັດ 8MB)' }, 400);
  }

  let slipUrl = null;
  try {
    const SAFE_EXT_BY_TYPE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
    const extMatch = /\.([a-zA-Z0-9]{1,8})$/.exec(slip.name || '');
    const rawExt = extMatch ? extMatch[1].toLowerCase() : null;
    const ext = SAFE_EXT_BY_TYPE[slip.type]
      || (rawExt && /^(jpg|jpeg|png|webp|gif)$/.test(rawExt) ? rawExt : 'jpg');
    const objectPath = `${user.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

    slipUrl = await uploadToSupabaseStorage(env, 'topup-slips', objectPath, slip);

    // ໝາຍເຫດ: ບໍ່ໃສ່ຄໍລໍາ "bank" ໃນນີ້ ເພາະຕາຕະລາງ topup_requests ທີ່ໃຊ້ຢູ່ (ອ້າງອີງ
    // ຈາກ admin.js) ບໍ່ໄດ້ອ່ານ/ໂຊວ໌ຄ່ານີ້ຢູ່ແລ້ວ — ຖ້າ column ບໍ່ມີໃນ Supabase ຈິງ ການ
    // insert ຈະ error ທັງແຖວ. ຖ້າຢາກເກັບ bank ໄວ້ນຳ ໃຫ້ເພີ່ມຄໍລໍານີ້ໃນ Supabase ກ່ອນ
    // ແລ້ວຄ່ອຍໃສ່ "bank" ກັບຄືນເຂົ້າ object ດ້ານລຸ່ມນີ້
    // ---- ໂໝດອັດຕະໂນມັດ: ກວດສະລິບດ້ວຍ API ແລ້ວເຕີມເງິນເອງ (ຖ້າກວດບໍ່ໄດ້ -> ຕົກໄປໃຫ້ແອດມິນກວດຄືເກົ່າ) ----
    let fallbackReason = null, fallbackDebug = '';
    if (wantAuto) {
      const auto = await handleAutoSlipTopup(env, { user, amount, slip, slipUrl, qr: qrText, ref: refText });
      if (auto.response) {
        let em = ''; try { const j = await auto.response.clone().json(); em = (j && j.error) || ''; } catch { /* ข้าม */ }
        await whNotifyTopupFail(env, { user: user.email || user.id, amount, reason: em || 'ສະລິບບໍ່ຜ່ານ', ref: refText, detail: 'HTTP ' + auto.response.status + (em ? ' · ' + em : '') });
        await deleteTopupSlip(env, slipUrl); return auto.response;
      } // สลิปไม่ผ่าน/ซ้ำ -> ไม่มีแถวให้เก็บ ลบไฟล์ทิ้ง
      if (auto.rows) {
        // ອັດຕະໂນມັດເຕີມສຳເລັດແລ້ວ (approved) -> ບໍ່ຕ້ອງສົ່ງການແຈ້ງເຕືອນ "ໃຫ້ແອດມິນກົດຢືນຢັນ" ອີກ (ມີ embed ແຈ້ງຜົນອັດຕະໂນມັດສົ່ງແລ້ວ)
        // ຖ້າຍັງ pending (ຍອດບໍ່ຕົງ/ສະລິບເກົ່າ/ເຕີມບໍ່ສຳເລັດ) ຍັງຕ້ອງສົ່ງໃຫ້ແອດມິນກົດຢືນຢັນຄືເດີມ
        if (auto.status !== 'approved') {
          await sendTopupToDiscord(env, { id: auto.rows[0] && auto.rows[0].id, amount, user, slipUrl });
        }
        return json({ ok: true, id: auto.rows[0] && auto.rows[0].id, auto: true, status: auto.status, note: auto.note || null });
      }
      // auto.fallback -> ໄປ insert ແບບ pending ປົກກະຕິລຸ່ມນີ້ (ບັນທຶກເຫດຜົນໄວ້ ເພື່ອຮູ້ວ່າເປັນຫຍັງບໍ່ຜ່ານອັດຕະໂນມັດ)
      fallbackReason = auto.reason || 'unknown';
      fallbackDebug = auto.debug || '';
      console.error('auto slip fallback:', fallbackReason);
      try {
        await sendDiscordAlert(env, { title: '⚠️ ເຕີມເງິນອັດຕະໂນມັດບໍ່ໄດ້ — ສົ່ງໃຫ້ແອດມິນ', color: 0xf1c40f,
          fields: [{ name: 'ເຫດຜົນ', value: String(fallbackReason).slice(0, 200), inline: false }, { name: 'ລູກຄ້າ', value: user.email || '-', inline: true }] });
      } catch { /* ຂ້າມ */ }
      await whNotifyTopupFail(env, { user: user.email || user.id, amount, reason: whTopupReasonLao(fallbackReason), ref: refText, handed: true, detail: String(fallbackReason).slice(0, 200) });
    }

    const rows = await supabaseInsert(env, 'topup_requests', {
      user_id: user.id,
      user_email: user.email || null,
      amount,
      slip_url: slipUrl,
      status: 'pending',
      // ບັນທຶກເຫດຜົນທີ່ຕົກມາໃຫ້ແອດມິນກວດ (ໃຊ້ວິເຄາະບັນຫາ; ຄໍລຳ auto_debug ຕ້ອງມີໃນຕາຕະລາງ)
      auto_debug: wantAuto ? (String(fallbackReason || 'no reason') + (fallbackDebug ? ' | ' + fallbackDebug : '')).slice(0, 900) : 'mode=' + (String(form.get('mode') || '') || 'none') + ' (not auto)',
    });

    // ---- แจ้งเตือนเข้า Discord: มีคนส่งสลิปเติมเงินเข้ามา รอแอดมินตรวจสอบ ----
    await sendTopupToDiscord(env, {
      id: rows && rows[0] && rows[0].id,
      amount,
      user,
      slipUrl,
    });

    return json({ ok: true, id: (rows && rows[0] && rows[0].id) || null, note: fallbackReason ? 'ກວດອັດຕະໂນມັດບໍ່ໄດ້ — ສົ່ງໃຫ້ແອດມິນກວດ [' + fallbackReason.slice(0, 60) + ']' : null });
  } catch (err) {
    console.error('handleTopupConfirm failed:', err);
    await deleteTopupSlip(env, slipUrl); // บันทึกไม่สำเร็จ -> ไม่ทิ้งไฟล์ค้างใน Storage
    return json({ error: 'ບັນທຶກລາຍການເຕີມເງິນບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 502);
  }
}


/* ---------- ເຕີມເງິນອັດຕະໂນມັດ: ກວດສະລິບ BCEL ດ້ວຍ topup.com.la  POST /v1/slip/check ----------
   secret ທີ່ຕ້ອງຕັ້ງ:  wrangler secret put TOPUP_API_KEY   (key ດຽວກັບ API ເຕີມເກມ)
   ຕົວເລືອກ (vars/secret): SLIP_RECEIVER_ACCOUNT = 4 ຕົວທ້າຍບັນຊີຮ້ານ (ແນະນຳໃຫ້ຕັ້ງ), SLIP_MAX_AGE_HOURS (ເລີ່ມຕົ້ນ 24)
   ເງື່ອນໄຂອະນຸມັດ (ຕາມເອກະສານ): found && checks.amount !== false && checks.account !== false && previous_checks === 0
   ຄ່າກວດ 100 ₭/ຄັ້ງ ຫັກຈາກຍອດ topup.com.la ຂອງຮ້ານ — ຈຳກັດ 10 ຄັ້ງ/ຊົ່ວໂມງ/ລູກຄ້າ ກັນຖືກຍິງໃຫ້ເສຍເງິນ */
async function callSlipApi(env, { qr, ref }, expectAmount) {
  const body = { expect_amount: expectAmount };
  if (qr) body.qr = qr; else body.ref = ref;
  // ບໍ່ສົ່ງ expect_account: ສະລິບ BCEL ເຊື່ອງເລກບັນຊີ ເຫັນພຽງ 3 ຕົວທ້າຍ (xxxxx907) ຈຶ່ງທຽບ 4 ຕົວບໍ່ໄດ້ -> ກວດເອງດ້ານລຸ່ມ
  const doCall = async () => {
    const res = await fetch('https://api.topup.com.la/v1/slip/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': env.TOPUP_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000), // ตามเอกสาร: timeout 25 วินาที
    });
    const j = await res.json().catch(() => null);
    return { status: res.status, json: j };
  };
  let r = await doCall();
  // 503 SLIP_UNAVAILABLE = ระบบตรวจสลิปของผู้ให้บริการล่มชั่วคราว "ไม่คิดเงิน" (ตามข้อความของ API) -> ลองใหม่ 2 ครั้งสั้นๆ
  // ก่อนจะส่งให้แอดมินกวดเอง (เดิมล้มเลยทันที ทำให้ลูกค้าที่โชคร้ายเจอช่วงล่มวูบเดียวต้องรอแอดมินทั้งที่สลิปปกติ)
  // ลองซ้ำเฉพาะกรณีที่ API ตอบมาชัดว่าไม่คิดเงิน (ไม่ลองซ้ำเมื่อ timeout/exception เพราะอาจถูกหักเงินไปแล้ว)
  for (const waitMs of [1500, 3000, 5000, 8000]) {
    if (!(r.status === 503 || (r.json && r.json.code === 'SLIP_UNAVAILABLE'))) break;
    console.error('slip api 503, retry in', waitMs, 'ms');
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    r = await doCall();
  }
  return r;
}

// ອ່ານເວລາໃນສະລິບໄດ້ຫຼາຍຮູບແບບ (ເວລາລາວ UTC+7 ຖ້າບໍ່ບອກ timezone): "21/11/2026 22:19:34", "21/11/2026 22:19",
// "2026-11-21 22:19:34", "2026-11-21T22:19:34+07:00", ຕົວເລກ epoch (ວິນາທີ/ມິນລິວິນາທີ) -> ms ຫຼື null ຖ້າອ່ານບໍ່ໄດ້
function parseSlipTime(t) {
  if (t === null || t === undefined || t === '') return null;
  if (typeof t === 'number' || /^\d{10,13}$/.test(String(t).trim())) {
    const n = Number(t);
    return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : null;
  }
  const str = String(t).trim();
  let m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(str);
  let iso = null;
  if (m) {
    const p = (x) => String(x).padStart(2, '0');
    iso = `${m[3]}-${p(m[2])}-${p(m[1])}T${p(m[4])}:${m[5]}:${m[6] || '00'}+07:00`;
  } else {
    m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(str);
    if (m) {
      let tz = m[7] || '+07:00';
      if (/^[+-]\d{4}$/.test(tz)) tz = tz.slice(0, 3) + ':' + tz.slice(3);
      iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}${tz}`;
    }
  }
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/* ຄືນ {response} = ຕອບ error ທັນທີ | {rows,status,note} = ບັນທຶກແລ້ວ | {fallback:true} = ໃຫ້ແອດມິນກວດ */
async function handleAutoSlipTopup(env, { user, amount, slip, slipUrl, qr, ref }) {
  if (!env.TOPUP_API_KEY) return { fallback: true, reason: 'no TOPUP_API_KEY' };
  // ເລກອ້າງອີງ: ຕົວເລກ ຫຼື ຕົວອັກສອນ+ຕົວເລກ (ເຊັ່ນ 202611221740117 ຫຼື Ticket BFTQ1B9FGXRV) — ຕັດຊ່ອງວ່າງ/ຂີດອອກກ່ອນກວດ
  if (ref) ref = String(ref).replace(/[\s-]+/g, '');
  if (!qr && !(ref && /^[A-Za-z0-9]{6,40}$/.test(ref))) return { fallback: true, reason: 'no QR and ref missing/invalid format' };

  // ---- fail-closed: ຕ້ອງຕັ້ງບັນຊີ/ຊື່ຜູ້ຮັບຢ່າງໜ້ອຍອັນໃດອັນໜຶ່ງ ບໍ່ຢ່າງນັ້ນສະລິບທີ່ໂອນເຂົ້າບັນຊີ BCEL ຂອງໃຜກໍ່ຜ່ານໄດ້ ----
  const wants = String(env.SLIP_RECEIVER_ACCOUNT || '').split(',').map((x) => x.replace(/\D/g, '').slice(-2)).filter((x) => x.length === 2);
  const wantNames = String(env.SLIP_RECEIVER_NAME || '').split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
  if (!wants.length && !wantNames.length) { console.error('slip auto disabled: set SLIP_RECEIVER_ACCOUNT / SLIP_RECEIVER_NAME'); return { fallback: true, reason: 'receiver config missing' }; }
  // ບໍ່ມີ KV = ຈຳກັດຈຳນວນຄັ້ງບໍ່ໄດ້ = ອາດຖືກຍິງໃຫ້ເສຍ 100 ₭/ຄັ້ງ -> ໃຫ້ແອດມິນກວດແທນ
  if (!env.SESSIONS) return { fallback: true, reason: 'no KV SESSIONS' };

  // ຈຳກັດຈຳນວນຄັ້ງກວດຕໍ່ລູກຄ້າ (ແຕ່ລະຄັ້ງເສຍ 100 ₭)
  const kvKey = `slipchk:${user.id}`;
  {
    const n = Number(await env.SESSIONS.get(kvKey)) || 0;
    if (n >= 10) return { response: json({ error: 'ກວດສະລິບຫຼາຍເກີນໄປ ລອງໃໝ່ພາຍຫຼັງ 1 ຊົ່ວໂມງ' }, 429) };
    await env.SESSIONS.put(kvKey, String(n + 1), { expirationTtl: 3600 });
  }

  let r;
  try { r = await callSlipApi(env, { qr, ref: ref && ref.replace(/\s+/g, '') }, Math.round(amount)); }
  catch (e) { console.error('slip api error', e); return { fallback: true, reason: 'api exception: ' + String(e && e.message || e).slice(0, 80) }; }

  // QR ທີ່ອ່ານໄດ້ໃຊ້ບໍ່ໄດ້ (400 / ບໍ່ພົບ) ແຕ່ລູກຄ້າພິມເລກອ້າງອີງໄວ້ນຳ -> ລອງດ້ວຍເລກອ້າງອີງອີກຄັ້ງ
  if (qr && ref && /^[A-Za-z0-9]{6,40}$/.test(ref) &&
      (r.status === 400 || r.status === 503 || (r.json && r.json.ok && r.json.data && r.json.data.found === false))) {
    try { r = await callSlipApi(env, { qr: '', ref }, Math.round(amount)); }
    catch (e) { console.error('slip api retry error', e); }
  }
  const j = r.json;
  if (r.status === 400) return { response: json({ error: 'ສະລິບບໍ່ຖືກຕ້ອງ (ບໍ່ແມ່ນ QR ສະລິບ BCEL ຫຼື ເລກອ້າງອີງຜິດ)' }, 422) };
  if (!j || !j.ok || !j.data) {
    console.error('slip api not ok', r.status, JSON.stringify(j));
    return { fallback: true, reason: 'api http ' + r.status, debug: JSON.stringify(j).slice(0, 700) }; // 401/402/403/429/503/ອື່ນໆ -> ໃຫ້ແອດມິນກວດແທນ
  }
  const d = j.data;
  if (!d.found) return { response: json({ error: 'ບໍ່ພົບສະລິບນີ້ໃນລະບົບທະນາຄານ' }, 422) };
  if (Number(d.previous_checks) > 0) return { response: json({ error: 'ສະລິບໃບນີ້ຖືກໃຊ້ແລ້ວ' }, 409) };
  const checks = d.checks || {};
  // ກວດບັນຊີຜູ້ຮັບເອງ: API ສົ່ງເລກບັນຊີມາເຊື່ອງໄວ້ (010-12-XXXXXX07) ເຫັນພຽງ 2 ຕົວທ້າຍ -> ທຽບ 2 ຕົວທ້າຍ
  // (ຮອງຮັບຫຼາຍບັນຊີ ຄັ່ນດ້ວຍ , ເຊັ່ນ 5907,1234) ແລະ ຖ້າຕັ້ງ SLIP_RECEIVER_NAME ຈະທຽບຊື່ຜູ້ຮັບຄູ່ກັນ (ປອດໄພກວ່າ)
  const gotAcc = String(d.receiver_account || '').replace(/\D/g, '');
  const gotName = String(d.receiver_name || '').trim().toUpperCase();
  if (wants.length) {
    if (gotAcc.length < 2) return { fallback: true, reason: 'api no receiver_account', debug: JSON.stringify(d).slice(0, 700) }; // API ບໍ່ສົ່ງບັນຊີຜູ້ຮັບມາ -> ໃຫ້ແອດມິນກວດ
    if (!wants.includes(gotAcc.slice(-2))) {
      console.error('receiver mismatch', d.receiver_account, 'want', wants.join(','));
      return { response: json({ error: 'ເງິນບໍ່ໄດ້ໂອນເຂົ້າບັນຊີຂອງຮ້ານ' }, 422) };
    }
  }
  if (wantNames.length) {
    if (!gotName) return { fallback: true, reason: 'api no receiver_name', debug: JSON.stringify(d).slice(0, 700) };
    if (!wantNames.some((n) => gotName.includes(n))) {
      console.error('receiver name mismatch', d.receiver_name, 'want', wantNames.join(','));
      return { response: json({ error: 'ເງິນບໍ່ໄດ້ໂອນເຂົ້າບັນຊີຂອງຮ້ານ' }, 422) };
    }
  }
  if (checks.account === false) return { response: json({ error: 'ເງິນບໍ່ໄດ້ໂອນເຂົ້າບັນຊີຂອງຮ້ານ' }, 422) };

  const slipRef = String(d.ref || '');
  if (!slipRef) return { fallback: true, reason: 'api no ref', debug: JSON.stringify(d).slice(0, 700) };

  const maxAgeMs = (Number(env.SLIP_MAX_AGE_HOURS) || 24) * 3600 * 1000;
  const t = parseSlipTime(d.time);
  // ເວລາອ່ານບໍ່ໄດ້ -> ບໍ່ຖືວ່າເກົ່າ (ຍັງມີ ຍອດ/ບັນຊີຜູ້ຮັບ/ຊື່/ເລກອ້າງອີງບໍ່ຊ້ຳ ປ້ອງກັນຢູ່) ແຕ່ບັນທຶກ log ແລະແຈ້ງໃນ Discord
  if (t === null) console.error('slip time unparsed:', JSON.stringify(d.time));
  const tooOld = t !== null && Date.now() - t > maxAgeMs;
  const amountOk = checks.amount !== false && Number(d.amount) === Math.round(amount);
  // ລູກຄ້າພິມເລກເອງ (ບໍ່ມີ QR) ສ່ຽງໃຊ້ເລກຈາກສະລິບຄົນອື່ນ -> ຍອດເກີນເພດານ ໃຫ້ແອດມິນກວດ (ຕັ້ງ SLIP_REF_AUTO_MAX ໄດ້)
  const refCap = Number(env.SLIP_REF_AUTO_MAX) || 500000;
  const refOverCap = !qr && Math.round(amount) > refCap;

  let rows;
  try {
    rows = await supabaseInsert(env, 'topup_requests', {
      user_id: user.id, user_email: user.email || null, amount,
      slip_url: slipUrl, status: 'pending', method: 'auto', slip_ref: slipRef,
    });
  } catch (e) {
    if (/23505|duplicate key/i.test(String(e.message))) {
      return { response: json({ error: 'ສະລິບໃບນີ້ຖືກໃຊ້ເຕີມເງິນແລ້ວ' }, 409) };
    }
    throw e;
  }

  if (!amountOk || tooOld || refOverCap) {
    return { rows, status: 'pending', note: !amountOk ? 'ຍອດໃນສະລິບບໍ່ຕົງກັບທີ່ເລືອກ — ສົ່ງໃຫ້ແອດມິນກວດ' : refOverCap ? 'ຍອດສູງ — ສົ່ງໃຫ້ແອດມິນກວດ' : 'ສະລິບເກົ່າເກີນໄປ — ສົ່ງໃຫ້ແອດມິນກວດ' };
  }

  // ຜ່ານຄົບ -> ໃຊ້ logic atomic ເດີມ (ຈອງ pending -> approved ແລ້ວບວກກະເປົ໋າ ຄັ້ງດຽວ)
  const id = rows[0] && rows[0].id;
  const ap = await applyTopupDecision(env, id, 'approved');
  if (ap.status === 200) {
    // เติมออโต้ผ่านแล้ว = ตรวจเสร็จ ไม่ต้องใช้สลิปอีก -> ลบทิ้งทันที (ไม่รอ 24 ชม.; ที่เก็บ 24 ชม. ใช้เฉพาะรายการที่แอดมินกดในดิส)
    await deleteTopupSlip(env, slipUrl, id);
    try {
      await sendDiscordAlert(env, {
        title: '🤖 ເຕີມເງິນອັດຕະໂນມັດ (ກວດສະລິບຜ່ານ)', color: 0x3498db,
        fields: [
          { name: 'ລູກຄ້າ', value: user.email || '-', inline: true },
          { name: 'ຈຳນວນເງິນ', value: `${Number(amount).toLocaleString()} ກີບ`, inline: true },
          { name: 'ref', value: slipRef.slice(0, 40), inline: false },
          { name: 'ວິທີກວດ', value: (qr ? 'QR' : 'ພິມເລກອ້າງອີງເອງ') + (t === null ? ' · ເວລາໃນສະລິບອ່ານບໍ່ໄດ້' : ''), inline: true },
        ],
      });
    } catch { /* ຂ້າມ */ }
    return { rows, status: 'approved' };
  }
  return { rows, status: 'pending', note: 'ເຕີມອັດຕະໂນມັດບໍ່ສຳເລັດ — ສົ່ງໃຫ້ແອດມິນກວດ' };
}

/* ---------- 9) GET /api/topup/history ----------
   ໜ້າ "ປະຫວັດເຕີມເງິນ" (topup-history.html) ຮຽກຈຸດນີ້ ເພື່ອເອົາລາຍການເຕີມເງິນ
   ຂອງລູກຄ້າຄົນທີ່ login ຢູ່ເທົ່ານັ້ນມາໂຊວ໌ — ໃຊ້ service_role key ຝັ່ງ Worker
   ດຶງຈາກ topup_requests ແລ້ວກັ່ນຕອງດ້ວຍ user_id ຂອງ session ນີ້ຄືກັນ (ບໍ່ໄດ້ໃຫ້
   ລູກຄ້າຮ້ອງ Supabase ຕົງໆເລີຍ ຄືກັນກັບຈຸດອື່ນໆໃນໄຟລ໌ນີ້) */
async function handleTopupHistory(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }

  try {
    const rows = await supabaseSelect(env, 'topup_requests', {
      // viewed_at: ຄໍລໍາໃໝ່ (ເບິ່ງ migration_add_topup_viewed_at.sql) — ໃຊ້ບອກຝັ່ງ
      // ລູກຄ້າແບບ realtime ວ່າແອດມິນເປີດເບິ່ງສະລິບຢູ່ ກ່ອນຈະຢືນຢັນ/ປະຕິເສດ
      select: 'id,ref_no,amount,status,slip_url,created_at,viewed_at',
      user_id: `eq.${user.id}`,
      order: 'created_at.desc',
      limit: '200',
    });
    return json({ ok: true, items: rows || [] });
  } catch (err) {
    console.error('handleTopupHistory failed:', err);
    return json({ error: 'ດຶງປະຫວັດການເຕີມເງິນບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 502);
  }
}

/* ---------- 10) POST /api/orders/create ----------
   ລູກຄ້າ (ຕ້ອງ login) ກົດ "ຊື້ເລີຍ" ໃນ category.html — ກ່ອນໜ້ານີ້ປຸ່ມນີ້ພຽງແຕ່ໂຊວ໌ alert
   ບອກວ່າລະບົບຍັງບໍ່ເປີດໃຫ້ນຳໃຊ້ (ເບິ່ງ category.js) ຍັງບໍ່ມີການສັ່ງຊື້ຈິງເກີດຂຶ້ນເລີຍ
   ຕອນນີ້: ຮຽກ RPC "purchase_product" (ຕ້ອງສ້າງໄວ້ໃນ Supabase ກ່ອນ — ເບິ່ງ README/ຄຳແນະນຳ
   SQL ທ້າຍໂປຣເຈັກ) ເຊິ່ງເຮັດວຽກແບບ atomic ໃນ transaction ດຽວ: ລ໋ອກແຖວສິນຄ້າ/ກະເປົາເງິນ,
   ເບິ່ງຍອດເງິນພຽງພໍບໍ່, ດຶງລະຫັດສິນຄ້າທີ່ຍັງບໍ່ຖືກໃຊ້ 1 ລະຫັດ, ຫັກເງິນ, ບັນທຶກແຖວໃໝ່ໃນ
   ຕາຕະລາງ orders — ຖ້າຂັ້ນຕອນໃດລົ້ມເຫລວ ຈະ rollback ທັງໝົດ (ບໍ່ຫັກເງິນ/ບໍ່ອອກລະຫັດຊ້ຳ) */
async function handleOrderCreate(request, env, ctx) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // อ่าน session พลาด (เช่น KV/Supabase สะดุด) ต้องไม่ทำให้ทั้ง route crash — ตอบ 503 ให้ลองใหม่ (ยังไม่ได้แตะเงิน/สต็อก)
  let user;
  try {
    user = await getSessionUser(request, env);
  } catch (err) {
    console.error('handleOrderCreate: read session failed:', err);
    return json({ error: 'ສັ່ງຊື້ບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ (ຍັງບໍ່ໄດ້ຫັກເງິນ)', retryable: true }, 503);
  }
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນສັ່ງຊື້', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(
      { error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (ເບິ່ງ wrangler.toml + wrangler secret)' },
      500
    );
  }

  let body = {};
  try { body = await request.json(); } catch { /* productId จะเป็น undefined แล้วโดน validate ด้านล่าง */ }

  const productId = body.productId ? String(body.productId) : null;
  const durationId = body.durationId ? String(body.durationId) : null;
  if (!productId) {
    return json({ error: 'ບໍ່ພົບສິນຄ້າທີ່ຕ້ອງການຊື້' }, 400);
  }

  // ໂຄ້ດສ່ວນຫຼຸດ (ບໍ່ບັງຄັບ) — ການຄິດສ່ວນຫຼຸດ/ນັບສິດຈິງເຮັດໃນ purchase_product (SQL) ທັງໝົດ
  // ຝັ່ງນີ້ກວດແຕ່ຮູບແບບຂໍ້ຄວາມ ແລ້ວສົ່ງຕໍ່ເທົ່ານັ້ນ
  let couponCode = null;
  if (body.couponCode !== undefined && body.couponCode !== null && String(body.couponCode).trim() !== '') {
    couponCode = String(body.couponCode).trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,32}$/.test(couponCode)) {
      return json({ error: 'ໂຄ້ດສ່ວນຫຼຸດບໍ່ຖືກຕ້ອງ ຫຼືໝົດອາຍຸແລ້ວ' }, 400);
    }
  }

  // ຂໍ້ຄວາມ error ຈາກ RAISE EXCEPTION ໃນ RPC (ເບິ່ງ SQL ທ້າຍໄຟລ໌) -> ຂໍ້ຄວາມພາສາລາວທີ່ໂຊວ໌ໃຫ້ລູກຄ້າ
  const ERROR_LABEL = {
    PRODUCT_NOT_FOUND: 'ບໍ່ພົບສິນຄ້ານີ້ (ອາດຖືກລຶບ/ເຊື່ອງໄປແລ້ວ)',
    PRODUCT_PAUSED: 'ສິນຄ້ານີ້ຢຸດຂາຍຊົ່ວຄາວ',
    DURATION_NOT_FOUND: 'ບໍ່ພົບໄລຍະເວລາທີ່ເລືອກ',
    INSUFFICIENT_BALANCE: 'ຍອດເງິນໃນກະເປົາບໍ່ພຽງພໍ ກະລຸນາເຕີມເງິນກ່ອນ',
    OUT_OF_STOCK: 'ສິນຄ້ານີ້ໝົດສະຕັອກແລ້ວ',
    COUPON_INVALID: 'ໂຄ້ດສ່ວນຫຼຸດບໍ່ຖືກຕ້ອງ ຫຼືໝົດອາຍຸແລ້ວ',
    COUPON_USER_LIMIT: 'ທ່ານໃຊ້ໂຄ້ດນີ້ຄົບສິດແລ້ວ',
    COUPON_LIMIT: 'ໂຄ້ດນີ້ຖືກໃຊ້ຄົບຈຳນວນບັນຊີແລ້ວ',
    COUPON_RESELLER: 'ຕົວແທນບໍ່ສາມາດໃຊ້ໂຄ້ດສ່ວນຫຼຸດໄດ້',
  };

  try {
    const rows = await supabaseRpcStrict(env, 'purchase_product', {
      p_user_id: user.id,
      p_user_email: user.email || null,
      p_product_id: productId,
      p_duration_id: durationId,
      p_coupon_code: couponCode,
    });

    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row || !row.order_id) {
      return json({ error: 'ສັ່ງຊື້ບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 502);
    }

    whBg(ctx, whCheckStock(env, productId));
    return json({ ok: true, orderId: row.order_id, code: row.code });
  } catch (err) {
    const msg = String((err && err.message) || '');
    const matchedKey = Object.keys(ERROR_LABEL).find((key) => msg.includes(key));
    console.error('handleOrderCreate failed:', err);
    whBg(ctx, whNotifyPurchaseFail(env, { userId: user.id, email: user.email, productId, durationId, reason: whReasonFromKey(matchedKey), detail: matchedKey ? '' : msg }));
    return json({ error: matchedKey ? ERROR_LABEL[matchedKey] : 'ສັ່ງຊື້ບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ', code: matchedKey || null }, matchedKey === 'INSUFFICIENT_BALANCE' || matchedKey === 'OUT_OF_STOCK' || (matchedKey && matchedKey.startsWith('COUPON_')) ? 400 : 502);
  }
}

/* ---------- 10b) POST /api/coupons/validate  { code } ----------
   ລູກຄ້າ (ຕ້ອງ login) ກົດປຸ່ມ "ໃຊ້ໂຄ້ດ" ໃນ product.html — ກວດວ່າໂຄ້ດໃຊ້ໄດ້ບໍ ແລະ ບັນຊີນີ້ເຫຼືອສິດໃຊ້ຈັກຄັ້ງ
   (ກວດແບບດຽວກັນກັບ purchase_product ແຕ່ "ບໍ່ນັບສິດ" — ການນັບສິດຈິງເກີດຕອນຊື້ສຳເລັດເທົ່ານັ້ນ)
   ຕາຕະລາງ coupons/coupon_redemptions ຖືກ revoke ຈາກ anon/authenticated ແລ້ວ ອ່ານໄດ້ສະເພາະ service_role (Worker ນີ້)
   ກັນເດົາໂຄ້ດ: ຈຳກັດ 12 ຄັ້ງ/ນາທີ/ບັນຊີ (ເກັບໃນ KV, best-effort) */
async function handleCouponValidate(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນໃຊ້ໂຄ້ດສ່ວນຫຼຸດ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json(
      { error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (ເບິ່ງ wrangler.toml + wrangler secret)' },
      500
    );
  }

  let body = {};
  try { body = await request.json(); } catch { /* code ຈະເປັນຄ່າວ່າງ ແລ້ວຖືກ validate ດ້ານລຸ່ມ */ }

  const INVALID = 'ໂຄ້ດບໍ່ຖືກຕ້ອງ ຫຼືໝົດອາຍຸແລ້ວ';
  const code = String(body.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,32}$/.test(code)) return json({ error: INVALID }, 404);

  // ຕົວແທນ (reseller) ໃຊ້ໂຄ້ດສ່ວນຫຼຸດບໍ່ໄດ້ — ກວດຈາກ is_active_reseller ໃນ Supabase (ຕົວຕັດສິນຈິງຢູ່ purchase_product ອີກຊັ້ນ)
  try {
    const isReseller = await supabaseRpcStrict(env, 'is_active_reseller', { p_user_id: user.id });
    if (isReseller === true) return json({ error: 'ຕົວແທນບໍ່ສາມາດໃຊ້ໂຄ້ດສ່ວນຫຼຸດໄດ້', resellerBlocked: true }, 403);
  } catch (err) {
    console.error('handleCouponValidate reseller check failed:', err); // ກວດບໍ່ໄດ້ ບໍ່ຂັດຂວາງ — purchase_product ຈະກວດຊ້ຳຕອນຊື້
  }

  try {
    const rlKey = `cpnrl:${user.id}:${Math.floor(Date.now() / 60000)}`;
    const tries = parseInt((await env.SESSIONS.get(rlKey)) || '0', 10) || 0;
    if (tries >= 12) return json({ error: 'ລອງໂຄ້ດຫຼາຍເກີນໄປ ກະລຸນາລໍຖ້າ 1 ນາທີ ແລ້ວລອງໃໝ່' }, 429);
    await env.SESSIONS.put(rlKey, String(tries + 1), { expirationTtl: 120 });
  } catch (err) {
    console.error('handleCouponValidate rate-limit failed:', err); // KV ມີບັນຫາ ບໍ່ຄວນຂັດຂວາງລູກຄ້າ
  }

  try {
    const rows = await supabaseSelect(env, 'coupons', {
      select: 'code,type,value,active,max_accounts,uses_per_account,expires_at',
      code: `eq.${code}`,
      limit: '1',
    });
    const c = rows && rows[0];
    const expired = c && c.expires_at && new Date(c.expires_at).getTime() <= Date.now();
    if (!c || !c.active || expired) return json({ error: INVALID }, 404);

    const mine = await supabaseSelect(env, 'coupon_redemptions', {
      select: 'id',
      code: `eq.${code}`,
      user_id: `eq.${user.id}`,
    });
    const userUses = Array.isArray(mine) ? mine.length : 0;
    const remaining = Number(c.uses_per_account) - userUses;
    if (remaining <= 0) return json({ error: 'ທ່ານໃຊ້ໂຄ້ດນີ້ຄົບສິດແລ້ວ' }, 400);

    // ບັນຊີໃໝ່ (ຍັງບໍ່ເຄີຍໃຊ້ໂຄ້ດນີ້) ຕ້ອງຍັງມີໂຄວຕ້າ "ຈຳນວນບັນຊີ" ເຫຼືອ — ກົດດຽວກັນກັບ COUPON_LIMIT ໃນ SQL
    if (userUses === 0 && c.max_accounts != null) {
      const st = await supabaseSelect(env, 'coupon_stats', { select: 'accounts_used', code: `eq.${code}` });
      const used = st && st[0] ? Number(st[0].accounts_used) : 0;
      if (used >= Number(c.max_accounts)) return json({ error: 'ໂຄ້ດນີ້ຖືກໃຊ້ຄົບຈຳນວນບັນຊີແລ້ວ' }, 400);
    }

    return json({ ok: true, code: c.code, type: c.type, value: Number(c.value), remaining });
  } catch (err) {
    console.error('handleCouponValidate failed:', err);
    return json({ error: 'ກວດໂຄ້ດບໍ່ສຳເລັດ ລອງໃໝ່ພາຍຫຼັງ' }, 502);
  }
}

/* ---------- 11) GET /api/orders/history ----------
   ໜ້າ "ປະຫວັດການສັ່ງຊື້" (orders.html) ຮຽກຈຸດນີ້ ເພື່ອເອົາລາຍການສັ່ງຊື້ຂອງລູກຄ້າຄົນທີ່
   login ຢູ່ເທົ່ານັ້ນມາໂຊວ໌ — ຄືກັນກັບ handleTopupHistory ແຕ່ອ່ານຈາກຕາຕະລາງ orders ແທນ */
async function handleOrdersHistory(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }

  try {
    const rows = await supabaseSelect(env, 'orders', {
      select: 'id,ref_no,product_name,duration_label,price,code,status,created_at',
      user_id: `eq.${user.id}`,
      order: 'created_at.desc',
      limit: '200',
    });

    // orders ไม่มีคอลัมน์รูปสินค้า -> join กับ products ด้วย product_name (เหมือน handleRecentPurchases)
    // ถ้าดึงรูปไม่สำเร็จ/สินค้าถูกลบไปแล้ว ก็แค่ไม่มี image_url (หน้าบ้านจะโชว์รูปสำรอง) ไม่ทำให้ประวัติพัง
    let imageByName = new Map();
    let linksByName = new Map();
    try {
      const products = await supabaseSelect(env, 'products', { select: 'id,name,image_url' });
      imageByName = new Map((products || []).map((p) => [p.name, p.image_url || null]));

      // ລິ້ງໂບນັດຂອງສິນຄ້າ (ຕາຕະລາງ product_links ທີ່ແອັດມິນເພີ່ມ) — ສົ່ງໃຫ້ສະເພາະລູກຄ້າທີ່ມີອໍເດີສິນຄ້ານີ້ແລ້ວເທົ່ານັ້ນ
      // (endpoint ນີ້ອ່ານສະເພາະ orders ຂອງຜູ້ໃຊ້ຄົນນັ້ນ) ຖ້າດຶງບໍ່ໄດ້ ປະຫວັດກໍ່ຍັງສະແດງຕາມປົກກະຕິ
      try {
        const allLinks = await supabaseSelect(env, 'product_links', {
          select: 'product_id,label,url,sort_order',
          order: 'sort_order.asc',
        });
        const linksByProductId = new Map();
        (allLinks || []).forEach((l) => {
          if (!l || !l.url) return;
          if (!linksByProductId.has(l.product_id)) linksByProductId.set(l.product_id, []);
          linksByProductId.get(l.product_id).push({ label: l.label || '', url: l.url });
        });
        (products || []).forEach((p) => {
          const ls = linksByProductId.get(p.id);
          if (ls && ls.length) linksByName.set(p.name, ls);
        });
      } catch (e) {
        console.error('handleOrdersHistory: product links unavailable:', e);
      }
    } catch (e) {
      console.error('handleOrdersHistory: product images unavailable:', e);
    }
    const items = (rows || []).map((r) => ({
      ...r,
      image_url: imageByName.get(r.product_name) || null,
      links: linksByName.get(r.product_name) || [],
    }));
    return json({ ok: true, items });
  } catch (err) {
    console.error('handleOrdersHistory failed:', err);
    return json({ error: 'ດຶງປະຫວັດການສັ່ງຊື້ບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 502);
  }
}

/* ---------- 12) GET /api/account/stats ----------
   ຍັງບໍ່ມີໜ້າໃດເອີ້ນໃຊ້ຢູ່ຕອນນີ້ (ໜ້າໂປຣໄຟລ໌ເກົ່າຖືກລຶບອອກໄປແລ້ວ) — ເກັບ endpoint ນີ້ໄວ້ເຜື່ອ
   ພາຍຫຼັງເຮັດໜ້າບັນຊີຄືນມາ. ເດີມ endpoint ນີ້ບໍ່ມີຢູ່ຈິງ (fetch ແລ້ວໄດ້ 404 ຄືນຄ່າ 0
   ຕະຫຼອດ) ຕອນນີ້ຄິດໄລ່ຈາກຕາຕະລາງ orders ຈິງຂອງລູກຄ້າຄົນນັ້ນ */
async function handleAccountStats(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ ordersCompleted: 0, totalSpent: 0 });
  }

  try {
    const rows = await supabaseSelect(env, 'orders', {
      select: 'price,status',
      user_id: `eq.${user.id}`,
      status: 'eq.completed',
      limit: '10000',
    });
    const items = rows || [];
    const totalSpent = items.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
    return json({ ordersCompleted: items.length, totalSpent });
  } catch (err) {
    console.error('handleAccountStats failed:', err);
    return json({ ordersCompleted: 0, totalSpent: 0 });
  }
}

/* ---------- 13) GET /api/account/reseller-status ----------
   ຍັງບໍ່ມີໜ້າໃດເອີ້ນໃຊ້ຢູ່ຕອນນີ້ (ເກັບໄວ້ເຜື່ອພາຍຫຼັງ) — ໃຊ້ເບິ່ງວ່າຄົນທີ່ login ຢູ່ ເປັນຕົວແທນຢູ່ບໍ່ (ແລະລະດັບ/ໂຄວຕ້າ/
   ວັນໝົດອາຍຸ) — ອ່ານຈາກ reseller_status ດ້ວຍ service_role key (ຕາຕະລາງນີ້ບໍ່ໄດ້ເປີດໃຫ້ browser
   ອ່ານກົງໆ) ຄືນ status: null ຖ້າຍັງບໍ່ເຄີຍ redeem ຄີຍ໌ຕົວແທນເລີຍ */
async function handleResellerStatusGet(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ ok: true, status: null });
  }

  try {
    const rows = await supabaseSelect(env, 'reseller_status', {
      select: 'is_reseller,duration_type,period_start,period_end,quota_target,discount_percent,display_name,use_shared_price',
      user_id: `eq.${user.id}`,
      limit: '1',
    });
    const row = Array.isArray(rows) && rows[0] ? rows[0] : null;

    // ລາຄາສະເພາະຕົວແທນຄົນນີ້ (ແອດມິນຕັ້ງແຍກຕໍ່ຄົນ) — ຕາຕະລາງ reseller_custom_prices
    // ຖ້າຍັງບໍ່ໄດ້ແລ່ນ agent-custom-prices.sql ຕາຕະລາງຈະບໍ່ມີ -> ຂ້າມໄປ (ໃຊ້ລາຄາຕົວແທນທົ່ວໄປຕາມເດີມ)
    let customPrices = [];
    if (row && row.is_reseller) {
      try {
        const cp = await supabaseSelect(env, 'reseller_custom_prices', {
          select: 'scope_key,price',
          user_id: `eq.${user.id}`,
        });
        customPrices = Array.isArray(cp) ? cp : [];
      } catch (err) {
        console.error('reseller custom prices load skipped:', err);
      }
    }
    // group2 = ตัวแทนที่แอดมินตั้งชื่อให้แล้ว (ได้ราคา reseller_price_2) — ไม่ส่งชื่อจริงออกไป
    const status = row ? { ...row, group2: !!(row.display_name && String(row.display_name).trim()) } : null;
    if (status) delete status.display_name;
    return json({ ok: true, status, customPrices });
  } catch (err) {
    console.error('handleResellerStatusGet failed:', err);
    return json({ ok: true, status: null });
  }
}

/* ---------- POST /api/topup/redeem-code  { code } ----------
   โค้ดเติมเงินฟรี: จองสิทธิ์ผ่าน RPC claim_topup_code (atomic, 1 บัญชีต่อ 1 โค้ด) แล้วเติมเงินด้วย admin_adjust_balance
   ถ้าเติมไม่สำเร็จจะคืนสิทธิ์ผ่าน unclaim_topup_code · ตาราง/ฟังก์ชันอยู่ใน sql/topup_codes.sql */
async function handleRedeemTopupCode(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const user = await getSessionUser(request, env);
  if (!user) return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }
  let body = {};
  try { body = await request.json(); } catch { /* ว่าง -> โดน validate ด้านล่าง */ }
  const code = body.code ? String(body.code).trim().toUpperCase() : '';
  if (!code) return json({ error: 'ກະລຸນາໃສ່ໂຄ້ດ' }, 400);
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return json({ error: 'ຮູບແບບໂຄ້ດບໍ່ຖືກຕ້ອງ' }, 400);

  const rlKey = `topupcodelimit:${user.id}`;
  if (await isRateLimited(env, rlKey, 10, 15 * 60)) {
    return json({ error: 'ລອງໃສ່ໂຄ້ດຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 15 ນາທີແລ້ວລອງໃໝ່' }, 429);
  }
  const ERROR_LABEL = {
    CODE_NOT_FOUND: 'ບໍ່ພົບໂຄ້ດນີ້ ກະລຸນາກວດສອບອີກຄັ້ງ',
    CODE_EXPIRED: 'ໂຄ້ດນີ້ໝົດອາຍຸແລ້ວ',
    CODE_USED_UP: 'ໂຄ້ດນີ້ຖືກໃຊ້ຄົບຈຳນວນແລ້ວ',
    CODE_ALREADY_USED: 'ທ່ານໃຊ້ໂຄ້ດນີ້ໄປແລ້ວ',
  };
  const uid = String(user.id);
  let amount;
  try {
    amount = Number(await supabaseRpcStrict(env, 'claim_topup_code', { p_user_id: uid, p_code: code }));
  } catch (err) {
    const msg = String((err && err.message) || '');
    const key = Object.keys(ERROR_LABEL).find((k) => msg.includes(k));
    await bumpRateLimit(env, rlKey, 15 * 60);
    if (!key) console.error('claim_topup_code failed:', err);
    return json({ error: key ? ERROR_LABEL[key] : 'ໃຊ້ໂຄ້ດບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, key ? 400 : 500);
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    await supabaseRpc(env, 'unclaim_topup_code', { p_user_id: uid, p_code: code });
    return json({ error: 'ໃຊ້ໂຄ້ດບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 500);
  }
  try {
    await supabaseRpcStrict(env, 'admin_adjust_balance', {
      p_user_id: user.id, p_delta: amount, p_reason: 'ໂຄ້ດເຕີມເງິນຟຣີ: ' + code, p_admin: 'topup-code', p_email: user.email || null,
    });
  } catch (err) {
    console.error('redeem topup code: adjust balance failed:', err);
    await supabaseRpc(env, 'unclaim_topup_code', { p_user_id: uid, p_code: code });
    return json({ error: 'ເຕີມເງິນບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 500);
  }
  return json({ ok: true, amount });
}

/* ---------- 14) POST /api/account/redeem-reseller-key ----------
   ໜ້າ reseller.html ຮຽກຈຸດນີ້ ຕອນລູກຄ້າກອກຄີຍ໌ຕົວແທນແລ້ວກົດຢືນຢັນ — ຮຽກ RPC redeem_reseller_key
   ດ້ວຍ user.id/user.email ຂອງຄົນທີ່ login ຢູ່ຈາກ session cookie ເທົ່ານັ້ນ (ບໍ່ຮັບຄ່າ user id ຈາກ
   body ເດັດຂາດ ເພື່ອກັນລູກຄ້າສວມຮອຍປົດລັອກລາຄາຕົວແທນໃຫ້ຄົນອື່ນ) */
async function handleRedeemResellerKey(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }

  let body = {};
  try { body = await request.json(); } catch { /* code จะเป็น undefined แล้วโดน validate ด้านล่าง */ }

  const code = body.code ? String(body.code).trim().toUpperCase() : null;
  if (!code) {
    return json({ error: 'ກະລຸນາໃສ່ຄີຍ໌ຕົວແທນ' }, 400);
  }

  // ---- ຄວາມປອດໄພ: ຈຳກັດຈຳນວນຄັ້ງທີ່ລອງໃສ່ຄີຍ໌ຕົວແທນຕໍ່ຜູ້ໃຊ້ (ກັນ brute-force ເດົາຄີຍ໌) ----
  const limited = await isRateLimited(env, `resellerkeylimit:${user.id}`, 10, 15 * 60);
  if (limited) {
    return json({ error: 'ລອງໃສ່ຄີຍ໌ຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 15 ນາທີແລ້ວລອງໃໝ່' }, 429);
  }

  const ERROR_LABEL = {
    KEY_NOT_FOUND: 'ບໍ່ພົບຄີຍ໌ນີ້ ກະລຸນາກວດສອບຄີຍ໌ອີກຄັ້ງ',
    KEY_ALREADY_USED: 'ຄີຍ໌ນີ້ຖືກໃຊ້ໄປແລ້ວ',
  };

  try {
    const rows = await supabaseRpcStrict(env, 'redeem_reseller_key', {
      p_user_id: user.id,
      p_user_email: user.email || null,
      p_code: code,
    });
    const row = Array.isArray(rows) ? rows[0] : rows;
    return json({
      ok: true,
      durationType: row ? row.duration_type : null,
      periodEnd: row ? row.period_end : null,
      discountPercent: row ? row.discount_percent : null,
    });
  } catch (err) {
    const msg = String((err && err.message) || '');
    const matchedKey = Object.keys(ERROR_LABEL).find((key) => msg.includes(key));
    if (matchedKey === 'KEY_NOT_FOUND') {
      await bumpRateLimit(env, `resellerkeylimit:${user.id}`, 15 * 60);
    }
    console.error('handleRedeemResellerKey failed:', err);
    return json({ error: matchedKey ? ERROR_LABEL[matchedKey] : 'ໃຊ້ຄີຍ໌ບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, matchedKey ? 400 : 502);
  }
}

/* ---------- 15) GET /api/account/reseller-dashboard ----------
   ໜ້າ reseller.html ຮຽກຈຸດນີ້ ຫຼັງຈາກຮູ້ແລ້ວວ່າຄົນທີ່ login ຢູ່ເປັນຕົວແທນ (is_reseller = true)
   ເພື່ອເອົາຂໍ້ມູນສະຫຼຸບຈິງມາໂຊວ໌ (ໂຄວຕ້າ/ຍອດມື້ນີ້/ຍອດສະສົມ) — ຄິດໄລ່ຈາກ orders + topup_requests
   + wallets ຈິງຂອງ user ຄົນນັ້ນ (ອ່ານດ້ວຍ service_role key ຄືກັນກັບຈຸດອື່ນ, ບໍ່ໄດ້ໃຫ້ browser
   ຮ້ອງ Supabase ຕົງໆ) ອີງເຂດເວລາ UTC+7 (ລາວ/ໄທ) ໃນການຕັດ "ມື້ນີ້"

   ---- ໂຄວຕ້າ "ຮອບ" (cycle) ----
   ຍອດຊື້ທຽບກັບເປົ້າ ບໍ່ໄດ້ອີງໃສ່ "ເດືອນປະຕິທິນ" ອີກຕໍ່ໄປ ແຕ່ອີງໃສ່ reseller_status.cycle_start
   (ຈຸດເລີ່ມຮອບປັດຈຸບັນ) ຫາດຽວນີ້ — ເມື່ອຍອດຊື້ໃນຮອບຄົບເປົ້າ 100% ຄັ້ງທຳອິດ ຈະບັນທຶກເວລາໄວ້ໃນ
   quota_reached_at ແລ້ວຄ້າງໄວ້ທີ່ 100% ຕໍ່ໄປອີກ RESET_HOLD_MS (7 ມື້) — ພໍຄົບ 7 ມື້ ຈຶ່ງຈະຣີເຊັດຮອບ
   ໃໝ່ອັດຕະໂນມັດ (cycle_start = ດຽວນີ້, quota_reached_at = null -> ຍອດ/ອໍເດີໃນຮອບເລີ່ມນັບຄືນຈາກ 0)
   ການຣີເຊັດນີ້ເປັນແບບ "lazy" ຄື ກວດ+ຣີເຊັດທຸກຄັ້ງທີ່ມີການດຶງແດຊບອດ (GET ນີ້) ຫຼືທຸກຄັ້ງທີ່ໜ້າ
   admin ໂຫຼດລາຍຊື່ຕົວແທນ (ເບິ່ງ admin.js: loadAgentAccounts) */
const RESET_HOLD_MS = 7 * 24 * 60 * 60 * 1000; // ໄລຍະຄ້າງ 100% ກ່ອນຣີເຊັດຮອບໃໝ່ (7 ມື້)

async function handleResellerDashboard(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);

  const user = await getSessionUser(request, env);
  if (!user) {
    return json({ error: 'ກະລຸນາລ໋ອກອິນກ່ອນ', requireLogin: true }, 401);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ ok: true, isReseller: false });
  }

  try {
    const statusRows = await supabaseSelect(env, 'reseller_status', {
      select: 'is_reseller,duration_type,period_start,period_end,quota_target,discount_percent,cycle_start,quota_reached_at',
      user_id: `eq.${user.id}`,
      limit: '1',
    });
    const status = Array.isArray(statusRows) && statusRows[0] ? statusRows[0] : null;

    if (!status || !status.is_reseller) {
      return json({ ok: true, isReseller: false });
    }

    const nowMs = Date.now();
    let cycleStart = status.cycle_start || status.period_start || new Date(nowMs).toISOString();
    let quotaReachedAt = status.quota_reached_at || null;
    let needsPersist = !status.cycle_start;

    // ---- ຄ້າງ 100% ມາຄົບ 7 ມື້ແລ້ວ -> ຣີເຊັດຮອບໃໝ່ (ຍອດ/ອໍເດີໃນຮອບເລີ່ມນັບຄືນຈາກ 0) ----
    if (quotaReachedAt && (nowMs - new Date(quotaReachedAt).getTime()) >= RESET_HOLD_MS) {
      cycleStart = new Date(nowMs).toISOString();
      quotaReachedAt = null;
      needsPersist = true;
    }

    // ---- ຄິດຂອບເຂດ "ມື້ນີ້" ອີງເຂດເວລາ UTC+7 ----
    const TZ_OFFSET_MS = 7 * 60 * 60 * 1000;
    const localNow = new Date(nowMs + TZ_OFFSET_MS);
    const startOfDayUtc = new Date(
      Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate()) - TZ_OFFSET_MS
    ).toISOString();

    const [ordersRows, topupRows, walletRows] = await Promise.all([
      supabaseSelect(env, 'orders', {
        select: 'price,status,created_at',
        user_id: `eq.${user.id}`,
        status: 'eq.completed',
        limit: '10000',
      }),
      supabaseSelect(env, 'topup_requests', {
        select: 'amount,status,created_at',
        user_id: `eq.${user.id}`,
        status: 'eq.approved',
        limit: '10000',
      }),
      supabaseSelect(env, 'wallets', {
        select: 'balance',
        user_id: `eq.${user.id}`,
        limit: '1',
      }),
    ]);

    const orders = ordersRows || [];
    const topups = topupRows || [];
    const balance = (walletRows && walletRows[0] && Number(walletRows[0].balance)) || 0;

    const isOnOrAfter = (iso, boundaryIso) => typeof iso === 'string' && iso >= boundaryIso;

    const todayOrders = orders.filter((o) => isOnOrAfter(o.created_at, startOfDayUtc));
    const cycleOrders = orders.filter((o) => isOnOrAfter(o.created_at, cycleStart));
    const todayTopups = topups.filter((t) => isOnOrAfter(t.created_at, startOfDayUtc));

    const sumPrice = (rows) => rows.reduce((s, r) => s + (Number(r.price) || 0), 0);
    const sumAmount = (rows) => rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);

    const target = Number(status.quota_target) || 0;
    const cyclePurchase = sumPrice(cycleOrders);

    // ---- ຮອບນີ້ຄົບເປົ້າ 100% ພໍ່ດີ (ຄັ້ງທຳອິດ) -> ບັນທຶກເວລາຄົບເປົ້າ ເລີ່ມນັບຄ້າງ 7 ມື້ ----
    if (target > 0 && cyclePurchase >= target && !quotaReachedAt) {
      quotaReachedAt = new Date(nowMs).toISOString();
      needsPersist = true;
    }

    if (needsPersist) {
      try {
        await supabaseUpdate(env, 'reseller_status', { user_id: `eq.${user.id}` }, {
          cycle_start: cycleStart,
          quota_reached_at: quotaReachedAt,
        });
      } catch (err) {
        // ບັນທຶກຮອບບໍ່ສຳເລັດກໍ່ຍັງສະແດງຂໍ້ມູນຮອບປັດຈຸບັນໃຫ້ລູກຄ້າໄດ້ຕາມປົກກະຕິ (ບໍ່ບັງຄັບ throw)
        console.error('handleResellerDashboard: ບັນທຶກຮອບ/ເວລາຄົບເປົ້າບໍ່ສຳເລັດ', err);
      }
    }

    const quotaResetAt = quotaReachedAt ? new Date(new Date(quotaReachedAt).getTime() + RESET_HOLD_MS).toISOString() : null;

    return json({
      ok: true,
      isReseller: true,
      durationType: status.duration_type,
      periodEnd: status.period_end,
      quotaTarget: target,
      discountPercent: status.discount_percent,
      cyclePurchase,
      cycleStart,
      quotaReachedAt,
      quotaResetAt,
      today: {
        topup: sumAmount(todayTopups),
        purchase: sumPrice(todayOrders),
        ordersCount: todayOrders.length,
        balance,
      },
      cumulative: {
        totalTopup: sumAmount(topups),
        totalPurchase: sumPrice(orders),
        ordersCount: orders.length,
      },
    });
  } catch (err) {
    console.error('handleResellerDashboard failed:', err);
    return json({ error: 'ດຶງຂໍ້ມູນຕົວແທນບໍ່ສຳເລັດ, ລອງໃໝ່ພາຍຫຼັງ' }, 502);
  }
}

/* ---------- helper: ຍິງ SELECT ໄປ Supabase REST ດ້ວຍ service_role key (ຝັ່ງ Worker ເທົ່ານັ້ນ) ---------- */
async function supabaseSelect(env, table, params, opts) {
  const url = new URL(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const res = await fetch(url.toString(), {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
    // ใส่ timeout เฉพาะที่ขอ (เช่น หน้าอันดับ) — กัน request ค้างจนหน้าเว็บโหลดไม่ขึ้น
    signal: opts && opts.timeoutMs ? AbortSignal.timeout(opts.timeoutMs) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase select "${table}" failed (${res.status}): ${text}`);
  }
  return res.json();
}

/* ---------- helper: ຮຽກ Supabase RPC ດ້ວຍ service_role key (ຝັ່ງ Worker ເທົ່ານັ້ນ) ---------- */
async function supabaseRpc(env, fnName, args) {
  const url = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fnName}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args || {}),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error(`Supabase rpc "${fnName}" failed (${res.status}):`, text);
    return null;
  }
  return res.json();
}

/* ---------- helper: ຮຽກ Supabase RPC ແບບ "throw ຂໍ້ຄວາມ error ຈິງອອກມາ" (ໃຊ້ກັບ purchase_product
   ເພື່ອໃຫ້ handleOrderCreate ຈັບຂໍ້ຄວາມ RAISE EXCEPTION ຈາກ Postgres ໄປແປເປັນພາສາລາວໄດ້ —
   ຕ່າງຈາກ supabaseRpc() ທຳມະດາທີ່ log ແລ້ວຄືນ null ເສີຍໆ (ໃຊ້ກັບ product_stock ທີ່ຢາກໃຫ້
   graceful degrade ເປັນ 0 ແທນ ບໍ່ໃຊ້ throw) ---------- */
async function supabaseRpcStrict(env, fnName, args) {
  const url = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fnName}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args || {}),
  });
  if (!res.ok) {
    const text = await res.text();
    let message = text;
    try { message = JSON.parse(text).message || text; } catch { /* ไม่ใช่ JSON ก็ใช้ text ดิบไป */ }
    throw new Error(message);
  }
  return res.json();
}

/* ---------- helper: ยิง PATCH (update) ไป Supabase REST ด้วย service_role key (ฝั่ง Worker เท่านั้น)
   ใช้กับ handleResellerDashboard เพื่อบันทึก cycle_start/quota_reached_at (รอบโควตา + เวลาคบเป้า
   สำหรับค้าง 100% ก่อนรีเซ็ต) — filters ใช้รูปแบบเดียวกับ supabaseSelect เช่น { user_id: `eq.${id}` } ---------- */
async function supabaseUpdate(env, table, filters, patch) {
  const url = new URL(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${table}`);
  for (const [key, value] of Object.entries(filters)) {
    url.searchParams.set(key, value);
  }
  const res = await fetch(url.toString(), {
    method: 'PATCH',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
      prefer: 'return=minimal',
    },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase update "${table}" failed (${res.status}): ${text}`);
  }
}

/* ---------- helper: ยิง INSERT ไป Supabase REST ด้วย service_role key (ฝั่ง Worker เท่านั้น) ---------- */
async function supabaseInsert(env, table, row) {
  const url = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${table}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
      prefer: 'return=representation',
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase insert "${table}" failed (${res.status}): ${text}`);
  }
  return res.json();
}

/* ---------- helper: UPSERT (insert หรืออัปเดตถ้า key ซ้ำ) ไป Supabase REST ด้วย service_role key ---------- */
async function supabaseUpsert(env, table, conflictCol, row) {
  const url = `${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${table}?on_conflict=${encodeURIComponent(conflictCol)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
      prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase upsert "${table}" failed (${res.status}): ${text}`);
  }
}

/* ---------- helper: อัพโหลดไฟล์ขึ้น Supabase storage bucket ด้วย service_role key
   (เหมือนที่ upload รูปสินค้า/QR ทำผ่าน supabase-js ฝั่งแอดมิน แต่จุดนี้ฝั่งลูกค้าไม่มี
   session แอดมิน จึงอัพโหลดผ่าน Worker ตรงนี้แทน ด้วย key ที่อยู่ฝั่ง Worker เท่านั้น) ---------- */
async function uploadToSupabaseStorage(env, bucket, path, file) {
  const url = `${env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/${bucket}/${path}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': file.type || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: file,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Supabase storage upload to "${bucket}" failed (${res.status}): ${text}`);
  }
  return `${env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/${bucket}/${path}`;
}

/* ลบสลิปออกจาก Storage (กันโควตา Storage เต็ม) — กรณีสลิปไม่ผ่าน/บันทึกไม่สำเร็จลบทันที
   ส่วนสลิปที่ถูกอนุมัติ/ปฏิเสธแล้ว cron (cleanupDecidedSlips) จะเรียกลบเมื่อครบ 24 ชม.
   รับ public URL ของสลิป -> ลบไฟล์ใน bucket topup-slips แล้วเคลียร์ slip_url ในแถว (ถ้าส่ง topupId มา)
   best-effort: ล้มเหลวไม่กระทบการเติมเงิน แค่ log ไว้ */
async function deleteTopupSlip(env, slipUrl, topupId) {
  try {
    if (!slipUrl) return;
    const marker = '/storage/v1/object/public/topup-slips/';
    const i = String(slipUrl).indexOf(marker);
    if (i < 0) return;
    const objectPath = decodeURIComponent(String(slipUrl).slice(i + marker.length).split('?')[0]);
    if (!objectPath || objectPath.includes('..')) return;
    const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/topup-slips/${objectPath.split('/').map(encodeURIComponent).join('/')}`, {
      method: 'DELETE',
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok && res.status !== 404) {
      const body = await res.text();
      // Supabase Storage ตอบ 400 ("Object not found" / ไฟล์ไม่อยู่แล้ว) เมื่อสลิปถูกลบไปก่อน (เช่นย้ายมาจากโปรเจกต์เก่า)
      // ถือว่า "หายไปแล้ว" แล้วเคลียร์ slip_url ต่อ — ไม่งั้น cron จะวนลบรายการเดิม 200 แถวซ้ำทุกชั่วโมงไม่จบ
      // (400 = ลองซ้ำก็ไม่มีวันสำเร็จ จึงถือเป็น "หายแล้ว" ทุกกรณี)
      const gone = res.status === 400;
      if (!gone) { console.error('deleteTopupSlip failed', res.status, body); return; }
    }
    if (topupId) {
      try { await sbRaw(env, 'PATCH', `topup_requests?id=eq.${encodeURIComponent(String(topupId))}`, { slip_url: null }); } catch { /* ข้าม */ }
    }
  } catch (e) { console.error('deleteTopupSlip error', e); }
}


/* ลบสลิปของรายการที่ตัดสินแล้ว (อนุมัติ/ปฏิเสธ) และเก็บครบ SLIP_KEEP_HOURS (ค่าเริ่มต้น 24 ชม.) แล้ว
   เรียกจาก cron รายชั่วโมง (whCron) — นับจาก decided_at ; รายการเก่าที่ไม่มี decided_at ใช้ created_at แทน
   best-effort: พลาดรอบนี้ก็ถูกลบในรอบถัดไป (slip_url ยังไม่ถูกเคลียร์จนกว่าไฟล์จะถูกลบจริง) */
async function cleanupDecidedSlips(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return;
  const hours = Math.max(1, Number(env.SLIP_KEEP_HOURS) || 24);
  const cutoff = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  const queries = [
    `topup_requests?select=id,slip_url&slip_url=not.is.null&decided_at=lt.${encodeURIComponent(cutoff)}&limit=200`,
    `topup_requests?select=id,slip_url&slip_url=not.is.null&decided_at=is.null&status=in.(approved,rejected)&created_at=lt.${encodeURIComponent(cutoff)}&limit=200`,
  ];
  for (const q of queries) {
    const r = await sbRaw(env, 'GET', q);
    if (!r.ok || !Array.isArray(r.data)) { console.error('cleanupDecidedSlips query failed', r.status, String(r.text).slice(0, 200)); continue; }
    for (const row of r.data) await deleteTopupSlip(env, row.slip_url, row.id);
  }
}

/* เทียบ secret แบบกัน timing attack */
function safeEqual(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/* ส่งสลิปใหม่ไปที่ Edge Function เดิม -> โพสต์เข้าห้องแอดมินพร้อมปุ่ม ✅ ❌
   ต้องตั้ง DISCORD_EDGE_URL และ BOT_API_SECRET  ถ้าไม่ได้ตั้งหรือส่งไม่สำเร็จ
   จะ fallback ไปแจ้งผ่าน webhook เดิม (ไม่มีปุ่ม) */
async function sendTopupToDiscord(env, { id, amount, user, slipUrl }) {
  // DISCORD_EDGE_URL เป็นตัวแปรธรรมดา (ไม่ลับ) ที่เคยหายตอน deploy ทำให้แจ้งเตือนเงียบ — ถ้าไม่ได้ตั้ง
  // ให้สร้างจาก SUPABASE_URL อัตโนมัติ (Edge Function ชื่อ discord-topup) จะได้ไม่ต้องพึ่งตัวแปรนี้
  const edgeUrl = env.DISCORD_EDGE_URL
    || (env.SUPABASE_URL ? env.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/discord-topup' : '');
  if (!edgeUrl || !env.BOT_API_SECRET) {
    console.error('sendTopupToDiscord: ยังไม่ได้ตั้ง BOT_API_SECRET (หรือไม่มี SUPABASE_URL) -> ใช้ webhook (ไม่มีปุ่มกด)');
  } else if (id == null) {
    console.error('sendTopupToDiscord: insert topup_requests ไม่คืน id -> ใช้ webhook (ไม่มีปุ่มกด)');
  }
  if (edgeUrl && env.BOT_API_SECRET && id != null) {
    // ลองสูงสุด 2 ครั้ง (เผื่อ Edge Function เพิ่งตื่น/เน็ตสะดุด) ก่อนจะ fallback ไป webhook
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(edgeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-site-secret': env.BOT_API_SECRET },
          body: JSON.stringify({
            id: String(id),
            amount,
            username: (user && user.username) || '-',
            email: (user && user.email) || '-',
            slip_url: slipUrl,
          }),
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok) return;
        console.error('sendTopupToDiscord failed (try ' + attempt + '):', res.status, await res.text());
        if (res.status === 401 || res.status === 400) break; // secret ผิด/ข้อมูลผิด ลองซ้ำไม่ช่วย
      } catch (err) {
        console.error('sendTopupToDiscord error (try ' + attempt + '):', err);
      }
    }
  }
  // fallback: webhook เดิม (ไม่มีปุ่ม)
  await sendDiscordAlert(env, {
    title: '💰 มีการเติมเงินเข้ามาใหม่ (รอตรวจสอบ)',
    color: 0xff0001,
    description: 'เข้าหน้าแอดมิน (admin.html) เพื่อตรวจสลิปและอนุมัติ/ปฏิเสธ',
    fields: [
      { name: 'ผู้ใช้', value: (user && user.username) || '-', inline: true },
      { name: 'อีเมล', value: (user && user.email) || '-', inline: true },
      { name: 'จำนวนเงิน', value: `${Number(amount).toLocaleString()} กีบ`, inline: true },
      { name: 'สลิป', value: `[ดูรูป](${slipUrl})`, inline: false },
    ],
  });
}

/* ---------- POST /api/bot/topup-decision ----------
   Edge Function เรียกตอนแอดมินกดปุ่ม
   header:  Authorization: Bearer <BOT_API_SECRET>
   body:    { "topup_id": "...", "decision": "approved" | "rejected" }
   - กันกดซ้ำ: อัปเดตเฉพาะแถวที่ยัง pending (ถ้าไม่ใช่ ตอบ 409 ไม่เติมเงินซ้ำ)
   - ถ้าเติมกระเป๋าไม่สำเร็จ จะคืนสถานะเป็น pending เพื่อให้กดใหม่ได้ */
async function handleBotTopupDecision(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!env.BOT_API_SECRET || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ยังตั้งค่าไม่ครบ (BOT_API_SECRET / SUPABASE)' }, 500);
  }

  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!safeEqual(token, env.BOT_API_SECRET)) return json({ error: 'Unauthorized' }, 401);

  let body = {};
  try { body = await request.json(); } catch { /* ตกไปโดน validate ด้านล่าง */ }
  return applyTopupDecision(env, body.topup_id, body.decision);
}

/* ---------- POST /api/admin/topup-decision ----------
   ปุ่ม "ຢືນຢັນ / ປະຕິເສດ" ในหน้าแอดมิน (admin.js) เรียกจุดนี้ — ใช้ logic atomic เดียวกับบอท Discord
   ต้อง login เป็นแอดมิน (session cookie isAdmin) body: { topup_id, decision } */
async function handleAdminTopupDecision(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) {
    return json({ error: 'ບໍ່ມີສິດເຂົ້າເຖິງ — ຕ້ອງລ໋ອກອິນເປັນແອດມິນກ່ອນ' }, 403);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY' }, 500);
  }
  let body = {};
  try { body = await request.json(); } catch { /* validate ด้านล่าง */ }
  const res = await applyTopupDecision(env, body.topup_id, body.decision);

  // แจ้ง Discord (ถ้าตั้ง webhook ไว้) ว่าแอดมินคนไหนอนุมัติ/ปฏิเสธ — เป็นของเสริม ไม่กระทบผลลัพธ์
  if (res.status === 200) {
    try {
      const d = await res.clone().json();
      await sendDiscordAlert(env, {
        title: d.status === 'approved' ? '✅ แอดมินอนุมัติเติมเงิน (หน้าเว็บ)' : '❌ แอดมินปฏิเสธเติมเงิน (หน้าเว็บ)',
        color: d.status === 'approved' ? 0x2ecc71 : 0xe74c3c,
        fields: [
          { name: 'ลูกค้า', value: d.user_email || '-', inline: true },
          { name: 'จำนวนเงิน', value: `${Number(d.amount).toLocaleString()} กีบ`, inline: true },
          { name: 'โดยแอดมิน', value: String(admin.email || admin.username || admin.id || 'admin'), inline: true },
        ],
      });
    } catch { /* ข้าม */ }
  }
  return res;
}

/* logic กลางของการอนุมัติ/ปฏิเสธเติมเงิน (ใช้ร่วมกันทั้งบอท Discord และหน้าแอดมิน)
   - กันกดซ้ำ/สองคนกดพร้อมกัน: อัปเดตเฉพาะแถวที่ยัง pending (ถ้าไม่ใช่ ตอบ 409 ไม่เติมเงินซ้ำ)
   - ถ้าเติมกระเป๋าไม่สำเร็จ จะคืนสถานะเป็น pending เพื่อให้กดใหม่ได้ */
async function applyTopupDecision(env, rawTopupId, decision) {
  const topupId = String(rawTopupId || '');
  if (!/^[A-Za-z0-9-]{1,64}$/.test(topupId)) return json({ error: 'topup_id ไม่ถูกต้อง' }, 400);
  if (decision !== 'approved' && decision !== 'rejected') {
    return json({ error: 'decision ต้องเป็น approved หรือ rejected' }, 400);
  }

  const idQ = encodeURIComponent(topupId);

  try {
    // 1) "จอง" รายการ: เปลี่ยนสถานะได้เฉพาะแถวที่ยัง pending เท่านั้น
    const claim = await sbRaw(
      env, 'PATCH', `topup_requests?id=eq.${idQ}&status=eq.pending`,
      { status: decision, decided_at: new Date().toISOString() }, { prefer: 'return=representation' }
    );
    if (!claim.ok) {
      console.error('topup claim failed', claim.status, claim.text);
      return json({ error: 'อัปเดตฐานข้อมูลไม่สำเร็จ' }, 502);
    }
    const row = Array.isArray(claim.data) ? claim.data[0] : null;
    if (!row) {
      const cur = await sbRaw(env, 'GET', `topup_requests?id=eq.${idQ}&select=status`);
      const curStatus = cur.ok && Array.isArray(cur.data) && cur.data[0] ? cur.data[0].status : null;
      return json({ ok: false, already_decided: true, status: curStatus, error: 'ไม่พบรายการ หรือถูกดำเนินการไปแล้ว' }, 409);
    }

    // 2) ถ้าอนุมัติ -> เติมเงินเข้ากระเป๋า
    if (decision === 'approved') {
      try {
        await supabaseRpcStrict(env, 'increment_wallet_balance', {
          p_user_id: row.user_id,
          p_amount: Math.round(Number(row.amount)),
        });
      } catch (err) {
        console.error('increment_wallet_balance failed', err);
        try { await sbRaw(env, 'PATCH', `topup_requests?id=eq.${idQ}`, { status: 'pending', decided_at: null }); } catch { /* ข้าม */ }
        return json({ error: 'เติมเงินเข้ากระเป๋าไม่สำเร็จ: ' + err.message }, 502);
      }
    }

    // 3) ตัดสินแล้ว (อนุมัติ/ปฏิเสธ — ทั้งปุ่มหน้าเว็บ, ปุ่ม Discord, และเติมออโต้ API)
    //    เดิมลบสลิปทิ้งทันที -> ตอนนี้เก็บไว้ SLIP_KEEP_HOURS (ค่าเริ่มต้น 24 ชม.) แล้วให้ cron รายชั่วโมง
    //    (cleanupDecidedSlips) ลบให้เอง นับจาก decided_at — รูปในดิสจึงยังเปิดดูย้อนหลังได้ระหว่างนั้น

    return json({
      ok: true,
      status: decision,
      amount: row.amount,
      user_email: row.user_email || null,
    });
  } catch (err) {
    console.error('applyTopupDecision failed:', err);
    return json({ error: 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' }, 502);
  }
}


/* ---------- POST /webhook/topup ----------
   topup.com.la ยิงผลออเดอร์มาที่นี่ (ตั้งในหน้า API > Webhook URL)
   เวอร์ชันนี้: รับแล้วตอบ 200 + บันทึก log (ดูได้ใน Cloudflare > Workers > Logs) เท่านั้น
   ยังไม่เติมเงิน/แก้ออเดอร์ เพราะยังไม่ได้ตรวจลายเซ็น (signature) — ห้ามเชื่อข้อมูลจากที่นี่จนกว่าจะเพิ่มการตรวจ */
async function handleTopupWebhook(request) {
  if (request.method !== 'POST') return json({ ok: true }, 200);
  try {
    const text = (await request.text()).slice(0, 2000);
    const hdr = {};
    for (const [k, v] of request.headers) if (/sign|event|id|type|content-type/i.test(k)) hdr[k] = v.slice(0, 120);
    console.log('topup webhook', JSON.stringify(hdr), text);
  } catch (e) { console.error('topup webhook read failed', e); }
  return json({ ok: true }, 200);
}


/* ---------- POST /api/admin/site-settings ----------
   บันทึก site_settings.store_name (id=1) จากหน้า shop-settings.html — ตรวจสิทธิ์แอดมินทุกครั้ง */
async function handleSiteSettings(request, env) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) return json({ error: 'ไม่มีสิทธิ์เข้าถึง — ต้องล็อกอินเป็นแอดมินก่อน' }, 403);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Worker ยังไม่ได้ตั้งค่า SUPABASE' }, 500);
  let body = null;
  try { body = await request.json(); } catch { return json({ error: 'ข้อมูลไม่ถูกต้อง' }, 400); }
  const patch = {};
  if (body && body.store_name !== undefined) {
    const name = String(body.store_name || '').trim();
    if (!name || name.length > 60) return json({ error: 'ชื่อเว็บไซต์ต้องมี 1–60 ตัวอักษร' }, 400);
    patch.store_name = name;
  }
  if (body && body.tagline !== undefined) {
    const tg = String(body.tagline == null ? '' : body.tagline).replace(/\r/g, '').trim();
    if (tg.length > 300) return json({ error: 'ຄຳອະທິບາຍຍາວເກີນ 300 ຕົວອັກສອນ' }, 400);
    patch.tagline = tg || null;
  }
  if (body && body.discord_style !== undefined) {
    const ds = String(body.discord_style);
    if (!['classic', 'a', 'b'].includes(ds)) return json({ error: 'รูปแบบการ์ด Discord ไม่ถูกต้อง' }, 400);
    patch.discord_card_style = ds;
  }
  if (body && body.announcement_text !== undefined) {
    const t = String(body.announcement_text == null ? '' : body.announcement_text).replace(/\s+/g, ' ').trim();
    if (t.length > 300) return json({ error: 'ข้อความประกาศยาวเกิน 300 ตัวอักษร' }, 400);
    patch.announcement_text = t || null;
  }
  if (body && body.why && typeof body.why === 'object') {
    const lim = { heading: 60, c1_title: 80, c2_title: 80, c1_desc: 400, c2_desc: 400 };
    const out = {};
    for (const k of Object.keys(lim)) {
      const v = String(body.why[k] == null ? '' : body.why[k]).replace(/\s+/g, ' ').trim();
      if (v.length > lim[k]) return json({ error: 'ข้อความส่วน "ทำไมต้องเลือก" ยาวเกินกำหนด' }, 400);
      if (v) out[k] = v;
    }
    patch.why_content = Object.keys(out).length ? out : null;
  }
  if (body && body.why_style !== undefined) {
    const ws = String(body.why_style);
    if (!['classic', 'b'].includes(ws)) return json({ error: 'รูปแบบส่วน "ทำไมต้องเลือก" ไม่ถูกต้อง' }, 400);
    patch.why_card_style = ws;
  }
  if (body && body.header_cfg && typeof body.header_cfg === 'object') {
    const h = body.header_cfg, hx = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(String(v)) ? String(v).toLowerCase() : d);
    patch.header_cfg = {
      style: ['classic', 'a', 'b'].includes(h.style) ? h.style : 'classic',
      bgA: hx(h.bgA, '#eceef2'), bgB: hx(h.bgB, '#e4202f'),
      transparent: h.transparent === true,
      alpha: Math.min(90, Math.max(0, Math.round(Number(h.alpha)) || 0)),
      font: /^[a-z0-9-]{1,24}$/.test(String(h.font)) ? String(h.font) : 'default',
      theme: { main: hx(h.theme && h.theme.main, '#ff0001'), bg: hx(h.theme && h.theme.bg, '#000000'), mode: (h.theme && h.theme.mode === 'gradient') ? 'gradient' : 'solid' },
    };
  }
  if (body && body.recent_speed !== undefined) {
    const rs = Math.round(Number(body.recent_speed));
    if (!Number.isFinite(rs) || rs < 20 || rs > 300) return json({ error: 'ความเร็วแถบสินค้าที่ซื้อล่าสุดต้องอยู่ระหว่าง 20–300' }, 400);
    patch.recent_speed = rs;
  }
  if (body && body.discord_bottom !== undefined) patch.discord_card_bottom = body.discord_bottom === true;
  if (body && body.announcement_enabled !== undefined) patch.announcement_enabled = body.announcement_enabled === true;
  if (body && body.announcement_speed !== undefined) {
    const sp = Math.round(Number(body.announcement_speed));
    if (!Number.isFinite(sp) || sp < 10 || sp > 300) return json({ error: 'ความเร็วประกาศต้องอยู่ระหว่าง 10–300' }, 400);
    patch.announcement_speed = sp;
  }
  if (body && body.stats_fake_enabled !== undefined) patch.stats_fake_enabled = body.stats_fake_enabled === true;
  if (body && body.stats_fake && typeof body.stats_fake === 'object') {
    const map = { users: 'stats_fake_users', products: 'stats_fake_products', stock: 'stats_fake_stock', sold: 'stats_fake_sold' };
    for (const k of Object.keys(map)) {
      if (body.stats_fake[k] === undefined) continue;
      const n = Math.floor(Number(body.stats_fake[k]));
      if (!Number.isFinite(n) || n < 0 || n > 999999999) return json({ error: 'ตัวเลขสถิติต้องอยู่ระหว่าง 0–999,999,999' }, 400);
      patch[map[k]] = n;
    }
  }
  try {
    const base = env.SUPABASE_URL.replace(/\/$/, '');
    const putImg = async (dataUrl, path, maxBytes) => {
      const m = /^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl));
      if (!m) return { error: 'ไฟล์รูปไม่ถูกต้อง', status: 400 };
      const bin = atob(m[2]);
      if (bin.length > maxBytes) return { error: 'ไฟล์รูปใหญ่เกินไป', status: 413 };
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const up = await fetch(`${base}/storage/v1/object/site-assets/${path}`, {
        method: 'POST',
        headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'content-type': `image/${m[1]}`, 'x-upsert': 'true' },
        body: bytes,
        signal: AbortSignal.timeout(15000),
      });
      if (!up.ok) { console.error('site image upload failed', up.status, await up.text()); return { error: 'อัปโหลดรูปไม่สำเร็จ', status: 502 }; }
      return { url: `${base}/storage/v1/object/public/site-assets/${path}` };
    };
    // แบนเนอร์หน้าแรก: รับ data URL (ย่อมาจากหน้าเว็บแล้ว) -> bucket site-assets/hero/ -> เก็บ URL ใน hero_image
    if (body && body.banner_data) {
      const b = await putImg(body.banner_data, `hero/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${/^data:image\/png/.test(String(body.banner_data)) ? 'png' : /^data:image\/webp/.test(String(body.banner_data)) ? 'webp' : 'jpg'}`, 3 * 1024 * 1024);
      if (b.error) return json({ error: b.error }, b.status);
      patch.hero_image = b.url;
    }
    // โลโก้ร้าน: รับ data URL (PNG/WEBP/JPEG ที่ย่อ+ปรับขนาดมาจากหน้าเว็บแล้ว) -> อัปโหลดเข้า bucket site-assets -> เก็บ URL ใน logo_url
    if (body && body.logo_data) {
      // ต้นฉบับ (ไม่ย่อ) เก็บไว้ที่ logo/original.png เพื่อให้กลับมาปรับขนาดภายหลังได้โดยภาพไม่เล็กลงสะสม
      if (body.logo_orig) {
        const o = await putImg(body.logo_orig, 'logo/original.png', 2 * 1024 * 1024);
        if (o.error) return json({ error: o.error }, o.status);
      }
      const scale = Math.min(150, Math.max(30, Math.round(Number(body.logo_scale) || 100)));
      // ใส่ค่าขนาดไว้ท้ายชื่อไฟล์ (_s65) หน้าตั้งค่าอ่านกลับมาตั้งแถบเลื่อนได้
      const r1 = await putImg(body.logo_data, `logo/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_s${scale}.png`, 1024 * 1024);
      if (r1.error) return json({ error: r1.error }, r1.status);
      patch.logo_url = r1.url;
    }
    if (!Object.keys(patch).length) return json({ error: 'ไม่มีข้อมูลให้บันทึก' }, 400);
    patch.updated_at = new Date().toISOString();
    let r = await sbRaw(env, 'PATCH', 'site_settings?id=eq.1', patch, { Prefer: 'return=minimal' });
    // ยังไม่ได้เพิ่มคอลัมน์ announcement_speed ใน Supabase -> บันทึกส่วนอื่นต่อให้ แล้วแจ้งกลับไปให้หน้าเว็บบอกผู้ใช้
    let speedMissing = false;
    if (!r.ok && patch.why_card_style !== undefined && /why_card_style/.test(String(r.text || ''))) {
      delete patch.why_card_style; // ยังไม่มีคอลัมน์ why_card_style: ข้ามเฉพาะตัวนี้ ส่วนอื่นยังบันทึกตามปกติ
      r = await sbRaw(env, 'PATCH', 'site_settings?id=eq.1', patch, { Prefer: 'return=minimal' });
    }
    if (!r.ok && (patch.announcement_speed !== undefined || patch.announcement_enabled !== undefined || patch.discord_card_bottom !== undefined || patch.why_content !== undefined || patch.why_card_style !== undefined || patch.recent_speed !== undefined || patch.header_cfg !== undefined) && /announcement_(speed|enabled)|discord_card_bottom|why_content|recent_speed|why_card_style|header_cfg/.test(String(r.text || ''))) {
      delete patch.announcement_speed; delete patch.announcement_enabled; delete patch.discord_card_bottom; delete patch.why_content; delete patch.why_card_style; delete patch.recent_speed; delete patch.header_cfg; speedMissing = true;
      r = await sbRaw(env, 'PATCH', 'site_settings?id=eq.1', patch, { Prefer: 'return=minimal' });
    }
    if (!r.ok) { console.error('site-settings patch failed', r.status, r.text); return json({ error: 'บันทึกไม่สำเร็จ' }, 502); }
    return json({ ok: true, speed_missing: speedMissing, store_name: patch.store_name, logo_url: patch.logo_url || null, discord_style: patch.discord_card_style || null });
  } catch (err) {
    console.error('handleSiteSettings failed:', err);
    return json({ error: 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' }, 502);
  }
}

/* ---------- GET /api/admin/home-stats ----------
   หน้า "ตั้งค่าเว็บไซต์": ตัวเลขจริงของ 4 การ์ดสถิติ + ค่าจำลองที่ตั้งไว้ + สถานะสวิตช์ (เฉพาะแอดมิน, ไม่ผ่าน cache) */
let HOME_STATS_CACHE = { at: 0, real: null };
async function handleHomeStats(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) return json({ error: 'ไม่มีสิทธิ์เข้าถึง' }, 403);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Worker ยังไม่ได้ตั้งค่า SUPABASE' }, 500);
  try {
    // ตัวเลขจริงคำนวณหนัก -> จำไว้ใน isolate 30 วินาที (ค่าจำลองที่แอดมินตั้งอ่านสดทุกครั้งเสมอ)
    const cached = HOME_STATS_CACHE.real && Date.now() - HOME_STATS_CACHE.at < 30000 ? HOME_STATS_CACHE.real : null;
    const [pub, set] = await Promise.all([
      cached ? Promise.resolve(null) : handlePublicStorefront(request, env, { raw: true }).then((r) => r.json()),
      sbRaw(env, 'GET', 'site_settings?id=eq.1&select=stats_fake_enabled,stats_fake_users,stats_fake_products,stats_fake_stock,stats_fake_sold&limit=1'),
    ]);
    let real = cached;
    if (!real) {
      if (!pub || !pub.stats) return json({ error: 'ดึงสถิติไม่สำเร็จ' }, 502);
      real = { users: pub.stats.userCount || 0, products: pub.stats.productCount || 0, stock: pub.stats.totalStock || 0, sold: pub.stats.totalSold || 0 };
      HOME_STATS_CACHE = { at: Date.now(), real };
    }
    const f = set.ok && Array.isArray(set.data) && set.data[0] ? set.data[0] : {};
    return json({
      ok: true,
      enabled: f.stats_fake_enabled === true,
      real,
      fake: { users: Number(f.stats_fake_users) || 0, products: Number(f.stats_fake_products) || 0, stock: Number(f.stats_fake_stock) || 0, sold: Number(f.stats_fake_sold) || 0 },
    });
  } catch (err) {
    console.error('handleHomeStats failed:', err);
    return json({ error: 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง' }, 502);
  }
}

/* ---------- GET /api/admin/site-logo?which=original|current ---------- */
async function handleDefaultLogo(env) {
  try {
    if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      const r = await sbRaw(env, 'GET', 'site_settings?id=eq.1&select=logo_url&limit=1');
      const u = r.ok && Array.isArray(r.data) && r.data[0] ? String(r.data[0].logo_url || '') : '';
      if (/^https:\/\//i.test(u)) {
        return new Response(null, { status: 302, headers: { Location: u, 'Cache-Control': 'public, max-age=300' } });
      }
    }
  } catch { /* ใช้ไอคอนสำรอง */ }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1b1b2f"/>' +
    '<text x="32" y="42" font-family="Arial,sans-serif" font-size="26" font-weight="700" text-anchor="middle" fill="#fff">DM</text></svg>';
  return new Response(svg, { status: 200, headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=300' } });
}

async function handleSiteLogo(request, env, url) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) return json({ error: 'ไม่มีสิทธิ์เข้าถึง' }, 403);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Worker ยังไม่ได้ตั้งค่า SUPABASE' }, 500);
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  let target = `${base}/storage/v1/object/public/site-assets/logo/original.png`;
  try {
    if (url.searchParams.get('which') === 'current') {
      const r = await sbRaw(env, 'GET', 'site_settings?id=eq.1&select=logo_url&limit=1');
      const u = r.ok && Array.isArray(r.data) && r.data[0] ? String(r.data[0].logo_url || '') : '';
      // รับเฉพาะรูปใน bucket site-assets ของโปรเจกต์นี้ (กันถูกใช้ดึงลิงก์ภายนอก)
      if (!u.startsWith(`${base}/storage/v1/object/public/site-assets/`)) return json({ error: 'ไม่มีโลโก้' }, 404);
      target = u;
    }
    const res = await fetch(target, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return json({ error: 'ไม่พบรูป' }, 404);
    const ct = res.headers.get('content-type') || 'image/png';
    if (!/^image\//.test(ct)) return json({ error: 'ไม่พบรูป' }, 404);
    return new Response(res.body, { status: 200, headers: { 'content-type': ct, 'cache-control': 'no-store' } });
  } catch (err) {
    console.error('handleSiteLogo failed:', err);
    return json({ error: 'เกิดข้อผิดพลาด' }, 502);
  }
}

/* ---------- GET /api/admin/shop-stats ----------
   สถิติสรุปสำหรับหน้า shop-panel.html (เฉพาะแอดมิน) — คำนวณใน Postgres ด้วย RPC admin_shop_stats()
   + อายุแพ็กเกจเว็บ: ตั้งตัวแปร SHOP_EXPIRES_AT (เช่น 2026-12-17T18:27:00+07:00) และ SHOP_RENEW_URL ใน Cloudflare */
async function handleShopStats(request, env) {
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) return json({ error: 'ບໍ່ມີສິດເຂົ້າເຖິງ — ຕ້ອງລ໋ອກອິນເປັນແອດມິນກ່ອນ' }, 403);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Worker ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ SUPABASE' }, 500);
  try {
    // ?lite=1 (หน้าตั้งค่าเว็บไซต์) ไม่ต้องใช้ตัวเลขสถิติ -> ข้าม RPC admin_shop_stats ที่หนัก
    const lite = new URL(request.url).searchParams.get('lite') === '1';
    const [st, set, spd, wsr, hdr] = await Promise.all([
      lite ? Promise.resolve({ ok: true, data: null }) : sbRaw(env, 'POST', 'rpc/admin_shop_stats', {}),
      sbRaw(env, 'GET', 'site_settings?id=eq.1&select=store_name,tagline,logo_url,discord_card_style,hero_image,announcement_text&limit=1'),
      sbRaw(env, 'GET', 'site_settings?id=eq.1&select=announcement_speed,announcement_enabled,discord_card_bottom,why_content,recent_speed&limit=1').catch(() => null),
      sbRaw(env, 'GET', 'site_settings?id=eq.1&select=why_card_style&limit=1').catch(() => null),
      sbRaw(env, 'GET', 'site_settings?id=eq.1&select=header_cfg&limit=1').catch(() => null),
    ]);
    if (!st.ok) { console.error('admin_shop_stats failed', st.status, st.text); return json({ error: 'ດຶງສະຖິຕິບໍ່ສຳເລັດ' }, 502); }
    const s0 = set.ok && Array.isArray(set.data) && set.data[0] ? set.data[0] : {};
    const exp = env.SHOP_EXPIRES_AT ? Date.parse(env.SHOP_EXPIRES_AT) : NaN;
    const renew = /^https:\/\//.test(String(env.SHOP_RENEW_URL || '')) ? String(env.SHOP_RENEW_URL) : null;
    return json({
      ok: true,
      stats: st.data,
      shop: { name: s0.store_name || 'DEK MASH', tagline: s0.tagline || '', logo: s0.logo_url || null, banner: s0.hero_image || null, announcement: s0.announcement_text || '', recent_speed: (spd && spd.ok && Array.isArray(spd.data) && spd.data[0] && Number(spd.data[0].recent_speed)) || null, why: (spd && spd.ok && Array.isArray(spd.data) && spd.data[0] && spd.data[0].why_content) || null, discord_bottom: !!(spd && spd.ok && Array.isArray(spd.data) && spd.data[0] && spd.data[0].discord_card_bottom === true), announcement_enabled: !(spd && spd.ok && Array.isArray(spd.data) && spd.data[0] && spd.data[0].announcement_enabled === false), announcement_speed: (spd && spd.ok && Array.isArray(spd.data) && spd.data[0] && Number(spd.data[0].announcement_speed)) || null, discord_style: ['a', 'b'].includes(s0.discord_card_style) ? s0.discord_card_style : 'classic', header_cfg: (hdr && hdr.ok && Array.isArray(hdr.data) && hdr.data[0] && hdr.data[0].header_cfg) || null, why_style: (wsr && wsr.ok && Array.isArray(wsr.data) && wsr.data[0] && wsr.data[0].why_card_style === 'b') ? 'b' : 'classic' },
      rental: { expires_at: Number.isFinite(exp) ? new Date(exp).toISOString() : null, renew_url: renew },
      admin: { name: String(admin.username || admin.email || 'A') },
    });
  } catch (err) {
    console.error('handleShopStats failed:', err);
    return json({ error: 'ເກີດຂໍ້ຜິດພາດ ລອງໃໝ່ອີກຄັ້ງ' }, 502);
  }
}


/* =====================================================================
   Webhook Discord แยกห้อง 6 ประเภท (หน้า webhook-settings.html)
   - เก็บค่าใน KV (SESSIONS) คีย์ webhook:cfg — ไม่ต้องเพิ่มคอลัมน์ใน Supabase
   - ลิงก์ webhook เป็นความลับ: ส่งกลับหน้าแอดมินแบบปิดบังเท่านั้น
   - ข้อความที่ส่งเข้า Discord เป็นภาษาลาวทั้งหมด
   ===================================================================== */
const WH_KEYS = ['low_stock', 'signup', 'purchase_fail', 'out_of_stock', 'topup_fail', 'daily'];
const WH_NAME_TH = { low_stock: 'สินค้าใกล้หมด', signup: 'สมาชิกใหม่', purchase_fail: 'ซื้อไม่สำเร็จ', out_of_stock: 'สินค้าหมด', topup_fail: 'เติมเงินออโต้ไม่สำเร็จ', daily: 'สรุปยอดรายวัน' };
const WH_REASON_LAO = {
  INSUFFICIENT_BALANCE: 'ຍອດເງິນບໍ່ພຽງພໍ',
  OUT_OF_STOCK: 'ສິນຄ້າໝົດສະຕັອກ',
  PRODUCT_PAUSED: 'ສິນຄ້າຢຸດຂາຍຊົ່ວຄາວ',
  PRODUCT_NOT_FOUND: 'ບໍ່ພົບສິນຄ້າ / ໄລຍະເວລາ',
  COUPON: 'ໂຄ້ດສ່ວນຫຼຸດໃຊ້ບໍ່ໄດ້',
  SYSTEM: 'ລະບົບຂັດຂ້ອງ (ບໍ່ຮູ້ສາເຫດ)',
};
const WH_URL_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
const WH_FOOT = 'DEKMASH STORE • ລະບົບແຈ້ງເຕືອນອັດຕະໂນມັດ';
const WH_DEF = () => ({
  low_stock: { on: false, url: '', threshold: 3, all: false, products: [] },
  signup: { on: false, url: '' },
  purchase_fail: { on: false, url: '', reasons: ['INSUFFICIENT_BALANCE', 'OUT_OF_STOCK', 'PRODUCT_NOT_FOUND', 'SYSTEM'] },
  out_of_stock: { on: false, url: '', all: false, products: [] },
  topup_fail: { on: false, url: '' },
  daily: { on: false, url: '', hour: 0 },
});
let whCache = null, whCacheAt = 0;
const whThrottle = new Map();

async function whGetCfg(env, fresh) {
  if (!fresh && whCache && Date.now() - whCacheAt < 30000) return whCache;
  let saved = null;
  if (env.SESSIONS) { try { saved = JSON.parse((await env.SESSIONS.get('webhook:cfg')) || 'null'); } catch { saved = null; } }
  const cfg = WH_DEF();
  if (saved && typeof saved === 'object') for (const k of WH_KEYS) if (saved[k] && typeof saved[k] === 'object') Object.assign(cfg[k], saved[k]);
  whCache = cfg; whCacheAt = Date.now();
  return cfg;
}

const whFmt = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const whP2 = (n) => String(n).padStart(2, '0');
const whDayInfo = (startMs) => { const d = new Date(startMs + 7 * 3600000); return { key: `${d.getUTCFullYear()}-${whP2(d.getUTCMonth() + 1)}-${whP2(d.getUTCDate())}`, text: `${whP2(d.getUTCDate())}/${whP2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}` }; };
const whDayStart = (nowMs) => Math.floor((nowMs + 7 * 3600000) / 86400000) * 86400000 - 7 * 3600000;
const whCut = (s, n) => String(s == null ? '' : s).slice(0, n) || '-';

async function whPost(url, embed) {
  try {
    const res = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'DEKMASH Alert', embeds: [embed] }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) return { ok: true };
    const t = await res.text();
    console.error('whPost: Discord ตอบ', res.status, t.slice(0, 200));
    return { ok: false, status: res.status };
  } catch (e) { console.error('whPost failed', e); return { ok: false, status: 0 }; }
}
async function whSend(env, key, embed, opts) {
  const cfg = await whGetCfg(env);
  const c = cfg[key];
  const url = (opts && opts.url) || c.url;
  if (!url) return { ok: false, error: 'no_url' };
  if (!(opts && opts.force) && !c.on) return { ok: false, error: 'off' };
  return whPost(url, embed);
}
const whEmbed = (o) => ({ title: o.title, description: o.desc, color: o.color, fields: (o.fields || []).map((f) => ({ name: f.name, value: String(f.value).slice(0, 1000) || '-', inline: !!f.inline })), timestamp: new Date().toISOString(), footer: { text: WH_FOOT } });
const whBg = (ctx, p) => { const q = p.catch((e) => console.error('wh task failed', e)); if (ctx && ctx.waitUntil) ctx.waitUntil(q); return q; };

async function whBump(env, name) {
  if (!env.SESSIONS) return 0;
  try {
    const k = `whc:${whDayInfo(whDayStart(Date.now())).key}:${name}`;
    const n = (Number(await env.SESSIONS.get(k)) || 0) + 1;
    await env.SESSIONS.put(k, String(n), { expirationTtl: 3 * 86400 });
    return n;
  } catch { return 0; }
}

/* ---------- embed ของแต่ละประเภท (ตัวอย่างข้อมูลใช้ตอนกดทดสอบ) ---------- */
function whEmbedLowStock(d) {
  return whEmbed({ title: '⚠️ ສິນຄ້າໃກ້ຈະໝົດສະຕັອກ', color: 0xf5a623,
    desc: `ສິນຄ້າ **${whCut(d.name, 200)}** ເຫຼືອສະຕັອກໜ້ອຍແລ້ວ\nກະລຸນາເພີ່ມສະຕັອກໂດຍໄວ ເພື່ອບໍ່ໃຫ້ເສຍໂອກາດຂາຍ 🛒`,
    fields: [
      { name: '📦 ສິນຄ້າ', value: whCut(d.name, 200), inline: true },
      ...(d.duration ? [{ name: '⏱️ ໄລຍະເວລາ', value: whCut(d.duration, 100), inline: true }] : []),
      { name: '📉 ເຫຼືອສະຕັອກ', value: `**${d.stock}** ຊິ້ນ`, inline: true },
      { name: '🔔 ເກນແຈ້ງເຕືອນ', value: `ເຫຼືອ ≤ ${d.threshold} ຊິ້ນ`, inline: true },
    ] });
}
function whEmbedOutStock(d) {
  return whEmbed({ title: '🚫 ສິນຄ້າໝົດສະຕັອກແລ້ວ', color: 0xe53935,
    desc: `ສິນຄ້າ **${whCut(d.name, 200)}** ໝົດສະຕັອກແລ້ວ!\nລູກຄ້າຈະຊື້ບໍ່ໄດ້ຈົນກວ່າຈະເພີ່ມສະຕັອກໃໝ່`,
    fields: [
      { name: '📦 ສິນຄ້າ', value: whCut(d.name, 200), inline: true },
      ...(d.duration ? [{ name: '⏱️ ໄລຍະເວລາ', value: whCut(d.duration, 100), inline: true }] : []),
      { name: '📉 ສະຕັອກ', value: '**0** ຊິ້ນ', inline: true },
    ] });
}
function whEmbedSignup(d) {
  return whEmbed({ title: '🎉 ມີສະມາຊິກໃໝ່ສະໝັກ!', color: 0x2ecc71,
    desc: 'ຍິນດີຕ້ອນຮັບສະມາຊິກໃໝ່ເຂົ້າສູ່ຮ້ານ 💚',
    fields: [
      { name: '👤 ຊື່ຜູ້ໃຊ້', value: whCut(d.username, 100), inline: true },
      { name: '📧 ອີເມວ', value: whCut(d.email, 150), inline: true },
      { name: '📅 ສະໝັກມື້ນີ້', value: `**${d.today}** ຄົນ`, inline: true },
    ] });
}
function whEmbedPurchaseFail(d) {
  const f = [
    { name: '👤 ລູກຄ້າ', value: whCut(d.user, 150), inline: true },
    { name: '📦 ສິນຄ້າ', value: whCut(d.product, 200) + (d.duration ? ` (${d.duration})` : ''), inline: true },
    { name: '❗ ເຫດຜົນ', value: `**${WH_REASON_LAO[d.reason] || WH_REASON_LAO.SYSTEM}**`, inline: false },
  ];
  if (d.reason === 'INSUFFICIENT_BALANCE' && d.price != null) {
    f.push({ name: '💰 ຍອດເງິນຄົງເຫຼືອ', value: `${whFmt(d.balance)} ₭`, inline: true });
    f.push({ name: '🏷️ ລາຄາສິນຄ້າ', value: `${whFmt(d.price)} ₭`, inline: true });
    f.push({ name: '➖ ຂາດອີກ', value: `**${whFmt(Math.max(0, d.price - d.balance))} ₭**`, inline: true });
  }
  if (d.detail) f.push({ name: '🛠️ ລາຍລະອຽດ', value: '```' + String(d.detail).slice(0, 300).replace(/`/g, "'") + '```', inline: false });
  return whEmbed({ title: '❌ ລູກຄ້າສັ່ງຊື້ບໍ່ສຳເລັດ', color: 0xe53935, desc: 'ມີການສັ່ງຊື້ທີ່ບໍ່ສຳເລັດ ກວດສອບຂໍ້ມູນດ້ານລຸ່ມ 👇', fields: f });
}
function whEmbedTopupFail(d) {
  const f = [
    { name: '👤 ລູກຄ້າ', value: whCut(d.user, 150), inline: true },
    { name: '💵 ຈຳນວນເງິນ', value: `${whFmt(d.amount)} ₭`, inline: true },
    { name: '❗ ເຫດຜົນ', value: `**${whCut(d.reason, 300)}**`, inline: false },
  ];
  if (d.ref) f.push({ name: '🔖 ເລກອ້າງອີງ', value: '`' + String(d.ref).slice(0, 60).replace(/`/g, '') + '`', inline: true });
  f.push({ name: '📌 ສະຖານະ', value: d.handed ? 'ສົ່ງໃຫ້ແອດມິນກວດຄືນດ້ວຍມື' : 'ປະຕິເສດອັດຕະໂນມັດ (ລູກຄ້າໄດ້ຮັບແຈ້ງແລ້ວ)', inline: true });
  if (d.detail) f.push({ name: '🛠️ Error', value: '```' + String(d.detail).slice(0, 300).replace(/`/g, "'") + '```', inline: false });
  return whEmbed({ title: '💸 ເຕີມເງິນອັດຕະໂນມັດບໍ່ສຳເລັດ', color: 0xff7043, desc: 'ລະບົບເຕີມເງິນອັດຕະໂນມັດຂຶ້ນ error ກະລຸນາກວດສອບ', fields: f });
}

/* ---------- รายงานยอดรายวัน ---------- */
async function whFetchAll(env, table, params) {
  const out = [];
  for (let off = 0; off < 20000; off += 1000) {
    const rows = await supabaseSelect(env, table, Object.assign({}, params, { limit: '1000', offset: String(off) }));
    out.push(...(rows || []));
    if (!rows || rows.length < 1000) break;
  }
  return out;
}
async function whBuildDaily(env, dayOffset) {
  const now = Date.now(), DAY = 86400000;
  const todayStart = whDayStart(now);
  const start = dayOffset ? todayStart - DAY : todayStart;
  const end = dayOffset ? todayStart : now + 1;
  const pStart = start - DAY, pEnd = dayOffset ? start : start + (now - todayStart);
  const win = (a, b) => `(created_at.gte.${new Date(a).toISOString()},created_at.lt.${new Date(b).toISOString()})`;
  const [orders, prev, topups] = await Promise.all([
    whFetchAll(env, 'orders', { select: 'product_name,price,created_at', status: 'eq.completed', and: win(start, end), order: 'created_at.asc' }),
    whFetchAll(env, 'orders', { select: 'price', status: 'eq.completed', and: win(pStart, pEnd), order: 'created_at.asc' }).catch(() => []),
    whFetchAll(env, 'topup_requests', { select: 'amount', status: 'eq.approved', and: win(start, end), order: 'created_at.asc' }).catch(() => []),
  ]);
  const sum = (a, k) => a.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const revenue = sum(orders, 'price'), count = orders.length, prevRev = sum(prev, 'price');
  const byProd = new Map(), byHour = new Array(24).fill(0);
  for (const o of orders) {
    const n = o.product_name || 'ບໍ່ລະບຸ';
    const e = byProd.get(n) || { q: 0, r: 0 }; e.q += 1; e.r += Number(o.price) || 0; byProd.set(n, e);
    byHour[new Date(new Date(o.created_at).getTime() + 7 * 3600000).getUTCHours()] += Number(o.price) || 0;
  }
  const top = [...byProd.entries()].sort((a, b) => b[1].r - a[1].r).slice(0, 5);
  const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
  const peak = byHour.some((x) => x > 0) ? byHour.indexOf(Math.max(...byHour)) : -1;
  const di = whDayInfo(start);
  let cmp = '—';
  if (prevRev > 0) { const pc = ((revenue - prevRev) / prevRev) * 100; cmp = `${pc >= 0 ? '🔺 +' : '🔻 '}${pc.toFixed(1)}%`; }
  else if (revenue > 0) cmp = '🔺 ໃໝ່';
  const cnt = async (n) => (env.SESSIONS ? Number(await env.SESSIONS.get(`whc:${di.key}:${n}`)) || 0 : 0);
  const [nSign, nPF, nTF] = await Promise.all([cnt('signup'), cnt('pfail'), cnt('tfail')]);
  return whEmbed({
    title: `📊 ສະຫຼຸບຍອດປະຈຳວັນ • ${di.text}`, color: 0x2ecc71,
    desc: `${dayOffset ? 'ສະຫຼຸບຂອງມື້ວານທັງມື້' : 'ສະຫຼຸບຍອດຂອງມື້ນີ້ ຈົນເຖິງຕອນນີ້'} (ເວລາລາວ)\n\n💰 **ຍອດຂາຍລວມ**\n\`\`\`fix\n${whFmt(revenue)} ₭\n\`\`\``,
    fields: [
      { name: '🧾 ຈຳນວນອໍເດີ', value: `**${whFmt(count)}** ອໍເດີ`, inline: true },
      { name: '📈 ສະເລ່ຍ / ອໍເດີ', value: `${whFmt(count ? revenue / count : 0)} ₭`, inline: true },
      { name: dayOffset ? '↕️ ທຽບມື້ກ່ອນ' : '↕️ ທຽບມື້ວານ (ເວລາດຽວກັນ)', value: cmp, inline: true },
      { name: '💳 ຍອດເຕີມເງິນ', value: `**${whFmt(sum(topups, 'amount'))} ₭**\n${whFmt(topups.length)} ລາຍການ`, inline: true },
      { name: '👥 ສະມາຊິກໃໝ່', value: `**${nSign}** ຄົນ`, inline: true },
      { name: '⏰ ຊ່ວງຂາຍດີສຸດ', value: peak >= 0 ? `${whP2(peak)}:00 – ${whP2(peak)}:59\n${whFmt(byHour[peak])} ₭` : '—', inline: true },
      { name: '❌ ສັ່ງຊື້ບໍ່ສຳເລັດ', value: `${nPF} ຄັ້ງ`, inline: true },
      { name: '💸 ເຕີມເງິນອັດຕະໂນມັດບໍ່ສຳເລັດ', value: `${nTF} ຄັ້ງ`, inline: true },
      { name: '🏆 ສິນຄ້າຂາຍດີ Top 5', value: top.length ? top.map((t, i) => `${medals[i]} **${whCut(t[0], 60)}**\n┗ ${t[1].q} ຊິ້ນ • ${whFmt(t[1].r)} ₭`).join('\n') : 'ຍັງບໍ່ມີການຂາຍ', inline: false },
    ],
  });
}

/* ---------- สต็อก: ใกล้หมด / หมด (แจ้งเฉพาะตอน "เปลี่ยนสถานะ" กันสแปม) ---------- */
async function whStockVariants(env, cfg, onlyProductId) {
  const want = (c) => (c.on && c.url ? c : null);
  const lo = want(cfg.low_stock), out = want(cfg.out_of_stock);
  if (!lo && !out) return [];
  const prodFilter = { select: 'id,name,duration_enabled', or: '(archived.is.null,archived.eq.false)' };
  let products = await supabaseSelect(env, 'products', prodFilter);
  products = (products || []).filter((p) => (!onlyProductId || String(p.id) === String(onlyProductId)));
  const sel = (c) => (c ? (c.all ? null : new Set((c.products || []).map(String))) : undefined);
  const loSel = sel(lo), outSel = sel(out);
  const inSel = (s, id) => s === undefined ? false : (s === null ? true : s.has(String(id)));
  products = products.filter((p) => inSel(loSel, p.id) || inSel(outSel, p.id));
  if (!products.length) return [];
  const ids = products.map((p) => p.id);
  const durs = await supabaseSelect(env, 'product_durations', { select: 'id,product_id,label', product_id: `in.(${ids.join(',')})` }).catch(() => []);
  const dIds = (durs || []).map((d) => d.id);
  const [ps, ds] = await Promise.all([
    supabaseRpc(env, 'get_bulk_product_stock', { product_ids: ids }),
    dIds.length ? supabaseRpc(env, 'get_bulk_duration_stock', { duration_ids: dIds }) : [],
  ]);
  const pm = new Map((ps || []).map((r) => [String(r.product_id), Number(r.stock) || 0]));
  const dm = new Map((ds || []).map((r) => [String(r.duration_id), Number(r.stock) || 0]));
  const rows = [];
  for (const p of products) {
    const own = (durs || []).filter((d) => String(d.product_id) === String(p.id));
    const flags = { lo: inSel(loSel, p.id), out: inSel(outSel, p.id) };
    if (p.duration_enabled && own.length) own.forEach((d) => rows.push({ vid: 'd' + d.id, name: p.name, duration: d.label, stock: dm.get(String(d.id)) || 0, ...flags }));
    else rows.push({ vid: 'p' + p.id, name: p.name, duration: '', stock: pm.get(String(p.id)) || 0, ...flags });
  }
  return rows;
}
async function whCheckStock(env, onlyProductId) {
  if (!env.SESSIONS) return;
  const cfg = await whGetCfg(env);
  const rows = await whStockVariants(env, cfg, onlyProductId);
  const th = Math.max(1, Number(cfg.low_stock.threshold) || 3);
  for (const r of rows) {
    const next = r.stock <= 0 ? 'out' : (r.stock <= th ? 'low' : '');
    const key = `whs:${r.vid}`;
    const prev = (await env.SESSIONS.get(key)) || '';
    if (next === prev) continue;
    if (next) await env.SESSIONS.put(key, next, { expirationTtl: 90 * 86400 }); else await env.SESSIONS.delete(key);
    if (next === 'out' && r.out) await whSend(env, 'out_of_stock', whEmbedOutStock(r));
    else if (next === 'low' && prev === '' && r.lo) await whSend(env, 'low_stock', whEmbedLowStock({ ...r, threshold: th }));
  }
}

/* ---------- ตัวแจ้งเตือนที่ผูกกับเหตุการณ์ ---------- */
async function whNotifySignup(env, d) {
  try {
    const n = await whBump(env, 'signup');
    await whSend(env, 'signup', whEmbedSignup({ ...d, today: n || 1 }));
  } catch (e) { console.error('whNotifySignup', e); }
}
async function whNotifyPurchaseFail(env, d) {
  try {
    await whBump(env, 'pfail');
    const cfg = await whGetCfg(env);
    const c = cfg.purchase_fail;
    if (!c.on || !c.url || !(c.reasons || []).includes(d.reason)) return;
    const tk = `${d.userId}:${d.reason}:${d.productId}`;
    if (Date.now() - (whThrottle.get(tk) || 0) < 60000) return; // ลูกค้ากดซ้ำรัวๆ ไม่ส่งซ้ำใน 1 นาที
    whThrottle.set(tk, Date.now());
    if (whThrottle.size > 500) whThrottle.clear();
    let product = '-', duration = '', price = null, balance = 0;
    try {
      const pr = await supabaseSelect(env, 'products', { select: 'name,price', id: `eq.${d.productId}`, limit: '1' });
      if (pr && pr[0]) { product = pr[0].name; price = Number(pr[0].price) || 0; }
      if (d.durationId) {
        const du = await supabaseSelect(env, 'product_durations', { select: 'label,price', id: `eq.${d.durationId}`, limit: '1' });
        if (du && du[0]) { duration = du[0].label; if (du[0].price != null) price = Number(du[0].price) || 0; }
      }
      if (d.reason === 'INSUFFICIENT_BALANCE') {
        const w = await supabaseSelect(env, 'wallets', { select: 'balance', user_id: `eq.${d.userId}`, limit: '1' });
        balance = (w && w[0] && Number(w[0].balance)) || 0;
      }
    } catch (e) { console.error('whNotifyPurchaseFail lookup', e); }
    await whSend(env, 'purchase_fail', whEmbedPurchaseFail({ user: d.email || d.userId, product, duration, reason: d.reason, price, balance, detail: d.detail }));
  } catch (e) { console.error('whNotifyPurchaseFail', e); }
}
const whReasonFromKey = (k) => (!k ? 'SYSTEM' : (k.startsWith('COUPON') ? 'COUPON' : k));
async function whNotifyTopupFail(env, d) {
  try {
    await whBump(env, 'tfail');
    await whSend(env, 'topup_fail', whEmbedTopupFail(d));
  } catch (e) { console.error('whNotifyTopupFail', e); }
}
function whTopupReasonLao(r) {
  const s = String(r || '');
  if (/TOPUP_API_KEY/.test(s)) return 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ API ກວດສະລິບອັດຕະໂນມັດ';
  if (/no QR/.test(s)) return 'ອ່ານ QR ໃນສະລິບບໍ່ໄດ້ ແລະ ບໍ່ມີເລກອ້າງອີງ';
  if (/api http (401|403)/.test(s)) return 'API ກວດສະລິບປະຕິເສດ (ກວດ API Key)';
  if (/api http 402/.test(s)) return 'ເຄຣດິດ API ກວດສະລິບໝົດ';
  if (/api http 429/.test(s)) return 'API ກວດສະລິບຖືກຈຳກັດຈຳນວນຄັ້ງ';
  if (/api http|api exception/.test(s)) return 'ລະບົບກວດສະລິບຂັດຂ້ອງ';
  if (/receiver/.test(s)) return 'ບັນຊີ/ຊື່ຜູ້ຮັບໃນສະລິບບໍ່ຕົງ ຫຼື ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ';
  return 'ເຕີມອັດຕະໂນມັດບໍ່ໄດ້ — ສົ່ງໃຫ້ແອດມິນກວດ';
}

/* ---------- cron (ทุกชั่วโมง): รายงานรายวัน + ตรวจสต็อก ---------- */
async function whCron(env) {
  try { await cleanupDecidedSlips(env); } catch (e) { console.error('whCron slip cleanup', e); }
  try { await whCheckStock(env); } catch (e) { console.error('whCron stock', e); }
  try {
    const cfg = await whGetCfg(env, true);
    const c = cfg.daily;
    if (!c.on || !c.url || !env.SESSIONS) return;
    const lao = new Date(Date.now() + 7 * 3600000);
    if (lao.getUTCHours() !== (Number(c.hour) || 0)) return;
    const mark = `whdaily:${whDayInfo(whDayStart(Date.now())).key}`;
    if (await env.SESSIONS.get(mark)) return;
    await env.SESSIONS.put(mark, '1', { expirationTtl: 2 * 86400 });
    const r = await whSend(env, 'daily', await whBuildDaily(env, (Number(c.hour) || 0) === 0 ? 1 : 0));
    if (!r.ok) await env.SESSIONS.delete(mark);
  } catch (e) { console.error('whCron daily', e); }
}

/* ---------- API หน้าแอดมิน ---------- */
const whMask = (u) => (u ? 'https://discord.com/api/webhooks/••••' + u.slice(-6) : '');
async function handleAdminWebhooks(request, env, url) {
  const admin = await getSessionUser(request, env);
  if (!admin || !admin.isAdmin) return json({ error: 'ไม่มีสิทธิ์เข้าถึง — ต้องล็อกอินเป็นแอดมินก่อน' }, 403);
  if (!env.SESSIONS) return json({ error: 'ยังไม่ได้ผูก KV (SESSIONS) กับ Worker' }, 500);
  const sub = url.pathname.replace('/api/admin/webhooks', '');

  if (sub === '' && request.method === 'GET') {
    const cfg = await whGetCfg(env, true);
    const out = {};
    for (const k of WH_KEYS) { const { url: u, ...rest } = cfg[k]; out[k] = { ...rest, url_set: !!u, url_mask: whMask(u) }; }
    let products = [];
    try {
      const ps = await supabaseSelect(env, 'products', { select: 'id,name,category,duration_enabled,paused', or: '(archived.is.null,archived.eq.false)', order: 'name.asc' });
      const ids = (ps || []).map((p) => p.id);
      const durs = ids.length ? await supabaseSelect(env, 'product_durations', { select: 'id,product_id' }).catch(() => []) : [];
      const [a, b] = await Promise.all([
        ids.length ? supabaseRpc(env, 'get_bulk_product_stock', { product_ids: ids }) : [],
        durs.length ? supabaseRpc(env, 'get_bulk_duration_stock', { duration_ids: durs.map((d) => d.id) }) : [],
      ]);
      const pm = new Map((a || []).map((r) => [String(r.product_id), Number(r.stock) || 0]));
      const dm = new Map((b || []).map((r) => [String(r.duration_id), Number(r.stock) || 0]));
      products = (ps || []).map((p) => {
        const own = durs.filter((d) => String(d.product_id) === String(p.id));
        const stock = (p.duration_enabled && own.length) ? own.reduce((s, d) => s + (dm.get(String(d.id)) || 0), 0) : (pm.get(String(p.id)) || 0);
        return { id: p.id, name: p.name, category: p.category || '', stock };
      });
    } catch (e) { console.error('webhooks products', e); }
    return json({ ok: true, cfg: out, products, reasons: Object.entries(WH_REASON_LAO).map(([k, v]) => ({ key: k, label: v })) });
  }

  if (sub === '' && request.method === 'POST') {
    let body = null;
    try { body = await request.json(); } catch { return json({ error: 'ข้อมูลไม่ถูกต้อง' }, 400); }
    const inc = (body && body.cfg) || {};
    const cfg = await whGetCfg(env, true);
    for (const k of WH_KEYS) {
      const i = inc[k]; if (!i || typeof i !== 'object') continue;
      const o = cfg[k];
      if (i.url === null) o.url = '';
      else if (typeof i.url === 'string' && i.url.trim()) {
        if (!WH_URL_RE.test(i.url.trim())) return json({ error: `ลิงก์ Webhook ของ "${WH_NAME_TH[k]}" ไม่ถูกต้อง (ต้องเป็นลิงก์ Discord Webhook)` }, 400);
        o.url = i.url.trim();
      }
      if (i.on !== undefined) o.on = i.on === true;
      if (o.on && !o.url) return json({ error: `กรุณาใส่ลิงก์ Webhook ของ "${WH_NAME_TH[k]}" ก่อนเปิดใช้งาน` }, 400);
      if (k === 'low_stock' || k === 'out_of_stock') {
        if (i.all !== undefined) o.all = i.all === true;
        if (Array.isArray(i.products)) o.products = [...new Set(i.products.map(String).filter((x) => /^[\w-]{1,64}$/.test(x)))].slice(0, 1000);
      }
      if (k === 'low_stock' && i.threshold !== undefined) { const t = Math.round(Number(i.threshold)); if (!(t >= 1 && t <= 1000)) return json({ error: 'จำนวนที่ให้เตือนต้องอยู่ระหว่าง 1–1000' }, 400); o.threshold = t; }
      if (k === 'purchase_fail' && Array.isArray(i.reasons)) o.reasons = i.reasons.filter((x) => WH_REASON_LAO[x]);
      if (k === 'daily' && i.hour !== undefined) { const h = Math.round(Number(i.hour)); if (!(h >= 0 && h <= 23)) return json({ error: 'ชั่วโมงไม่ถูกต้อง' }, 400); o.hour = h; }
    }
    await env.SESSIONS.put('webhook:cfg', JSON.stringify(cfg));
    whCache = null;
    return json({ ok: true });
  }

  if (sub === '/test' && request.method === 'POST') {
    let body = null;
    try { body = await request.json(); } catch { return json({ error: 'ข้อมูลไม่ถูกต้อง' }, 400); }
    const k = String(body && body.key);
    if (!WH_KEYS.includes(k)) return json({ error: 'ประเภทไม่ถูกต้อง' }, 400);
    let u = body.url ? String(body.url).trim() : '';
    if (u && !WH_URL_RE.test(u)) return json({ error: 'ลิงก์ Webhook ไม่ถูกต้อง (ต้องเป็นลิงก์ Discord Webhook)' }, 400);
    const cfg = await whGetCfg(env, true);
    u = u || cfg[k].url;
    if (!u) return json({ error: 'ยังไม่ได้ใส่ลิงก์ Webhook' }, 400);
    const prod = String(body.product || '').slice(0, 100) || 'ສິນຄ້າຕົວຢ່າງ (ທົດສອບ)';
    const T = '🧪 [ທົດສອບ] ';
    let em;
    if (k === 'low_stock') em = whEmbedLowStock({ name: prod, stock: Math.max(1, Math.min(Number(cfg.low_stock.threshold) || 3, 3)), threshold: cfg.low_stock.threshold || 3 });
    else if (k === 'out_of_stock') em = whEmbedOutStock({ name: prod });
    else if (k === 'signup') em = whEmbedSignup({ username: 'ຜູ້ໃຊ້ທົດສອບ', email: 'test@example.com', today: 1 });
    else if (k === 'purchase_fail') em = whEmbedPurchaseFail({ user: 'test@example.com', product: prod, reason: 'INSUFFICIENT_BALANCE', price: 50000, balance: 20000 });
    else if (k === 'topup_fail') em = whEmbedTopupFail({ user: 'test@example.com', amount: 100000, reason: 'ສະລິບໃບນີ້ຖືກໃຊ້ແລ້ວ', ref: 'TEST123456', detail: 'api http 400 (ຕົວຢ່າງ)' });
    else em = await whBuildDaily(env, 0);
    em.title = T + em.title;
    const r = await whPost(u, em);
    if (!r.ok) return json({ error: r.status === 404 || r.status === 401 ? 'Discord ตอบกลับว่าไม่พบ Webhook นี้ (อาจถูกลบ/ลิงก์ผิด)' : 'ส่งเข้า Discord ไม่สำเร็จ (' + (r.status || 'timeout') + ')' }, 502);
    return json({ ok: true });
  }
  return json({ error: 'Not found' }, 404);
}
