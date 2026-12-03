import { createHost, randomRoomCode, isLocalMode } from '../net/transport.js';
import { unlockAudio, sfx } from '../core/audio.js';
import { COLORS } from '../games/tennis/constants.js';
import { TennisGame } from '../games/tennis/game.js';
import { TennisRenderer } from '../games/tennis/render.js';
import { createBowling, wireBowling, bowlingMessage } from './bowling.js';
import { createGolf, wireGolf, golfMessage, golfTurnFor } from './golf.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CPU_NAMES = ['Robo Ece', 'Robo Can', 'Robo Defne', 'Robo Kaan'];

const state = {
  code: null,
  mode: '1v1',
  format: '3games',
  difficulty: 'normal',
  surface: 'hard',
  sport: 'tennis',
  frames: '5',
  bcpu: 'none',
  gcourse: '0',
  gholes: '9',
  gprec: 'normal',
  gcpu: 'none',
  // cid -> {cid, connId, name, color, hand, team, rtt, connected, joinedAt}
  members: new Map(),
  connToCid: new Map(),
  game: null,
  renderer: null,
  playing: false,
};

let net = null;

/* ================================================================ AĞ */

function startNetwork(code) {
  state.code = code;
  try { sessionStorage.setItem('salla.hostRoom', code); } catch (e) { /* yok say */ }
  net = createHost(code, {
    onOpen() { renderJoin(); },
    onStatus(st) {
      if (st.local) return setNet('ok', 'Yerel test modu');
      const p2p = { ok: 'doğrudan ✓', wait: 'doğrudan …', bad: 'doğrudan ✗', off: '' }[st.p2p];
      const relay = st.relay > 0 ? `sunucu ✓ (${st.relay})` : 'sunucu …';
      const ready = st.p2p === 'ok' || st.relay > 0;
      setNet(ready ? 'ok' : 'bad', `${ready ? 'Hazır' : 'Bağlanıyor'} · ${[p2p, relay].filter(Boolean).join(' · ')}`);
    },
    onJoin() {},
    onMessage(connId, msg) { handleMsg(connId, msg); },
    onLeave(connId) {
      const cid = state.connToCid.get(connId);
      state.connToCid.delete(connId);
      const m = cid && state.members.get(cid);
      if (m && m.connId === connId) {
        m.connected = false;
        if (state.playing) {
          setPlayerHuman(m, false);
        } else {
          state.members.delete(cid);
        }
        renderLobby();
        renderChips();
      }
    },
    onError(e) {
      if (e.type === 'code-taken') {
        // Sayfa yenilendiyse eski oturum birkaç saniye kodu tutabilir: aynı kodu tekrar dene
        net.close();
        state.takenTries = (state.takenTries || 0) + 1;
        if (state.takenTries <= 3) setTimeout(() => startNetwork(code), 2500);
        else { state.takenTries = 0; startNetwork(randomRoomCode()); }
      } else {
        console.warn('host error', e);
      }
    },
  });
}

function setNet(kind, text) {
  $('#netStatus').innerHTML = `<span class="status-dot ${kind}"></span>${esc(text)}`;
}

function joinUrl() {
  const u = new URL('play.html', location.href);
  u.search = '';
  u.searchParams.set('room', state.code);
  if (isLocalMode()) u.searchParams.set('local', '1');
  return u.toString();
}

function renderJoin() {
  $('#roomCode').textContent = state.code;
  const url = joinUrl();
  $('#joinUrl').textContent = url.replace(/^https?:\/\//, '');
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  } catch (e) {
    $('#qr').textContent = url;
  }
}

function send(m, msg) { if (m && m.connected) net.send(m.connId, msg); }

function handleMsg(connId, msg) {
  if (!msg || typeof msg !== 'object') return;
  const cid = state.connToCid.get(connId);
  const m = cid ? state.members.get(cid) : null;

  switch (msg.t) {
    case 'hello': {
      const id = String(msg.cid || connId).slice(0, 40);
      const name = String(msg.name || 'Oyuncu').trim().slice(0, 14) || 'Oyuncu';
      let mem = state.members.get(id);
      if (!mem) {
        if (state.playing) {
          // maç sırasında yeni oyuncu: izleyici olarak bekler
        }
        mem = { cid: id, team: autoTeam(), joinedAt: Date.now(), rtt: 0 };
        state.members.set(id, mem);
      }
      if (mem.connId && mem.connId !== connId) state.connToCid.delete(mem.connId);
      Object.assign(mem, { connId, name, hand: msg.hand === 'L' ? 'L' : 'R', connected: true, kind: net.kind(connId) });
      if (mem.lastKind && mem.lastKind !== mem.kind) mem.rtt = 0; // yol değişti: gecikmeyi yeniden ölç
      mem.lastKind = mem.kind;
      mem.color = pickColor(msg.color, id);
      state.connToCid.set(connId, id);
      send(mem, { t: 'welcome', name: mem.name, color: mem.color, team: mem.team, code: state.code });
      if (state.playing) {
        setPlayerHuman(mem, true);
        send(mem, { t: 'phase', phase: 'game', sport: state.sport });
        sendGameStateTo(mem);
      } else {
        send(mem, { t: 'phase', phase: 'lobby', sport: state.sport });
        sfx.blip(true);
      }
      renderLobby();
      renderChips();
      break;
    }
    case 'pong': {
      if (!m) return;
      const rtt = performance.now() - msg.t0;
      if (rtt >= 0 && rtt < 3000) m.rtt = m.rtt ? m.rtt * 0.7 + rtt * 0.3 : rtt;
      break;
    }
    case 'aim': case 'hold': case 'arm': case 'bcancel': case 'throw': {
      if (!m || !state.game || state.sport !== 'bowling' || !state.playing) return;
      const p = state.game.players.find((q) => q.cid === m.cid);
      if (p) bowlingMessage(state.game, p.idx, msg);
      break;
    }
    case 'gclub': case 'gaim': case 'gview': case 'gmeter': case 'gpractice': case 'gswing': case 'gnext': {
      if (!m || !state.game || state.sport !== 'golf' || !state.playing) return;
      const p = state.game.players.find((q) => q.cid === m.cid);
      if (p) golfMessage(state.game, state.renderer, p.idx, msg);
      else if (msg.t === 'gnext') golfMessage(state.game, state.renderer, -1, msg);
      break;
    }
    case 'swing': {
      if (!m || !state.game || state.sport !== 'tennis') return;
      const p = state.game.players.find((q) => q.cid === m.cid);
      if (!p) return;
      const age = Math.min(0.35, (m.rtt || 30) / 2000);
      state.game.swing(p.idx, { power: +msg.power || 0.6, spin: msg.spin, lob: !!msg.lob }, age);
      break;
    }
    case 'start': {
      if (!state.playing) startMatch();
      break;
    }
    case 'rematch': {
      if (state.game && (state.game.phase === 'match_over' || state.game.phase === 'over')) startMatch();
      break;
    }
  }
}

function autoTeam() {
  const counts = [0, 0];
  for (const m of state.members.values()) counts[m.team]++;
  return counts[0] <= counts[1] ? 0 : 1;
}

function pickColor(wanted, cid) {
  const used = new Set([...state.members.values()].filter((m) => m.cid !== cid && m.color).map((m) => m.color));
  const want = COLORS.find((c) => c.hex === wanted || c.id === wanted);
  if (want && !used.has(want.hex)) return want.hex;
  const free = COLORS.find((c) => !used.has(c.hex));
  return free ? free.hex : COLORS[0].hex;
}

setInterval(() => {
  const t0 = performance.now();
  for (const m of state.members.values()) send(m, { t: 'ping', t0, rtt: Math.round(m.rtt || 0) });
  if (!state.playing) renderLobby(true);
  else renderChips();
}, 1000);

/* =============================================================== LOBİ */

function seg(id, key) {
  const el = $(id);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state[key] = b.dataset.v;
    el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    renderLobby();
  });
}
seg('#modeSeg', 'mode');
seg('#formatSeg', 'format');
seg('#diffSeg', 'difficulty');
seg('#surfaceSeg', 'surface');
seg('#framesSeg', 'frames');
seg('#bcpuSeg', 'bcpu');
seg('#gcourseSeg', 'gcourse');
seg('#gholesSeg', 'gholes');
seg('#gprecSeg', 'gprec');
seg('#gcpuSeg', 'gcpu');

function applySport() {
  document.querySelectorAll('[data-sport]').forEach((el) => el.classList.toggle('hidden', el.dataset.sport !== state.sport));
  document.querySelectorAll('#sportSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === state.sport));
  $('#startBtn').textContent = state.sport === 'tennis' ? '▶ Maçı başlat' : '▶ Oyunu başlat';
  try { sessionStorage.setItem('salla.sport', state.sport); } catch (e) { /* yok say */ }
}
$('#sportSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || state.playing) return;
  state.sport = b.dataset.v;
  sfx.blip(true);
  applySport();
  renderLobby();
  for (const m of state.members.values()) send(m, { t: 'phase', phase: 'lobby', sport: state.sport });
});
try { const sp = sessionStorage.getItem('salla.sport'); if (sp === 'bowling' || sp === 'tennis' || sp === 'golf') state.sport = sp; } catch (e) { /* yok say */ }
applySport();

function perTeam() { return state.mode === '2v2' || state.mode === 'training' ? 2 : 1; }

/** Lobi kadrosunu (takım başına sığan insanlar + yedekler) hesaplar */
function roster() {
  const n = perTeam();
  const ms = [...state.members.values()].filter((m) => m.connected).sort((a, b) => a.joinedAt - b.joinedAt);
  const teams = [[], []];
  const bench = [];
  if (state.sport === 'bowling' || state.sport === 'golf') return { teams: [ms.slice(0, 4), []], bench: ms.slice(4) };
  if (state.mode === 'training') {
    // Antrenmanda herkes aynı tarafta, karşıda top makinesi
    return { teams: [ms.slice(0, 2), []], bench: ms.slice(2) };
  }
  for (const m of ms) {
    if (teams[m.team].length < n) teams[m.team].push(m);
    else if (teams[1 - m.team].length < n) { m.team = 1 - m.team; teams[m.team].push(m); }
    else bench.push(m);
  }
  return { teams, bench };
}

function slotHtml(m, i, team) {
  if (!m) {
    return `<div class="slot cpu"><div class="av" style="background:#334155">🤖</div><div class="nm">${CPU_NAMES[team * 2 + i]}<small>CPU · telefon bekleniyor</small></div></div>`;
  }
  const ping = (m.rtt ? `${Math.round(m.rtt / 2)} ms` : '…') + (m.kind === 'relay' ? ' · sunucu' : m.kind === 'p2p' ? ' · doğrudan' : '');
  return `<button class="slot human" data-cid="${esc(m.cid)}"><div class="av" style="background:${m.color}">${esc(m.name[0] || '?').toUpperCase()}</div><div class="nm">${esc(m.name)}<small>${m.hand === 'L' ? 'Solak · ' : ''}📶 ${ping} · takım değiştirmek için dokun</small></div></button>`;
}

function renderLobby(soft = false) {
  if (state.playing) return;
  const { teams, bench } = roster();
  const bowling = state.sport === 'bowling' || state.sport === 'golf';
  const golf = state.sport === 'golf';
  $('#team0h').textContent = golf ? 'Golfçüler · herkes kendi topunu oynar (en fazla 4)' : bowling ? 'Oyuncular · sırayla atar (en fazla 4)' : 'Takım A · yakın taraf';
  $('#team1h').textContent = bowling ? 'Bilgisayar rakip' : 'Takım B · uzak taraf';
  for (const t of [0, 1]) {
    const html = [];
    if (bowling) {
      if (t === 0) {
        teams[0].forEach((m, i) => html.push(slotHtml(m, i, 0).replace(' · takım değiştirmek için dokun', '')));
        if (!teams[0].length) html.push(`<div class="slot cpu"><div class="av" style="background:#334155">📱</div><div class="nm">Telefon bekleniyor<small>QR kodu okutup katıl</small></div></div>`);
      } else {
        const lv = { none: null, easy: 'Kolay', normal: 'Orta', hard: 'Zor' }[golf ? state.gcpu : state.bcpu];
        html.push(lv
          ? `<div class="slot cpu"><div class="av" style="background:#334155">🤖</div><div class="nm">${golf ? 'Robo Can' : 'Robo Ece'}<small>CPU · ${lv}</small></div></div>`
          : `<div class="slot cpu"><div class="av" style="background:#334155">—</div><div class="nm">CPU yok<small>Yukarıdan bilgisayar rakip ekleyebilirsin</small></div></div>`);
      }
      $('#team' + t).innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">${html.join('')}</div>`;
      continue;
    }
    if (state.mode === 'training') {
      if (t === 0) for (let i = 0; i < Math.max(1, teams[0].length); i++) html.push(slotHtml(teams[0][i], i, 0));
      else html.push(`<div class="slot cpu"><div class="av" style="background:#334155">🎯</div><div class="nm">Top Makinesi<small>Sana sürekli top atar · zamanlamanı ms olarak gösterir</small></div></div>`);
      $('#team' + t).innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">${html.join('')}</div>`;
      continue;
    }
    for (let i = 0; i < perTeam(); i++) html.push(slotHtml(teams[t][i], i, t));
    $('#team' + t).innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">${html.join('')}</div>`;
  }
  $('#benchWrap').innerHTML = bench.length
    ? `Yedekte bekleyenler: ${bench.map((m) => esc(m.name)).join(', ')}${state.sport !== 'tennis' ? ' — en fazla 4 kişi oynar.' : ' — 2v2 moduna geçerek oyuna alabilirsin.'}`
    : '';
  if (!soft) broadcastLobby();
}

function broadcastLobby() {
  const { teams } = roster();
  for (const m of state.members.values()) {
    send(m, { t: 'lobby', sport: state.sport, mode: state.mode, team: m.team, players: teams.flat().map((x) => ({ name: x.name, color: x.color, team: x.team })) });
  }
}

document.addEventListener('click', (e) => {
  const s = e.target.closest('.slot.human');
  if (!s || state.playing || state.sport !== 'tennis') return;
  const m = state.members.get(s.dataset.cid);
  if (!m) return;
  m.team = 1 - m.team;
  m.joinedAt = Date.now(); // diğer takıma geçince sıranın sonuna
  sfx.blip(false);
  renderLobby();
});

$('#startBtn').addEventListener('click', () => { unlockAudio(); startMatch(); });
$('#fsBtn').addEventListener('click', toggleFullscreen);

function toggleFullscreen() {
  const d = document.documentElement;
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } else {
    const fn = d.requestFullscreen || d.webkitRequestFullscreen;
    if (fn) fn.call(d).catch?.(() => {});
  }
}

/* =============================================================== MAÇ */

let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* yok say */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.playing) keepAwake(); });

function prepCanvas() {
  $('#lobby').classList.add('hidden');
  $('#game').classList.remove('hidden');
  $('#overlay').classList.add('hidden');
  const old = $('#canvas');
  const cv = document.createElement('canvas');
  cv.id = 'canvas';
  old.replaceWith(cv);
  return cv;
}

function startBowling() {
  const { teams } = roster();
  const players = teams[0].map((m) => ({ name: m.name, color: m.color, hand: m.hand, human: true, cid: m.cid }));
  const used = new Set(players.map((p) => p.color));
  if (state.bcpu !== 'none' || !players.length) {
    const col = COLORS.find((c) => !used.has(c.hex)) || COLORS[0];
    players.push({ name: 'Robo Ece', color: col.hex, hand: 'R', human: false, cid: null });
  }
  if (state.renderer) state.renderer.dispose();
  const cv = prepCanvas();
  $('#scoreboard').classList.add('hidden');
  const { game, renderer } = createBowling(cv, { players, frames: +state.frames, difficulty: state.bcpu === 'none' ? 'normal' : state.bcpu });
  state.game = game;
  state.renderer = renderer;
  state.playing = true;
  const alive = () => state.playing && state.game === game;
  wireBowling(game, {
    send, memberOf, showCall, showPrompt, alive,
    rematch: () => startMatch(),
    backToLobby: () => backToLobby(),
  });
  keepAwake();
  for (const m of state.members.values()) {
    send(m, { t: 'phase', phase: game.players.some((p) => p.cid === m.cid) ? 'game' : 'spectate', sport: 'bowling' });
  }
  renderChips();
  sfx.whistle();
}

function startGolf() {
  const { teams } = roster();
  const players = teams[0].map((m) => ({ name: m.name, color: m.color, hand: m.hand, human: true, cid: m.cid }));
  const used = new Set(players.map((p) => p.color));
  if (state.gcpu !== 'none' || !players.length) {
    const col = COLORS.find((c) => !used.has(c.hex)) || COLORS[0];
    players.push({ name: 'Robo Can', color: col.hex, hand: 'R', human: false, cid: null });
  }
  if (state.renderer) state.renderer.dispose();
  const cv = prepCanvas();
  $('#scoreboard').classList.add('hidden');
  $('#bowlHud').classList.add('hidden');
  const course = state.gcourse === 'mix' ? 'mix' : +state.gcourse;
  const { game, renderer } = createGolf(cv, { players, course, holes: +state.gholes, precision: state.gprec, cpu: state.gcpu === 'none' ? 'normal' : state.gcpu });
  state.game = game;
  state.renderer = renderer;
  state.playing = true;
  const alive = () => state.playing && state.game === game;
  state.golfKeys = wireGolf(game, renderer, {
    send, memberOf, showCall, showPrompt, alive,
    rematch: () => startMatch(),
    backToLobby: () => backToLobby(),
  });
  keepAwake();
  for (const m of state.members.values()) {
    send(m, { t: 'phase', phase: game.players.some((p) => p.cid === m.cid) ? 'game' : 'spectate', sport: 'golf' });
  }
  renderChips();
}

function startMatch() {
  unlockAudio();
  if (state.sport === 'bowling') return startBowling();
  if (state.sport === 'golf') return startGolf();
  $('#bowlHud').classList.add('hidden');
  $('#golfHud').classList.add('hidden');
  $('#scoreboard').classList.remove('hidden');
  const { teams } = roster();
  const n = perTeam();
  const used = new Set(teams.flat().map((m) => m.color));
  const cpuColors = COLORS.filter((c) => !used.has(c.hex));
  let ci = 0;
  const players = [];
  const training = state.mode === 'training';
  if (training) {
    const hs = teams[0].length ? teams[0] : [null];
    hs.forEach((m, i) => players.push(m
      ? { name: m.name, color: m.color, hand: m.hand, human: true, cid: m.cid, team: 0, slot: i }
      : { name: 'Robo Ece', color: COLORS[0].hex, hand: 'R', human: false, cid: null, team: 0, slot: 0 }));
    players.push({ name: 'Top Makinesi', color: '#64748b', hand: 'R', human: false, cid: null, team: 1, slot: 0 });
  }
  for (const t of training ? [] : [0, 1]) {
    for (let i = 0; i < n; i++) {
      const m = teams[t][i];
      if (m) players.push({ name: m.name, color: m.color, hand: m.hand, human: true, cid: m.cid, team: t, slot: i });
      else players.push({ name: CPU_NAMES[t * 2 + i], color: (cpuColors[ci++] || COLORS[0]).hex, hand: 'R', human: false, cid: null, team: t, slot: i });
    }
  }

  if (state.renderer) { state.renderer.dispose(); }
  const mode = training ? (players.length > 2 ? '2v2' : '1v1') : state.mode;
  const game = new TennisGame({ mode, players, format: state.format, difficulty: state.difficulty, surface: state.surface, training });
  state.game = game;
  state.playing = true;

  $('#lobby').classList.add('hidden');
  $('#game').classList.remove('hidden');
  $('#overlay').classList.add('hidden');

  // canvas'ı yeniden oluştur (yeni WebGL bağlamı)
  const old = $('#canvas');
  const cv = document.createElement('canvas');
  cv.id = 'canvas';
  old.replaceWith(cv);
  state.renderer = new TennisRenderer(cv, game);

  wireGame(game);
  keepAwake();

  for (const m of state.members.values()) {
    send(m, { t: 'phase', phase: game.players.some((p) => p.cid === m.cid) ? 'game' : 'spectate', sport: 'tennis' });
  }
  renderScore();
  renderChips();
  showIntro(game);
}

function setPlayerHuman(m, on) {
  const g = state.game;
  if (!g) return;
  const p = g.players.find((q) => q.cid === m.cid);
  if (!p) return;
  p.human = on;
  if (state.sport === 'bowling') {
    if (!on && g.current === p && (g.phase === 'aim' || g.phase === 'windup')) { g.phase = 'aim'; g.phaseT = 0; g.planCpu(); }
    return;
  }
  if (state.sport === 'golf') {
    if (!on && g.current === p && g.phase === 'aim' && !g.cpuJob && !g.cpuPending) g.planCpu();
    return;
  }
  p.speed = on ? 7.2 : 5.2 + g.skill * 2.2;
}

function memberOf(p) { return p.cid ? state.members.get(p.cid) : null; }

function wireGame(g) {
  g.on('hit', (e) => {
    sfx.hit(e.power);
    if (e.serve) {
      const el = $('#speed');
      el.querySelector('span').textContent = e.kmh;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 2500);
    }
    const p = g.players[e.player];
    send(memberOf(p), { t: 'result', r: 'hit', q: e.quality, kmh: e.kmh });
  });
  g.on('bounce', (e) => { if (!e.quiet) sfx.bounce(Math.min(1, e.impact / 8)); });
  g.on('net', () => sfx.net());
  g.on('toss', () => { sfx.whoosh(); showPrompt(''); });
  g.on('swing', (e) => {
    if (e.result === 'hit') {
      const p = g.players[e.player];
      const R = state.renderer;
      if (e.smash) R.popup('SMAÇ!', '#fde047', p.x, 3.3, p.z, 1.1);
      else if (p.human && e.quality > 0.85) R.popup('MÜKEMMEL!', '#bef264', p.x, 3.3, p.z, 0.9);
      if (p.human && e.rel != null) {
        const ms = Math.round(e.rel * 1000);
        send(memberOf(p), { t: 'timing', ms, q: e.quality });
        if (g.training) R.popup(Math.abs(ms) <= 25 ? 'tam zamanında' : `${Math.abs(ms)} ms ${ms < 0 ? 'erken' : 'geç'}`, '#e2e8f0', p.x, 2.6, p.z, 0.75);
      }
      if (g.training) renderScore();
      return;
    }
    const p = g.players[e.player];
    sfx.whoosh();
    send(memberOf(p), { t: 'result', r: e.result });
  });
  g.on('cue', (e) => {
    const p = g.players[e.player];
    send(memberOf(p), { t: 'cue', on: e.on, eta: e.eta, side: e.side });
  });
  g.on('serve_ready', (e) => {
    const s = g.players[e.server];
    renderScore();
    showPrompt(s.human ? `${s.name} servis atıyor — telefonu salla!` : '');
    for (const p of g.players) {
      send(memberOf(p), { t: 'serve', you: p === s, second: e.second, server: s.name });
    }
    if (e.second) showCall('2. servis', '', 900);
  });
  g.on('call', (e) => showCall(e.text, '', e.short ? 700 : 1300));
  g.on('train_point', (e) => {
    showCall(e.streak ? `Seri: ${e.streak}` : 'Tekrar!', e.streak >= e.best && e.streak > 2 ? 'Yeni rekor!' : `En iyi: ${e.best}`, 1200);
    if (e.streak >= 5) sfx.cheer(0.8);
    renderScore();
    for (const p of g.players) send(memberOf(p), { t: 'point', won: e.streak > 0, text: `Seri: ${e.streak}`, call: `En iyi: ${e.best}` });
  });
  g.on('hit', (e) => {
    if (e.serve && e.kmh >= 165) { const p = g.players[e.player]; state.renderer.popup(`${e.kmh} km/s!`, '#fdba74', p.x, 3.3, p.z, 0.9); }
  });
  g.on('point', (e) => {
    showPrompt('');
    const big = e.res.gameWon ? e.res.call : e.reasonText;
    const small = e.res.gameWon ? '' : e.res.call;
    showCall(big, small, 2000);
    if (e.reason === 'ace') sfx.cheer(1.3);
    else if (e.rally >= 6) sfx.cheer(1.4);
    else sfx.cheer(0.8);
    renderScore(e.score);
    for (const p of g.players) {
      send(memberOf(p), { t: 'point', won: p.team === e.team, text: e.reasonText, call: e.res.call, score: scoreForTeam(e.score, p.team) });
    }
  });
  g.on('match_over', (e) => {
    sfx.fanfare();
    sfx.cheer(2);
    showPrompt('');
    renderScore(e.score);
    showMatchOver(e);
    for (const p of g.players) send(memberOf(p), { t: 'over', won: p.team === e.team, winner: e.name });
  });
}

function scoreForTeam(sc, team) {
  return { me: sc.points[team], op: sc.points[1 - team], gm: sc.games[team], go: sc.games[1 - team] };
}

function sendGameStateTo(m) {
  const g = state.game;
  if (!g) return;
  const p = g.players.find((q) => q.cid === m.cid);
  if (!p) return send(m, { t: 'phase', phase: 'spectate', sport: state.sport });
  if (state.sport === 'golf') {
    const t = golfTurnFor(g, p);
    if (t) send(m, t);
    return;
  }
  if (state.sport === 'bowling') {
    const c = g.current;
    if (g.phase === 'aim' || g.phase === 'windup') send(m, { t: 'bturn', you: c === p, name: c.name, frame: c.card.frame + 1, frames: g.frames, roll: c.card.rollIndex, fresh: c.card.freshRack(), standing: g.standing, pos: p.pos, ang: p.ang });
    return;
  }
  if (g.phase === 'serve_ready' || g.phase === 'toss') send(m, { t: 'serve', you: g.server === p, server: g.server.name });
}

/* ================================================================ HUD */

function renderScore(sc = state.game.snapshot()) {
  const g = state.game;
  if (g.training) {
    $('#scoreboard').innerHTML = `<div class="sb-row" style="grid-template-columns:1fr auto"><span class="nm">🎯 Seri</span><span class="p" style="padding:2px 10px">${g.streak}</span></div>
      <div class="sb-row" style="grid-template-columns:1fr auto"><span class="nm">🏅 En iyi</span><span class="g">${g.bestStreak}</span></div>
      <div class="sb-foot">Antrenman · top karakterine gelince salla</div>`;
    return;
  }
  const rows = [0, 1].map((t) => {
    const dots = g.teams[t].map((p) => `<i style="background:${p.color}"></i>`).join('');
    return `<div class="sb-row ${sc.serverTeam === t ? 'serving' : ''}">
      <span class="srv"></span>
      <span class="nm">${dots}${esc(sc.names[t])}</span>
      <span class="g">${sc.games[t]}</span>
      <span class="p">${sc.points[t]}</span>
    </div>`;
  }).join('');
  const fmt = { '1game': '1 oyunluk maç', '3games': '3 oyunluk maç', set: '1 set' }[state.format];
  $('#scoreboard').innerHTML = rows + `<div class="sb-foot">${sc.tiebreak ? 'TIE-BREAK · ' : ''}${fmt} · ${state.mode === '2v2' ? 'Çiftler' : 'Tekler'}</div>`;
}

function renderChips() {
  const g = state.game;
  if (!g || !state.playing) return;
  $('#pchips').innerHTML = g.players.filter((p) => p.cid).map((p) => {
    const m = memberOf(p);
    const ok = m && m.connected;
    const via = m && m.kind === 'relay' ? ' ☁️' : '';
    const ms = ok && m.rtt ? `${Math.round(m.rtt / 2)} ms${via}` : ok ? '…' : 'bağlantı yok (CPU)';
    return `<div class="pchip"><i style="background:${p.color}"></i>${esc(p.name)} · ${ms}</div>`;
  }).join('');
}

function showCall(big, small = '', ms = 1500) {
  const el = $('#call');
  el.innerHTML = `${esc(big)}${small ? `<small>${esc(small)}</small>` : ''}`;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

function showPrompt(text) {
  const el = $('#prompt');
  el.textContent = text;
  el.classList.toggle('hidden', !text);
}

function showIntro(g) {
  const el = $('#introVs');
  const side = (t) => g.teams[t].map((p) => `<span style="color:${p.color}">${esc(p.name)}</span>`).join('<br>');
  el.innerHTML = `<div style="text-align:right">${side(0)}</div><div class="vs">VS</div><div>${side(1)}</div>`;
  el.style.opacity = 1;
  sfx.whistle();
  setTimeout(() => { el.style.opacity = 0; }, 2000);
}

function showMatchOver(e) {
  const g = state.game;
  const ov = $('#overlay');
  ov.innerHTML = `<div class="card panel">
    <div class="trophy">🏆</div>
    <h2>${esc(e.name)} kazandı!</h2>
    <div class="muted">Oyunlar ${e.score.games[0]} – ${e.score.games[1]}</div>
    <div class="stats">
      <div class="stat"><b>${e.stats.longestRally}</b>En uzun ralli</div>
      <div class="stat"><b>${e.stats.aces[0]} – ${e.stats.aces[1]}</b>As sayısı</div>
    </div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
      <button class="btn primary" id="rematchBtn">↻ Rövanş</button>
      <button class="btn" id="lobbyBtn">Lobiye dön</button>
    </div>
  </div>`;
  ov.classList.remove('hidden');
  $('#rematchBtn').onclick = () => startMatch();
  $('#lobbyBtn').onclick = () => backToLobby();
  void g;
}

$('#pauseBtn').addEventListener('click', () => {
  const ov = $('#overlay');
  if (!ov.classList.contains('hidden')) { ov.classList.add('hidden'); state.paused = false; return; }
  state.paused = true;
  ov.innerHTML = `<div class="card panel">
    <h2>Duraklatıldı</h2>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
      <button class="btn primary" id="resumeBtn">▶ Devam</button>
      <button class="btn" id="fs2">⛶ Tam ekran</button>
      <button class="btn" id="quitBtn">Lobiye dön</button>
    </div></div>`;
  ov.classList.remove('hidden');
  $('#resumeBtn').onclick = () => { ov.classList.add('hidden'); state.paused = false; };
  $('#fs2').onclick = toggleFullscreen;
  $('#quitBtn').onclick = () => backToLobby();
});

function backToLobby() {
  state.playing = false;
  state.paused = false;
  state.game = null;
  sfx.rumble(0);
  $('#bowlHud').classList.add('hidden');
  $('#golfHud').classList.add('hidden');
  $('#scoreboard').classList.remove('hidden');
  if (state.renderer) { state.renderer.dispose(); state.renderer = null; }
  $('#game').classList.add('hidden');
  $('#lobby').classList.remove('hidden');
  $('#overlay').classList.add('hidden');
  for (const [cid, m] of state.members) if (!m.connected) state.members.delete(cid);
  for (const m of state.members.values()) send(m, { t: 'phase', phase: 'lobby', sport: state.sport });
  renderLobby();
}

/* ============================================================ DÖNGÜ */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (state.playing && state.game && state.renderer) {
    if (!state.paused) state.game.update(dt);
    state.renderer.render(state.paused ? 0 : dt);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Klavye ile test (telefon olmadan): 1-4 ilgili oyuncu, boşluk = 1. oyuncu
window.addEventListener('keydown', (e) => {
  const g = state.game;
  if (!g) return;
  if (state.sport === 'golf') {
    if (state.golfKeys && state.golfKeys.key(e)) e.preventDefault();
    return;
  }
  if (state.sport === 'bowling') {
    if (e.code === 'Space' && g.current.human) { e.preventDefault(); g.throwBall(g.current.idx, { power: e.shiftKey ? 0.9 : 0.6, spin: e.altKey ? -0.5 : 0.5, dir: 0 }); }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') g.aim(g.current.idx, { pos: g.current.pos + (e.code === 'ArrowLeft' ? -0.1 : 0.1) });
    return;
  }
  let idx = -1;
  if (e.code === 'Space') idx = 0;
  else if (/^Digit[1-4]$/.test(e.code)) idx = +e.code.slice(5) - 1;
  if (idx >= 0 && g.players[idx]) {
    e.preventDefault();
    g.swing(idx, { power: e.shiftKey ? 0.95 : 0.65, spin: e.altKey ? 'slice' : 'top', lob: e.ctrlKey }, 0);
  }
});

// Test/otomasyon için
window.__salla = state;

let savedRoom = null;
try { savedRoom = sessionStorage.getItem('salla.hostRoom'); } catch (e) { /* yok say */ }
startNetwork(new URLSearchParams(location.search).get('room') || savedRoom || randomRoomCode());
renderLobby();
