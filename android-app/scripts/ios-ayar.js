// "cap sync ios" sonrası yalnızca iPhone uygulamasına giden ayarlar.
// App Store satın almaları sunucu çipi yükleyene kadar StoreKit'te bitirilmez (yarıda kalırsa uygulama açılınca yeniden denenir).
// Android'in ayarı değişmesin diye ortak capacitor.config.json'a değil, iOS kopyasına yazılır.
const fs = require('fs');
const path = require('path');
const f = path.join(__dirname, '..', 'ios', 'App', 'App', 'capacitor.config.json');
const c = JSON.parse(fs.readFileSync(f, 'utf8'));
c.plugins = c.plugins || {};
c.plugins.NativePurchases = Object.assign({}, c.plugins.NativePurchases, { autoFinishTransactions: false });
fs.writeFileSync(f, JSON.stringify(c, null, '\t') + '\n');
console.log('iOS ayarı yazıldı: NativePurchases.autoFinishTransactions = false');
