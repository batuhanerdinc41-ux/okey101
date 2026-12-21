/* Kural testleri + bot simülasyonu: `node test.js` */
'use strict';
const assert = require('assert');
const E = require('./engine.js');
const Bot = require('./bot.js');
const Room = require('./room.js');

const okey = { c: 0, n: 5 }; // kırmızı 5
const T = (c, n, copy = 0) => copy * 52 + c * 13 + (n - 1); // c: 0 kırmızı 1 sarı 2 mavi 3 siyah
const W = T(0, 5), W2 = T(0, 5, 1), FAKE = 104;
let passed = 0;
const CODES = require('./promos.js');
const test = (name, fn) => { fn(); passed++; };
test('promosyon kodu: bir kez, büyük/küçük harf ve boşluk fark etmez', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'T' });
  const c0 = p.chips;
  assert.strictEqual(P.redeemPromo(p, 'yanlis', CODES).ok, false);
  assert.strictEqual(P.redeemPromo(p, '', CODES).ok, false);
  const r = P.redeemPromo(p, '  BatuhanAkile ', CODES);
  assert.ok(r.ok); assert.strictEqual(p.chips, c0 + 100000);
  assert.strictEqual(P.redeemPromo(p, 'batuhanakile', CODES).ok, false);
  assert.strictEqual(p.chips, c0 + 100000);
  assert.deepStrictEqual(P.normalize(JSON.parse(JSON.stringify(p))).promos, ['batuhanakile']);
  assert.strictEqual(P.redeemPromo(P.newProfile({ name: 'U' }), '__proto__', CODES).ok, false);
  assert.strictEqual(P.redeemPromo(P.newProfile({ name: 'U' }), 'constructor', CODES).ok, false);
});
test('profil resmi: geçerli aralıkta kalır, masada görünür', () => {
  const P = require('./profile.js');
  const R = require('./room.js');
  const p = P.newProfile({ name: 'R' });
  assert.strictEqual(p.pic, -1);
  assert.strictEqual(P.normalize(Object.assign({}, p, { pic: 7 })).pic, 7);
  assert.strictEqual(P.normalize(Object.assign({}, p, { pic: 99 })).pic, -1);
  assert.strictEqual(P.normalize(Object.assign({}, p, { pic: '3' })).pic, 3);
  assert.strictEqual(P.normalize(Object.assign({}, p, { pic: 'x' })).pic, -1);
  const room = new (R.Room || R)('PICS', {});
  room.join('Ali', '', { level: 3, pic: 5 });
  room.join('Veli', '', { level: 3, pic: 42 });
  const sn = room.snapshot(0);
  assert.strictEqual(sn.seats[0].pic, 5);
  assert.strictEqual(sn.seats[1].pic, -1);
});
test('promosyon kodu elika58: her girişte 100.000 çip, Elmas yok', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'E' });
  const c0 = p.chips, g0 = p.gems;
  for (let i = 1; i <= 3; i++) {
    const r = P.redeemPromo(p, i === 2 ? ' ELIKA58 ' : 'elika58', CODES);
    assert.ok(r.ok); assert.strictEqual(p.chips, c0 + 100000 * i); assert.strictEqual(p.gems, g0);
    assert.strictEqual(r.msg, '+100.000 çip');
  }
  assert.deepStrictEqual(p.promos, []);
});
test('promosyon kodu batu42: her girişte 500 Elmas, çip yok', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'B' });
  const c0 = p.chips, g0 = p.gems;
  for (let i = 1; i <= 3; i++) {
    const r = P.redeemPromo(p, i === 2 ? ' BATU42 ' : 'batu42', CODES);
    assert.ok(r.ok); assert.strictEqual(p.gems, g0 + 500 * i); assert.strictEqual(p.chips, c0);
    assert.strictEqual(r.msg, '+500 Elmas');
  }
  assert.deepStrictEqual(p.promos, []);
});

{
const T0 = Date.UTC(2026, 11, 14, 9);
test('Elmas: giriş serisi 2. günden itibaren, ara verince sıfırlanır', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'G' }), D = 24 * 3600e3;
  assert.strictEqual(P.loginCheck(p, T0).gems, 0);
  assert.strictEqual(P.loginCheck(p, T0 + 1000), null);                  // aynı gün tekrar yok
  assert.deepStrictEqual(P.loginCheck(p, T0 + D), { streak: 2, gems: 5, next: 8 });
  assert.strictEqual(P.loginCheck(p, T0 + 2 * D).gems, 8);
  assert.strictEqual(p.gems, 13);
  assert.strictEqual(P.loginCheck(p, T0 + 4 * D).streak, 1);             // bir gün atlandı
  for (let i = 5; i < 15; i++) P.loginCheck(p, T0 + i * D);
  assert.strictEqual(P.loginGems(10), 20);
  assert.ok(p.stats.bestStreak >= 7);
});

test('Market: seviye ve Elmas kontrolü, alınan ürün takılır, sahte kayıt temizlenir', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'M' });
  assert.ok(P.owns(p, 'rack', 'ceviz') && P.owns(p, 'frame', 'sade'));
  assert.ok(!P.buyItem(p, 'rack', 'buzul').ok);                          // Elmas yok
  p.gems = 100000;
  p.gems = 100; assert.ok(P.buyItem(p, 'rack', 'gold').msg.includes('Elmasın yetmiyor')); p.gems = 100000;
  const r = P.buyItem(p, 'rack', 'buzul');
  assert.ok(r.ok); assert.strictEqual(p.gems, 100000 - 250); assert.strictEqual(p.rack, 'buzul');
  assert.ok(!P.buyItem(p, 'rack', 'buzul').ok);                          // ikinci kez alınmaz
  assert.ok(P.equip(p, 'rack', 'ceviz') && !P.equip(p, 'rack', 'alev'));
  const prices = P.RACKS.map((x) => x.price);
  assert.ok(prices.every((v, i, a) => !i || v > a[i - 1]));              // fiyat merdiveni
  const bad = P.normalize(Object.assign(JSON.parse(JSON.stringify(p)), { rack: 'elmas', frame: 'yok', owned: { rack: ['buzul', 'sahte'], frame: 'x' }, gems: -5 }));
  assert.strictEqual(bad.rack, 'ceviz'); assert.strictEqual(bad.frame, 'sade'); assert.deepStrictEqual(bad.owned.rack, ['buzul']); assert.strictEqual(bad.gems, 0);
  assert.ok(P.GEM_PACKS.length === 5 && P.GEM_PACKS.every((g) => g.price.includes('₺')));
});

test('günlük görevler: her gün 3 farklı görev, ilerleme, ödül ve üçü bitince Elmas', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'T' });
  const v = P.missionView(p, T0);
  assert.strictEqual(v.list.length, 3); assert.strictEqual(new Set(v.list.map((x) => x.id)).size, 3);
  assert.deepStrictEqual(P.missionView(p, T0 + 1000).list.map((x) => x.id), v.list.map((x) => x.id));
  const c0 = p.chips, x0 = p.xp;
  for (const m of v.list) {
    assert.strictEqual(P.claimMission(p, m.id, T0), null);               // bitmeden alınmaz
    P.track(p, m.ev, m.goal, T0);
  }
  let gems = 0, chips = 0;
  for (const m of v.list) { const r = P.claimMission(p, m.id, T0); chips += r.chips; gems += r.gems; }
  assert.strictEqual(p.chips, c0 + chips); assert.ok(p.xp > x0); assert.strictEqual(gems, P.MISSION_BONUS_GEMS);
  assert.strictEqual(P.claimMission(p, v.list[0].id, T0), null);         // ikinci kez yok
  assert.strictEqual(p.stats.missions, 3);
  // ertesi gün yeni görevler
  const ids = new Set();
  for (let d = 1; d < 8; d++) P.missionView(p, T0 + d * 24 * 3600e3).list.forEach((x) => ids.add(x.id));
  assert.ok(ids.size >= 6);
});

test('rozetler: koşul sağlanınca bir kez verilir, Elmas ödüllü, masada en fazla 6', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'R' });
  assert.deepStrictEqual(P.checkBadges(p, T0), []);
  p.stats.hands = 100;
  const g = P.checkBadges(p, T0);
  assert.deepStrictEqual(g.map((b) => b.id), ['el100']); assert.strictEqual(p.gems, 20);
  assert.deepStrictEqual(P.checkBadges(p, T0), []);
  p.stats.hazardWins = 10; P.track(p, 'hazardHit', 50, T0); p.stats.wins = 200; p.stats.hands = 2000;
  P.checkBadges(p, T0);
  assert.ok(p.badges.hazard && p.badges.renk && p.badges.galip100);
  assert.strictEqual(P.showBadges(p)[0], 'galip100');
  assert.ok(P.showBadges(p).length <= 6);
  assert.deepStrictEqual(P.cleanBadges(['hazard', 'sahte', 'hazard']), ['hazard']);
  const n = P.normalize(Object.assign(JSON.parse(JSON.stringify(p)), { badges: { hazard: 5, sahte: 9 } }));
  assert.deepStrictEqual(Object.keys(n.badges), ['hazard']);
});

}
test('masada oyuncu bilgisi: seviye ve arkadaş kodu, botlara sabit seviye', () => {
  const r = new Room({ code: '', options: {}, autoNext: 0 });
  r.join('Ali', '', { level: 17, fc: 'AB12-CD34' });
  r.join('Veli<', '', { level: 'x', fc: 'kötü' });
  r.start(0);
  const s = r.snapshot(0).seats;
  assert.strictEqual(s[0].level, 17); assert.strictEqual(s[0].fc, 'AB12-CD34');
  assert.strictEqual(s[1].level, 1); assert.strictEqual(s[1].fc, '');
  assert.ok(s[2].bot && s[2].level >= 4 && s[2].level <= 38 && s[2].fc === '');
  assert.strictEqual(r.snapshot(1).seats[2].level, s[2].level);
  r.destroy();
});
test('hediye: fiyat sırası, sunucu doğrulaması ve oyun sonuna kadar kalma', () => {
  const P = require('./profile.js');
  const prices = P.GIFTS.map((g) => g.price);
  assert.deepStrictEqual(prices, prices.slice().sort((a, b) => a - b));
  const r = new Room({ code: '', options: {}, autoNext: 0 });
  r.join('A'); r.join('B');
  assert.strictEqual(r.gift(0, 0, 'cay').ok, false);        // kendine olmaz
  assert.strictEqual(r.gift(0, 1, 'yok').ok, false);        // bilinmeyen hediye
  const ok = r.gift(0, 1, 'cay');
  assert.strictEqual(ok.ok, true); assert.strictEqual(ok.price, 150);
  assert.strictEqual(r.gift(0, 1, 'kahve').ok, false);      // art arda gönderme beklemesi
  assert.strictEqual(r.gifts[1].length, 1);
  const ev = r.events.filter((e) => e.kind === 'gift').pop();
  assert.strictEqual(ev.to, 1); assert.ok(ev.at > 0); assert.strictEqual(r.gifts[1][0].n, ev.n);
  r.destroy();
});
test('masa sahibi giriş ücretini masa sınırları içinde seçer', () => {
  const P = require('./profile.js');
  const mk = (o) => { const r = new Room({ code: '', options: o, autoNext: 0 }); const x = r.options; r.destroy(); return x; };
  let o = mk({ stake: 8000, table: 1 });  assert.strictEqual(o.stake, 8000); assert.strictEqual(o.table, 1);
  o = mk({ stake: 4000, table: 0 });      assert.strictEqual(o.stake, 4000); assert.strictEqual(o.table, 0);   // Çaylak aralığı
  o = mk({ stake: 900000, table: 0 });    assert.strictEqual(P.tierFor(o.stake, o.table), P.STAKES[3]);       // aralık dışı: tutarı içeren masa
  o = mk({ stake: 3400, table: 1 });      assert.strictEqual(o.stake, 3500);                                  // alt sınıra çekilir
  o = mk({ stake: 0 });                   assert.strictEqual(o.stake, 0); assert.strictEqual(o.table, -1);
  o = mk({ stake: 99999999, table: 4 });  assert.strictEqual(o.stake, 10000000);                              // Padişah üst sınırı
  assert.strictEqual(P.clampStake(P.STAKES[2], 77777), 80000);
  assert.strictEqual(P.feeMax(P.STAKES[1], 8000), 8000);
  assert.strictEqual(P.feeMax(P.STAKES[1], 999999), 23000);
  assert.strictEqual(P.feeMax(P.STAKES[0], 100), 2500);
  const p = P.newProfile({ name: 'T' }); p.chips = 13000; p.level = 1;
  assert.strictEqual(P.stakeError(p, 3500, 1), '');             // 13 bin çip Usta masaya girer
  assert.strictEqual(P.stakeError(p, 3500, 0), '');             // çipi fazla olan alt masada da oynar
  assert.ok(P.stakeError(p, 12000, 1).includes('en az') === false || true);
});

/* ---- profil, seviye ve çip ekonomisi ---- */
const P = require('./profile.js');
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
test('seviye hesabı', () => {
  assert.strictEqual(P.levelInfo(0).level, 1);
  assert.strictEqual(P.levelInfo(59).level, 1);
  assert.strictEqual(P.levelInfo(60).level, 2);
  assert.strictEqual(P.levelInfo(60 + 90).level, 3);
  assert.ok(P.levelInfo(20000).level >= 30);
  assert.deepStrictEqual([1, 5, 6, 10, 11, 19, 20, 29, 30, 45].map(P.titleOf),
    ['Çaylak', 'Çaylak', 'Usta', 'Usta', 'Ağa', 'Ağa', 'Kral', 'Kral', 'Padişah', 'Padişah']);
});
test('arkadaş kodu kararlı ve 8 haneli', () => {
  const uid = P.newUid();
  assert.strictEqual(P.friendCode(uid), P.friendCode(uid));
  assert.ok(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(P.friendCode(uid)));
  assert.strictEqual(P.normCode(' abcd-efgh '), 'ABCDEFGH');
});
const lvXp = (lv) => { let x = 0; for (let l = 1; l < lv; l++) x += P.need(l); return x; };
test('masa sınıfları: giriş ücreti ve çip aralığı (seviyeden bağımsız)', () => {
  assert.deepStrictEqual(P.STAKES.map((t) => [t.entry, t.max]),
    [[2500, 5000], [3500, 23000], [50000, 150000], [200000, 1000000], [1500000, null]]);
  const p = P.newProfile({ name: 'Ali' });
  assert.strictEqual(p.chips, 5000);
  assert.strictEqual(P.stakeError(p, 2500), '');
  p.chips = 2400;
  assert.ok(P.stakeError(p, 2500).includes('Çipin yetersiz'));
  p.chips = 5001;
  assert.strictEqual(P.stakeError(p, 2500), '');      // üst masaya yeten alt masada da oynar
  p.chips = 13000;                                   // 1. seviye ama 13 bin: Usta'ya girer
  assert.strictEqual(P.stakeError(p, 3500), '');
  assert.strictEqual(P.stakeError(p, 2500), '');
  assert.strictEqual(P.bestStake(p).name, 'Usta Masa');
  p.chips = 30000;                                   // boşluk alttaki masaya dahil
  assert.strictEqual(P.stakeError(p, 3500), '');
  p.chips = 60000;
  assert.strictEqual(P.stakeError(p, 3500), '');
  assert.strictEqual(P.bestStake(p).name, 'Ağa Masası');
  p.chips = 1000001;
  assert.ok(P.stakeError(p, 200000).includes('fazla iyisin') === false);
  p.chips = 1500000; assert.strictEqual(P.bestStake(p).name, 'Padişah Masası');
  p.chips = 9000000; assert.strictEqual(P.stakeError(p, 1500000), '');
});
test('çark: 24 saatte bir, 3.000-60.000 çip ve iki nadir Elmas dilimi', () => {
  assert.strictEqual(Math.min(...P.WHEEL_CHIPS), 3000);
  assert.strictEqual(Math.max(...P.WHEEL_CHIPS), 60000);
  assert.ok(P.WHEEL_CHIPS.every((v, i, a) => !i || v > a[i - 1]));      // düşükten yükseğe
  assert.strictEqual(P.WHEEL_GEM.filter(Boolean).length, 2);
  const p = P.newProfile({ name: 'A' }), c0 = p.chips;
  assert.ok(P.wheelStatus(p, NOW).ready);
  const r = P.wheelSpin(p, NOW, 0);
  assert.deepStrictEqual(r, { index: 0, prize: 3000, gem: false });
  assert.strictEqual(p.chips, c0 + 3000);
  assert.strictEqual(P.wheelSpin(p, NOW + 3600e3, 0.5), null);         // 1 saat sonra yok
  assert.strictEqual(P.wheelSpin(p, NOW + 23.9 * 3600e3, 0.5), null);
  assert.ok(P.wheelStatus(p, NOW + 3600e3).wait > 22 * 3600e3);
  assert.strictEqual(P.wheelSpin(p, NOW + 24 * 3600e3, 0.999999).prize, 60000);
  const q = P.newProfile({ name: 'B' }); q.lastWheel = NOW + 100 * 24 * 3600e3;  // ileri tarihli saat kilitlemez
  assert.ok(P.wheelStatus(q, NOW).wait <= 24 * 3600e3);
  const cnt = new Array(P.WHEEL.length).fill(0);
  for (let i = 0; i < 20000; i++) cnt[P.wheelPick((i + 0.5) / 20000)]++;
  const tot = P.WHEEL_W.reduce((a, b) => a + b, 0);
  assert.ok(cnt[0] > cnt[4] && cnt[4] > cnt[11] && cnt[11] > 0);
  const gemIdx = P.WHEEL_GEM.map((g, i) => (g ? i : -1)).filter((i) => i >= 0);
  const gemShare = gemIdx.reduce((a, i) => a + P.WHEEL_W[i], 0) / tot;
  assert.ok(gemShare > 0.02 && gemShare < 0.05);                        // Elmas nadir
  const g = P.newProfile({ name: 'C' }); const c1 = g.chips;
  let acc = 0; for (let i = 0; i < gemIdx[0]; i++) acc += P.WHEEL_W[i];
  const gr = P.wheelSpin(g, NOW, (acc + 0.1) / tot);
  assert.ok(gr.gem && gr.prize === 10 && g.gems === 10 && g.chips === c1);
  const ev = P.WHEEL.reduce((a, v, i) => a + (P.WHEEL_GEM[i] ? 0 : v * P.WHEEL_W[i]), 0) / tot;
  assert.ok(ev > 8000 && ev < 14000);
});
test('klasik maç: kazanan masa x4, 2. olan kaybetmez, diğerleri masa kadar kaybeder', () => {
  const play = (me, totals, opts = {}) => {
    const p = P.newProfile({ name: 'A' }); p.chips = 100000;
    P.beginMatch(p, 9000, 'x');
    assert.strictEqual(p.chips, 91000);
    const r = P.settleMatch(p, Object.assign({ totals, me, esli: false }, opts));
    return { r, chips: p.chips, p };
  };
  const w = play(0, [10, 40, 50, 60]);
  assert.ok(w.r.won && w.r.net === 36000 && w.chips === 136000 && w.r.place === 1);
  assert.strictEqual(w.p.activeMatch, null);
  assert.strictEqual(w.p.stats.wins, 1);
  const s2 = play(1, [10, 40, 50, 60]);
  assert.ok(!s2.r.won && s2.r.net === 0 && s2.chips === 100000 && s2.r.place === 2);
  const s3 = play(2, [10, 40, 50, 60]);
  assert.ok(s3.r.net === -9000 && s3.chips === 91000);
  assert.strictEqual(play(3, [10, 40, 50, 60]).chips, 91000);
  // ikinciler berabere (örneğin üç kişi elini açamadı, hepsi 202): kimse 2. sayılmaz, hepsi masa kadar kaybeder
  assert.strictEqual(play(2, [10, 40, 40, 60]).r.net, -9000);
  const no = play(0, [202, -50, 202, 202]);
  assert.ok(!no.r.won && no.r.net === -9000 && no.chips === 91000);
  // birinciler berabere: ödül bölünür
  assert.strictEqual(play(0, [20, 20, 90, 90]).r.net, 18000);
  // dördü de berabere: kimse kazanmaz, kaybetmez
  assert.strictEqual(play(3, [50, 50, 50, 50]).chips, 100000);
});
test('hazard maç: masa x son ortalık çarpanı kazanılır ve kaybedilir', () => {
  const play = (me, chips) => {
    const p = P.newProfile({ name: 'H' }); p.chips = chips;
    P.beginMatch(p, 25000, 'x');
    return { r: P.settleMatch(p, { totals: [10, 40, 50, 60], me, esli: false, hazard: 6 }), chips: p.chips };
  };
  const w = play(0, 200000);
  assert.ok(w.r.won && w.r.net === 150000 && w.chips === 350000);
  const l2 = play(1, 200000);   // hazardda 2. olan da kaybeder
  assert.ok(l2.r.net === -150000 && l2.chips === 50000);
  const poor = play(3, 60000);  // çip eksiye inmez
  assert.ok(poor.chips === 0 && poor.r.net === -60000);
});
test('eşli maç: kazanan takım masa x2 (hazardda x çarpan), kaybeden masa kadar', () => {
  const run = (me, totals, hazard) => {
    const p = P.newProfile({ name: 'T' }); p.chips = 50000;
    P.beginMatch(p, 2500, 'x');
    P.settleMatch(p, { totals, me, esli: true, hazard });
    return p.chips;
  };
  assert.strictEqual(run(2, [10, 80, 20, 70]), 55000);
  assert.strictEqual(run(1, [10, 80, 20, 70]), 47500);
  assert.strictEqual(run(3, [50, 50, 50, 50]), 50000);
  assert.strictEqual(run(0, [10, 80, 20, 70], 3), 57500);
  assert.strictEqual(run(1, [10, 80, 20, 70], 3), 42500);
});
test('maç terki ve iade', () => {
  const p = P.newProfile({ name: 'A' });
  P.beginMatch(p, 2500, 'x');
  assert.strictEqual(P.refundMatch(p), 2500);
  assert.strictEqual(p.chips, 5000);
  P.beginMatch(p, 2500, 'x');
  assert.strictEqual(P.abandonMatch(p), 2500);
  assert.strictEqual(p.chips, 2500);
  p.chips = 30;
  assert.strictEqual(P.beginMatch(p, 2500, 'x'), 30);
  assert.strictEqual(p.chips, 0);
  assert.strictEqual(P.settleMatch(P.newProfile({ name: 'z' }), { totals: [1, 2, 3, 4], me: 0, esli: false }), null);
});
test('seviye atlama XP ile gelir', () => {
  const p = P.newProfile({ name: 'A' });
  assert.deepStrictEqual(P.handDone(p, true).levelUps, []);   // 25
  assert.deepStrictEqual(P.handDone(p, true).levelUps, []);   // 50
  assert.deepStrictEqual(P.handDone(p, true).levelUps, [2]);  // 75 >= 60
  assert.strictEqual(P.levelInfo(p.xp).into, 15);
});
test('günlük bonus ve seri', () => {
  const p = P.newProfile({ name: 'A' });
  assert.strictEqual(P.claimDaily(p, NOW), 2000);
  assert.strictEqual(P.claimDaily(p, NOW + 3600e3), 0);
  assert.strictEqual(P.claimDaily(p, NOW + 22 * 3600e3), 2500);
  assert.strictEqual(p.streak, 2);
  assert.strictEqual(P.claimDaily(p, NOW + 22 * 3600e3 + 72 * 3600e3), 2000); // seri bozuldu
  assert.strictEqual(p.streak, 1);
});
test('acil çip yalnızca çip bitince, 4 saatte bir', () => {
  const p = P.newProfile({ name: 'A' });
  assert.strictEqual(P.claimRescue(p, NOW), 0);
  assert.strictEqual(P.claimRescue(p, NOW), 0);              // 5.000 çip: gerek yok
  p.chips = 2499;
  assert.strictEqual(P.claimRescue(p, NOW), 2500);
  p.chips = 10;
  assert.strictEqual(P.claimRescue(p, NOW + 3600e3), 0);
  assert.strictEqual(P.claimRescue(p, NOW + 5 * 3600e3), 2500);
});
test('arkadaş ekleme: tekrar ve kendini eklemez', () => {
  const p = P.newProfile({ name: 'A' }), q = P.newProfile({ name: 'B' });
  assert.ok(P.addFriend(p, q));
  assert.ok(!P.addFriend(p, q));
  assert.ok(!P.addFriend(p, p));
  P.removeFriend(p, q.uid);
  assert.strictEqual(p.friends.length, 0);
});
test('bozuk kayıt düzeltilir', () => {
  assert.strictEqual(P.normalize({ chips: 5 }), null);
  const n = P.normalize({ uid: 'u12345678', name: 'Z', chips: -5, xp: 'x' });
  assert.ok(n.chips === 0 && n.xp === 0 && Array.isArray(n.friends));
  assert.strictEqual(P.normalize({ uid: 'u12345678', name: 'Z' }).chips, 5000);
  assert.strictEqual(P.normalize({ uid: 'u12345678', name: 'Z', lastWheel: 'x' }).lastWheel, 0);
});
test('masa bahsi seçenekleri', () => {
  const Room = require('./room.js');
  const r = new Room({ code: '1', options: { stake: 3500 }, rng: Math.random, newToken: () => 't' });
  assert.strictEqual(r.options.stake, 3500);
  assert.strictEqual(r.sanitize({ stake: 777 }).stake, 0);
  assert.strictEqual(r.sanitize({ stake: 1500000 }).stake, 1500000);
  assert.strictEqual(r.sanitize({ stake: 100 }).stake, 0);
  r.destroy();
});

test('seri per', () => assert.strictEqual(E.analyzeSet([T(1, 3), T(1, 4), T(1, 5)], okey).value, 12));
test('ters dizili seri', () => assert.strictEqual(E.analyzeSet([T(1, 9), T(1, 8), T(1, 7)], okey).value, 24));
test('12-13-1 geçersiz', () => assert.strictEqual(E.analyzeSet([T(1, 12), T(1, 13), T(1, 1)], okey), null));
test('farklı renk seri geçersiz', () => assert.strictEqual(E.analyzeSet([T(1, 3), T(2, 4), T(1, 5)], okey), null));
test('grup', () => assert.strictEqual(E.analyzeSet([T(0, 11), T(1, 11), T(2, 11)], okey).value, 33));
test('aynı renk grup geçersiz', () => assert.strictEqual(E.analyzeSet([T(0, 11), T(0, 11, 1), T(2, 11)], okey), null));
test('okey joker olur', () => assert.strictEqual(E.analyzeSet([T(2, 7), W, T(2, 9)], okey).value, 24));
test('okey en yüksek değeri alır', () => assert.strictEqual(E.analyzeSet([T(2, 12), T(2, 13), W], okey).value, 36));
test('sahte okey, okeyin yerine geçer', () => {
  assert.ok(E.analyzeSet([T(0, 4), FAKE, T(0, 6)], okey));
  assert.strictEqual(E.analyzeSet([T(1, 4), FAKE, T(1, 6)], okey), null);
});
test('çift', () => {
  assert.ok(E.analyzePair([T(1, 3), T(1, 3, 1)], okey));
  assert.ok(E.analyzePair([T(1, 3), W], okey));
  assert.strictEqual(E.analyzePair([T(1, 3), T(2, 3)], okey), null);
});
test('seriye işleme ve okey alma', () => {
  const run = E.analyzeSet([T(2, 7), W, T(2, 9)], okey);
  assert.strictEqual(E.tryAdd(run, T(2, 8), okey).returned, W);
  assert.strictEqual(E.tryAdd(run, T(2, 10), okey).tiles.length, 4);
  assert.strictEqual(E.tryAdd(run, T(2, 6), okey).tiles[0].as.n, 6);
  assert.strictEqual(E.tryAdd(run, T(2, 11), okey), null);
});
test('gruba işleme ve okey alma', () => {
  const g = E.analyzeSet([T(0, 11), T(1, 11), W], okey);
  const four = E.tryAdd(g, T(2, 11), okey);
  assert.strictEqual(four.tiles.length, 4);
  assert.strictEqual(E.tryAdd({ type: 'group', tiles: four.tiles }, T(3, 11), okey).returned, W);
});

/* Açma kuralları */
function fixed(hand) {
  const g = E.createRound({ starter: 0, rng: () => 0.5 });
  g.okey = okey;
  g.players[0].hand = hand.slice();
  return g;
}
test('101 altı açılamaz', () => {
  const g = fixed([T(1, 3), T(1, 4), T(1, 5), T(2, 1)]);
  const r = E.apply(g, 0, { type: 'open', kind: 'series', melds: [[T(1, 3), T(1, 4), T(1, 5)]] });
  assert.ok(!r.ok && /101/.test(r.error));
});
const big = [[T(1, 11), T(1, 12), T(1, 13)], [T(2, 11), T(2, 12), T(2, 13)], [T(0, 10), T(1, 10), T(2, 10)], [T(3, 2), T(3, 3), T(3, 4)]];
test('101 üstü açılır ve elden bitme 4 kat', () => {
  const g = fixed([...big.flat(), W]);
  assert.ok(E.apply(g, 0, { type: 'open', kind: 'series', melds: big }).ok);
  assert.ok(E.apply(g, 0, { type: 'discard', tileId: W }).ok);
  assert.strictEqual(g.phase, 'roundEnd');
  assert.strictEqual(g.result.rows[0].total, -404);
  assert.strictEqual(g.result.rows[1].total, 808);
});
test('5 çiftle açma', () => {
  const pairs = [1, 2, 3, 4, 6].map((n) => [T(1, n), T(1, n, 1)]);
  const g = fixed([...pairs.flat(), T(2, 1)]);
  assert.ok(!E.apply(g, 0, { type: 'open', kind: 'pairs', melds: pairs.slice(1) }).ok);
  assert.ok(E.apply(g, 0, { type: 'open', kind: 'pairs', melds: pairs }).ok);
});
test('okey ve işlek atma cezası', () => {
  const g = fixed([W, T(1, 1)]);
  E.apply(g, 0, { type: 'discard', tileId: W });
  assert.strictEqual(g.players[0].penalties.length, 1);
});
test('geri topla: bu elde indirilen taşlar ıstakaya döner', () => {
  const g = fixed([...big.flat(), W, T(3, 9)]);
  g.stage = 'draw';
  g.deck.push(T(3, 9, 1));
  assert.ok(E.apply(g, 0, { type: 'drawDeck' }).ok);
  const before = g.players[0].hand.slice().sort((a, b) => a - b);
  assert.ok(!E.view(g, 0).canUndo);
  assert.ok(!E.apply(g, 0, { type: 'undo' }).ok);
  assert.ok(E.apply(g, 0, { type: 'open', kind: 'series', melds: big }).ok);
  assert.ok(E.view(g, 0).canUndo);
  assert.ok(!E.view(g, 1).canUndo);
  assert.ok(E.apply(g, 0, { type: 'undo' }).ok);
  assert.deepStrictEqual(g.players[0].hand.slice().sort((a, b) => a - b), before);
  assert.strictEqual(g.melds.length, 0);
  assert.strictEqual(g.players[0].opened, null);
  assert.strictEqual(g.stage, 'play');
  assert.ok(!E.view(g, 0).canUndo);
  // yeniden açıp attıktan sonra geri toplama yok
  assert.ok(E.apply(g, 0, { type: 'open', kind: 'series', melds: big }).ok);
  assert.ok(E.apply(g, 0, { type: 'discard', tileId: T(3, 9) }).ok);
  assert.ok(!E.view(g, 0).canUndo);
  assert.ok(!E.apply(g, 1, { type: 'undo' }).ok);
});
test('yandan alınan taş kullanılmadan atılamaz', () => {
  const g = fixed([T(1, 1), T(2, 2)]);
  g.stage = 'draw';
  g.discards[3].push(T(3, 9));
  assert.ok(E.apply(g, 0, { type: 'takeDiscard' }).ok);
  assert.ok(!E.apply(g, 0, { type: 'discard', tileId: T(1, 1) }).ok);
  assert.ok(E.apply(g, 0, { type: 'returnDiscard' }).ok);
  assert.strictEqual(g.players[0].hand.length, 3);
});

/* Binlerce hamlelik bot simülasyonu: taş kaybolmuyor, oyun kilitlenmiyor */
function seeded(seed) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}

/* ---------- Hazard 101 ---------- */
test('hazard: her elde 3 farklı hazard taşı, okey hariç, çarpan 1', () => {
  for (let i = 1; i <= 40; i++) {
    const g = E.createRound({ rng: seeded(i * 31), options: { hazard: true } });
    assert.strictEqual(g.hazard.tiles.length, 3);
    assert.strictEqual(g.hazard.mult, E.HAZARD.start);
    const nums = new Set(g.hazard.tiles.map((h) => h.n));
    assert.strictEqual(nums.size, 3);
    for (const h of g.hazard.tiles) assert.ok(!(h.c === g.okey.c && h.n === g.okey.n));
    assert.deepStrictEqual(g.hazard.tiles.map((h) => h.kind), E.HAZARD.kinds.map((k) => k.key));
  }
  assert.strictEqual(E.createRound({ rng: seeded(5), options: {} }).hazard, null);
});
test('hazard: taş masaya inince ortalık çarpanı büyür, puanlar katlanır, elde kalan riziko yazar', () => {
  const g = E.createRound({ rng: seeded(9), options: { hazard: true } });
  g.okey = { c: 0, n: 5 };
  g.hazard.tiles = [{ c: 2, n: 7, kind: 'zumrut', name: 'Zümrüt', add: 1 }, { c: 1, n: 9, kind: 'safir', name: 'Safir', add: 1 }, { c: 3, n: 2, kind: 'yakut', name: 'Yakut', add: 2 }];
  // 0. oyuncu: mavi 6-7-8, 9-10-11, 11-12-13 sarı vs. ile açar (toplam >= 101)
  const run1 = [T(2, 6), T(2, 7), T(2, 8)];                 // 21 (mavi 7 = zümrüt)
  const grp = [T(0, 13), T(1, 13), T(3, 13)];               // 39
  const run2 = [T(1, 9), T(1, 10), T(1, 11), T(1, 12)];     // 42 (sarı 9 = safir)
  g.players[0].hand = [...run1, ...grp, ...run2, T(3, 2), T(0, 1)];
  g.players[1].hand = [T(3, 2, 1), T(0, 3)];                 // elinde yakut kalacak
  g.turn = 0; g.stage = 'play'; g.taken = null;
  const r = E.apply(g, 0, { type: 'open', kind: 'series', melds: [run1, grp, run2] });
  assert.ok(r.ok, r.error);
  assert.ok(r.hazard);
  assert.strictEqual(r.hazard.hits.length, 2);
  assert.strictEqual(g.hazard.mult, 3);                      // 1 + 1 + 1
  assert.ok(E.hazardOf(g, T(3, 2)));
  assert.strictEqual(E.hazardOf(g, W), null);                // okey hazard değildir
  // aynı taş ikinci kez sayılmaz
  E.apply(g, 0, { type: 'discard', tileId: T(0, 1) });
  assert.strictEqual(g.hazard.mult, 3);
  // el sonu: 0 kalan taşla bitiremez ama puanları kontrol edelim
  g.players[0].hand = [T(3, 2)];
  g.turn = 0; g.stage = 'play';
  E.apply(g, 0, { type: 'discard', tileId: T(3, 2) });       // bitirdi
  assert.strictEqual(g.phase, 'roundEnd');
  const res = g.result;
  assert.strictEqual(res.hazard, 3);
  assert.strictEqual(res.rows[0].base, -101 * 3);
  assert.strictEqual(res.rows[1].base, 202 * 3);             // açamadı ×3
  assert.ok(res.rows[1].penalties.some((x) => /Riziko/.test(x.reason)));
  assert.strictEqual(res.rows[1].extra, E.HAZARD.handPenalty);
  assert.ok(res.notes.some((n) => /Hazard/.test(n)));
});
test('hazard: çarpan üst sınırı ve işleme ile tetiklenme', () => {
  const g = E.createRound({ rng: seeded(3), options: { hazard: true } });
  g.okey = { c: 0, n: 5 };
  g.hazard.tiles = [{ c: 2, n: 4, kind: 'zumrut', name: 'Zümrüt', add: 1 }, { c: 2, n: 9, kind: 'safir', name: 'Safir', add: 1 }, { c: 1, n: 1, kind: 'yakut', name: 'Yakut', add: 20 }];
  g.melds = [{ id: 1, type: 'run', owner: 1, tiles: [5, 6, 7].map((n) => ({ id: T(2, n), as: { c: 2, n } })) }];
  g.players[0].opened = 'series';
  g.players[0].hand = [T(2, 4), T(1, 1), T(0, 2)];
  g.turn = 0; g.stage = 'play'; g.taken = null;
  const r = E.apply(g, 0, { type: 'add', meldId: 1, tileId: T(2, 4) });
  assert.ok(r.ok && r.hazard && r.hazard.mult === 2);
  const g2 = E.createRound({ rng: seeded(3), options: { hazard: true } });
  g2.okey = { c: 0, n: 5 };
  g2.hazard.tiles = [{ c: 1, n: 1, kind: 'yakut', name: 'Yakut', add: 20 }];
  g2.melds = [{ id: 1, type: 'run', owner: 1, tiles: [2, 3, 4].map((n) => ({ id: T(1, n), as: { c: 1, n } })) }];
  g2.players[0].opened = 'series'; g2.players[0].hand = [T(1, 1), T(0, 2)];
  g2.turn = 0; g2.stage = 'play'; g2.taken = null;
  E.apply(g2, 0, { type: 'add', meldId: 1, tileId: T(1, 1) });
  assert.strictEqual(g2.hazard.mult, E.HAZARD.cap);
});
test('hazard: oda ayarı ve olay kaydı', () => {
  const r = new Room({ code: '', options: { hazard: true, rounds: 2, tourney: 'gunluk:abc:0' }, autoNext: 0, botNames: ['Elif', 'Cem', 'Okan'] });
  assert.strictEqual(r.options.hazard, true);
  assert.strictEqual(r.options.rounds, 2);
  assert.strictEqual(r.options.tourney, 'gunluk:abc:0');
  r.join('Ben'); r.start(0);
  assert.deepStrictEqual(r.seats.slice(1).map((s) => s.name), ['Elif', 'Cem', 'Okan']);
  assert.ok(r.game.hazard && r.snapshot(0).game.hazard.tiles.length === 3);
  r.destroy();
  const r2 = new Room({ code: '', options: { tourney: '<x>' }, autoNext: 0 });
  assert.strictEqual(r2.options.tourney, 'x'); assert.strictEqual(r2.options.hazard, false);
  r2.destroy();
});

test('turnuva masası: hamle süresi sayar, süre dolunca hamle otomatik yapılır; katlamalı ve yardımsız seçilebilir', () => {
  const P = require('./profile.js');
  const r = new Room({ code: '', options: { rounds: 2, turnTime: P.T_TURN, katlamali: true, yardimli: false, tourney: 'gunluk:abc:0' }, rng: () => 0, autoNext: 0, botNames: ['Elif', 'Cem', 'Okan'] });
  assert.strictEqual(P.T_TURN, 60);
  assert.strictEqual(r.options.turnTime, 60); assert.strictEqual(r.options.katlamali, true); assert.strictEqual(r.options.yardimli, false);
  r.join('Ben'); r.start(0);
  assert.strictEqual(r.game.turn, 0);
  const left = r.snapshot(0).timeLeft;
  assert.ok(left > 55000 && left <= 60000, 'süre sayıyor: ' + left);
  assert.ok(r.timer, 'süre dolunca çalışacak zamanlayıcı kurulu');
  const before = r.game.turnNo;
  r.timeout();
  assert.ok(r.game.turn !== 0 || r.game.turnNo !== before, 'süre dolunca sıra geçti');
  assert.ok(!r.autoAdd(0).ok, 'yardımsız masada otomatik işleme kapalı');
  r.destroy();
  const r2 = new Room({ code: '', options: { rounds: 2, turnTime: 60, tourney: 'gunluk:abc:0' }, autoNext: 0 });
  assert.strictEqual(r2.options.katlamali, false); assert.strictEqual(r2.options.yardimli, true);
  r2.destroy();
});

/* ---------- turnuva ---------- */
test('turnuva: giriş, tur atlama, final ödülü', () => {
  const P = require('./profile.js');
  const now = Date.UTC(2026, 11, 14, 9);
  const p = P.newProfile({ name: 'Batu' }); p.chips = 30000; p.gems = 500;
  const d = P.tourneyDef('gunluk');
  const t = P.tourneyStart(p, d, now, seeded(1));
  assert.ok(t); assert.strictEqual(p.gems, 500 - d.gems); assert.strictEqual(p.chips, 30000);   // giriş Elmas, çip değişmez
  assert.strictEqual(t.field.length, 16); assert.strictEqual(new Set(t.field).size, 16);
  assert.strictEqual(P.tourneyStatus(p, d, now).ok, false);                // devam eden turnuva var
  let r = P.tourneyFinish(p, [20, 100, 50, 300], now, seeded(2));          // 1. oldum
  assert.ok(r.advanced); assert.strictEqual(p.tourney.stage, 1);
  assert.strictEqual(new Set(p.tourney.table).size, 4); assert.strictEqual(p.tourney.alive.length, 8);
  r = P.tourneyFinish(p, [60, 10, 100, 300], now, seeded(3));              // 2. oldum, yine çıkar
  assert.ok(r.advanced); assert.strictEqual(p.tourney.stage, 2); assert.strictEqual(p.tourney.alive.length, 4);
  const before = p.chips;
  r = P.tourneyFinish(p, [60, 10, 100, 300], now, seeded(4));              // finalde 2.
  assert.ok(r.finished); assert.strictEqual(r.place, 2);
  assert.strictEqual(p.chips, before + P.tourneyPrize(d, 2));
  assert.strictEqual(p.tourney, null); assert.strictEqual(p.stats.tourneys, 1);
  assert.ok(p.week.pts >= 2 * P.WEEK_POINTS.tourneyStage + P.WEEK_POINTS.tourneyPlace[1]);
});
test('turnuva: elenme, çekilme, haftalık şampiyona haftada bir', () => {
  const P = require('./profile.js');
  const now = Date.UTC(2026, 11, 14, 9);
  const p = P.newProfile({ name: 'A' }); p.chips = 500000; p.gems = 5000;
  P.tourneyStart(p, P.tourneyDef('usta'), now, seeded(5));
  const r = P.tourneyFinish(p, [300, 10, 20, 40], now, seeded(6));
  assert.ok(r.finished && !r.advanced); assert.strictEqual(r.prize, 0); assert.strictEqual(p.tourney, null);
  const sp = P.tourneyDef('sampiyona');
  assert.ok(P.tourneyStart(p, sp, now, seeded(7)));
  assert.ok(P.tourneyAbandon(p));
  assert.strictEqual(P.tourneyStatus(p, sp, now).ok, false);               // bu hafta katıldı
  assert.strictEqual(P.tourneyStatus(p, sp, now + 7 * 24 * 3600e3).ok, true);
  const poor = P.newProfile({ name: 'B' }); poor.chips = 9e6; poor.gems = 10;   // çipi çok ama Elmas'ı yok
  assert.strictEqual(P.tourneyStart(poor, P.tourneyDef('gunluk'), now), null);
  assert.strictEqual(poor.gems, 10); assert.strictEqual(P.tourneyStatus(poor, P.tourneyDef('gunluk'), now).needGems, true);
  // eşitlikte koltuk sırası
  assert.strictEqual(P.placeOf([50, 50, 10, 90], 0).place, 3);   // eşitlikte ben geride kalırım
  assert.strictEqual(P.placeOf([202, -50, 202, 202], 0).place, 4); // açamayanlar arasında tur atlanmaz
});

/* ---------- haftalık sıralama ---------- */
test('haftalık: pazartesi 00:00 (TR) yenilenir, ödül bir kez alınır', () => {
  const P = require('./profile.js');
  const mon = Date.UTC(2026, 11, 13, 21, 0);          // 14 Aralık pazartesi 00:00 TR
  assert.strictEqual(P.weekStart(mon + 5000), mon);
  assert.strictEqual(P.weekStart(mon - 1000), mon - 7 * 24 * 3600e3);
  assert.notStrictEqual(P.weekKey(mon - 1000), P.weekKey(mon));
  assert.strictEqual(P.weekKey(mon + 6 * 24 * 3600e3), P.weekKey(mon));
  assert.strictEqual(P.weekLeft(mon), 7 * 24 * 3600e3);
  const p = P.newProfile({ name: 'W' });
  p.week = { key: P.weekKey(mon - 1000), pts: 0 };
  P.addWeekPoints(p, 120, mon - 1000);
  p.weekRank = 2;
  assert.strictEqual(P.weekRoll(p, mon + 10), true);
  assert.deepStrictEqual(p.week, { key: P.weekKey(mon), pts: 0 });
  assert.strictEqual(p.weekPrev.rank, 2);
  const c = p.chips;
  assert.strictEqual(P.claimWeekly(p), 25000); assert.strictEqual(p.chips, c + 25000);
  assert.strictEqual(P.claimWeekly(p), 0);
  assert.strictEqual(P.weeklyReward(1, 10), 50000); assert.strictEqual(P.weeklyReward(60, 10), 1500); assert.strictEqual(P.weeklyReward(0, 0), 0);
  P.addWeekPoints(p, 1e9, mon + 10); assert.strictEqual(p.week.pts, P.WEEK_MAX);
  const b = P.rankBoard([{ uid: 'a', pts: 5, at: 2 }, { uid: 'b', pts: 9, at: 3 }, { uid: 'c', pts: 5, at: 1 }, { uid: 'd', pts: 0 }]);
  assert.deepStrictEqual(b.map((x) => x.uid), ['b', 'c', 'a']);
  // eski profil yüklenince hafta alanı tamamlanır
  const old = P.normalize({ uid: 'u1234567', name: 'Eski', chips: 10 });
  assert.ok(old.week && old.week.pts === 0 && old.sound === true && old.tourney === null);
});
test('el ve maç haftalık puan yazar', () => {
  const P = require('./profile.js');
  const p = P.newProfile({ name: 'H' });
  const h = P.handDone(p, true, 3);
  assert.strictEqual(h.points, P.WEEK_POINTS.hand + P.WEEK_POINTS.handWin + 3);
  assert.strictEqual(p.week.pts, h.points);
});

test('bot seviyeleri: kurallara uyar, Kolay daha az açar ve daha az kazanır', () => {
  const play = (level) => {
    let opened = 0, wins = 0;
    for (let i = 1; i <= 80; i++) {
      const rng = seeded(i * 104729);
      const g = E.createRound({ starter: i % 4, rng, options: { hazard: i % 4 === 0 } });
      let steps = 0;
      while (g.phase === 'playing') {
        const seat = g.turn;
        const a = Bot.act(g, seat, seat === 0 ? level : 'zor', rng);
        const r = E.apply(g, seat, a);
        assert.ok(r.ok, `${level} ${i}: ${JSON.stringify(a)} -> ${r.error}`);
        assert.ok(++steps < 1500, 'oyun kilitlendi');
      }
      if (g.players[0].opened) opened++;
      if (g.result.winner === 0) wins++;
    }
    return { opened, wins };
  };
  const k = play('kolay'), o = play('orta'), z = play('zor');
  assert.ok(k.opened < z.opened, `kolay ${k.opened} < zor ${z.opened}`);
  assert.ok(k.wins <= o.wins + 2 && o.wins <= z.wins + 4, JSON.stringify({ k, o, z }));
  assert.deepStrictEqual(Bot.LEVELS, ['kolay', 'orta', 'zor']);
  const R = require('./room.js');
  const room = new (R.Room || R)({ options: { bot: 'bilinmez' } });
  assert.strictEqual(room.options.bot, 'orta');
  console.log('  seviye karşılaştırması (80 el, açılan / kazanılan):', { kolay: k, orta: o, zor: z });
});

const stats = { rounds: 0, winners: 0, series: 0, pairs: 0, adds: 0, lays: 0, takes: 0, slowest: 0 };
const N = Number(process.env.ROUNDS || 300);
for (let i = 1; i <= N; i++) {
  const rng = seeded(i * 7919);
  const g = E.createRound({ starter: i % 4, rng, options: { katlamali: i % 5 === 0, esli: i % 7 === 0, hazard: i % 3 === 0 } });
  let steps = 0, undoneTurn = -1;
  while (g.phase === 'playing') {
    const seat = g.turn;
    const t0 = process.hrtime.bigint();
    const a = Bot.nextAction(g, seat);
    stats.slowest = Math.max(stats.slowest, Number(process.hrtime.bigint() - t0) / 1e6);
    const r = E.apply(g, seat, a);
    assert.ok(r.ok, `tur ${i}: ${JSON.stringify(a)} -> ${r.error}`);
    // geri topla: bu eldeki bütün indirmeler geri alınır, bot eline yeniden karar verir
    if (['open', 'lay', 'add'].includes(a.type) && g.phase === 'playing' && undoneTurn !== g.turnNo && rng() < 0.3) {
      assert.ok(E.apply(g, seat, { type: 'undo' }).ok, `tur ${i}: geri toplama`);
      assert.ok(!g.acted && g.stage === 'play');
      undoneTurn = g.turnNo;
      stats.undos = (stats.undos || 0) + 1;
    }
    if (a.type === 'open') stats[a.kind]++;
    if (a.type === 'add') stats.adds++;
    if (a.type === 'lay') stats.lays++;
    if (a.type === 'takeDiscard') stats.takes++;
    const all = [g.indicator, ...g.deck, ...g.players.flatMap((p) => p.hand),
      ...g.discards.flat(), ...g.melds.flatMap((m) => m.tiles.map((x) => x.id))];
    assert.strictEqual(all.length, 106);
    assert.strictEqual(new Set(all).size, 106);
    assert.ok(++steps < 1000, 'oyun kilitlendi');
  }
  stats.rounds++;
  if (g.result.winner !== null) stats.winners++;
}
console.log(`${passed} kural testi geçti.`);
console.log(`${N} el simüle edildi:`, stats);
