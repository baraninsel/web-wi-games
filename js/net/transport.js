// Ağ katmanı: iPad (host) <-> telefonlar (controller).
//
// İki yol AYNI ANDA denenir, hangisi önce bağlanırsa o kullanılır:
//  1) WebRTC DataChannel (PeerJS) — doğrudan P2P, en düşük gecikme.
//  2) MQTT aktarma (halka açık ücretsiz broker'lar, WSS) — her ağda çalışır
//     (mobil veri, misafir Wi-Fi, P2P'yi engelleyen ağlar). Biraz daha gecikmeli.
// Aktarma ile bağlanıldıktan sonra P2P kurulursa otomatik olarak P2P'ye geçilir.
//
// ?local=1 : aynı tarayıcıda test için BroadcastChannel tabanlı sahte ağ.
// ?mqtt=url1,url2 : broker listesini değiştir (test için).
// ?nop2p=1 : P2P'yi kapat (aktarma yolunu test etmek için).

const PEER_PREFIX = 'sallaspor-v1-';
const TOPIC_PREFIX = 'sallaspor/v1/';
const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
const RELAY_TIMEOUT_MS = 7000; // bu süre ses gelmezse aktarma istemcisi gitti sayılır

const qs = new URLSearchParams(location.search);
export function isLocalMode() { return qs.has('local'); }
function brokers() { return qs.get('mqtt') ? qs.get('mqtt').split(',') : DEFAULT_BROKERS; }
function p2pEnabled() { return !qs.has('nop2p') && typeof window.Peer === 'function'; }
function relayEnabled() { return !qs.has('norelay') && window.mqtt && typeof window.mqtt.connect === 'function'; }

export function randomRoomCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

const rid = () => Math.random().toString(36).slice(2, 10);

function mqttConnect(url) {
  return window.mqtt.connect(url, {
    clientId: 'ss_' + rid(),
    keepalive: 20,
    reconnectPeriod: 3000,
    connectTimeout: 8000,
    clean: true,
    protocolVersion: 4,
  });
}

/* ================================================================ HOST */

/**
 * createHost(code, {onOpen, onStatus, onJoin, onMessage, onLeave, onError})
 * onStatus({p2p:'ok'|'wait'|'bad'|'off', relay:n}) — bağlantı durumu
 * returns { send(id, msg), kind(id), close() }
 */
export function createHost(code, h) {
  if (isLocalMode()) return createLocalHost(code, h);

  const status = { p2p: p2pEnabled() ? 'wait' : 'off', relay: 0 };
  let opened = false;
  const report = () => {
    h.onStatus && h.onStatus({ ...status });
    if (!opened && (status.p2p === 'ok' || status.relay > 0)) { opened = true; h.onOpen && h.onOpen(code); }
  };

  const parts = [];
  if (p2pEnabled()) {
    parts.push(createPeerHost(code, {
      ...h,
      onOpen() { status.p2p = 'ok'; report(); },
      onDown() { status.p2p = 'bad'; report(); },
      onError(e) {
        if (e.type === 'code-taken') h.onError && h.onError(e);
        else { status.p2p = 'bad'; report(); }
      },
    }));
  }
  if (relayEnabled()) {
    parts.push(createRelayHost(code, { ...h, onRelayCount(n) { status.relay = n; report(); } }));
  }
  setTimeout(report, 0);

  const byPrefix = (id) => parts.find((p) => id.startsWith(p.prefix));
  return {
    send(id, msg) { const p = byPrefix(id); p && p.send(id, msg); },
    kind(id) { return id.startsWith('p:') ? 'p2p' : id.startsWith('r') ? 'relay' : 'local'; },
    close() { parts.forEach((p) => p.close()); },
  };
}

function createPeerHost(code, h) {
  const conns = new Map();
  let peer = null;
  let closed = false;

  peer = new window.Peer(PEER_PREFIX + code, { debug: 1 });
  peer.on('open', () => h.onOpen());
  peer.on('connection', (conn) => {
    const id = 'p:' + conn.connectionId;
    conn.on('open', () => { conns.set(id, conn); h.onJoin && h.onJoin(id); });
    conn.on('data', (msg) => h.onMessage && h.onMessage(id, msg));
    const drop = () => { if (conns.delete(id)) h.onLeave && h.onLeave(id); };
    conn.on('close', drop);
    conn.on('error', drop);
  });
  peer.on('disconnected', () => {
    h.onDown();
    if (!closed) setTimeout(() => { if (!closed && !peer.destroyed) peer.reconnect(); }, 2000);
  });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') h.onError({ type: 'code-taken' });
    else h.onError({ type: err.type || 'unknown' });
  });

  return {
    prefix: 'p:',
    send(id, msg) { const c = conns.get(id); if (c && c.open) c.send(msg); },
    close() { closed = true; for (const c of conns.values()) c.close(); peer.destroy(); },
  };
}

function createRelayHost(code, h) {
  const topicIn = TOPIC_PREFIX + code + '/h';
  const topicOut = (cid) => TOPIC_PREFIX + code + '/c/' + cid;
  const clients = brokers().map((url) => ({ url, c: null, up: false }));
  const known = new Map(); // id -> {bi, cid, last}

  const count = () => h.onRelayCount(clients.filter((x) => x.up).length);

  clients.forEach((b, bi) => {
    try { b.c = mqttConnect(b.url); } catch (e) { return; }
    b.c.on('connect', () => {
      b.up = true;
      b.c.subscribe(topicIn, { qos: 0 });
      count();
    });
    b.c.on('close', () => { if (b.up) { b.up = false; count(); } });
    b.c.on('error', () => {});
    b.c.on('message', (topic, payload) => {
      let m;
      try { m = JSON.parse(payload.toString()); } catch (e) { return; }
      if (!m || typeof m.from !== 'string') return;
      const id = 'r' + bi + ':' + m.from;
      if (m.type === 'connect') {
        b.c.publish(topicOut(m.from), JSON.stringify({ type: 'accept' }));
        const isNew = !known.has(id);
        known.set(id, { bi, cid: m.from, last: Date.now() });
        if (isNew) h.onJoin && h.onJoin(id);
      } else if (m.type === 'data') {
        const k = known.get(id);
        if (!k) { b.c.publish(topicOut(m.from), JSON.stringify({ type: 'reset' })); return; }
        k.last = Date.now();
        h.onMessage && h.onMessage(id, m.msg);
      } else if (m.type === 'bye') {
        if (known.delete(id)) h.onLeave && h.onLeave(id);
      }
    });
  });

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, k] of known) {
      if (now - k.last > RELAY_TIMEOUT_MS) { known.delete(id); h.onLeave && h.onLeave(id); }
    }
  }, 1000);

  return {
    prefix: 'r',
    send(id, msg) {
      const k = known.get(id);
      const b = k && clients[k.bi];
      if (b && b.up) b.c.publish(topicOut(k.cid), JSON.stringify({ type: 'data', msg }));
    },
    close() { clearInterval(sweep); clients.forEach((b) => b.c && b.c.end(true)); },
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
  setTimeout(() => { h.onStatus && h.onStatus({ local: true }); h.onOpen && h.onOpen(code); }, 50);
  return {
    send(id, msg) { bc.postMessage({ from: 'host', to: id, type: 'data', msg }); },
    kind() { return 'local'; },
    close() { bc.close(); },
  };
}

/* ============================================================== CLIENT */

/**
 * createClient(code, {onOpen(kind), onStage(text), onMessage, onClose, onError})
 * kind: 'p2p' | 'relay' | 'local'. Otomatik yeniden bağlanır, P2P'ye yükselir.
 */
export function createClient(code, h) {
  if (isLocalMode()) return createLocalClient(code, h);

  let active = null; // {kind, send, close}
  let p2p = null, relay = null;
  let closed = false;
  const stage = (t) => h.onStage && h.onStage(t);

  function use(kind, link) {
    if (closed) return;
    const prev = active;
    if (prev && prev.kind === 'p2p' && kind === 'relay') return; // P2P varken aktarmaya düşme
    active = { kind, ...link };
    h.onOpen && h.onOpen(kind);
    // P2P kurulunca aktarmayı bir süre sonra kapat (yedek olarak hemen değil)
    if (kind === 'p2p' && relay) setTimeout(() => { if (active && active.kind === 'p2p' && relay) relay.idle(); }, 3000);
  }
  function lost(kind) {
    if (active && active.kind === kind) {
      active = null;
      // diğer yol hazırsa ona geç
      if (kind === 'p2p' && relay && relay.ready) { relay.wake(); use('relay', relay); return; }
      h.onClose && h.onClose();
      if (kind === 'p2p' && relay) relay.wake();
    }
  }

  if (p2pEnabled()) {
    p2p = createPeerClient(code, {
      onOpen: (link) => use('p2p', link),
      onClose: () => lost('p2p'),
      onMessage: (m) => { if (active && active.kind === 'p2p') h.onMessage(m); },
      onError: (e) => h.onError && h.onError({ ...e, via: 'p2p' }),
      onStage: stage,
    });
  }
  if (relayEnabled()) {
    relay = createRelayClient(code, {
      onOpen: (link) => use('relay', link),
      onClose: () => lost('relay'),
      onMessage: (m) => { if (active && active.kind === 'relay') h.onMessage(m); },
      onStage: stage,
    });
  }

  return {
    send(msg) { if (active) active.send(msg); },
    get connected() { return !!active; },
    get kind() { return active ? active.kind : null; },
    close() { closed = true; p2p && p2p.close(); relay && relay.close(); },
  };
}

function createPeerClient(code, h) {
  let peer = null, conn = null, closed = false, retryTimer = null, openTimer = null;

  function connect() {
    if (closed) return;
    if (!peer || peer.destroyed) {
      h.onStage('Eşleştirme sunucusuna bağlanılıyor…');
      peer = new window.Peer({ debug: 1 });
      peer.on('open', openConn);
      peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') h.onError({ type: 'no-room' });
        else h.onError({ type: err.type || 'unknown' });
        scheduleRetry(3000);
      });
      peer.on('disconnected', () => { if (!closed) setTimeout(() => peer && !peer.destroyed && peer.reconnect(), 2000); });
    } else if (peer.open) {
      openConn();
    } else {
      scheduleRetry(3000);
    }
  }

  function openConn() {
    if (closed) return;
    if (conn && conn.open) return;
    h.onStage('iPad\'e doğrudan bağlanılıyor…');
    const c = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
    conn = c;
    clearTimeout(openTimer);
    // ICE kurulamıyorsa sonsuza kadar bekleme
    openTimer = setTimeout(() => {
      if (!c.open) { try { c.close(); } catch (e) { /* */ } scheduleRetry(5000); }
    }, 9000);
    c.on('open', () => {
      clearTimeout(openTimer);
      h.onOpen({ send: (m) => c.open && c.send(m), close: () => c.close() });
    });
    c.on('data', (m) => h.onMessage(m));
    c.on('close', () => { if (conn === c) { h.onClose(); scheduleRetry(2000); } });
    c.on('error', () => scheduleRetry(3000));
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
  return { close() { closed = true; clearTimeout(openTimer); conn && conn.close(); peer && peer.destroy(); } };
}

function createRelayClient(code, h) {
  const me = rid() + rid();
  const topicIn = TOPIC_PREFIX + code + '/c/' + me;
  const topicOut = TOPIC_PREFIX + code + '/h';
  const list = brokers().map((url) => ({ url, c: null, up: false }));
  let chosen = null; // kabul alınan broker
  let accepted = false;
  let idle = false;
  let closed = false;
  let lastIn = 0;
  let needHello = false;

  const pub = (b, obj) => b && b.up && b.c.publish(topicOut, JSON.stringify({ from: me, ...obj }));

  list.forEach((b) => {
    try { b.c = mqttConnect(b.url); } catch (e) { return; }
    b.c.on('connect', () => {
      b.up = true;
      b.c.subscribe(topicIn, { qos: 0 }, () => {
        if (!chosen || chosen === b) pub(b, { type: 'connect' });
      });
    });
    b.c.on('close', () => {
      b.up = false;
      if (chosen === b && accepted) { accepted = false; chosen = null; h.onClose(); }
    });
    b.c.on('error', () => {});
    b.c.on('message', (topic, payload) => {
      let m;
      try { m = JSON.parse(payload.toString()); } catch (e) { return; }
      if (m.type === 'accept') {
        lastIn = Date.now();
        if (chosen && chosen !== b) return;
        chosen = b;
        if (accepted && needHello) { needHello = false; h.onOpen(link); return; }
        if (!accepted) {
          accepted = true;
          // diğer broker'ları kapat
          list.forEach((x) => { if (x !== b && x.c) { x.c.end(true); x.up = false; } });
          h.onOpen(link);
        }
      } else if (m.type === 'data' && b === chosen) {
        lastIn = Date.now();
        h.onMessage(m.msg);
      } else if (m.type === 'reset' && b === chosen) {
        // host bizi tanımıyor (yeniden başlatılmış olabilir): tekrar tanıt
        needHello = true;
        pub(b, { type: 'connect' });
      }
    });
  });
  h.onStage('Sunucu üzerinden bağlanılıyor…');

  // Kabul gelene kadar 'connect' tekrarla; bağlıyken host sessizse yeniden dene
  const tick = setInterval(() => {
    if (closed || idle) return;
    if (!accepted) {
      list.forEach((b) => { if (b.up && (!chosen || chosen === b)) pub(b, { type: 'connect' }); });
    } else if (Date.now() - lastIn > 6000) {
      pub(chosen, { type: 'connect' });
    }
  }, 1500);

  const link = {
    send(msg) { if (accepted && !idle) pub(chosen, { type: 'data', msg }); },
    close() { },
  };
  const api = {
    get ready() { return accepted; },
    send: (m) => link.send(m),
    // P2P aktifken aktarmayı sessize al (host zaman aşımıyla düşürür) ama bağlantıyı yedekte tut
    idle() { idle = true; },
    wake() { idle = false; if (chosen) { needHello = true; pub(chosen, { type: 'connect' }); } },
    close() {
      closed = true;
      clearInterval(tick);
      if (chosen) pub(chosen, { type: 'bye' });
      list.forEach((b) => b.c && b.c.end(true));
    },
  };
  link.close = api.close;
  return api;
}

function createLocalClient(code, h) {
  const bc = new BroadcastChannel('sallaspor-' + code);
  const me = 'c' + Math.random().toString(36).slice(2, 9);
  let open = false;
  bc.onmessage = (ev) => {
    const { from, to, type, msg } = ev.data;
    if (from !== 'host' || to !== me) return;
    if (type === 'accept') { open = true; h.onOpen && h.onOpen('local'); }
    else if (type === 'data') h.onMessage && h.onMessage(msg);
  };
  const hello = () => { if (!open) { bc.postMessage({ from: me, to: 'host', type: 'connect' }); setTimeout(hello, 1000); } };
  hello();
  addEventListener('pagehide', () => bc.postMessage({ from: me, to: 'host', type: 'bye' }));
  return {
    send(msg) { if (open) bc.postMessage({ from: me, to: 'host', type: 'data', msg }); },
    get connected() { return open; },
    get kind() { return 'local'; },
    close() { bc.postMessage({ from: me, to: 'host', type: 'bye' }); bc.close(); },
  };
}
