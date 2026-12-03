---
name: grafik
description: Grafik / Animasyon / Tasarım hattı oturumu başlatır. 3D sahne, karakter, animasyon, kamera, efekt, ışık, HUD ve telefon arayüzü görünümü, ses üzerinde çalışır; oyun mantığına ve sensör algoritmalarına dokunmaz. Kullanıcı "/grafik <oyun ve konu>" yazınca kullan.
argument-hint: <oyun> <konu> — ör. "golf golfçü animasyonu daha gerçekçi olsun"
---

# 🎨 Grafik / Animasyon / Tasarım oturumu

Konu: **$ARGUMENTS**

Bu oturumda sadece görünüm üzerinde çalışılır. Fizik, zamanlama, skor ve sensör kodu **aynen kalır**. Renderer oyun durumunu sadece okur. Yeni bir veri gerekiyorsa game'e salt-okunur bir alan ya da olay ekle ve `docs/MIMARI.md`'ye yaz.

## 1. Bağlamı yükle

1. `docs/DURUM.md`, `docs/GRAFIK.md` ve `docs/oyunlar/<oyun>.md` dosyalarını oku.
2. İlgili `js/games/<oyun>/render.js` dosyasını oku. Karakter işiyse `js/games/tennis/characters.js`; bu dosya **üç oyunda da kullanılır**.
3. **Önce mevcut hali gör:** Playwright ile o oyunun ekran görüntülerini al ve `Read` ile bak. Yatay iPad 1180×820, dikey 820×1180 ve gerekiyorsa telefon 390×780.

## 2. Hedefi netleştir

- Kullanıcının istediği görünümü somutlaştır. Referans Wii Sports'un *hissi*: temiz, parlak, sevimli, okunaklı. Ama özgün tasarım; Nintendo karakterleri, logoları ve sesleri kopyalanmaz.
- Birden fazla yön mümkünse (renk paleti, kamera açısı, stil) `AskUserQuestion` ile 2–3 seçenek sun. Mümkünse önizleme metni ya da ekran görüntüsüyle.
- Büyük değişiklikleri parçalara böl ve her parçayı ekran görüntüsüyle doğrula.

## 3. Uygula

- Her şey kodla üretilir: geometri, kanvas dokusu, shader. CDN ya da harici model yok.
- **Performans:** Ana hedef iPad Safari 60 fps.
  - instancing, birleştirilmiş geometri, makul gölge haritası
  - uyarlanabilir kalite (`quality`) bozulmamalı
  - yeni pahalı efektler kalite seviyesine bağlanmalı
- `dispose()` ile kaynakları temizle; lobiye dönüşte sızıntı olmasın.
- Dikey ve yatay ekranda, küçük ve büyük ekranda kontrol et.

## 4. Doğrula

- Önce / sonra ekran görüntülerini karşılaştır. Oyunun farklı fazlarını gez: giriş, nişan, uçuş, sonuç, skor kartı, bitiş.
- Konsol ve WebGL uyarılarını topla. NaN geometri uyarısı bir hatadır.
- `npm test` geçmeli. Mantık değişmediği için hepsi aynen geçmeli.
- `docs/GRAFIK.md`, `docs/oyunlar/<oyun>.md`, `docs/GECMIS.md` ve `docs/DURUM.md` dosyalarını güncelle.
- `CLAUDE.md` §5'e göre commit et ve dalı push et. Kullanıcıya ne yayınlanacağını özetle, onay alınca `main`'e birleştir ve yayını doğrula.

## 5. Kullanıcıya rapor (Türkçe)

- Neyin değiştiğini anlat, en iyi 1–3 ekran görüntüsünü `SendUserFile` ile gönder.
- iPad'de nerede bakması gerektiğini söyle.
- Gerçek iPad'de akıcılığı (fps) denemesini iste.
