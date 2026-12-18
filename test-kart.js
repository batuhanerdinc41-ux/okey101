/* Dört Renk kural testleri ve bot simülasyonu: node test-kart.js */
'use strict';
const K = require('./kart-engine.js');
const P = require('./profile.js');
let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.error('HATA:', name); } };
const card = (c, v, id) => ({ id, c, v });

// deste
const d = K.makeDeck();
ok(d.length === 108, 'deste 108 kart');
ok(new Set(d.map((c) => c.id)).size === 108, 'kart kimlikleri tekil');
ok(d.filter((c) => c.c === 'y').length === 25, 'her renkte 25 kart');
ok(d.filter((c) => c.v === 'j').length === 4 && d.filter((c) => c.v === 'j4').length === 4, '4 joker, 4 joker +4');
ok(K.handPoints(d) === 4 * (0 + 2 * 45 + 6 * 20) + 8 * 50, 'deste puanı');

// dağıtım
const s = K.newRound({ seed: 7 });
ok(s.hands.every((h) => h.length === 7), 'herkese 7 kart');
ok(typeof K.top(s).v === 'number', 'ilk açılan kart sayı');
ok(s.deck.length + s.pile.length + 28 === 108, 'kart kaybolmuyor');

// eşleşme
const t = { n: 4, pile: [card('y', 5, 900)], color: 'y', hands: [[], [], [], []], drawn: null };
ok(K.canPlay(t, card('y', 9, 1)), 'aynı renk');
ok(K.canPlay(t, card('s', 5, 2)), 'aynı sayı');
ok(!K.canPlay(t, card('s', 6, 3)), 'farklı renk ve sayı atılamaz');
ok(K.canPlay(t, card(null, 'j', 4)), 'joker her zaman');
t.pile.push(card(null, 'j', 901)); t.color = 'z';
ok(K.canPlay(t, card('z', 1, 5)) && !K.canPlay(t, card('y', 1, 6)), 'jokerden sonra seçilen renk');

// özel kartlar
function scenario(hands, topCard, color, turn = 0) {
  return { n: hands.length, deck: K.makeDeck().slice(0, 40).map((c) => ({ ...c, id: c.id + 1000 })), pile: [topCard], hands, color, dir: 1, turn, drawn: null, called: hands.map(() => false), winner: -1, seq: 0, last: null, seed: 3 };
}
let q = scenario([[card('y', 'pas', 1), card('y', 3, 2), card('z', 3, 3)], [card('s', 1, 4)], [card('s', 2, 5)], [card('s', 3, 6)]], card('y', 9, 99), 'y');
let ev = K.play(q, 0, 1);
ok(ev && ev.skipped === 1 && q.turn === 2, 'Pas sıradakini atlar');
q = scenario([[card('y', 'don', 1), card('y', 3, 2), card('z', 3, 3)], [card('s', 1, 4)], [card('s', 2, 5)], [card('s', 3, 6)]], card('y', 9, 99), 'y');
ev = K.play(q, 0, 1);
ok(ev.reversed && q.dir === -1 && q.turn === 3, 'Dön yönü çevirir');
q = scenario([[card('y', 'c2', 1), card('y', 3, 2), card('z', 3, 3)], [card('s', 1, 4)], [card('s', 2, 5)], [card('s', 3, 6)]], card('y', 9, 99), 'y');
ev = K.play(q, 0, 1);
ok(ev.drew === 2 && q.hands[1].length === 3 && q.turn === 2, '+2: sıradaki 2 çeker, sırası geçer');
q = scenario([[card(null, 'j4', 1), card('y', 3, 2), card('z', 3, 3)], [card('s', 1, 4)], [card('s', 2, 5)], [card('s', 3, 6)]], card('y', 9, 99), 'y');
ok(K.play(q, 0, 1) === null, 'joker renk seçmeden atılamaz');
ev = K.play(q, 0, 1, 's');
ok(ev.drew === 4 && q.hands[1].length === 5 && q.color === 's' && q.turn === 2, 'Joker +4');
ok(K.play(q, 3, 6) === null, 'sırası gelmeyen atamaz');

// ALAZ çağrısı
q = scenario([[card('y', 1, 1), card('y', 2, 2)], [card('s', 1, 4)], [card('s', 2, 5)], [card('s', 3, 6)]], card('y', 9, 99), 'y');
ev = K.play(q, 0, 1);
ok(ev.penalty === 2 && q.hands[0].length === 3, 'ALAZ demeyen 2 kart ceza çeker');
q = scenario([[card('y', 1, 1), card('y', 2, 2)], [card('s', 1, 4)], [card('s', 2, 5)], [card('s', 3, 6)]], card('y', 9, 99), 'y');
ok(K.call(q, 0), 'iki kartla ALAZ denir');
ev = K.play(q, 0, 1);
ok(ev.penalty === 0 && q.hands[0].length === 1, 'ALAZ diyen ceza çekmez');
q.turn = 0;
ev = K.play(q, 0, 2);
ok(ev.won && q.winner === 0, 'son kartı atan eli kazanır');
const sc = K.roundScores(q);
ok(sc[0] === 0 && sc[1] === 1 && sc[2] === 2 && sc[3] === 3, 'el puanı');

// çekme ve geçme
q = scenario([[card('s', 7, 1)], [card('s', 1, 4)], [card('s', 2, 5)], [card('s', 3, 6)]], card('y', 9, 99), 'y');
q.deck = [card('k', 1, 50), card('y', 4, 51)];
ev = K.draw(q, 0);
ok(ev.playable && q.drawn === 51 && q.turn === 0, 'uyan kart çekilince sıra bekler');
ok(K.play(q, 0, 1) === null, 'çekilen kart dışında kart atılamaz');
ok(K.pass(q, 0) && q.turn === 1, 'geç');
q.turn = 0;
ev = K.draw(q, 0);
ok(!ev.playable && q.turn === 1, 'uymayan kart çekilince sıra geçer');

// deste biterse yer kartları karılır
q = scenario([[card('s', 7, 1)], [], [], []], card('y', 9, 99), 'y');
q.deck = []; q.pile = [card('k', 1, 60), card('k', 2, 61), card('y', 9, 99)];
const got = K.drawCards(q, 0, 2);
ok(got.length === 2 && q.pile.length === 1 && q.pile[0].id === 99, 'deste yeniden karılır, üst kart kalır');

// bot simülasyonu: binlerce el, kural ihlali ve takılma yok
let rounds = 0, stuck = 0, totalTurns = 0;
const wins = [0, 0, 0, 0];
for (let g = 0; g < 1500; g++) {
  const levels = ['kolay', 'orta', 'zor', ['kolay', 'orta', 'zor'][g % 3]];
  const st = K.newRound({ seed: 1000 + g, first: g % 4 });
  const r = K.rng(g);
  let turns = 0;
  while (st.winner < 0 && turns < 3000) {
    const before = st.seq;
    K.botTurn(st, st.turn, levels[st.turn], r);
    if (st.seq === before) { stuck++; break; }
    turns++;
    const total = st.deck.length + st.pile.length + st.hands.reduce((a, h) => a + h.length, 0);
    if (total !== 108) { fail++; console.error('kart sayısı bozuldu', total); break; }
  }
  if (st.winner >= 0) { rounds++; wins[st.winner]++; }
  totalTurns += turns;
}
ok(stuck === 0, 'botlar takılmıyor');
ok(rounds === 1500, 'her el bitiyor (' + rounds + ')');
ok(wins[2] > wins[0], `zor bot kolaydan çok kazanır (kolay ${wins[0]}, orta ${wins[1]}, zor ${wins[2]})`);

// maç ekonomisi okeyle aynı kural: kazanan masa ×4, 2. kaybetmez, diğerleri masa kadar kaybeder
const prof = P.newProfile({ name: 'Deneme' });
prof.chips = 20000;
P.beginMatch(prof, 3000, 'kart:1');
ok(prof.chips === 17000 && prof.activeMatch.key === 'kart:1', 'giriş ücreti düşer');
let m = P.settleMatch(prof, { totals: [0, 40, 80, 120], me: 0, esli: false, hazard: 0 });
ok(m.won && m.net === 12000 && prof.chips === 32000, 'kazanan masa ×4');
P.beginMatch(prof, 3000, 'kart:2');
m = P.settleMatch(prof, { totals: [40, 0, 80, 120], me: 0, esli: false, hazard: 0 });
ok(m.net === 0 && prof.chips === 32000, '2. olan kaybetmez');
P.beginMatch(prof, 3000, 'kart:3');
m = P.settleMatch(prof, { totals: [120, 0, 80, 40], me: 0, esli: false, hazard: 0 });
ok(m.net === -3000 && prof.chips === 29000, 'sonuncu masa kadar kaybeder');

console.log(`Dört Renk: ${pass} test geçti, ${fail} hata. Bot maçları: ${rounds} el, ortalama ${Math.round(totalTurns / 1500)} hamle; kazanma kolay/orta/zor/karışık: ${wins.join('/')}`);
if (fail) process.exit(1);
