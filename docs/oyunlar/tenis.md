# 🎾 Tenis

## Oynanış

- **Modlar:** 1v1, 2v2 (çiftler), 🎯 Antrenman (top makinesi; en fazla 2 insan oyuncu, skor yok).
- **Boş yerler:** CPU doldurur (Kolay / Orta / Zor). Bağlantısı kopan oyuncunun yerine geçici olarak CPU oynar.
- **Kort zeminleri:** Sert, Çim, Toprak. `SURFACES` sekme katsayısı {rest, fric}: hard {1, 1}, grass {0.86, 1.07}, clay {1.1, 0.86}.
- **Maç uzunluğu:** 1 oyun, 3 oyun, 1 set. Kurallar gerçek tenis: 15-30-40, deuce/avantaj, 6-6'da tie-break, servis kutusu, 2. servis, çift hata, let.
- **Karakter topa kendisi koşar.** Oyuncu sadece zamanlama ve sallama yapar (Wii gibi).
- **Vuruş:**
  - Erken vurursan top çapraza, geç vurursan diğer tarafa gider.
  - Hızlı sallarsan güçlü vurursun. Aşağıdan yukarı sallamak topspin, yukarıdan aşağı slice verir. LOP düğmesiyle lop atılır.
  - Topa uygun yükseklikte gelirse otomatik smaç olur.
- **Servis:** Bir kez salla, top havaya atılır; top tepedeyken tekrar salla. Servis hızı km/s gösterilir. 165 km/s üstünde yazı çıkar.
- **Antrenman:** Her vuruştan sonra "X ms erken/geç" ya da "MÜKEMMEL" geri bildirimi. Seri ve en iyi seri tutulur.

## Motor (`js/games/tennis/game.js`)

- **Simülasyon:** Sabit adım 1/120 sn. `predict()` aynı fizikle topun yolunu önceden hesaplar; CPU ve oyuncu koşusu buna göre planlanır.
- **Sabitler:**
  - `EARLY_WINDOW` 0.32, `LATE_WINDOW` 0.22, `SWING_IGNORE` 1.0, `TIMING_SCALE` 0.18 (saniye)
  - `REACH` 1.7 m, `LATE_REACH` 3.4 m, `MAX_AGE` 0.35 sn
  - `TOSS_IDEAL` 0.58 sn
- **Her topa tek hak** (`plan.burned`). Rastgele sürekli sallayan oyuncu sayı kazanamaz (test var).
- **Hata olasılıkları** (Wii benzeri, zamanlama kalitesi q'ya bağlı):
  - Vuruşta: q<0.2 → %30, q<0.45 → %10, aksi halde %2.
  - Serviste: q<0.15 → %30, q<0.4 → %10, aksi halde %3; güç > 0.9 ve q < 0.6 ise +%7; ikinci serviste ×0.4.
- **Servis hızı:** `13 + 9p + 19pq` m/s, ikinci serviste ×0.82. Hedef servis kutusunun içine sıkıştırılır.
- **Gecikme telafisi:**
  - Gelen vuruşun yaşı `age`. 0.35 sn'ye kadar geç gelen vuruşta top geçmişi (~0.6 sn) geri sarılır, vuruş o anda yapılmış gibi yeniden simüle edilir (`retroHit`).
  - Servis atışı da yaşa göre geriye tarihlenir (`toss(age)`).
- **Olaylar:** `swing`, `hit`, `cue`, `serve_ready`, `toss`, `call`, `point`, `match_over`, `landing`, `bounce`, `net`, `predict`, `train_point`.

## Bilinen durum ve fikirler

- Kullanıcı tenisi "yeterince iyi" buldu (2026-12-02). Gerçek cihazda hassasiyet ayarı yapılmadı.
- Olası iyileştirmeler:
  - Turnuva modu, ağır çekim tekrar.
  - Daha zengin karakter animasyonu (grafik hattı).
  - Vuruş yönünü bilek açısıyla da ayarlamak (algoritma hattı; telefon yönelimi kuaterniyonla artık hesaplanabiliyor, bkz. golf).
