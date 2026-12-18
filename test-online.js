// Online tavla ve Dört Renk masaları: sunucu kuralları, sıra, gizlilik ve maç sonu (node test-online.js)
'use strict';
const assert = require('assert');
const T = require('./tavla.js');
const K = require('./kart-engine.js');
const { TavlaRoom, KartRoom, flipState, flipMove } = require('./games-room.js');

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
let seed = 12345;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const quiet = (r) => { for (const s of r.seats) if (s && !s.bot) s.connected = false; r.destroy(); };   // zamanlayıcı kurulmasın

/* ---------- tavla ---------- */
// çevirme: iki kez çevrilen tahta aynı kalır, taş sayısı korunur
{
  const s = T.newGame();
  ok(JSON.stringify(flipState(flipState(s))) === JSON.stringify(s), 'çift çevirme');
  const f = flipState(s);
  ok(T.pips(f, 0) === T.pips(s, 1) && T.pips(f, 1) === T.pips(s, 0), 'çevrilen tahtada pip');
  ok(flipMove({ from: 24, to: -1 }).from === 24 && flipMove({ from: 5, to: 2 }).to === 21, 'hamle çevirme');
}

function playTavla(len, leaveAt) {
  const r = new TavlaRoom({ code: '11111', options: { len, stake: 't1' }, rng, botDelay: 0 });
  const a = r.join('Ali', '', { level: 3 }), b = r.join('Veli', '', { level: 5 });
  quiet(r);
  ok(r.start(1).ok === false, 'yalnız masa sahibi başlatır');
  ok(r.start(0).ok, 'maç başladı');
  quiet(r);
  ok(r.status === 'playing' && r.phase === 'roll', 'ilk durum');
  const open = r.log.find((e) => e.t === 'open');
  ok(open && open.d[0] !== open.d[1] && (open.d[0] > open.d[1] ? 0 : 1) === r.turn, 'açılış zarı büyük atan başlar');
  ok(r.command(1 - r.turn, { cmd: 'roll' }).ok === false, 'sırası olmayan zar atamaz');
  let turns = 0;
  while (r.status === 'playing' || r.status === 'roundEnd') {
    if (r.status === 'roundEnd') { ok(r.command(0, { cmd: 'next' }).ok, 'sonraki el'); quiet(r); continue; }
    const p = r.turn;
    if (leaveAt && turns === leaveAt) { r.leave(p); break; }
    ok(r.command(p, { cmd: 'roll' }).ok, 'zar');
    quiet(r);
    // her hamle oyuncunun kendi gözünden gönderilir (1. koltuk çevrilmiş tahta görür)
    let guard = 0;
    while (r.status === 'playing' && r.turn === p && r.phase === 'move' && guard++ < 8) {
      const view = r.snapshot(p);
      ok(view.turn === 0, 'sıradaki kendini 0 görür');
      const left = view.dice.length === 4 ? view.dice.slice(view.used.length) : view.dice.filter((_, j) => !view.used.includes(j));
      const seqs = T.sequences(view.s, 0, left, true).filter((x) => x.moves.length);
      ok(seqs.length > 0, 'görünen tahtada hamle var');
      const m = seqs[Math.floor(rng() * seqs.length)].moves[0];
      // önce yanlış bir hamle denenir
      ok(r.command(p, { cmd: 'move', move: { from: 3, to: 20, die: 1 } }).ok === false, 'kuralsız hamle reddedilir');
      if (guard === 1 && rng() < 0.3) {
        ok(r.command(p, { cmd: 'move', move: m }).ok, 'hamle');
        if (r.turn === p && r.phase === 'move' && r.status === 'playing') { ok(r.command(p, { cmd: 'undo' }).ok, 'geri al'); quiet(r); continue; }
        quiet(r); continue;
      }
      ok(r.command(p, { cmd: 'move', move: m }).ok, 'hamle');
      quiet(r);
    }
    const sum = (s, k) => s.b.reduce((t, x) => t + (k ? Math.max(0, -x) : Math.max(0, x)), 0) + s.bar[k] + s.off[k];
    ok(sum(r.s, 0) === 15 && sum(r.s, 1) === 15, 'taş sayısı 15');
    turns++;
    if (turns > 4000) throw new Error('bitmedi');
  }
  return { r, a, b };
}
for (const len of [1, 3]) {
  const { r } = playTavla(len);
  ok(r.status === 'matchEnd' && r.result && r.score[r.result.winner] >= len, `tavla ${len} sayı maçı bitti`);
  const v0 = r.snapshot(0), v1 = r.snapshot(1);
  ok(v0.result.winner === 1 - v1.result.winner, 'kazanan iki tarafta tutarlı');
  ok(v0.score[0] === v1.score[1], 'skor çevrilir');
}
{
  const { r } = playTavla(5, 3);
  ok(r.status === 'matchEnd' && r.result.reason === 'left', 'masadan kalkan maçı kaybeder');
}
// bilgisayar rakip ve süre dolması
{
  const r = new TavlaRoom({ code: '22222', options: { len: 1 }, rng, botDelay: 0 });
  r.join('Ali', '', {});
  quiet(r);
  r.start(0); quiet(r);
  ok(r.seats[1].bot, 'boş koltuğa bilgisayar oturur');
  let g = 0;
  while (r.status === 'playing' && g++ < 3000) { if (r.turn === 1) r.botStep(); else r.timeout(); }
  ok(r.status === 'matchEnd', 'bilgisayar ve süre dolmasıyla maç biter');
}

/* ---------- Dört Renk ---------- */
{
  const r = new KartRoom({ code: '33333', options: { rounds: 3, table: -1 }, rng, botDelay: 0 });
  r.join('Ali', '', {}); r.join('Veli', '', {});
  quiet(r);
  ok(r.start(0).ok, 'Dört Renk başladı');
  quiet(r);
  ok(r.seats[2].bot && r.seats[3].bot && !r.seats[1].bot, 'boş koltuklara bot');
  let g = 0;
  while ((r.status === 'playing' || r.status === 'roundEnd') && g++ < 20000) {
    if (r.status === 'roundEnd') { ok(r.command(0, { cmd: 'next' }).ok, 'sonraki el'); quiet(r); continue; }
    const st = r.st, s = st.turn;
    if (r.seats[s].bot) { r.botStep(); continue; }
    const v = r.snapshot(s);
    // gizlilik: rakip kartları ve deste görünmez
    ok(v.st.turn === 0 && v.st.hands[0].length === st.hands[s].length, 'kendi eli görünür');
    ok(v.st.hands.slice(1).every((h) => h.every((c) => c === 0)), 'rakip kartları gizli');
    ok(v.st.deck.every((c) => c === 0) && v.st.seed === undefined, 'deste gizli');
    ok(v.st.hands[1].length === st.hands[(s + 1) % 4].length, 'sağdaki rakip sıradaki koltuk');
    ok(r.command((s + 1) % 4, { cmd: 'draw' }).ok === false, 'sırası olmayan çekemez');
    const can = K.playable(st, s);
    if (can.length) {
      const c = can[0];
      const res = r.command(s, { cmd: 'play', id: c.id, color: K.isWild(c) ? 'z' : undefined, call: st.hands[s].length === 2 });
      ok(res.ok, 'kart atıldı');
    } else if (st.drawn !== null) ok(r.command(s, { cmd: 'pass' }).ok, 'geç');
    else ok(r.command(s, { cmd: 'draw' }).ok, 'çek');
    quiet(r);
    const total = st.deck.length + st.pile.length + st.hands.reduce((t, h) => t + h.length, 0);
    ok(total === 108, 'kart sayısı 108');
  }
  ok(r.status === 'matchEnd' && r.hist.length === 3, 'Dört Renk 3 el sonunda maç bitti');
  const v1 = r.snapshot(1);
  ok(v1.totals[0] === r.totals[1] && v1.result.totals[3] === r.totals[0], 'puanlar koltuğa göre döner');
}
// masadan kalkanın yerine bot, sonradan gelen botun yerine oturur
{
  const r = new KartRoom({ code: '44444', options: {}, rng, botDelay: 0 });
  r.join('Ali', '', {}); const b = r.join('Veli', '', {});
  quiet(r); r.start(0); quiet(r);
  r.leave(1); quiet(r);
  ok(r.seats[1].bot, 'kalkanın yerine bot');
  const c = r.join('Can', '', {}); quiet(r);
  ok(c.seat === 1 && !r.seats[1].bot, 'yeni gelen botun yerine oturur');
  ok(r.seatOf(b.token) < 0, 'kalkanın anahtarı geçersiz');
  for (let i = 0; i < 40 && r.status === 'playing'; i++) r.timeout();
  ok(r.status === 'playing' || r.status === 'roundEnd' || r.status === 'matchEnd', 'süre dolması kural dışı durum yaratmaz');
}
// çipli masada maç başladıktan sonra kimse botun yerine oturamaz
{
  const r = new KartRoom({ code: '44445', options: { table: 0 }, rng, botDelay: 0 });
  r.join('Ali', '', {}); quiet(r); r.start(0); quiet(r);
  ok(r.options.stake > 0, 'çipli masa');
  ok(!r.hasSpace() && r.join('Can', '', {}).error, 'çipli masada sonradan katılınamaz');
}
// sohbet süzgeci
{
  const r = new TavlaRoom({ code: '55555', options: {}, rng });
  r.join('Ali', '', {}); quiet(r);
  r.chat(0, 'merhaba salak'); quiet(r);
  ok(r.chatLog.length === 1 && !/salak/.test(r.chatLog[0].text), 'sohbet süzülür');
}
console.log(`${n} online masa testi geçti.`);
