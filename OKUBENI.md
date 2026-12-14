# 101 Okey — online, iPhone ve Android

Tarayıcıda çalışan, ana ekrana eklenince uygulama gibi tam ekran açılan bir 101 Okey.
4 kişilik online masa (5 haneli kod / davet bağlantısı); boş koltuklara bot oturur.

## Yeni (v2)
- **Hazard 101:** Her elde 3 renkli hazard taşı seçilir (Zümrüt +1, Safir +1, Yakut +2). Bu taşlar masaya açıldıkça ortalık çarpanı ×1'den ×8'e kadar büyür ve elin bütün puanları bununla katlanır. El bittiğinde elinde hazard taşı kalan oyuncuya taş başına 50 riziko cezası yazılır. Ayarlar `engine.js` içindeki `HAZARD` nesnesindedir.
- **Turnuva:** 4 kupa (Günlük, Usta, Hazard, haftalık Şampiyona). 16 kişilik eleme: çeyrek final, yarı final, final; her masadan ilk 2 üst tura çıkar. Giriş ücreti ve ödüller `profile.js` içindeki `TOURNEYS` ve `T_PRIZE` ayarlarındadır.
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
