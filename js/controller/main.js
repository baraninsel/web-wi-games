import { createClient } from '../net/transport.js';
import { SwingDetector, requestMotionPermission } from './swing.js';
import { BowlSwing } from './bowl.js';
import { unlockAudio, sfx } from '../core/audio.js';
import { COLORS } from '../games/tennis/constants.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('salla.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('salla.' + k, JSON.stringify(v)); } catch (e) { /* yok say */ } },
};

// Sekmeye özel kimlik: sayfa yenilenince aynı oyuncu olarak geri döner
const cid = (() => {
  try {
    let id = sessionStorage.getItem('salla.cid');
    if (!id) { id = 'p' + Math.random().toString(36).slice(2, 11); sessionStorage.setItem('salla.cid', id); }
    return id;
  } catch (e) { return 'p' + Math.random().toString(36).slice(2, 11); }
})();
let color = store.get('color', COLORS[(Math.random() * COLORS.length) | 0].hex);
let hand = store.get('hand', 'R');
let client = null;
let me = { name: '', color };
let phase = 'connecting';
let lob = false;
let sport = 'tennis';
let myTurn = false;
let cueTimer = null;

const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* yok say */ } };

/* ------------------------------------------------------------ katıl formu */

const params = new URLSearchParams(location.search);
$('#code').value = params.get('room') || store.get('room', '');
$('#name').value = store.get('name', '');

function renderColors() {
  $('#colors').innerHTML = COLORS.map((c) => `<button type="button" data-hex="${c.hex}" aria-label="${c.name}" class="${c.hex === color ? 'on' : ''}" style="background:${c.hex}"></button>`).join('');
}
renderColors();
$('#colors').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  color = b.dataset.hex;
  renderColors();
});
const handSeg = $('#handSeg');
handSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === hand));
handSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  hand = b.dataset.v;
  handSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
});

// Yazı yazılan sayfada telefonu sallamak iPhone'da "Geri Al" penceresini açar.
// Bu yüzden form gönderilince yazı alanı olmayan temiz bir sayfaya geçilir.
function carryParams(extra) {
  const u = new URL('play.html', location.href);
  for (const k of ['local', 'mqtt', 'nop2p', 'norelay']) if (params.has(k)) u.searchParams.set(k, params.get(k));
  for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
  return u.toString();
}

$('#joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#code').value.trim();
  const name = $('#name').value.trim();
  if (!/^\d{4}$/.test(code) || !name) return;
  store.set('room', code); store.set('name', name); store.set('color', color); store.set('hand', hand);
  document.activeElement && document.activeElement.blur();
  location.replace(carryParams({ room: code, go: '1' }));
});

const savedName = store.get('name', '');
if (params.get('go') && params.get('room') && savedName) {
  const code = params.get('room');
  $('#joinView').remove(); // yazı alanları belgeden tamamen kalksın
  $('#readyView').classList.remove('hidden');
  $('#readyName').textContent = savedName;
  $('#readyRoom').textContent = `Oda ${code}`;
  $('#readyAv').style.background = color;
  $('#readyAv').textContent = (savedName[0] || '?').toUpperCase();
  $('#editLink').href = carryParams({ room: code });
  $('#readyBtn').addEventListener('click', async () => {
    unlockAudio();
    // iOS: izin isteği doğrudan kullanıcı dokunuşunda yapılmalı
    const granted = await requestMotionPermission();
    me.name = savedName;
    $('#readyView').classList.add('hidden');
    start(code, granted);
  });
}

/* --------------------------------------------------------------- kumanda */

const detector = new SwingDetector({
  onSwing(s) {
    if (!client || sport !== 'tennis') return;
    const msg = { t: 'swing', power: +s.power.toFixed(3), spin: s.spin, lob };
    client.send(msg);
    const pw = Math.round(s.power * 100);
    const spinTxt = lob ? 'Lop' : { top: 'Topspin', slice: 'Slice', flat: 'Düz' }[s.spin];
    $('#lastSwing').textContent = `${spinTxt} · %${pw}`;
  },
  onLevel(v) {
    if (!$('#settings').classList.contains('hidden')) $('#meter').style.width = (v * 100).toFixed(0) + '%';
  },
});
const sens = store.get('sens', 0.5);
$('#sens').value = sens;
detector.setSensitivity(sens);
$('#sens').addEventListener('input', (e) => { detector.setSensitivity(+e.target.value); bowl.setSensitivity(+e.target.value); store.set('sens', +e.target.value); });

function start(code, granted) {
  $('#joinView')?.classList.add('hidden');
  $('#padView').classList.remove('hidden');
  $('#meName').textContent = me.name;
  paintMe();
  setPad('Bağlanıyor…', `Oda ${code}`);
  if (granted) { detector.enable(); bowl.enable(); }
  else $('#lastSwing').textContent = 'Hareket izni yok — sayfayı yenileyip izin ver';

  setTimeout(() => {
    if (detector.samples === 0 && granted) {
      $('#lastSwing').textContent = 'Sensör verisi yok';
    }
  }, 2500);

  keepAwake();
  let everConnected = false;
  client = createClient(code, {
    onOpen(kind) {
      linkKind = kind;
      everConnected = true;
      $('#meNet').textContent = `Bağlandı · ${linkLabel()}`;
      client.send({ t: 'hello', cid, name: me.name, color, hand });
    },
    onStage(text) {
      if (!client || !client.connected) { $('#meNet').textContent = text; }
    },
    onMessage: onMsg,
    onClose() { $('#meNet').textContent = 'Bağlantı koptu — yeniden bağlanıyor…'; },
    onError(e) {
      if (client && client.connected) return;
      if (e.type === 'no-room') setPad('Oda bulunamadı', `Kod ${code} doğru mu? iPad'deki oyun sayfası açık olmalı. Tekrar deneniyor…`);
    },
  });
  setTimeout(() => {
    if (!everConnected) setPad('Hâlâ bağlanılamadı', `iPad'de oyun sayfası açık ve oda kodu ${code} mu? Telefonun internete bağlı olduğundan emin ol. Denemeye devam ediyorum…`);
  }, 15000);
}

let linkKind = null;
function linkLabel() {
  return { p2p: 'doğrudan', relay: 'sunucu üzerinden', local: 'yerel' }[linkKind] || '';
}

function paintMe() {
  $('#meAv').style.background = me.color;
  $('#meAv').textContent = (me.name[0] || '?').toUpperCase();
}

function setPad(big, sub = '', cls = null) {
  $('#padBig').textContent = big;
  $('#padSub').textContent = sub;
  const pad = $('#pad');
  pad.classList.toggle('cue', cls === 'cue');
  pad.classList.toggle('serve', cls === 'serve');
}

function flash(kind) {
  const pad = $('#pad');
  pad.classList.remove('flash-hit', 'flash-miss');
  void pad.offsetWidth;
  pad.classList.add(kind === 'hit' ? 'flash-hit' : 'flash-miss');
}

function showButtons() {
  $('#startBtn').classList.toggle('hidden', phase !== 'lobby');
  $('#rematchBtn').classList.toggle('hidden', phase !== 'over');
}

function onMsg(msg) {
  switch (msg.t) {
    case 'ping':
      client.send({ t: 'pong', t0: msg.t0 });
      if (msg.rtt) $('#meNet').textContent = `Bağlı (${linkLabel()}) · gecikme ~${Math.round(msg.rtt / 2)} ms`;
      break;
    case 'welcome':
      me.name = msg.name; me.color = msg.color; color = msg.color;
      store.set('color', color);
      paintMe();
      break;
    case 'phase':
      phase = msg.phase;
      if (msg.sport) sport = msg.sport;
      setSportView(phase === 'game' && sport === 'bowling');
      if (phase === 'lobby') setPad('Lobidesin ✅', sport === 'bowling' ? 'Herkes katılınca oyunu başlat. Telefonu top gibi kavra.' : 'Herkes katılınca iPad\'den ya da buradan maçı başlat. Telefonu raket sapı gibi tut.');
      else if (phase === 'game') setPad('Maç başlıyor!', 'Hazır ol…');
      else if (phase === 'spectate') setPad('İzleyicisin', 'Bu maçta yer yok, sonraki maçı bekle.');
      showButtons();
      break;
    case 'lobby': {
      if (msg.sport) sport = msg.sport;
      if (msg.sport === 'bowling') {
        $('#padSub').textContent = `🎳 Bowling · ${msg.players.length} oyuncu: ${msg.players.map((p) => p.name).join(', ')}. iPad'den ya da buradan oyunu başlat.`;
        break;
      }
      const mates = msg.players.filter((p) => p.team === msg.team).map((p) => p.name).join(' & ');
      $('#padSub').textContent = `${msg.mode === '2v2' ? 'Çiftler' : 'Tekler'} · Takım ${msg.team === 0 ? 'A' : 'B'}: ${mates}. iPad'den ya da buradan maçı başlat.`;
      break;
    }
    case 'serve':
      clearCue();
      if (msg.you) {
        setPad(msg.second ? '2. servis!' : 'Servis sende!', 'Bir kez salla: top havaya atılır. Top tepedeyken tekrar salla!', 'serve');
        vibrate(40);
      } else {
        setPad('Hazır ol', `Servisi ${msg.server} atıyor`);
      }
      break;
    case 'cue':
      if (msg.on) {
        setPad('VUR!', msg.side === 'bh' ? 'Top geliyor · backhand' : 'Top geliyor · forehand', 'cue');
        vibrate(15);
        clearTimeout(cueTimer);
        cueTimer = setTimeout(clearCue, Math.max(600, (msg.eta || 1) * 1000 + 400));
      } else {
        clearCue();
      }
      break;
    case 'result':
      if (msg.r === 'hit') {
        flash('hit');
        vibrate(msg.kmh > 140 ? 60 : 35);
        sfx.hit(0.7);
        clearCue();
        setPad(msg.q > 0.8 ? 'Mükemmel!' : msg.q > 0.5 ? 'Güzel vuruş' : 'Vurdun', msg.kmh ? `${msg.kmh} km/s` : '');
      } else {
        flash('miss');
        const t = { early: 'Erken!', late: 'Geç!', miss: 'Iska!' }[msg.r] || 'Iska!';
        $('#lastSwing').textContent = t;
      }
      break;
    case 'timing': {
      const ms = msg.ms;
      const t = Math.abs(ms) <= 25 ? 'tam zamanında' : `${Math.abs(ms)} ms ${ms < 0 ? 'erken' : 'geç'}`;
      $('#lastSwing').textContent = `${msg.q > 0.85 ? 'Mükemmel' : msg.q > 0.5 ? 'İyi' : 'Zayıf'} · ${t}`;
      break;
    }
    case 'point':
      clearCue();
      setPad(msg.won ? 'Sayı senin! 🎉' : 'Sayı rakibin', `${msg.text} ${msg.call}`);
      vibrate(msg.won ? [30, 60, 30] : 120);
      break;
    case 'bturn': onBowlTurn(msg); break;
    case 'bthrow':
      $('#bSub').textContent = `${msg.kmh} km/s · ${Math.abs(msg.spin) > 0.08 ? (msg.spin > 0 ? 'sola falso ↶' : 'sağa falso ↷') : 'düz'}`;
      break;
    case 'bres':
      $('#bBig').textContent = msg.kind === 'count' ? `${msg.knocked} lobut` : msg.call;
      $('#bSub').textContent = `Skorun: ${msg.score}`;
      if (msg.kind === 'strike') vibrate([40, 60, 40, 60, 120]);
      else if (msg.kind === 'spare') vibrate([40, 60, 80]);
      break;
    case 'over':
      phase = 'over';
      setSportView(false);
      clearCue();
      setPad(msg.won ? 'KAZANDIN! 🏆' : 'Maç bitti', msg.won ? 'Harika maçtı!' : `${msg.winner} kazandı. Rövanş?`);
      vibrate(msg.won ? [50, 80, 50, 80, 120] : 200);
      showButtons();
      break;
  }
}

/* ---------------------------------------------------------- bowling */

const bowl = new BowlSwing({
  onArm(a) { if (client && myTurn) client.send({ t: 'arm', a }); },
  onThrow(r) {
    if (!client || !myTurn) return;
    myTurn = false;
    client.send({ t: 'throw', power: r.power, spin: r.spin, dir: r.dir });
    setHoldEnabled(false);
    $('#bBig').textContent = 'Atıldı! 🎳';
    $('#bSub').textContent = `Güç %${Math.round(r.power * 100)}`;
    const pc = (v) => `%${Math.round(Math.abs(v) * 100)}`;
    const side = (v) => (v > 0 ? 'sola ↶' : 'sağa ↷');
    let txt = Math.abs(r.spin) < 0.05 ? 'Falso yok (düz)' : `Falso ${side(r.spin)} ${pc(r.spin)}`;
    if (r.parts) {
      const bits = [];
      if (Math.abs(r.parts.wrist) >= 0.05) bits.push(`bilek ${side(r.parts.wrist)} ${pc(r.parts.wrist)}`);
      if (Math.abs(r.parts.pull) >= 0.05) bits.push(`çekiş ${side(r.parts.pull)} ${pc(r.parts.pull)}`);
      if (bits.length) txt += ` · ${bits.join(', ')}`;
    }
    $('#bDbg').textContent = txt;
    $('#lastSwing').textContent = r.raw ? `ω ${r.raw.ws} · bilek ${r.raw.wr} · yan ${r.raw.wl} · σ${r.raw.sg} · m${r.raw.map}` : '';
    vibrate(30);
  },
  onFail(why) {
    if (!client) return;
    client.send({ t: 'bcancel' });
    $('#bBig').textContent = 'Tekrar dene';
    $('#bSub').textContent = { slow: 'Atış algılanmadı: kolunu daha hızlı salla.', backswing: 'Geriye sallarken bıraktın. İleri sallarken bırak.', nodata: 'Hareket sensörü verisi yok. Sayfayı yenileyip izin ver.' }[why] || '';
    vibrate(120);
  },
});
bowl.setSensitivity(sens);
const paintFlip = () => { $('#flipBtn').textContent = `Bowling falso yönü: ${bowl.flip ? 'TERS' : 'normal'}`; };
paintFlip();
$('#flipBtn').addEventListener('click', () => { bowl.setFlip(!bowl.flip); paintFlip(); });

function setSportView(bowling) {
  $('#bowlPad').classList.toggle('hidden', !bowling);
  $('#pad').classList.toggle('hidden', bowling);
  document.querySelector('.ctl-bottom').classList.toggle('hidden', bowling);
}

const aimState = { pos: 0, ang: 0 };
function setHoldEnabled(on) { $('#holdZone').classList.toggle('off', !on); $('#aimBox').style.opacity = on ? 1 : 0.4; }

function onBowlTurn(msg) {
  setSportView(true);
  myTurn = !!msg.you;
  const roll = msg.fresh ? 'ilk atış' : 'yedek atış';
  if (myTurn) {
    $('#bDbg').textContent = '';
    $('#bBig').textContent = 'Sıra sende! 🎳';
    $('#bSub').textContent = `${msg.frame}/${msg.frames}. frame · ${roll}`;
    aimState.pos = msg.pos || 0; aimState.ang = msg.ang || 0;
    paintSlider('#posSl', aimState.pos); paintSlider('#angSl', aimState.ang);
    vibrate([30, 40, 30]);
  } else {
    $('#bBig').textContent = `Sıra ${msg.name}'de`;
    $('#bSub').textContent = `${msg.frame}/${msg.frames}. frame · ${roll}`;
  }
  setHoldEnabled(myTurn);
}

function paintSlider(sel, v) {
  $(sel + ' .knob').style.left = `${8 + (v + 1) / 2 * 84}%`;
}

let aimSentAt = 0, aimTimer = null;
function sendAim() {
  const now = performance.now();
  clearTimeout(aimTimer);
  if (now - aimSentAt < 50) { aimTimer = setTimeout(sendAim, 50); return; }
  aimSentAt = now;
  client && client.send({ t: 'aim', pos: +aimState.pos.toFixed(3), ang: +aimState.ang.toFixed(3) });
}

for (const [sel, key] of [['#posSl', 'pos'], ['#angSl', 'ang']]) {
  const el = $(sel);
  const set = (e) => {
    const r = el.getBoundingClientRect();
    const v = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.08) / 0.84 * 2 - 1));
    aimState[key] = Math.abs(v) < 0.05 ? 0 : v;
    paintSlider(sel, aimState[key]);
    sendAim();
  };
  el.addEventListener('pointerdown', (e) => { if (!myTurn) return; e.preventDefault(); el.setPointerCapture(e.pointerId); set(e); el._drag = true; });
  el.addEventListener('pointermove', (e) => { if (el._drag) set(e); });
  el.addEventListener('pointerup', () => { el._drag = false; });
  el.addEventListener('pointercancel', () => { el._drag = false; });
}
paintSlider('#posSl', 0); paintSlider('#angSl', 0);

const hz = $('#holdZone');
let holding = false;
hz.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!myTurn || holding) return;
  try { hz.setPointerCapture(e.pointerId); } catch (err) { /* yok say */ }
  holding = true;
  hz.classList.add('on');
  bowl.start();
  client && client.send({ t: 'hold', on: true });
  vibrate(15);
});
const holdEnd = () => {
  if (!holding) return;
  holding = false;
  hz.classList.remove('on');
  client && client.send({ t: 'hold', on: false });
  bowl.release();
};
hz.addEventListener('pointerup', holdEnd);
hz.addEventListener('pointercancel', holdEnd);
hz.addEventListener('contextmenu', (e) => e.preventDefault());

function clearCue() {
  clearTimeout(cueTimer);
  $('#pad').classList.remove('cue');
}

/* ------------------------------------------------------------- düğmeler */

$('#startBtn').addEventListener('click', () => client && client.send({ t: 'start' }));
$('#rematchBtn').addEventListener('click', () => { phase = 'game'; showButtons(); client && client.send({ t: 'rematch' }); });
$('#settingsBtn').addEventListener('click', () => $('#settings').classList.toggle('hidden'));
$('#testSwing').addEventListener('click', () => { if (sport === 'bowling') { if (myTurn) bowl.fake(0.65, 0.45, 0); } else detector.fake(0.7, 'top'); });
$('#leaveBtn').addEventListener('click', () => { client && client.close(); location.href = 'play.html'; });

const lobBtn = $('#lobBtn');
const lobOn = (e) => { e.preventDefault(); lob = true; lobBtn.classList.add('on'); };
const lobOff = () => { lob = false; lobBtn.classList.remove('on'); };
lobBtn.addEventListener('pointerdown', lobOn);
lobBtn.addEventListener('pointerup', lobOff);
lobBtn.addEventListener('pointercancel', lobOff);
lobBtn.addEventListener('pointerleave', lobOff);

/* --------------------------------------------------- ekran açık kalsın */
let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* desteklenmiyor */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && client) keepAwake(); });

