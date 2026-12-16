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
  const MAX_BLOCK = 100, FC_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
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

  // Çark: 12 dilim. Çip dilimleri düşükten yükseğe, araya iki nadir Elmas dilimi girer.
  // WHEEL: dilimin değeri, WHEEL_GEM: o dilim Elmas mı, WHEEL_W: ağırlık (yüksek ödüller seyrek)
  const WHEEL = [3000, 4500, 6000, 10, 8000, 12000, 18000, 25000, 50, 35000, 48000, 60000];
  const WHEEL_GEM = [false, false, false, true, false, false, false, false, true, false, false, false];
  const WHEEL_W = [23, 19, 15, 3, 12, 9, 7, 5, 0.6, 3.4, 2.5, 0.5];
  const WHEEL_CHIPS = WHEEL.filter((v, i) => !WHEEL_GEM[i]);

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

  /* ---- haftalık sıralama ----
     Hafta pazartesi 00:00 (Türkiye saati, UTC+3) başlar. Puanlar oynadıkça birikir. */
  const TR_OFFSET = 3 * HOUR;
  const WEEK = 7 * 24 * HOUR;
  const WEEK_POINTS = { hand: 2, handWin: 8, match: 5, matchWin: 30, hazardHit: 3, tourneyStage: 25, tourneyPlace: [150, 90, 60, 40] };
  const WEEK_REWARDS = [[1, 50000], [3, 25000], [10, 10000], [50, 4000], [Infinity, 1500]];
  const WEEK_MAX = 200000;  // bir haftada sayılan en yüksek puan
  function weekStart(now) {
    const t = now + TR_OFFSET;
    const day = (new Date(t).getUTCDay() + 6) % 7;          // pazartesi = 0
    const mid = Math.floor(t / (24 * HOUR)) * 24 * HOUR;
    return mid - day * 24 * HOUR - TR_OFFSET;
  }
  function weekKey(now) {
    // ISO hafta numarası (Türkiye saatine göre)
    const d = new Date(weekStart(now) + TR_OFFSET + 3 * 24 * HOUR);   // haftanın perşembesi
    const y = d.getUTCFullYear();
    const jan1 = Date.UTC(y, 0, 1);
    const wk = 1 + Math.floor((d.getTime() - jan1) / WEEK);
    return `${y}-H${String(wk).padStart(2, '0')}`;
  }
  const weekLeft = (now) => weekStart(now) + WEEK - now;
  function weekRoll(p, now) {
    const key = weekKey(now);
    if (!p.week || typeof p.week !== 'object') p.week = { key, pts: 0 };
    if (p.week.key === key) return false;
    if (p.week.pts > 0) p.weekPrev = { key: p.week.key, pts: p.week.pts, rank: p.weekRank || 0, claimed: false };
    p.week = { key, pts: 0 };
    p.weekRank = 0;
    return true;
  }
  function addWeekPoints(p, n, now) {
    weekRoll(p, now === undefined ? Date.now() : now);
    p.week.pts = Math.min(WEEK_MAX, p.week.pts + Math.max(0, Math.floor(n)));
    return p.week.pts;
  }
  function weeklyReward(rank, pts) {
    if (!pts || !rank) return pts > 0 ? WEEK_REWARDS[WEEK_REWARDS.length - 1][1] : 0;
    return WEEK_REWARDS.find((r) => rank <= r[0])[1];
  }
  function claimWeekly(p) {
    const w = p.weekPrev;
    if (!w || w.claimed) return 0;
    const n = weeklyReward(w.rank, w.pts);
    w.claimed = true;
    p.chips += n;
    return n;
  }
  // Sıralama tablosu: [{ uid, name, level, pts }] -> puana göre sıralı, eşitlikte önce gelen
  function rankBoard(list) {
    return list.filter((x) => x && x.pts > 0).sort((a, b) => b.pts - a.pts || (a.at || 0) - (b.at || 0) || String(a.uid).localeCompare(String(b.uid)));
  }

  /* ---- turnuva ----
     16 kişilik eleme: Çeyrek final (4 masa) → Yarı final (2 masa) → Final.
     Her masadan en az puanlı 2 oyuncu üst tura çıkar. Finalde sıralamaya göre ödül. */
  const TOURNEYS = [
    { id: 'gunluk', name: 'Günlük Kupa', entry: 2000, rounds: 2, icon: '🥉', desc: 'Hızlı eleme, her masada 2 el' },
    { id: 'usta', name: 'Usta Kupası', entry: 15000, rounds: 3, icon: '🥈', desc: 'Her masada 3 el, daha büyük ödül' },
    { id: 'hazard', name: 'Hazard Kupası', entry: 25000, rounds: 2, hazard: true, icon: '⚡', desc: 'Hazard 101 kurallarıyla, çarpanlı eller' },
    { id: 'sampiyona', name: 'Haftalık Şampiyona', entry: 100000, rounds: 3, weekly: true, icon: '👑', desc: 'Haftada bir kez katılınır' },
  ];
  const T_STAGES = ['Çeyrek final', 'Yarı final', 'Final'];
  const T_PRIZE = [6, 3, 1.5, 1];       // finaldeki sıraya göre giriş ücretinin katı
  const T_NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Kemal', 'Elif', 'Murat', 'Selin', 'Burak', 'Derya', 'Cem', 'Gizem', 'Okan', 'Melis', 'Serkan', 'Ebru', 'Tolga',
    'Hande', 'Kaan', 'Pınar', 'Emre', 'Sibel', 'Volkan', 'Nur', 'Oğuz', 'Esra', 'Hakan', 'Tuba', 'Barış', 'İpek', 'Arda'];
  const tourneyDef = (id) => TOURNEYS.find((t) => t.id === id) || null;
  const tourneyPrize = (def, place) => Math.floor(def.entry * (T_PRIZE[place - 1] || 0));
  function tourneyStatus(p, def, now) {
    if (!def) return { ok: false, msg: 'Turnuva bulunamadı.' };
    if (p.tourney) return { ok: false, msg: 'Devam eden bir turnuvan var.' };
    if (p.chips < def.entry) return { ok: false, msg: `Çipin yetersiz. ${def.name} için ${fmt(def.entry)} çip gerekir.` };
    if (def.weekly && p.tourneyWeek === weekKey(now)) return { ok: false, msg: 'Bu hafta Şampiyona\'ya katıldın. Pazartesi yeniden açılır.' };
    return { ok: true, msg: '' };
  }
  function pickRandom(list, n, r) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a.slice(0, n);
  }
  function tourneyStart(p, def, now, r) {
    r = r || Math.random;
    const st = tourneyStatus(p, def, now);
    if (!st.ok) return null;
    p.chips -= def.entry;
    if (def.weekly) p.tourneyWeek = weekKey(now);
    const field = [p.name, ...pickRandom(T_NAMES.filter((n) => n !== p.name), 15, r)];
    const others = pickRandom([...Array(15).keys()].map((i) => i + 1), 15, r);
    p.tourney = { id: def.id, entry: def.entry, stage: 0, field, table: [0, ...others.slice(0, 3)], alive: [...Array(16).keys()], log: [], key: Math.floor(r() * 1e9).toString(36), at: now };
    return p.tourney;
  }
  // Benim masamdaki 3 rakibin adı (koltuk sırasıyla)
  const tourneyOpponents = (t) => t.table.slice(1).map((i) => t.field[i]);
  // Masadaki sıra: az puan önde; eşitlikte koltuk sırası
  function placeOf(totals, seat) {
    // eşitlikte ben (koltuk 0) geride kalırım: elini açamayıp aynı cezayı yiyenler arasında tur atlamak olmaz
    const order = [0, 1, 2, 3].sort((a, b) => totals[a] - totals[b] || (a === 0) - (b === 0) || a - b);
    return { place: order.indexOf(seat) + 1, order };
  }
  // Masa bitti: totals benim masamın (koltuk 0 = ben) puanları
  function tourneyFinish(p, totals, now, r) {
    const t = p.tourney;
    if (!t) return null;
    r = r || Math.random;
    const def = tourneyDef(t.id) || { entry: t.entry, name: 'Turnuva' };
    const { place, order } = placeOf(totals, 0);
    const ranking = order.map((s) => ({ name: t.field[t.table[s]], total: totals[s], me: s === 0 }));
    const out = { stage: t.stage, stageName: T_STAGES[t.stage], place, ranking, advanced: false, finished: false, prize: 0, points: 0, name: def.name, id: t.id };
    t.log.push({ stage: t.stage, place, table: t.table.map((i) => t.field[i]) });
    if (t.stage < 2) {
      // Benim masamdan çıkanlar + diğer masalardan rastgele 2'şer kişi
      const mineUp = order.slice(0, 2).map((s) => t.table[s]);
      const tables = t.stage === 0 ? 4 : 2;
      const rest = t.alive.filter((i) => !t.table.includes(i));
      const otherUp = [];
      for (let k = 0; k < tables - 1; k++) otherUp.push(...pickRandom(rest.slice(k * 4, k * 4 + 4), 2, r));
      t.alive = [...mineUp, ...otherUp];
      if (place <= 2) {
        out.advanced = true;
        out.points = WEEK_POINTS.tourneyStage;
        t.stage++;
        out.next = T_STAGES[t.stage];
        const pool = t.alive.filter((i) => i !== 0);
        // Rakipler: kalanlardan karışık 3 kişi
        t.table = [0, ...pickRandom(pool, 3, r)];
        t.alive = [0, ...t.table.slice(1), ...pickRandom(pool.filter((i) => !t.table.includes(i)), pool.length - 3, r)];
      } else {
        out.finished = true;
      }
    } else {
      out.finished = true;
      out.prize = tourneyPrize(def, place);
      out.points = WEEK_POINTS.tourneyPlace[place - 1] || 0;
      p.chips += out.prize;
      p.stats.tourneys = (p.stats.tourneys || 0) + 1;
      if (place === 1) p.stats.cups = (p.stats.cups || 0) + 1;
    }
    if (out.finished) {
      if (t.stage < 2) p.stats.tourneys = (p.stats.tourneys || 0) + 1;
      p.tourneyLast = { id: t.id, stage: t.stage, place, prize: out.prize, at: now };
      p.tourney = null;
    }
    if (out.points) addWeekPoints(p, out.points, now);
    return out;
  }
  function tourneyAbandon(p) { const had = !!p.tourney; p.tourney = null; return had; }

  function newProfile({ name, provider = 'guest', uid, email = '' }) {
    const id = uid || newUid();
    return {
      v: 1, uid: id, fc: friendCode(id), name: cleanName(name) || 'Oyuncu', provider, email,
      xp: 0, chips: START_CHIPS, friends: [], blocked: [],
      stats: { matches: 0, wins: 0, hands: 0, handWins: 0, opens: 0, pairsOpens: 0, hazardOpens: 0, hazardHits: 0, hazardWins: 0, gifts: 0, chats: 0, missions: 0, bestStreak: 0, maxChips: 0 },
      lastDaily: 0, streak: 0, rescueAt: 0, lastWheel: 0, promos: [], activeMatch: null, lastHandKey: '', created: Date.now(),
      week: { key: weekKey(Date.now()), pts: 0 }, weekPrev: null, weekRank: 0, tourney: null, tourneyLast: null, tourneyWeek: '', sound: true, pic: -1,
      gems: 0, owned: { rack: [], frame: [] }, rack: 'ceviz', frame: 'sade', missions: null, badges: {}, loginDay: 0, loginStreak: 0, adDay: 0, adCount: 0,
    };
  }

  // Eski/eksik kayıtları tamamla
  function normalize(p) {
    if (!p || typeof p !== 'object' || !p.uid) return null;
    const base = newProfile({ name: p.name, provider: p.provider, uid: p.uid, email: p.email });
    const out = Object.assign(base, p);
    out.stats = Object.assign(base.stats, p.stats || {});
    for (const k of Object.keys(out.stats)) out.stats[k] = Math.max(0, Math.floor(Number(out.stats[k]) || 0));
    out.friends = Array.isArray(p.friends) ? p.friends.slice(0, MAX_FRIENDS) : [];
    out.blocked = Array.isArray(p.blocked) ? p.blocked.filter((b) => b && FC_RE.test(String(b.fc))).map((b) => ({ fc: String(b.fc), name: cleanName(b.name) || 'Oyuncu' })).slice(0, MAX_BLOCK) : [];
    out.chips = p.chips === undefined ? base.chips : Math.max(0, Math.floor(Number(p.chips) || 0));
    out.xp = Math.max(0, Math.floor(Number(p.xp) || 0));
    out.lastWheel = Math.max(0, Number(p.lastWheel) || 0);
    out.promos = Array.isArray(p.promos) ? p.promos.filter((x) => typeof x === 'string').slice(0, 50) : [];
    out.fc = friendCode(out.uid);
    if (!out.week || typeof out.week !== 'object' || typeof out.week.key !== 'string') out.week = { key: weekKey(Date.now()), pts: 0 };
    out.week.pts = Math.min(WEEK_MAX, Math.max(0, Math.floor(Number(out.week.pts) || 0)));
    if (out.tourney && (!Array.isArray(out.tourney.field) || !Array.isArray(out.tourney.table) || !tourneyDef(out.tourney.id))) out.tourney = null;
    out.sound = out.sound !== false;
    out.pic = cleanPic(p.pic);
    out.gems = Math.max(0, Math.floor(Number(p.gems) || 0));
    const own = p.owned && typeof p.owned === 'object' ? p.owned : {};
    out.owned = {
      rack: Array.isArray(own.rack) ? own.rack.filter((id) => RACKS.some((x) => x.id === id && x.price)).slice(0, 40) : [],
      frame: Array.isArray(own.frame) ? own.frame.filter((id) => FRAMES.some((x) => x.id === id && x.price)).slice(0, 40) : [],
    };
    out.rack = owns(out, 'rack', p.rack) ? p.rack : 'ceviz';
    out.frame = owns(out, 'frame', p.frame) ? p.frame : 'sade';
    const bd = p.badges && typeof p.badges === 'object' && !Array.isArray(p.badges) ? p.badges : {};
    out.badges = {};
    for (const b of BADGES) if (Number(bd[b.id]) > 0) out.badges[b.id] = Number(bd[b.id]);
    if (!out.missions || typeof out.missions !== 'object' || !Array.isArray(out.missions.list)) out.missions = null;
    out.loginDay = Math.max(0, Math.floor(Number(p.loginDay) || 0));
    out.loginStreak = Math.max(0, Math.floor(Number(p.loginStreak) || 0));
    out.adDay = Math.max(0, Math.floor(Number(p.adDay) || 0));
    out.adCount = Math.max(0, Math.floor(Number(p.adCount) || 0));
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
  // Ödül kuralı (oyuncunun isteği):
  //  Klasik: kazanan masa ×4 kazanır, 2. olan bir şey kaybetmez, diğerleri masa kadar kaybeder.
  //  Hazard: kazanan masa × son ortalık çarpanı kazanır, diğer herkes masa × çarpan kaybeder.
  //  Eşli: kazanan takımın oyuncuları klasikte masa ×2, hazardda masa × çarpan kazanır; kaybedenler masa (× çarpan) kaybeder.
  //  Giriş ücreti masaya otururken düşer; kayıp ondan büyükse fark çipten düşer (çip eksiye inmez).
  const WIN_X = 4;
  function matchOutcome(totals, me, esli, hazardMult, entry) {
    const hz = hazardMult > 0 ? Math.max(1, hazardMult | 0) : 0;
    if (esli) {
      const a = totals[0] + totals[2], b = totals[1] + totals[3];
      if (a === b) return { place: 0, won: false, net: 0, draw: true };
      const won = me % 2 === (a < b ? 0 : 1);
      const x = hz || 2;
      return { place: won ? 1 : 3, won, net: won ? entry * x : -entry * (hz || 1) };
    }
    const order = totals.slice().sort((x, y) => x - y);
    const best = order[0];
    const winners = totals.filter((t) => t === best).length;
    const mine = totals[me];
    if (mine === best) {
      if (winners === 4) return { place: 0, won: false, net: 0, draw: true };
      const prize = hz ? entry * hz : entry * WIN_X;
      return { place: 1, won: true, net: Math.floor(prize / winners) };
    }
    const second = order.find((t) => t > best);
    // 2. olan kaybetmez, ama yalnızca tek başına 2. ise. İkinciler berabereyse (örneğin elini açamayan herkes aynı cezayı
    // yedi) kimse 2. sayılmaz, hepsi masa kadar kaybeder.
    if (!hz && mine === second && totals.filter((t) => t === second).length === 1) return { place: 2, won: false, net: 0 };
    if (!hz && mine === second) return { place: 2, won: false, net: -entry, tied: true };
    return { place: 1 + order.indexOf(mine), won: false, net: -entry * (hz || 1) };
  }
  // totals: 4 koltuğun toplam puanı (az olan kazanır). me: benim koltuğum. hazard: son elin ortalık çarpanı (Hazard 101 değilse 0)
  function settleMatch(p, { totals, me, esli, hazard }) {
    const m = p.activeMatch;
    if (!m) return null;
    const o = matchOutcome(totals, me, esli, hazard || 0, m.entry);
    // ödenen giriş iade edilir, sonra kazanç eklenir ya da kayıp düşülür
    p.chips += m.paid;
    let net = o.net;
    if (net < 0) net = -Math.min(-net, p.chips);
    p.chips += net;
    const payout = m.paid + net;
    p.activeMatch = null;
    p.stats.matches++;
    if (o.won) p.stats.wins++;
    const xp = 20 + (o.won ? 60 : 0);
    const levelUps = addXp(p, xp);
    const points = WEEK_POINTS.match + (o.won ? WEEK_POINTS.matchWin : 0);
    addWeekPoints(p, points);
    return { entry: m.entry, paid: m.paid, payout, net, won: o.won, place: o.place, draw: !!o.draw, tied: !!o.tied, hazard: hazard || 0, xp, levelUps, points };
  }
  function handDone(p, won, extra) {
    p.stats.hands++;
    if (won) p.stats.handWins++;
    const xp = 10 + (won ? 15 : 0);
    const points = WEEK_POINTS.hand + (won ? WEEK_POINTS.handWin : 0) + Math.max(0, extra || 0);
    addWeekPoints(p, points);
    return { xp, levelUps: addXp(p, xp), points };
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

  /* ---- profil resmi: -1 = baş harf, 0..PIC_COUNT-1 = hazır avatar ---- */
  const PIC_COUNT = 12;
  function cleanPic(x) { const n = Number(x); return Number.isInteger(n) && n >= 0 && n < PIC_COUNT ? n : -1; }

  /* ---- promosyon kodu ----
     Kodların listesi yalnızca sunucuda durur (promos.js); telefona gönderilmez, bu yüzden kod okunarak bulunamaz.
     codes = { once: { kod: çip }, repeat: { kod: { chips, gems } } }
     Tek seferlik kodlar bir hesapta bir kez, tekrar kodları her seferinde çalışır. */
  const promoKey = (s) => String(s || '').toLocaleLowerCase('tr-TR').replace(/İ/g, 'i').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  function redeemPromo(p, code, codes) {
    const k = promoKey(code);
    if (!k) return { ok: false, msg: 'Kodu yaz.' };
    const once = (codes && codes.once) || {}, repeat = (codes && codes.repeat) || {};
    if (has(repeat, k)) {
      const r = repeat[k];
      const chips = Math.max(0, r.chips | 0), gems = Math.max(0, r.gems | 0);
      p.chips += chips;
      p.gems += gems;
      const parts = [];
      if (chips) parts.push(`+${fmt(chips)} çip`);
      if (gems) parts.push(`+${fmt(gems)} Elmas`);
      return { ok: true, chips, gems, msg: parts.join(' ve ') };
    }
    const reward = has(once, k) ? Math.max(0, once[k] | 0) : 0;
    if (!reward) return { ok: false, msg: 'Geçersiz kod.' };
    if (!Array.isArray(p.promos)) p.promos = [];
    if (p.promos.includes(k)) return { ok: false, msg: 'Bu kodu zaten kullandın.' };
    p.promos.push(k);
    p.chips += reward;
    return { ok: true, chips: reward, gems: 0, msg: `+${fmt(reward)} çip` };
  }

  /* ---- reklam izle, çip kazan: günde AD_DAILY kez, her biri AD_REWARD çip.
     Ödülü yalnızca sunucu yazar; reklam en az AD_WATCH saniye açık kalmış olmalı. ---- */
  const AD_REWARD = 2000, AD_DAILY = 5, AD_WATCH = 15;
  function adStatus(p, now) {
    const used = p.adDay === dayNo(now) ? p.adCount || 0 : 0;
    return { left: Math.max(0, AD_DAILY - used), used, reward: AD_REWARD, max: AD_DAILY, wait: dayLeft(now) };
  }
  function claimAd(p, now) {
    if (!adStatus(p, now).left) return null;
    const d = dayNo(now);
    p.adCount = p.adDay === d ? (p.adCount || 0) + 1 : 1;
    p.adDay = d;
    p.chips += AD_REWARD;
    return { chips: AD_REWARD, left: AD_DAILY - p.adCount };
  }

  // Tohumlu rastgele sayı: telefon ve sunucu aynı turnuva eşleşmesini üretsin diye
  function seeded(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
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
    const prize = WHEEL[index], gem = WHEEL_GEM[index];
    if (gem) p.gems += prize; else p.chips += prize;
    p.lastWheel = now;
    return { index, prize, gem };
  }

  /* ---- Elmas: ikinci para birimi ----
     Kazanma yolları: üst üste giriş serisi, çarktaki nadir dilimler, günlük görevlerin üçünü bitirmek,
     rozetler ve (ileride) satın alma. Harcama yeri: Market (ıstaka temaları ve sohbet çerçeveleri). */
  const DAY = 24 * HOUR;
  const dayNo = (now) => Math.floor((now + TR_OFFSET) / DAY);          // Türkiye saatiyle gün numarası
  const dayLeft = (now) => (dayNo(now) + 1) * DAY - TR_OFFSET - now;
  const loginGems = (streak) => (streak < 2 ? 0 : [0, 0, 5, 8, 10, 12, 15][Math.min(streak, 7)] || 20);
  // Uygulamaya her gün ilk girişte çağrılır. Dün de girdiyse seri uzar; 2. günden itibaren Elmas verir.
  function loginCheck(p, now) {
    const d = dayNo(now);
    if (p.loginDay === d) return null;
    const streak = p.loginDay === d - 1 ? p.loginStreak + 1 : 1;
    p.loginDay = d;
    p.loginStreak = streak;
    p.stats.bestStreak = Math.max(p.stats.bestStreak || 0, streak);
    const gems = loginGems(streak);
    p.gems += gems;
    return { streak, gems, next: loginGems(streak + 1) };
  }

  // Market: ıstaka temaları ve sohbet çerçeveleri. price 0 = herkeste var. Fiyat merdiveni: en iyileri çok Elmas ister.
  const RACKS = [
    { id: 'ceviz', name: 'Ceviz', price: 0, lv: 1, tier: 0, desc: 'Klasik ahşap ıstaka' },
    { id: 'buzul', name: 'Buzul', price: 250, lv: 1, tier: 1, desc: 'Buz kristalleri ve parıltı' },
    { id: 'zumrut', name: 'Zümrüt', price: 450, lv: 1, tier: 1, desc: 'Damarlı yeşil taş' },
    { id: 'alev', name: 'Alevli', price: 800, lv: 1, tier: 2, desc: 'Altından yükselen alevler' },
    { id: 'elektrik', name: 'Elektrikli', price: 1200, lv: 1, tier: 2, desc: 'Çakan şimşekler' },
    { id: 'galaksi', name: 'Galaksi', price: 2000, lv: 1, tier: 3, desc: 'Kayan yıldızlar, mor bulutsu' },
    { id: 'gold', name: 'Gold', price: 3800, lv: 1, tier: 3, desc: 'Parlayan saf altın' },
    { id: 'elmas', name: 'Elmas', price: 7500, lv: 1, tier: 4, desc: 'Gökkuşağı yansımalı kristal' },
  ];
  const FRAMES = [
    { id: 'sade', name: 'Sade', price: 0, lv: 1, tier: 0, desc: 'Klasik mesaj balonu' },
    { id: 'gul', name: 'Gül', price: 150, lv: 1, tier: 1, desc: 'Pembe gül çerçeve' },
    { id: 'okyanus', name: 'Okyanus', price: 300, lv: 1, tier: 1, desc: 'Turkuaz dalga' },
    { id: 'neon', name: 'Neon', price: 650, lv: 1, tier: 2, desc: 'Yanıp sönen neon ışık' },
    { id: 'ates', name: 'Ateş', price: 1000, lv: 1, tier: 2, desc: 'Alevli kenar' },
    { id: 'altin', name: 'Altın', price: 2400, lv: 1, tier: 3, desc: 'Çift altın çerçeve' },
    { id: 'elmas', name: 'Elmas', price: 5000, lv: 1, tier: 4, desc: 'Işık kıran kristal' },
  ];
  // Çip paketleri: gerçek parayla, yalnızca Android uygulamasında (Google Play). Kimlikler Play Console'daki ürün kimlikleriyle aynı olmalı.
  // Fiyatı Play Console belirler; oyun fiyatı Google'dan okur. Çip paraya çevrilemez.
  const CHIP_PACKS = [
    { id: 'cip_100k', name: 'Cep', chips: 100000 },
    { id: 'cip_350k', name: 'Masa', chips: 350000 },
    { id: 'cip_1m', name: 'Salon', chips: 1000000, tag: 'En çok tercih' },
    { id: 'cip_5m', name: 'Kasa', chips: 5000000, tag: 'En iyi değer' },
  ];
  // Elmas paketleri (gerçek ödeme henüz yok; Market'te "yakında" görünür)
  const GEM_PACKS = [
    { id: 'avuc', name: 'Bir avuç', gems: 120, price: '29,99 ₺' },
    { id: 'kese', name: 'Kese', gems: 650, bonus: 8, price: '149,99 ₺' },
    { id: 'sandik', name: 'Sandık', gems: 1400, bonus: 16, price: '299,99 ₺', tag: 'En çok tercih' },
    { id: 'hazine', name: 'Hazine', gems: 3000, bonus: 25, price: '599,99 ₺' },
    { id: 'kraliyet', name: 'Kraliyet', gems: 8000, bonus: 33, price: '1.499,99 ₺', tag: 'En iyi değer' },
  ];
  const shopList = (kind) => (kind === 'frame' ? FRAMES : kind === 'rack' ? RACKS : null);
  const shopItem = (kind, id) => { const l = shopList(kind); return l ? l.find((x) => x.id === id) || null : null; };
  function owns(p, kind, id) {
    const it = shopItem(kind, id);
    if (!it) return false;
    return !it.price || (p.owned && Array.isArray(p.owned[kind]) && p.owned[kind].includes(id));
  }
  function buyItem(p, kind, id) {
    const it = shopItem(kind, id);
    if (!it) return { ok: false, msg: 'Ürün bulunamadı.' };
    if (owns(p, kind, id)) return { ok: false, msg: 'Bu sende zaten var.' };
    if (levelInfo(p.xp).level < it.lv) return { ok: false, msg: `${it.name} ${it.lv}. seviyede açılır.` };
    if (p.gems < it.price) return { ok: false, msg: `Elmasın yetmiyor. ${fmt(it.price - p.gems)} Elmas daha gerekli.` };
    p.gems -= it.price;
    p.owned[kind].push(id);
    p[kind] = id;
    return { ok: true, item: it, msg: `${it.name} senin! Hemen kullanılıyor.` };
  }
  function equip(p, kind, id) {
    if (!owns(p, kind, id)) return false;
    p[kind] = id;
    return true;
  }
  const ownedCount = (p) => (p.owned ? p.owned.rack.length + p.owned.frame.length : 0);

  /* ---- günlük görevler: her gün 3 görev, Türkiye saatiyle gece yarısı yenilenir ---- */
  const MISSIONS = [
    { id: 'el3', ev: 'handWin', goal: 3, text: '3 el kazan', chips: 3000, xp: 45 },
    { id: 'el6', ev: 'hand', goal: 6, text: '6 el oyna', chips: 2000, xp: 30 },
    { id: 'hzac', ev: 'hazardOpen', goal: 1, text: 'Hazard 101\'de elini hazard taşıyla aç', chips: 4000, xp: 55 },
    { id: 'hz3', ev: 'hazardHit', goal: 3, text: '3 hazard taşı indir', chips: 3500, xp: 45 },
    { id: 'cift', ev: 'pairsOpen', goal: 1, text: 'Elini çiftten aç', chips: 3000, xp: 40 },
    { id: 'ac2', ev: 'open', goal: 2, text: '2 kez elini aç', chips: 2500, xp: 35 },
    { id: 'mac1', ev: 'matchWin', goal: 1, text: '1 maç kazan', chips: 5000, xp: 70 },
    { id: 'mac2', ev: 'match', goal: 2, text: '2 maç bitir', chips: 3500, xp: 45 },
    { id: 'hediye', ev: 'gift', goal: 1, text: 'Bir oyuncuya hediye gönder', chips: 1500, xp: 25 },
    { id: 'sohbet', ev: 'chat', goal: 3, text: 'Masada 3 mesaj yaz', chips: 1200, xp: 20 },
    { id: 'tur', ev: 'tourneyStage', goal: 1, text: 'Turnuvada bir tur atla', chips: 5000, xp: 60 },
  ];
  const MISSION_BONUS_GEMS = 5;   // üç görevin üçü de bitince
  function missionsFor(uid, d) {
    const pool = MISSIONS.slice(), out = [];
    let h = hash(String(uid) + ':' + d, 31);
    while (out.length < 3) {
      const i = h % pool.length;
      out.push(pool.splice(i, 1)[0].id);
      h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    }
    return out;
  }
  function missionRoll(p, now) {
    const d = dayNo(now);
    if (p.missions && p.missions.day === d) return p.missions;
    p.missions = { day: d, list: missionsFor(p.uid, d).map((id) => ({ id, n: 0, claimed: false })), bonus: false };
    return p.missions;
  }
  const missionDef = (id) => MISSIONS.find((m) => m.id === id) || null;
  function missionView(p, now) {
    const m = missionRoll(p, now);
    const list = m.list.map((x) => { const d = missionDef(x.id); return d && Object.assign({}, d, { n: Math.min(x.n, d.goal), done: x.n >= d.goal, claimed: x.claimed }); }).filter(Boolean);
    return { list, bonus: m.bonus, allDone: list.every((x) => x.done), allClaimed: list.every((x) => x.claimed), left: dayLeft(now),
      ready: list.filter((x) => x.done && !x.claimed).length + (list.every((x) => x.claimed) && !m.bonus ? 1 : 0) };
  }
  function claimMission(p, id, now) {
    const m = missionRoll(p, now);
    const x = m.list.find((y) => y.id === id), d = missionDef(id);
    if (!x || !d || x.claimed || x.n < d.goal) return null;
    x.claimed = true;
    p.chips += d.chips;
    p.stats.missions = (p.stats.missions || 0) + 1;
    const levelUps = addXp(p, d.xp);
    let gems = 0;
    if (!m.bonus && m.list.every((y) => y.claimed)) { m.bonus = true; gems = MISSION_BONUS_GEMS; p.gems += gems; }
    return { chips: d.chips, xp: d.xp, gems, levelUps };
  }

  /* ---- ilerleme olayları: istatistik + görev ilerlemesi ---- */
  const EV_STAT = { hazardHit: 'hazardHits', hazardOpen: 'hazardOpens', pairsOpen: 'pairsOpens', gift: 'gifts', chat: 'chats', hazardWin: 'hazardWins', open: 'opens' };
  function track(p, ev, n, now) {
    n = Math.max(0, Math.floor(n === undefined ? 1 : n));
    if (!n) return [];
    if (EV_STAT[ev]) p.stats[EV_STAT[ev]] = (p.stats[EV_STAT[ev]] || 0) + n;
    const m = missionRoll(p, now === undefined ? Date.now() : now);
    const done = [];
    for (const x of m.list) {
      const d = missionDef(x.id);
      if (!d || d.ev !== ev || x.n >= d.goal) continue;
      x.n = Math.min(d.goal, x.n + n);
      if (x.n >= d.goal) done.push(d);
    }
    return done;
  }

  /* ---- başarı rozetleri ---- */
  // tier: 1 bronz, 2 gümüş, 3 altın, 4 elmas. val(p): ilerleme. gems: kazanınca verilen Elmas.
  const BADGES = [
    { id: 'el100', name: 'İlk 100 El', desc: '100 el oyna', icon: 'cards', tier: 1, goal: 100, gems: 20, val: (p) => p.stats.hands },
    { id: 'galip10', name: 'Galip', desc: '10 maç kazan', icon: 'laurel', tier: 1, goal: 10, gems: 20, val: (p) => p.stats.wins },
    { id: 'cift', name: 'Çift Ustası', desc: '20 kez çiftten aç', icon: 'pair', tier: 2, goal: 20, gems: 30, val: (p) => p.stats.pairsOpens || 0 },
    { id: 'renk', name: 'Renk Avcısı', desc: '50 hazard taşı indir', icon: 'gem', tier: 2, goal: 50, gems: 30, val: (p) => p.stats.hazardHits || 0 },
    { id: 'hazard', name: 'Hazard Ustası', desc: 'Hazard 101\'de 10 maç kazan', icon: 'bolt', tier: 3, goal: 10, gems: 60, val: (p) => p.stats.hazardWins || 0 },
    { id: 'sadik', name: 'Sadık Oyuncu', desc: '7 gün üst üste gir', icon: 'flame', tier: 2, goal: 7, gems: 40, val: (p) => p.stats.bestStreak || 0 },
    { id: 'comert', name: 'Cömert', desc: '25 hediye gönder', icon: 'gift', tier: 1, goal: 25, gems: 20, val: (p) => p.stats.gifts || 0 },
    { id: 'gorev', name: 'Görev Adamı', desc: '30 günlük görev bitir', icon: 'check', tier: 2, goal: 30, gems: 50, val: (p) => p.stats.missions || 0 },
    { id: 'kupa', name: 'Şampiyon', desc: 'Bir turnuva kazan', icon: 'cup', tier: 3, goal: 1, gems: 60, val: (p) => p.stats.cups || 0 },
    { id: 'el1000', name: 'Bin El', desc: '1.000 el oyna', icon: 'cards', tier: 3, goal: 1000, gems: 100, val: (p) => p.stats.hands },
    { id: 'galip100', name: 'Fatih', desc: '100 maç kazan', icon: 'crown', tier: 4, goal: 100, gems: 150, val: (p) => p.stats.wins },
    { id: 'milyoner', name: 'Milyoner', desc: '1.000.000 çipe ulaş', icon: 'coin', tier: 3, goal: 1000000, gems: 100, val: (p) => p.stats.maxChips || p.chips },
    { id: 'kral', name: 'Kral', desc: '20. seviyeye çık', icon: 'crown', tier: 3, goal: 20, gems: 80, val: (p) => levelInfo(p.xp).level },
    { id: 'koleksiyon', name: 'Koleksiyoncu', desc: 'Market\'ten 5 ürün al', icon: 'star', tier: 3, goal: 5, gems: 50, val: (p) => ownedCount(p) },
  ];
  const BADGE_IDS = BADGES.map((b) => b.id);
  const badgeDef = (id) => BADGES.find((b) => b.id === id) || null;
  function checkBadges(p, now) {
    p.stats.maxChips = Math.max(p.stats.maxChips || 0, p.chips);
    const got = [];
    for (const b of BADGES) {
      if (p.badges[b.id] || b.val(p) < b.goal) continue;
      p.badges[b.id] = now || Date.now();
      p.gems += b.gems;
      got.push(b);
    }
    return got;
  }
  // Masada başkalarına gösterilecek rozetler: en yüksek seviyeli olanlar önce, en çok 6
  const showBadges = (p) => BADGES.filter((b) => p.badges[b.id]).sort((a, b) => b.tier - a.tier || p.badges[a.id] - p.badges[b.id]).slice(0, 6).map((b) => b.id);
  const cleanBadges = (list) => (Array.isArray(list) ? [...new Set(list.filter((x) => BADGE_IDS.includes(x)))].slice(0, 6) : []);
  const cleanFrame = (id) => (FRAMES.some((f) => f.id === id) ? id : 'sade');
  const cleanRack = (id) => (RACKS.some((r) => r.id === id) ? id : 'ceviz');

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
  // Engellenen oyuncular: arkadaş kodlarıyla tutulur, mesajları bu oyuncuya gösterilmez
  function block(p, fc, name) {
    fc = String(fc || '');
    if (!FC_RE.test(fc) || fc === p.fc) return false;
    if (!Array.isArray(p.blocked)) p.blocked = [];
    if (p.blocked.some((b) => b.fc === fc)) return false;
    if (p.blocked.length >= MAX_BLOCK) p.blocked.shift();
    p.blocked.push({ fc, name: cleanName(name) || 'Oyuncu' });
    return true;
  }
  function unblock(p, fc) {
    const n = (p.blocked || []).length;
    p.blocked = (p.blocked || []).filter((b) => b.fc !== fc);
    return p.blocked.length !== n;
  }
  const isBlocked = (p, fc) => !!fc && !!p && Array.isArray(p.blocked) && p.blocked.some((b) => b.fc === fc);

  function duration(ms) {
    const m = Math.ceil(ms / 60000);
    if (m >= 60) return `${Math.floor(m / 60)} sa ${m % 60 ? (m % 60) + ' dk' : ''}`.trim();
    return `${Math.max(1, m)} dk`;
  }

  return {
    START_CHIPS, RESCUE_BELOW, WHEEL, WHEEL_W, STAKES, GIFTS, TITLES, tierFor, clampStake, feeMax, dailyReward, need, levelInfo, titleOf, stakeOf, fmt, friendCode, normCode, newUid, cleanName,
    newProfile, normalize, addXp, stakeStatus, stakeError, bestStake, wheelPick, wheelStatus, wheelSpin, beginMatch, refundMatch, abandonMatch, settleMatch, matchOutcome, WIN_X, handDone,
    dailyStatus, claimDaily, rescueStatus, claimRescue, redeemPromo, promoKey, AD_REWARD, AD_DAILY, AD_WATCH, adStatus, claimAd, seeded, PIC_COUNT, cleanPic, addFriend, removeFriend, block, unblock, isBlocked, MAX_BLOCK, duration,
    WHEEL_GEM, WHEEL_CHIPS, dayNo, dayLeft, loginGems, loginCheck, RACKS, FRAMES, GEM_PACKS, CHIP_PACKS, shopItem, owns, buyItem, equip, ownedCount,
    MISSIONS, MISSION_BONUS_GEMS, missionsFor, missionRoll, missionView, claimMission, track, BADGES, BADGE_IDS, badgeDef, checkBadges, showBadges, cleanBadges, cleanFrame, cleanRack,
    WEEK_POINTS, WEEK_REWARDS, WEEK_MAX, weekStart, weekKey, weekLeft, weekRoll, addWeekPoints, weeklyReward, claimWeekly, rankBoard,
    TOURNEYS, T_STAGES, T_PRIZE, tourneyDef, tourneyPrize, tourneyStatus, tourneyStart, tourneyOpponents, tourneyFinish, tourneyAbandon, placeOf,
  };
});
