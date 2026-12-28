// جلسة المضيف: تملك الحالة الرسمية، تتحقق من كل إجراء، وتدير الغرفة والترحيل
import { APP } from '../config.js';
import { PeerManager } from './peer-manager.js';
import { MSG, makeMessage, validateMessage, randomRoomCode, randomToken, MessageGuard } from './protocol.js';
import { serializeState, publicLobby, snapshotOf } from './synchronization.js';
import { createGame, applyAction, ACTION_TYPES } from '../engine/game-engine.js';
import { buildMigrationSnapshot } from './migration.js';

export class HostSession {
  constructor(options = {}) {
    const {
      data, rules, maxPlayers, hostName, hostColor,
      onLobby, onState, onEvents, onError, onPeerStatus, onPlayers, onPaused
    } = options;
    this.data = data;
    this.rules = rules || {};
    this.maxPlayers = maxPlayers || APP.maxPlayers;
    this.hostName = hostName || 'المضيف';
    this.hostColor = hostColor || 'red';
    this.onLobby = onLobby || (() => {});
    this.onState = onState || (() => {});
    this.onEvents = onEvents || (() => {});
    this.onError = onError || (() => {});
    this.onPeerStatus = onPeerStatus || (() => {});
    this.onPlayers = onPlayers || (() => {});
    this.onPaused = onPaused || (() => {});
    this.onChat = options.onChat || (() => {});
    this.onCall = options.onCall || (() => {});
    this.chatLast = new Map();
    this.peers = new PeerManager();
    this.roomCode = null;
    this.gameId = 'game-' + Date.now().toString(36);
    this.state = null;
    this.started = false;
    this.locked = false;
    this.paused = false;
    this.pauseReason = null;
    this.myPlayerId = 'host';
    this.players = [];
    this.connByPlayer = new Map();
    this.playerByConn = new Map();
    this.lastSeen = new Map();
    this.actionSeq = new Map();
    this.guard = new MessageGuard();
    this.seq = 0;
    this.joinCounter = 0;
    this.heartbeatTimer = null;
    this.addPlayer({ id: 'host', name: this.hostName, color: this.hostColor, isHost: true, connected: true, ready: true });
  }

  addPlayer({ id, name, color, isHost, connected, ready, token, joinOrder }) {
    const player = {
      id,
      name,
      color,
      isHost: !!isHost,
      connected: connected !== false,
      ready: !!ready,
      joinOrder: joinOrder != null ? joinOrder : this.joinCounter++,
      token: token || randomToken()
    };
    this.players.push(player);
    return player;
  }

  async createRoom() {
    let attempts = 0;
    while (attempts < 5) {
      attempts += 1;
      const code = randomRoomCode();
      try {
        await this.peers.createHost(code, {
          onConnection: (conn) => this.handleConnection(conn),
          onError: (err) => this.handlePeerError(err),
          onDisconnected: () => this.onPeerStatus('disconnected')
        });
        this.roomCode = code;
        this.onPeerStatus('open');
        this.startHeartbeat();
        this.broadcastLobby();
        return code;
      } catch (err) {
        if (err && (err.type === 'unavailable-id' || err.message === 'unavailable-id')) continue;
        if (err && err.message === 'PEERJS_MISSING') throw new Error('PEERJS_MISSING');
        if (attempts >= 5) throw err;
      }
    }
    throw new Error('ROOM_CODE_FAILED');
  }

  // استئناف الغرفة بعد ترحيل المضيف: نحجز نفس معرّف الغرفة ونستعيد الحالة الرسمية
  async resume({ roomCode, gameId, state, players, seq }) {
    this.roomCode = roomCode;
    this.gameId = gameId;
    this.state = state;
    this.seq = seq || 0;
    this.started = !!state;
    this.players = (players || []).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isHost: p.id === this.myPlayerId,
      connected: p.id === this.myPlayerId ? true : !!p.connected,
      ready: true,
      joinOrder: p.joinOrder != null ? p.joinOrder : this.joinCounter++,
      token: p.token || randomToken()
    }));
    if (!this.players.some((p) => p.id === this.myPlayerId)) {
      this.addPlayer({ id: this.myPlayerId, name: this.hostName, color: this.hostColor, isHost: true, ready: true });
    }
    this.players.forEach((p) => { p.isHost = p.id === this.myPlayerId; });
    // معرّف الغرفة القديم قد يبقى محجوزاً على خادم الإشارات لحظات بعد خروج المضيف،
    // فنعيد محاولة الحجز عدة مرات قبل إعلان فشل الترحيل.
    let lastError = null;
    for (let attempt = 0; attempt < APP.migration.claimAttempts; attempt++) {
      try {
        await this.peers.createHost(roomCode, {
          onConnection: (conn) => this.handleConnection(conn),
          onError: (err) => this.handlePeerError(err),
          onDisconnected: () => this.onPeerStatus('disconnected')
        });
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        if (err && err.message === 'PEERJS_MISSING') throw err;
        try { this.peers.destroy(); } catch (e) { /* تجاهل */ }
        this.peers = new PeerManager();
        await new Promise((r) => setTimeout(r, APP.migration.claimRetryMs));
      }
    }
    if (lastError) throw lastError;
    this.onPeerStatus('open');
    this.startHeartbeat();
    this.broadcastLobby();
    if (this.state) this.broadcastState([]);
    return roomCode;
  }

  handlePeerError(err) {
    const type = err && (err.type || err.message);
    if (type === 'peer-unavailable') {
      this.onError({ code: 'PEER_UNAVAILABLE', message: 'تعذّر الوصول إلى خادم الإشارات أو الطرف الآخر غير متاح.' });
    } else if (type === 'network' || type === 'server-error' || type === 'socket-error') {
      this.onPeerStatus('offline');
      this.onError({ code: 'SIGNALING', message: 'انقطع الاتصال بخادم إشارات PeerJS. اللاعبون المتصلون يمكنهم متابعة اللعب، لكن لا يمكن انضمام لاعب جديد الآن.' });
    } else if (type === 'unavailable-id') {
      this.onError({ code: 'ROOM_TAKEN', message: 'رمز الغرفة مستخدم بالفعل، جرّب إنشاء غرفة جديدة.' });
    }
  }

  handleConnection(conn) {
    conn.on('data', (raw) => this.handleData(conn, raw));
    conn.on('close', () => this.handleDisconnect(conn));
    conn.on('error', () => this.handleDisconnect(conn));
  }

  handleData(conn, raw) {
    const check = validateMessage(raw, { gameId: this.gameId });
    if (!check.ok) {
      // رسالة غير صالحة: نتجاهلها ونبلّغ المرسل فقط لو كان معروفاً
      const known = this.playerByConn.get(conn.peer);
      if (known) this.sendTo(known, MSG.ERROR, { reason: 'رسالة غير صالحة: ' + check.reason });
      return;
    }
    const msg = raw;
    this.lastSeen.set(conn.peer, Date.now());
    if (!this.guard.check(msg.id)) return; // منع تنفيذ نفس الرسالة مرتين

    if (msg.type === MSG.HELLO) {
      this.handleHello(conn, msg);
      return;
    }
    const playerId = this.playerByConn.get(conn.peer);
    if (!playerId) {
      // نبضة من اتصال لم يُعرَّف بعد (HELLO في الطريق) — نتجاهلها بهدوء
      if (msg.type === MSG.PING) return;
      this.peers.send(conn, makeMessage(MSG.REJECT, 'host', this.gameId, { reason: 'NOT_JOINED' }));
      return;
    }
    const player = this.players.find((p) => p.id === playerId);
    if (player) player.connected = true;

    switch (msg.type) {
      case MSG.ACTION:
        this.handleAction(playerId, msg);
        break;
      case MSG.CHAT: {
        // هوية المرسل من الاتصال نفسه، مش من محتوى الرسالة
        const senderId = playerId;
        if (senderId) this.submitChat(senderId, msg.payload && msg.payload.text);
        break;
      }
      case MSG.CALL:
        this.submitCall(playerId, msg.payload);
        break;
      case MSG.PING:
        this.peers.send(conn, makeMessage(MSG.PONG, 'host', this.gameId, { t: msg.ts }));
        break;
      case MSG.READY:
        this.setReady(playerId, !!(msg.payload && msg.payload.ready));
        break;
      case MSG.SYNC_REQUEST:
        this.sendState(conn);
        break;
      case MSG.LEAVE:
        this.handleDisconnect(conn, { voluntary: true });
        break;
      default:
        break;
    }
  }

  handleHello(conn, msg) {
    const payload = msg.payload || {};
    const name = String(payload.name || 'لاعب').slice(0, 18);
    const color = String(payload.color || '').slice(0, 10);
    const token = String(payload.token || '');
    const requestedId = payload.playerId ? String(payload.playerId).slice(0, 64) : null;

    // إعادة اتصال لاعب موجود (نفس المعرّف + نفس الرمز)
    const existing = requestedId ? this.players.find((p) => p.id === requestedId) : null;
    if (existing) {
      if (existing.token && token && existing.token !== token) {
        this.peers.send(conn, makeMessage(MSG.REJECT, 'host', this.gameId, { reason: 'BAD_TOKEN' }));
        return;
      }
      // منع الاتصال المزدوج: نغلق الاتصال القديم إن وُجد
      const oldConn = this.connByPlayer.get(existing.id);
      if (oldConn && oldConn !== conn && oldConn.open) {
        try { oldConn.close(); } catch (e) { /* تجاهل */ }
      }
      existing.connected = true;
      if (name) existing.name = name;
      this.connByPlayer.set(existing.id, conn);
      this.playerByConn.set(conn.peer, existing.id);
      this.lastSeen.set(conn.peer, Date.now());
      this.peers.send(conn, makeMessage(MSG.HELLO_ACK, 'host', this.gameId, {
        playerId: existing.id,
        token: existing.token,
        roomCode: this.roomCode,
        hostId: this.myPlayerId,
        joinOrder: existing.joinOrder,
        resumed: true
      }));
      this.broadcastLobby();
      if (this.state) {
        this.sendState(conn);
        this.sendTo(existing.id, MSG.RESUMED, { playerId: existing.id });
      }
      this.onPlayers(this.players);
      return;
    }

    if (this.started) {
      this.peers.send(conn, makeMessage(MSG.REJECT, 'host', this.gameId, { reason: 'GAME_STARTED' }));
      return;
    }
    if (this.locked) {
      this.peers.send(conn, makeMessage(MSG.REJECT, 'host', this.gameId, { reason: 'ROOM_LOCKED' }));
      return;
    }
    if (this.players.filter((p) => p.connected).length >= this.maxPlayers) {
      this.peers.send(conn, makeMessage(MSG.REJECT, 'host', this.gameId, { reason: 'ROOM_FULL' }));
      return;
    }
    if (this.players.some((p) => p.name === name && p.connected)) {
      this.peers.send(conn, makeMessage(MSG.REJECT, 'host', this.gameId, { reason: 'DUPLICATE_NAME' }));
      return;
    }
    const usedColors = this.players.map((p) => p.color);
    const palette = ['red', 'blue', 'green', 'orange'];
    const finalColor = palette.includes(color) && !usedColors.includes(color)
      ? color
      : palette.find((c) => !usedColors.includes(c)) || 'blue';

    const player = this.addPlayer({
      id: 'p' + (this.players.length + 1) + '-' + Math.random().toString(36).slice(2, 6),
      name,
      color: finalColor,
      connected: true,
      ready: false
    });
    this.connByPlayer.set(player.id, conn);
    this.playerByConn.set(conn.peer, player.id);
    this.lastSeen.set(conn.peer, Date.now());
    this.peers.send(conn, makeMessage(MSG.HELLO_ACK, 'host', this.gameId, {
      playerId: player.id,
      token: player.token,
      roomCode: this.roomCode,
      hostId: this.myPlayerId,
      joinOrder: player.joinOrder,
      resumed: false
    }));
    this.broadcastLobby();
    this.onPlayers(this.players);
  }

  handleAction(playerId, msg) {
    if (!this.state) {
      this.sendTo(playerId, MSG.ERROR, { reason: 'لم تبدأ اللعبة' });
      return;
    }
    const payload = msg.payload || {};
    const action = sanitizeAction(payload.action);
    if (!action) {
      this.sendTo(playerId, MSG.ERROR, { reason: 'إجراء غير صالح' });
      return;
    }
    if (!ACTION_TYPES.includes(action.type)) {
      this.sendTo(playerId, MSG.ERROR, { reason: 'نوع إجراء غير معروف' });
      return;
    }
    // منع تكرار الإجراءات وتأخّرها: رقم تسلسلي لكل لاعب
    const seq = Number(payload.seq);
    const last = this.actionSeq.get(playerId) || 0;
    if (Number.isFinite(seq) && seq <= last) return;
    if (Number.isFinite(seq)) this.actionSeq.set(playerId, seq);

    const player = this.players.find((p) => p.id === playerId);
    if (!player) return;
    if (!player.connected) player.connected = true;
    if (this.paused) {
      this.sendTo(playerId, MSG.ERROR, { reason: 'اللعبة متوقفة مؤقتاً' });
      return;
    }
    this.submitAction(playerId, action, true);
  }

  // توزيع حالة المكالمة على الكل؛ الصوت والفيديو نفسهم بيروحوا مباشرة بين اللاعبين
  submitCall(playerId, data) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player || !data) return false;
    const valid = typeof data.peerId === 'string' && /^[\w-]{1,64}$/.test(data.peerId);
    const call = { playerId, name: player.name, peerId: valid ? data.peerId : null, mic: !!data.mic, cam: !!data.cam };
    this.broadcast(makeMessage(MSG.CALL, 'host', this.gameId, call));
    this.onCall(call);
    return true;
  }

  submitChat(playerId, raw) {
    const player = this.players.find((p) => p.id === playerId);
    const text = typeof raw === 'string' ? raw.trim().slice(0, 120) : '';
    if (!player || !text) return false;
    if (Date.now() - (this.chatLast.get(playerId) || 0) < 800) return false;
    this.chatLast.set(playerId, Date.now());
    const chat = { playerId, name: player.name, color: player.color, text };
    this.broadcast(makeMessage(MSG.CHAT, 'host', this.gameId, chat));
    this.onChat(chat);
    return true;
  }

  submitAction(playerId, action, fromRemote = false) {
    if (!this.state) return { ok: false, error: 'لم تبدأ اللعبة' };
    if (this.paused) return { ok: false, error: 'اللعبة متوقفة مؤقتاً' };
    const result = applyAction(this.state, playerId, action);
    if (!result.ok) {
      if (fromRemote) this.sendTo(playerId, MSG.ERROR, { reason: result.error });
      return result;
    }
    this.state = result.state;
    this.broadcastState(result.events);
    return result;
  }

  startGame() {
    const connected = this.players.filter((p) => p.connected);
    if (connected.length < 2) throw new Error('تحتاج لاعبين اثنين على الأقل');
    const players = this.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      connected: p.connected,
      joinOrder: p.joinOrder
    }));
    this.state = createGame(this.data, {
      players,
      rules: this.rules,
      mode: 'online',
      gameId: this.gameId
    });
    this.started = true;
    this.broadcast(makeMessage(MSG.START, 'host', this.gameId, {
      state: serializeState(this.state),
      seq: ++this.seq,
      hostId: this.myPlayerId,
      roster: this.roster()
    }));
    this.onState(this.state, []);
    return this.state;
  }

  roster() {
    return this.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, connected: p.connected !== false,
      joinOrder: p.joinOrder, isHost: p.id === this.myPlayerId
    }));
  }

  sendTo(playerId, type, payload) {
    const conn = this.connByPlayer.get(playerId);
    if (conn && conn.open) this.peers.send(conn, makeMessage(type, 'host', this.gameId, payload));
  }

  sendState(conn) {
    if (!this.state) return;
    this.peers.send(conn, makeMessage(MSG.STATE, 'host', this.gameId, {
      state: serializeState(this.state),
      seq: ++this.seq,
      hostId: this.myPlayerId,
      roster: this.roster(),
      paused: this.paused
    }));
  }

  broadcastState(events = []) {
    const msg = makeMessage(MSG.STATE, 'host', this.gameId, {
      state: serializeState(this.state),
      seq: ++this.seq,
      events,
      hostId: this.myPlayerId,
      roster: this.roster(),
      paused: this.paused
    });
    this.broadcast(msg);
    this.onState(this.state, events);
  }

  broadcastLobby() {
    const lobby = publicLobby(this.players, this.myPlayerId, this.gameId, this.roomCode, this.maxPlayers, {
      locked: this.locked, started: this.started, paused: this.paused
    });
    this.broadcast(makeMessage(MSG.LOBBY, 'host', this.gameId, lobby));
    this.onLobby(lobby);
    return lobby;
  }

  broadcast(msg) {
    for (const [playerId, conn] of this.connByPlayer.entries()) {
      if (conn && conn.open) this.peers.send(conn, msg);
      else if (!conn) this.connByPlayer.delete(playerId);
    }
  }

  setLocked(locked) {
    this.locked = !!locked;
    this.broadcastLobby();
    return this.locked;
  }

  setMaxPlayers(n) {
    const value = Math.max(2, Math.min(4, Number(n) || APP.maxPlayers));
    this.maxPlayers = value;
    this.broadcastLobby();
    return value;
  }

  setReady(playerId, ready) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return false;
    player.ready = !!ready;
    this.broadcastLobby();
    return true;
  }

  kick(playerId) {
    if (this.started) return { ok: false, reason: 'لا يمكن إخراج لاعب بعد بدء اللعبة' };
    if (playerId === this.myPlayerId) return { ok: false, reason: 'لا يمكنك إخراج نفسك' };
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, reason: 'اللاعب غير موجود' };
    this.sendTo(playerId, MSG.KICKED, { reason: 'أخرجك المضيف من الغرفة' });
    const conn = this.connByPlayer.get(playerId);
    if (conn) { try { conn.close(); } catch (e) { /* تجاهل */ } }
    this.connByPlayer.delete(playerId);
    this.players = this.players.filter((p) => p.id !== playerId);
    this.broadcastLobby();
    this.onPlayers(this.players);
    return { ok: true };
  }

  setPaused(paused, reason) {
    this.paused = !!paused;
    this.pauseReason = reason || null;
    this.broadcast(makeMessage(this.paused ? MSG.PAUSED : MSG.RESUMED, 'host', this.gameId, { reason: this.pauseReason }));
    this.onPaused(this.paused, this.pauseReason);
    if (this.state) this.broadcastState([]);
  }

  startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      this.broadcast(makeMessage(MSG.PING, 'host', this.gameId, { t: Date.now() }));
      const now = Date.now();
      let changed = false;
      for (const player of this.players) {
        if (player.id === this.myPlayerId) continue;
        const conn = this.connByPlayer.get(player.id);
        if (!conn) continue;
        const last = this.lastSeen.get(conn.peer) || 0;
        if (player.connected && now - last > APP.migration.heartbeatMs * 3) {
          player.connected = false;
          changed = true;
          this.onError({ code: 'PLAYER_TIMEOUT', message: `${player.name} لا يستجيب — تم تعليمه كغير متصل.` });
        }
      }
      if (changed) {
        this.broadcastLobby();
        if (this.state) this.broadcastState([]);
      }
    }, APP.migration.heartbeatMs);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  handleDisconnect(conn, options = {}) {
    const playerId = this.playerByConn.get(conn.peer);
    this.playerByConn.delete(conn.peer);
    this.lastSeen.delete(conn.peer);
    if (!playerId) return;
    const player = this.players.find((p) => p.id === playerId);
    if (player) player.connected = false;
    const current = this.connByPlayer.get(playerId);
    if (current === conn) this.connByPlayer.delete(playerId);
    if (this.state) {
      const stPlayer = this.state.players.find((p) => p.id === playerId);
      if (stPlayer) stPlayer.connected = false;
      this.broadcastState([]);
    } else if (options.voluntary) {
      this.players = this.players.filter((p) => p.id !== playerId);
      this.broadcastLobby();
    } else {
      this.broadcastLobby();
    }
    this.onPlayers(this.players);
  }

  // لقطة جاهزة للترحيل: تُرسل للاعبين قبل خروج المضيف (أفضل جهد)
  migrationSnapshot() {
    if (!this.state) return null;
    return snapshotOf(this.state, this.seq, {
      roomCode: this.roomCode,
      gameId: this.gameId,
      hostId: this.myPlayerId,
      roster: this.roster(),
      reason: 'host-leaving'
    });
  }

  leave({ handoff = true } = {}) {
    this.stopHeartbeat();
    if (handoff && this.started && this.state) {
      const snap = this.migrationSnapshot();
      this.broadcast(makeMessage(MSG.MIGRATING, 'host', this.gameId, { snapshot: snap, reason: 'host-left' }));
    }
    this.broadcast(makeMessage(MSG.HOST_LEFT, 'host', this.gameId, { message: 'غادر المضيف الغرفة.', canMigrate: !!this.state }));
    this.peers.destroy();
  }
}

export { buildMigrationSnapshot };

// المضيف لا يثق بأي قيمة يرسلها العميل: نأخذ من الإجراء الحقول المعروفة فقط،
// ونحوّل الأرقام إلى أرقام حقيقية. الإيجارات والأضرار يحسبها المضيف بنفسه في المحرك،
// فحتى لو أرسل العميل مبلغاً ملفّقاً فلن يصل إلى الحالة الرسمية.
const ACTION_FIELDS = ['type', 'propertyId', 'toId', 'tradeId', 'loanId', 'playerId', 'targetId', 'tile', 'amount', 'offer', 'request'];

export function sanitizeAction(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.type !== 'string' || !ACTION_TYPES.includes(raw.type)) return null;
  const clean = { type: raw.type };
  for (const field of ACTION_FIELDS) {
    if (field === 'type' || raw[field] == null) continue;
    const value = raw[field];
    if (field === 'amount' || field === 'tile') {
      const num = Number(value);
      if (!Number.isFinite(num)) return null;
      clean[field] = num;
    } else if (field === 'offer' || field === 'request') {
      if (typeof value !== 'object' || Array.isArray(value)) return null;
      clean[field] = {
        properties: Array.isArray(value.properties) ? value.properties.filter((id) => typeof id === 'string').slice(0, 40) : [],
        cash: Number.isFinite(Number(value.cash)) ? Number(value.cash) : 0
      };
    } else if (typeof value === 'string') {
      clean[field] = value.slice(0, 64);
    } else {
      return null;
    }
  }
  return clean;
}
