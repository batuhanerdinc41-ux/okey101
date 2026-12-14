/* 101 Okey kural motoru. Hem sunucuda (Node) hem tarayıcıda çalışır. */
(function (root) {
  'use strict';

  const COLORS = ['Kırmızı', 'Sarı', 'Mavi', 'Siyah'];

  // 0..103 normal taşlar (her taştan iki adet), 104-105 sahte okey
  const TILES = [];
  for (let k = 0; k < 2; k++)
    for (let c = 0; c < 4; c++)
      for (let n = 1; n <= 13; n++) TILES.push({ c, n, fake: false });
  TILES.push({ c: -1, n: 0, fake: true }, { c: -1, n: 0, fake: true });
  TILES.forEach((t, i) => (t.id = i));

  const isWild = (id, okey) => {
    const t = TILES[id];
    return !t.fake && t.c === okey.c && t.n === okey.n;
  };
  // Taşın oyunda temsil ettiği renk/sayı (sahte okey, okey taşının yerine geçer)
  const ident = (id, okey) => {
    const t = TILES[id];
    return t.fake ? { c: okey.c, n: okey.n } : { c: t.c, n: t.n };
  };

  /* ---------- Per / çift doğrulama ---------- */
  function asGroup(ids, okey) {
    if (ids.length < 3 || ids.length > 4) return null;
    let n = 0;
    const used = [];
    for (const id of ids) {
      if (isWild(id, okey)) continue;
      const t = ident(id, okey);
      if (n && t.n !== n) return null;
      if (used.includes(t.c)) return null;
      n = t.n;
      used.push(t.c);
    }
    if (!n) return null;
    const missing = [0, 1, 2, 3].filter((c) => !used.includes(c));
    const wilds = ids.length - used.length;
    const tiles = ids.map((id) =>
      isWild(id, okey)
        ? { id, as: { c: ids.length === 4 && wilds === 1 ? missing[0] : null, n } }
        : { id, as: ident(id, okey) }
    );
    return { type: 'group', tiles, value: n * ids.length };
  }

  function runInOrder(ids, okey) {
    let color = null, start = null;
    for (let i = 0; i < ids.length; i++) {
      if (isWild(ids[i], okey)) continue;
      const t = ident(ids[i], okey);
      if (color !== null && (t.c !== color || t.n - i !== start)) return null;
      color = t.c;
      start = t.n - i;
    }
    if (color === null || start < 1 || start + ids.length - 1 > 13) return null;
    const tiles = ids.map((id, i) => ({ id, as: { c: color, n: start + i } }));
    return { type: 'run', tiles, value: tiles.reduce((s, x) => s + x.as.n, 0) };
  }

  function asRun(ids, okey) {
    if (ids.length < 3 || ids.length > 13) return null;
    const direct = runInOrder(ids, okey) || runInOrder(ids.slice().reverse(), okey);
    if (direct) return direct;
    // Sıra karışıksa en yüksek değerli dizilişi bul
    const wild = ids.filter((id) => isWild(id, okey));
    const norm = ids.filter((id) => !isWild(id, okey)).sort((a, b) => ident(a, okey).n - ident(b, okey).n);
    if (!norm.length) return null;
    for (let start = 14 - ids.length; start >= 1; start--) {
      const w = wild.slice(), m = norm.slice(), order = [];
      for (let i = 0; i < ids.length; i++) {
        if (m.length && ident(m[0], okey).n === start + i) order.push(m.shift());
        else if (w.length) order.push(w.shift());
        else break;
      }
      if (order.length === ids.length) {
        const r = runInOrder(order, okey);
        if (r) return r;
      }
    }
    return null;
  }

  function analyzeSet(ids, okey) {
    const a = asRun(ids, okey), b = asGroup(ids, okey);
    if (a && b) return b.value > a.value ? b : a;
    return a || b;
  }

  function analyzePair(ids, okey) {
    if (ids.length !== 2 || ids[0] === ids[1]) return null;
    const [a, b] = ids;
    const wa = isWild(a, okey), wb = isWild(b, okey);
    let as;
    if (wa && wb) as = { c: okey.c, n: okey.n };
    else if (wa) as = ident(b, okey);
    else if (wb) as = ident(a, okey);
    else {
      const x = ident(a, okey), y = ident(b, okey);
      if (x.c !== y.c || x.n !== y.n) return null;
      as = x;
    }
    return { type: 'pair', tiles: ids.map((id) => ({ id, as })), value: as.n * 2 };
  }

  /* ---------- Masadaki pere taş işleme ---------- */
  function tryAdd(meld, id, okey, side) {
    if (meld.type === 'pair') return null;
    const wild = isWild(id, okey);
    const t = ident(id, okey);
    const tiles = meld.tiles.map((x) => ({ id: x.id, as: { c: x.as.c, n: x.as.n } }));

    if (meld.type === 'run') {
      const color = tiles[0].as.c;
      const first = tiles[0].as.n, last = tiles[tiles.length - 1].as.n;
      if (!wild) {
        if (t.c !== color) return null;
        const i = tiles.findIndex((x) => isWild(x.id, okey) && x.as.n === t.n);
        if (i >= 0) {
          const returned = tiles[i].id;
          tiles[i] = { id, as: t };
          return { tiles, returned };
        }
        if (t.n === first - 1) return { tiles: [{ id, as: t }, ...tiles], returned: null };
        if (t.n === last + 1) return { tiles: [...tiles, { id, as: t }], returned: null };
        return null;
      }
      const atStart = first > 1 && (side === 'start' || last >= 13);
      if (atStart) return { tiles: [{ id, as: { c: color, n: first - 1 } }, ...tiles], returned: null };
      if (last < 13) return { tiles: [...tiles, { id, as: { c: color, n: last + 1 } }], returned: null };
      return null;
    }

    // group
    const n = tiles[0].as.n;
    const real = tiles.filter((x) => !isWild(x.id, okey)).map((x) => x.as.c);
    const missing = [0, 1, 2, 3].filter((c) => !real.includes(c));
    if (!wild && (t.n !== n || !missing.includes(t.c))) return null;
    let returned = null;
    if (tiles.length === 4) {
      const i = tiles.findIndex((x) => isWild(x.id, okey));
      if (wild || i < 0) return null;
      returned = tiles[i].id;
      tiles[i] = { id, as: t };
    } else {
      tiles.push({ id, as: wild ? { c: null, n } : t });
    }
    const nowReal = tiles.filter((x) => !isWild(x.id, okey)).map((x) => x.as.c);
    const stillMissing = [0, 1, 2, 3].filter((c) => !nowReal.includes(c));
    const wilds = tiles.filter((x) => isWild(x.id, okey));
    wilds.forEach((x) => (x.as = { c: tiles.length === 4 && wilds.length === 1 ? stillMissing[0] : null, n }));
    return { tiles, returned };
  }

  function findTarget(state, id) {
    for (const m of state.melds) if (tryAdd(m, id, state.okey)) return m;
    return null;
  }

  /* ---------- El dağıtımı ---------- */
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const DEFAULTS = { rounds: 5, katlamali: false, esli: false, turnTime: 60, hazard: false };

  /* ---------- Hazard 101: ortalık çarpanı ----------
     Her elin başında 3 "hazard taşı" seçilir (renk + sayı). Bu taşlardan biri masaya
     (açarken, per indirirken ya da işlerken) her indiğinde ortalık çarpanı artar.
     El sonunda herkesin puanı (bitirenin −101'i dahil) ortalık çarpanıyla çarpılır.
     Riziko: elinde hazard taşı tutarak eli bitiremeyen her taş için ek ceza yer.
     Tüm değerler buradan değiştirilebilir. */
  const HAZARD = {
    kinds: [
      { key: 'zumrut', name: 'Zümrüt', add: 1 },   // yeşil ışık
      { key: 'safir', name: 'Safir', add: 1 },     // mavi ışık
      { key: 'yakut', name: 'Yakut', add: 2 },     // kırmızı-altın ışık
    ],
    start: 1,          // elin başındaki ortalık çarpanı
    cap: 8,            // en yüksek ortalık çarpanı
    handPenalty: 50,   // el sonunda elde kalan her hazard taşı için riziko cezası
  };

  function pickHazard(deck, indicator, okey, rng) {
    const out = [];
    const order = shuffle(deck.filter((id) => !TILES[id].fake), rng);
    for (const id of order) {
      if (out.length >= HAZARD.kinds.length) break;
      const t = TILES[id];
      if (t.c === okey.c && t.n === okey.n) continue;   // okey hazard olmaz
      if (out.some((h) => h.c === t.c && h.n === t.n)) continue;
      if (out.some((h) => h.n === t.n)) continue;        // ayırt edilsin diye sayılar farklı
      const k = HAZARD.kinds[out.length];
      out.push({ c: t.c, n: t.n, kind: k.key, name: k.name, add: k.add });
    }
    return { tiles: out, mult: HAZARD.start, hits: [] };
  }
  // Taş hazard taşı mı? Okey/sahte okey hazard sayılmaz, sadece taşın kendisi.
  function hazardOf(state, id) {
    if (!state.hazard || id === null || id === undefined) return null;
    const t = TILES[id];
    if (!t || t.fake || isWild(id, state.okey)) return null;
    return state.hazard.tiles.find((h) => h.c === t.c && h.n === t.n) || null;
  }
  // Masaya yeni inen taşları kontrol et, çarpanı güncelle. Dönüş: yeni isabetler
  function hazardLanded(state, seat, ids) {
    if (!state.hazard) return [];
    const got = [];
    for (const id of ids) {
      const h = hazardOf(state, id);
      if (!h || state.hazard.hits.some((x) => x.id === id)) continue;
      state.hazard.hits.push({ id, seat, kind: h.kind, add: h.add });
      got.push({ id, seat, kind: h.kind, name: h.name, add: h.add, c: h.c, n: h.n });
    }
    if (got.length) {
      const sum = state.hazard.hits.reduce((s, x) => s + x.add, 0);
      state.hazard.mult = Math.min(HAZARD.cap, HAZARD.start + sum);
    }
    return got;
  }

  function createRound(opts) {
    const rng = opts.rng || Math.random;
    const deck = shuffle(TILES.map((t) => t.id), rng);
    const gi = deck.findIndex((id) => !TILES[id].fake);
    const indicator = deck.splice(gi, 1)[0];
    const g = TILES[indicator];
    const okey = { c: g.c, n: (g.n % 13) + 1 };
    const starter = opts.starter || 0;
    const players = [0, 1, 2, 3].map((s) => ({
      hand: deck.splice(0, s === starter ? 22 : 21),
      opened: null,
      openedTurn: null,
      openValue: 0,
      penalties: [],
    }));
    const st = {
      options: Object.assign({}, DEFAULTS, opts.options),
      deck,
      indicator,
      okey,
      players,
      melds: [],
      meldSeq: 1,
      discards: [[], [], [], []],
      turn: starter,
      turnNo: 1,
      stage: 'play',
      taken: null,
      acted: false,
      phase: 'playing',
      result: null,
      hazard: opts.options && opts.options.hazard ? pickHazard(deck, indicator, okey, rng) : null,
    };
    keepUndo(st);
    return st;
  }

  /* ---------- Hamleler ---------- */
  const fail = (error) => ({ ok: false, error });
  const prevSeat = (s) => (s + 3) % 4;

  const openedKinds = (state, kind) => state.players.filter((p) => p.opened === kind);
  function minSeries(state) {
    if (!state.options.katlamali) return 101;
    return Math.max(101, ...openedKinds(state, 'series').map((p) => p.openValue + 1));
  }
  function minPairs(state) {
    if (!state.options.katlamali) return 5;
    return Math.max(5, ...openedKinds(state, 'pairs').map((p) => p.openValue + 1));
  }

  function meldsFromIds(state, seat, groups, allowed) {
    const hand = state.players[seat].hand;
    const seen = new Set();
    const out = [];
    if (!Array.isArray(groups) || !groups.length) return null;
    for (const ids of groups) {
      if (!Array.isArray(ids)) return null;
      for (const id of ids) {
        if (!hand.includes(id) || seen.has(id)) return null;
        seen.add(id);
      }
      const m = ids.length === 2
        ? allowed.pair && analyzePair(ids, state.okey)
        : allowed.set && analyzeSet(ids, state.okey);
      if (!m) return null;
      out.push(m);
    }
    if (seen.size >= hand.length) return 'all';
    return { melds: out, used: seen };
  }

  function commit(state, seat, built) {
    const p = state.players[seat];
    p.hand = p.hand.filter((id) => !built.used.has(id));
    for (const m of built.melds)
      state.melds.push({ id: state.meldSeq++, type: m.type, owner: seat, tiles: m.tiles });
    state.acted = true;
    if (built.used.has(state.taken)) state.taken = null;
    return hazardLanded(state, seat, [...built.used]);
  }

  // Geri topla: oyuncu taş çektikten sonraki hâl saklanır; atmadan önce masaya indirdiklerini geri alabilir
  function keepUndo(state) {
    const copy = {};
    for (const k of Object.keys(state)) if (k !== 'undo') copy[k] = state[k];
    state.undo = JSON.stringify(copy);
  }

  function apply(state, seat, action) {
    if (state.phase !== 'playing') return fail('El bitti.');
    if (seat !== state.turn) return fail('Sıra sende değil.');
    if (!action || typeof action !== 'object') return fail('Geçersiz hamle.');
    const p = state.players[seat];

    switch (action.type) {
      case 'drawDeck': {
        if (state.stage !== 'draw') return fail('Zaten taş çektin.');
        if (!state.deck.length) return fail('Yerde taş kalmadı.');
        p.hand.push(state.deck.pop());
        state.stage = 'play';
        keepUndo(state);
        return { ok: true };
      }
      case 'takeDiscard': {
        if (state.stage !== 'draw') return fail('Zaten taş çektin.');
        const pile = state.discards[prevSeat(seat)];
        if (!pile.length) return fail('Alınacak taş yok.');
        const id = pile.pop();
        p.hand.push(id);
        state.taken = id;
        state.stage = 'play';
        keepUndo(state);
        return { ok: true };
      }
      case 'returnDiscard': {
        if (state.taken === null || state.acted) return fail('Geri bırakılacak taş yok.');
        if (!state.deck.length) {
          // Yerde taş yoksa taşı iade etmek eli bitirir
          p.hand = p.hand.filter((x) => x !== state.taken);
          state.discards[prevSeat(seat)].push(state.taken);
          state.taken = null;
          finishRound(state, null);
          return { ok: true };
        }
        p.hand = p.hand.filter((x) => x !== state.taken);
        state.discards[prevSeat(seat)].push(state.taken);
        state.taken = null;
        state.stage = 'draw';
        p.hand.push(state.deck.pop());
        state.stage = 'play';
        keepUndo(state);
        return { ok: true };
      }
      case 'undo': {
        if (state.stage !== 'play' || !state.acted) return fail('Geri toplanacak taş yok.');
        if (!state.undo) return fail('Bu elin başında geri toplama yok.');
        const back = JSON.parse(state.undo);
        if (back.turn !== seat || back.turnNo !== state.turnNo) return fail('Geri toplanacak taş yok.');
        for (const k of Object.keys(state)) if (k !== 'undo' && !(k in back)) delete state[k];
        Object.assign(state, back);
        return { ok: true };
      }
      case 'open': {
        if (state.stage !== 'play') return fail('Önce taş çek.');
        if (p.opened) return fail('Elin zaten açık.');
        const pairs = action.kind === 'pairs';
        const built = meldsFromIds(state, seat, action.melds, { pair: pairs, set: !pairs });
        if (built === 'all') return fail('Atmak için elinde en az bir taş kalmalı.');
        if (!built) return fail(pairs ? 'Geçersiz çift var.' : 'Geçersiz per var.');
        if (state.taken !== null && !built.used.has(state.taken))
          return fail('Yandan aldığın taşı açtığın perlerde kullanmalısın.');
        if (pairs) {
          const need = minPairs(state);
          if (built.melds.length < need) return fail(`En az ${need} çift gerekli (sende ${built.melds.length}).`);
          p.opened = 'pairs';
          p.openValue = built.melds.length;
        } else {
          const total = built.melds.reduce((s, m) => s + m.value, 0);
          const need = minSeries(state);
          if (total < need) return fail(`Açmak için en az ${need} gerekli (sende ${total}).`);
          p.opened = 'series';
          p.openValue = total;
        }
        p.openedTurn = state.turnNo;
        const hz = commit(state, seat, built);
        return { ok: true, opened: p.opened, hazard: hz.length ? { hits: hz, mult: state.hazard.mult } : null };
      }
      case 'lay': {
        if (state.stage !== 'play') return fail('Önce taş çek.');
        if (!p.opened) return fail('Önce elini açmalısın.');
        const anyPairs = state.players.some((x) => x.opened === 'pairs');
        const allowed = p.opened === 'pairs' ? { pair: true, set: false } : { pair: anyPairs, set: true };
        const built = meldsFromIds(state, seat, action.melds, allowed);
        if (built === 'all') return fail('Atmak için elinde en az bir taş kalmalı.');
        if (!built) return fail(p.opened === 'pairs' ? 'Çift açtın, sadece çift indirebilirsin.' : 'Geçersiz per var.');
        if (state.taken !== null && !built.used.has(state.taken))
          return fail('Önce yandan aldığın taşı kullan.');
        const hz = commit(state, seat, built);
        return { ok: true, hazard: hz.length ? { hits: hz, mult: state.hazard.mult } : null };
      }
      case 'add': {
        if (state.stage !== 'play') return fail('Önce taş çek.');
        if (!p.opened) return fail('Taş işlemek için önce elini açmalısın.');
        const meld = state.melds.find((m) => m.id === action.meldId);
        const id = action.tileId;
        if (!meld || !p.hand.includes(id)) return fail('Geçersiz hamle.');
        if (state.taken !== null && id !== state.taken) return fail('Önce yandan aldığın taşı kullan.');
        const res = tryAdd(meld, id, state.okey, action.side);
        if (!res) return fail('Bu taş o pere işlenmez.');
        if (res.returned === null && p.hand.length <= 1)
          return fail('Son taşını atarak bitirmelisin.');
        meld.tiles = res.tiles;
        p.hand = p.hand.filter((x) => x !== id);
        if (res.returned !== null) p.hand.push(res.returned);
        state.acted = true;
        if (state.taken === id) state.taken = null;
        const hz = hazardLanded(state, seat, [id]);
        return { ok: true, gotOkey: res.returned !== null, hazard: hz.length ? { hits: hz, mult: state.hazard.mult } : null };
      }
      case 'discard': {
        if (state.stage !== 'play') return fail('Önce taş çek.');
        const id = action.tileId;
        if (!p.hand.includes(id)) return fail('O taş sende yok.');
        if (state.taken !== null)
          return fail('Yandan aldığın taşı kullanmalı ya da geri bırakmalısın.');
        const finishing = p.hand.length === 1 && !!p.opened;
        let penalty = null;
        if (!finishing) {
          if (isWild(id, state.okey)) penalty = 'Okey atma';
          else if (findTarget(state, id)) penalty = 'İşlek taş atma';
        }
        p.hand = p.hand.filter((x) => x !== id);
        state.discards[seat].push(id);
        if (penalty) p.penalties.push({ reason: penalty, points: 101 });
        if (finishing) finishRound(state, seat, id);
        else if (!state.deck.length) finishRound(state, null);
        else {
          state.turn = (seat + 1) % 4;
          state.turnNo++;
          state.stage = 'draw';
          state.taken = null;
          state.acted = false;
          state.undo = null;
        }
        return { ok: true, penalty };
      }
      default:
        return fail('Bilinmeyen hamle.');
    }
  }

  /* ---------- Puanlama (ceza puanı: az olan kazanır) ---------- */
  function finishRound(state, winner, lastTile) {
    let mult = 1;
    const notes = [];
    if (winner !== null) {
      const w = state.players[winner];
      if (isWild(lastTile, state.okey)) { mult *= 2; notes.push('Okey atarak bitti'); }
      if (w.openedTurn === state.turnNo) { mult *= 2; notes.push('Elden bitti'); }
      if (w.opened === 'pairs') { mult *= 2; notes.push('Çiftten bitti'); }
    }
    const hz = state.hazard ? state.hazard.mult : 1;
    if (hz > 1) notes.push(`Hazard ortalık ×${hz}`);
    const rows = state.players.map((p, seat) => {
      const partnerWon = state.options.esli && winner !== null && seat !== winner && seat % 2 === winner % 2;
      let base = 0, label;
      if (seat === winner) { base = -101 * mult * hz; label = 'Bitirdi'; }
      else if (partnerWon) { base = 0; label = 'Eşi bitirdi'; }
      else if (!p.opened) { base = 202 * mult * hz; label = 'Açamadı'; }
      else {
        const sum = p.hand.reduce((s, id) => s + (isWild(id, state.okey) ? 101 : ident(id, state.okey).n), 0);
        base = sum * (p.opened === 'pairs' ? 2 : 1) * mult * hz;
        label = p.opened === 'pairs' ? 'Çift açtı' : 'Seri açtı';
      }
      // Riziko: elde kalan hazard taşları (bitiren ve eşi hariç)
      if (state.hazard && seat !== winner && !partnerWon) {
        const held = p.hand.filter((id) => hazardOf(state, id)).length;
        if (held) p.penalties.push({ reason: `Riziko: elde ${held} hazard taşı`, points: held * HAZARD.handPenalty });
      }
      const extra = p.penalties.reduce((s, x) => s + x.points, 0);
      return { seat, label, base, extra, total: base + extra, penalties: p.penalties, hand: p.hand.slice() };
    });
    state.phase = 'roundEnd';
    state.result = { winner, mult: mult * hz, hazard: hz, notes, rows };
  }

  /* Bir oyuncunun görebileceği bilgiler (rakip elleri gizli) */
  function view(state, seat) {
    return {
      me: seat,
      okey: state.okey,
      indicator: state.indicator,
      deckCount: state.deck.length,
      hand: state.players[seat].hand.slice(),
      players: state.players.map((p) => ({
        count: p.hand.length,
        opened: p.opened,
        openValue: p.openValue,
        penalty: p.penalties.reduce((s, x) => s + x.points, 0),
      })),
      melds: state.melds,
      discards: state.discards.map((d) => ({ top: d.length ? d[d.length - 1] : null, count: d.length })),
      turn: state.turn,
      turnNo: state.turnNo,
      stage: state.stage,
      taken: seat === state.turn ? state.taken : null,
      canReturn: seat === state.turn && state.taken !== null && !state.acted,
      canUndo: seat === state.turn && state.stage === 'play' && !!state.acted && !!state.undo,
      phase: state.phase,
      result: state.result,
      minSeries: minSeries(state),
      minPairs: minPairs(state),
      hazard: state.hazard ? { tiles: state.hazard.tiles, mult: state.hazard.mult, hits: state.hazard.hits.map((h) => ({ id: h.id, seat: h.seat })), cap: HAZARD.cap } : null,
    };
  }

  const api = {
    COLORS, TILES, DEFAULTS, HAZARD, hazardOf, isWild, ident, analyzeSet, analyzePair, tryAdd, findTarget,
    createRound, apply, view, minSeries, minPairs, prevSeat,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Okey = api;
})(typeof self !== 'undefined' ? self : this);
