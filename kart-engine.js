/* Dört Renk: Alaz Studio'nun renk ve sayı eşleştirmeli kart oyunu. Kurallar ve botlar.
   Sunucuda da tarayıcıda da çalışır (node test-kart.js ile test edilir).

   Deste (108 kart): 4 renk (Yakut, Zümrüt, Safir, Kehribar). Her renkte bir 0, ikişer 1-9, ikişer Pas, Dön ve +2.
   Ayrıca 4 Joker (renk seçtirir) ve 4 Joker +4 (renk seçtirir, sıradaki 4 kart çeker ve sırası geçer).
   Sırası gelen, yerdeki kartla aynı renkte ya da aynı sayı/simgede bir kart atar; atamıyorsa bir kart çeker.
   Çektiği kart uyuyorsa hemen atabilir, yoksa sıra geçer. Elinde tek kart kalırken "ALAZ!" demeyen 2 kart ceza çeker.
   Elini ilk bitiren eli kazanır; diğerlerinin elinde kalan kartlar ceza puanı yazar. Maç sonunda en az puan kazanır. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AlazKart = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLORS = ['y', 'z', 's', 'k'];
  const COLOR_NAME = { y: 'Yakut', z: 'Zümrüt', s: 'Safir', k: 'Kehribar' };
  const ACTIONS = ['pas', 'don', 'c2'];
  const HAND = 7;
  const CALL_PENALTY = 2;

  function makeDeck() {
    const d = [];
    let id = 0;
    for (const c of COLORS) {
      d.push({ id: id++, c, v: 0 });
      for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) d.push({ id: id++, c, v: n });
      for (const a of ACTIONS) for (let k = 0; k < 2; k++) d.push({ id: id++, c, v: a });
    }
    for (let k = 0; k < 4; k++) d.push({ id: id++, c: null, v: 'j' });
    for (let k = 0; k < 4; k++) d.push({ id: id++, c: null, v: 'j4' });
    return d;
  }
  // Tohumlu rastgele sayı (mulberry32); tohum verilmezse Math.random
  function rng(seed) {
    if (seed === undefined || seed === null) return Math.random;
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, r) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  const isWild = (card) => card.c === null;
  const points = (card) => (typeof card.v === 'number' ? card.v : isWild(card) ? 50 : 20);
  const handPoints = (hand) => hand.reduce((s, c) => s + points(c), 0);
  const top = (s) => s.pile[s.pile.length - 1];

  // Yeni el. players: koltuk sayısı (2-4), first: ilk oynayacak koltuk
  function newRound(opts = {}) {
    const n = Math.min(4, Math.max(2, opts.players || 4));
    const r = rng(opts.seed);
    const deck = shuffle(makeDeck(), r);
    const hands = [];
    for (let i = 0; i < n; i++) hands.push([]);
    for (let k = 0; k < HAND; k++) for (let i = 0; i < n; i++) hands[i].push(deck.pop());
    // ilk açılan kart sayı olmalı; değilse destenin altına konur
    let first = deck.pop(), guard = 0;
    while (typeof first.v !== 'number' && guard++ < 200) { deck.unshift(first); first = deck.pop(); }
    const s = {
      n, deck, pile: [first], hands, color: first.c, dir: 1,
      turn: ((opts.first || 0) % n + n) % n,
      drawn: null,              // bu sırada çekilen kart (atılabilir ya da geçilir)
      called: hands.map(() => false),
      winner: -1, seq: 0, last: null,
      seed: Math.floor(r() * 4294967296),
    };
    return s;
  }
  const nextSeat = (s, from, steps = 1) => (((from + s.dir * steps) % s.n) + s.n) % s.n;

  function canPlay(s, card) {
    if (!card) return false;
    if (isWild(card)) return true;
    const t = top(s);
    return card.c === s.color || (!isWild(t) && card.v === t.v);
  }
  function playable(s, seat) {
    const h = s.hands[seat] || [];
    if (s.drawn !== null) { const c = h.find((x) => x.id === s.drawn); return c && canPlay(s, c) ? [c] : []; }
    return h.filter((c) => canPlay(s, c));
  }

  // Desteden kart çeker; deste biterse yerdeki kartlar (en üstteki hariç) karılıp deste olur
  function drawCards(s, seat, k) {
    const got = [];
    const r = rng(s.seed);
    for (let i = 0; i < k; i++) {
      if (!s.deck.length) {
        const keep = s.pile.pop();
        s.deck = shuffle(s.pile, r);
        s.pile = [keep];
        s.seed = Math.floor(r() * 4294967296);
        if (!s.deck.length) break;
      }
      const c = s.deck.pop();
      s.hands[seat].push(c);
      got.push(c);
    }
    if (s.hands[seat].length > 1) s.called[seat] = false;
    return got;
  }

  function call(s, seat) {
    if (s.winner >= 0) return false;
    const h = s.hands[seat];
    if (h.length > 2 || h.length < 1) return false;
    s.called[seat] = true;
    return true;
  }

  // Kart atar. color: joker için seçilen renk. Dönen değer: olay (çizim ve ses için) ya da hata için null
  function play(s, seat, cardId, color) {
    if (s.winner >= 0 || seat !== s.turn) return null;
    const h = s.hands[seat];
    const i = h.findIndex((c) => c.id === cardId);
    if (i < 0) return null;
    const card = h[i];
    if (s.drawn !== null && s.drawn !== cardId) return null;
    if (!canPlay(s, card)) return null;
    if (isWild(card) && !COLORS.includes(color)) return null;
    h.splice(i, 1);
    s.pile.push(card);
    s.color = isWild(card) ? color : card.c;
    s.drawn = null;
    const ev = { t: 'play', seat, card, color: s.color, penalty: 0, target: -1, drew: 0, skipped: -1, reversed: false, won: false };
    // tek kart kaldı ve "ALAZ!" denmedi: ceza
    if (h.length === 1 && !s.called[seat]) { ev.penalty = drawCards(s, seat, CALL_PENALTY).length; }
    if (!h.length) { s.winner = seat; ev.won = true; s.seq++; s.last = ev; return ev; }
    let step = 1;
    if (card.v === 'don') { s.dir = -s.dir; ev.reversed = true; if (s.n === 2) step = 2; }
    if (card.v === 'pas') { ev.skipped = nextSeat(s, seat); step = 2; }
    if (card.v === 'c2' || card.v === 'j4') {
      const t = nextSeat(s, seat);
      ev.target = t; ev.skipped = t;
      ev.drew = drawCards(s, t, card.v === 'c2' ? 2 : 4).length;
      step = 2;
    }
    s.turn = nextSeat(s, seat, step);
    s.seq++; s.last = ev;
    return ev;
  }

  // Sırası gelen atamıyorsa (ya da atmak istemiyorsa) bir kart çeker
  function draw(s, seat) {
    if (s.winner >= 0 || seat !== s.turn || s.drawn !== null) return null;
    const got = drawCards(s, seat, 1);
    const ev = { t: 'draw', seat, card: got[0] || null, playable: false };
    if (got[0] && canPlay(s, got[0])) { s.drawn = got[0].id; ev.playable = true; }
    else { s.drawn = null; s.turn = nextSeat(s, seat); }
    s.seq++; s.last = ev;
    return ev;
  }
  // Çekilen kart uysa da atılmazsa sıra geçer
  function pass(s, seat) {
    if (s.winner >= 0 || seat !== s.turn || s.drawn === null) return null;
    s.drawn = null;
    s.turn = nextSeat(s, seat);
    const ev = { t: 'pass', seat };
    s.seq++; s.last = ev;
    return ev;
  }

  // El sonu: kazanan 0, diğerleri elindeki kartların puanı
  function roundScores(s) {
    return s.hands.map((h, i) => (i === s.winner ? 0 : handPoints(h)));
  }

  /* ---- botlar ---- */
  function bestColor(hand, r) {
    const cnt = { y: 0, z: 0, s: 0, k: 0 };
    for (const c of hand) if (c.c) cnt[c.c] += 1 + (typeof c.v === 'number' ? c.v / 20 : 0.6);
    const best = Math.max(...COLORS.map((c) => cnt[c]));
    const pool = COLORS.filter((c) => cnt[c] === best);
    return pool[Math.floor(r() * pool.length)];
  }
  // level: kolay | orta | zor. Dönen: { t: 'play', id, color, call } ya da { t: 'draw' } ya da { t: 'pass' }
  function botMove(s, seat, level = 'orta', rnd) {
    const r = rnd || Math.random;
    const hand = s.hands[seat];
    const opts = playable(s, seat);
    if (!opts.length) return s.drawn !== null ? { t: 'pass' } : { t: 'draw' };
    const nxt = nextSeat(s, seat);
    const nxtCount = s.hands[nxt].length;
    const minOther = Math.min(...s.hands.map((h, i) => (i === seat ? 99 : h.length)));
    let pick;
    if (level === 'kolay') {
      pick = opts[Math.floor(r() * opts.length)];
    } else {
      const score = (c) => {
        let v = 0;
        const wild = isWild(c), act = !wild && typeof c.v !== 'number';
        if (wild) v -= level === 'zor' ? 40 : 25;         // jokeri sona sakla
        if (typeof c.v === 'number') v += c.v * 1.2;       // yüksek sayıdan kurtul
        if (act) v += 8;
        // sıradaki oyuncu bitmeye yakınsa onu cezalandıran kart öne çıkar
        if (nxtCount <= 2 && (c.v === 'c2' || c.v === 'j4' || c.v === 'pas')) v += level === 'zor' ? 70 : 40;
        if (minOther <= 1 && c.v === 'don' && nxtCount <= 1) v += 30;
        // aynı renkte çok kartı varsa o rengi koru
        if (!wild) v += hand.filter((x) => x.c === c.c).length * (level === 'zor' ? 3 : 2);
        if (!wild && c.c !== s.color && level === 'zor') v += 2;
        return v + r() * (level === 'zor' ? 2 : 6);
      };
      pick = opts.slice().sort((a, b) => score(b) - score(a))[0];
      // çekilen kart joker değilse ve zor botun elinde iyi bir alternatif yoksa yine atar
    }
    const rest = hand.filter((c) => c.id !== pick.id);
    const color = isWild(pick) ? bestColor(rest.length ? rest : hand, r) : null;
    const forget = level === 'kolay' ? 0.35 : level === 'orta' ? 0.1 : 0;
    const doCall = hand.length === 2 && r() >= forget;
    return { t: 'play', id: pick.id, color, call: doCall };
  }

  // Bir hamleyi bota oynatır (botun çağrısı dahil). Dönen olay(lar)
  function botTurn(s, seat, level, rnd) {
    const out = [];
    let m = botMove(s, seat, level, rnd);
    if (m.t === 'draw') {
      const ev = draw(s, seat);
      if (ev) out.push(ev);
      if (!ev || !ev.playable) return out;
      m = botMove(s, seat, level, rnd);
    }
    if (m.t === 'pass') { const ev = pass(s, seat); if (ev) out.push(ev); return out; }
    if (m.t === 'play') {
      if (m.call) { call(s, seat); out.push({ t: 'call', seat }); }
      const ev = play(s, seat, m.id, m.color);
      if (ev) out.push(ev);
    }
    return out;
  }

  const label = (card) => (card.v === 'pas' ? 'Pas' : card.v === 'don' ? 'Dön' : card.v === 'c2' ? '+2' : card.v === 'j' ? 'Joker' : card.v === 'j4' ? 'Joker +4' : String(card.v));
  const describe = (card) => (isWild(card) ? label(card) : `${COLOR_NAME[card.c]} ${label(card)}`);

  return {
    COLORS, COLOR_NAME, HAND, CALL_PENALTY, makeDeck, rng, shuffle, isWild, points, handPoints, top,
    newRound, nextSeat, canPlay, playable, drawCards, call, play, draw, pass, roundScores,
    botMove, botTurn, bestColor, label, describe,
  };
});
