# Nasıl çalışıyoruz (kullanıcı kılavuzu)

Bu belge senin için: yeni bir iş yaptırmak istediğinde ne yapacaksın.

## Yeni sohbet nasıl açılır

1. iPad'de **claude.ai/code** adresine git, yeni oturum aç.
2. Depo olarak **`ituwii/ituwii.github.io`** seç. Eski `web-wi-games` deposunu seçme; o artık sadece yönlendirme için.
3. İlk mesaja aşağıdaki komutlardan birini ve isteğini yaz.

Claude her yeni sohbette `CLAUDE.md` dosyasını otomatik okur, komutlar da `docs/` klasöründeki ilgili belgeleri okutur. Yani her şeyi baştan anlatmana gerek yok.

## Komutlar

| Ne istiyorsun | Yaz | Örnek |
|---|---|---|
| Hassasiyet, sallama algılama, fizik, kurallar, CPU, bağlantı | `/algoritma <oyun> <konu>` | `/algoritma golf putter kısa mesafede hep uzun gidiyor` |
| Görüntü, animasyon, kamera, efekt, menü ve arayüz görünümü, ses | `/grafik <oyun> <konu>` | `/grafik bowling salonu daha canlı olsun, ışıklar ve seyirci` |
| Yeni oyun | `/yeni-oyun <oyun>` | `/yeni-oyun masa tenisi` |
| İşi bitir, belgeleri güncelle, yayınla | `/oturum-sonu` | — |

Komut yazmadan normal konuşursan da çalışır. Komutlar Claude'a hangi hatta olduğunu ve hangi belgeleri okuyacağını söyler; o yüzden kalite daha tutarlı olur.

## Altın kurallar

1. **Bir sohbet = bir konu.** Golf putter'ı bitti mi? Yeni konu için yeni sohbet aç. Sohbet kısa kalırsa sıkıştırma (unutma) hiç olmaz. Her şey belgelerde olduğu için yeni sohbet kaldığı yerden devam eder.
2. **Algoritma ve grafik ayrı sohbetlerde.** İkisini aynı anda iki ayrı sohbette de yürütebilirsin; farklı dosyalara dokundukları için birbirini bozmazlar.
3. **Yayın onayla olur.** Claude işi bitirince ne değiştiğini özetleyip "yayınlayayım mı?" diye sorar. "Evet / yayınla" dersen site ~1–2 dakikada güncellenir. Her seferinde sorulmasın istersen, bunu bir kez açıkça söyle; Claude kuralı `CLAUDE.md`'ye yazar.
4. **Geri bildirimi somut ver.** En hızlı düzelten bilgiler şunlar:
   - **Hangi oyun, hangi an:** "golf, greende putter, 3 m"
   - **Ne yaptın:** "TUT'a bastım, 10 cm geri çektim, yavaşça vurdum"
   - **Ne bekledin, ne oldu:** "deliğe gitmesini bekledim, 8 m gitti"
   - **Telefonda yazan değer:** golfte TUT'un üstündeki satır ve "Son vuruş" kutusu; bowlingde falso dökümü
   - **Telefon modeli:** iPhone / Android
   - Mümkünse ekran kaydı ya da fotoğraf yükle.
5. **Emin olmadığı yerde Claude sana soracak.** Seçenekli sorulara dokunarak cevap verebilirsin.

## Sohbet dolarsa ne olur

- Claude Code'da bağlam dolunca otomatik sıkıştırma olur; bu kapatılamaz.
- Ama artık önemli olan her şey dosyalarda:
  - `CLAUDE.md`: kurallar ve proje özeti
  - `docs/DURUM.md`: o an ne yapılıyor
  - `docs/GECMIS.md`: senin bütün geri bildirimlerin
- Claude uzun işlerde bu dosyaları ara ara günceller. Sıkıştırma olsa bile kaldığı yerden devam eder.
- Yine de en iyisi kural 1: konular bitince yeni sohbet.

## Site ve depo

- Oyun: https://ituwii.github.io. iPad'de `host.html`, telefonlar QR ile katılır.
- Depo: https://github.com/ituwii/ituwii.github.io
- Eski adres otomatik olarak yeni adrese yönlendirir.
