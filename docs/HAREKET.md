# Hareket algılama (telefon sensörleri)

Bu belge **Algoritma / Hassasiyet** hattının temelidir. Bir sabiti değiştirirsen burayı ve testleri güncelle.

## Genel ilkeler

- **Analiz telefonda yapılır, iPad'e sonuç gider.** Ham veri ağdan akmaz. Golf istisnası: canlı güç çubuğu için ~25 Hz `gmeter` gönderilir.
- **Telefonun elde nasıl tutulduğundan bağımsız çalışmalı.** Eksenler sabit varsayılmaz, hareketin kendisinden bulunur: sallama ekseni jiroskoptan, yukarı yönü yerçekiminden, şaft ekseni merkezcil ivmeden.
- **Tarayıcı farkları:**
  - Jiroskop eksen sırası ve işaretleri tarayıcıya göre değişebilir. Bu, eksen eşleme kalibrasyonuyla otomatik çözülür.
  - Bazı (eski iOS) tarayıcılar ivmeyi ters işaretle verir. Bu da sigma kalibrasyonuyla çözülür.
- **iOS izni:** `DeviceMotionEvent.requestPermission()` kullanıcı dokunuşunda çağrılmalıdır; "Bağlan ve oyna" düğmesi bunu yapar.
- **iOS "Sallayarak Geri Al":** Sayfada yazı alanı odaklıyken telefonu sallamak "Geri Al" penceresi açar. Çözüm: katıldıktan sonra yazı alanı olmayan `readyView` sayfasına geçilir. Oyun sırasında hiçbir `input` odakta kalmamalı.
- **Rastgele sallamaya karşı koruma:** Kullanıcının ilk şikâyetlerinden biri "rastgele sallayınca da oynanıyor" idi. Her oyunda zamanlama ya da TUT mantığı rastgele sallamayı cezalandırmalı.

## Ortak kalibrasyon: `js/controller/motion.js` → `MotionCal`

`feed(e, now)` her `devicemotion` olayında çağrılır. Döndürdüğü `{t, dt, wRaw, w (°/s, eşlenmiş), a (m/s², sigma düzeltilmiş), n}`.

- **Ham jiroskop:** `wRaw = [rotationRate.beta, gamma, alpha]` (x, y, z).
- **Eksen eşleme:** 48 olasılık (6 sıra × 8 işaret).
  - Yerçekiminin cihaz çerçevesindeki değişimi `dg/dt = −ω × g` denklemine uymalı. Her eşleme için kalıntı hata EMA ile tutulur.
  - En az 40 örnekten sonra her 20 örnekte bir karar verilir. En iyi eşleme ikinciden 2,5 kat iyiyse seçilir.
  - `localStorage['salla.gmap']`'e kaydedilir.
- **Sigma (ivme işareti):** Kullanıcı telefona dik bakarken `up = (0.6·ag.y + 0.8·ag.z)/|ag|` pozitif olmalı. EMA, eşik 0.55. `salla.sigma`'ya kaydedilir.
- **Kuaterniyon araçları:** `qstep` (gövde çerçevesinde integrasyon), `twistAngle(q, axis)` (salınım-büküm ayrıştırması), `removeTwist`, `qrot`.
- ⚠️ **Teknik borç:** `bowl.js` aynı eşleme ve sigma kodunun eski bir kopyasını içeriyor. İleride `motion.js`'e taşınmalı. Taşınırsa bowling testleri korunmalı.

## Tenis: `js/controller/swing.js` → `SwingDetector`

- **Vuruş başlangıcı:** |ω| eşiği geçince. Eşik `420 − 260·hassasiyet` °/s.
- **Güç:** Tepe |ω| / 1500 °/s.
- **Bekleme:** Vuruştan sonra 380 ms yeni vuruş algılanmaz.
- **Falso:** Dikey hız (yerçekimi yönündeki ivme integrali). Aşağıdan yukarı → topspin, yukarıdan aşağı → slice.
- **Lop:** Telefonda LOP düğmesine basılı tutarak sallanır.
- **Telefon tek mesaj gönderir:** `swing{power, spin, lob}`.
- **Zamanlama iPad'de değerlendirilir** (`js/games/tennis/game.js`):
  - Erken pencere 0.32 sn, geç pencere 0.22 sn. Her topa **tek hak** (`plan.burned`). Pencere dışında sallamak o topu yakar.
  - Erken vuruş çapraza, geç vuruş diğer tarafa gider. `TIMING_SCALE` 0.18 sn = tam köşe.
  - Gecikme telafisi: en fazla 0.35 sn geç gelen vuruş top geçmişi geri sarılarak işlenir (`retroHit`).
- **Servis:** İlk sallama topu atar, ikincisi vurur. İdeal an atıştan 0.58 sn sonra.
  - Hata olasılığı zamanlama kalitesine bağlı: q<0.15 → %30, q<0.4 → %10, aksi halde %3. İkinci serviste ×0.4.

## Bowling: `js/controller/bowl.js` → `BowlSwing`

- **Akış:** TUT alanına basılı tut → kolu geri sal → ileri sallarken parmağı kaldır = bırakma. Analiz bırakmadan 70 ms sonra yapılır. Canlı kol açısı `arm` mesajıyla gider.
- **Eksenler:**
  - `s`: sallama ekseni. İleri sallamanın ilk kısmından ortalanır, ikinci geçişte filtrelenir.
  - `r`: omza doğru. Alt noktada merkezcil ivme ve yerçekimi tepkisi omza bakar; `s`'ye dik alınır, sigma düzeltilir.
  - `l = r × s`: ileri yön.
  - Cihaz çerçevesi dönerken eksenler φ = ∫ω·r dt ile döndürülür.
- **Hız:** `ws` (ω·s) → top hızı `4.4 + 5.6·güç` m/s.
- **Falso:** İki kaynak toplanır.
  - **Bilek çevirme:** `tw = ω·r` → `spinWrist = tw/(420 − 120·hassasiyet)`, ölü bölge 55 °/s. r etrafında + dönüş (yukarıdan bakınca saat yönünün tersi) = sola kanca. Sağ ve sol elde aynı.
  - **Kolu yana çekme:** `lat = wl/ws` (+ el sola gidiyor) → `spinPull = (|lat|−0.06)·işaret·(2.6+hassasiyet)`.
- **Yön:** `dir = atan(−lat)·0.08`, ölü bölge 0.4, ±1.5 ile sınırlı.
- **Kullanıcı geri bildirimi (2026-12-02):** "Sola çekerek atıyorum, sağ falso veriyor ya da düz gidiyor."
  - Çözümler: kolu çekme falsoya eklendi, jiroskop eksen eşleme kalibrasyonu ve sigma düzeltmesi eklendi, ayarlara "Bowling falso yönü: normal/ters" düğmesi kondu, telefonda falsonun bilekten mi çekişten mi geldiği gösteriliyor.
  - Sonrasında kullanıcı bowlingi "baya iyi" buldu.

## Golf: `js/controller/golfswing.js` → `GolfSwing`

**Durum makinesi:** `idle → address → back → down → (impact) → follow`.

### TUT mantığı (Wii'deki A tuşu gibi)

- **TUT'a her basış** her durumdan `reset()` + `_address()` yapar. Basılan an sıfır noktasıdır, önceki kıpırdamalar silinir.
- **Sallama türü:**
  - Geri sallama başlarken basılıysa (`heldAtStart`) ve temasta hâlâ basılıysa → **gerçek vuruş** (`onSwing`).
  - Hiç basılmadıysa → **deneme** (`onPractice`). Sadece gerçek bir geri sallamada sayılır (geri ≥ 40°, putter ≥ 4°, `weak` değil).
  - Sallarken bırakılırsa → **iptal** (`onCancel`).
- **Sıra gelmeden basılmışsa:** Telefon parmağın hâlâ alanda olduğunu bilir (`gFinger`) ve sıra gelince TUT'u etkinleştirir.
- **Dokunma olayları:** Dokunmatik cihazlarda touch olayları kullanılır (`preventDefault`, passive:false). iOS'ta pointercancel basılı tutmayı kesiyordu. Parmak kaysa da basılı sayılır.

### Ölçümler

- **Adres:**
  - Hareketsizken (|ω| < 45 °/s, putter < 10) referans tazelenir. Yukarı yön `u` yerçekiminden öğrenilir.
  - Yavaş başlayan geri sallamada açı silinmez: sadece açı < 4° (putter 1°) ise ya da 0.3 sn gerçekten hareketsiz kalınca (< 20 °/s, putter < 6) tazelenir.
  - Putter: adresteyken jiroskop kayması 0.5 sn zaman sabitiyle yavaşça silinir.
- **Geri sallama başlangıcı:** Açı ≥ 5° (putter 1.2°) ve (|ω| ≥ 60 °/s ya da açı ≥ 12°).
  - Sallama ekseni `s` ilk 110°'de ortalanır.
  - θ = `twistAngle(q, s)`.
- **İniş:** θ tepeden 6° (putter 1.2°) düşünce ve ters yönde dönüş başlayınca.
- **Temas:** θ sıfırı geçtiği an (aradeğerleme).
- **Vazgeçme:**
  - Geri sallama 1.2 sn içinde 22° (putter 4°) olmazsa.
  - 0.35 sn ya da 0.8 sn (putter) / 1.0 sn hareketsiz kalınırsa.
  - İnişte gerçek hız yoksa (tepe < 150 °/s, putter < 15): titreme sayılır, çubuk sıfırlanır.
- **Rafine etme (`_refine`):**
  - Şaft ekseni: |ω| > 250 olan örneklerde yerçekimi çıkarılmış doğrusal ivmenin ortalama yönü (merkezcil ivme ellere bakar).
  - ω'dan şaft bileşeni çıkarılır (bilek dönüşü sallama eksenini kirletmesin).
  - `s` adres çerçevesinde yeniden ortalanır.
- **Güç (normal sopalar):** `temas hızı / wFull`, `wFull = 900 + (1−hassasiyet)·500` °/s (ortada 1150). En fazla 1.15.
  - Geri kaldırma miktarı doğrudan sayılmaz, sadece temas anındaki hız.
- **Güç (putter):** Gerçek golfteki gibi geri çekmeden gelir.
  - `güç = geri çekme / puttFull × tempo`, `puttFull = 22 + (1−hassasiyet)·16`° (ortada 30°).
  - `tempo = clamp(hız / (4.5·geri çekme), 0.7, 1.4)^0.25`, yani ±%10.
  - Eskiden hız / 230 °/s idi ve kullanıcı "putter hep %115 gidiyor" dedi (2026-12-03).
- **Yüz açısı:** Salınım bileşeni çıkarılmış dönüşün `u` (dikey) etrafındaki açısı (`twistAngle(removeTwist(q, s), u)`). + = saat yönünün tersi = kapalı = sola.
- **Yol:** Geri sallama düzlemi ile temas anındaki iniş düzleminin yatay yönleri arasındaki işaretli açı, ±25° ile sınırlı. + = dıştan içe = sola.
- **Canlı çubuk:** `onMeter{a: θ, f: oran, down, hold, done}`.
  - Oran `f` normal sopada θ/200°, putter'da θ/puttFull.
  - Küçük açılar (< 12°, putter < 2°) gösterilmez.
  - Vazgeçmede ya da temasta `done` gönderilir. iPad 1.2 sn mesaj gelmezse çubuğu kendiliğinden sıfırlar. Deneme sonucu 3 sn görünür.
- **Telefon tarafı ayarı:** "Golf yüz yönü: normal/ters" düğmesi (`golfFlip`) yüz ve yolun işaretini çevirir.
- **Testler** (`tests/golfswing.test.mjs`, sentetik eğik düzlemde sallama, rastgele tutuş, sağ ve sol el):
  - düz vuruş; yüz ±; yol ±
  - güç–hız ilişkisi; deneme ve iptal
  - putter gücünün geri çekmeyle orantılı olması ve tempo etkisi
  - jiroskop eksen karışık tarayıcı
  - elde kıpırdamadan sonra TUT
  - kıpırdamada çubuğun sıfırlanması
  - putter titremesinde vuruş atılmaması

## Gerçek cihaz verisi (en önemli eksik)

Tüm algoritmalar sentetik verilerle test edildi. Gerçek telefon kaydıyla hiç ayarlanmadı.

**Önerilen iyileştirme** (`docs/YOL_HARITASI.md`): telefonda bir "Sensör kaydı" modu.
- Ham `devicemotion` verisi ve etiketi kaydedilir (ör. "düz sallama", "sola kıvır", "3 m putt").
- Paylaş menüsüyle dosya olarak kaydedilir. Kullanıcı bu dosyayı sohbete yükler.
- Algoritmalar gerçek veriyle test edilir ve ayarlanır. Kayıtlar `tests/fixtures/` altına konup regresyon testine dönüştürülebilir.
