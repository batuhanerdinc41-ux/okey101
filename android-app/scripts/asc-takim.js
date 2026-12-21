// App Store Connect API anahtarıyla Team ID'yi bulur (APPLE_TEAM_ID gizli bilgisi verilmediyse).
// Kayıtlı paket kimliğinin (Bundle ID) "seedId" alanı, kişisel hesaplarda Team ID'nin kendisidir.
// Kullanım: node asc-takim.js <p8 dosyası> <Key ID> <Issuer ID> <bundle id>
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const [file, kid, iss, bundle] = process.argv.slice(2);
const b64u = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const now = Math.floor(Date.now() / 1000);
const head = b64u(JSON.stringify({ alg: 'ES256', kid, typ: 'JWT' }));
const body = b64u(JSON.stringify({ iss, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' }));
const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: fs.readFileSync(file, 'utf8'), dsaEncoding: 'ieee-p1363' });
const jwt = head + '.' + body + '.' + b64u(sig);
const url = 'https://api.appstoreconnect.apple.com/v1/bundleIds?limit=200&filter[identifier]=' + encodeURIComponent(bundle);
https.get(url, { headers: { Authorization: 'Bearer ' + jwt } }, (res) => {
  let d = '';
  res.on('data', (c) => (d += c));
  res.on('end', () => {
    if (res.statusCode !== 200) { console.error(`App Store Connect API yanıtı ${res.statusCode}. Anahtar bilgileri (Key ID, Issuer ID, .p8) doğru mu?`); process.exit(1); }
    const hit = (JSON.parse(d).data || []).find((x) => x.attributes && x.attributes.identifier === bundle);
    if (!hit || !hit.attributes.seedId) { console.error(`${bundle} Identifiers bölümünde kayıtlı değil. developer.apple.com > Identifiers > + ile kaydet.`); process.exit(1); }
    process.stdout.write(hit.attributes.seedId);
  });
}).on('error', (e) => { console.error('App Store Connect API erişilemedi: ' + e.message); process.exit(1); });
