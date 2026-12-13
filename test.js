/* Kural testleri + bot simülasyonu: `node test.js` */
'use strict';
const assert = require('assert');
const E = require('./engine.js');
const Bot = require('./bot.js');
const Room = require('./room.js');

const okey = { c: 0, n: 5 };
const T = (c, n, copy = 0) => copy * 52 + c * 13 + (n - 1);
const W = T(0, 5), FAKE = 104;
let passed = 0;
const test = (name, fn) => { fn(); passed++; };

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
test('en yüksek değerli per dizimi seçilir', () => {
  const hand = [T(1, 11), T(1, 12), T(1, 13), T(2, 2), T(2, 3), T(2, 4)];
  const r = Bot.bestSets(hand, okey, { mode: 'value' });
  assert.strictEqual(r.value, 45);
});
test('eşli modda takım ve genel mesaj kanalları ayrılır', () => {
  const room = new Room({ options: { esli: true, yardimsiz: true } });
  const a = room.join('Ali', 't0');
  room.join('Veli', 't1');
  const b = room.join('Ayşe', 't2');
  room.join('Can', 't3');
  room.chat(a.seat, 'Eşime özel', 'team');
  room.chat(a.seat, 'Herkese selam', 'all');
  assert.strictEqual(room.snapshot(a.seat).messages.length, 2);
  assert.strictEqual(room.snapshot(b.seat).messages.length, 2);
  assert.strictEqual(room.snapshot(1).messages.length, 1);
  assert.strictEqual(room.snapshot(1).messages[0].text, 'Herkese selam');
  assert.strictEqual(room.options.yardimsiz, true);
});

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
test('yandan alınan taş kullanılmadan atılamaz', () => {
  const g = fixed([T(1, 1), T(2, 2)]);
  g.stage = 'draw';
  g.discards[3].push(T(3, 9));
  assert.ok(E.apply(g, 0, { type: 'takeDiscard' }).ok);
  assert.ok(!E.apply(g, 0, { type: 'discard', tileId: T(1, 1) }).ok);
  assert.ok(E.apply(g, 0, { type: 'returnDiscard' }).ok);
  assert.strictEqual(g.players[0].hand.length, 3);
});

function seeded(seed) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}
const stats = { rounds: 0, winners: 0, series: 0, pairs: 0, adds: 0, lays: 0, takes: 0, slowest: 0 };
const N = Number(process.env.ROUNDS || 300);
for (let i = 1; i <= N; i++) {
  const rng = seeded(i * 7919);
  const g = E.createRound({ starter: i % 4, rng, options: { katlamali: i % 5 === 0, esli: i % 7 === 0 } });
  let steps = 0;
  while (g.phase === 'playing') {
    const seat = g.turn;
    const t0 = process.hrtime.bigint();
    const a = Bot.nextAction(g, seat);
    stats.slowest = Math.max(stats.slowest, Number(process.hrtime.bigint() - t0) / 1e6);
    const r = E.apply(g, seat, a);
    assert.ok(r.ok, `tur ${i}: ${JSON.stringify(a)} -> ${r.error}`);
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
