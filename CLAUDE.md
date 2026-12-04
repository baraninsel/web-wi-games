# ITU Wii — Salla Spor (proje hafızası)

> Bu dosya her Claude Code oturumunun başında otomatik yüklenir ve bağlam sıkıştırmasından sonra da yeniden okunur.
> Projenin kalıcı hafızası budur ve `docs/` klasörüdür. Sohbet geçmişine güvenme; önemli olan her şey buraya yazılır.

## 1. Proje nedir

Telefonları Wii kumandasına çeviren, tarayıcıda çalışan çok oyunculu spor oyunları.
- **iPad (ya da TV / bilgisayar)** oyunu gösterir: `host.html`.
- **Her oyuncu kendi telefonuyla** QR okutup katılır: `play.html`. Telefonun jiroskop ve ivmeölçeri hareketi algılar.
- **Oyunlar:** 🎾 Tenis (1v1, 2v2, antrenman), 🎳 Bowling (1–4 kişi), ⛳ Golf (1–4 kişi, 54 delik). Sırada yeni oyunlar var: `docs/YOL_HARITASI.md`.
- **Hedef:** Wii Sports hissi. Gerçekçi fizik, hassas ve **doğru** hareket algılama, güzel 3D görüntü, en düşük gecikme.
- **Özgünlük:** Oyunların mekaniklerini Wii'den alıyoruz, ama görünüm, karakterler ve isimler bizim. Nintendo'nun karakterlerini, görsellerini, seslerini ya da isimlerini kopyalama.

**Yayın:** https://ituwii.github.io. Ekran `/host.html`, telefon `/play.html`. Eski adres `baraninsel.github.io/web-wi-games` yalnızca buraya yönlendiriyor.

## 2. Kullanıcı (çok önemli)

- **Türkçe konuşur.** Tüm cevaplar, oyun arayüzü, commit mesajları ve belgeler Türkçe. Kod tanımlayıcıları İngilizce kalabilir.
- **Sadece iPad'den bağlanıyor, bilgisayarı yok.** Terminal komutu çalıştıramaz, dosya düzenleyemez. **Her şeyi sen yaparsın:** kod, test, commit, push, yayın kontrolü.
  - Kullanıcıdan bir şey istemek gerekiyorsa (GitHub ayarı, telefonda deneme) adım adım, tıklanacak linklerle anlat.
- **Emin olmadığın bir tasarım kararında sor.** Kullanıcının ilk isteği: "%100 emin olana kadar soralım." `AskUserQuestion` ile kısa, seçenekli sorular sor; iPad'de dokunarak cevaplıyor. Kodda bulunabilecek şeyleri sorma.
- **Gerçek cihazla test eden kullanıcıdır.** Her değişiklikten sonra neyi nasıl denemesi gerektiğini söyle. Gerçek telefonda doğrulanmamış bir şeyi "çalışıyor" diye sunma; "testlerde geçti, telefonda denemedim" de.
- Teknik açıklamaları sade tut. Sonuçları tablo ve maddelerle, sayılarla anlat (ör. "30° geri çekme = %100").

## 3. Çalışma düzeni: iki ayrı uzmanlık hattı

Kullanıcı kaliteyi artırmak için işi **iki ayrı hatta** ve **ayrı sohbetlerde** yürütmek istiyor:

| Hat | Kapsar | Asıl dosyalar | Başlatma |
|---|---|---|---|
| **🧠 Algoritma / Hassasiyet** | sensör analizi, sallama algılama, fizik, kurallar, CPU, gecikme, ağ, kumanda arayüzü mantığı | `js/controller/*`, `js/games/*/{game,physics,ball,lane,deck,course,scoring,constants}.js`, `js/net/*`, `tests/*` | `/algoritma <konu>` |
| **🎨 Grafik / Animasyon / Tasarım** | 3D sahne, modeller, animasyon, kamera, efekt, ışık, HUD ve arayüz görünümü, ses | `js/games/*/render.js`, `js/games/tennis/characters.js`, `css/style.css`, `*.html` görünümü, `js/core/audio.js` | `/grafik <konu>` |

Kurallar:
- **Bir oturum = bir hat + bir konu.** Hattının dışındaki dosyalara sadece zorunluysa ve küçük dokun; dokunursan raporda söyle.
- **Grafik hattı oyun mantığını değiştirmez.** Fizik, zamanlama ve skor aynen kalır; renderer sadece okur.
- **Algoritma hattı görünümü bozmaz.** Yeni bir olay ya da veri gerekiyorsa renderer'ın okuyacağı şekilde ekle ve belgele.
- İki hat aynı anda farklı sohbetlerde çalışabilir; dosyalar ayrıldığı için çakışma az olur. Yine de `main`'e göndermeden önce mutlaka güncel `main`'i çek (bkz. §5).
- Yeni oyun: `/yeni-oyun <ad>`. Önce tasarım ve sorular, sonra algoritma, sonra grafik. Ayrıntı `.claude/skills/yeni-oyun/SKILL.md`.

## 4. Kalite çıtası ("bitti" demeden önce)

1. `npm test` → hepsi geçmeli (şu an 38 test). Yeni davranış için **test ekle**. Hata düzeltirken önce hatayı yakalayan testi yaz, eski kodda başarısız olduğunu gör.
2. Görsel ya da arayüz değişikliğinde Playwright ile ekran görüntüsü al ve **bak**. Ayrıntı `docs/TEST.md`.
3. Konsol hatası olmamalı. Sayfa hatalarını Playwright ile topla.
4. Belgeleri güncelle (bkz. §6).
5. Yayını doğrula: GitHub Actions koşusu `success` olmalı.
6. Kullanıcıya Türkçe rapor ver. Ne değişti, nasıl denenir, neyi doğrulayamadın, sonra ne yapılabilir.

## 5. Depo, dal ve yayın

- **Ana depo:** `ituwii/ituwii.github.io` (GitHub kullanıcı adı büyük harfle `Ituwii` görünebilir, aynı depo).
  - `main` dalına her push'ta `.github/workflows/pages.yml` önce `npm test` çalıştırır, geçerse siteyi yayınlar.
- **Eski depo** `baraninsel/web-wi-games` arşiv ve yönlendirme içindir. Yeni iş orada yapılmaz. Gerekirse oradaki `claude/gyro-multiplayer-tennis-7wvisb` dalı ana depoyla eşitlenir; o dal eski adrese yayın yapar ve yönlendirmeyi taşır.
- **Oturum akışı:**
  1. Claude Code oturumun dalında (`claude/...`) çalış ve sık commit at.
  2. İş bitip testler geçince oturum dalını push et. Güncel `main`'i de al (`git fetch origin main && git merge origin/main`) ve testleri tekrar çalıştır.
  3. **Yayın = `main`'e birleştirmek.** Kullanıcının açık ve kalıcı izni var (2026-12-04, kendi sözleriyle: "Testleri geçince sormadan yayınlayabilirsin"). `npm test` tamamen geçtiyse sormadan `main`'e birleştir ve push et. Testler geçmiyorsa yayınlama. Kullanıcı iPad'den PR birleştiremiyor. PR açma; kullanıcı isterse aç.
  4. Yayın koşusunun bitmesini bekle: `gh api "repos/ituwii/ituwii.github.io/actions/runs?per_page=1"`.
  - Force-push yok, geçmiş yeniden yazılmaz.
- **Commit:** Türkçe, ne değiştiğini anlatan kısa başlık. Commit, kod ve belgeye model adı ya da kimliği yazma. Oturumun verdiği attribution satırlarını ekle.
- Bu ortamdan `*.github.io`, Netlify, PeerJS ve MQTT sunucularına erişilemez. Yayını sayfayı açarak değil, Actions ve deployments API'siyle doğrula.
- Depo ayarı değiştiren GitHub API çağrıları (Pages ayarı gibi) proxy'de engelli. Gerekirse kullanıcıya link verip yaptır.

## 6. Hafıza kuralları (unutmamak için)

- **Bağlam sıkıştırması kapatılamaz.** Unutmayı önlemenin yolu bilgiyi dosyaya yazmak.
- İş sırasında önemli bir karar, ölçüm ya da kullanıcı geri bildirimi çıktığında hemen ilgili belgeye yaz:
  - Oyuna özgü tasarım, sabit ve bilinen sorun → `docs/oyunlar/<oyun>.md`
  - Sensör ve hareket algoritmaları → `docs/HAREKET.md`
  - Görsel kurallar → `docs/GRAFIK.md`
  - Mimari, protokol, dosya haritası → `docs/MIMARI.md`
  - Kullanıcı geri bildirimi ve kararlar (tarihli) → `docs/GECMIS.md`
  - Yarım kalan iş ve sıradaki adımlar → `docs/DURUM.md` (**oturum sonunda mutlaka güncelle**)
- Uzun işlerde ara ara `docs/DURUM.md`'ye "şu an ne yapıyorum, sonraki adım" yaz. Sıkıştırma olursa oradan devam et.
- Kullanıcıya "bunu hatırla" dediği bir şey varsa bu dosyaya ya da `docs/GECMIS.md`'ye ekle.

## 7. Teknik özet

- **Derleme yok, sunucu yok.** Saf HTML, CSS ve ES modülleri. Kütüphaneler `js/vendor/` içinde: three r160 + Reflector, cannon-es 0.20, peerjs 1.5.4, mqtt.js 5.10, qrcode-generator. CDN'e bağımlılık ekleme.
- **Bağlantı:** PeerJS (WebRTC P2P) ve MQTT aktarma aynı anda denenir; önce bağlanan kullanılır, P2P gelince ona geçilir. Test için `?local=1` (BroadcastChannel). Ayrıntı `docs/MIMARI.md`.
- **Gecikme ilkesi:** Ham sensör verisi akıtılmaz. Hareket telefonda analiz edilir, küçük olay mesajı gider. Tenis geç gelen vuruşu geri sararak işler.
- **Yerel çalıştırma:** `python3 -m http.server 8765`, sonra `http://localhost:8765/host.html?local=1&room=1234` ve `.../play.html?local=1&room=1234`.
- **Test:** `npm test` (`node --test tests/*.test.mjs`). Playwright ve Chromium kurulu; swiftshader ile WebGL çalışır ama yavaştır.
- **Dosya haritası:** `docs/MIMARI.md`.

## 8. Belgeler

| Dosya | İçerik |
|---|---|
| `docs/DURUM.md` | **Önce oku:** şu anki durum, yarım işler, gerçek cihazda doğrulanmayanlar |
| `docs/MIMARI.md` | Dosya haritası, ağ protokolü, mesajlar, host↔telefon akışı, yeni oyun ekleme kontrol listesi |
| `docs/HAREKET.md` | Telefon sensörleri, kalibrasyon, tenis / bowling / golf hareket analizleri, ayar sabitleri |
| `docs/GRAFIK.md` | Three.js sahne kuralları, karakterler, kamera, performans, görsel test |
| `docs/TEST.md` | Birim testleri, Playwright e2e betikleri, yayın doğrulama |
| `docs/oyunlar/tenis.md`, `bowling.md`, `golf.md` | Her oyunun kuralları, fiziği, sabitleri, bilinen sorunları ve fikirleri |
| `docs/GECMIS.md` | Kronolojik kullanıcı istekleri, geri bildirimler, kararlar ve dersler |
| `docs/YOL_HARITASI.md` | Sıradaki oyunlar ve iyileştirmeler |
| `docs/KULLANIM.md` | Kullanıcı için: yeni sohbet nasıl açılır, hangi komut ne yapar |
