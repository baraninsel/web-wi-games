# Salla Spor 🎾

Telefonunu rakete çeviren, tarayıcıda çalışan çok oyunculu spor oyunu. Oyun iPad, bilgisayar ya da TV ekranında açılır. Herkes kendi telefonuyla QR kodu okutup katılır. Telefonun jiroskop ve ivmeölçeri sallama hareketini algılar.

Şu an **tenis** var: **1v1** ve **2v2 (çiftler)**. Eksik oyuncuların yerine CPU girer. Masa tenisi ve boks ileride eklenecek; kod buna göre modüler kuruldu.

## Nasıl oynanır

1. iPad'de siteyi aç → **Ekranı başlat** (`host.html`). Ekranda QR kod ve 4 haneli oda kodu çıkar.
2. Her oyuncu telefonuyla QR'ı okutur (ya da `play.html` açıp kodu girer). İsim, renk ve hangi elle oynadığını seçer, **Katıl**'a basar. iPhone'da hareket izni sorulur, **İzin Ver**'e dokunulur.
3. iPad'de mod (1v1 / 2v2), maç uzunluğu (1 oyun / 3 oyun / 1 set) ve CPU seviyesi seçilir. Maç iPad'den ya da herhangi bir telefondan başlatılır.

| Hareket | Sonuç |
|---|---|
| Top karakterine gelirken salla | Vuruş (karakter topa kendisi koşar) |
| Erken / geç salla | Top çapraza / diğer tarafa gider |
| Hızlı / yavaş salla | Güçlü-derin / yavaş-kısa vuruş |
| Aşağıdan yukarı / yukarıdan aşağı | Topspin / slice |
| **LOP** düğmesini basılı tut + salla | Lop |
| Servis: salla, sonra top tepedeyken tekrar salla | Servis (hız km/s olarak gösterilir) |

Kurallar gerçek tenisle aynı: 15-30-40, deuce/avantaj, servis kutusu, 2. servis, çift hata, let, tie-break (6-6'da).

## Teknik

- **Sunucu yok, tamamen statik site.** Sadece HTML, CSS ve JS; derleme adımı yok. GitHub Pages, Netlify ya da Cloudflare Pages gibi herhangi bir HTTPS statik hostingte çalışır.
  - iPhone'da hareket sensörleri sadece **HTTPS** üzerinde çalışır.
- **Bağlantı:** İki yol aynı anda denenir.
  - **Doğrudan (P2P):** WebRTC ile PeerJS üzerinden. Aynı Wi-Fi'da gecikme genelde 5–30 ms.
  - **Sunucu üzerinden:** Halka açık ücretsiz MQTT sunucuları (EMQX, HiveMQ, Mosquitto) ile. Mobil veride, misafir Wi-Fi'da ve P2P'yi engelleyen ağlarda da çalışır, gecikmesi biraz daha yüksektir.
  - Hangisi önce bağlanırsa o kullanılır; doğrudan bağlantı sonradan kurulursa ona geçilir. iPad lobisinde her oyuncunun hangi yoldan bağlandığı görünür.
- **Gecikmeyi düşüren tasarım:**
  - Ham sensör verisi ağdan akıtılmaz. Sallama telefonda algılanır ve tek küçük mesaj gönderilir.
  - iPad her saniye ping ölçer ve vuruş zamanını bu gecikmeye göre düzeltir.
  - Geç ulaşan vuruşlar "geri sarılır": top, sallamanın gerçekte yapıldığı andaki konumundan vurulur ve bugüne kadar yeniden simüle edilir.
- **3D:** Three.js. Karakterler, kort ve tribünler kodla üretilir; harici model ya da resim dosyası yok. Sesler WebAudio ile kodla üretilir.
- Kütüphaneler `js/vendor/` içinde (three r160, peerjs 1.5.4, mqtt.js 5.10, qrcode-generator), CDN'e bağımlılık yok.

```
index.html            giriş sayfası
host.html             iPad/TV ekranı (lobi + oyun)
play.html             telefon kumandası
js/net/transport.js   PeerJS (WebRTC) + yerel test ağı
js/controller/        sallama algılama + kumanda arayüzü
js/host/main.js       lobi, maç yönetimi, skor tablosu
js/games/tennis/      tenis: fizik, kurallar, CPU, 3D sahne, karakterler
js/core/audio.js      prosedürel sesler
tests/                motor testleri (node --test)
```

## Geliştirme

```bash
npm start          # http://localhost:8080
npm test           # skor ve motor testleri
```

- **Telefonsuz test:**
  - `host.html?local=1` ile aynı tarayıcıda başka sekmelerde `play.html?local=1&room=KOD` açılabilir (BroadcastChannel).
  - Kumandadaki ⚙️ → *Test vuruşu* düğmesi sensör olmadan vurur.
  - iPad ekranında `1`–`4` tuşları ve boşluk tuşu da oyuncu adına vurur.
- **Telefonla yerel test:** Sensörler HTTPS istediği için en kolayı siteyi yayınlamak. Yerelde denemek için `npx serve` ve bir HTTPS tüneli (ör. `cloudflared tunnel --url http://localhost:8080`) kullanılabilir.

## Yayınlama

`main` dalına her push'ta `.github/workflows/pages.yml` önce testleri çalıştırır, sonra siteyi GitHub Pages'e yükler. Bir kereliğine **Settings → Pages → Source: GitHub Actions** seçilmeli.

> Not: Özel (private) depolarda GitHub Pages ücretli plan ister. Ücretsiz planda depoyu public yapabilir ya da klasörü olduğu gibi Netlify veya Cloudflare Pages'e bağlayabilirsin (derleme komutu yok, yayın klasörü: `/`).
