# 🎳 Bowling

## Oynanış

- 1–4 oyuncu sırayla atar. İsteğe bağlı CPU rakip "Robo Ece" (Kolay / Orta / Zor).
- **Oyun uzunluğu:** 3, 5 ya da 10 frame.
- **Kurallar:** strike ve spare bonusları, 10. frame'de ekstra atış, split tespiti.
- **Telefonda:**
  1. "Duruş yeri" ve "Atış yönü" kaydırıcılarıyla nişan alınır. iPad'de ok gösterilir.
  2. TUT alanına basılı tut, kolu geri sal, ileri sallarken parmağını kaldır: top o an bırakılır.
- **Falso:**
  - Bırakırken bileği saat yönünün tersine çevirmek ya da kolu sola çekmek → sola kanca. Saat yönüne çevirmek ya da sağa çekmek → sağa.
  - Telefon her atıştan sonra falsonun bilekten mi çekişten mi geldiğini gösterir (`#bDbg`).
- **Hız:** Hızlı top az kıvrılır, yavaş top çok kıvrılır.
- Ayarlarda "Bowling falso yönü: normal/ters" düğmesi var.

## Fizik

- **Pist** (`lane.js`):
  - İlk 12.2 m yağlı (`OIL_LEN`), sonrası kuru. "Ev deseni": orta daha yağlı, kenarlar kuru.
  - Sürtünme μ(x, z) yumuşak geçişli.
  - Top kayma modeli: temas noktası hızı `u = v + ω×(−R ŷ)`. Sürtünme kaymayı sıfırlar, kanca bundan kendiliğinden çıkar. Kayma bitince top yuvarlanmaya geçer.
- **Lobutlar** (`deck.js`):
  - cannon-es ile gerçek çarpışma. Lobutlar bileşik şekiller; kickback duvarları, çukur ve perde var.
  - Top `HANDOFF_Z` (lobutlardan 0.5 m önce) noktasında cannon'a devredilir.
  - Malzeme ayarları (sürtünme, sekme):
    - top–lobut [0.05, 0.75]
    - lobut–lobut [0.08, 0.8]
    - lobut–zemin [0.08, 0.2]
    - lobut–duvar [0.05, 0.7]
  - Uyku eşikleri 0.03 / 0.6.
- **Sabitler** (`constants.js`):
  - `LANE_HALF` 0.527, `HEAD_Z` −18.288 (60 ft), `BALL_R` 0.108, `BALL_M` 6.8
  - `PIN_H` 0.381, `PIN_M` 1.55, `PIN_SPACING` 0.3048, `STEP` 1/240
  - Nişan sınırları `AIM_X` 0.42 m ve `AIM_ANG` 3.5°.
- **Top hızı:** `4.4 + 5.6·güç` m/s.
- **Gerçekçilik ölçütü:** Cepten kancayla giren top çoğunlukla strike yapar. Tam kafadan düz top sık sık split bırakır.

## Hareket analizi

`docs/HAREKET.md` → Bowling bölümü.

## Geçmiş

- **2026-12-02:** İlk sürüm. Kullanıcı isteği: "olabildiğince kaliteli ve falso mekaniği gerçekçi".
- **2026-12-02:** "Sola çekiyorum, sağ falso ya da düz gidiyor" şikâyeti üzerine eklenenler:
  - çekme falsosu
  - jiroskop eksen kalibrasyonu
  - sigma düzeltmesi
  - ters çevirme düğmesi
- **2026-12-03:** Kullanıcı bowlingi "baya bi iyi" buldu.

## Fikirler

- Top ağırlığı seçimi; farklı yağ desenleri (kısa / uzun).
- Spare'e yardım: ekranda kalan lobutlara göre önerilen nişan.
- Grafik: salon ışıkları, seyirci, daha zengin lobut devrilme sesleri.
