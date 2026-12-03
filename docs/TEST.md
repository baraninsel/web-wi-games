# Test ve doğrulama

## Birim ve simülasyon testleri

```bash
npm test        # node --test tests/*.test.mjs  (şu an 38 test, ~1-2 dk)
node --test --test-name-pattern="putter" tests/golfswing.test.mjs   # tek test
```

| Dosya | Ne test eder |
|---|---|
| `tests/tennis.test.mjs` | skor (deuce, tie-break), CPU maçları 1v1/2v2, insan zamanlaması, 200 ms geri sarma, rastgele sallayan kaybeder, servis hata oranı |
| `tests/bowling.test.mjs` | skor (mükemmel oyun 300, karışık oyun), split, falso kıvrılması (hızlı top az kıvrılır), lobutların kendiliğinden devrilmemesi, oluk topu, CPU oyunu bitirir |
| `tests/bowlswing.test.mjs` | sentetik sarkaç atışı: tutuştan ve ivme işaretinden bağımsızlık, kolu sola çekmek sola falso, karışık jiroskop eksenleri, geri sallarken bırakmak atış sayılmaz |
| `tests/golf.test.mjs` | 54 deliğin geçerliliği, sopa mesafeleri, falso yönü, putt mesafesi ve delik, CPU'lu 3 delik oyun |
| `tests/golfswing.test.mjs` | sentetik golf sallaması (yüz, yol, güç), TUT mantığı, putter, kıpırdama ve titreme, çubuk sıfırlanması |

**İlkeler:**
- Hata düzeltirken önce hatayı yeniden üreten testi yaz ve **eski kodda başarısız olduğunu gör**. Bunun için dosyayı geçici olarak `git show HEAD:dosya > dosya` ile eski haline getir, testi çalıştır, sonra geri yükle.
- Node'da `navigator`, `performance` ve `localStorage` taklit edilir. `performance` ve `navigator` salt-okunur getter olduğu için `Object.defineProperty` kullanılır.
- Simülasyon testleri rastgeleliğe bağlıysa tohum kullan ya da eşiği istatistiksel olarak güvenli seç. Tenis maç testleri bu yüzden 'set' formatında ve 240 sn sınırla koşar.

## Tarayıcıda uçtan uca (Playwright)

- Chromium ve Playwright kurulu: `require('playwright')`. Yeniden kurma.
- WebGL için: `chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] })`.
- Sunucu: depo kökünde `python3 -m http.server 8765`.
- **Aynı tarayıcı bağlamında** host ve telefon sayfaları açılır. `?local=1` BroadcastChannel ile çalışır; farklı bağlamlar birbirini görmez.
  - Dokunmatik telefon için bağlamı `{ hasTouch: true }` ile aç.
  - Basılı tutmayı CDP `Input.dispatchTouchEvent` ile taklit et.
- **Örnek akış:**
  1. host: `host.html?local=1&room=1357`, spor çipine tıkla, seçenekleri seç.
  2. telefon: `play.html?local=1&room=1357`, `#name` doldur, `button[type=submit]`, `waitForURL(/go=1/)`, `#readyBtn`.
  3. host: `#startBtn`. Oyun durumu `window.__salla.game` ile okunur ve sürülür. Ör. golf: `g.swing(p.idx, {power, face, path})`.
- Sayfa hatalarını topla: `page.on('pageerror')`, `page.on('console')` (error ve WebGL uyarıları).
- Swiftshader yavaştır; 3 delik golf 5 dakikayı aşar. Uzun koşuları arka planda çalıştır, bitmesini bekle, ekran görüntülerine `Read` ile bak.
- Betikleri depoya değil oturumun scratchpad klasörüne yaz.

## Gerçek cihaz

- Bu ortamda gerçek telefon yok. Sensör davranışı ancak kullanıcının denemesiyle doğrulanır.
- Kullanıcıya her değişiklikten sonra **neyi nasıl deneyeceğini** ve **telefonda hangi değeri okuyup bildireceğini** söyle. Örnekler: golfte `#gDbg` satırı ("yüz 3° kapalı · yol düz") ve `#lastSwing` satırı ("ω 950°/s · geri 180°"); bowlingde falso dökümü.

## Yayın doğrulama

```bash
# ana depo (main'e push sonrası): test + yayın koşusu
gh api "repos/ituwii/ituwii.github.io/actions/runs?per_page=2" --jq '.workflow_runs[] | "\(.name) \(.head_sha[0:7]) \(.status) \(.conclusion)"'
# yayınlanan adres
gh api "repos/ituwii/ituwii.github.io/deployments?per_page=1" --jq '.[0].id'   # → .../deployments/<id>/statuses
```

- `sleep` döngüsü yerine arka planda `until ...; do sleep 5; done` kullan.
- Bu ortam `*.github.io` adresini açamaz (proxy 403). Yayını Actions ve deployments API'si üzerinden doğrula.
