/* Bilgisayar oyuncusu + "Seri diz / Çift diz" yardımcıları */
(function (root) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.Okey;
  const { TILES, isWild, ident } = E;

  /* Eldeki taşlardan kurulabilecek tüm 3-5'li seriler ve 3-4'lü gruplar.
     (6 ve üzeri seriler 3-5'li parçaların toplamıyla aynı değeri verir.) */
  function candidates(ids, okey) {
    const bit = new Map(ids.map((id, i) => [id, i]));
    const wild = ids.filter((id) => isWild(id, okey));
    const by = [0, 1, 2, 3].map(() => Array.from({ length: 14 }, () => []));
    for (const id of ids) {
      if (isWild(id, okey)) continue;
      const t = ident(id, okey);
      by[t.c][t.n].push(id);
    }
    const out = new Map();
    const push = (list, value) => {
      let mask = 0;
      for (const id of list) mask |= 1 << bit.get(id);
      const old = out.get(mask);
      if (!old || old.value < value) out.set(mask, { mask, value, ids: list.slice(), size: list.length });
    };
    // seriler
    for (let c = 0; c < 4; c++)
      for (let len = 3; len <= 5; len++)
        for (let s = 1; s + len - 1 <= 13; s++) {
          const value = (len * (2 * s + len - 1)) / 2;
          const list = [];
          (function rec(k, w, real) {
            if (k === len) { if (real) push(list, value); return; }
            for (const id of by[c][s + k]) { list.push(id); rec(k + 1, w, real + 1); list.pop(); }
            if (w < wild.length) { list.push(wild[w]); rec(k + 1, w + 1, real); list.pop(); }
          })(0, 0, 0);
        }
    // gruplar
    for (let n = 1; n <= 13; n++) {
      const list = [];
      (function rec(c, w, real) {
        if (c === 4) {
          if (!real) return;
          if (list.length >= 3) push(list, n * list.length);
          for (let a = 0; a < wild.length - w; a++) {
            list.push(wild[w + a]);
            if (list.length >= 3 && list.length <= 4) push(list, n * list.length);
            if (a === 1) list.pop();
          }
          if (wild.length - w > 0) list.pop();
          return;
        }
        rec(c + 1, w, real);
        for (const id of by[c][n]) { list.push(id); rec(c + 1, w, real + 1); list.pop(); }
      })(0, 0, 0);
    }
    return [...out.values()];
  }

  function solver(ids, okey, mode) {
    const cands = candidates(ids, okey);
    const score = (c) => (mode === 'cover' ? c.size * 1000 + c.value : c.value * 100 + c.size);
    const byBit = ids.map(() => []);
    const normalMask = ids.reduce((m, id, i) => (isWild(id, okey) ? m : m | (1 << i)), 0);
    for (const c of cands) for (let i = 0; i < ids.length; i++) if (c.mask & (1 << i)) byBit[i].push(c);
    const memo = new Map();
    function solve(free) {
      if (!(free & normalMask)) return { s: 0, pick: null };
      let r = memo.get(free);
      if (r) return r;
      const low = free & normalMask;
      const i = 31 - Math.clz32(low & -low);
      r = { s: solve(free & ~(1 << i)).s, pick: null };
      for (const c of byBit[i]) {
        if ((c.mask & free) !== c.mask) continue;
        const s = score(c) + solve(free & ~c.mask).s;
        if (s > r.s) r = { s, pick: c };
      }
      memo.set(free, r);
      return r;
    }
    function trace(free) {
      const melds = [];
      while (free & normalMask) {
        const r = solve(free);
        if (r.pick) { melds.push(r.pick); free &= ~r.pick.mask; }
        else { const low = free & normalMask; free &= ~(low & -low); }
      }
      return melds;
    }
    return { cands, score, solve, trace, full: (1 << ids.length) - 1 };
  }

  const total = (melds) => melds.reduce((s, m) => s + m.value, 0);
  const size = (melds) => melds.reduce((s, m) => s + m.ids.length, 0);

  /* En iyi per dizilimi. keep: elde en az kaç taş kalmalı. must: mutlaka kullanılacak taş. */
  function bestSets(hand, okey, { mode = 'value', keep = 0, must = null } = {}) {
    const run = (ids) => {
      const s = solver(ids, okey, mode);
      let melds = [];
      if (must === null) melds = s.trace(s.full);
      else {
        const mi = ids.indexOf(must);
        if (mi < 0) return { melds: [], value: 0, score: -1 };
        let best = -1, pick = null;
        for (const c of s.cands) {
          if (!(c.mask & (1 << mi))) continue;
          const v = s.score(c) + s.solve(s.full & ~c.mask).s;
          if (v > best) { best = v; pick = c; }
        }
        if (pick) melds = [pick, ...s.trace(s.full & ~pick.mask)];
      }
      return { melds, value: total(melds), score: melds.reduce((a, m) => a + s.score(m), 0) };
    };
    let res = run(hand);
    if (keep && hand.length - size(res.melds) < keep) {
      let best = { melds: [], value: 0, score: -1 };
      for (const id of hand) {
        if (id === must) continue;
        const r = run(hand.filter((x) => x !== id));
        if (r.score > best.score) best = r;
      }
      res = best;
    }
    return { melds: res.melds.map((m) => m.ids), value: res.value };
  }

  function findPairs(hand, okey) {
    const wild = hand.filter((id) => isWild(id, okey));
    const map = new Map();
    for (const id of hand) {
      if (isWild(id, okey)) continue;
      const t = ident(id, okey);
      const k = t.c * 20 + t.n;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(id);
    }
    const pairs = [], singles = [];
    for (const list of map.values()) {
      while (list.length >= 2) pairs.push(list.splice(0, 2));
      singles.push(...list);
    }
    singles.sort((a, b) => ident(b, okey).n - ident(a, okey).n);
    while (wild.length && singles.length) pairs.push([singles.shift(), wild.shift()]);
    if (wild.length === 2) pairs.push(wild.splice(0, 2));
    return pairs;
  }

  function usefulness(id, hand, okey) {
    const t = ident(id, okey);
    let u = 0;
    for (const o of hand) {
      if (o === id || isWild(o, okey)) continue;
      const x = ident(o, okey);
      if (x.c === t.c && Math.abs(x.n - t.n) === 1) u += 3;
      else if (x.c === t.c && Math.abs(x.n - t.n) === 2) u += 1.5;
      else if (x.c !== t.c && x.n === t.n) u += 2.5;
      else if (x.c === t.c && x.n === t.n) u += 2;
    }
    return u;
  }

  function discardScores(state, seat) {
    const p = state.players[seat];
    const okey = state.okey;
    const inMeld = new Set(
      p.opened === 'pairs' ? [] : bestSets(p.hand, okey, { mode: 'cover' }).melds.flat()
    );
    return p.hand.map((id) => {
      let s = usefulness(id, p.hand, okey) - ident(id, okey).n * 0.1;
      if (inMeld.has(id)) s += 30;
      if (isWild(id, okey)) s += 1000;
      else if (E.findTarget(state, id)) s += 100;
      return { id, s };
    }).sort((a, b) => a.s - b.s);
  }

  function chooseDiscard(state, seat) {
    const p = state.players[seat];
    if (p.hand.length === 1) return p.hand[0];
    return discardScores(state, seat)[0].id;
  }

  /* Zorluk: Kolay ve Orta botlar bazen fırsat kaçırır, atacağı taşı daha gelişigüzel seçer */
  const LEVELS = ['kolay', 'orta', 'zor'];
  const WEAK = { kolay: { take: 0.65, open: 0.5, lay: 0.55, pool: 5 }, orta: { take: 0.25, open: 0.2, lay: 0.2, pool: 2 } };
  function looseDiscard(state, seat, w, rng) {
    const p = state.players[seat];
    if (p.hand.length === 1) return p.hand[0];
    const list = discardScores(state, seat);
    const safe = list.filter((x) => x.s < 100);          // okeyi ve işlenebilen taşı yine atmaz
    const pool = (safe.length ? safe : list).slice(0, w.pool);
    return pool[Math.floor(rng() * pool.length)].id;
  }
  function act(state, seat, level, rng) {
    const a = nextAction(state, seat);
    const w = WEAK[level];
    if (!w) return a;
    rng = typeof rng === 'function' ? rng : Math.random;
    if (state.stage === 'draw') return a.type === 'takeDiscard' && rng() < w.take ? { type: 'drawDeck' } : a;
    if (state.taken === null) {
      if ((a.type === 'open' && rng() < w.open) || ((a.type === 'lay' || a.type === 'add') && rng() < w.lay))
        return { type: 'discard', tileId: looseDiscard(state, seat, w, rng) };
    }
    if (a.type === 'discard') return { type: 'discard', tileId: looseDiscard(state, seat, w, rng) };
    return a;
  }

  function findAdd(state, seat, only) {
    const p = state.players[seat];
    for (const id of only === undefined ? p.hand : [only]) {
      const wild = isWild(id, state.okey);
      if (wild && p.hand.length > 3) continue;
      for (const m of state.melds) {
        const r = E.tryAdd(m, id, state.okey);
        if (r && (r.returned !== null || p.hand.length > 1)) return { type: 'add', meldId: m.id, tileId: id };
      }
    }
    return null;
  }

  /* Sıradaki tek hamleyi döndürür */
  function nextAction(state, seat) {
    const p = state.players[seat];
    const okey = state.okey;
    const anyPairs = state.players.some((x) => x.opened === 'pairs');

    if (state.stage === 'draw') {
      const pile = state.discards[E.prevSeat(seat)];
      const top = pile.length ? pile[pile.length - 1] : null;
      if (top !== null) {
        const hand = [...p.hand, top];
        if (p.opened) {
          const addable = state.melds.some((m) => E.tryAdd(m, top, okey));
          const inSet = p.opened === 'series' && !isWild(top, okey) &&
            bestSets(hand, okey, { keep: 1, must: top }).melds.length > 0;
          if (addable || inSet) return { type: 'takeDiscard' };
        } else {
          const now = bestSets(p.hand, okey, { keep: 1 }).value;
          const withTop = bestSets(hand, okey, { keep: 1, must: top });
          if (now < E.minSeries(state) && withTop.value >= E.minSeries(state)) return { type: 'takeDiscard' };
          const pairs = findPairs(hand, okey);
          if (findPairs(p.hand, okey).length < E.minPairs(state) && pairs.length >= E.minPairs(state) &&
              pairs.slice(0, 10).some((x) => x.includes(top)))
            return { type: 'takeDiscard' };
        }
      }
      return { type: 'drawDeck' };
    }

    const must = state.taken;
    if (!p.opened) {
      const sets = bestSets(p.hand, okey, { keep: 1, must });
      if (sets.value >= E.minSeries(state)) return { type: 'open', kind: 'series', melds: sets.melds };
      let pairs = findPairs(p.hand, okey);
      if (must !== null) pairs.sort((a, b) => b.includes(must) - a.includes(must));
      pairs = pairs.slice(0, Math.floor((p.hand.length - 1) / 2));
      if (pairs.length >= E.minPairs(state) && (must === null || pairs.some((x) => x.includes(must))))
        return { type: 'open', kind: 'pairs', melds: pairs };
      if (must !== null) return { type: 'returnDiscard' };
    } else {
      if (p.opened === 'series') {
        const sets = bestSets(p.hand, okey, { mode: 'cover', keep: 1, must });
        if (sets.melds.length) return { type: 'lay', melds: sets.melds };
      }
      if (p.opened === 'pairs' || anyPairs) {
        const pairs = findPairs(p.hand, okey).filter((x) => must === null || x.includes(must));
        if (pairs.length && p.hand.length > 2 && (p.opened === 'pairs' || !pairs[0].some((id) => isWild(id, okey))))
          return { type: 'lay', melds: [pairs[0]] };
      }
      const add = findAdd(state, seat, must === null ? undefined : must);
      if (add) return add;
      if (must !== null) return { type: 'returnDiscard' };
    }
    return { type: 'discard', tileId: chooseDiscard(state, seat) };
  }

  /* Süre dolunca: açma/işleme yapmadan sırayı geçir */
  function autoAction(state, seat) {
    if (state.stage === 'draw') return { type: 'drawDeck' };
    if (state.taken !== null) {
      return state.acted ? nextAction(state, seat) : { type: 'returnDiscard' };
    }
    return { type: 'discard', tileId: chooseDiscard(state, seat) };
  }

  const api = { nextAction, act, LEVELS, autoAction, bestSets, findPairs, chooseDiscard };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OkeyBot = api;
})(typeof self !== 'undefined' ? self : this);
