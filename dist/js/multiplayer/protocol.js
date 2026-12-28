// بروتوكول الرسائل بين المضيف والعملاء — الإصدار ٢: تحقق، منع تكرار، وترحيل مضيف
import { APP } from '../config.js';

export const PROTOCOL_VERSION = 2;

export const MSG = {
  HELLO: 'HELLO',
  HELLO_ACK: 'HELLO_ACK',
  REJECT: 'REJECT',
  LOBBY: 'LOBBY',
  START: 'START',
  ACTION: 'ACTION',
  STATE: 'STATE',
  EVENT: 'EVENT',
  PING: 'PING',
  PONG: 'PONG',
  LEAVE: 'LEAVE',
  HOST_LEFT: 'HOST_LEFT',
  HOST_CHANGED: 'HOST_CHANGED',
  ERROR: 'ERROR',
  KICKED: 'KICKED',
  READY: 'READY',
  LOCK: 'LOCK',
  SYNC_REQUEST: 'SYNC_REQUEST',
  MIGRATING: 'MIGRATING',
  MIGRATION_STATE: 'MIGRATION_STATE',
  MIGRATION_ACK: 'MIGRATION_ACK',
  PAUSED: 'PAUSED',
  RESUMED: 'RESUMED',
  DIAG: 'DIAG',
  CHAT: 'CHAT',
  CALL: 'CALL'
};

let seq = 0;
export function messageId() {
  seq += 1;
  return `m${Date.now().toString(36)}${seq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

let actionSeq = 0;
export function actionId() {
  actionSeq += 1;
  return `a${Date.now().toString(36)}${actionSeq.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function makeMessage(type, senderId, gameId, payload = {}, extra = {}) {
  return {
    type,
    id: messageId(),
    senderId: senderId || 'unknown',
    gameId: gameId || 'lobby',
    payload,
    ts: Date.now(),
    v: PROTOCOL_VERSION,
    ...extra
  };
}

export function validateMessage(msg, options = {}) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { ok: false, reason: 'رسالة غير صالحة' };
  if (typeof msg.type !== 'string' || !Object.values(MSG).includes(msg.type)) return { ok: false, reason: 'نوع رسالة غير معروف' };
  if (typeof msg.id !== 'string' || msg.id.length < 3 || msg.id.length > 64) return { ok: false, reason: 'معرّف رسالة غير صالح' };
  if (typeof msg.senderId !== 'string' || msg.senderId.length > 64) return { ok: false, reason: 'مرسل غير صالح' };
  if (typeof msg.gameId !== 'string' || msg.gameId.length > 64) return { ok: false, reason: 'معرّف لعبة غير صالح' };
  if (typeof msg.ts !== 'number' || Math.abs(Date.now() - msg.ts) > 1000 * 60 * 10) return { ok: false, reason: 'طابع زمني غير صالح' };
  if (msg.payload != null && typeof msg.payload !== 'object') return { ok: false, reason: 'حمولة غير صالحة' };
  if (options.gameId && msg.gameId !== options.gameId && msg.type !== MSG.HELLO) {
    return { ok: false, reason: 'جلسة لعبة مختلفة' };
  }
  return { ok: true };
}

// حارس معرّفات الرسائل: يمنع تنفيذ نفس الرسالة مرتين (حجم محدود)
export class MessageGuard {
  constructor(limit = 400) {
    this.limit = limit;
    this.ids = new Set();
    this.order = [];
  }
  seen(id) {
    return this.ids.has(id);
  }
  add(id) {
    if (this.ids.has(id)) return false;
    this.ids.add(id);
    this.order.push(id);
    if (this.order.length > this.limit) {
      const old = this.order.shift();
      this.ids.delete(old);
    }
    return true;
  }
  check(id) {
    if (this.seen(id)) return false;
    this.add(id);
    return true;
  }
  reset() {
    this.ids.clear();
    this.order = [];
  }
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // بدون حروف/أرقام متشابهة
export function randomRoomCode(length = APP.roomCodeLength) {
  let out = '';
  const arr = new Uint32Array(length);
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
  else for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 1e9);
  for (let i = 0; i < length; i++) out += ALPHABET[arr[i] % ALPHABET.length];
  return out;
}

export function randomToken(length = 24) {
  const bytes = new Uint8Array(length);
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
  else for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes).map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, length);
}

export function normalizeRoomCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, APP.roomCodeLength);
}

export function isValidRoomCode(code) {
  return new RegExp(`^[A-Z0-9]{${APP.roomCodeLength}}$`).test(code);
}

export function peerIdForRoom(code) {
  return APP.peerPrefix + code;
}
