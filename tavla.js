/* ALAZ Tavla: kurallar, hamle üretici ve bilgisayar rakibi (telefonda ve sunucuda aynı dosya).
   Tahta: 24 hane, dizin 0..23. b[i] > 0 beyaz (oyuncu 0, "sen"), b[i] < 0 siyah (oyuncu 1, bilgisayar).
   Beyaz 23'ten 0'a doğru gider, evi 0..5; siyah 0'dan 23'e gider, evi 18..23.
   Kırık taşlar bar[p], toplanan taşlar off[p]. Hamle: { from, to, die, hit } — from = BAR (24) kırıktan giriş, to = OFF (-1) taş toplama.
   Türk tavlası: çift gelirse dört hamle; oynanabilecek en çok zar oynanır, tek zar oynanabiliyorsa büyük olan oynanır.
   Oyun bitince kaybedenin hiç taşı toplanmadıysa mars (2 puan), değilse 1 puan. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AlazTavla = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BAR = 24, OFF = -1, N = 15;
  const STAKES = [
    { id: 't0', name: 'Çırak', entry: 0, minLevel: 1 },
    { id: 't1', name: 'Kahvehane', entry: 1000, minLevel: 1 },
    { id: 't2', name: 'Usta', entry: 5000, minLevel: 3 },
    { id: 't3', name: 'Salon', entry: 25000, minLevel: 6 },
    { id: 't4', name: 'Saray', entry: 100000, minLevel: 10 },
  ];
  const LENGTHS = [1, 3, 5];

  function newGame() {
    const b = Array(24).fill(0);
    b[23] = 2; b[12] = 5; b[7] = 3; b[5] = 5;
    b[0] = -2; b[11] = -5; b[16] = -3; b[18] = -5;
    return { b, bar: [0, 0], off: [0, 0] };
  }
  const clone = (s) => ({ b: s.b.slice(), bar: s.bar.slice(), off: s.off.slice() });
  const own = (s, p, i) => (p === 0 ? s.b[i] > 0 : s.b[i] < 0);
  const cnt = (s, p, i) => (p === 0 ? Math.max(0, s.b[i]) : Math.max(0, -s.b[i]));
  const oppCnt = (s, p, i) => cnt(s, 1 - p, i);
  const dir = (p) => (p === 0 ? -1 : 1);
  const entry = (p, d) => (p === 0 ? 24 - d : d - 1);
  const inHome = (p, i) => (p === 0 ? i <= 5 : i >= 18);
  // eve uzaklık: beyazda i+1, siyahta 24-i (kırık taş 25)
  const dist = (p, i) => (i === BAR ? 25 : p === 0 ? i + 1 : 24 - i);

  function allHome(s, p) {
    if (s.bar[p]) return false;
    for (let i = 0; i < 24; i++) if (own(s, p, i) && !inHome(p, i)) return false;
    return true;
  }
  function pips(s, p) {
    let n = s.bar[p] * 25;
    for (let i = 0; i < 24; i++) n += cnt(s, p, i) * dist(p, i);
    return n;
  }

  // Bir zarla oynanabilecek tek hamleler
  function singles(s, p, d) {
    const out = [];
    const tryTo = (from, to) => {
      if (to < 0 || to > 23) return;
      if (oppCnt(s, p, to) >= 2) return;
      out.push({ from, to, die: d, hit: oppCnt(s, p, to) === 1 });
    };
    if (s.bar[p]) { tryTo(BAR, entry(p, d)); return out; }
    const home = allHome(s, p);
    for (let i = 0; i < 24; i++) {
      if (!own(s, p, i)) continue;
      const to = i + dir(p) * d;
      if (to >= 0 && to <= 23) tryTo(i, to);
      else if (home) {
        const k = dist(p, i);
        if (k === d) out.push({ from: i, to: OFF, die: d, hit: false });
        else if (k < d) {
          // büyük zarla toplama: daha uzakta taş yoksa
          let farther = false;
          for (let j = 0; j < 24; j++) if (own(s, p, j) && dist(p, j) > k) { farther = true; break; }
          if (!farther) out.push({ from: i, to: OFF, die: d, hit: false });
        }
      }
    }
    return out;
  }

  function apply(s, p, m) {
    const n = clone(s), sg = p === 0 ? 1 : -1;
    if (m.from === BAR) n.bar[p]--; else n.b[m.from] -= sg;
    if (m.to === OFF) n.off[p]++;
    else {
      if (oppCnt(n, p, m.to) === 1) { n.b[m.to] = 0; n.bar[1 - p]++; }
      n.b[m.to] += sg;
    }
    return n;
  }
  const key = (s) => s.b.join(',') + '|' + s.bar.join(',') + '|' + s.off.join(',');

  // Bu zarlarla oynanabilecek bütün tam diziler (en çok zar kuralı ve büyük zar kuralı uygulanmış)
  // exact: zarlar olduğu gibi (oynanırken kalan zarlar); değilse atılan iki zar, çift dörde açılır
  function sequences(s, p, dice, exact) {
    dice = dice.filter((d) => d >= 1 && d <= 6);
    if (!exact && dice.length === 2 && dice[0] === dice[1]) dice = [dice[0], dice[0], dice[0], dice[0]];
    if (!dice.length) return [{ moves: [], state: s }];
    const orders = dice.length === 2 && dice[0] !== dice[1] ? [[dice[0], dice[1]], [dice[1], dice[0]]] : [dice];
    let best = 0;
    const all = [];
    const seen = new Set();
    for (const ord of orders) {
      const walk = (st, i, moves) => {
        const opts = i < ord.length ? singles(st, p, ord[i]) : [];
        if (!opts.length || st.off[p] === N) {
          if (moves.length >= best) {
            if (moves.length > best) { best = moves.length; }
            const k = moves.map((m) => m.from + '>' + m.to).join(';');
            if (!seen.has(k)) { seen.add(k); all.push({ moves: moves.slice(), state: st }); }
          }
          return;
        }
        const tried = new Set();
        for (const m of opts) {
          const t = m.from + '>' + m.to;
          if (tried.has(t)) continue;
          tried.add(t);
          moves.push(m);
          walk(apply(st, p, m), i + 1, moves);
          moves.pop();
        }
      };
      walk(s, 0, []);
    }
    let res = all.filter((x) => x.moves.length === best);
    if (best === 1 && dice.length === 2 && dice[0] !== dice[1]) {
      const hi = Math.max(dice[0], dice[1]);
      if (res.some((x) => x.moves[0].die === hi)) res = res.filter((x) => x.moves[0].die === hi);
    }
    return res;
  }
  // Aynı sonuca giden diziler bir kez sayılır (bilgisayar için)
  function finals(seqs) {
    const m = new Map();
    for (const x of seqs) { const k = key(x.state); if (!m.has(k)) m.set(k, x); }
    return [...m.values()];
  }

  function winner(s) { return s.off[0] === N ? 0 : s.off[1] === N ? 1 : -1; }
  function gamePoints(s, w) { return s.off[1 - w] === 0 ? 2 : 1; }

  /* ---------- bilgisayar ---------- */
  // Doğrudan vuruş olasılığı (36'da), mesafe 1..12
  const SHOT = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3];
  function contact(s) {
    // beyazın en geri taşı siyahın en ileri taşının gerisinde mi
    let w = s.bar[0] ? 24 : -1, k = s.bar[1] ? -1 : 24;
    for (let i = 0; i < 24; i++) { if (s.b[i] > 0) w = Math.max(w, i); if (s.b[i] < 0) k = Math.min(k, i); }
    if (s.bar[1]) k = -1;
    return w > k;
  }
  function evaluate(s, p, lvl) {
    const o = 1 - p;
    if (s.off[p] === N) return 1e6;
    let v = (pips(s, o) - pips(s, p)) * 1.0 + s.off[p] * 3;
    if (!contact(s)) return v + s.off[p] * 6;
    const w = lvl === 'zor' ? 1 : lvl === 'orta' ? 0.8 : 0.5;
    v += s.bar[o] * 14 * w - s.bar[p] * 12 * w;
    let run = 0;
    for (let i = 0; i < 24; i++) {
      const c = cnt(s, p, i);
      const d = dist(p, i);
      if (c >= 2) {
        v += (d <= 6 ? 6 : d <= 9 ? 4 : 2) * w;
        if (d <= 6 && s.bar[o]) v += 3 * w;   // kapı kapat
        run++; if (run >= 3) v += run * 2 * w;
      } else run = 0;
      if (c === 1) {
        // açık taş: rakibin vurma olasılığına göre ceza
        let shots = 0;
        if (s.bar[o]) { const k = o === 0 ? 24 - i : i + 1; if (k >= 1 && k <= 12) shots += SHOT[k]; }
        for (let j = 0; j < 24; j++) {
          if (!cnt(s, o, j)) continue;
          const k = o === 0 ? j - i : i - j;   // rakibin bu taşa uzaklığı
          if (k >= 1 && k <= 12) shots += SHOT[k];
        }
        shots = Math.min(shots, 30);
        v -= shots * (0.25 + (25 - d) / 40) * w * 1.6;
      }
    }
    // rakibin evinde biriken taş az olsun (geride kalma)
    for (let i = 0; i < 24; i++) if (cnt(s, p, i) && dist(p, i) >= 19) v -= 1.5 * cnt(s, p, i) * w;
    return v;
  }
  function choose(s, p, dice, lvl = 'orta', rng = Math.random) {
    const opts = finals(sequences(s, p, dice));
    if (!opts.length || !opts[0].moves.length) return [];
    const scored = opts.map((x) => ({ x, v: evaluate(x.state, p, lvl) + (lvl === 'kolay' ? rng() * 14 : lvl === 'orta' ? rng() * 3 : 0) }));
    scored.sort((a, b) => b.v - a.v);
    if (lvl === 'kolay' && scored.length > 2 && rng() < 0.3) return scored[1 + Math.floor(rng() * Math.min(3, scored.length - 1))].x.moves;
    return scored[0].x.moves;
  }

  /* ---------- çip: giriş ücreti beginMatch ile düşer; sonuç burada yazılır ---------- */
  // won: maçı kazandım mı; mult: 1 normal, 2 tek ellik maçta mars. Kazanan masa ücreti kadar kazanır.
  function settle(p, P, won, mult) {
    const m = p.activeMatch;
    if (!m || String(m.key || '').slice(0, 6) !== 'tavla:') return null;
    const x = mult === 2 ? 2 : 1;
    p.chips += m.paid;
    let net = won ? m.entry * x : -m.entry * x;
    if (net < 0) net = -Math.min(-net, p.chips);
    p.chips += net;
    p.activeMatch = null;
    p.stats.matches++;
    if (won) p.stats.wins++;
    const xp = 20 + (won ? 50 : 0);
    const levelUps = P.addXp(p, xp);
    const points = P.WEEK_POINTS.match + (won ? P.WEEK_POINTS.matchWin : 0);
    P.addWeekPoints(p, points);
    return { entry: m.entry, paid: m.paid, net, won: !!won, mult: x, xp, levelUps, points };
  }

  return { BAR, OFF, N, STAKES, LENGTHS, newGame, clone, singles, apply, sequences, finals, allHome, pips, winner, gamePoints, evaluate, choose, contact, key, settle, dist };
});
