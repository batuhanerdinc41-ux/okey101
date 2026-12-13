/* Oyuncu profili: seviye, çip ve arkadaş mantığı. Sunucuda da tarayıcıda da çalışır (testlenebilir). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OkeyProfile = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const START_CHIPS = 10000;
  const HOUR = 3600 * 1000;
  const DAILY_GAP = 20 * HOUR;       // günlük bonus bekleme süresi
  const DAILY_KEEP = 48 * HOUR;      // seri bozulmadan önce en çok bekleme
  const RESCUE_GAP = 4 * HOUR;       // çipi bitenlere acil çip bekleme süresi
  const RESCUE_CHIPS = 500;
  const MAX_FRIENDS = 50;
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const STAKES = [
    { entry: 100, name: 'Çaylak Masa', minLevel: 1 },
    { entry: 500, name: 'Usta Masa', minLevel: 3 },
    { entry: 2500, name: 'Ağa Masası', minLevel: 6 },
    { entry: 10000, name: 'Kral Masası', minLevel: 10 },
  ];
  const TITLES = ['Çırak', 'Çaylak', 'Oyuncu', 'Usta', 'Ağa', 'Efe', 'Kral', 'Efsane'];

  const need = (level) => 100 + 60 * (level - 1); // bu seviyeden sonrakine geçmek için gereken XP
  function levelInfo(xp) {
    let level = 1, rest = Math.max(0, Math.floor(xp || 0));
    while (rest >= need(level)) { rest -= need(level); level++; }
    return { level, into: rest, need: need(level), pct: rest / need(level), title: titleOf(level) };
  }
  const titleOf = (level) => TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 3))];

  const stakeOf = (entry) => STAKES.find((s) => s.entry === entry) || null;
  const fmt = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  function rand(n) {
    const out = new Uint32Array(n);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(out);
    else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 4294967296);
    return out;
  }
  function hash(str, seed) {
    let h = 2166136261 ^ seed;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  // Arkadaş kodu: uid'den üretilir, "K7QX-2M9P" biçiminde
  function friendCode(uid) {
    let a = hash(uid, 0), b = hash(uid, 977), s = '';
    for (let i = 0; i < 4; i++) { s += ALPHABET[a & 31]; a >>>= 5; }
    for (let i = 0; i < 4; i++) { s += ALPHABET[b & 31]; b >>>= 5; }
    return s.slice(0, 4) + '-' + s.slice(4);
  }
  const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[01IO]/g, '');

  function newUid() {
    return 'u' + Array.from(rand(3), (n) => n.toString(36).padStart(7, '0').slice(-7)).join('');
  }

  function cleanName(n) {
    return String(n || '').replace(/[\u0000-\u001f<>&"']/g, '').trim().slice(0, 14);
  }

  function newProfile({ name, provider = 'guest', uid, email = '' }) {
    const id = uid || newUid();
    return {
      v: 1, uid: id, fc: friendCode(id), name: cleanName(name) || 'Oyuncu', provider, email,
      xp: 0, chips: START_CHIPS, friends: [],
      stats: { matches: 0, wins: 0, hands: 0, handWins: 0 },
      lastDaily: 0, streak: 0, rescueAt: 0, activeMatch: null, lastHandKey: '', created: Date.now(),
    };
  }

  // Eski/eksik kayıtları tamamla
  function normalize(p) {
    if (!p || typeof p !== 'object' || !p.uid) return null;
    const base = newProfile({ name: p.name, provider: p.provider, uid: p.uid, email: p.email });
    const out = Object.assign(base, p);
    out.stats = Object.assign(base.stats, p.stats || {});
    out.friends = Array.isArray(p.friends) ? p.friends.slice(0, MAX_FRIENDS) : [];
    out.chips = p.chips === undefined ? base.chips : Math.max(0, Math.floor(Number(p.chips) || 0));
    out.xp = Math.max(0, Math.floor(Number(p.xp) || 0));
    out.fc = friendCode(out.uid);
    return out;
  }

  function addXp(p, n) {
    const before = levelInfo(p.xp).level;
    p.xp += Math.max(0, Math.floor(n));
    const after = levelInfo(p.xp).level;
    const ups = [];
    for (let l = before + 1; l <= after; l++) ups.push(l);
    return ups;
  }

  function stakeError(p, entry) {
    const s = stakeOf(entry);
    if (!s) return '';
    const lv = levelInfo(p.xp).level;
    if (lv < s.minLevel) return `${s.name} ${s.minLevel}. seviyede açılır.`;
    if (p.chips < s.entry) return 'Yetersiz çip. Günlük bonusu almayı dene.';
    return '';
  }

  /* ---- maç: giriş ücreti ve ödül ---- */
  function beginMatch(p, entry, key) {
    const paid = Math.min(Math.max(0, entry | 0), p.chips);
    p.chips -= paid;
    p.activeMatch = { entry: entry | 0, paid, key: key || '' };
    return paid;
  }
  function refundMatch(p) {
    if (!p.activeMatch) return 0;
    const n = p.activeMatch.paid;
    p.chips += n;
    p.activeMatch = null;
    return n;
  }
  function abandonMatch(p) {
    const lost = p.activeMatch ? p.activeMatch.paid : 0;
    p.activeMatch = null;
    return lost;
  }
  // totals: 4 koltuğun toplam puanı (az olan kazanır). me: benim koltuğum.
  function settleMatch(p, { totals, me, esli }) {
    const m = p.activeMatch;
    if (!m) return null;
    const pot = m.entry * 4;
    let won = false, payout = 0;
    if (esli) {
      const a = totals[0] + totals[2], b = totals[1] + totals[3];
      if (a === b) payout = m.entry;                       // berabere: bahis iadesi
      else {
        const winTeam = a < b ? 0 : 1;
        won = me % 2 === winTeam;
        payout = won ? pot / 2 : 0;
      }
    } else {
      const best = Math.min(...totals);
      const winners = totals.map((t, i) => (t === best ? i : -1)).filter((i) => i >= 0);
      won = winners.includes(me);
      payout = won ? Math.floor(pot / winners.length) : 0;
    }
    payout = Math.floor(payout);
    p.chips += payout;
    p.activeMatch = null;
    p.stats.matches++;
    if (won) p.stats.wins++;
    const xp = 20 + (won ? 60 : 0);
    const levelUps = addXp(p, xp);
    return { entry: m.entry, paid: m.paid, payout, net: payout - m.paid, won, xp, levelUps };
  }
  function handDone(p, won) {
    p.stats.hands++;
    if (won) p.stats.handWins++;
    const xp = 10 + (won ? 15 : 0);
    return { xp, levelUps: addXp(p, xp) };
  }

  /* ---- günlük bonus ve acil çip ---- */
  function dailyStatus(p, now) {
    const wait = Math.max(0, (p.lastDaily || 0) + DAILY_GAP - now);
    const streak = p.lastDaily && now - p.lastDaily < DAILY_KEEP ? p.streak + 1 : 1;
    return { ready: wait === 0, wait, streak, reward: 1000 + 250 * Math.min(streak - 1, 6) };
  }
  function claimDaily(p, now) {
    const s = dailyStatus(p, now);
    if (!s.ready) return 0;
    p.chips += s.reward;
    p.lastDaily = now;
    p.streak = s.streak;
    return s.reward;
  }
  function rescueStatus(p, now) {
    const low = p.chips < STAKES[0].entry;
    const wait = Math.max(0, (p.rescueAt || 0) + RESCUE_GAP - now);
    return { ready: low && wait === 0, low, wait, reward: RESCUE_CHIPS };
  }
  function claimRescue(p, now) {
    const s = rescueStatus(p, now);
    if (!s.ready) return 0;
    p.chips += s.reward;
    p.rescueAt = now;
    return s.reward;
  }

  /* ---- arkadaşlar ---- */
  function addFriend(p, f) {
    if (!f || !f.uid || f.uid === p.uid) return false;
    const name = cleanName(f.name) || 'Oyuncu';
    const found = p.friends.find((x) => x.uid === f.uid);
    if (found) { found.name = name; return false; }
    if (p.friends.length >= MAX_FRIENDS) return false;
    p.friends.push({ uid: f.uid, name, fc: f.fc || friendCode(f.uid) });
    return true;
  }
  const removeFriend = (p, uid) => { p.friends = p.friends.filter((x) => x.uid !== uid); };

  function duration(ms) {
    const m = Math.ceil(ms / 60000);
    if (m >= 60) return `${Math.floor(m / 60)} sa ${m % 60 ? (m % 60) + ' dk' : ''}`.trim();
    return `${Math.max(1, m)} dk`;
  }

  return {
    START_CHIPS, STAKES, TITLES, need, levelInfo, titleOf, stakeOf, fmt, friendCode, normCode, newUid, cleanName,
    newProfile, normalize, addXp, stakeError, beginMatch, refundMatch, abandonMatch, settleMatch, handDone,
    dailyStatus, claimDaily, rescueStatus, claimRescue, addFriend, removeFriend, duration,
  };
});
