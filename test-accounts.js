/* Sunucudaki hesap testleri: `node test-accounts.js` */
'use strict';
const assert = require('assert');
const P = require('./profile.js');
const Accounts = require('./accounts.js');

let t = Date.UTC(2026, 11, 14, 9, 0, 0);
const clock = () => t;
const A = Accounts.create({ store: Accounts.memoryStore(), now: clock, env: {} });
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; };

(async () => {
  await test('ilk bağlantıda telefondaki ilerleme hesaba taşınır, anahtar verilir', async () => {
    const local = P.newProfile({ name: 'Ali', uid: 'uAAAAAAAAAA1' });
    local.chips = 54321; local.gems = 70; local.xp = 900; local.pic = 3;
    const r = await A.open({ uid: local.uid, local }, '1.1.1.1');
    assert.strictEqual(r.status, 200); assert.ok(r.body.key && r.body.created);
    assert.strictEqual(r.body.profile.chips, 54321); assert.strictEqual(r.body.profile.gems, 70); assert.strictEqual(r.body.profile.pic, 3);
    // ikinci kez anahtarsız açmak reddedilir, anahtarla açılır ve telefondaki değer dikkate alınmaz
    const bad = await A.open({ uid: local.uid, local: Object.assign({}, local, { chips: 9e9 }) });
    assert.strictEqual(bad.status, 403);
    const good = await A.open({ uid: local.uid, key: r.body.key, local: Object.assign({}, local, { chips: 9e9 }) });
    assert.strictEqual(good.body.profile.chips, 54321);
    global.K1 = r.body.key;
  });
  await test('taşımada üst sınır var', async () => {
    const local = P.newProfile({ name: 'Hile', uid: 'uBBBBBBBBBB1' });
    local.chips = 9e12; local.gems = 9e9;
    const r = await A.open({ uid: local.uid, local });
    assert.strictEqual(r.body.profile.chips, 2000000); assert.strictEqual(r.body.profile.gems, 20000);
  });
  const uid = 'uAAAAAAAAAA1';
  const act = (acts) => A.act({ uid, key: global.K1, acts });
  await test('günlük bonus sunucu saatiyle bir kez', async () => {
    const r = await act([{ f: 'claimDaily', a: [0] }, { f: 'claimDaily', a: [0] }]);
    assert.ok(r.body.results[0] > 0); assert.strictEqual(r.body.results[1], 0);
    assert.strictEqual(r.body.profile.chips, 54321 + r.body.results[0]);
  });
  await test('bilinmeyen işlem ve yanlış anahtar işe yaramaz', async () => {
    const before = (await act([])).body.profile.chips;
    const r = await act([{ f: 'chips', a: [1e9] }, { f: '__proto__', a: [] }, { f: 'constructor', a: [] }]);
    assert.deepStrictEqual(r.body.results, [null, null, null]); assert.strictEqual(r.body.profile.chips, before);
    const bad = await A.act({ uid, key: 'yanlis', acts: [{ f: 'claimRescue' }] });
    assert.strictEqual(bad.status, 403);
  });
  await test('maç: giriş ücreti düşer, çok hızlı biten maç kayıp sayılır, normal maç ödenir', async () => {
    let p = (await act([])).body.profile;
    const c0 = p.chips;
    let r = await act([{ f: 'beginMatch', a: [1000, 'X'] }, { f: 'settleMatch', a: [{ totals: [-500, 100, 200, 300], me: 0, esli: false, hazard: 0 }] }]);
    assert.strictEqual(r.body.results[1], null); assert.strictEqual(r.body.profile.chips, c0 - 1000); assert.strictEqual(r.body.profile.activeMatch, null);
    r = await act([{ f: 'beginMatch', a: [1000, 'Y'] }]);
    t += 5 * 60000;
    r = await act([{ f: 'settleMatch', a: [{ totals: [-500, 100, 200, 300], me: 0, esli: false, hazard: 0 }] }]);
    assert.ok(r.body.results[0].won); assert.strictEqual(r.body.profile.chips, c0 - 1000 + 1000 * P.WIN_X);
    // çipinden büyük masaya oturamaz
    r = await act([{ f: 'beginMatch', a: [1e8, 'Z'] }]);
    assert.strictEqual(r.body.results[0], null); assert.strictEqual(r.body.profile.activeMatch, null);
  });
  await test('market: Elmas sunucuda düşer, olmayan ürün giyilemez', async () => {
    const r = await act([{ f: 'equip', a: ['rack', 'gold'] }, { f: 'buyItem', a: ['rack', 'buzul'] }]);
    assert.strictEqual(r.body.results[0], false);
    assert.strictEqual(r.body.profile.rack, 'ceviz');
  });
  await test('çark: sonuç sunucuda, günde bir kez', async () => {
    const r1 = await A.wheel({ uid, key: global.K1 });
    assert.strictEqual(r1.status, 200); assert.ok(r1.body.result.prize > 0);
    const r2 = await A.wheel({ uid, key: global.K1 });
    assert.strictEqual(r2.status, 429);
  });
  await test('kodlar sunucuda: elika58 her seferinde, yanlış kod çalışmaz', async () => {
    const c0 = (await act([])).body.profile.chips;
    let r = await A.promo({ uid, key: global.K1, code: 'ELIKA58' });
    assert.ok(r.body.result.ok); assert.strictEqual(r.body.profile.chips, c0 + 100000);
    r = await A.promo({ uid, key: global.K1, code: 'elika58' });
    assert.strictEqual(r.body.profile.chips, c0 + 200000);
    r = await A.promo({ uid, key: global.K1, code: 'batu42' });
    assert.ok(r.body.result.ok); assert.strictEqual(r.body.result.gems, 500);
    r = await A.promo({ uid, key: global.K1, code: 'yok' });
    assert.strictEqual(r.body.result.ok, false);
  });
  await test('reklam: en az 15 saniye izlenmeli, günde 5 kez', async () => {
    let s = await A.adStart({ uid, key: global.K1 });
    assert.ok(s.body.nonce);
    let c = await A.adClaim({ uid, key: global.K1, nonce: s.body.nonce });
    assert.strictEqual(c.status, 400);                       // hemen istenemez
    const c0 = (await act([])).body.profile.chips;
    for (let i = 0; i < P.AD_DAILY; i++) {
      s = await A.adStart({ uid, key: global.K1 });
      t += P.AD_WATCH * 1000;
      c = await A.adClaim({ uid, key: global.K1, nonce: s.body.nonce });
      assert.strictEqual(c.status, 200, JSON.stringify(c.body));
      assert.strictEqual(c.body.profile.chips, c0 + P.AD_REWARD * (i + 1));
    }
    s = await A.adStart({ uid, key: global.K1 });
    assert.strictEqual(s.status, 429);
    t += 24 * 3600000;                                       // ertesi gün yenilenir
    s = await A.adStart({ uid, key: global.K1 });
    assert.strictEqual(s.status, 200);
    c = await A.adClaim({ uid, key: global.K1, nonce: 'baska' });
    assert.strictEqual(c.status, 400);
  });
  await test('Google: misafir hesap Google hesabına taşınır, başka telefondan aynı hesap açılır', async () => {
    const before = (await act([])).body.profile;
    const g = await A.linkGoogle({ sub: '1234567890', name: 'Ali Veli', email: 'a@b.c' }, { uid, key: global.K1 });
    assert.strictEqual(g.status, 200); assert.ok(g.body.moved);
    assert.strictEqual(g.body.uid, 'g1234567890'); assert.strictEqual(g.body.profile.chips, before.chips); assert.strictEqual(g.body.profile.provider, 'google');
    const old = await A.act({ uid, key: global.K1, acts: [] });
    assert.strictEqual(old.status, 409);
    const g2 = await A.linkGoogle({ sub: '1234567890', name: 'Ali Veli' }, {});
    assert.ok(g2.body.existing); assert.strictEqual(g2.body.profile.chips, before.chips);
    const r = await A.act({ uid: 'g1234567890', key: g2.body.key, acts: [{ f: 'setName', a: ['Batu'] }] });
    assert.strictEqual(r.body.profile.name, 'Batu');
    const r1 = await A.act({ uid: 'g1234567890', key: g.body.key, acts: [] });   // eski telefonun anahtarı da çalışır
    assert.strictEqual(r1.status, 200);
    const fake = await A.open({ uid: 'g999999999', local: P.newProfile({ name: 'X', uid: 'g999999999' }) });
    assert.strictEqual(fake.status, 403);
  });
  await test('turnuva: telefon ve sunucu aynı tohumla aynı eşleşmeyi üretir', async () => {
    const def = P.TOURNEYS[0];
    const local = P.newProfile({ name: 'Tur', uid: 'uCCCCCCCCCC1' });
    local.chips = 1e6; local.gems = 300;
    const o = await A.open({ uid: local.uid, local });
    const k = o.body.key;
    const mine = P.normalize(JSON.parse(JSON.stringify(o.body.profile)));
    P.tourneyStart(mine, def, t, P.seeded(777));
    const r = await A.act({ uid: local.uid, key: k, acts: [{ f: 'tourneyStart', a: [def.id, 777] }] });
    assert.deepStrictEqual(r.body.profile.tourney.field, mine.tourney.field);
    assert.deepStrictEqual(r.body.profile.tourney.table, mine.tourney.table);
    assert.strictEqual(r.body.profile.chips, mine.chips);
  });
  await test('turnuva masası sunucuda: hamle süresi 60 sn, katlamalı/katlamasız ve yardımlı/yardımsız oyuncunun seçimi', async () => {
    const def = P.TOURNEYS[0];
    const local = P.newProfile({ name: 'Tur2', uid: 'uCCCCCCCCCC2' });
    local.chips = 1e6; local.gems = 300;
    const o = await A.open({ uid: local.uid, local });
    const key = o.body.key;
    const r = await A.act({ uid: local.uid, key, acts: [{ f: 'tourneyStart', a: [def.id, 778] }] });
    const tk = `${r.body.profile.tourney.id}:${r.body.profile.tourney.key}:${r.body.profile.tourney.stage}`;
    let s = await A.soloStart({ uid: local.uid, key, options: { tourney: tk, katlamali: true, yardimli: false } }, 'T1');
    assert.strictEqual(s.status, 200);
    assert.strictEqual(s.body.options.turnTime, 60); assert.strictEqual(s.body.options.katlamali, true); assert.strictEqual(s.body.options.yardimli, false);
    s = await A.soloStart({ uid: local.uid, key, options: { tourney: tk } }, 'T2');
    assert.strictEqual(s.body.options.turnTime, 60); assert.strictEqual(s.body.options.katlamali, false); assert.strictEqual(s.body.options.yardimli, true);
  });
  await test('kayıt kalıcı depoya yazılır: sunucu yeniden başlasa da hesap durur (dosya deposu)', async () => {
    const os = require('os'), fs = require('fs'), path = require('path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'okey-acct-'));
    const S = Accounts.makeStore({ DATA_DIR: dir });
    assert.strictEqual(S.kind, 'file');
    const X = Accounts.create({ store: S, now: clock, env: {} });
    const local = P.newProfile({ name: 'Kalıcı', uid: 'uDDDDDDDDDD1' });
    local.chips = 7777;
    const o = await X.open({ uid: local.uid, local });
    await X.act({ uid: local.uid, key: o.body.key, acts: [{ f: 'claimDaily' }] });
    await X.flush();
    const Y = Accounts.create({ store: Accounts.makeStore({ DATA_DIR: dir }), now: clock, env: {} });
    const r = await Y.act({ uid: local.uid, key: o.body.key, acts: [] });
    assert.strictEqual(r.status, 200); assert.ok(r.body.profile.chips > 7777);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await test('Upstash ayarı varsa Upstash deposu seçilir', async () => {
    assert.strictEqual(Accounts.makeStore({ UPSTASH_REDIS_REST_URL: 'https://x.upstash.io', UPSTASH_REDIS_REST_TOKEN: 't' }).kind, 'upstash');
  });
  await test('veritabanı değişince eski anahtarla gelen telefona boş hesap açılmaz, ilerlemesiyle yeniden açılır', async () => {
    const X = Accounts.create({ store: Accounts.memoryStore(), now: clock, env: {} });
    const local = P.newProfile({ name: 'Eski', uid: 'uEEEEEEEEEE1' });
    local.chips = 333000; local.gems = 900;
    const r1 = await X.open({ uid: local.uid, key: 'eski-anahtar' });
    assert.strictEqual(r1.status, 404); assert.ok(r1.body.missing);
    assert.strictEqual(await X.peek(local.uid, 'eski-anahtar'), null);
    const r2 = await X.open({ uid: local.uid, local });
    assert.ok(r2.body.key); assert.strictEqual(r2.body.profile.chips, 333000); assert.strictEqual(r2.body.profile.name, 'Eski');
    const r3 = await X.open({ uid: 'uEEEEEEEEEE2' });
    assert.strictEqual(r3.status, 400);
  });
  await test('hatalı sürümde anahtarsız açılan boş kayıt telefondan geri alınabilir', async () => {
    const st = Accounts.memoryStore();
    const bugT = Date.UTC(2026, 11, 14, 11, 40);
    const X = Accounts.create({ store: st, now: () => bugT, env: {} });
    const uid = 'uFFFFFFFFFF1';
    await st.set('acct:' + uid, { uid, keys: ['kayip'], prof: P.newProfile({ uid }), meta: { created: bugT } });
    const local = P.newProfile({ uid }); local.chips = 5000;
    const r = await X.open({ uid, local });
    assert.ok(r.body.key, 'yeni anahtar verilmeli');
    await X.flush();
    const old = await st.get('acct:' + uid);
    assert.ok(old.keys.length === 1 && old.keys[0] !== 'kayip');
    // oynanmış kayıt geri alınamaz
    const uid2 = 'uFFFFFFFFFF2', pr = P.newProfile({ uid: uid2 }); pr.chips = 12000;
    await st.set('acct:' + uid2, { uid: uid2, keys: ['x'], prof: pr, meta: { created: bugT } });
    const r2 = await X.open({ uid: uid2, local: P.newProfile({ uid: uid2 }) });
    assert.strictEqual(r2.status, 403);
  });
  await test('hesabımı sil: yanlış anahtarla silinmez, doğru anahtarla silinir', async () => {
    const local = P.newProfile({ name: 'Sil', uid: 'uSILSILSIL01' });
    const r = await A.open({ uid: local.uid, local });
    const bad = await A.remove({ uid: local.uid, key: 'yanlis' });
    assert.notStrictEqual(bad.status, 200);
    const ok = await A.remove({ uid: local.uid, key: r.body.key });
    assert.strictEqual(ok.status, 200); assert.ok(ok.body.deleted);
    const again = await A.open({ uid: local.uid, key: r.body.key });
    assert.ok(again.status !== 200 || again.body.created, 'silinen hesap geri gelmemeli');
  });
  await test('botlu masa sunucuda: ücret düşer, telefon kendi sonucunu yazamaz, sonucu sunucu öder', async () => {
    const local = P.newProfile({ name: 'Solo', uid: 'uSOLOSOLO001' });
    const o = await A.open({ uid: local.uid, local });
    const key = o.body.key, c0 = o.body.profile.chips;
    const s = await A.soloStart({ uid: local.uid, key, options: { stake: 1000, table: 0, rounds: 5 } }, 'S1');
    assert.strictEqual(s.status, 200); assert.strictEqual(s.body.profile.chips, c0 - 1000);
    // telefondan gelen sonuç yok sayılır
    t += 10 * 60000;
    const cheat = await A.act({ uid: local.uid, key, acts: [{ f: 'settleMatch', a: [{ totals: [-900, 100, 200, 300], me: 0, esli: false, hazard: 0 }] }] });
    assert.strictEqual(cheat.body.results[0], null); assert.strictEqual(cheat.body.profile.chips, c0 - 1000);
    // ara el: çip değişmez, XP gelir
    const g = { result: { winner: 1 }, hazard: null };
    let h = await A.soloHand(local.uid, 'S1', { status: 'roundEnd', game: g, totals: [50, 0, 80, 90], options: { stake: 1000 } });
    assert.strictEqual(h.profile.chips, c0 - 1000); assert.strictEqual(h.reward.match, null);
    // başka masanın kodu maçı ödeyemez
    h = await A.soloHand(local.uid, 'BASKA', { status: 'matchEnd', game: { result: { winner: 0 }, hazard: null }, totals: [-500, 100, 200, 300], options: { stake: 1000 } });
    assert.strictEqual(h.reward.match, null); assert.strictEqual(h.profile.chips, c0 - 1000);
    h = await A.soloHand(local.uid, 'S1', { status: 'matchEnd', game: { result: { winner: 0 }, hazard: null }, totals: [-500, 100, 200, 300], options: { stake: 1000 } });
    assert.ok(h.reward.match && h.reward.match.won); assert.strictEqual(h.profile.chips, c0 + 1000 * P.WIN_X);
    assert.strictEqual(h.profile.activeMatch, null);
    // ikinci kez ödenmez
    const h2 = await A.soloHand(local.uid, 'S1', { status: 'matchEnd', game: { result: { winner: 0 }, hazard: null }, totals: [-500, 100, 200, 300], options: { stake: 1000 } });
    assert.strictEqual(h2.reward.match, null); assert.strictEqual(h2.profile.chips, h.profile.chips);
    // masadan kalkan ücreti yakar, sunucu kapanırsa iade alır
    const c1 = h.profile.chips;
    await A.soloStart({ uid: local.uid, key, options: { stake: 1000, table: 0 } }, 'S2');
    assert.strictEqual(await A.soloEnd(local.uid, 'S2', false) <= 0, true);
    let pk = (await A.act({ uid: local.uid, key, acts: [] })).body.profile;
    assert.strictEqual(pk.chips, c1 - 1000); assert.strictEqual(pk.activeMatch, null);
    await A.soloStart({ uid: local.uid, key, options: { stake: 1000, table: 0 } }, 'S3');
    await A.soloEnd(local.uid, 'S3', true);
    pk = (await A.act({ uid: local.uid, key, acts: [] })).body.profile;
    assert.strictEqual(pk.chips, c1 - 1000);
    // anahtarsız masa açılmaz
    const bad = await A.soloStart({ uid: local.uid, key: 'yanlis', options: { stake: 1000, table: 0 } }, 'S4');
    assert.strictEqual(bad.status, 403);
  });
  await test('gerçek parayla çip: Google onaylarsa bir kez verilir, başka hesap ve bekleyen ödeme çip almaz', async () => {
    const google = new Map(), consumed = [];
    const play = {
      async get(id, tok) { const g = google.get(tok); return g && g.id === id ? Object.assign({}, g.v) : null; },
      async consume(id, tok) { consumed.push(tok); google.get(tok).v.consumptionState = 1; return true; },
    };
    const B = Accounts.create({ store: Accounts.memoryStore(), now: clock, env: {}, play });
    const a = await B.open({ uid: 'uBUYBUYBUY01', local: P.newProfile({ uid: 'uBUYBUYBUY01' }) });
    const b = await B.open({ uid: 'uBUYBUYBUY02', local: P.newProfile({ uid: 'uBUYBUYBUY02' }) });
    const c0 = a.body.profile.chips;
    google.set('jeton-odendi-0001', { id: 'cip_1m', v: { purchaseState: 0, consumptionState: 0, orderId: 'GPA.1', obfuscatedExternalAccountId: 'u-uBUYBUYBUY01' } });
    let r = await B.buy({ uid: 'uBUYBUYBUY01', key: a.body.key, productId: 'cip_1m', token: 'jeton-odendi-0001' });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.granted, 1000000); assert.strictEqual(r.body.profile.chips, c0 + 1000000);
    assert.deepStrictEqual(consumed, ['jeton-odendi-0001']);
    // aynı jeton ikinci kez çip vermez
    r = await B.buy({ uid: 'uBUYBUYBUY01', key: a.body.key, productId: 'cip_1m', token: 'jeton-odendi-0001' });
    assert.strictEqual(r.body.granted, 0); assert.strictEqual(r.body.profile.chips, c0 + 1000000);
    // başka hesap aynı jetonu kullanamaz
    r = await B.buy({ uid: 'uBUYBUYBUY02', key: b.body.key, productId: 'cip_1m', token: 'jeton-odendi-0001' });
    assert.strictEqual(r.status, 409); assert.strictEqual(r.body.profile.chips, b.body.profile.chips);
    // başka hesaba ait satın alma
    google.set('jeton-baskasi-001', { id: 'cip_100k', v: { purchaseState: 0, consumptionState: 0, obfuscatedExternalAccountId: 'u-uBUYBUYBUY01' } });
    r = await B.buy({ uid: 'uBUYBUYBUY02', key: b.body.key, productId: 'cip_100k', token: 'jeton-baskasi-001' });
    assert.strictEqual(r.status, 403);
    // bekleyen ve iptal ödeme, yanlış ürün, uydurma jeton
    google.set('jeton-bekliyor-01', { id: 'cip_100k', v: { purchaseState: 2, consumptionState: 0 } });
    r = await B.buy({ uid: 'uBUYBUYBUY02', key: b.body.key, productId: 'cip_100k', token: 'jeton-bekliyor-01' });
    assert.ok(r.body.pending); assert.strictEqual(r.body.profile.chips, b.body.profile.chips);
    r = await B.buy({ uid: 'uBUYBUYBUY01', key: a.body.key, productId: 'cip_5m', token: 'jeton-odendi-0001' });
    assert.strictEqual(r.status, 404); assert.strictEqual(r.body.profile.chips, c0 + 1000000);
    r = await B.buy({ uid: 'uBUYBUYBUY02', key: b.body.key, productId: 'cip_5m', token: 'uydurma-jeton-123' });
    assert.strictEqual(r.status, 404);
    r = await B.buy({ uid: 'uBUYBUYBUY02', key: 'yanlis', productId: 'cip_100k', token: 'jeton-bekliyor-01' });
    assert.strictEqual(r.status, 403);
    // doğrulama ayarlı değilse satış kapalı
    const N = Accounts.create({ store: Accounts.memoryStore(), now: clock, env: {}, play: null });
    const n = await N.open({ uid: 'uBUYBUYBUY03', local: P.newProfile({ uid: 'uBUYBUYBUY03' }) });
    r = await N.buy({ uid: 'uBUYBUYBUY03', key: n.body.key, productId: 'cip_100k', token: 'jeton-odendi-0001' });
    assert.strictEqual(r.status, 503);
  });
  await test('gerçek parayla çip: tüketme başarısız olursa sunucu tekrar dener, çip ikinci kez verilmez; çoklu adet', async () => {
    const google = new Map(); let fails = 2; const tries = [];
    const play = {
      async get(id, tok) { const g = google.get(tok); return g && g.id === id ? Object.assign({}, g.v) : null; },
      async consume(id, tok) { tries.push(tok); if (fails-- > 0) throw new Error('Google yok'); google.get(tok).v.consumptionState = 1; return true; },
    };
    const B = Accounts.create({ store: Accounts.memoryStore(), now: clock, env: {}, play, retryMs: [5, 5, 5, 5] });
    const a = await B.open({ uid: 'uBUYRETRY001', local: P.newProfile({ uid: 'uBUYRETRY001' }) });
    const c0 = a.body.profile.chips;
    google.set('jeton-tuketme-01', { id: 'cip_100k', v: { purchaseState: 0, consumptionState: 0, quantity: 3, obfuscatedExternalAccountId: 'u-uBUYRETRY001' } });
    let r = await B.buy({ uid: 'uBUYRETRY001', key: a.body.key, productId: 'cip_100k', token: 'jeton-tuketme-01' });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.granted, 300000); assert.strictEqual(r.body.consumed, false);
    await new Promise((res) => setTimeout(res, 60));
    assert.strictEqual(google.get('jeton-tuketme-01').v.consumptionState, 1, 'arka planda tüketilmeli');
    assert.strictEqual(tries.length, 3);
    r = await B.buy({ uid: 'uBUYRETRY001', key: a.body.key, productId: 'cip_100k', token: 'jeton-tuketme-01' });
    assert.strictEqual(r.body.granted, 0); assert.strictEqual(r.body.profile.chips, c0 + 300000); assert.ok(r.body.done);
  });
  await test('gerçek parayla Elmas: Google onaylarsa Elmas bir kez yüklenir, çip değişmez', async () => {
    const google = new Map();
    const play = {
      async get(id, tok) { const g = google.get(tok); return g && g.id === id ? Object.assign({}, g.v) : null; },
      async consume(id, tok) { google.get(tok).v.consumptionState = 1; return true; },
    };
    const B = Accounts.create({ store: Accounts.memoryStore(), now: clock, env: {}, play });
    const a = await B.open({ uid: 'uBUYGEMS0001', local: P.newProfile({ uid: 'uBUYGEMS0001' }) });
    const c0 = a.body.profile.chips, g0 = a.body.profile.gems;
    assert.ok(P.GEM_PACKS.some((g) => g.id === 'elmas_650'));
    google.set('jeton-elmas-0001', { id: 'elmas_650', v: { purchaseState: 0, consumptionState: 0, obfuscatedExternalAccountId: 'u-uBUYGEMS0001' } });
    let r = await B.buy({ uid: 'uBUYGEMS0001', key: a.body.key, productId: 'elmas_650', token: 'jeton-elmas-0001' });
    assert.strictEqual(r.status, 200); assert.strictEqual(r.body.gems, 650); assert.strictEqual(r.body.granted, 0);
    assert.strictEqual(r.body.profile.gems, g0 + 650); assert.strictEqual(r.body.profile.chips, c0);
    r = await B.buy({ uid: 'uBUYGEMS0001', key: a.body.key, productId: 'elmas_650', token: 'jeton-elmas-0001' });
    assert.strictEqual(r.body.gems, 0); assert.strictEqual(r.body.profile.gems, g0 + 650);
    r = await B.buy({ uid: 'uBUYGEMS0001', key: a.body.key, productId: 'kese', token: 'jeton-elmas-0001' });
    assert.strictEqual(r.status, 400);
  });
  await test('Google Play hizmet hesabı: JWT imzalanır, erişim anahtarıyla satın alma sorulur', async () => {
    const { privateKey, publicKey } = require('crypto').generateKeyPairSync('rsa', { modulusLength: 2048 });
    const sa = { client_email: 'okey@proje.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.googleapis.com/token' };
    const calls = [];
    const http = async (method, url, body, headers) => {
      calls.push({ method, url, headers });
      if (url === sa.token_uri) {
        const jwt = new URLSearchParams(body).get('assertion').split('.');
        const okSig = require('crypto').verify('RSA-SHA256', Buffer.from(jwt[0] + '.' + jwt[1]), publicKey, Buffer.from(jwt[2], 'base64url'));
        const claim = JSON.parse(Buffer.from(jwt[1], 'base64url'));
        assert.ok(okSig); assert.strictEqual(claim.scope, 'https://www.googleapis.com/auth/androidpublisher');
        return { status: 200, json: { access_token: 'erisim', expires_in: 3600 } };
      }
      assert.strictEqual(headers.Authorization, 'Bearer erisim');
      return { status: 200, json: { purchaseState: 0, consumptionState: 0 } };
    };
    const play = require('./play.js').create({ GOOGLE_PLAY_SERVICE_ACCOUNT: Buffer.from(JSON.stringify(sa)).toString('base64') }, http);
    const v = await play.get('cip_100k', 'tok');
    assert.strictEqual(v.purchaseState, 0);
    assert.ok(calls[1].url.includes('/applications/com.alaz.okey101/purchases/products/cip_100k/tokens/tok'));
    await play.consume('cip_100k', 'tok');
    assert.ok(calls.pop().url.endsWith(':consume'));
    assert.strictEqual(calls.filter((c) => c.url === sa.token_uri).length, 1, 'erişim anahtarı önbellekte tutulmalı');
  });
  await test('engelleme hesaba yazılır; şikayet kaydedilir, yalnızca yönetici görür', async () => {
    const store = Accounts.memoryStore();
    const B = Accounts.create({ store, now: clock, env: { ADMIN_EMAIL: 'patron@ornek.com' } });
    const o = await B.open({ uid: 'uRRRRRRRRRR1', local: P.newProfile({ name: 'Rapor', uid: 'uRRRRRRRRRR1' }) });
    const bact = (acts) => B.act({ uid: 'uRRRRRRRRRR1', key: o.body.key, acts });
    const r = await bact([{ f: 'block', a: ['ABCD-1234', 'Kötü'] }, { f: 'block', a: ['bozuk', 'x'] }]);
    assert.deepStrictEqual(r.body.profile.blocked, [{ fc: 'ABCD-1234', name: 'Kötü' }]);
    const u = await bact([{ f: 'unblock', a: ['ABCD-1234'] }]);
    assert.deepStrictEqual(u.body.profile.blocked, []);
    const rep = await B.report({ uid: 'uRRRRRRRRRR1', key: o.body.key, fc: 'WXYZ-9876', name: 'Kaba', text: '*** ne oynuyorsun', reason: 'kufur', room: 'AB12' });
    assert.strictEqual(rep.status, 200);
    assert.strictEqual((await B.report({ uid: 'uRRRRRRRRRR1', key: 'yanlis', fc: 'WXYZ-9876' })).status, 403);
    assert.strictEqual((await B.report({ uid: 'uRRRRRRRRRR1', key: o.body.key, fc: 'kotu' })).status, 400);
    const saved = await store.get('reports');
    assert.strictEqual(saved.length, 1); assert.strictEqual(saved[0].target.fc, 'WXYZ-9876'); assert.strictEqual(saved[0].reason, 'kufur');
    assert.strictEqual((await B.reports({ uid: 'uRRRRRRRRRR1', key: o.body.key })).status, 403, 'sıradan oyuncu şikayetleri göremez');
    // yönetici: Google ile giren, e-postası ADMIN_EMAIL olan hesap
    const adm = P.newProfile({ name: 'Batu', uid: 'uMMMMMMMMMM1' });
    const oa = await B.open({ uid: adm.uid, local: adm });
    await B.flush();
    const rec = await store.get('acct:' + adm.uid);
    rec.prof.provider = 'google'; rec.prof.email = 'Patron@ornek.com';
    await store.set('acct:' + adm.uid, rec);
    const C = Accounts.create({ store, now: clock, env: { ADMIN_EMAIL: 'patron@ornek.com' } });
    const again = await C.open({ uid: adm.uid, key: oa.body.key });
    assert.strictEqual(again.body.admin, true);
    const list = await C.reports({ uid: adm.uid, key: oa.body.key });
    assert.strictEqual(list.body.reports.length, 1); assert.strictEqual(list.body.reports[0].reasonText, 'Küfür / hakaret');
    const done = await C.reports({ uid: adm.uid, key: oa.body.key, remove: list.body.reports[0].id });
    assert.strictEqual(done.body.reports.length, 0);
  });
  await test('sohbet süzgeci küfrü yıldızlar, sıradan sözlere dokunmaz', async () => {
    const Room = require('./room.js');
    assert.strictEqual(Room.cleanChat('amk ne oynuyorsun'), '*** ne oynuyorsun');
    assert.strictEqual(Room.cleanChat('S1KT1R git'), '****** git');
    for (const ok of ['iyi oyunlar', 'sıkıldım', 'götür şu taşı', 'Amin', 'canım sıktı', 'sıkıntı yok', 'Ananas']) assert.strictEqual(Room.cleanChat(ok), ok);
  });
  console.log(`${passed} hesap testi geçti.`);
})().catch((e) => { console.error(e); process.exit(1); });
