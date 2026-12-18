/* Tavla kural testleri: node test-tavla.js */
'use strict';
const T = require('./tavla.js');
const P = require('./profile.js');
let n = 0;
const ok = (c, msg) => { if (!c) { console.error('HATA:', msg); process.exit(1); } n++; };
const empty = () => ({ b: Array(24).fill(0), bar: [0, 0], off: [0, 0] });
const total = (s, p) => s.bar[p] + s.off[p] + s.b.reduce((a, v) => a + (p === 0 ? Math.max(0, v) : Math.max(0, -v)), 0);

// başlangıç
let s = T.newGame();
ok(total(s, 0) === 15 && total(s, 1) === 15, 'başlangıçta 15 taş');
ok(T.pips(s, 0) === 167 && T.pips(s, 1) === 167, 'başlangıç pip 167');

// 3-1 açılışı: 8'den ve 6'dan 5. haneye kapı (dizin 7→4, 5→4) seçeneklerde olmalı
let seqs = T.sequences(s, 0, [3, 1]);
ok(seqs.length > 0 && seqs.every((x) => x.moves.length === 2), '3-1 iki hamle');
ok(seqs.some((x) => x.state.b[4] === 2), '3-1 ile 5. haneye kapı');

// çift: dört hamle
seqs = T.sequences(s, 0, [6, 6]);
ok(seqs.every((x) => x.moves.length === 4), '6-6 dört hamle');

// kırık taş önce girer; kapalı haneye giremez
s = empty(); s.bar[0] = 1; s.b[10] = 3; s.b[18] = -2; s.b[19] = -2;
let one = T.singles(s, 0, 6);  // giriş 18: kapalı
ok(one.length === 0, 'kapalı haneye giriş yok');
one = T.singles(s, 0, 4);      // giriş 20: boş
ok(one.length === 1 && one[0].from === T.BAR && one[0].to === 20, 'kırık taş girer');
seqs = T.sequences(s, 0, [6, 4]);
ok(seqs.length && seqs.every((x) => x.moves[0].from === T.BAR && x.moves.length === 2), 'kırık varken önce giriş');

// vurma
s = empty(); s.b[10] = 1; s.b[7] = -1;
let n2 = T.apply(s, 0, { from: 10, to: 7, die: 3 });
ok(n2.bar[1] === 1 && n2.b[7] === 1, 'tek taş vurulur');

// büyük zar kuralı: yalnız bir zar oynanabiliyorsa büyüğü
s = empty(); s.b[12] = 1; s.b[9] = -2; s.b[6] = -2; s.b[1] = -2; s.b[11] = -2; s.b[0] = -1;
// 12'den 1 ile 11 kapalı, 3 ile 9 kapalı; 6 ile 6 kapalı... daha basit kur:
s = empty(); s.b[20] = 1; s.b[14] = -2; s.b[16] = -2; s.b[13] = -2;
// zarlar 4 ve 6: 20→16 kapalı, 20→14 kapalı → oynanmaz
seqs = T.sequences(s, 0, [4, 6]);
ok(seqs.length === 1 && seqs[0].moves.length === 0, 'oynanamayan zar');
s = empty(); s.b[20] = 1; s.b[11] = -2; s.b[16] = -2;
// 5 ile 15, sonra 4 ile 11 kapalı; 4 ile 16 kapalı. Yalnız 5 oynanır.
seqs = T.sequences(s, 0, [4, 5]);
ok(seqs.length === 1 && seqs[0].moves.length === 1 && seqs[0].moves[0].die === 5, 'tek oynanan zar');
s = empty(); s.b[20] = 1; s.b[11] = -2; s.b[10] = -2; s.b[9] = -2;
// 2 ile 18 ya da 6 ile 14; ikisi birlikte 12 → serbest ise 2 hamle olur. 12 kapat:
s.b[12] = -2;
seqs = T.sequences(s, 0, [2, 6]);
ok(seqs.length === 1 && seqs[0].moves[0].die === 6, 'büyük zar kuralı');

// toplama
s = empty(); s.b[0] = 2; s.b[3] = 1;
one = T.singles(s, 0, 6);
ok(one.length === 1 && one[0].from === 3 && one[0].to === T.OFF, 'büyük zarla en uzaktaki toplanır');
one = T.singles(s, 0, 1);
ok(one.some((m) => m.from === 0 && m.to === T.OFF) && one.some((m) => m.from === 3 && m.to === 2), '1 ile toplama ve oynama');
s = empty(); s.b[0] = 2; s.b[8] = 1;
ok(!T.singles(s, 0, 1).some((m) => m.to === T.OFF), 'evde olmayan taş varken toplama yok');

// mars
s = empty(); s.off[0] = 15; s.off[1] = 0; s.b[5] = -15;
ok(T.winner(s) === 0 && T.gamePoints(s, 0) === 2, 'mars 2 puan');
s.off[1] = 1;
ok(T.gamePoints(s, 0) === 1, 'normal 1 puan');

// bilgisayar bilgisayara karşı oyunlar biter, taş sayısı hep 15
function seeded(x) { return () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); }
for (const lv of ['kolay', 'orta', 'zor']) {
  const r = seeded(lv.length * 977);
  let wins = [0, 0];
  for (let g = 0; g < 6; g++) {
    s = T.newGame(); let p = g % 2, turns = 0;
    while (T.winner(s) < 0 && turns < 600) {
      const d = [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)];
      const mv = T.choose(s, p, d, p === 0 ? lv : 'orta', r);
      const legal = T.sequences(s, p, d);
      ok(legal.some((x) => x.moves.length === mv.length), 'bilgisayar en çok zarı oynar');
      for (const m of mv) s = T.apply(s, p, m);
      ok(total(s, 0) === 15 && total(s, 1) === 15, 'taş kaybolmaz');
      p = 1 - p; turns++;
    }
    ok(T.winner(s) >= 0, `${lv} oyunu biter`);
    wins[T.winner(s)]++;
  }
}
// zor seviye kolaya karşı çoğunlukla kazanır
{
  const r = seeded(4242); let w = 0;
  for (let g = 0; g < 20; g++) {
    s = T.newGame(); let p = g % 2;
    while (T.winner(s) < 0) { const d = [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)]; for (const m of T.choose(s, p, d, p === 0 ? 'zor' : 'kolay', r)) s = T.apply(s, p, m); p = 1 - p; }
    if (T.winner(s) === 0) w++;
  }
  ok(w >= 12, 'zor seviye kolaydan güçlü (' + w + '/20)');
}

// çip: kazanan masa kadar kazanır, mars tek ellikte ×2, kaybeden masa kadar kaybeder
let pr = P.newProfile({ name: 'Test', uid: 'u1' }); pr.chips = 10000;
P.beginMatch(pr, 1000, 'tavla:t1');
ok(pr.chips === 9000, 'giriş ücreti düşer');
let r1 = T.settle(pr, P, true, 1);
ok(r1 && pr.chips === 11000 && !pr.activeMatch, 'kazanan +1000');
P.beginMatch(pr, 1000, 'tavla:t1'); T.settle(pr, P, false, 2);
ok(pr.chips === 9000, 'mars ile kaybeden −2000');
P.beginMatch(pr, 1000, 'okey:x');
ok(T.settle(pr, P, true, 1) === null, 'okey maçı tavla sonucuyla kapanmaz');
console.log(n + ' tavla testi geçti.');
