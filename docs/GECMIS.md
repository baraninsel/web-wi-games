# Geçmiş: istekler, geri bildirimler, kararlar

Kronolojik. Kullanıcının sözleri tırnak içinde, özetle. Yeni oturumlar bunu okuyarak kullanıcının beklentisini ve hassas olduğu noktaları anlar. **Her oturum sonunda yeni girdileri ekle.**

## 2026-12-02 — Başlangıç: tenis

- **İstek:** Instagram'daki gibi "herkes telefonunu Wii kolu gibi bağlıyor, jiroskopla tenis oynuyor". iPad'den web sitesiyle, gecikme mümkün olduğunca az.
  - Önce tenis: 1v1 ve 2v2.
  - İleride masa tenisi, boks vb.
  - "Olabildiğince güzel ve kaliteli."
  - "Emin değilsen sor, %100 emin olana kadar ilerleme."
- **Kararlar** (kullanıcı seçti):
  - 1v1 ve 2v2, boşlara CPU
  - WebRTC P2P ve GitHub Pages
  - 3D, karakter topa kendisi koşar
  - iPhone ve Android karışık
  - gerçek tenis skoru, format seçilebilir
  - Türkçe arayüz, QR ile katılma
- **Kullanıcının durumu:** "Bilgisayara erişimim yok, sadece iPad. Her şeyi sen hallet." Netlify'a sürükle-bırak yapılamadı, GitHub Pages seçildi. Kullanıcı depoyu public yaptı ve Pages'i elle ayarladı.
- **Hata:** "Telefondan girenler lobiye giremiyor, Bağlanıyor'da kalıyor."
  - Neden: P2P (ICE) bazı ağlarda kurulmuyordu ve zaman aşımı yoktu.
  - Çözüm: MQTT aktarma yolu paralel eklendi.
- **Geri bildirim:**
  - iPhone'da salla → "Geri Al" penceresi çıkıyor. Çözüm: katıldıktan sonra yazı alanı olmayan sayfa.
  - "Servisler çok dışarı gidiyor." Çözüm: hata dağılımı küçültüldü, atış gecikmesi telafi edildi.
  - "Wii'nin tenis algoritmasına benzesin. Rastgele sallayarak da oynanabiliyor." Çözüm: her topa tek hak, dar zamanlama pencereleri, Wii benzeri açık hata olasılıkları.
- **Video:** Kullanıcı bir .mov yükledi. Videodaki oyun bir reklamdı; mekanik alındı, görünüm alınmadı.
  - Tenise eklenenler: antrenman modu, smaç, kort zeminleri, iniş halkası, top izi, yeni kamera, tribünler.
- **Wii oyunları değerlendirmesi** (`YOL_HARITASI.md`): Kullanıcı golfü istedi. Önce bowling önerildi; kullanıcı bowlingi seçti.

## 2026-12-02 — Bowling

- **İstek:** "Olabildiğince kaliteli, falso mekaniği gerçekçi olsun."
- **Geri bildirim:** "Telefonu normal tutup sola çekerek atıyorum, sağ falso ya da düz veriyor."
  - Çözümler: çekme falsosu, 48'li jiroskop eksen eşleme kalibrasyonu, ivme işareti düzeltmesi, ters çevirme düğmesi, falso dökümü.
- **Sonuç:** "Bowling oyunu da baya bi iyi yapmışsın."

## 2026-12-03 — Golf

- **İstek:**
  - "Raket (sopa) değişimi ve Wii'deki gibi tutma ve bırakma mantığı. Olabildiğince Wii'deki gibi."
  - "Çok fazla map olması lazım."
  - "Vurma şekli doğru ve accurate olmalı."
  - Daha önce: "2 kişiyle ayrı ayrı oynanabilecek golf, jiroskop verileri çok iyi incelenmeli."
- **Yapılan:** 54 delik + Karışık saha, TUT (A tuşu) mantığı, deneme sallaması, kuaterniyonlu sallama analizi, top fiziği, CPU.
- **Geri bildirim 1:** "TUT'a bassak da bazen vurma aşamasına geçmiyor. Sallamadan %40–50 güç gösteriyor ve sıfırlanmıyor."
  - Kullanıcı önce basıp sonra kaldırıyor. iPhone ve Android var. Deneme sallamasında da yüzde görünmeli ("vurmadan test etmek için lazım").
  - Çözüm: TUT her basışta yeni adres alıyor, küçük kıpırdama çubuğu oynatmıyor, vazgeçmede çubuk sıfırlanıyor, iOS dokunma olayları düzeltildi.
- **Geri bildirim 2:** "İlk vuruştan sonra otomatik 3W'ye geçiyor."
  - Bu kasıtlıydı (yerden en uzun sopa). Telefona açıklama eklendi.
- **Adres değişikliği:** "Linkte benim adım yazıyor, İTÜ Wii gibi bir şey olsun."
  - Kullanıcı GitHub'da `ituwii` organizasyonunu ve `ituwii.github.io` deposunu açtı. Site taşındı, eski adres yönlendiriyor.
  - Kullanıcı için tek ölçüt: "ping değişmesin".
- **Soru:** "Yüzdeyi nasıl hesaplıyoruz, nasıl oynamalıyız?"
  - Algoritma anlatıldı: güç = temas anındaki hız, yüz açısı ve yol, hassasiyet tablosu.
  - Sonraki soru: "Hızlı sallamak mı önemli, yukarıdan indirmek mi?" Cevap: temas anındaki hız; yavaşlayarak vurmak gücü düşürür.
- **Geri bildirim 3:** "Putter'da çubuk sıfırlanmıyor, sabit beklesek de. Putter her vuruş %115 gidiyor. Hassasiyeti bozmadan daha doğru olsun, gerçek hayat ve Wii gibi."
  - Çözüm: Putter gücü geri çekme uzunluğuna dayandırıldı (30° = %100); titreme ve kayma vuruş sayılmıyor; deneme sonucu 3 sn sonra siliniyor.

## 2026-12-03 — Proje düzeni

- **İstek:** İşi daha planlı yürütmek. Her yeni sohbette yapay zekanın sıfırdan her şeyi anlayacağı detaylı bir hafıza dosyası olsun; sıkıştırmada unutma olmasın. İşi ikiye ayırmak: grafik / animasyon / tasarım ve algoritma / hassasiyet, ayrı sohbetlerde.
- **Yapılan:**
  - `CLAUDE.md` ve `docs/` hafıza sistemi
  - `.claude/skills/` komutları: `/algoritma`, `/grafik`, `/yeni-oyun`, `/oturum-sonu`
  - ana depo `ituwii/ituwii.github.io`

## 2026-12-04

- **Kullanıcı kalıcı izin verdi:** "Testleri geçince sormadan yayınlayabilirsin."
- **Sensör kaydı planı onaylandı** ("öyleyse ben okeyim"). Tasarım `docs/YOL_HARITASI.md` madde 1.

## Dersler (tekrar etme)

- Kullanıcı ayrıntıyı fark eder: çubuğun sıfırlanmaması, yanlış sopa, ters falso. Arayüz durumu **her zaman** sıfırlanmalı; zaman aşımı yedeği koy.
- "Canlı gösterge X'i gösterip sonuç Y'den hesaplanıyorsa" kullanıcının kafası karışır. Gösterge ile sonuç aynı şeyi ölçmeli.
- Sentetik testler geçse de gerçek telefonda sorun çıkabilir: titreme, jiroskop kayması, iOS dokunma iptali, tarayıcı eksen farkları. Bunları özellikle test et.
- Kullanıcıya algoritmayı sayılarla ve "nasıl oynamalı" talimatıyla anlat.
- Bu ortamdan github.io, Netlify, PeerJS ve MQTT erişilemez. Depo ayarlarını kullanıcı yapar; adım adım link ver.
