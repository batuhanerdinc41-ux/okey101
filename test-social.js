// Apple / Facebook girişi: JWT doğrulama ve hesap kimliği testleri (ağ yok, sahte anahtar)
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const { verifyJwt, create } = require('./social.js');
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = Object.assign(publicKey.export({ format: 'jwk' }), { kid: 'k1' });
const key = async (kid) => (kid === 'k1' ? jwk : null);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function sign(p, kid = 'k1', pk = privateKey) {
  const h = b64({ alg: 'RS256', kid }), b = b64(p);
  return h + '.' + b + '.' + crypto.sign('RSA-SHA256', Buffer.from(h + '.' + b), pk).toString('base64url');
}
const exp = Math.floor(Date.now() / 1000) + 600;
const AP = { iss: 'https://appleid.apple.com', aud: 'com.alaz.okey101', sub: '001234.abc.0001', exp, email: 'x@privaterelay.appleid.com' };
(async () => {
  let n = 0;
  const opt = { key, issuers: ['https://appleid.apple.com'], audiences: ['com.alaz.okey101'] };
  assert.strictEqual((await verifyJwt(sign(AP), opt)).sub, AP.sub); n++;
  assert.strictEqual(await verifyJwt(sign(Object.assign({}, AP, { aud: 'baska' })), opt), null); n++;
  assert.strictEqual(await verifyJwt(sign(Object.assign({}, AP, { exp: 1 })), opt), null); n++;
  assert.strictEqual(await verifyJwt(sign(Object.assign({}, AP, { iss: 'https://evil' })), opt), null); n++;
  assert.strictEqual(await verifyJwt(sign(AP, 'k2'), opt), null); n++;
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  assert.strictEqual(await verifyJwt(sign(AP, 'k1', other), opt), null); n++;
  const s = create({ FACEBOOK_APP_ID: '123', FACEBOOK_APP_SECRET: 'sec', FACEBOOK_CLIENT_TOKEN: 'ct' }, {
    appleKey: key, fbKey: key,
    fetcher: async (u) => (u.includes('debug_token') ? (u.includes('input_token=iyi') ? { status: 200, body: { data: { is_valid: true, app_id: '123', user_id: '555' } } } : { status: 200, body: { data: { is_valid: false } } })
      : { status: 200, body: { id: '555', first_name: 'Ali' } }),
  });
  assert.strictEqual((await s.apple(sign(AP))).sub, AP.sub); n++;
  assert.deepStrictEqual(await s.facebook({ accessToken: 'iyi' }), { sub: '555', name: 'Ali' }); n++;
  assert.strictEqual(await s.facebook({ accessToken: 'kotu' }), null); n++;
  const fbJwt = sign({ iss: 'https://www.facebook.com', aud: '123', sub: '777', exp, given_name: 'Ayşe' });
  assert.strictEqual((await s.facebook({ idToken: fbJwt })).sub, '777'); n++;
  assert.deepStrictEqual(s.facebookConfig(), { appId: '123', clientToken: 'ct' }); n++;
  assert.strictEqual(create({}).facebookConfig(), null); n++;
  // Hesap: Apple ve Facebook kimliği ayrı hesaplar açar, misafir ilerlemesi taşınır, aynı kimlik aynı hesaba döner
  const Accounts = require('./accounts.js');
  const acc = Accounts.create ? Accounts.create({}, { play: null }) : null;
  if (acc && acc.linkSocial) {
    const a1 = await acc.linkSocial('apple', { sub: AP.sub, name: 'Elma' }, {});
    assert.strictEqual(a1.status, 200); assert.ok(/^a/.test(a1.body.uid)); assert.strictEqual(a1.body.profile.provider, 'apple'); n++;
    const a2 = await acc.linkSocial('apple', { sub: AP.sub }, {});
    assert.strictEqual(a2.body.uid, a1.body.uid); assert.ok(a2.body.existing); n++;
    const f1 = await acc.linkSocial('facebook', { sub: '555', name: 'Ali' }, {});
    assert.ok(/^f/.test(f1.body.uid)); assert.notStrictEqual(f1.body.uid, a1.body.uid); n++;
    assert.strictEqual((await acc.linkSocial('twitter', { sub: '1' }, {})).status, 400); n++;
  } else throw new Error('accounts.create bulunamadı');
  console.log('Sosyal giriş testleri geçti: ' + n);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
