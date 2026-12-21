# 101 Okey — online, iPhone ve Android

Tarayıcıda çalışan, ana ekrana eklenince uygulama gibi tam ekran açılan bir 101 Okey.
4 kişilik online masa (5 haneli kod / davet bağlantısı); boş koltuklara bot oturur.

## Yeni (v2)
- **Hazard 101:** Her elde 3 renkli hazard taşı seçilir (Zümrüt +1, Safir +1, Yakut +2). Bu taşlar masaya açıldıkça ortalık çarpanı ×1'den ×8'e kadar büyür ve elin bütün puanları bununla katlanır. El bittiğinde elinde hazard taşı kalan oyuncuya taş başına 50 riziko cezası yazılır. Ayarlar `engine.js` içindeki `HAZARD` nesnesindedir.
- **Turnuva:** 4 kupa (Günlük, Usta, Hazard, haftalık Şampiyona). 16 kişilik eleme: çeyrek final, yarı final, final; her masadan ilk 2 üst tura çıkar. Giriş ücreti ELMAS iledir (Günlük 60, Usta 150, Hazard 250, Şampiyona 600); ödüller çiptir. Rakamlar `profile.js` içindeki `TOURNEYS` (`gems` giriş, `entry` ödül tabanı) ve `T_PRIZE` ayarlarındadır.
- **Haftalık sıralama:** El, maç, hazard taşı ve turnuva turu haftalık puan getirir. Hafta pazartesi 00:00'da (Türkiye saati) yenilenir, geçen haftanın ödülü sandık animasyonuyla verilir. Tablo sunucu belleğinde tutulur (`/api/leaderboard`); sunucu yeniden başlayınca oyuncular girdikçe dolar.
- **Ses aç/kapa:** Ana menüde ve oyun içinde hoparlör butonu; seçim telefonda saklanır.

## Güncel Özellikler
- **Sohbet & Kanallar:** Yazılar ve otomatik olay mesajları aşağı dayalı görünür; eşli modda **Genel** ve **Takım** kanalları ayrılır.
- **Kendi Önüne Sıralı Açma:** Masadaki perler açan oyuncuya göre gruplanıp kendi bölgesinde aşağı doğru sıralı dizilir.
- **Kalan Taş Gizleme:** Kalan taş sayısı gizlenmiştir.
- **Istakalar & ALAZ:** Her oyuncuda ıstaka görünür; kendi ıstakanız düz, rakip ıstakaları ters görünür; ıstaka arkasında **ALAZ** yazısı yer alır.
- **Otomatik Dizme:** En yüksek sayı/puan toplamına göre dizme yapılır; **Yardımsız** modda seri ve çift dizme kapalıdır.
- **Donuk Arka Planlı Okey / Gösterge:** Gösterge/okey donuk arka plan üzerinde açılır.
- **Süre Baremi ve Skor Tablosu:** Oyuncu çerçevesinin altında kalan süre baremi yer alır; oyun sırasında **Skor** butonuyla skor tablosu açılır.
- **Takılmasız Sürükle-Bırak:** Sürükleme iptal ve odak kaybı durumlarında taşların takılması giderilmiştir.

## Test
`node test.js` ile kural testleri ve bot simülasyonu çalıştırılabilir.

## v2.1 düzeltmeleri
- **Ödül kuralı (Klasik 101):** kazanan masa ücretinin 4 katını kazanır, 2. olan çip kaybetmez, 3. ve 4. masa ücreti kadar kaybeder. Örnek 9.000'lik masa: kazanan +36.000, 2. olan 0, diğerleri −9.000.
- **Ödül kuralı (Hazard 101):** son elin ortalık çarpanı geçerli. Örnek 25.000'lik masa ×6: kazanan +150.000, diğer herkes −150.000 (çip sıfırın altına inmez).
- Sıralama penceresi küçük yatay ekranlarda üst üste binmiyor; podyum solda, liste sağda.
- Klasik 101 kartı öne çıkarıldı (ışıltı, hareketli taşlar, "En popüler" rozeti).
- Oyunda bir oyuncuya dokununca bilgi kartı: isim, seviye, arkadaş ekle, hediye gönder.
- Her zaman yatay: telefon dik tutulsa da sahne döner; Android'de ilk dokunuşta tam ekran + yatay kilit denenir.
- Arka plan müziği: hicaz makamında, tarayıcıda üretilen saz + darbuka döngüsü. Menüdeki nota düğmesi ve oyun içi ☰ menüsünden açılıp kapanır.

## v2.2: Elmas, Market, görevler, rozetler
- **Elmas** ikinci para birimidir. Kazanma yolları: üst üste giriş (2. gün +5, 3. gün +8 … 7. günden sonra her gün +20), çarktaki iki nadir mavi dilim (10 ve 50 Elmas, toplam %3 şans), günlük görevlerin üçünü bitirmek (+5) ve rozetler.
- **Market** (menüdeki altın düğme ya da üstteki Elmas sayacı): 7 hareketli ıstaka teması (Buzul 250 → Elmas 7.500, üst seviyeler seviye ister) ve 6 sohbet çerçevesi (Gül 150 → Elmas 5.000). Satın alma iki dokunuşla onaylanır, alınan ürün hemen takılır.
- **Elmas paketleri** Market'te fiyatıyla görünür ama gerçek ödeme kapalıdır ("Yakında"). Açmak için bir ödeme sağlayıcısı (uygulama mağazası için Google Play / Apple, web için iyzico, PayTR ya da Stripe), sunucuda ödeme doğrulama ve Elmas bakiyesinin cihaz yerine sunucuda tutulması gerekir.
- **Günlük görevler:** her gün Türkiye saatiyle gece yarısı yenilenen 3 görev; çip ve XP verir.
- **Rozetler:** 14 rozet (bronz, gümüş, altın, elmas). Profilde hepsi ilerlemesiyle görünür; masada oyuncu kartında en iyi 6 rozet görünür.
- **elika58** kodu her girişte +100.000 çip verir.
- **batu42** kodu her girişte +500 Elmas verir.
- Kodların listesi yalnızca sunucuda, `promos.js` dosyasında durur; telefona gönderilmez.

## Hesaplar (sunucuda)
- Çip, Elmas, satın alınanlar, görevler, rozetler, seviye ve kod kullanımı sunucuda tutulur (`accounts.js`).
- Telefon her işlemi sunucuya bildirir, sunucu aynı kuralı kendi saatiyle uygular. Asıl bakiye sunucudakidir.
- Kalıcı kayıt: Render'da `UPSTASH_REDIS_REST_URL` ve `UPSTASH_REDIS_REST_TOKEN` ortam değişkenleri varsa Upstash Redis kullanılır.
  Yoksa sunucunun diskine yazılır; Render'ın ücretsiz planında bu kayıt sunucu yeniden başlayınca silinir.
- Google ile giriş için Render'da `GOOGLE_CLIENT_ID` tanımlanmalı.
- Reklam izle, çip kazan: günde 5 kez, her biri 2.000 çip. Android ve iPhone'da Google AdMob ödüllü reklamı, "Reklamı izle" düğmesine basılınca gösterilir.
- Testler: `npm test` (oyun kuralları + hesap testleri).
