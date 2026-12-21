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
const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8')
  .replace('<script src="engine.js"></script>', `<script>window.OKEY_SERVER=${JSON.stringify(server)};</script>\n<script src="engine.js"></script>`);
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('www hazır:', files.length, 'dosya, sunucu', server);
