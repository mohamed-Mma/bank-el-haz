// جلسة العميل: ترسل إجراءات فقط، تعيد الاتصال تلقائياً، وتشارك في ترحيل المضيف
import { APP } from '../config.js';
import { PeerManager } from './peer-manager.js';
import { MSG, makeMessage, validateMessage, actionId } from './protocol.js';
import { SequenceGuard, checksum, SNAPSHOT_VERSION } from './synchronization.js';
import { electHost, validateMigration } from './migration.js';
import { saveIdentity, retry, wait } from './reconnect.js';

export class ClientSession {
  constructor(handlers = {}) {
    this.peers = new PeerManager();
    this.conn = null;
    this.playerId = null;
    this.token = null;
    this.roomCode = null;
    this.gameId = null;
    this.hostId = null;
    this.guard = new SequenceGuard();
    this.seq = 0;
    this.actionSeq = 0;
    this.lastRoster = [];
    this.lastSnapshot = null;
    this.pendingMigration = null;
    this.connected = false;
    this.migrating = false;
    this.closedByUser = false;
    this.lastHostMessageAt = Date.now();
    this.rtt = null;
    this.watchdog = null;

    this.onLobby = handlers.onLobby || (() => {});
    this.onStart = handlers.onStart || (() => {});
    this.onState = handlers.onState || (() => {});
    this.onReject = handlers.onReject || (() => {});
    this.onError = handlers.onError || (() => {});
    this.onHostLeft = handlers.onHostLeft || (() => {});
    this.onStatus = handlers.onStatus || (() => {});
    this.onAck = handlers.onAck || (() => {});
    this.onBecomeHost = handlers.onBecomeHost || (async () => {});
    this.onPaused = handlers.onPaused || (() => {});
    this.onResumed = handlers.onResumed || (() => {});
    this.onKicked = handlers.onKicked || (() => {});
    this.onQuality = handlers.onQuality || (() => {});
    this.onChat = handlers.onChat || (() => {});
    this.onCall = handlers.onCall || (() => {});
  }

  async join(roomCode, profile) {
    this.roomCode = roomCode;
    this.profile = profile;
    await this.connectWithRetry(2);
    return this.conn;
  }

  // محاولة اتصال، ثم إعادة محاولة واحدة بكائن Peer جديد لو انتهت المهلة
  async connectWithRetry(attempts = 2) {
    let lastError = null;
    for (let i = 0; i < attempts; i++) {
      try {
        return await this.connectOnce();
      } catch (err) {
        lastError = err;
        if (err && err.message === 'PEERJS_MISSING') throw err;
        if (this.closedByUser) throw err;
        try { this.peers.destroy(); } catch (e) { /* تجاهل */ }
        this.peers = new PeerManager();
        this.onStatus('reconnecting:' + (i + 1) + '/' + attempts);
        await wait(500 * (i + 1));
      }
    }
    throw lastError || new Error('CONNECT_FAILED');
  }

  async connectOnce() {
    if (this.closedByUser) throw new Error('CLOSED');
    this.conn = await this.peers.connectToRoom(this.roomCode, {
      onData: (raw) => this.handleData(raw),
      onClose: () => this.handleClose(),
      onError: () => this.onError({ code: 'CONN', message: 'حدث خطأ في الاتصال بالغرفة.' }),
      onDisconnected: () => this.onStatus('disconnected')
    });
    this.connected = true;
    this.lastHostMessageAt = Date.now();
    this.onStatus('connected');
    this.startWatchdog();
    this.peers.send(this.conn, makeMessage(MSG.HELLO, this.playerId || 'client', 'lobby', {
      name: this.profile.name,
      color: this.profile.color,
      playerId: this.profile.playerId || this.playerId || null,
      token: this.profile.token || this.token || null
    }));
    return this.conn;
  }

  startWatchdog() {
    this.stopWatchdog();
    this.watchdog = setInterval(() => {
      if (!this.connected) return;
      const open = !!(this.conn && this.conn.open);
      if (open) {
        this.peers.send(this.conn, makeMessage(MSG.PING, this.playerId || 'client', this.gameId || 'lobby', { t: Date.now() }));
      } else {
        // القناة نفسها أُغلقت — هذا هو الدليل القاطع على فقد المضيف
        this.onStatus('unresponsive');
        this.handleHostLoss('connection-closed');
        return;
      }
      // صمت طويل مع بقاء القناة مفتوحة: نحتمل تأخير التبويب في الخلفية ولا نعلن فقد المضيف بسرعة
      const silentFor = Date.now() - this.lastHostMessageAt;
      if (silentFor > APP.migration.detectTimeoutMs * 4) {
        this.onStatus('unresponsive');
        this.handleHostLoss('timeout');
      }
    }, APP.quality.pingIntervalMs);
  }

  stopWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }

  handleData(raw) {
    const check = validateMessage(raw);
    if (!check.ok) return;
    const msg = raw;
    this.lastHostMessageAt = Date.now();
    if (msg.gameId && msg.gameId !== 'lobby') this.gameId = msg.gameId;
    if (msg.type !== MSG.PONG) this.onStatus('connected');

    switch (msg.type) {
      case MSG.HELLO_ACK: {
        const p = msg.payload || {};
        this.playerId = p.playerId;
        this.token = p.token || this.token;
        this.hostId = p.hostId || this.hostId;
        this.gameId = msg.gameId !== 'lobby' ? msg.gameId : this.gameId;
        saveIdentity({
          roomCode: this.roomCode,
          playerId: this.playerId,
          token: this.token,
          name: this.profile.name,
          color: this.profile.color,
          gameId: this.gameId
        });
        this.onAck(p);
        break;
      }
      case MSG.REJECT:
        this.onReject(msg.payload.reason, msg.payload);
        break;
      case MSG.LOBBY:
        this.hostId = msg.payload.hostId || this.hostId;
        this.lastRoster = msg.payload.players || [];
        this.onLobby(msg.payload);
        break;
      case MSG.START:
        this.guard.reset();
        this.seq = msg.payload.seq || 0;
        this.hostId = msg.payload.hostId || this.hostId;
        this.lastRoster = msg.payload.roster || this.lastRoster;
        this.rememberSnapshot(msg.payload);
        this.onStart(msg.payload);
        break;
      case MSG.STATE: {
        if (!this.guard.accept(msg.payload.seq)) break;
        this.seq = msg.payload.seq || this.seq;
        this.hostId = msg.payload.hostId || this.hostId;
        if (msg.payload.roster) this.lastRoster = msg.payload.roster;
        this.rememberSnapshot(msg.payload);
        this.onState(msg.payload, msg.payload.events || [], { paused: !!msg.payload.paused });
        break;
      }
      case MSG.CHAT:
        this.onChat(msg.payload || {});
        break;
      case MSG.CALL:
        this.onCall(msg.payload || {});
        break;
      case MSG.ERROR:
        this.onError({ code: 'ACTION', message: msg.payload.reason || 'إجراء غير صالح' });
        break;
      case MSG.HOST_LEFT:
        this.handleHostLoss('host-left', msg.payload);
        break;
      case MSG.MIGRATING:
        this.pendingMigration = msg.payload.snapshot || null;
        this.onStatus('migrating');
        break;
      case MSG.PAUSED:
        this.onPaused(msg.payload.reason || 'اللعبة متوقفة مؤقتاً');
        break;
      case MSG.RESUMED:
        this.onResumed();
        break;
      case MSG.KICKED:
        this.closedByUser = true;
        this.onKicked(msg.payload.reason || 'أخرجك المضيف من الغرفة');
        break;
      case MSG.PONG: {
        const t = msg.payload && msg.payload.t;
        if (typeof t === 'number') {
          this.rtt = Math.max(0, Date.now() - t);
          this.onQuality(this.rtt);
        }
        break;
      }
      default:
        break;
    }
  }

  rememberSnapshot(payload) {
    if (!payload || !payload.state) return;
    const serialized = payload.state;
    this.lastSnapshot = {
      version: SNAPSHOT_VERSION,
      seq: payload.seq || this.seq,
      snapshotVersion: serialized.snapshotVersion || 0,
      hash: checksum(JSON.stringify(serialized)),
      state: serialized,
      roomCode: this.roomCode,
      gameId: this.gameId,
      hostId: this.hostId,
      roster: this.lastRoster,
      savedAt: new Date().toISOString()
    };
  }

  sendAction(action) {
    if (!this.conn || !this.conn.open) {
      this.onError({ code: 'OFFLINE', message: 'أنت غير متصل بالمضيف. جارٍ إعادة الاتصال…' });
      this.handleClose();
      return false;
    }
    this.actionSeq += 1;
    return this.peers.send(this.conn, makeMessage(MSG.ACTION, this.playerId || 'client', this.gameId || 'game', {
      action,
      actionId: actionId(),
      seq: this.actionSeq
    }));
  }

  sendChat(text) {
    if (!this.conn || !this.conn.open) return false;
    return this.peers.send(this.conn, makeMessage(MSG.CHAT, this.playerId || 'client', this.gameId || 'game', { text }));
  }

  sendCall(data) {
    return this.peers.send(this.conn, makeMessage(MSG.CALL, this.playerId || 'client', this.gameId || 'game', data));
  }

  setReady(ready) {
    if (!this.conn || !this.conn.open) return false;
    return this.peers.send(this.conn, makeMessage(MSG.READY, this.playerId || 'client', this.gameId || 'lobby', { ready }));
  }

  requestSync() {
    if (!this.conn || !this.conn.open) return false;
    return this.peers.send(this.conn, makeMessage(MSG.SYNC_REQUEST, this.playerId || 'client', this.gameId || 'lobby', {}));
  }

  handleClose() {
    if (this.closedByUser) return;
    if (!this.connected) return;
    this.connected = false;
    this.onStatus('reconnecting');
    this.attemptReconnect();
  }

  async attemptReconnect() {
    try {
      await retry(() => this.connectWithRetry(1), {
        attempts: 2,
        onAttempt: (i, n) => this.onStatus('reconnecting:' + i + '/' + n)
      });
      this.onStatus('connected');
    } catch (err) {
      this.onStatus('lost');
      await this.attemptMigration('reconnect-failed');
    }
  }

  // ترحيل المضيف: انتخاب حتمي، ثم إما أن أصبح المضيف أو أنتظر المضيف الجديد
  async attemptMigration(reason, details = {}) {
    if (this.migrating || this.closedByUser) return;
    this.migrating = true;
    this.onStatus('migrating');
    const roster = (this.lastRoster || []).map((p) => ({ ...p, connected: p.id === this.playerId ? true : p.connected }));
    const successor = electHost(roster, this.hostId || (details && details.hostId));
    const candidate = this.pendingMigration || this.lastSnapshot;
    const check = candidate ? validateMigration(candidate, { roomCode: this.roomCode, gameId: this.gameId }) : { ok: false, reason: 'لا توجد لقطة حالة موثوقة' };

    if (!successor) {
      // لا يوجد لاعب مؤهل لاستلام الحكم: لا معنى لانتظار طويل، نوقف اللعبة فوراً ونشرح السبب
      this.migrating = false;
      this.onPaused('انقطع اتصال المضيف ولا يوجد لاعب آخر متصل مؤهل لاستلام دور المضيف. اللعبة متوقفة مؤقتاً ولن تُنفَّذ أي عمليات مالية حتى يعود المضيف أو يبدأ مضيف جديد.');
      return;
    }
    if (successor && successor.id === this.playerId) {
      if (!check.ok) {
        this.migrating = false;
        this.onPaused('تعذّر ترحيل المضيف بأمان: ' + check.reason + '. اللعبة متوقفة حتى يعود المضيف.');
        return;
      }
      try {
        await this.onBecomeHost({
          roomCode: this.roomCode,
          gameId: this.gameId,
          snapshot: candidate,
          reason
        });
        this.migrating = false;
        return;
      } catch (err) {
        // فشل حجز معرّف الغرفة: نتحول إلى عميل وننتظر المضيف الجديد
        this.onError({ code: 'MIGRATION_CLAIM_FAILED', message: 'تعذّر استلام دور المضيف، جارٍ محاولة الاتصال بمضيف جديد…' });
      }
    }

    // لست المضيف الجديد: أنتظر المضيف الجديد وأعيد الاتصال بالغرفة
    try {
      await wait(APP.migration.claimRetryMs * 2);
      await retry(() => this.connectWithRetry(1), {
        attempts: APP.migration.claimAttempts,
        onAttempt: (i, n) => this.onStatus('migrating:' + i + '/' + n)
      });
      this.migrating = false;
      this.onStatus('connected');
    } catch (err) {
      this.migrating = false;
      this.onPaused('انقطع اتصال المضيف ولم يكتمل ترحيل آمن. اللعبة متوقفة مؤقتاً ولا تُقبل إجراءات حتى يعود المضيف أو يبدأ مضيف جديد.');
    }
  }

  handleHostLoss(reason, payload = {}) {
    if (this.closedByUser) return;
    this.connected = false;
    if (this.conn) {
      try { this.conn.close(); } catch (e) { /* تجاهل */ }
    }
    if (payload && payload.snapshot) this.pendingMigration = payload.snapshot;
    this.onStatus('host-lost');
    this.attemptMigration(reason, payload);
  }

  leave() {
    this.closedByUser = true;
    this.stopWatchdog();
    if (this.conn && this.conn.open) {
      this.peers.send(this.conn, makeMessage(MSG.LEAVE, this.playerId || 'client', this.gameId || 'lobby', {}));
    }
    this.peers.destroy();
  }
}
