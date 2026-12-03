---
name: oturum-sonu
description: Oturumu düzgün kapatır — testler, belgeler (DURUM, GECMIS, oyun belgeleri), commit ve dal push'u; kullanıcı onaylarsa main'e birleştirip yayını doğrular. Kullanıcı "/oturum-sonu" yazınca ya da bir iş tamamlandığında kullan.
---

# 🧾 Oturum sonu

Sıradaki oturumun (ya da sıkıştırmadan sonra senin) hiçbir şey kaybetmeden devam edebilmesi için:

1. **Testler:** `npm test` hepsi geçmeli. Geçmiyorsa düzelt ya da nedenini `docs/DURUM.md`'ye yaz.
2. **Belgeler:**
   - `docs/DURUM.md`: yayında ne var, gerçek cihazda doğrulanmayanlar, yarım iş (dosya ve fonksiyon adlarıyla), önerilen sıradaki adımlar. Tarihi güncelle.
   - `docs/GECMIS.md`: bu oturumdaki kullanıcı istekleri ve geri bildirimleri (kısa alıntı), kararlar, öğrenilen dersler.
   - Değişen alana göre `docs/oyunlar/<oyun>.md`, `docs/HAREKET.md`, `docs/GRAFIK.md`, `docs/MIMARI.md`.
   - Test sayısı değiştiyse `CLAUDE.md` ve `docs/TEST.md`'deki sayıyı güncelle.
3. **Git:** Commit at (Türkçe başlık, attribution satırları, model adı yok) ve oturum dalını push et.
4. **Yayın (`CLAUDE.md` §5):**
   - Kullanıcı bu oturumda yayına onay vermediyse, ne yayınlanacağını kısaca özetle ve onay iste.
   - Onaydan sonra: `git fetch origin main && git merge origin/main`, testleri tekrar çalıştır, `main`'e birleştir, push et.
   - `gh api "repos/ituwii/ituwii.github.io/actions/runs?per_page=1"` ile koşunun `success` olmasını bekle (arka planda until döngüsü).
5. **Rapor:** Kullanıcıya Türkçe, kısa:
   - ne yapıldı
   - nasıl denenir
   - ne doğrulanamadı
   - yayında mı
   - önerilen sıradaki oturum komutu (ör. `/grafik golf ...`)
