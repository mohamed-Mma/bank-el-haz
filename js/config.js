// إعدادات التطبيق العامة
export const APP = {
  name: 'بنك الحظ',
  nameEn: 'Bank El Haz',
  version: '2.2.0',
  peerPrefix: 'cubefire-',        // بادئة معرّف PeerJS كما في المواصفات
  // رمز الغرفة ٦ خانات: أربع خانات تعطي ٣٢^٤ ≈ ١٠٤٨ ألف احتمال فقط،
  // فيصطدم رمز غرفة برمز غرفة أخرى على خادم الإشارات العام. ٣٢^٦ ≈ ١٫٠٧ مليار.
  roomCodeLength: 6,
  maxPlayers: 4,
  minPlayers: 2,
  storageKey: 'bank-el-haz-v1',
  // إعدادات ICE: كل القيم هنا قابلة للاستبدال، ولا تُوضع بيانات TURN خاصة داخل الكود.
  iceServers: {
    // خوادم STUN العامة (تعمل بدون أي حساب)
    stun: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' }
    ],
    // TURN: يحتاج خدمة TURN حقيقية وبيانات اعتماد صحيحة. اتركه فارغاً إن لم يكن عندك.
    // مثال (لا تضع بيانات حقيقية هنا إن كان المستودع عاماً):
    // { urls: 'turn:turn.example.com:3478', username: 'USER', credential: 'PASS' }
    turn: []
  },
  // وقت انتهاء محاولات الاتصال
  connectionTimeoutMs: 10000,
  hostTimeoutMs: 12000,
  // إعادة الاتصال التلقائي
  reconnect: {
    attempts: 3,
    baseDelayMs: 600,
    maxDelayMs: 3000,
    identityTtlMs: 1000 * 60 * 30
  },
  // ترحيل المضيف
  migration: {
    enabled: true,
    detectTimeoutMs: 7000,      // مدة انتظار نبضات المضيف قبل اعتباره منقطعاً
    claimRetryMs: 900,          // إعادة محاولة حجز معرّف الغرفة
    claimAttempts: 8,
    heartbeatMs: 4000
  },
  // قواعد الاتصال: نبضة كل 5 ثوانٍ، وقياس جودة الاتصال
  quality: {
    pingIntervalMs: 5000,
    goodMs: 180,
    fairMs: 450
  },
  // مهلة تخطي دور اللاعب غير المتصل (يملكها المضيف)
  disconnectedSkipMs: 45000
};

// بناء قائمة خوادم ICE من الإعدادات القابلة للتعديل
export function getIceServers() {
  const list = [];
  const cfg = APP.iceServers || {};
  for (const s of cfg.stun || []) if (s && s.urls) list.push({ urls: s.urls });
  for (const t of cfg.turn || []) {
    if (!t || !t.urls) continue;
    // لا نضيف خادم TURN بلا بيانات اعتماد: خادم TURN بلا حساب لا يعمل، ولا ندّعي غير ذلك.
    if (!t.username || !t.credential) continue;
    list.push({ urls: t.urls, username: t.username, credential: t.credential });
  }
  return list;
}

// تشخيص الاتصال: يوضّح للمستخدم ما هو مُهيّأ فعلاً وما هو ناقص
export function iceDiagnostics() {
  const cfg = APP.iceServers || {};
  const stun = (cfg.stun || []).filter((s) => s && s.urls).map((s) => s.urls);
  const turnConfigured = (cfg.turn || []).filter((t) => t && t.urls);
  const turnReady = turnConfigured.filter((t) => t.username && t.credential);
  return {
    stun,
    turnConfigured: turnConfigured.length,
    turnReady: turnReady.length,
    turnSupported: typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function',
    // لا يوجد TURN عامل = الاتصال قد يفشل خلف شبكات صارمة
    turnActive: turnReady.length > 0,
    note: turnReady.length
      ? 'TURN مُهيّأ ببيانات اعتماد — سيُستخدم عند فشل الاتصال المباشر.'
      : 'لا يوجد TURN عامل. الاتصال المباشر يعمل في معظم الشبكات، لكنه قد يفشل خلف شبكات صارمة أو جدران حماية. TURN يحتاج خدمة حقيقية وبيانات اعتماد.'
  };
}

export const PLAYER_COLORS = [
  { id: 'red',    ar: 'أحمر',  hex: '#d84343', dark: '#9c2b2b' },
  { id: 'blue',   ar: 'أزرق',  hex: '#2f6fd0', dark: '#1f4b91' },
  { id: 'green',  ar: 'أخضر',  hex: '#2f9e58', dark: '#1e6b3a' },
  { id: 'orange', ar: 'برتقالي', hex: '#e08a2e', dark: '#a35f16' }
];
