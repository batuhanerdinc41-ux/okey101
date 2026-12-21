// App Store Connect API ile bu çalışmaya özel Apple Distribution sertifikası ve App Store profili oluşturur / siler.
// Neden: Arşivde otomatik imza (geliştirme kimliği, kayıtlı cihaz ister) ile elle verilen Apple Distribution
// çakışıyordu ("conflicting provisioning settings"). Burada imza baştan elle (Manual) yapılır, bulut imzasına bağlı kalınmaz.
// Kullanım:
//   node asc-imza.js olustur <p8> <Key ID> <Issuer ID> <bundle id> <csr.pem> <çıktı klasörü> <profil adı>
//   node asc-imza.js sil     <p8> <Key ID> <Issuer ID> <çıktı klasörü>
// "olustur": <klasör>/dagitim.cer (DER), <klasör>/profil.mobileprovision, <klasör>/kimlikler.json yazar.
const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');
const [cmd, file, kid, iss, ...rest] = process.argv.slice(2);
const b64u = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'ES256', kid, typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: fs.readFileSync(file, 'utf8'), dsaEncoding: 'ieee-p1363' });
  return head + '.' + body + '.' + b64u(sig);
}
function api(method, p, payload) {
  return new Promise((resolve, reject) => {
    const data = payload ? JSON.stringify(payload) : null;
    const req = https.request('https://api.appstoreconnect.apple.com' + p, {
      method, headers: Object.assign({ Authorization: 'Bearer ' + jwt() }, data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
    }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        let j = null; try { j = d ? JSON.parse(d) : null; } catch (e) { /* boş yanıt */ }
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(j);
        const m = j && j.errors ? j.errors.map((e) => `${e.title}: ${e.detail}`).join(' | ') : d.slice(0, 300);
        reject(new Error(`${method} ${p} -> ${res.statusCode} ${m}`));
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
async function olustur() {
  const [bundle, csrFile, dir, name] = rest;
  fs.mkdirSync(dir, { recursive: true });
  const b = await api('GET', '/v1/bundleIds?limit=200&filter[identifier]=' + encodeURIComponent(bundle));
  const hit = (b.data || []).find((x) => x.attributes.identifier === bundle);
  if (!hit) throw new Error(`${bundle} Identifiers bölümünde kayıtlı değil.`);
  // Apple ile giriş: kimlikte "Sign in with Apple" açık olmalı, yoksa profile girmez (açıksa dokunulmaz)
  try {
    const caps = await api('GET', '/v1/bundleIds/' + hit.id + '/bundleIdCapabilities');
    if (!(caps.data || []).some((c) => c.attributes && c.attributes.capabilityType === 'APPLE_ID_AUTH')) {
      await api('POST', '/v1/bundleIdCapabilities', { data: { type: 'bundleIdCapabilities',
        attributes: { capabilityType: 'APPLE_ID_AUTH', settings: [{ key: 'APPLE_ID_AUTH_APP_CONSENT', options: [{ key: 'PRIMARY_APP_CONSENT' }] }] },
        relationships: { bundleId: { data: { type: 'bundleIds', id: hit.id } } } } });
      console.log('Sign in with Apple yeteneği açıldı.');
    }
  } catch (e) { console.log('::warning::Sign in with Apple yeteneği açılamadı; Identifiers > ' + bundle + ' içinde elle işaretle. ' + e.message); }
  const cert = await api('POST', '/v1/certificates', { data: { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent: fs.readFileSync(csrFile, 'utf8') } } });
  const certId = cert.data.id;
  fs.writeFileSync(path.join(dir, 'kimlikler.json'), JSON.stringify({ certId }));   // sonradan silinebilsin
  fs.writeFileSync(path.join(dir, 'dagitim.cer'), Buffer.from(cert.data.attributes.certificateContent, 'base64'));
  const prof = await api('POST', '/v1/profiles', { data: { type: 'profiles', attributes: { name, profileType: 'IOS_APP_STORE' },
    relationships: { bundleId: { data: { type: 'bundleIds', id: hit.id } }, certificates: { data: [{ type: 'certificates', id: certId }] } } } });
  fs.writeFileSync(path.join(dir, 'profil.mobileprovision'), Buffer.from(prof.data.attributes.profileContent, 'base64'));
  fs.writeFileSync(path.join(dir, 'kimlikler.json'), JSON.stringify({ certId, profileId: prof.data.id, profileUuid: prof.data.attributes.uuid, profileName: prof.data.attributes.name }));
  console.log('Sertifika ve profil oluşturuldu:', prof.data.attributes.name);
}
async function sil() {
  const f = path.join(rest[0], 'kimlikler.json');
  if (!fs.existsSync(f)) return;
  const k = JSON.parse(fs.readFileSync(f, 'utf8'));
  // Dağıtım sertifikası sayısı sınırlı: çalışma bitince hem profil hem sertifika silinir
  if (k.profileId) await api('DELETE', '/v1/profiles/' + k.profileId).catch((e) => console.error(e.message));
  if (k.certId) await api('DELETE', '/v1/certificates/' + k.certId).catch((e) => console.error(e.message));
  console.log('Geçici sertifika ve profil silindi');
}
(cmd === 'olustur' ? olustur() : cmd === 'sil' ? sil() : Promise.reject(new Error('komut: olustur | sil')))
  .catch((e) => { console.error('::error::' + e.message); process.exit(1); });
