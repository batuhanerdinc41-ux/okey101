/* Google Play satın alma doğrulaması (sunucu tarafı).
   Telefondan gelen satın alma jetonu Google Play Developer API'ye sorulur; çip yalnızca Google "ödendi" derse verilir.
   Ortam değişkenleri (Render > Environment):
     GOOGLE_PLAY_SERVICE_ACCOUNT  Play Console'a bağlı hizmet hesabının JSON anahtarı (düz JSON ya da base64)
     PLAY_PACKAGE                 uygulamanın paket adı (varsayılan com.alaz.okey101) */
'use strict';
const crypto = require('crypto');
const https = require('https');

function request(method, url, body, headers) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({ method, hostname: u.hostname, path: u.pathname + u.search, headers: Object.assign({ 'Content-Length': body ? Buffer.byteLength(body) : 0 }, headers), timeout: 10000 }, (res) => {
      let d = '';
      res.on('data', (c) => { d += c; if (d.length > 200000) res.destroy(); });
      res.on('end', () => { let j = null; try { j = d ? JSON.parse(d) : {}; } catch {} resolve({ status: res.statusCode, json: j }); });
    });
    req.on('timeout', () => req.destroy(new Error('zaman aşımı')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function readAccount(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  if (!s.startsWith('{')) { try { s = Buffer.from(s, 'base64').toString('utf8'); } catch { return null; } }
  try { const j = JSON.parse(s); return j.client_email && j.private_key ? j : null; } catch { return null; }
}

const b64u = (x) => Buffer.from(x).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

function create(env, http = request) {
  const sa = readAccount(env.GOOGLE_PLAY_SERVICE_ACCOUNT);
  if (!sa) return null;
  const pkg = env.PLAY_PACKAGE || 'com.alaz.okey101';
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  let cached = null;
  async function accessToken() {
    const t = Math.floor(Date.now() / 1000);
    if (cached && cached.exp - 60 > t) return cached.token;
    const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: tokenUri, iat: t, exp: t + 3600 }));
    const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + claim), sa.private_key).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const body = 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig;
    const r = await http('POST', tokenUri, body, { 'Content-Type': 'application/x-www-form-urlencoded' });
    if (r.status !== 200 || !r.json || !r.json.access_token) throw new Error('Google erişim anahtarı alınamadı (' + r.status + ')');
    cached = { token: r.json.access_token, exp: t + (r.json.expires_in || 3600) };
    return cached.token;
  }
  const base = (productId, token) => `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(pkg)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}`;
  return {
    pkg,
    // { purchaseState: 0 ödendi | 1 iptal | 2 bekliyor, consumptionState: 0 | 1, orderId, obfuscatedExternalAccountId, purchaseType }
    async get(productId, token) {
      const r = await http('GET', base(productId, token), null, { Authorization: 'Bearer ' + (await accessToken()) });
      if (r.status === 404 || r.status === 400 || r.status === 410) return null;
      if (r.status !== 200) throw new Error('Google Play doğrulaması başarısız (' + r.status + ')');
      return r.json;
    },
    async consume(productId, token) {
      const r = await http('POST', base(productId, token) + ':consume', '', { Authorization: 'Bearer ' + (await accessToken()) });
      if (r.status !== 200 && r.status !== 204) throw new Error('Google Play consume başarısız (' + r.status + ')');
      return true;
    },
  };
}

module.exports = { create, readAccount };
