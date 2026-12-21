/* App Store satın alma doğrulaması testleri: `node test-apple.js`
   Aşağıdaki sertifika zinciri ve anahtar YALNIZCA TEST içindir (kendi ürettiğimiz sahte kök);
   gerçek Apple kökü apple.js içinde parmak iziyle sabitlidir ve bu zinciri kabul etmez. */
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const Apple = require('./apple.js');
const Accounts = require('./accounts.js');
const P = require('./profile.js');

const X5C = ['MIIBwzCCAWigAwIBAgIUBqeP9DOEoaG8bSWD/iRFHyIYa1IwCgYIKoZIzj0EAwIwJDEiMCAGA1UEAwwZVGVzdCBXV0RSICh5YWxuaXpjYSB0ZXN0KTAgFw0yNjEyMjAyMjE2MDRaGA8yMTI2MTEyNjIyMTYwNFowKDEmMCQGA1UEAwwdVGVzdCBTdG9yZUtpdCAoeWFsbml6Y2EgdGVzdCkwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAAQoGVV0+9ox+aL1WgtuBy8dGS1KNepBlQ1pvnnpJZ7IJxgsrzYJKplKno4Sl4m0LnwYlOOJ5BMAPRwCnuohoF4mo3IwcDAMBgNVHRMBAf8EAjAAMA4GA1UdDwEB/wQEAwIHgDAQBgoqhkiG92NkBgsBBAIFADAdBgNVHQ4EFgQUO8pXvsChZl73Dsa7FpMbB8nhIeUwHwYDVR0jBBgwFoAULph3XtVDVJif7VIKaJGnXc5UvKgwCgYIKoZIzj0EAwIDSQAwRgIhALGH46u+DNz++RSk74zPyDtbmAxrNsj3mte+EHQe8ijXAiEAxaMwBnmBwrs0pvOWInLcr99DOpy4830h7rqj8h7udws=', 'MIIBxzCCAW2gAwIBAgIURgzI21ZbkDF2uiVboHijYMRTrtowCgYIKoZIzj0EAwIwJzElMCMGA1UEAwwcVGVzdCBSb290IENBICh5YWxuaXpjYSB0ZXN0KTAgFw0yNjEyMjAyMjE2MDRaGA8yMTI2MTEyNjIyMTYwNFowJDEiMCAGA1UEAwwZVGVzdCBXV0RSICh5YWxuaXpjYSB0ZXN0KTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABKfrCk7f/Ll55GDNzTjoWinpNpV5rLpz2MMnk4sW3LYBKuUmgEmr4/VxIcTc/zg1BwyWFmypEHz5QbAOdimBTOajeDB2MBIGA1UdEwEB/wQIMAYBAf8CAQAwDgYDVR0PAQH/BAQDAgEGMBAGCiqGSIb3Y2QGAgEEAgUAMB0GA1UdDgQWBBQumHde1UNUmJ/tUgpokaddzlS8qDAfBgNVHSMEGDAWgBRR1NR7zKsjrvWnS4MwXfeR+4nkGDAKBggqhkjOPQQDAgNIADBFAiBYzKv6vt1VEh4Ji2k4DpUuO3KQqBULexuH2hjOFCWdhwIhAOl62piZZtYNSb7dW+zQ3x9W38I35eaznyyIZ7g6Pz9H', 'MIIBlTCCATqgAwIBAgIUDE9lfRhAi8pBp2rBvfUPkOqFqTIwCgYIKoZIzj0EAwIwJzElMCMGA1UEAwwcVGVzdCBSb290IENBICh5YWxuaXpjYSB0ZXN0KTAgFw0yNjEyMjAyMjE2MDRaGA8yMTI2MTEyNjIyMTYwNFowJzElMCMGA1UEAwwcVGVzdCBSb290IENBICh5YWxuaXpjYSB0ZXN0KTBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABIChbqsmo9iq2hEJiRmw0fBnShSjHY2qRXm0WgRWCGEumXOEdo/G1CIi7Zkym5EO7ivO928JY7UvQdSymvgnZV+jQjBAMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMB0GA1UdDgQWBBRR1NR7zKsjrvWnS4MwXfeR+4nkGDAKBggqhkjOPQQDAgNJADBGAiEAkccn4kTFaYsU4joXl5/DsyITGIskyAe6LOx0f8RzG00CIQD4A8m3QAUJLRDhEiep9ThDOrgWyNx0XStOhvMyWCeBVw=='];
const LEAF_KEY = "-----BEGIN PRIVATE KEY-----\nMIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgLy+V2wqP+KDVMKVI\nlDFFS7V79ntPQtx4gxSe8SKd5rehRANCAAQoGVV0+9ox+aL1WgtuBy8dGS1KNepB\nlQ1pvnnpJZ7IJxgsrzYJKplKno4Sl4m0LnwYlOOJ5BMAPRwCnuohoF4m\n-----END PRIVATE KEY-----\n";
const OTHER_KEY = "-----BEGIN PRIVATE KEY-----\nMIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgRCzKMEZRYG2Bo2fl\n6yd6M5htLQaLxnQZUM7vWR+6W/ihRANCAATNVBEl83l4aZm47nhcSJeWluoSipMz\n8LI3e3P6i9y4KCIT98JiNeB0IxtXYouAjvpdJaRQg+9fPOXH5D1hgQfb\n-----END PRIVATE KEY-----\n";
const ROOT_FP = new crypto.X509Certificate(Buffer.from(X5C[2], 'base64')).fingerprint256;
const b64u = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function jws(payload, opts = {}) {
  const head = b64u(JSON.stringify({ alg: 'ES256', x5c: opts.x5c || X5C }));
  const body = b64u(JSON.stringify(payload));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: opts.key || LEAF_KEY, dsaEncoding: 'ieee-p1363' });
  return head + '.' + body + '.' + b64u(sig);
}
const tx = (o) => Object.assign({ transactionId: '2000000123456789', originalTransactionId: '2000000123456789', bundleId: 'com.alaz.okey101', productId: 'cip_100k',
  type: 'Consumable', quantity: 1, environment: 'Sandbox', signedDate: Date.now(), purchaseDate: Date.now() }, o);

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; } catch (e) { console.error('BAŞARISIZ:', name); throw e; } };

(async () => {
  const A = Apple.create({}, { rootFingerprint: ROOT_FP });
  await test('doğru zincir ve imza kabul edilir', async () => {
    const v = A.check(jws(tx()));
    assert.ok(v); assert.strictEqual(v.productId, 'cip_100k'); assert.strictEqual(v.transactionId, '2000000123456789');
  });
  await test('gerçek Apple kökü sabitliyken sahte kök reddedilir', async () => {
    assert.strictEqual(Apple.create({}).check(jws(tx())), null);
  });
  await test('başka anahtarla imza, bozuk içerik, eksik zincir ve başka uygulama reddedilir', async () => {
    assert.strictEqual(A.check(jws(tx(), { key: OTHER_KEY })), null);
    const t = jws(tx()).split('.');
    t[1] = b64u(JSON.stringify(tx({ productId: 'cip_5m' })));
    assert.strictEqual(A.check(t.join('.')), null);
    assert.strictEqual(A.check(jws(tx(), { x5c: [X5C[0], X5C[2], X5C[2]] })), null);
    assert.strictEqual(A.check(jws(tx(), { x5c: X5C.slice(0, 2) })), null);
    assert.strictEqual(A.check(jws(tx({ bundleId: 'com.baska.oyun' }))), null);
    assert.strictEqual(A.check('abc.def'), null);
  });
  await test('hesap etiketi UUID biçiminde ve sabit', async () => {
    const u = Apple.accountUuid('uABCDEF123');
    assert.match(u, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.strictEqual(u, Apple.accountUuid('uABCDEF123'));
    assert.notStrictEqual(u, Apple.accountUuid('uABCDEF124'));
  });
  await test('hesapta çip bir kez yüklenir, Elmas paketi Elmas verir, başka hesap ve iade reddedilir', async () => {
    const S = Accounts.create({ store: Accounts.memoryStore(), env: {}, play: null, apple: A });
    const a = await S.open({ uid: 'uIOSIOSIOS01', local: P.newProfile({ name: 'İpek', uid: 'uIOSIOSIOS01' }) });
    const b = await S.open({ uid: 'uIOSIOSIOS02', local: P.newProfile({ name: 'Can', uid: 'uIOSIOSIOS02' }) });
    const c0 = a.body.profile.chips;
    const tok = jws(tx({ appAccountToken: Apple.accountUuid('uIOSIOSIOS01') }));
    let r = await S.buy({ uid: 'uIOSIOSIOS01', key: a.body.key, platform: 'ios', productId: 'cip_100k', token: tok });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.granted, 100000); assert.strictEqual(r.body.done, true);
    assert.strictEqual(r.body.profile.chips, c0 + 100000);
    r = await S.buy({ uid: 'uIOSIOSIOS01', key: a.body.key, platform: 'ios', productId: 'cip_100k', token: tok });
    assert.strictEqual(r.body.granted, 0); assert.strictEqual(r.body.done, true); assert.strictEqual(r.body.profile.chips, c0 + 100000);
    r = await S.buy({ uid: 'uIOSIOSIOS02', key: b.body.key, platform: 'ios', productId: 'cip_100k', token: tok });
    assert.strictEqual(r.status, 403);
    const tok2 = jws(tx({ transactionId: '2000000999', appAccountToken: Apple.accountUuid('uIOSIOSIOS02') }));
    r = await S.buy({ uid: 'uIOSIOSIOS02', key: b.body.key, platform: 'ios', productId: 'cip_1m', token: tok2 });
    assert.strictEqual(r.status, 400); assert.strictEqual(r.body.done, true);
    const tok3 = jws(tx({ transactionId: '2000000998', revocationDate: Date.now() }));
    r = await S.buy({ uid: 'uIOSIOSIOS02', key: b.body.key, platform: 'ios', productId: 'cip_100k', token: tok3 });
    assert.strictEqual(r.status, 402);
    r = await S.buy({ uid: 'uIOSIOSIOS02', key: 'yanlis', platform: 'ios', productId: 'cip_100k', token: tok2 });
    assert.strictEqual(r.status, 403);
    const fake = jws(tx({ transactionId: '2000000997' }), { key: OTHER_KEY });
    r = await S.buy({ uid: 'uIOSIOSIOS02', key: b.body.key, platform: 'ios', productId: 'cip_100k', token: fake });
    assert.strictEqual(r.status, 400); assert.strictEqual(r.body.done, false);
    const gems0 = (await S.open({ uid: 'uIOSIOSIOS02', key: b.body.key })).body.profile.gems, chips0 = b.body.profile.chips;
    const tokG = jws(tx({ transactionId: '2000000555', productId: 'elmas_1.400', appAccountToken: Apple.accountUuid('uIOSIOSIOS02') }));
    r = await S.buy({ uid: 'uIOSIOSIOS02', key: b.body.key, platform: 'ios', productId: 'elmas_1.400', token: tokG });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.gems, 1400); assert.strictEqual(r.body.granted, 0);
    assert.strictEqual(r.body.profile.gems, gems0 + 1400); assert.strictEqual(r.body.profile.chips, chips0);
    assert.strictEqual(S.buyIosReady(), true);
  });
  console.log('App Store testleri geçti:', passed);
})().catch((e) => { console.error(e); process.exit(1); });
