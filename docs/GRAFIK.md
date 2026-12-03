# Grafik, animasyon ve arayüz tasarımı

Bu belge **Grafik / Animasyon / Tasarım** hattının temelidir.

## İlkeler

- **Özgün görünüm.** Wii Sports'un *hissi*: sevimli, temiz, parlak, okunaklı. Ama Nintendo karakterleri (Mii), logolar, ses ve müzik kopyalanmaz.
- **Kodla üretim.** Harici model, doku ya da ses dosyası yok. Geometri, kanvas dokuları, shader'lar ve WebAudio kodla üretilir. Dosya eklemek gerekirse küçük tut ve depoya koy; CDN kullanma.
- **Ana hedef cihaz iPad Safari** (60 fps hedefi). Telefonlar sadece arayüz gösterir, 3D yok.
- **Renderer sadece okur.** Oyun durumu (`game.*`) ve olayları (`game.on(...)`) okunur. Fizik, zamanlama ve skor kodu bu hatta değişmez. Yeni bir bilgi gerekiyorsa game'e salt-okunur olay ya da alan eklenir ve belgelenir.
- Her değişiklikten sonra ekran görüntüsü alıp **bak**: hem iPad yatay (1180×820) hem dikey (820×1180), telefon için 390×780.

## Ortak üç.js kurulumu (her `render.js`)

- `WebGLRenderer`, `setPixelRatio(min(dpr, 2))`, PCFSoftShadowMap, ACESFilmic ton eşleme (pozlama 1.05–1.1).
- **Uyarlanabilir kalite:** fps < ~38–40 olunca kalite düşer. Önce piksel oranı 1.25'e iner; sonra gölgeler, yansıma ve piksel oranı 1 kapatılır. `quality` alanında tutulur.
- `resize()` dikey ve yatay ekranda kamerayı ve görüş açısını ayarlar. Tenis: fov 62 dikey / 46 / 40 geniş ekran.
- `dispose()` lobiye dönüşte her şeyi temizler. Sprite'ların ortak geometrisini dispose etme (eski bir hata).

## Karakterler: `js/games/tennis/characters.js`

- `createCharacter({name, color, hand, seed})` → `{root, body, hips, torso, legs, arms, headG, ring, tag, racket}`.
  - Basit yuvarlak hatlı, sevimli insan.
  - Renk oyuncu renginden gelir, `seed` saç ve ten çeşitliliği verir.
- `animateCharacter(c, p, time)`: koşu, bekleme, tenis vuruşları (fh/bh/serve; smaç serve animasyonunu kullanır).
- Bowling ve golf aynı karakteri kullanır. Golf raketi gizler ve sopa ekler; poz `poseGolfer` ile sallama düzlemine göre ayarlanır.
- **Karakterde değişiklik üç oyunu da etkiler.** Üçünün de ekran görüntüsünü al.

## Oyun sahneleri

**Tenis** (`js/games/tennis/render.js`):
- Kort zeminleri: sert (mavi), çim, toprak.
- Kort çevresi: yan ve arka tribünler, instanced seyirci, hakem sandalyesi.
- Top: parlama sprite'ı ve iz (Points + shader, 22 nokta, oyun zamanına göre örneklenir).
- Göstergeler: topun düşeceği yerde halka (`predict` olayı), insan oyuncunun etrafında yeşil hale.
- Efektler: "SMAÇ!" / "MÜKEMMEL!" yazıları, toz.
- Kamera arka çizginin arkasında ve yüksek. Karakter ölçeği 1.5.

**Bowling** (`js/games/bowling/render.js`):
- Ahşap pist ve `Reflector` yansıması (kalite 0'da kapanır).
- Oluklar, lobut makinesi maskeleri, tavan, salon.
- Lobutlar fizik gövdelerinden okunur.
- Nişan kamerası ve atıştan sonra topu takip eden kamera.

**Golf** (`js/games/golf/render.js`, en büyük renderer ~1350 satır):
- **Gökyüzü ve ışık:** shader kubbe, bulutlar, PMREM ortam ışığı.
- **Zemin:**
  - Arazi, sınırlar içinde 1.5 m'lik tensör ızgara. Dışarıda seyrek; dağlar sadece görsel.
  - Zemin türü `DataTexture` alanından okunur (fairway, green, kum, su ağırlıkları; 0.5 m/teksel).
  - `onBeforeCompile` ile biçme şeritleri, green damaları, kum kenarı ve putt ızgarası.
- **Su:** alan maskeli düzlemler.
- **Ağaçlar:** instanced, temaya göre türler (meşe, söğüt, çam, karlı çam, palmiye).
- **Saha ögeleri:** tee kutusu, delik, rüzgârda dalgalanan bayrak, saha dışı kazıkları.
- **Nişan ve iniş göstergeleri:**
  - Greende eğim okları (instanced, animasyonlu).
  - Yere izdüşümlü kesikli nişan çizgisi ve iniş halkası.
  - Top izi ve gölgesi, patlama ve konfeti efektleri.
- **Kameralar:** giriş uçuşu, nişan, "Hedefe bak", uçuşta takip, iniş kamerası (ağaçların görüşü kapatmadığı açıyı arar), sonuç, delik, genel görünüm.
- **Golfçü:** `poseGolfer` sallama düzleminde eller ve sopa; `animSwing` modları live / strike / practice / cpu / finish.
  - Canlı mod telefondan gelen güç çubuğu açısını izler.

## HUD ve arayüz (`css/style.css`, `host.html`, `play.html`)

- **Renkler:**
  - koyu lacivert zemin `#0b1220`
  - limon yeşili vurgu `#c6f432` (`--accent`)
  - sarı `#fde047` / `#facc15`
  - kırmızı `#ef4444`
  - kartlar `rgba(11,18,32,.84)`, yuvarlak köşeler 16–26 px
- **Yazı:** kalın sistem fontu (900 ağırlık başlıklar). Türkçe metinler.
- iPad HUD öğeleri `pointer-events: none`. Düğmeler hariç.
- **Telefon pad'leri** (`#pad`, `#bowlPad`, `#golfPad`): büyük dokunma alanları ve titreşim (`vibrate`).
  - TUT alanında `touch-action: none`, `user-select: none`, `-webkit-touch-callout: none`.
- Dar ekran kırılımları 860 ve 640 px. Flex/grid çocuklarında `min-width: 0`.
- ⚠️ `#game #canvas` seçicisini genelleştirme. Eskiden `#game canvas` golf mini haritasını da tam ekran yapmıştı.

## Ses: `js/core/audio.js`

- WebAudio ile üretilen sesler (`sfx.*`): raket vuruşu, düdük, kalabalık, bowling top yuvarlanması, lobut çarpması, golf sopası (sopa türüne göre), "swish", iniş, kum, yaprak, su, delik, delik kenarı, ağaç.
- iOS'ta ses ancak kullanıcı dokunuşundan sonra açılır (`unlockAudio()`).

## Görsel test

- Ayrıntı: `docs/TEST.md`.
- Swiftshader yavaş olduğu için betikler oyunu oyun zamanına göre sürer. Ekran görüntülerini `Read` ile aç ve gerçekten bak.
- WebGL uyarılarını da topla. "NaN" geometri uyarısı bir hatadır; golf bayrağındaki NaN böyle bulundu.
- Uzun e2e koşularını arka planda çalıştır ve tamamlanma bildirimini bekle.

## Fikir listesi (grafik hattı)

`docs/YOL_HARITASI.md` → "Grafik" bölümüne bak.
