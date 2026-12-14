/* Oyuncu profili: seviye, çip ve arkadaş mantığı. Sunucuda da tarayıcıda da çalışır (testlenebilir). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OkeyProfile = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const START_CHIPS = 5000;
  const HOUR = 3600 * 1000;
  const DAILY_GAP = 20 * HOUR;       // günlük bonus bekleme süresi
  const DAILY_KEEP = 48 * HOUR;      // seri bozulmadan önce en çok bekleme
  const RESCUE_GAP = 4 * HOUR;       // çipi bitenlere acil çip bekleme süresi
  const RESCUE_BELOW = 2500;         // bunun altına düşen acil çip alabilir
  const RESCUE_CHIPS = 2500;
  const WHEEL_GAP = 24 * HOUR;       // çark 24 saatte bir
  const MAX_FRIENDS = 50;
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  // Masalar: giriş ücreti = aralığın alt sınırı. max: bu çipin üstündekiler "fazla iyi" sayılır (null = sınırsız).
  const STAKES = [
    { entry: 2500, max: 5000, step: 500, name: 'Çaylak Masa', minLevel: 1, levels: '1-5' },
    { entry: 3500, max: 23000, step: 500, name: 'Usta Masa', minLevel: 6, levels: '6-10' },
    { entry: 50000, max: 150000, step: 5000, name: 'Ağa Masası', minLevel: 11, levels: '11-19' },
    { entry: 200000, max: 1000000, step: 50000, name: 'Kral Masası', minLevel: 20, levels: '20-29' },
    { entry: 1500000, max: null, cap: 10000000, step: 500000, name: 'Padişah Masası', minLevel: 30, levels: '30+' },
  ];
  // Hediyeler: değerine göre küçükten büyüğe. Çip göndereni düşer, alan oyuncunun yanında oyun bitene kadar durur.
  const GIFTS = [
    { id: 'simit', icon: '🥯', name: 'Simit', price: 100 },
    { id: 'cay', icon: '🍵', name: 'Çay', price: 150 },
    { id: 'limonata', icon: '🍋', name: 'Limonata', price: 250 },
    { id: 'kahve', icon: '☕', name: 'Kahve', price: 350 },
    { id: 'pasta', icon: '🍰', name: 'Pasta', price: 600 },
    { id: 'nargile', icon: '💨', name: 'Nargile', price: 1000 },
    { id: 'cicek', icon: '💐', name: 'Çiçek', price: 2000 },
    { id: 'kupa', icon: '🏆', name: 'Kupa', price: 5000 },
  ];
  const TITLES = [[30, 'Padişah'], [20, 'Kral'], [11, 'Ağa'], [6, 'Usta'], [1, 'Çaylak']];

  // Çark: düşükten yükseğe 10 dilim, yüksek ödüller seyrek
  const WHEEL = [3000, 4500, 6000, 8000, 12000, 18000, 25000, 35000, 48000, 60000];
  const WHEEL_W = [24, 20, 16, 12, 9, 7, 5, 3.5, 2.5, 1];

  const need = (level) => 60 + 30 * (level - 1); // bu seviyeden sonrakine geçmek için gereken XP
  function levelInfo(xp) {
    let level = 1, rest = Math.max(0, Math.floor(xp || 0));
    while (rest >= need(level)) { rest -= need(level); level++; }
    return { level, into: rest, need: need(level), pct: rest / need(level), title: titleOf(level) };
  }
  const titleOf = (level) => (TITLES.find((t) => level >= t[0]) || TITLES[TITLES.length - 1])[1];

  const topOf = (s) => (s.max === null ? s.cap : s.max);
  // Tutara göre masa. table verilirse ve tutar o masanın aralığındaysa o masa; yoksa tutarı içeren en yüksek masa.
  function tierFor(amount, table) {
    const t = Number.isInteger(table) ? STAKES[table] : null;
    if (t && amount >= t.entry && amount <= topOf(t)) return t;
    for (let i = STAKES.length - 1; i >= 0; i--) if (amount >= STAKES[i].entry && amount <= topOf(STAKES[i])) return STAKES[i];
    return null;
  }
  const stakeOf = (amount) => tierFor(amount);
  // Masa sahibinin seçtiği giriş ücretini masanın sınırlarına ve adımına oturtur
  function clampStake(t, v) {
    v = Math.min(topOf(t), Math.max(t.entry, Number(v) || t.entry));
    return Math.min(topOf(t), t.entry + Math.round((v - t.entry) / t.step) * t.step);
  }
  // Oyuncunun çipiyle ödeyebileceği en yüksek giriş ücreti
  const feeMax = (t, chips) => Math.max(t.entry, Math.min(topOf(t), t.entry + Math.floor(Math.max(0, chips - t.entry) / t.step) * t.step));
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
      lastDaily: 0, streak: 0, rescueAt: 0, lastWheel: 0, promos: [], activeMatch: null, lastHandKey: '', created: Date.now(),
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
    out.lastWheel = Math.max(0, Number(p.lastWheel) || 0);
    out.promos = Array.isArray(p.promos) ? p.promos.filter((x) => typeof x === 'string').slice(0, 50) : [];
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

  // Bu masa bu oyuncuya uygun mu? kind: ok | level | low | high
  function effMax(s) { const nx = STAKES[STAKES.indexOf(s) + 1]; return s.max === null ? null : (nx ? Math.max(s.max, nx.entry - 1) : s.max); }
  function check(p, s, amount) {
    // Seviye girişi engellemez; çipin hangi aralıktaysa o masaya girilir.
    // Masalar arasındaki boşluk, alttaki masaya dahildir (yoksa oyuncu hiçbir masaya giremezdi).
    const i = STAKES.indexOf(s), nx = STAKES[i + 1];
    const top = s.max === null ? null : (nx ? Math.max(s.max, nx.entry - 1) : s.max);
    if (p.chips < (amount || s.entry)) return 'low';
    if (top !== null && p.chips > top) return 'high';
    return 'ok';
  }
  // Seviyesi ve çipi tutan en yüksek masa
  function bestStake(p) {
    for (let i = STAKES.length - 1; i >= 0; i--) if (check(p, STAKES[i]) === 'ok') return STAKES[i];
    return null;
  }
  function stakeStatus(p, entry, table) {
    const s = tierFor(entry, table);
    if (!s) return { ok: true, kind: 'ok', msg: '' };
    const kind = check(p, s, entry);
    const b = bestStake(p);
    const hint = b ? ` Sana uygun masa: ${b.name}.` : ' Şimdilik Serbest masada oyna.';
    const msg = kind === 'level' ? `${s.name} ${s.minLevel}. seviyede açılır.`
      : kind === 'low' ? `Çipin yetersiz. ${s.name} için en az ${fmt(entry)} çip gerekir.` + hint
      : kind === 'high' ? `Burası için fazla iyisin. ${s.name} ${fmt(effMax(s))} çipe kadar.` + hint : '';
    return { ok: kind === 'ok', kind, msg };
  }
  const stakeError = (p, entry, table) => stakeStatus(p, entry, table).msg;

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
  const dailyReward = (streak) => 2000 + 500 * Math.min(Math.max(1, streak) - 1, 6); // 2.000 → 5.000
  function dailyStatus(p, now) {
    const wait = Math.max(0, (p.lastDaily || 0) + DAILY_GAP - now);
    const streak = p.lastDaily && now - p.lastDaily < DAILY_KEEP ? p.streak + 1 : 1;
    return { ready: wait === 0, wait, streak, reward: dailyReward(streak) };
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
    const low = p.chips < RESCUE_BELOW;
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

  /* ---- promosyon kodu: her kod bir profilde bir kez kullanılır ---- */
  const PROMOS = { batuhanakile: 100000 };
  const promoKey = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/İ/g, 'i').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
  function redeemPromo(p, code) {
    const k = promoKey(code);
    if (!k) return { ok: false, msg: 'Kodu yaz.' };
    const reward = Object.prototype.hasOwnProperty.call(PROMOS, k) ? PROMOS[k] : 0;
    if (!reward) return { ok: false, msg: 'Geçersiz kod.' };
    if (!Array.isArray(p.promos)) p.promos = [];
    if (p.promos.includes(k)) return { ok: false, msg: 'Bu kodu zaten kullandın.' };
    p.promos.push(k);
    p.chips += reward;
    return { ok: true, chips: reward, msg: `+${fmt(reward)} çip` };
  }

  /* ---- çark ---- */
  function wheelPick(r) {
    const total = WHEEL_W.reduce((a, b) => a + b, 0);
    let x = Math.min(0.999999, Math.max(0, r)) * total;
    for (let i = 0; i < WHEEL.length; i++) { if (x < WHEEL_W[i]) return i; x -= WHEEL_W[i]; }
    return WHEEL.length - 1;
  }
  function wheelStatus(p, now) {
    const wait = Math.min(WHEEL_GAP, Math.max(0, (p.lastWheel || 0) + WHEEL_GAP - now)); // ileri tarihli saat kilitlemesin
    return { ready: wait === 0, wait };
  }
  // Çipi hemen yazar; animasyon yarıda kesilirse ödül kaybolmaz
  function wheelSpin(p, now, r) {
    if (!wheelStatus(p, now).ready) return null;
    const index = wheelPick(r === undefined ? rand(1)[0] / 4294967296 : r);
    const prize = WHEEL[index];
    p.chips += prize;
    p.lastWheel = now;
    return { index, prize };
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
    START_CHIPS, RESCUE_BELOW, WHEEL, WHEEL_W, STAKES, GIFTS, TITLES, tierFor, clampStake, feeMax, dailyReward, need, levelInfo, titleOf, stakeOf, fmt, friendCode, normCode, newUid, cleanName,
    newProfile, normalize, addXp, stakeStatus, stakeError, bestStake, wheelPick, wheelStatus, wheelSpin, beginMatch, refundMatch, abandonMatch, settleMatch, handDone,
    dailyStatus, claimDaily, rescueStatus, claimRescue, redeemPromo, addFriend, removeFriend, duration,
  };
});
