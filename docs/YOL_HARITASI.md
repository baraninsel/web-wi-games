# Yol haritası

## Sıradaki oyun adayları (telefona uygunluk değerlendirmesi, 2026-12-02)

| Oyun | Uygunluk | Neden | İş yükü |
|---|---|---|---|
| 🏓 Masa tenisi | ⭐⭐⭐⭐⭐ | Tenis motorunun çoğu yeniden kullanılır. Raket açısı jiroskopla iyi okunur (kuaterniyon yönelimi artık var). | Küçük |
| ⚾ Beyzbol | ⭐⭐⭐⭐ | Vuruş tenisteki zamanlamanın aynısı. Atıcı hız ve falso seçer. | Orta |
| ⚔️ Kılıç düellosu | ⭐⭐⭐⭐ | Telefonun açısı kılıcın açısı; bloklamak için açıyı tut. 1v1. | Orta–büyük |
| 🏹 Okçuluk | ⭐⭐⭐ | Göreli jiroskop nişanı ve "ortala". Basılı tut + geri çek = yayı ger. | Orta |
| 🏀 Basketbol (3 sayı) / 🥏 Frizbi | ⭐⭐⭐ | Atma hareketi iyi algılanır, ama oyun derinliği az. | Küçük–orta |
| 🥊 Boks | ⭐⭐ | Wii iki el ister; tek telefonla tek el olur (ya da kişi başı iki telefon). | Orta |
| 🚣 Kano / bisiklet / uçuş | ⭐⭐ | Daha çok eğme; "sallama" hissi zayıf. | Orta |

**Telefonun Wii kumandasından farkı:** Kızılötesi ile ekrana nişan alma yok; jiroskopla göreli nişan yapılır ve ara ara "ortala" gerekir. Fiziksel düğme yerine başparmakla basılı tutulan alan var.

**Güvenlik:** Her oyunda bileklik ipi önerisi. "Bırakma" parmağı kaldırmak demektir, telefonu atmak değil; bu net anlatılmalı.

## Altyapı / algoritma iyileştirmeleri

1. **📱 Sensör kaydı (kullanıcı onayladı 2026-12-04, sıradaki algoritma işi).** Amaç: algoritmaları gerçek telefon verisiyle ayarlamak; şu an her şey sentetik veriye dayanıyor.
   - **Oyun sırasında:**
     - Telefon her vuruşun son ~3 sn'lik ham verisini (`devicemotion`: rotationRate, acceleration, accelerationIncludingGravity, zaman damgası, ~60–100 Hz) ve algoritmanın hesapladığı sonucu (güç, yüz, yol, falso vb.) bellekte tutar.
     - Pad'de **"⚑ Bu vuruşu bildir"** düğmesi olur. Kullanıcı neyi beklediğini seçer (ör. "düz gitmeliydi", "daha kısa", "sola kıvrılmalıydı", "vuruş sayılmamalıydı") ve kayıt saklanır.
   - **Kayıt modu (ayarlarda):** Etiketli denemeler. Ör. "golf: 5 düz tam vuruş", "5 sola kıvırma", "putter 1 m / 3 m / 6 m", "bowling: 5 düz, 5 sola falso", "TUT basılı 5 sn hareketsiz bekle". Ekranda sırayla yönlendirilir.
   - **Toplama:**
     - Kayıtlar küçük (vuruş başına ~20 KB JSON). Telefon bunları ağ üzerinden iPad'e gönderir.
     - iPad lobisinde / menüde **"Sensör kayıtlarını indir"** düğmesi tek bir JSON dosyası verir.
     - Kullanıcı bu dosyayı iPad'den Claude sohbetine yükler. Telefondan dosya taşımaya gerek kalmaz.
   - **Analiz:**
     - `tests/fixtures/<oyun>/*.json` olarak depoya konur.
     - Algoritmalar bu gerçek verilerle çalıştırılır; eşikler ve sabitler ayarlanır.
     - Kayıtlar regresyon testine dönüşür ("bu kayıt düz vuruş sayılmalı, yüz |açı| < 3°").
   - **Gizlilik:** Sadece hareket verisi; isim yerine oyuncu rengi ya da takma ad.
2. `bowl.js`'teki kopya kalibrasyon kodunu `motion.js`'e taşımak (teknik borç).
3. Golf canlı çubuğu: inişte gerçek hızı göstermek (kullanıcıya önerildi).
4. Tenis: bilek açısıyla vuruş yönü ve falso (kuaterniyon yönelimiyle).
5. Oyuncu profilleri: kişi başı hassasiyet ve kalibrasyonun hatırlanması (şu an cihaz localStorage'ında).
6. Ağ: P2P ve aktarma istatistiklerini gösteren tanı sayfası.

## Grafik iyileştirmeleri

1. Karakter: daha akıcı animasyon (koşu, vuruş sonrası takip, sevinç / üzüntü), yüz ifadeleri.
2. Golf: golfçü sallama animasyonunun telefona daha birebir uyması, top yörünge izi, kuşlar, seyirci.
3. Tenis: tribün ve seyirci tepkileri, ağır çekim tekrar.
4. Bowling: salon ışıkları, lobut devrilme sesleri.
5. Ortak: menü ve lobi görünümünü "ITU Wii" kimliğine uygun yenilemek (logo, renkler); geçiş animasyonları.

## Kullanıcı kararı bekleyenler

- Golf canlı çubuğu gerçek hızı göstersin mi?
- Sıradaki oyun hangisi?
