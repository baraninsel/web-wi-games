// Ağ katmanı: iPad (host) <-> telefonlar (controller).
// Varsayılan: PeerJS üzerinden WebRTC DataChannel (P2P, düşük gecikme).
// ?local=1 : aynı tarayıcıda test için BroadcastChannel tabanlı sahte ağ.

const PEER_PREFIX = 'sallaspor-v1-';

export function isLocalMode() {
  return new URLSearchParams(location.search).has('local');
}

export function randomRoomCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/* ---------------------------------------------------------------- HOST */

/**
 * createHost(code, {onOpen, onJoin, onMessage, onLeave, onError})
 * returns { send(clientId, msg), broadcast(msg), close() }
 * onJoin(clientId) — yeni bağlantı açıldığında (clientId = bağlantı kimliği)
 */
export function createHost(code, handlers) {
  return isLocalMode() ? createLocalHost(code, handlers) : createPeerHost(code, handlers);
}

function createPeerHost(code, h) {
  const conns = new Map(); // connId -> DataConnection
  let peer = null;
  let closed = false;

  function start() {
    peer = new window.Peer(PEER_PREFIX + code, { debug: 1 });
    peer.on('open', () => h.onOpen && h.onOpen(code));
    peer.on('connection', (conn) => {
      const id = conn.connectionId;
      conn.on('open', () => {
        conns.set(id, conn);
        h.onJoin && h.onJoin(id);
      });
      conn.on('data', (msg) => h.onMessage && h.onMessage(id, msg));
      const drop = () => {
        if (conns.delete(id)) h.onLeave && h.onLeave(id);
      };
      conn.on('close', drop);
      conn.on('error', drop);
    });
    peer.on('disconnected', () => {
      // Sinyal sunucusundan koptu; mevcut P2P bağlantılar çalışmaya devam eder.
      if (!closed) setTimeout(() => !closed && peer.reconnect(), 1000);
    });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        h.onError && h.onError({ type: 'code-taken' });
      } else {
        h.onError && h.onError({ type: err.type || 'unknown', message: String(err) });
      }
    });
  }
  start();

  return {
    send(id, msg) {
      const c = conns.get(id);
      if (c && c.open) c.send(msg);
    },
    broadcast(msg) {
      for (const c of conns.values()) if (c.open) c.send(msg);
    },
    kick(id) {
      const c = conns.get(id);
      if (c) c.close();
    },
    close() {
      closed = true;
      for (const c of conns.values()) c.close();
      peer && peer.destroy();
    },
  };
}

function createLocalHost(code, h) {
  const bc = new BroadcastChannel('sallaspor-' + code);
  const known = new Set();
  bc.onmessage = (ev) => {
    const { from, to, type, msg } = ev.data;
    if (to !== 'host') return;
    if (type === 'connect') {
      known.add(from);
      bc.postMessage({ from: 'host', to: from, type: 'accept' });
      h.onJoin && h.onJoin(from);
    } else if (type === 'data' && known.has(from)) {
      h.onMessage && h.onMessage(from, msg);
    } else if (type === 'bye') {
      if (known.delete(from)) h.onLeave && h.onLeave(from);
    }
  };
  setTimeout(() => h.onOpen && h.onOpen(code), 50);
  return {
    send(id, msg) { bc.postMessage({ from: 'host', to: id, type: 'data', msg }); },
    broadcast(msg) { for (const id of known) this.send(id, msg); },
    kick(id) { known.delete(id); },
    close() { bc.close(); },
  };
}

/* -------------------------------------------------------------- CLIENT */

/**
 * createClient(code, {onOpen, onMessage, onClose, onError})
 * returns { send(msg), close() } — otomatik yeniden bağlanır.
 */
export function createClient(code, handlers) {
  return isLocalMode() ? createLocalClient(code, handlers) : createPeerClient(code, handlers);
}

function createPeerClient(code, h) {
  let peer = null;
  let conn = null;
  let closed = false;
  let retryTimer = null;

  function connect() {
    if (closed) return;
    if (!peer || peer.destroyed) {
      peer = new window.Peer({ debug: 1 });
      peer.on('open', openConn);
      peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') {
          h.onError && h.onError({ type: 'no-room' });
          scheduleRetry(2500);
        } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
          h.onError && h.onError({ type: 'network' });
          scheduleRetry(2500);
        } else {
          h.onError && h.onError({ type: err.type || 'unknown' });
        }
      });
      peer.on('disconnected', () => { if (!closed) setTimeout(() => peer && !peer.destroyed && peer.reconnect(), 1000); });
    } else if (peer.open) {
      openConn();
    }
  }

  function openConn() {
    if (closed) return;
    conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
    conn.on('open', () => h.onOpen && h.onOpen());
    conn.on('data', (msg) => h.onMessage && h.onMessage(msg));
    conn.on('close', () => {
      h.onClose && h.onClose();
      scheduleRetry(1500);
    });
    conn.on('error', () => scheduleRetry(1500));
  }

  function scheduleRetry(ms) {
    if (closed || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (conn && conn.open) return;
      connect();
    }, ms);
  }

  connect();
  return {
    send(msg) { if (conn && conn.open) conn.send(msg); },
    get connected() { return !!(conn && conn.open); },
    close() { closed = true; conn && conn.close(); peer && peer.destroy(); },
  };
}

function createLocalClient(code, h) {
  const bc = new BroadcastChannel('sallaspor-' + code);
  const me = 'c' + Math.random().toString(36).slice(2, 9);
  let open = false;
  bc.onmessage = (ev) => {
    const { from, to, type, msg } = ev.data;
    if (from !== 'host' || to !== me) return;
    if (type === 'accept') { open = true; h.onOpen && h.onOpen(); }
    else if (type === 'data') h.onMessage && h.onMessage(msg);
  };
  const hello = () => { if (!open) { bc.postMessage({ from: me, to: 'host', type: 'connect' }); setTimeout(hello, 1000); } };
  hello();
  addEventListener('pagehide', () => bc.postMessage({ from: me, to: 'host', type: 'bye' }));
  return {
    send(msg) { if (open) bc.postMessage({ from: me, to: 'host', type: 'data', msg }); },
    get connected() { return open; },
    close() { bc.postMessage({ from: me, to: 'host', type: 'bye' }); bc.close(); },
  };
}
