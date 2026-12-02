// iPad tarafı: bowling oyununun ağ mesajları, sesleri ve skor tablosu.
import { BowlingGame } from '../games/bowling/game.js';
import { BowlingRenderer } from '../games/bowling/render.js';
import { PIN_SPOTS } from '../games/bowling/constants.js';
import { sfx } from '../core/audio.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createBowling(canvas, { players, frames, difficulty }) {
  const game = new BowlingGame({ players, frames, difficulty });
  const renderer = new BowlingRenderer(canvas, game);
  return { game, renderer };
}

/**
 * ctx: { send(member, msg), memberOf(player), showCall(big, small, ms), showMatchOver(e) }
 */
export function wireBowling(game, ctx) {
  const { send, memberOf } = ctx;
  let lastPinSnd = 0;
  let pinEnergy = 0;

  const toAll = (fn) => { for (const p of game.players) send(memberOf(p), fn(p)); };

  game.on('turn', (e) => {
    const p = game.players[e.player];
    renderSheet(game);
    renderPins(e.standing, !e.fresh);
    const rollTxt = e.fresh ? `${e.frame + 1}. frame` : `${e.frame + 1}. frame · yedek atış`;
    $('#bturn').innerHTML = `<i style="background:${p.color}"></i><b>${esc(p.name)}</b><span>${rollTxt}</span>`;
    $('#bturn').classList.add('show');
    if (p.human) ctx.showPrompt(`${p.name}: telefonda nişan al, TUT'a basılı tutup salla ve bırak!`);
    else ctx.showPrompt('');
    toAll((q) => ({ t: 'bturn', you: q === p, name: p.name, frame: e.frame + 1, frames: game.frames, roll: e.roll, fresh: e.fresh, standing: e.standing, pos: q.pos, ang: q.ang }));
  });

  game.on('windup', () => { ctx.showPrompt(''); });

  game.on('release', (e) => {
    sfx.thud();
    const el = $('#speed');
    el.innerHTML = `Hız: <span>${e.kmh}</span> km/s${Math.abs(e.spin) > 0.08 ? ` · falso ${e.spin > 0 ? '↶ sola' : '↷ sağa'} %${Math.round(Math.abs(e.spin) * 100)}` : ' · düz'}`;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 3500);
    $('#bturn').classList.remove('show');
    const p = game.players[e.player];
    send(memberOf(p), { t: 'bthrow', kmh: e.kmh, spin: e.spin });
  });

  game.on('gutter', () => { sfx.groan(); });

  game.on('impact', (e) => {
    const now = performance.now();
    pinEnergy = Math.min(3, pinEnergy + e.v * (e.type === 'ballpin' ? 0.5 : 0.15));
    if (e.type === 'ballpin' && e.v > 2.5 && now - lastPinSnd > 60) { sfx.crash(Math.min(1.4, e.v / 6)); lastPinSnd = now; return; }
    if (now - lastPinSnd > 25) { sfx.pin(Math.min(1, e.v / 4)); lastPinSnd = now; }
  });

  game.on('result', (e) => {
    const p = game.players[e.player];
    renderSheet(game);
    renderPins(e.standing, true);
    const big = e.call;
    let small = '';
    if (e.kind === 'split') small = `Kalan: ${e.standing.join('-')}`;
    else if (e.kind === 'count' && e.standing.length) small = `Kalan: ${e.standing.join('-')}`;
    ctx.showCall(big, small, 2000);
    if (e.kind === 'strike') { sfx.cheer(1.8); sfx.fanfare(); }
    else if (e.kind === 'spare') sfx.cheer(1.2);
    else if (e.knocked >= 7) sfx.cheer(0.5);
    send(memberOf(p), { t: 'bres', kind: e.kind, call: e.call, knocked: e.knocked, standing: e.standing, score: e.score });
  });

  game.on('over', (e) => {
    sfx.fanfare(); sfx.cheer(2);
    ctx.showPrompt('');
    renderSheet(game);
    const winner = e.ranking[0];
    for (const p of game.players) send(memberOf(p), { t: 'over', won: p.idx === winner.idx, winner: winner.name, score: p.card.score });
    showOver(game, e, ctx);
  });

  // Yuvarlanma sesi
  const tick = () => {
    if (ctx.alive && !ctx.alive()) { sfx.rumble(0); return; }
    const b = game.ballState();
    const v = b && (game.phase === 'roll' || game.phase === 'deck') ? Math.hypot(b.vx || 0, b.vz || 0) : 0;
    sfx.rumble(b && b.y > 0.0 && b.y < 0.2 ? Math.min(0.7, v / 12) : 0);
    pinEnergy *= 0.9;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  $('#bowlHud').classList.remove('hidden');
  renderSheet(game);
  renderPins(PIN_SPOTS.map((s) => s.n), false);
}

/** Telefon mesajları */
export function bowlingMessage(game, playerIdx, msg) {
  switch (msg.t) {
    case 'aim': game.aim(playerIdx, { pos: +msg.pos, ang: +msg.ang }); break;
    case 'hold': game.hold(playerIdx, !!msg.on); break;
    case 'arm': game.armAngle(playerIdx, +msg.a || 0); break;
    case 'bcancel': game.cancel(playerIdx); break;
    case 'throw': return game.throwBall(playerIdx, { power: +msg.power || 0, spin: +msg.spin || 0, dir: +msg.dir || 0 });
  }
  return null;
}

function renderSheet(game) {
  const n = game.frames;
  const head = `<tr><th></th>${Array.from({ length: n }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>Toplam</th></tr>`;
  const rows = game.players.map((p) => {
    const marks = p.card.marks();
    const tot = p.card.totals();
    const cells = marks.map((m, i) => {
      const last = i === n - 1;
      const slots = last ? 3 : 2;
      const boxes = [];
      for (let k = 0; k < slots; k++) {
        let v = m[k] ?? '';
        if (!last && m[0] === 'X') v = k === 1 ? 'X' : '';
        boxes.push(`<span class="${v === 'X' || v === '/' ? 'mk' : ''}">${v}</span>`);
      }
      const isCur = p === game.current && p.card.frame === i && game.phase !== 'over';
      return `<td class="${isCur ? 'cur' : ''}"><div class="rolls">${boxes.join('')}</div><div class="tot">${tot[i] ?? ''}</div></td>`;
    }).join('');
    return `<tr class="${p === game.current && game.phase !== 'over' ? 'me' : ''}"><td class="nm"><i style="background:${p.color}"></i>${esc(p.name)}</td>${cells}<td class="sum">${p.card.score}</td></tr>`;
  }).join('');
  $('#sheet').innerHTML = `<table>${head}${rows}</table>`;
}

function renderPins(standing, show) {
  const el = $('#pinmap');
  // atıcının bakışıyla: arka sıra (7-10) üstte
  const rows = [[7, 8, 9, 10], [4, 5, 6], [2, 3], [1]];
  el.innerHTML = rows.map((r) => `<div>${r.map((n) => `<i class="${standing.includes(n) ? 'up' : ''}"></i>`).join('')}</div>`).join('');
  el.classList.toggle('show', show);
}

function showOver(game, e, ctx) {
  const ov = $('#overlay');
  const medal = ['🥇', '🥈', '🥉', '4.'];
  ov.innerHTML = `<div class="card panel">
    <div class="trophy">🎳</div>
    <h2>${esc(e.ranking[0].name)} kazandı!</h2>
    <div class="podium">${e.ranking.map((r, i) => `<div class="pod"><b>${medal[i]}</b> ${esc(r.name)} <span>${r.score}</span><small>${r.stats.strikes} strike · ${r.stats.spares} spare · en hızlı ${r.stats.bestSpeed} km/s</small></div>`).join('')}</div>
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
