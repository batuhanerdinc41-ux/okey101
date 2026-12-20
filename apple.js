/* App Store satın alma doğrulaması (sunucu tarafı, iPhone uygulaması).
   iPhone, StoreKit 2'nin imzalı işlem kaydını (JWS) gönderir. Sunucu imzayı Apple'ın sertifika zinciriyle
   kendisi doğrular; Apple'a istek atmaz, anahtar ya da hesap bilgisi gerekmez.
   Zincir: yaprak (App Store imzası) ← ara sertifika (Apple WWDR) ← Apple Root CA - G3.
   Kök sertifika, Apple'ın yayımladığı SHA-256 parmak iziyle sabitlenir.
   Ortam değişkeni (isteğe bağlı): APPLE_BUNDLE_ID (varsayılan com.alaz.okey101) */
'use strict';
const crypto = require('crypto');

// Apple Root CA - G3, SHA-256 (Apple'ın güven deposu listesinden)
const APPLE_ROOT_G3 = '63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79';
const OID_LEAF = '1.2.840.113635.100.6.11.1';   // App Store işlem imzası
const OID_MID = '1.2.840.113635.100.6.2.1';     // Apple WWDR ara sertifikası

const b64u = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// OID'i DER kodlamasında arar (uzantının sertifikada bulunup bulunmadığını anlamak yeterli)
function oidDer(oid) {
  const p = oid.split('.').map(Number);
  const out = [40 * p[0] + p[1]];
  for (const n of p.slice(2)) {
    const b = [n & 0x7f];
    let v = Math.floor(n / 128);
    while (v > 0) { b.unshift((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
    out.push(...b);
  }
  return Buffer.concat([Buffer.from([0x06, out.length]), Buffer.from(out)]);
}
const hasOid = (cert, oid) => cert.raw.includes(oidDer(oid));

// Bir JWS'i doğrular ve içindeki bilgiyi döner. Hata varsa null.
function verifyJws(jws, opts = {}) {
  const rootFp = (opts.rootFingerprint || APPLE_ROOT_G3).toUpperCase();
  const parts = String(jws || '').split('.');
  if (parts.length !== 3) return null;
  let head, body;
  try { head = JSON.parse(b64u(parts[0]).toString('utf8')); body = JSON.parse(b64u(parts[1]).toString('utf8')); } catch { return null; }
  if (!head || head.alg !== 'ES256' || !Array.isArray(head.x5c) || head.x5c.length !== 3) return null;
  let leaf, mid, root;
  try { [leaf, mid, root] = head.x5c.map((c) => new crypto.X509Certificate(Buffer.from(c, 'base64'))); } catch { return null; }
  if (root.fingerprint256.toUpperCase() !== rootFp) return null;
  if (!root.verify(root.publicKey) || !mid.verify(root.publicKey) || !leaf.verify(mid.publicKey)) return null;
  if (!mid.ca || !root.ca) return null;
  if (!opts.skipOid && (!hasOid(leaf, OID_LEAF) || !hasOid(mid, OID_MID))) return null;
  // sertifikalar imza anında geçerli olmalı
  const at = Number(body && body.signedDate) || Date.now();
  for (const c of [leaf, mid, root]) if (at < Date.parse(c.validFrom) || at > Date.parse(c.validTo)) return null;
  const okSig = crypto.verify('sha256', Buffer.from(parts[0] + '.' + parts[1]), { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' }, b64u(parts[2]));
  return okSig ? body : null;
}

// Oyuncu kimliğinden StoreKit'in istediği biçimde (UUID) sabit bir hesap etiketi üretir.
// Telefon da aynısını hesaplar (app.js iosAccountToken).
function accountUuid(uid) {
  const h = crypto.createHash('sha256').update('alaz-okey:' + String(uid)).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function create(env = {}, opts = {}) {
  const bundleId = env.APPLE_BUNDLE_ID || 'com.alaz.okey101';
  return {
    bundleId,
    // { ok, transactionId, productId, environment, revoked, accountToken } ya da null (imza/uygulama tutmuyor)
    check(jws) {
      const t = verifyJws(jws, opts);
      if (!t || t.bundleId !== bundleId) return null;
      return {
        transactionId: String(t.transactionId || ''),
        originalTransactionId: String(t.originalTransactionId || ''),
        productId: String(t.productId || ''),
        type: String(t.type || ''),
        environment: String(t.environment || ''),
        accountToken: String(t.appAccountToken || '').toLowerCase(),
        revoked: !!t.revocationDate,
        quantity: Number(t.quantity) || 1,
      };
    },
  };
}

module.exports = { create, verifyJws, accountUuid, APPLE_ROOT_G3 };
