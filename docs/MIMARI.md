# Mimari

## Dosya haritası

```
index.html              giriş sayfası (Ekranı başlat / Telefonla katıl)
host.html               iPad ekranı: lobi + oyun tuvali + HUD'lar (#bowlHud, #golfHud)
play.html               telefon kumandası: katıl formu, hazır ekranı, #pad (tenis), #bowlPad, #golfPad
css/style.css           tüm stiller (lobi, HUD'lar, telefon pad'leri)
manifest.webmanifest, icon*.png/svg   PWA simgeleri

js/net/transport.js     ağ katmanı (PeerJS P2P + MQTT aktarma + yerel test)
js/core/audio.js        WebAudio ile kodla üretilen sesler (sfx.*), unlockAudio()

js/host/main.js         iPad: oda, lobi, oyuncu listesi, mesaj yönlendirme, tenis maçı bağlama (wireGame), ana döngü
js/host/bowling.js      iPad: bowling HUD, skor kartı, telefona bowling mesajları
js/host/golf.js         iPad: golf HUD (bilgi, rüzgâr, güç çubuğu, sopa, mini harita, skor kartı), telefona golf mesajları

js/controller/main.js   telefon: katılma, bağlantı, tüm pad'lerin arayüz mantığı, mesaj işleme
js/controller/swing.js  tenis sallama algılayıcı (SwingDetector, requestMotionPermission)
js/controller/bowl.js   bowling atış analizi (BowlSwing)
js/controller/motion.js ortak sensör kalibrasyonu (MotionCal: jiroskop eksen eşlemesi + ivme işareti) ve vektör/kuaterniyon matematiği
js/controller/golfswing.js golf sallama analizi (GolfSwing)

js/games/tennis/        constants, ball (top fiziği + predict), scoring, game (TennisGame), characters (ortak karakter modeli!), render
js/games/bowling/       constants, lane (pist fiziği), deck (lobut çarpışması, cannon-es), scoring, game, render
js/games/golf/          rng, constants (sopalar, zeminler, temalar), course (saha üretimi), physics (top uçuşu/yuvarlanma), game, render

tests/*.test.mjs        node --test birim ve simülasyon testleri
.github/workflows/pages.yml  main'e push → npm test → GitHub Pages yayını
```

`js/games/tennis/characters.js` içindeki `createCharacter` / `animateCharacter` bütün oyunlarda kullanılır (bowling ve golf oyuncuları). Değiştirirken üç oyunu da kontrol et.

## Katmanlar ve sorumluluklar

```
telefon (play.html)                           iPad (host.html)
┌───────────────────────────┐   mesaj   ┌──────────────────────────────────────┐
│ controller/main.js (UI)   │ ───────▶ │ host/main.js (lobi, yönlendirme)      │
│ swing / bowl / golfswing  │ ◀─────── │ host/<oyun>.js (HUD, telefon mesajı)  │
│ motion.js (kalibrasyon)   │          │ games/<oyun>/game.js (kurallar, durum)│
└───────────────────────────┘          │ games/<oyun>/render.js (sadece çizer) │
                                       └──────────────────────────────────────┘
```

- **game.js** saf mantıktır. DOM ya da three.js kullanmaz, node testlerinde çalışır.
  - Olay yayınlar: `game.on('turn', fn)`.
  - Dışarıdan `update(dt)` ile ilerletilir.
- **render.js** game durumunu okur ve olayları dinler, durumu değiştirmez.
- **host/<oyun>.js** game olaylarını HUD'a ve telefon mesajlarına çevirir. Telefondan gelen mesajları game metotlarına yönlendirir (`golfMessage`, `bowlingMessage`).
- Telefon tarafı ağır analizi yapar, iPad'e sonuç gönderir.

## Ağ (js/net/transport.js)

- `createHost(code, {onOpen, onStatus, onJoin, onMessage, onLeave, onError})` döner: `{send(connId,msg), kind(id), close}`.
- `createClient(code, {onOpen(kind), onStage, onMessage, onClose, onError})`.
- **P2P:** PeerJS id `sallaspor-v1-<oda kodu>`. ICE açılmazsa 9 sn'de zaman aşımı ve yeniden deneme.
- **Aktarma:** MQTT WSS broker'ları EMQX, HiveMQ ve Mosquitto.
  - Konular: `sallaspor/v1/<kod>/h` (host'a) ve `sallaspor/v1/<kod>/c/<cid>` (telefona).
  - 7 sn ses gelmeyen istemci gitti sayılır. Uyanma ya da sıfırlamada yeniden `hello` gönderilir (needHello).
- P2P sonradan açılırsa ona geçilir. Host'ta bağlantı kimliği ön ekleri: `p:` (P2P), `r<n>:` (aktarma).
- URL parametreleri: `?local=1` (BroadcastChannel, aynı tarayıcı), `?mqtt=url1,url2`, `?nop2p=1`, `?norelay=1`, `?room=1234`.
- **Kimlik:** Telefonun `cid`'i sekmeye özel tutulur (sessionStorage). İsim, renk ve el localStorage'da. Oda kodu host'ta sessionStorage'da.
- **Gecikme ölçümü:** Host her saniye `ping` gönderir, telefon `pong` döner. Bir yönlü gecikme `age = min(0.35, rtt/2000)` olarak tahmin edilir.

## Mesaj protokolü (`{t: '...'}`)

**Ortak:**
- Telefon → host: `hello{cid,name,color,hand}`, `pong`, `start`, `rematch`.
- Host → telefon: `welcome`, `ping`, `lobby`, `phase{phase:'lobby'|'game'|'spectate', sport}`, `over`.

| Oyun | Telefon → iPad | iPad → telefon |
|---|---|---|
| Tenis | `swing{power,spin,lob,age}` | `serve`, `cue`, `result`, `timing`, `point`, `over` |
| Bowling | `aim{pos,ang}`, `hold`, `arm{a}`, `bcancel`, `throw{power,spin,dir}` | `bturn`, `bthrow`, `bres`, `over` |
| Golf | `gclub{club}`, `gaim{aim}`, `gview{on}`, `gmeter{a,f,hold,done}`, `gpractice{power}`, `gswing{power,face,path}`, `gnext` | `ghole`, `gturn{you,club,clubs,range,dist,lie,wind,...}`, `gclub`, `gshot`, `gres`, `gcard`, `over` |

Yeni mesaj eklerken `js/host/main.js` içindeki `handleMsg` yönlendirmesine ekle. Oyuna özgü mesajlar `case 'gclub': case ...:` gibi gruplanmış.

## Lobi ve oyun başlatma (host/main.js)

- `state` (global, `window.__salla` olarak da erişilebilir; testlerde kullanılır): `sport`, `mode`, `members` (cid → üye), oyun seçenekleri, `game`, `renderer`.
- Lobide spor çipleri (`#sportSeg`) var. `[data-sport]` özniteliği olan satırlar `applySport()` ile gösterilip gizlenir.
- Seçenekler `seg(id, key)` ile `state[key]`'e bağlanır.
- `startMatch()` spora göre `startBowling()`, `startGolf()` ya da tenisi başlatır. Her biri:
  1. `prepCanvas()` çağırır.
  2. `create<Oyun>(canvas, opts)` ile `{game, renderer}` oluşturur.
  3. `wire<Oyun>(game, ctx)` ile bağlar. ctx: `{send, memberOf, showCall, showPrompt, alive, rematch, backToLobby}`.
  4. Telefonlara `phase` gönderir.
- Ana döngü `frame(now)`: `game.update(dt)` ve `renderer.render(dt)`. dt üst sınırı 0.1.
- Oyuncu bağlantısı koparsa: tenis yerine CPU koyar (`setPlayerHuman`). Tekrar bağlanınca `sendGameStateTo` ile durumu yeniden gönderir.

## Yeni oyun ekleme kontrol listesi

1. `js/games/<oyun>/`: `constants.js`, `game.js` (saf mantık, olaylar), `render.js` (three.js), gerekirse fizik dosyaları.
2. `js/host/<oyun>.js`: `create<Oyun>`, `wire<Oyun>`, `<oyun>Message`, HUD.
3. `js/host/main.js`:
   - lobi seçenekleri (`state`, `seg`)
   - `start<Oyun>()`, `startMatch` dalı
   - `handleMsg` yönlendirmesi
   - `roster`/`renderLobby` kuralları
   - `setPlayerHuman`, `sendGameStateTo`, `backToLobby` (HUD gizle), sessionStorage'daki spor listesi
4. `host.html`: spor çipi, `data-sport` seçenek satırları, nasıl oynanır kartı, HUD kapsayıcısı.
5. `play.html` + `js/controller/main.js`: pad görünümü (`setSportView`) ve mesaj işleyiciler. Gerekirse `js/controller/<oyun>.js` analiz sınıfı; ortak kalibrasyon için `motion.js` kullan.
6. `index.html` çipi, `README.md`, `docs/oyunlar/<oyun>.md`, `docs/MIMARI.md` mesaj tablosu.
7. Testler: `tests/<oyun>.test.mjs` (kurallar ve fizik) ve sentetik hareket testi `tests/<oyun>swing.test.mjs`.
8. Playwright ile host ve telefon uçtan uca dene, ekran görüntülerine bak.
