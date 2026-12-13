# 101 Okey — online, iPhone ve Android

Tarayıcıda çalışan, ana ekrana eklenince uygulama gibi tam ekran açılan bir 101 Okey.
4 kişilik online masa (5 haneli kod / davet bağlantısı); boş koltuklara bot oturur.

## Online sürümü yayına alma (yalnızca iPhone ile, bir kerelik)

### 1. Dosyaları aç
`okey101.zip` dosyasını indir → **Dosyalar** uygulamasında üstüne dokun. `okey101` klasörü oluşur.

### 2. GitHub'a yükle
1. Safari'de github.com → ücretsiz hesap aç.
2. **New repository** → ad: `okey101` → **Create repository**.
3. Açılan sayfada **uploading an existing file** bağlantısına dokun.
   (Görünmüyorsa adres çubuğundan **Masaüstü Web Sitesi İste**.)
4. **choose your files** → Dosyalar → `okey101` klasörü → **Seç** → hepsini işaretle.
5. **Commit changes**.

### 3. Render'da çalıştır
1. render.com → **GitHub ile giriş yap**.
2. **New → Web Service** → `okey101` deposunu seç.
3. Language: **Node** · Build Command: `npm install` · Start Command: `node server.js` · Instance Type: **Free**.
4. **Deploy Web Service**. "Live" yazınca üstteki `https://....onrender.com` adresi oyunundur.

### 4. Telefona kur
- **iPhone:** adresi Safari'de aç → **Paylaş** → **Ana Ekrana Ekle**.
- **Android:** adresi Chrome'da aç → **⋮** → **Ana ekrana ekle** (ya da **Uygulamayı yükle**).

## Test listesi
1. **Online masa kur** → kod görünür.
2. **Davet bağlantısını paylaş** → ikinci telefondan (ya da bilgisayardan) aç, adını yaz, **Masaya katıl**.
3. **Oyunu başlat** → taş çek, at, "Seri diz", "Seri aç", masadaki pere taş sürükle.
4. Uygulamadan çıkıp geri dön: aynı masaya yeniden bağlanmalı.

## Ücretsiz sunucunun sınırları
- 15 dakika istek gelmezse uyur; ilk açılış yaklaşık 1 dakika sürer.
- Masalar bellekte tutulur: sunucu uyur ya da yeniden başlarsa açık oyunlar silinir.

## Bilgisayarın varsa (yayına almadan deneme)
[Node.js](https://nodejs.org) kur, klasörde `node server.js` çalıştır. Ekranda yazan
"Telefondan (aynı Wi-Fi)" adresini iPhone'da aç.

## Kurallar (oyunda uygulanan)
- 106 taş, 4 oyuncu; başlayan 22, diğerleri 21 taş. Okey göstergenin bir üstü.
- Açmak: en az 101'lik per ya da en az 5 çift. Katlamalı seçeneğinde her açan öncekini geçmeli.
- Yandan alınan taş aynı turda kullanılır; kullanılamazsa geri bırakılıp yerden çekilir (cezasız).
- Bitiren −101. Açamayan 202. Açan: elindeki taşların toplamı (çift açan ×2).
- Okeyle bitmek, elden bitmek, çiftten bitmek: her biri ×2.
- Okey atmak 101, işlek taş atmak 101, elde okey kalmak 101.
- Yerde taş bitince son atıştan sonra el biter.
- Eşli seçeneği: karşılıklı oturanlar takımdır; eşi bitirenin el cezası yazılmaz.

Yöresel kurallar farklılık gösterir; değiştirmek istediğin kural `engine.js` içindedir.

## Dosyalar
| Dosya | Ne işe yarar |
|---|---|
| engine.js | Kurallar ve puanlama |
| bot.js | Bilgisayar oyuncusu, otomatik dizme |
| room.js | Masa, koltuk, süre yönetimi |
| server.js | Online sunucu (ek paket gerektirmez) |
| index.html, style.css, app.js | Telefon arayüzü |
| test.js | `node test.js`: kural testleri ve bot simülasyonu |
| build.py | Botlara karşı tek dosyalık sürümü üretir |
