// Oyunun web dosyalarını www klasörüne kopyalar. Uygulama bu dosyaları telefondan açar,
// sunucuya (hesap, online masa, reklam ödülü) https://okey101-tuqa.onrender.com üzerinden bağlanır.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const out = path.join(__dirname, '..', 'www');
const files = ['index.html', 'style.css', 'kart.css', 'tavla.css', 'app.js', 'engine.js', 'bot.js', 'room.js', 'profile.js', 'kart-engine.js', 'kart.js', 'tavla.js', 'tavla-ui.js', 'oyun-online.js', 'oyun-online.css', 'lobi.js', 'lobi.css',
  'manifest.json', 'logo.webp', 'icon-180.png', 'icon-512.png', 'gizlilik.html', 'kosullar.html'];
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of files) fs.copyFileSync(path.join(root, f), path.join(out, f));
// Sunucu adresi: OKEY_SERVER ortam değişkeniyle değiştirilebilir
const server = process.env.OKEY_SERVER || 'https://okey101-tuqa.onrender.com/';
// Gerçek AdMob ödüllü reklam birimleri (verilmezse Google'ın deneme birimi; iPhone'da reklam bölümü gizli kalır)
const ads = {};
if (process.env.OKEY_ADMOB_REWARDED) ads.OKEY_ADMOB_REWARDED = process.env.OKEY_ADMOB_REWARDED;
if (process.env.OKEY_ADMOB_REWARDED_IOS) ads.OKEY_ADMOB_REWARDED_IOS = process.env.OKEY_ADMOB_REWARDED_IOS;
// iPhone girişi: Google ve Facebook yalnızca derlemede Info.plist ayarı yazıldıysa açılır (yoksa SDK uygulamayı kapatır)
if (process.env.GOOGLE_IOS_CLIENT_ID) ads.OKEY_GOOGLE_IOS = process.env.GOOGLE_IOS_CLIENT_ID;
if (process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_CLIENT_TOKEN) ads.OKEY_FB_IOS = process.env.FACEBOOK_APP_ID;
const adJs = Object.entries(ads).map(([k, v]) => `window.${k}=${JSON.stringify(v)};`).join('');
const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
  .replace('<script src="engine.js"></script>', `<script>window.OKEY_SERVER=${JSON.stringify(server)};${adJs}</script>\n<script src="engine.js"></script>`);
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('www hazır:', files.length, 'dosya, sunucu', server);
