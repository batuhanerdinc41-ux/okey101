/* Sunucudaki hesaplar: çip, Elmas, satın alınanlar, görevler, rozetler, seviye ve kod kullanımı burada tutulur.
   Telefon her işlemi buraya bildirir; sunucu aynı kuralı (profile.js) kendi saatiyle uygular ve
   sonucu telefona geri yollar. Telefonun söylediği bakiyeye hiçbir zaman güvenilmez.

   Kalıcı kayıt:
   - UPSTASH_REDIS_REST_URL ve UPSTASH_REDIS_REST_TOKEN ortam değişkenleri varsa Upstash Redis (ücretsiz plan yeter)
   - yoksa sunucunun diskindeki data/ klasörü (Render'ın ücretsiz planında sunucu yeniden başlayınca silinir) */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const P = require('./profile.js');
const Tavla = require('./tavla.js');
const CODES = require('./promos.js');
const { accountUuid } = require('./apple.js');

const UID_RE = /^[A-Za-z0-9_-]{6,40}$/;
const SOCIAL_UID = /^[gaf]/;   // g Google, a Apple, f Facebook hesabı (misafir kimlikleri 'u' ile başlar)
const SOCIAL = new Set(['google', 'apple', 'facebook']);
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const num = (x, lo, hi) => Math.min(hi, Math.max(lo, Math.floor(Number(x) || 0)));
// Telefondaki eski ilerleme hesaba taşınırken üst sınır (elle değiştirilmiş kayıtlar bakiyeyi şişirmesin diye)
const MIGRATE_CAP = { chips: 2000000, gems: 20000, xp: 2000000 };
// Bu tarihten sonra açılan yeni hesaplar telefondaki eski ilerlemeyi taşımaz, sıfırdan başlar
const MIGRATE_UNTIL = Date.UTC(2027, 2, 1);
const NEW_PER_IP_HOUR = 30;
// En kısa süreler (ms): bir el, bir maç. Yalnızca otomatik testlerde ACCOUNT_TEST_FAST=1 ile sıfırlanır.
const LIM = { hand: 6000, match: 20000 };
const TRACK_EVENTS = new Set(['hand', 'handWin', 'match', 'matchWin', 'open', 'pairsOpen', 'hazardOpen', 'hazardHit', 'hazardWin', 'gift', 'chat', 'tourneyStage', 'wheel', 'daily']);

function memoryStore() {
  const m = new Map();
  return { kind: 'memory', async get(k) { return m.has(k) ? JSON.parse(m.get(k)) : null; }, async set(k, v) { m.set(k, JSON.stringify(v)); }, async del(k) { m.delete(k); } };
}
function makeStore(env) {
  const url = String(env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, ''), token = String(env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (url && token) {
    const cmd = async (args) => {
      const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error('Upstash: ' + (j.error || r.status));
      return j.result;
    };
    return { kind: 'upstash', async get(k) { const v = await cmd(['GET', k]); return v ? JSON.parse(v) : null; }, async set(k, v) { await cmd(['SET', k, JSON.stringify(v)]); }, async del(k) { await cmd(['DEL', k]); } };
  }
  const dir = env.DATA_DIR || path.join(__dirname, 'data');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { return memoryStore(); }
  const file = (k) => path.join(dir, k.replace(/[^A-Za-z0-9_-]/g, '_') + '.json');
  return {
    kind: 'file',
    async get(k) { try { return JSON.parse(await fs.promises.readFile(file(k), 'utf8')); } catch { return null; } },
    async set(k, v) { const f = file(k); await fs.promises.writeFile(f + '.tmp', JSON.stringify(v)); await fs.promises.rename(f + '.tmp', f); },
    async del(k) { await fs.promises.unlink(file(k)).catch(() => {}); },
  };
}

// Telefonun gönderdiği tek bir işlemi sunucu kuralıyla uygular. m: sunucunun bu hesap için tuttuğu zaman bilgisi
const totals4 = (x) => (Array.isArray(x) && x.length === 4 ? x.map((v) => num(v, -1000000, 1000000)) : null);
const ACTIONS = {
  // tavla maçı sonucu: en az 20 saniye sürmüş, tavla masasıyla başlamış maç
  tavlaSettle(p, a, t, m) {
    if (!p.activeMatch || String(p.activeMatch.key || '').slice(0, 6) !== 'tavla:' || m.solo) return null;
    if (t - (m.matchAt || 0) < LIM.match) { P.abandonMatch(p); return null; }
    return Tavla.settle(p, P, !!a[0], a[1] === 2 ? 2 : 1);
  },
  claimDaily: (p, a, t) => P.claimDaily(p, t),
  claimRescue: (p, a, t) => P.claimRescue(p, t),
  loginCheck: (p, a, t) => P.loginCheck(p, t),
  checkBadges: (p, a, t) => P.checkBadges(p, t),
  weekRoll: (p, a, t) => P.weekRoll(p, t),
  claimWeekly: (p) => P.claimWeekly(p),
  buyItem: (p, a) => P.buyItem(p, a[0] === 'frame' ? 'frame' : 'rack', String(a[1] || '').slice(0, 30)),
  equip: (p, a) => P.equip(p, a[0] === 'frame' ? 'frame' : 'rack', String(a[1] || '').slice(0, 30)),
  claimMission: (p, a, t) => P.claimMission(p, String(a[0] || '').slice(0, 30), t),
  track: (p, a, t) => (TRACK_EVENTS.has(a[0]) ? P.track(p, a[0], num(a[1] === undefined ? 1 : a[1], 0, 20), t) : null),
  handDone(p, a, t, m) {                       // bir el en az birkaç saniye sürer
    if (t - (m.handAt || 0) < LIM.hand) return null;
    m.handAt = t;
    return P.handDone(p, !!a[0], num(a[1], 0, 4 * P.WEEK_POINTS.hazardHit));
  },
  addWeekPoints(p, a, t, m) {                  // yalnızca çipsiz maç sonu puanı
    if (t - (m.wpAt || 0) < LIM.hand) return null;
    m.wpAt = t;
    return P.addWeekPoints(p, num(a[0], 0, P.WEEK_POINTS.match + P.WEEK_POINTS.matchWin), t);
  },
  beginMatch(p, a, t, m) {
    const entry = num(a[0], 0, 1e9);
    if (p.activeMatch || !entry || p.chips < entry) return null;
    m.matchAt = t;
    return P.beginMatch(p, entry, String(a[1] || '').slice(0, 40));
  },
  refundMatch: (p, a, t, m) => (m.solo ? null : P.refundMatch(p)),
  abandonMatch(p, a, t, m) { m.solo = ''; return P.abandonMatch(p); },
  settleMatch(p, a, t, m) {
    const o = a[0] || {}, totals = totals4(o.totals);
    if (!p.activeMatch || m.solo) return null;   // sunucudaki botlu masanın sonucunu yalnızca sunucu yazar
    // bir maç en az bir el sürer; anında "kazandım" diyen işlem kayıp sayılır
    if (!totals || t - (m.matchAt || 0) < LIM.match) { P.abandonMatch(p); return null; }
    return P.settleMatch(p, { totals, me: num(o.me, 0, 3), esli: !!o.esli, hazard: num(o.hazard, 0, 8) });
  },
  tourneyStart(p, a, t, m) {
    const r = P.tourneyStart(p, P.tourneyDef(String(a[0] || '')), t, P.seeded(a[1]));
    if (r) m.tAt = t;
    return r;
  },
  tourneyFinish(p, a, t, m) {
    const totals = totals4(a[0]);
    if (m.soloT || !p.tourney || !totals || t - (m.tAt || 0) < LIM.match) return null;
    m.tAt = t;
    return P.tourneyFinish(p, totals, t, P.seeded(a[1]));
  },
  tourneyAbandon(p, a, t, m) { m.soloT = ''; return P.tourneyAbandon(p); },
  addFriend(p, a) {
    const f = a[0] || {}, uid = String(f.uid || '');
    if (!UID_RE.test(uid)) return false;
    return P.addFriend(p, { uid, name: f.name, fc: P.friendCode(uid) });
  },
  removeFriend: (p, a) => P.removeFriend(p, String(a[0] || '')),
  block: (p, a) => P.block(p, String(a[0] || '').slice(0, 9), String(a[1] || '').slice(0, 30)),
  unblock: (p, a) => P.unblock(p, String(a[0] || '').slice(0, 9)),
  setName(p, a) { const n = P.cleanName(a[0]); if (n) p.name = n; return !!n; },
  setPic(p, a) { p.pic = P.cleanPic(a[0]); return true; },
  gift(p, a) {                                  // masada hediye: yalnızca çip düşer
    const g = P.GIFTS.find((x) => x.id === a[0]);
    if (!g || p.chips < g.price) return null;
    p.chips -= g.price;
    return g.price;
  },
};

function create(opts = {}) {
  const env = opts.env || process.env;
  if (env.ACCOUNT_TEST_FAST === '1') { LIM.hand = 0; LIM.match = 0; }
  const store = opts.store || makeStore(env);
  const now = opts.now || Date.now;
  const cache = new Map();   // uid -> kayıt
  const dirty = new Set();
  const locks = new Map();
  const ads = new Map();     // uid -> { nonce, at }
  const promoTries = new Map();
  const play = opts.play !== undefined ? opts.play : require('./play.js').create(env);   // Google Play doğrulaması (ayarlı değilse null)
  const apple = opts.apple !== undefined ? opts.apple : require('./apple.js').create(env);   // App Store doğrulaması (anahtar gerekmez)
  let timer = null, lastError = '';

  const key = (uid) => 'acct:' + uid;
  async function load(uid) {
    if (cache.has(uid)) { const r = cache.get(uid); cache.delete(uid); cache.set(uid, r); return r; }
    const rec = await store.get(key(uid));
    if (!rec || !rec.prof) return null;
    rec.prof = P.normalize(rec.prof);
    rec.meta = rec.meta || {};
    cache.set(uid, rec);
    if (cache.size > 5000) for (const k of cache.keys()) { if (cache.size <= 4000) break; if (!dirty.has(k)) cache.delete(k); }
    return rec;
  }
  function save(rec) {
    cache.set(rec.uid, rec);
    dirty.add(rec.uid);
    if (!timer) { timer = setTimeout(flush, 1500); if (timer.unref) timer.unref(); }
  }
  async function flush() {
    timer = null;
    const list = [...dirty];
    dirty.clear();
    for (const uid of list) {
      const rec = cache.get(uid);
      if (!rec) continue;
      try { await store.set(key(uid), rec); lastError = ''; }
      catch (e) { lastError = String(e.message || e); dirty.add(uid); }
    }
    if (dirty.size && !timer) { timer = setTimeout(flush, 10000); if (timer.unref) timer.unref(); }
  }
  // Aynı hesaba gelen istekler sırayla işlenir
  function locked(uid, fn) {
    const prev = locks.get(uid) || Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => {});
    locks.set(uid, tail);
    tail.then(() => { if (locks.get(uid) === tail) locks.delete(uid); });
    return run;
  }
  const fail = (status, error, extra) => ({ status, body: Object.assign({ error }, extra || {}) });
  const ok = (body) => ({ status: 200, body });
  const view = (rec) => rec.prof;

  async function authed(b) {
    const uid = String(b.uid || '');
    if (!UID_RE.test(uid)) return { err: fail(400, 'Geçersiz oyuncu.') };
    const rec = await load(uid);
    if (!rec) return { err: fail(404, 'Hesap bulunamadı.', { missing: true }) };
    if (rec.movedTo) return { err: fail(409, 'Bu hesap Google, Apple ya da Facebook hesabına taşındı. Onunla giriş yap.', { movedTo: true }) };
    if (!b.key || !rec.keys.includes(sha(b.key))) return { err: fail(403, 'Hesap doğrulanamadı.', { badKey: true }) };
    return { rec };
  }

  // Telefondaki eski ilerleme ilk bağlantıda hesaba taşınır (makul sınırlarla)
  function migrate(local, uid, extra) {
    let src = local && typeof local === 'object' ? local : {};
    if (now() > MIGRATE_UNTIL && !(extra && SOCIAL.has(extra.provider))) src = { name: src.name, pic: src.pic };
    const p = P.normalize(Object.assign({}, src, { uid })) || P.newProfile({ uid, name: src.name });
    p.chips = Math.min(MIGRATE_CAP.chips, p.chips);
    p.gems = Math.min(MIGRATE_CAP.gems, p.gems);
    p.xp = Math.min(MIGRATE_CAP.xp, p.xp);
    Object.assign(p, extra || {});
    return p;
  }

  // 14 Aralık 11:30-14:00 (UTC) arasında anahtarsız açılmış, hiç oynanmamış boş kayıt
  const BUG_FROM = Date.UTC(2026, 11, 14, 11, 0), BUG_TO = Date.UTC(2026, 11, 14, 14, 0);
  function orphan(rec) {
    const c = (rec.meta && rec.meta.created) || 0, p = rec.prof || {};
    if (rec.movedTo || c < BUG_FROM || c > BUG_TO) return false;
    return p.chips === P.START_CHIPS && !p.gems && !p.xp && !(p.stats && p.stats.hands) && p.name === 'Oyuncu'
      && !(p.owned && (p.owned.rack || []).length) && !(p.promos || []).length;
  }

  // Hesabı aç: yoksa telefondaki profilden oluştur ve gizli anahtarı ver
  const created = new Map();   // ip -> yeni hesap zamanları
  function open(b, ip) {
    const uid = String(b.uid || '');
    if (!UID_RE.test(uid)) return Promise.resolve(fail(400, 'Geçersiz oyuncu.'));
    return locked(uid, async () => {
      const rec = await load(uid);
      if (rec) {
        if (!b.key && b.local && typeof b.local === 'object' && orphan(rec)) {
          // 14 Aralık'taki hatada telefonun anahtarı olmadan boş açılan hesap: telefondaki hâliyle yeniden aç
          const k = crypto.randomBytes(24).toString('base64url');
          rec.keys = [sha(k)];
          rec.prof = migrate(b.local, uid, { provider: 'guest' });
          save(rec);
          return ok({ key: k, profile: view(rec), created: true });
        }
        const a = await authed(b);
        if (a.err) return a.err;
        return ok({ profile: view(a.rec), admin: isAdmin(a.rec.prof) || undefined });
      }
      // Telefon eski anahtarla geldi ama kayıt yok (sunucu kaydı silinmiş ya da veritabanı değişmiş):
      // boş hesap açma, telefon anahtarı silip ilerlemesiyle yeniden açsın
      if (b.key) return fail(404, 'Hesap bulunamadı.', { missing: true });
      if (!b.local || typeof b.local !== 'object') return fail(400, 'Hesap bilgisi eksik.');
      if (SOCIAL_UID.test(uid)) return fail(403, 'Bu hesap için Google, Apple ya da Facebook ile giriş yap.', { badKey: true });
      const t = now(), list = (created.get(ip || '') || []).filter((x) => t - x < 3600000);
      if (list.length >= NEW_PER_IP_HOUR) return fail(429, 'Çok fazla yeni hesap açıldı. Biraz sonra tekrar dene.');
      list.push(t);
      created.set(ip || '', list);
      if (created.size > 20000) created.clear();
      const k = crypto.randomBytes(24).toString('base64url');
      const fresh = { uid, keys: [sha(k)], prof: migrate(b.local, uid, { provider: 'guest' }), meta: { created: now(), matchAt: now() - 3600000 } };
      save(fresh);
      return ok({ key: k, profile: view(fresh), created: true });
    });
  }

  function act(b) {
    const acts = Array.isArray(b.acts) ? b.acts.slice(0, 60) : [];
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const rec = a.rec, t = now(), results = [];
      for (const x of acts) {
        const fn = x && Object.prototype.hasOwnProperty.call(ACTIONS, x.f) ? ACTIONS[x.f] : null;
        let r = null;
        if (fn) { try { r = fn(rec.prof, Array.isArray(x.a) ? x.a : [], t, rec.meta); } catch { r = null; } }
        results.push(r === undefined ? null : r);
      }
      save(rec);
      return ok({ profile: view(rec), results });
    });
  }

  function wheel(b) {
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const r = P.wheelSpin(a.rec.prof, now(), crypto.randomInt(0, 2 ** 32) / 2 ** 32);
      if (!r) return fail(429, 'Bugünkü çarkı çevirdin.', { profile: view(a.rec) });
      save(a.rec);
      return ok({ result: r, profile: view(a.rec) });
    });
  }

  function promo(b) {
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const t = now(), tries = (promoTries.get(a.rec.uid) || []).filter((x) => t - x < 60000);
      if (tries.length >= 10) return fail(429, 'Çok fazla deneme. Bir dakika sonra tekrar dene.');
      tries.push(t);
      promoTries.set(a.rec.uid, tries);
      const r = P.redeemPromo(a.rec.prof, String(b.code || '').slice(0, 40), CODES);
      if (r.ok) save(a.rec);
      return ok({ result: r, profile: view(a.rec) });
    });
  }

  function adStart(b) {
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const t = now(), st = P.adStatus(a.rec.prof, t);
      if (!st.left) return fail(429, `Bugünkü ${P.AD_DAILY} reklam hakkını kullandın. Yarın yenilenir.`, { status: st });
      const nonce = crypto.randomBytes(12).toString('base64url');
      ads.set(a.rec.uid, { nonce, at: t });
      return ok({ nonce, watch: P.AD_WATCH, status: st });
    });
  }
  function adClaim(b) {
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const t = now(), e = ads.get(a.rec.uid);
      if (!e || e.nonce !== b.nonce) return fail(400, 'Reklam bulunamadı. Yeniden dene.');
      if (t - e.at < (P.AD_WATCH - 1) * 1000) return fail(400, 'Reklam bitmeden ödül alınamaz.');
      ads.delete(a.rec.uid);
      const r = P.claimAd(a.rec.prof, t);
      if (!r) return fail(429, 'Bugünkü reklam hakların bitti.', { profile: view(a.rec) });
      save(a.rec);
      return ok({ result: r, profile: view(a.rec), status: P.adStatus(a.rec.prof, t) });
    });
  }

  // Google, Apple ya da Facebook ile giriş: hesap o kimliğe bağlanır, telefon değişse de aynı hesap açılır.
  // Bu telefondaki misafir hesap varsa ilerlemesi yeni hesaba taşınır (hesap ilk kez açılıyorsa).
  // Hesap kimliği: Google 'g' + kimlik (eskisi gibi), Apple 'a' ve Facebook 'f' + kimliğin özeti.
  function socialUid(provider, sub) {
    const s = String(sub || '');
    if (!s) return '';
    if (provider === 'google') return 'g' + s.replace(/[^0-9A-Za-z]/g, '').slice(0, 30);
    return (provider === 'apple' ? 'a' : 'f') + crypto.createHash('sha256').update(provider + ':' + s).digest('base64url').slice(0, 30);
  }
  function linkGoogle(g, b) { return linkSocial('google', g, b); }
  function linkSocial(provider, g, b) {
    const gid = SOCIAL.has(provider) ? socialUid(provider, g.sub) : '';
    if (!UID_RE.test(gid)) return Promise.resolve(fail(400, 'Hesap bilgisi okunamadı.'));
    return locked(gid, async () => {
      const k = crypto.randomBytes(24).toString('base64url');
      let rec = await load(gid);
      if (rec) {
        rec.keys = [sha(k), ...rec.keys].slice(0, 5);
        if (g.email) rec.prof.email = String(g.email).slice(0, 120);
        save(rec);
        return ok({ uid: gid, key: k, profile: view(rec), existing: true });
      }
      let base = null, moved = false;
      const guestUid = String(b.uid || '');
      if (UID_RE.test(guestUid) && !SOCIAL_UID.test(guestUid)) {
        const guest = await load(guestUid);
        if (guest && !guest.movedTo && b.key && guest.keys.includes(sha(b.key))) {
          base = JSON.parse(JSON.stringify(guest.prof));
          guest.movedTo = gid;
          guest.keys = [];
          save(guest);
          moved = true;
        }
      }
      const name = (base && base.name) || P.cleanName(g.name) || 'Oyuncu';
      const prof = base ? migrate(base, gid, { provider, email: String(g.email || '').slice(0, 120) })
        : P.newProfile({ name, provider, uid: gid, email: String(g.email || '').slice(0, 120) });
      prof.fc = P.friendCode(gid);
      rec = { uid: gid, keys: [sha(k)], prof, meta: { created: now(), matchAt: now() - 3600000, from: moved ? guestUid : '' } };
      save(rec);
      return ok({ uid: gid, key: k, profile: view(rec), moved });
    });
  }

  /* Sunucudaki botlu masa: taşları sunucu dağıtır, sonucu sunucu yazar.
     soloStart: masa açılırken giriş ücretini düşer (turnuva masasıysa turnuvayı doğrular)
     soloHand: her el bitince sunucu kendi gördüğü sonuca göre çip, XP, görev, sıralama ve turnuvayı işler
     soloEnd: masa bitmeden kapanırsa (oyuncu kalktı) giriş ücreti yanar, sunucu kapandıysa iade edilir */
  const tKey = (t) => `${t.id}:${t.key}:${t.stage}`;
  function soloStart(b, code) {
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const p = a.rec.prof, m = a.rec.meta, o = b.options || {}, t = now();
      let botNames = null, paid = 0, stake = 0, table = -1, options;
      if (o.tourney) {
        if (!p.tourney || String(o.tourney) !== tKey(p.tourney)) return fail(409, 'Turnuva masası bulunamadı. Turnuva menüsünden yeniden başlat.', { profile: view(a.rec) });
        const d = P.tourneyDef(p.tourney.id) || {};
        botNames = P.tourneyOpponents(p.tourney);
        // turnuvada hamle süresi normal masadaki gibi işler; katlamalı/katlamasız ve yardımlı/yardımsız oyuncunun seçimi
        options = { rounds: d.rounds || 3, turnTime: P.T_TURN || 60, katlamali: !!o.katlamali, yardimli: o.yardimli !== false, hazard: !!d.hazard, stake: 0, table: -1, tourney: tKey(p.tourney), bot: 'orta' };
      } else {
        stake = num(o.stake, 0, 1e9); table = num(o.table, -1, 20);
        options = { rounds: o.rounds || 5, turnTime: 0, yardimli: o.yardimli !== false, hazard: !!o.hazard, stake, table, bot: ['kolay', 'orta', 'zor'].includes(o.bot) ? o.bot : 'orta' };
      }
      if (p.activeMatch) P.abandonMatch(p);   // yarım kalan eski maç
      if (stake) {
        const err = P.stakeError(p, stake, table);
        if (err) return fail(409, err, { profile: view(a.rec) });
        paid = P.beginMatch(p, stake, code);
        m.matchAt = t;
      }
      m.solo = stake ? code : '';
      m.soloT = o.tourney ? code : '';
      save(a.rec);
      return ok({ profile: view(a.rec), paid, botNames, options });
    });
  }
  function soloHand(uid, code, s) {
    return locked(uid, async () => {
      const rec = await load(uid);
      if (!rec || rec.movedTo) return null;
      const p = rec.prof, m = rec.meta, t = now(), g = s.game, r = g.result, me = 0;
      const done = [];
      const tr = (ev, n) => { for (const d of P.track(p, ev, n, t) || []) done.push(d.text); };
      const hzHits = g.hazard ? g.hazard.hits.filter((x) => x.seat === me).length : 0;
      const h = P.handDone(p, r.winner === me, hzHits * P.WEEK_POINTS.hazardHit);
      const reward = { xp: h.xp, levelUps: h.levelUps.slice(), won: r.winner === me, match: null, points: h.points, tourney: null };
      tr('hand', 1);
      if (r.winner === me) tr('handWin', 1);
      if (hzHits) tr('hazardHit', hzHits);
      if (s.status === 'matchEnd') {
        const mine = m.solo === code && p.activeMatch;
        if (!mine && !s.options.tourney) {
          const pts = P.WEEK_POINTS.match + (Math.min(...s.totals) === s.totals[me] ? P.WEEK_POINTS.matchWin : 0);
          P.addWeekPoints(p, pts, t); reward.points += pts;
        }
        const mm = mine ? P.settleMatch(p, { totals: s.totals, me, esli: !!s.options.esli, hazard: s.options.hazard ? (r.hazard || (g.hazard && g.hazard.mult) || 1) : 0 }) : null;
        if (mm) { reward.match = mm; reward.xp += mm.xp; reward.levelUps.push(...mm.levelUps); reward.points += mm.points; }
        if (m.solo === code) m.solo = '';
        const iWon = mm ? !!mm.won : Math.min(...s.totals) === s.totals[me];
        tr('match', 1);
        if (iWon) { tr('matchWin', 1); if (s.options.hazard) tr('hazardWin', 1); }
        if (m.soloT === code && s.options.tourney && p.tourney && s.options.tourney === tKey(p.tourney)) {
          reward.tourney = P.tourneyFinish(p, s.totals, t, P.seeded(crypto.randomInt(0, 2 ** 32)));
          if (reward.tourney) reward.points += reward.tourney.points;
          if (reward.tourney && (reward.tourney.advanced || (reward.tourney.finished && reward.tourney.place === 1))) tr('tourneyStage', 1);
        }
        if (m.soloT === code) m.soloT = '';
      }
      const badges = (P.checkBadges(p, t) || []).map((x) => ({ name: x.name, gems: x.gems }));
      save(rec);
      return { reward, missions: done, badges, profile: view(rec) };
    });
  }
  function soloEnd(uid, code, refund) {
    return locked(uid, async () => {
      const rec = await load(uid);
      if (!rec || rec.movedTo) return null;
      const p = rec.prof, m = rec.meta;
      let n = 0;
      if (m.solo === code && p.activeMatch) n = refund ? P.refundMatch(p) : -P.abandonMatch(p);
      if (m.solo === code) m.solo = '';
      if (m.soloT === code) m.soloT = '';
      save(rec);
      return n;
    });
  }

  /* Gerçek parayla çip (Google Play). Telefon satın alma jetonunu gönderir; sunucu Google'a sorar,
     ödendiyse çipi bir kez verir ve jetonu tüketir (aynı paket yeniden alınabilsin). Çip paraya çevrilemez. */
  const acctTag = (uid) => 'u-' + uid;
  // Tüketme (consume) Google'da satın almayı onaylar da. 3 gün içinde onaylanmayan satın alma iade edilir,
  // bu yüzden başarısız tüketme telefon yeniden göndermese de sunucuda arka planda tekrar denenir.
  const RETRY_MS = [60e3, 10 * 60e3, 60 * 60e3, 6 * 3600e3];
  const retrying = new Set();
  function retryConsume(productId, token, n) {
    if (!play || n >= RETRY_MS.length || (n === 0 && retrying.has(token))) return;
    retrying.add(token);
    const t = setTimeout(async () => {
      let done = false;
      try { done = await play.consume(productId, token); } catch (e) { done = false; }
      if (done) retrying.delete(token); else if (n + 1 < RETRY_MS.length) retryConsume(productId, token, n + 1); else retrying.delete(token);
    }, opts.retryMs ? opts.retryMs[n] : RETRY_MS[n]);
    if (t.unref) t.unref();
  }
  function buy(b) {
    if (b && b.platform === 'ios') return buyIos(b);
    const uid = String(b.uid || '');
    return locked(uid, async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const pack = P.CHIP_PACKS.find((x) => x.id === String(b.productId || '')) || P.GEM_PACKS.find((x) => x.id === String(b.productId || ''));
      const token = typeof b.token === 'string' && b.token.length > 10 && b.token.length < 4000 ? b.token : '';
      if (!pack || !token) return fail(400, 'Geçersiz satın alma.');
      if (!play) return fail(503, 'Satın alma şu an açık değil. Biraz sonra tekrar dene.', { profile: view(a.rec) });
      const tk = 'buy:' + sha(token);
      const seen = await store.get(tk);
      if (seen && seen.uid !== uid) return fail(409, 'Bu satın alma başka bir hesapta kullanılmış.', { profile: view(a.rec) });
      let v;
      try { v = await play.get(pack.id, token); }
      catch (e) { return fail(503, 'Google Play şu an yanıt vermiyor. Çipin kaybolmaz, birazdan otomatik yüklenecek.', { retry: true, profile: view(a.rec) }); }
      if (!v) return fail(404, 'Satın alma bulunamadı.', { profile: view(a.rec) });
      if (v.purchaseState === 2) return fail(202, 'Ödeme onay bekliyor. Onaylanınca çipin otomatik yüklenecek.', { pending: true, profile: view(a.rec) });
      if (v.purchaseState !== 0) return fail(402, 'Ödeme tamamlanmadı.', { done: true, profile: view(a.rec) });
      if (v.obfuscatedExternalAccountId && v.obfuscatedExternalAccountId !== acctTag(uid)) return fail(403, 'Bu satın alma başka bir hesaba ait.', { done: true, profile: view(a.rec) });
      let granted = 0, gems = 0;
      if (!seen) {
        if (v.consumptionState === 1) return fail(409, 'Bu satın alma daha önce kullanılmış.', { done: true, profile: view(a.rec) });
        await store.set(tk, { uid, productId: pack.id, orderId: String(v.orderId || ''), at: now() });
        const qty = Math.min(10, Math.max(1, Number(v.quantity) || 1));   // Play'de çoklu adet açılırsa
        const p = a.rec.prof;
        if (pack.gems) { gems = pack.gems * qty; p.gems += gems; }   // Elmas paketi
        else {
          granted = pack.chips * qty;
          p.chips += granted;
          if (p.stats) p.stats.maxChips = Math.max(p.stats.maxChips || 0, p.chips);
        }
        const m = a.rec.meta;
        m.buys = (m.buys || []).concat({ id: pack.id, order: String(v.orderId || ''), at: now(), test: v.purchaseType === 0 }).slice(-50);
        save(a.rec);
        await flush();
      }
      // jetonu tüket: aynı paket yeniden alınabilsin (başarısız olursa telefon sonra yeniden dener, çip ikinci kez verilmez)
      let consumed = v.consumptionState === 1;
      if (!consumed) { try { consumed = await play.consume(pack.id, token); } catch (e) { consumed = false; } }
      if (!consumed) retryConsume(pack.id, token, 0);
      return ok({ profile: view(a.rec), granted, gems, consumed, done: consumed });
    });
  }

  /* Gerçek parayla çip (App Store, iPhone uygulaması). Telefon StoreKit'in imzalı işlem kaydını (JWS) gönderir;
     sunucu imzayı Apple sertifika zinciriyle doğrular, çipi işlem numarası başına bir kez verir.
     Telefon, sunucu "done" deyince işlemi StoreKit'te bitirir (finish). */
  function buyIos(b) {
    const uid = String(b.uid || '');
    return locked(uid, async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const pack = P.CHIP_PACKS.find((x) => x.id === String(b.productId || '')) || P.GEM_PACKS.find((x) => x.id === String(b.productId || ''));
      const jws = typeof b.token === 'string' && b.token.length > 100 && b.token.length < 30000 ? b.token : '';
      if (!pack || !jws) return fail(400, 'Geçersiz satın alma.');
      if (!apple) return fail(503, 'Satın alma şu an açık değil. Biraz sonra tekrar dene.', { profile: view(a.rec) });
      const v = apple.check(jws);
      if (!v || !v.transactionId) return fail(400, 'Satın alma doğrulanamadı.', { done: false, profile: view(a.rec) });
      if (v.productId !== pack.id) return fail(400, 'Satın alma bu ürüne ait değil.', { done: true, profile: view(a.rec) });
      if (v.accountToken && v.accountToken !== accountUuid(uid)) return fail(403, 'Bu satın alma başka bir hesaba ait.', { done: true, profile: view(a.rec) });
      if (v.revoked) return fail(402, 'Bu satın alma iade edilmiş.', { done: true, profile: view(a.rec) });
      const tk = 'buy:ios:' + v.transactionId;
      const seen = await store.get(tk);
      if (seen && seen.uid !== uid) return fail(409, 'Bu satın alma başka bir hesapta kullanılmış.', { done: true, profile: view(a.rec) });
      let granted = 0, gems = 0;
      if (!seen) {
        const qty = Math.min(10, Math.max(1, v.quantity));
        await store.set(tk, { uid, productId: pack.id, orderId: v.transactionId, at: now() });
        const p = a.rec.prof;
        if (pack.gems) { gems = pack.gems * qty; p.gems += gems; }   // Elmas paketi
        else {
          granted = pack.chips * qty;
          p.chips += granted;
          if (p.stats) p.stats.maxChips = Math.max(p.stats.maxChips || 0, p.chips);
        }
        const m = a.rec.meta;
        m.buys = (m.buys || []).concat({ id: pack.id, order: 'ios:' + v.transactionId, at: now(), test: v.environment !== 'Production' }).slice(-50);
        save(a.rec);
        await flush();
      }
      return ok({ profile: view(a.rec), granted, gems, consumed: true, done: true });
    });
  }

  // Hesabı silme (oyunda Ayarlar > Hesabımı sil): kayıt ve Google'a taşınmadan önceki misafir kaydı silinir
  function remove(b) {
    const uid = String(b.uid || '');
    return locked(uid, async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const from = a.rec.meta && a.rec.meta.from;
      for (const id of [uid, from]) {
        if (!id || !UID_RE.test(id)) continue;
        cache.delete(id); dirty.delete(id); ads.delete(id); promoTries.delete(id);
        await store.del(key(id));
      }
      return ok({ deleted: true });
    });
  }

  // Sıralama ve arkadaş listesi için: anahtar doğruysa sunucudaki profili verir
  /* Şikayetler: oyuncu başka bir oyuncuyu ya da mesajını bildirir. Son 500 şikayet "reports" kaydında durur.
     Yönetici (ADMIN_EMAIL ya da CONTACT_EMAIL ile Google'dan giren hesap) oyunun Ayarlar menüsünden görür. */
  const reportTries = new Map();
  let reportLock = Promise.resolve();
  const ADMIN = String(env.ADMIN_EMAIL || env.CONTACT_EMAIL || '').trim().toLowerCase();
  const isAdmin = (prof) => !!ADMIN && prof && prof.provider === 'google' && String(prof.email || '').trim().toLowerCase() === ADMIN;
  const REASONS = { kufur: 'Küfür / hakaret', taciz: 'Taciz / rahatsız etme', hile: 'Hile şüphesi', isim: 'Uygunsuz isim', diger: 'Diğer' };
  function withReports(fn) {
    const run = reportLock.then(async () => { const list = (await store.get('reports')) || []; const r = await fn(list); return r; });
    reportLock = run.catch(() => {});
    return run;
  }
  function report(b) {
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      const t = now(), tries = (reportTries.get(a.rec.uid) || []).filter((x) => t - x < 600000);
      if (tries.length >= 6) return fail(429, 'Çok fazla şikayet gönderdin. Biraz sonra tekrar dene.');
      const fc = String(b.fc || '').slice(0, 9);
      if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(fc) || fc === a.rec.prof.fc) return fail(400, 'Bu oyuncu şikayet edilemiyor.');
      tries.push(t);
      reportTries.set(a.rec.uid, tries);
      const clip = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
      const item = {
        id: crypto.randomBytes(6).toString('hex'), at: t,
        from: { uid: a.rec.uid, name: clip(a.rec.prof.name, 30), fc: a.rec.prof.fc },
        target: { fc, name: clip(b.name, 30) },
        reason: REASONS[b.reason] ? b.reason : 'diger', text: clip(b.text, 160), note: clip(b.note, 200), room: clip(b.room, 12),
      };
      await withReports(async (list) => { list.push(item); while (list.length > 500) list.shift(); await store.set('reports', list); });
      return ok({ ok: true });
    });
  }
  function reports(b) {
    return locked(String(b.uid || ''), async () => {
      const a = await authed(b);
      if (a.err) return a.err;
      if (!isAdmin(a.rec.prof)) return fail(403, 'Bu bölüm yalnızca yönetici içindir.');
      const del = String(b.remove || '');
      const list = await withReports(async (l) => {
        if (del) { const n = l.length; const k = l.filter((x) => x.id !== del); if (k.length !== n) await store.set('reports', k); return k; }
        return l;
      });
      return ok({ reports: list.slice().reverse().map((x) => Object.assign({ reasonText: REASONS[x.reason] || 'Diğer' }, x)) });
    });
  }

  async function peek(uid, k) {
    if (!UID_RE.test(String(uid || '')) || !k) return null;
    try {
      const rec = await load(String(uid));
      return rec && !rec.movedTo && rec.keys.includes(sha(k)) ? rec.prof : null;
    } catch { return null; }
  }

  return {
    open, act, wheel, promo, adStart, adClaim, linkGoogle, linkSocial, remove, peek, flush, soloStart, soloHand, soloEnd, buy, report, reports, acctTag, buyReady: () => !!play, buyIosReady: () => !!apple,
    admin: async (uid, k) => { const p = await peek(uid, k); return isAdmin(p); },
    info: () => ({ storage: store.kind, cached: cache.size, pending: dirty.size, error: lastError }),
  };
}

module.exports = { create, ACTIONS, memoryStore, makeStore };
