# Salla Spor 🎾🎳⛳

> **Geliştirme belgeleri:** Proje hafızası `CLAUDE.md`, ayrıntılar `docs/`. Yeni sohbet nasıl açılır ve hangi komut ne yapar: `docs/KULLANIM.md`. Oyun: https://ituwii.github.io

Telefonunu rakete çeviren, tarayıcıda çalışan çok oyunculu spor oyunu. Oyun iPad, bilgisayar ya da TV ekranında açılır. Herkes kendi telefonuyla QR kodu okutup katılır. Telefonun jiroskop ve ivmeölçeri sallama hareketini algılar.

Şu an üç oyun var:
- **Tenis:** 1v1 ve 2v2 (çiftler). Eksik oyuncuların yerine CPU girer.
- **Bowling:** 1–4 kişi sırayla atar, isteğe bağlı CPU rakip. Gerçekçi pist ve lobut fiziği, bilek çevirerek falso.
- **Golf:** 1–4 kişi, 6 farklı saha × 9 delik = 54 delik, ayrıca her seferinde yeni üretilen "Karışık" saha. Wii'deki gibi TUT'a basılı tutup gerçek golf sallaması.

Kod her oyun `js/games/<oyun>/` altında olacak şekilde modülerdir.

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

### Bowling

| Hareket | Sonuç |
|---|---|
| Kaydırıcılar | Duruş yeri ve atış yönü (ekranda ok gösterir) |
| **TUT** alanına basılı tut, kolu geri sal, ileri sallarken bırak | Atış |
| Hızlı / yavaş salla | Hızlı top az kıvrılır, yavaş top çok kıvrılır |
| Bırakırken bileği saat yönünün tersine / saat yönüne çevir | Sola / sağa falso (kanca) |
| Bırakırken kolu sola / sağa çek | Sola / sağa falso (bilekle toplanır) |

- **Pist fiziği:** Pistin ilk 12 metresi yağlıdır, top kayar. Kuru bölümde falso tutar, top kıvrılır, sonra yuvarlanmaya geçer.
  - Topun alt noktasının kayma hızı sürtünmeyle sıfırlanır; kanca bundan kendiliğinden çıkar.
  - Ortası yağlı, kenarları daha kuru "ev deseni" kullanılır.
- **Lobutlar:** cannon-es ile gerçek çarpışma (kickback duvarları, çukur, perde dahil). Cepten kancayla giren top çoğunlukla strike yapar, tam kafadan düz top sık sık split bırakır.
- **Telefon analizi** (`js/controller/bowl.js`) telefonun elde nasıl tutulduğundan bağımsız çalışır:
  - Sallama ekseni jiroskoptan, omuz yönü ivmeden bulunur.
  - Bilek çevirme ve kolu yana çekme falsoya, kolun hızı topun hızına çevrilir.
  - Tarayıcıların farklı jiroskop eksen sırası/işaretleri, yerçekiminin dönüşünden (dg/dt = −ω × g) 48 olası eşleme denenerek otomatik bulunur.
  - İvme işaretini ters veren tarayıcılar ekrana bakarken tutuşla kendiliğinden düzeltilir.
- Kurallar: strike/spare bonusları, 10. frame'de ekstra atış, split tespiti. 3, 5 ya da 10 frame seçilebilir.

### Golf

| Hareket | Sonuç |
|---|---|
| Telefonda ◀ ▶ (sopa) | Driver, 3 wood, 4–9 demir, PW, SW, putter. Mesafeye göre otomatik seçilir, değiştirilebilir |
| Yön kaydırıcısı, **Hedefe bak** | Nişan; iPad'de tahmini düşüş noktası ve yol gösterilir |
| **TUT**'a basılı tut, geri kaldır, salla | Vuruş. Güç = temas anındaki sallama hızı |
| Basmadan salla | Deneme vuruşu (güç göstergesi dolar, top gitmez) |
| Sallarken parmağı kaldır | Vuruş iptal |
| Temasta bileği saat yönünün tersine / saat yönüne çevir | Yüz kapanır / açılır: top sola / sağa kıvrılır (draw / fade) |
| Dıştan içe / içten dışa sallama | Yol: yüzle birlikte falso miktarını belirler |
| %100'ün üstü (kırmızı) | Fazladan mesafe ama rastgele sapma |

- **Top fiziği** (`js/games/golf/physics.js`): hava direnci, spine bağlı kaldırma (Magnus), rüzgâr, zemine göre sekme/yuvarlanma (fairway, rough, kum, green), eğimde yuvarlanma, ağaç gövdesi ve yaprakları, su ve saha dışı cezası, deliğe girme / dudaktan dönme.
- **Sahalar** (`js/games/golf/course.js`): tohumdan üretilir; Çayır Parkı, Göl Kıyısı, Çam Ormanı, Sahil Linkleri, Çöl Vahası, Karlı Tepeler. Her delik doğrulanır (tee'den green'e oynanabilir).
- **Sallama analizi** (`js/controller/golfswing.js`): telefon yönelimi kuaterniyonla izlenir; sallama düzlemi, şaft ekseni (ivmeden) ve yüz açısı (şaft etrafındaki dönüş) tutuştan bağımsız hesaplanır.
- Putter'da menzil mesafeye göre kademelidir (3–45 m). Güç geri çekme açısından gelir (orta hassasiyette 30° = %100, tempo ±%10 düzeltir), yani çubukta görülen ile vuruş aynıdır. Green'deki oklar eğimi gösterir.
- Kurallar: stroke play, su +1 ceza (girdiği yerin yakınından), saha dışı vuruş + mesafe, 10 vuruşta topu alma. Hassasiyet: Kolay / Orta / Gerçekçi.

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
- Kütüphaneler `js/vendor/` içinde (three r160 + Reflector, cannon-es 0.20, peerjs 1.5.4, mqtt.js 5.10, qrcode-generator), CDN'e bağımlılık yok.

```
index.html            giriş sayfası
host.html             iPad/TV ekranı (lobi + oyun)
play.html             telefon kumandası
js/net/transport.js   PeerJS (WebRTC) + yerel test ağı
js/controller/        sallama algılama + kumanda arayüzü
js/host/main.js       lobi, maç yönetimi, skor tablosu
js/games/tennis/      tenis: fizik, kurallar, CPU, 3D sahne, karakterler
js/games/bowling/     bowling: pist fiziği, lobut çarpışmaları, skor, CPU, 3D salon
js/host/bowling.js    bowling için iPad tarafı (skor kartı, sesler, mesajlar)
js/games/golf/        golf: saha üretimi, top fiziği, kurallar, CPU, 3D saha
js/host/golf.js       golf için iPad tarafı (HUD, skor kartı, sesler)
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
  - iPad ekranında `1`–`4` tuşları ve boşluk tuşu da oyuncu adına vurur. Bowlingde boşluk atar (Shift güçlü, Alt ters falso), ← → yer değiştirir.
- **Telefonla yerel test:** Sensörler HTTPS istediği için en kolayı siteyi yayınlamak. Yerelde denemek için `npx serve` ve bir HTTPS tüneli (ör. `cloudflared tunnel --url http://localhost:8080`) kullanılabilir.

## Yayınlama

`main` dalına her push'ta `.github/workflows/pages.yml` önce testleri çalıştırır, sonra siteyi GitHub Pages'e yükler. Bir kereliğine **Settings → Pages → Source: GitHub Actions** seçilmeli.

> Not: Özel (private) depolarda GitHub Pages ücretli plan ister. Ücretsiz planda depoyu public yapabilir ya da klasörü olduğu gibi Netlify veya Cloudflare Pages'e bağlayabilirsin (derleme komutu yok, yayın klasörü: `/`).
