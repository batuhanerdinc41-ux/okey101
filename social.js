/* Apple, Facebook ve uygulama içi Google girişinin sunucu doğrulaması.
   Apple ve Facebook (Limited Login) kimlik belirteci RS256 imzalı JWT'dir: imza, sağlayıcının yayımladığı
   açık anahtarlarla (JWKS) doğrulanır; iss, aud ve süre kontrol edilir. Facebook'un normal girişinde
   (Android) erişim belirteci Facebook'a sorulur (debug_token, uygulama gizli anahtarıyla). */
'use strict';
const https = require('https');
const crypto = require('crypto');

function getJson(url, timeout = 6000) {
  return new Promise((resolve) => {
    const req = https.get(url, { timeout }, (r) => {
      let d = '';
      r.on('data', (c) => { d += c; if (d.length > 200000) r.destroy(); });
      r.on('end', () => { try { resolve({ status: r.statusCode, body: JSON.parse(d) }); } catch { resolve(null); } });
      r.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

const b64json = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

// Açık anahtarlar 6 saat önbellekte; bilinmeyen anahtar kimliği gelirse bir kez yeniden indirilir
function makeJwks(url, fetcher = getJson) {
  let keys = null, at = 0;
  async function load(force) {
    if (!force && keys && Date.now() - at < 6 * 3600000) return keys;
    const r = await fetcher(url);
    if (r && r.status === 200 && r.body && Array.isArray(r.body.keys)) { keys = r.body.keys; at = Date.now(); }
    return keys || [];
  }
  return async function key(kid) {
    let k = (await load(false)).find((x) => x.kid === kid);
    if (!k && Date.now() - at > 60000) k = (await load(true)).find((x) => x.kid === kid);
    return k || null;
  };
}

// JWT doğrula: imza RS256, iss listede, aud listede, süresi geçmemiş. Geçerliyse içeriği döner.
async function verifyJwt(token, { key, issuers, audiences, now = Date.now() }) {
  if (typeof token !== 'string' || token.length > 8000) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let h, p;
  try { h = b64json(parts[0]); p = b64json(parts[1]); } catch { return null; }
  if (!h || h.alg !== 'RS256' || !p) return null;
  const jwk = await key(h.kid);
  if (!jwk) return null;
  let ok = false;
  try {
    const pub = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), pub, Buffer.from(parts[2], 'base64url'));
  } catch { ok = false; }
  if (!ok) return null;
  const auds = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (!issuers.includes(p.iss) || !auds.some((a) => audiences.includes(a))) return null;
  if (!(Number(p.exp) * 1000 > now) || !p.sub) return null;
  return p;
}

function create(env = process.env, opts = {}) {
  const fetcher = opts.fetcher || getJson;
  const APPLE_IDS = String(env.APPLE_CLIENT_IDS || 'com.alaz.okey101').split(',').map((s) => s.trim()).filter(Boolean);
  const FB_ID = String(env.FACEBOOK_APP_ID || '').trim();
  const FB_SECRET = String(env.FACEBOOK_APP_SECRET || '').trim();
  const FB_TOKEN = String(env.FACEBOOK_CLIENT_TOKEN || '').trim();
  const appleKey = opts.appleKey || makeJwks('https://appleid.apple.com/auth/keys', fetcher);
  const fbKey = opts.fbKey || makeJwks('https://limited.facebook.com/.well-known/oauth/openid/jwks/', fetcher);

  async function apple(idToken) {
    const p = await verifyJwt(idToken, { key: appleKey, issuers: ['https://appleid.apple.com'], audiences: APPLE_IDS });
    return p ? { sub: p.sub, email: p.email || '' } : null;
  }

  // Facebook: iPhone'da izin verilmediyse Limited Login kimlik belirteci (JWT), diğer durumlarda erişim belirteci
  async function facebook({ idToken, accessToken }) {
    if (!FB_ID) return null;
    if (idToken) {
      const p = await verifyJwt(idToken, { key: fbKey, issuers: ['https://www.facebook.com', 'https://limited.facebook.com'], audiences: [FB_ID] });
      return p ? { sub: p.sub, name: p.given_name || p.name || '' } : null;
    }
    if (typeof accessToken !== 'string' || !accessToken || accessToken.length > 4000 || !FB_SECRET) return null;
    const dbg = await fetcher('https://graph.facebook.com/debug_token?input_token=' + encodeURIComponent(accessToken)
      + '&access_token=' + encodeURIComponent(FB_ID + '|' + FB_SECRET));
    const d = dbg && dbg.status === 200 && dbg.body && dbg.body.data;
    if (!d || !d.is_valid || String(d.app_id) !== FB_ID || !d.user_id) return null;
    const me = await fetcher('https://graph.facebook.com/me?fields=id,first_name,name&access_token=' + encodeURIComponent(accessToken));
    const m = me && me.status === 200 && me.body && String(me.body.id) === String(d.user_id) ? me.body : {};
    return { sub: String(d.user_id), name: m.first_name || m.name || '' };
  }

  return {
    apple, facebook,
    facebookConfig: () => (FB_ID && FB_SECRET && FB_TOKEN ? { appId: FB_ID, clientToken: FB_TOKEN } : null),
  };
}

module.exports = { create, verifyJwt, makeJwks };
