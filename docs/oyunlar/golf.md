# ⛳ Golf

## Oynanış

- 1–4 oyuncu, isteğe bağlı CPU "Robo Can" (Kolay / Orta / Zor). Stroke play, 3 ya da 9 delik.
- **Sahalar:** 6 tema × 9 delik = 54 delik. Tohumdan üretilir, her açılışta aynıdır.
  - Temalar: Çayır Parkı, Göl Kıyısı, Çam Ormanı, Sahil Linkleri, Çöl Vahası, Karlı Tepeler.
  - "🎲 Karışık" seçeneği her oyunda yeni tohumla yeni delikler üretir.
- **Vuruş hassasiyeti** (lobi): Kolay (affedici) / Orta / Gerçekçi.
- **Sıra:** Önce tee'den herkes vurur. Sonra bayrağa en uzak oyuncu oynar.
- **Kurallar:**
  - Su: +1 ceza, top girdiği yerin yakınına bırakılır.
  - Saha dışı: vuruş + mesafe cezası; tee'deysen yeniden tee'den.
  - 10 vuruşta top alınır.
- **Telefon:**
  - Sopa ◀ ▶ ile seçilir; mesafeye göre otomatik önerilir.
  - Yön kaydırıcısı ve ◀ ▶ adım düğmeleri; putter'da daha ince adım.
  - "👁 Hedefe bak", "⏭ Devam" düğmeleri ve TUT alanı.
  - Golf yüz yönü ters çevirme ayarı.
- **iPad HUD:** delik / par / mesafe / zemin bilgisi, rüzgâr, güç çubuğu (beyaz çizgi = önerilen güç), sopa, mini harita, skor kartı, sonuç yazıları (Birdie!, Par, Bogey...).

## Vuruş algoritması

Ayrıntı: `docs/HAREKET.md` → Golf. Kısaca:

- **Normal sopalar:** güç = temas anındaki sallama hızı / ~1150 °/s (hassasiyete göre 900–1400).
- **Putter:** güç = geri çekme / 30° (22°–38°), tempo ±%10. Menzil kademeli: 3, 6, 10, 15, 22, 30, 45 m; deliğe uzaklığın 1.25 katından büyük ilk kademe seçilir.
- **Yüz açısı** çıkış yönünü belirler; **yüz − yol** farkı kıvrılmayı belirler.
- **Hassasiyet seviyesi:**

| Seviye | Ölü bölge | Ölçek |
|---|---|---|
| easy | 6° | 0.35 |
| normal | 3° | 0.6 |
| hard | 1° | 1.0 |

- **%100 üstü** (en fazla 115): fazlanın %60'ı kadar ek mesafe gelir ve yüze rastgele hata eklenir (sadece normal sopalarda).

## Fizik (`js/games/golf/physics.js`)

- **Koordinatlar:** y yukarı. Tee (0,0)'da, delik genelde −z yönünde.
  - Yön açısı: + = sol, 0 = −z. `dirOf(a) = {x: −sin a, z: −cos a}`, `headingOf(x,z) = atan2(−x, −z)`.
- **Hava:** Sürüklenme `cd = 0.235 + 0.2·S`. Kaldırma `cl = 1.75S − 2.2S²` (S ≤ 0.35). Magnus ω̂×v̂ yönünde. Spin sönümü exp(−dt/24). Rüzgâr yüksekliğe göre artar.
- **Spin:** Backspin ekseni = sağ vektörü × rpm. ω_y > 0 → top sola kıvrılır. Eksen eğimi `(yüz − yol)·2·(0.4 + sopa.curve)`, ±38° ile sınırlı.
- **Zemin:** Sekme impuls modeli ve "saplanma" kaybı. Yuvarlanmada `(5/7)·g_eğim − roll·g`.
- **Zemin değerleri** (`SURF`, roll = yuvarlanma sürtünmesi):

| Zemin | roll |
|---|---|
| Fairway | 0.17 |
| Green | 0.06 |
| Green kenarı | 0.10 |
| Rough | 0.34 |
| Derin rough | 0.6 |
| Kum | 1.4 |

- **Delik:** yarıçap 0.054 m. Yakalama hızı `1.6·√(1−kayma²) + 0.25`; aşılırsa top dudaktan döner.
- **Ağaçlar:** gövdeden seker, yapraklar topu yavaşlatır.
- **Adım** 1/240 sn. Vuruşun tamamı önceden hesaplanır (`simulate`), renderer yolu oynatır.
- **Sopa tablosu** (`constants.js` `CLUBS`, tam vuruş taşıma mesafesi, metre):

| Sopa | Taşıma |
|---|---|
| 1W | 210 |
| 3W | 190 |
| 4I | 168 |
| 5I | 158 |
| 6I | 148 |
| 7I | 138 |
| 8I | 126 |
| 9I | 114 |
| PW | 100 |
| SW | 78 |
| P | — |

  - Çıkış hızı yüklemede ikiye bölme yöntemiyle çözülür (`clubTable`). Güç yüzdesi taşıma mesafesine doğrusal karşılık gelir (`speedFrac`).
  - Ölçüm: driver tee'den ~210 m taşıma ve ~40 m yuvarlanma.
- **Zemin güç çarpanı** (`lie`):
  - rough 0.86, derin rough 0.66, kum 0.7 (kum kaması kumda 0.86)
  - yerden driver ×0.93
- **Putter hızı:** `√(2·0.06·g·d)`; düz greende tam d metre yuvarlanır.
- **Otomatik sopa** (`autoClub`):
  - Uzaklığın %94'ünü taşıyan en kısa sopa seçilir.
  - Tee dışında uzak mesafede en uzun yer sopası 3W'dir. Telefon bunun nedenini yazar.
  - Kumda 70 m altında SW, greende ya da kenarda 22 m altında putter.

## Saha üretimi (`js/games/golf/course.js`)

- `makeHole(tema, delik, tohum)` geçerli olana kadar yeniden dener.
- **Delik yapısı:** Par ve uzunluk; dogleg'li yol çizgisi. Fairway genişliği ve rough bandı temaya göre değişir. Green elips, green kenarı 1.6 m.
- **Engeller:** kumlar, göller, deniz (links), ağaçlar.
- **Yükseklik:** fbm gürültüsü ve koridor yumuşatma.
- **Zemin önceliği:** su > green > green kenarı > kum > tee > fairway > rough > dış bölge > saha dışı.
- **Delik nesnesi:** `par, length, pts, tee, green, pin, trees, bunkers, ponds, wind, bounds`. Fonksiyonlar `surfaceAt, heightAt, normalAt, waterLevelAt, treesNear`.
- Temalar `constants.js` → `THEMES` (renkler, arazi genliği, genişlikler, ağaç türü, su, kum, rüzgâr).

## Oyun (`js/games/golf/game.js`)

- **Fazlar:** `loading → intro → aim → flight → result/holed → … → hole_over → over`.
  - `loading` sırasında renderer sahneyi kurar, oyun bekler.
- **Olaylar:** `hole`, `turn`, `club`, `aim`, `meter`, `practice`, `preview`, `shot`, `cpu_swing`, `fx`, `result`, `hole_over`, `over`.
- **CPU:** Aday vuruşları simüle ederek arar (kare başına 10 ms bütçeli generator), seviyesine göre gürültü ekler.
- **Testlerde gerçekçi skor:** 9 delikte +1 / +7.

## Geçmiş

- **2026-12-03:** İlk sürüm. Kullanıcı isteği: "raket (sopa) değişimi, Wii'deki gibi tutma–bırakma, çok fazla harita, vuruş doğru ve accurate olmalı".
- **2026-12-03 düzeltmeler:**
  - Saha dışından sonra oyun çöküyordu (shot `from.lie` eksikti).
  - Bayrak NaN; mini harita tam ekran CSS hatası.
  - İniş kamerası ağaç arkasında kalıyordu.
- **2026-12-03, kullanıcı geri bildirimi:**
  - "TUT'a basınca bazen vuruşa geçmiyor, sallamadan %40–50 gösteriyor, sıfırlanmıyor" → TUT her basışta yeniden adres; vazgeçmede çubuk sıfırlanıyor; iOS dokunma düzeltmesi.
  - "İlk vuruştan sonra otomatik 3W'ye geçiyor" → kasıtlı (yerden en uzun sopa). Telefonda açıklama gösteriliyor.
  - "Yüzdeyi nasıl hesaplıyoruz?" → kullanıcıya algoritma anlatıldı. Kullanıcı canlı çubuğun geri kaldırma açısını gösterdiğini, asıl gücün hız olduğunu bilmeli.
  - "Putter'da çubuk sıfırlanmıyor, putter hep %115" → putter gücü geri çekmeye dayalı oldu, titreme ve kayma koruması eklendi, deneme sonucu 3 sn sonra siliniyor.
- **Gerçek cihazda henüz doğrulanmadı:** putter `puttFull` 30°, `wFull` 1150 °/s, yüz ve yol işaretleri.

## Fikirler

- Canlı çubuğun inişte gerçek hızı göstermesi (kullanıcıya önerildi, cevap bekleniyor).
- Sensör kaydıyla gerçek veriyle ayar (`docs/YOL_HARITASI.md`).
- Grafik: golfçü animasyonu, top yörünge izi, seyirci ve kuşlar, daha zengin green okuma çizgileri.
- Turnuva (18 delik), en uzun drive veya bayrağa en yakın yarışma modları.
