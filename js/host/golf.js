// iPad tarafı: golf oyununun ağ mesajları, sesleri ve göstergeleri (güç çubuğu, rüzgâr, mini harita, skor kartı).
import { GolfGame, callFor } from '../games/golf/game.js';
import { GolfRenderer } from '../games/golf/render.js';
import { CLUBS, PUTTER, S, THEMES } from '../games/golf/constants.js';
import { clubTable } from '../games/golf/physics.js';
import { sfx } from '../core/audio.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;

export function createGolf(canvas, opts) {
  const game = new GolfGame(opts);
  const renderer = new GolfRenderer(canvas, game);
  return { game, renderer };
}

const clubList = () => clubTable().map((c) => ({ id: c.id, name: c.name, carry: Math.round(c.carry), putter: !!c.putter }));

/**
 * ctx: { send(member, msg), memberOf(player), showCall(big, small, ms), showPrompt(text), alive(), rematch(), backToLobby() }
 */
export function wireGolf(game, renderer, ctx) {
  const { send, memberOf } = ctx;
  const hud = $('#golfHud');
  hud.classList.remove('hidden');
  hud.innerHTML = `
    <div class="g-info" id="gInfo"></div>
    <div class="g-wind" id="gWind"><div class="arr" id="gWindArr">➤</div><div><b id="gWindS">0</b><small>m/s rüzgâr</small></div></div>
    <div class="g-meter" id="gMeter"><div class="fill" id="gFill"></div><div class="ghost" id="gGhost"></div><div class="hint" id="gHint"></div><i class="full"></i><span id="gPct"></span></div>
    <div class="g-club" id="gClub"></div>
    <canvas class="g-mini" id="gMini"></canvas>
    <div class="g-load hidden" id="gLoad"><b id="gLoadT">Delik hazırlanıyor…</b><small id="gLoadS"></small></div>
    <div class="g-card hidden" id="gCard"></div>`;
  const toAll = (fn) => { for (const p of game.players) send(memberOf(p), fn(p)); };
  let meterV = 0, meterLive = false, meterAt = 0, practiceT = 0;

  const setMeter = (v, { ghost = null, color = null } = {}) => {
    meterV = v;
    $('#gFill').style.height = `${clamp(v / 1.15, 0, 1) * 100}%`;
    $('#gFill').classList.toggle('over', v > 1.0);
    if (color) $('#gFill').style.background = color; else $('#gFill').style.background = '';
    $('#gPct').textContent = v > 0.01 ? `%${Math.round(v * 100)}` : '';
    if (ghost != null) { $('#gGhost').style.bottom = `${clamp(ghost / 1.15, 0, 1) * 100}%`; $('#gGhost').style.opacity = 1; }
  };

  const paintInfo = (e) => {
    const p = game.players[e.player];
    const others = game.players.length > 1 ? game.players.map((q) => {
      const tot = q.scores.reduce((s, v) => s + v, 0);
      const par = game.table().pars.slice(0, q.scores.length).reduce((s, v) => s + (v || 0), 0);
      const tp = tot - par;
      return `<span class="${q === p ? 'me' : ''}"><i style="background:${q.color}"></i>${esc(q.name)} <b>${q.scores.length ? (tp === 0 ? 'E' : tp > 0 ? '+' + tp : tp) : '–'}</b>${q.strokes ? ` · ${q.done ? (q.holed ? '✓' : '×') : q.strokes}` : ''}</span>`;
    }).join('') : '';
    $('#gInfo').innerHTML = `<div class="hole"><b>${e.hole}. Delik</b><span>Par ${e.par} · ${e.length} m</span></div>
      <div class="who"><i style="background:${p.color}"></i><b>${esc(p.name)}</b><span>${e.stroke}. vuruş</span></div>
      <div class="dist"><b>${e.dist < 10 ? e.dist.toFixed(1) : Math.round(e.dist)}</b> m bayrağa <span class="lie lie${e.lie}">${esc(e.lieName)}</span></div>
      ${others ? `<div class="others">${others}</div>` : ''}`;
  };

  const paintClub = (p) => {
    const c = CLUBS[p.club];
    const t = clubTable()[p.club];
    $('#gClub').innerHTML = c.putter
      ? `<b>Putter</b><span>Menzil ${p.range} m</span>`
      : `<b>${c.id}</b><span>${c.name} · ${Math.round(t.carry)} m</span>`;
    $('#gHint').style.bottom = `${clamp(game.powerHint(p) / 1.15, 0, 1) * 100}%`;
  };

  const paintWind = (e) => {
    const w = e.wind;
    $('#gWindS').textContent = w.speed.toFixed(1);
    $('#gWindArr').style.transform = `rotate(${-90 - w.rel}deg)`;
    $('#gWind').classList.toggle('calm', w.speed < 0.5);
  };

  game.on('hole', (e) => {
    $('#gCard').classList.add('hidden');
    $('#gLoad').classList.remove('hidden');
    $('#gLoadT').textContent = `${e.n + 1}. Delik hazırlanıyor…`;
    $('#gLoadS').textContent = `${e.hole.theme.emoji} ${e.hole.theme.name} · Par ${e.hole.par} · ${Math.round(e.hole.length)} m`;
    $('#gInfo').innerHTML = '';
    ctx.showPrompt('');
    setMeter(0);
    toAll(() => ({ t: 'ghole', hole: e.n + 1, holes: e.total, par: e.hole.par, length: Math.round(e.hole.length), course: e.hole.theme.name }));
  });
  renderer.onReady = () => {
    $('#gLoad').classList.add('hidden');
    const h = game.hole;
    ctx.showCall(`${game.holeNo + 1}. Delik`, `Par ${h.par} · ${Math.round(h.length)} m · ${h.theme.name}`, 2600);
    sfx.whistle();
  };

  game.on('turn', (e) => {
    const p = game.players[e.player];
    paintInfo(e);
    paintClub(p);
    paintWind(e);
    setMeter(0);
    $('#gGhost').style.opacity = 0;
    meterLive = false;
    if (p.human) ctx.showPrompt(p.club === PUTTER ? `${p.name}: TUT'a basılı tut, telefonu putter gibi sarkaç hareketiyle salla` : `${p.name}: sopanı seç, nişan al, TUT'a basılı tutup salla`);
    else ctx.showPrompt('');
    toAll((q) => ({
      t: 'gturn', you: q === p, name: p.name, ...e, aim: 0, clubs: clubList(),
      dist: +e.dist.toFixed(1), wind: { speed: +e.wind.speed.toFixed(1), rel: Math.round(e.wind.rel) },
    }));
  });

  game.on('club', (e) => {
    const p = game.players[e.player];
    paintClub(p);
    paintInfo(game.turnInfo(p));
    send(memberOf(p), { t: 'gclub', club: e.club, putting: e.club === PUTTER, range: p.range, hint: e.hint });
    sfx.blip(true);
  });

  game.on('aim', () => { paintWind(game.turnInfo()); });

  game.on('meter', (e) => {
    // geri sallama açısı -> çubuk (200° = tam)
    meterAt = performance.now();
    if (e.done || e.a <= 0) { meterLive = false; setMeter(0); return; }
    meterLive = true;
    const p = game.current;
    const full = p.club === PUTTER ? 30 : 200;
    const f = e.f != null ? e.f : e.a / full;
    setMeter(clamp(f, 0, 1.15) * 0.999, { color: e.holding ? null : '#94a3b8' });
  });

  game.on('practice', (e) => {
    sfx.swish(Math.min(1, e.power));
    setMeter(e.power, { ghost: e.power, color: '#94a3b8' });
    $('#gPct').textContent = `deneme %${Math.round(e.power * 100)}`;
    // deneme sonucu birkaç saniye görünür, sonra çubuk sıfırlanır
    clearTimeout(practiceT);
    practiceT = setTimeout(() => { if (!meterLive) { setMeter(0); $('#gGhost').style.opacity = 0; } }, 3000);
  });

  game.on('cpu_swing', (e) => { sfx.whoosh(); setMeter(e.power, { ghost: e.power }); });

  game.on('shot', (e) => {
    const p = game.players[e.player];
    const kind = e.putt ? 'putt' : e.club <= 1 ? 'wood' : 'iron';
    sfx.club(kind, Math.min(1, e.power));
    if (!e.putt) sfx.whoosh();
    setMeter(e.power, { ghost: e.power });
    ctx.showPrompt('');
    if (!e.putt && e.kmh) {
      const el = $('#speed');
      const curve = Math.abs(e.face - e.path * 0.6) < 1.5 ? 'düz' : (e.face - e.path * 0.6) > 0 ? 'sola kıvrılıyor ↶' : 'sağa kıvrılıyor ↷';
      el.innerHTML = `Top hızı: <span>${e.kmh}</span> km/s · güç %${Math.round(e.power * 100)} · ${curve}`;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 3500);
    }
    send(memberOf(p), { t: 'gshot', power: e.power, face: e.face, path: e.path, kmh: e.kmh, putt: e.putt });
  });

  let lastBounce = 0;
  game.on('fx', (e) => {
    const now = performance.now();
    if (e.type === 'splash') { sfx.splash(); }
    else if (e.type === 'cup') { sfx.cup(); }
    else if (e.type === 'lip') sfx.lip();
    else if (e.type === 'trunk') sfx.tree();
    else if (e.type === 'leaves') sfx.leaves();
    else if ((e.type === 'land' || e.type === 'bounce') && now - lastBounce > 90) {
      lastBounce = now;
      if (e.surf === S.SAND) sfx.sand();
      else sfx.land(Math.min(1, (e.v || 5) / 12), e.surf === S.ROUGH || e.surf === S.DEEP);
    }
  });

  game.on('result', (e) => {
    const p = game.players[e.player];
    let big = '', small = '';
    if (e.kind === 'holed') {
      big = e.call;
      small = `${e.strokes} vuruş`;
      if (e.diff <= -1 || e.strokes === 1) { sfx.fanfare(); sfx.cheer(e.strokes === 1 ? 2.5 : 1.6); }
      else if (e.diff === 0) sfx.cheer(0.9);
      else sfx.cheer(0.4);
      ctx.showCall(big, small, 2400);
    } else if (e.kind === 'water') {
      sfx.groan();
      ctx.showCall('Suya düştü!', '+1 ceza vuruşu', 2000);
    } else if (e.kind === 'oob') {
      sfx.groan();
      ctx.showCall('Saha dışı (OB)', '+1 ceza · aynı yerden tekrar', 2200);
    } else {
      const d = e.dist < 10 ? e.dist.toFixed(1) : Math.round(e.dist);
      big = e.lie === S.GREEN && e.toPin < 1.5 ? 'Çok yakın!' : e.lieName;
      small = `${d} m · bayrağa ${e.toPin < 10 ? e.toPin.toFixed(1) : Math.round(e.toPin)} m`;
      ctx.showCall(big, small, 1700);
      if (e.lie === S.GREEN && e.club !== PUTTER && e.toPin < 3) sfx.cheer(0.9);
      else if (e.lie === S.GREEN && e.club !== PUTTER) sfx.cheer(0.4);
    }
    if (p.pickedUp) ctx.showCall('Topu aldı', `${e.strokes} vuruş sınırı`, 2000);
    paintInfo(game.turnInfo(p));
    send(memberOf(p), { t: 'gres', kind: e.kind, call: e.call || '', lie: e.lieName, dist: Math.round(e.dist), toPin: +e.toPin.toFixed(1), strokes: e.strokes, penalty: e.penalty });
  });

  game.on('hole_over', (e) => {
    renderCard(game, e.table, false);
    ctx.showPrompt('');
    setTimeout(() => { if (game.phase === 'hole_over') $('#gCard').classList.remove('hidden'); }, 300);
    toAll((p) => ({ t: 'gcard', hole: e.n + 1, holes: game.nHoles, strokes: p.scores[e.n], par: e.par, total: e.table.rows[p.idx].total, toPar: e.table.rows[p.idx].toPar, last: e.n + 1 >= game.nHoles }));
  });

  game.on('over', (e) => {
    sfx.fanfare(); sfx.cheer(2);
    $('#gCard').classList.add('hidden');
    const winner = e.ranking[0];
    for (const p of game.players) send(memberOf(p), { t: 'over', won: p.idx === winner.idx, winner: winner.name, score: p.scores.reduce((s, v) => s + v, 0) });
    showOver(game, e, ctx);
  });

  // mini harita (10 Hz)
  const mini = $('#gMini');
  const miniTimer = setInterval(() => {
    if (!ctx.alive()) { clearInterval(miniTimer); return; }
    const mm = renderer.minimap;
    if (!mm || !game.hole) return;
    const h = game.hole;
    if (mini.width !== mm.canvas.width) { mini.width = mm.canvas.width; mini.height = mm.canvas.height; }
    const g = mini.getContext('2d');
    g.drawImage(mm.canvas, 0, 0);
    const [px, pz] = mm.toMap(h.pin.x, h.pin.z);
    g.fillStyle = '#ef4444'; g.beginPath(); g.arc(px, pz, 3, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); g.moveTo(px, pz); g.lineTo(px, pz - 8); g.stroke();
    const p = game.current;
    if (game.phase === 'aim' && p && renderer.preview && renderer.preview.land) {
      const [ax, az] = mm.toMap(p.ball.x, p.ball.z);
      const [lx, lz] = mm.toMap(renderer.preview.land.x, renderer.preview.land.z);
      g.strokeStyle = 'rgba(253,224,71,0.95)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(ax, az); g.lineTo(lx, lz); g.stroke(); g.setLineDash([]);
      g.strokeStyle = '#fde047'; g.beginPath(); g.arc(lx, lz, 4, 0, 7); g.stroke();
    }
    let fb = null;
    if (game.phase === 'flight') { const b = game.ballAt(game.phaseT); if (b) fb = b; }
    for (const q of game.players) {
      if (q.done && q.holed) continue;
      const b = q === p && fb ? fb : q.ball;
      const [x, z] = mm.toMap(b.x, b.z);
      g.fillStyle = q.color; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, z, q === p ? 4 : 3, 0, 7); g.fill(); g.stroke();
    }
    // meter sönümü
    // telefondan bir süre çubuk mesajı gelmezse (sallama yarıda kaldı / mesaj kayboldu) sıfırla
    if (meterLive && game.phase === 'aim' && performance.now() - meterAt > 1200) { meterLive = false; setMeter(0); }
  }, 100);

  // telefon sayısı az olduğunda klavye ile test
  return {
    key(e) {
      const p = game.current;
      if (!p || !p.human) return false;
      if (e.code === 'Space') { game.swing(p.idx, { power: e.shiftKey ? 1 : 0.75, face: e.altKey ? 6 : 0, path: 0 }); return true; }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { game.setAim(p.idx, p.aimOff / DEG + (e.code === 'ArrowLeft' ? 1 : -1) * (p.club === PUTTER ? 0.5 : 1.5)); return true; }
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { game.setClub(p.idx, p.club + (e.code === 'ArrowUp' ? -1 : 1)); return true; }
      if (e.code === 'KeyV') { renderer.setView(!renderer.view); return true; }
      if (e.code === 'Enter') { game.skipIntro(); game.continueNow(); return true; }
      return false;
    },
  };
}

/** Telefon mesajları */
export function golfMessage(game, renderer, playerIdx, msg) {
  switch (msg.t) {
    case 'gclub': game.setClub(playerIdx, +msg.club); break;
    case 'gaim': game.setAim(playerIdx, +msg.a || 0); break;
    case 'gview': if (game.canControl(playerIdx)) renderer.setView(!!msg.on); break;
    case 'gmeter': game.meter(playerIdx, +msg.a || 0, !!msg.hold, !!msg.done, msg.f != null ? +msg.f : null); break;
    case 'gpractice': game.practice(playerIdx, +msg.power || 0); break;
    case 'gswing': return game.swing(playerIdx, { power: +msg.power || 0, face: +msg.face || 0, path: +msg.path || 0 });
    case 'gnext': game.skipIntro(); game.continueNow(); break;
  }
  return null;
}

export function golfTurnFor(game, p) {
  if (game.phase !== 'aim') return null;
  const c = game.current;
  const e = game.turnInfo(c);
  return { t: 'gturn', you: c === p, name: c.name, ...e, clubs: clubList(), dist: +e.dist.toFixed(1), wind: { speed: +e.wind.speed.toFixed(1), rel: Math.round(e.wind.rel) } };
}

function renderCard(game, table, final) {
  const n = game.nHoles;
  const pars = table.pars;
  const head = `<tr><th>Delik</th>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>Toplam</th></tr>`;
  const parRow = `<tr class="par"><td>Par</td>${Array.from({ length: n }, (_, i) => `<td>${pars[i] ?? ''}</td>`).join('')}<td>${pars.reduce((s, v) => s + (v || 0), 0)}</td></tr>`;
  const rows = table.rows.map((r) => {
    const cells = Array.from({ length: n }, (_, i) => {
      const v = r.scores[i];
      if (v == null) return '<td></td>';
      const d = v - pars[i];
      const cls = v === 1 ? 'ace' : d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? '' : d === 1 ? 'bogey' : 'dbl';
      return `<td><span class="${cls}">${v}</span></td>`;
    }).join('');
    const tp = r.toPar === 0 ? 'E' : r.toPar > 0 ? `+${r.toPar}` : r.toPar;
    return `<tr><td class="nm"><i style="background:${r.color}"></i>${esc(r.name)}</td>${cells}<td class="sum">${r.total} <small>(${tp})</small></td></tr>`;
  }).join('');
  const last = game.holeNo + 1 >= n;
  $('#gCard').innerHTML = `<div class="card panel"><h3>${final ? 'Son skorlar' : `${game.holeNo + 1}. delik bitti`}</h3>
    <table>${head}${parRow}${rows}</table>
    <div class="muted">${final ? '' : last ? 'Sonuçlar geliyor…' : 'Sıradaki delik birazdan… (telefondan “Devam”)'}</div></div>`;
  void callFor;
}

function showOver(game, e, ctx) {
  const ov = $('#overlay');
  const medal = ['🥇', '🥈', '🥉', '4.'];
  const tp = (v) => (v === 0 ? 'E' : v > 0 ? `+${v}` : `${v}`);
  ov.innerHTML = `<div class="card panel">
    <div class="trophy">⛳</div>
    <h2>${esc(e.ranking[0].name)} kazandı!</h2>
    <div class="podium">${e.ranking.map((r, i) => `<div class="pod"><b>${medal[i]}</b> ${esc(r.name)} <span>${r.total} (${tp(r.toPar)})</span><small>en uzun ${r.stats.longest} m · ${r.stats.birdies} birdie · ${r.stats.putts} putt</small></div>`).join('')}</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
      <button class="btn primary" id="rematchBtn">↻ Tekrar oyna</button>
      <button class="btn" id="lobbyBtn">Lobiye dön</button>
    </div>
  </div>`;
  ov.classList.remove('hidden');
  $('#rematchBtn').onclick = () => ctx.rematch();
  $('#lobbyBtn').onclick = () => ctx.backToLobby();
  void game;
}

export { THEMES };
