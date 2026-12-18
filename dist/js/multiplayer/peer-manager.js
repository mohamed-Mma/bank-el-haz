// غلاف PeerJS: إنشاء واستقبال الاتصالات، مع إعدادات ICE قابلة للتعديل وتشخيص واضح
import { APP, getIceServers } from '../config.js';
import { peerIdForRoom } from './protocol.js';

function peerOptions() {
  const iceServers = getIceServers();
  return {
    debug: 1,
    config: {
      iceServers,
      iceCandidatePoolSize: 4
    }
  };
}

export class PeerManager {
  constructor() {
    this.peer = null;
    this.connections = new Map();
    this.destroyed = false;
    this.diagnostics = { iceServers: getIceServers().length, lastError: null, iceState: 'new' };
  }

  static peerJsAvailable() {
    return typeof window !== 'undefined' && typeof window.Peer === 'function';
  }

  attachDiagnostics(peer) {
    try {
      peer.on('error', (err) => { this.diagnostics.lastError = err && (err.type || err.message); });
    } catch (e) { /* تجاهل */ }
  }

  createHost(roomCode, handlers = {}) {
    return new Promise((resolve, reject) => {
      if (!PeerManager.peerJsAvailable()) {
        reject(new Error('PEERJS_MISSING'));
        return;
      }
      const id = peerIdForRoom(roomCode);
      let peer;
      try {
        peer = new window.Peer(id, peerOptions());
      } catch (e) {
        reject(e);
        return;
      }
      this.peer = peer;
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      peer.on('open', () => {
        settled = true;
        resolve(peer);
      });
      peer.on('connection', (conn) => {
        this.connections.set(conn.peer, conn);
        if (handlers.onConnection) handlers.onConnection(conn);
      });
      peer.on('disconnected', () => {
        if (handlers.onDisconnected) handlers.onDisconnected();
        try { peer.reconnect(); } catch (e) { /* تجاهل */ }
      });
      peer.on('error', (err) => {
        this.diagnostics.lastError = err && (err.type || err.message);
        if (!settled) fail(err);
        if (handlers.onError) handlers.onError(err);
      });
      setTimeout(() => fail(new Error('TIMEOUT')), APP.connectionTimeoutMs);
    });
  }

  connectToPeer(targetPeerId, handlers = {}) {
    return new Promise((resolve, reject) => {
      if (!PeerManager.peerJsAvailable()) {
        reject(new Error('PEERJS_MISSING'));
        return;
      }
      const peer = new window.Peer(null, peerOptions());
      this.peer = peer;
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      peer.on('open', () => {
        const conn = peer.connect(targetPeerId, { reliable: true, serialization: 'json' });
        this.connections.set(conn.peer, conn);
        conn.on('open', () => {
          settled = true;
          resolve(conn);
        });
        conn.on('data', (data) => handlers.onData && handlers.onData(data));
        conn.on('close', () => handlers.onClose && handlers.onClose());
        conn.on('error', (err) => {
          if (!settled) fail(err);
          else if (handlers.onError) handlers.onError(err);
        });
        try {
          conn.peerConnection.addEventListener('iceconnectionstatechange', () => {
            this.diagnostics.iceState = conn.peerConnection.iceConnectionState;
            if (handlers.onIceState) handlers.onIceState(conn.peerConnection.iceConnectionState);
          });
        } catch (e) { /* بعض المتصفحات لا توفّر peerConnection قبل الاتصال */ }
      });
      peer.on('error', (err) => {
        this.diagnostics.lastError = err && (err.type || err.message);
        fail(err);
        if (handlers.onError) handlers.onError(err);
      });
      peer.on('disconnected', () => {
        if (handlers.onDisconnected) handlers.onDisconnected();
        try { peer.reconnect(); } catch (e) { /* تجاهل */ }
      });
      setTimeout(() => fail(new Error('TIMEOUT')), APP.connectionTimeoutMs);
    });
  }

  connectToRoom(roomCode, handlers = {}) {
    return this.connectToPeer(peerIdForRoom(roomCode), handlers);
  }

  send(conn, message) {
    if (!conn || !conn.open) return false;
    try {
      conn.send(message);
      return true;
    } catch (e) {
      return false;
    }
  }

  // إغلاق الاتصالات فقط مع إبقاء كائن Peer حياً (لإعادة الاتصال)
  closeConnections() {
    for (const conn of this.connections.values()) {
      try { conn.close(); } catch (e) { /* تجاهل */ }
    }
    this.connections.clear();
  }

  destroy() {
    this.destroyed = true;
    this.closeConnections();
    if (this.peer) {
      try { this.peer.destroy(); } catch (e) { /* تجاهل */ }
      this.peer = null;
    }
  }
}
