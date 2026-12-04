---
name: yeni-oyun
description: Projeye yeni bir telefon-kumandalı spor oyunu ekleme sürecini yürütür (tasarım soruları → algoritma ve kurallar → temel görünüm → test ve yayın). Kullanıcı "/yeni-oyun <oyun adı>" yazınca kullan.
argument-hint: <oyun adı> — ör. "masa tenisi"
---

# ➕ Yeni oyun: $ARGUMENTS

Yeni oyun büyük bir iş. Hedef, Wii Sports kalitesinde, telefona uygun, hassas ve eğlenceli bir oyun. Aşamaları atlama.

## Aşama 0: Bağlam

- `CLAUDE.md`, `docs/MIMARI.md` (özellikle "Yeni oyun ekleme kontrol listesi"), `docs/HAREKET.md`, `docs/YOL_HARITASI.md` ve en benzer mevcut oyunun belgesini oku.
- En benzer oyunun kodunu incele:
  - raket ve zamanlama → tenis
  - bas, salla, bırak → bowling
  - sıra tabanlı, hassas sallama → golf

## Aşama 1: Tasarım (kod yok)

1. Gerçek sporu ve Wii'deki karşılığını özetle: kurallar, oynanış, kontrol hissi.
2. Telefon kontrolünü tasarla:
   - Hangi hareket neyi belirler?
   - Hangi düğme var (TUT, LOP gibi)?
   - Elde tutuş bağımsızlığı nasıl sağlanacak?
   - Rastgele sallamaya karşı koruma ne olacak?
   - Gecikme nasıl ele alınacak?
3. Kullanıcıya `AskUserQuestion` ile kararları sor (en fazla 4 soru, seçenekli, önerilen ilk sırada). Örnekler:
   - oyuncu sayısı ve modlar
   - CPU olsun mu
   - kural basitliği
   - oyun uzunluğu
   - ekstra modlar
4. Kararları `docs/oyunlar/<oyun>.md` olarak yaz: tasarım, kontrol eşlemesi, kurallar, açık sorular.

## Aşama 2: Algoritma ve kurallar (`/algoritma` hattının işi)

1. `js/games/<oyun>/game.js` ve fizik dosyaları. Saf mantık olsun, node'da test edilebilsin.
2. Gerekiyorsa `js/controller/<oyun>.js` hareket analizi. Ortak kalibrasyon için `motion.js` (MotionCal, kuaterniyon araçları) kullanılır.
3. Testler:
   - `tests/<oyun>.test.mjs`: kurallar, fizik, CPU oyunu bitirir.
   - `tests/<oyun>swing.test.mjs`: sentetik sensör verisiyle hareket analizi; farklı tutuşlar, sağ ve sol el, tarayıcı eksen farkı, rastgele kıpırdama.

## Aşama 3: Bağlama ve temel görünüm

1. `docs/MIMARI.md` kontrol listesindeki adımlar: host modülü, lobi seçenekleri, mesajlar, telefon pad'i, `index.html` çipi.
2. `render.js`: önce okunaklı ve düzgün bir temel görünüm. İnce grafik işi sonra `/grafik` oturumlarında yapılır.
3. Playwright ile host + telefon uçtan uca oyna, ekran görüntülerine bak, konsol hatası olmasın.

## Aşama 4: Yayın ve devir

- `npm test`, commit, dalı push et. Testler geçtiyse `main`'e birleştir (kullanıcının kalıcı izni var) ve yayını doğrula.
- `README.md`, `docs/MIMARI.md` mesaj tablosu, `docs/HAREKET.md`, `docs/GECMIS.md`, `docs/DURUM.md` ve `docs/YOL_HARITASI.md` (oyunu listeden düş) dosyalarını güncelle.
- **Kullanıcıya rapor:** nasıl oynanır (tablo), neyi telefonla denemesi gerektiği, gerçek cihazda doğrulanmamış ayarlar.
- Sonraki adımları öner: hassasiyet için `/algoritma <oyun> ...`, görünüm için `/grafik <oyun> ...` oturumları.
