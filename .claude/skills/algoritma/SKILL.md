---
name: algoritma
description: Algoritma / Hassasiyet hattı oturumu başlatır. Telefon sensör analizi, sallama algılama, oyun fiziği, kurallar, CPU, gecikme ve ağ üzerinde çalışır; grafiğe dokunmaz. Kullanıcı "/algoritma <oyun ve konu>" yazınca kullan.
argument-hint: <oyun> <konu> — ör. "golf putter mesafesi kısa geliyor"
---

# 🧠 Algoritma / Hassasiyet oturumu

Konu: **$ARGUMENTS**

Bu oturumda sadece oyun mantığı, sensör algoritması ve fizik üzerinde çalışılır. Görünümü (render, CSS, animasyon) değiştirme. Zorunlu küçük bir dokunuş olursa raporda belirt.

## 1. Bağlamı yükle (kod yazmadan önce)

1. `docs/DURUM.md` dosyasını oku: yarım iş ve doğrulanmamış şeyler.
2. `docs/HAREKET.md` dosyasını ve konuyla ilgili oyun belgesini (`docs/oyunlar/<oyun>.md`) oku.
3. `docs/GECMIS.md` içinde bu oyunla ilgili kullanıcı geri bildirimlerini oku. Aynı şikâyet daha önce geldiyse önceki çözümü anla.
4. İlgili kodu ve testleri oku: `js/controller/*`, `js/games/<oyun>/*`, `tests/<oyun>*.test.mjs`.

## 2. Sorunu netleştir

- Kullanıcının tarifini **ölçülebilir bir duruma** çevir. Örnek: "putter hep %115" → "normal bir putt hareketinde hesaplanan güç ≥ 1.15".
- Hangi telefon, nasıl tutuyor, ne yapıyor, ne bekliyor, telefonda hangi değeri görüyor? Bu bilgi eksikse ve kararı değiştirecekse `AskUserQuestion` ile kısa, seçenekli sor. Koddan bulunabilecek bir şeyi sorma.
- Olası nedenleri koddan çıkar ve kullanıcıya kısaca anlat. Ardından gerekiyorsa tasarım seçimini sor. Örnek: "Deneme sallamasında da yüzde görünsün mü?"

## 3. Önce test, sonra çözüm

1. Sorunu yeniden üreten bir test yaz. Sentetik sensör verisi `tests/golfswing.test.mjs` ve `tests/bowlswing.test.mjs` içindeki `swing()` / `run()` yardımcılarıyla üretilir.
2. Testin **mevcut kodda başarısız olduğunu gör**.
3. Çözümü uygula. Gerçekçi ol: gerçek golf, bowling ya da tenis fiziği ve Wii'nin oynanışı referans.
4. Tüm testleri çalıştır (`npm test`).
5. Sabitleri gerçek telefon koşullarına göre düşün:
   - el titremesi: ±1–2°, 5–30 °/s
   - jiroskop kayması
   - 60–100 Hz örnekleme
   - iOS dokunma iptali
   - tarayıcıların eksen farkları
6. Hassasiyeti bozmadan doğruluğu artır. Ölü bölge ve eşikleri gerekçesiyle belgeye yaz.

## 4. Doğrula ve yayınla

- Kumanda arayüzü değiştiyse Playwright ile telefon ve host sayfasını aç, konsol hatası olmadığını gör (`docs/TEST.md`).
- `docs/HAREKET.md`, `docs/oyunlar/<oyun>.md`, `docs/GECMIS.md` ve `docs/DURUM.md` dosyalarını güncelle.
- `CLAUDE.md` §5'e göre commit et ve dalı push et. Kullanıcıya ne yayınlanacağını özetle, onay alınca `main`'e birleştir ve yayını doğrula.

## 5. Kullanıcıya rapor (Türkçe)

- **Neden:** Sorunun nedeni bir iki cümleyle.
- **Değişiklik:** Ne değişti, sayılarla. Örnek: "30° geri çekme = %100".
- **Nasıl denenir:** Adım adım, telefonda hangi değere bakılacağını da söyle.
- **Doğrulanamayanlar:** Gerçek cihazda doğrulanamayan şeyleri açıkça yaz.
