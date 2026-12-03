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

1. **📱 Sensör kaydı modu (yüksek öncelik).**
   - Telefonda ham `devicemotion` verisi, etiketiyle kaydedilir ("golf düz", "bowling sola falso" gibi). Dosya paylaşılır, kullanıcı sohbete yükler.
   - Algoritmalar gerçek veriyle ayarlanır, kayıtlar `tests/fixtures/` altında regresyon testi olur.
   - Şu an bütün ayarlar sentetik veriye dayanıyor.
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
