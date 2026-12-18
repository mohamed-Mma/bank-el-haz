// إدارة حالة الاتصال والرسائل الواضحة للمستخدم + مؤشر الجودة والتشخيص
import { APP, iceDiagnostics } from '../config.js';

export const CONN_STATE = {
  IDLE: 'idle',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting',
  DISCONNECTED: 'disconnected',
  MIGRATING: 'migrating',
  PAUSED: 'paused',
  ERROR: 'error'
};

export const REJECT_TEXT = {
  ROOM_FULL: 'الغرفة ممتلئة. جرّب غرفة أخرى أو انتظر خروج لاعب.',
  GAME_STARTED: 'اللعبة بدأت بالفعل في هذه الغرفة. اطلب من المضيف إنشاء غرفة جديدة.',
  DUPLICATE_NAME: 'يوجد لاعب بنفس الاسم في الغرفة، اختر اسماً آخر.',
  NOT_JOINED: 'لم يتم التعرف على عضويتك في الغرفة.',
  ROOM_NOT_FOUND: 'الغرفة غير موجودة. تأكد من الرمز ومن أن المضيف ما زال في الغرفة.',
  ROOM_LOCKED: 'المضيف أقفل الغرفة، لا يمكن الانضمام الآن.',
  BAD_TOKEN: 'هوية اللاعب لا تطابق الجلسة الأصلية. اطلب من المضيف إعادة دعوتك.',
  TIMEOUT: 'انتهت مهلة الاتصال. قد يكون الاتصال محجوباً من الشبكة (جدار حماية أو شبكة تمنع WebRTC).',
  PEERJS_MISSING: 'تعذّر تحميل مكتبة PeerJS من الشبكة. تحقق من اتصالك بالإنترنت ثم أعد تحميل الصفحة.',
  SIGNALING: 'تعذّر الوصول إلى خادم إشارات PeerJS. اللعبة المحلية تعمل بدون إنترنت.'
};

export function describeError(err) {
  if (!err) return 'حدث خطأ غير معروف.';
  if (typeof err === 'string') return REJECT_TEXT[err] || err;
  if (err.code && REJECT_TEXT[err.code]) return REJECT_TEXT[err.code];
  if (err.message === 'PEERJS_MISSING') return REJECT_TEXT.PEERJS_MISSING;
  if (err.message === 'TIMEOUT') return REJECT_TEXT.TIMEOUT;
  if (err.message === 'ROOM_CODE_FAILED') return 'تعذّر إنشاء غرفة برمز متاح. أعد المحاولة بعد لحظات.';
  if (err.type === 'peer-unavailable') return REJECT_TEXT.ROOM_NOT_FOUND;
  if (err.type === 'unavailable-id') return 'رمز الغرفة مستخدم بالفعل، أعد المحاولة.';
  if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') return REJECT_TEXT.SIGNALING;
  return err.message || 'تعذّر إكمال الاتصال.';
}

// مؤشر جودة الاتصال: يعتمد على زمن الذهاب والعودة الفعلي
export function qualityLabel(rtt, state) {
  if (state === 'paused') return { label: 'متوقف', kind: 'bad' };
  if (state === 'migrating') return { label: 'ترحيل…', kind: 'warn' };
  if (state === 'reconnecting' || state === 'lost') return { label: 'انقطع', kind: 'bad' };
  if (state === 'connected' && (rtt == null || !Number.isFinite(rtt))) return { label: 'متصل', kind: 'ok' };
  if (rtt <= APP.quality.goodMs) return { label: 'ممتاز', kind: 'ok' };
  if (rtt <= APP.quality.fairMs) return { label: 'جيد', kind: 'ok' };
  return { label: 'ضعيف', kind: 'warn' };
}

export function connectionDiagnostics(extra = {}) {
  const ice = iceDiagnostics();
  return {
    ice,
    ...extra,
    lines: [
      `STUN: ${ice.stun.length ? ice.stun.join(' , ') : 'لا يوجد'}`,
      `TURN: ${ice.turnActive ? `مُهيّأ (${ice.turnReady})` : 'غير مُهيّأ — لا يمكن ضمان الاتصال خلف شبكات صارمة'}`,
      `WebRTC: ${ice.turnSupported ? 'مدعوم في هذا المتصفح' : 'غير مدعوم'}`,
      ice.note
    ]
  };
}
