/* Telefon arayüzü */
(function () {
  'use strict';
  // Android uygulamasında Capacitor'ın yerel köprüsü (native-bridge) yalnızca nativePromise/addListener verir;
  // registerPlugin @capacitor/core paketinden gelir ve bu oyun paketleyici kullanmadığı için yoktu.
  // Bu yüzden Google Play satın alma (NativePurchases) ve AdMob eklentilerine hiç ulaşılamıyordu:
  // market "Uygulamada" diyordu, reklam hiç açılmıyordu. Aynı işi gören küçük karşılığı burada.
  (function () {
    const cap = window.Capacitor;
    if (!cap || typeof cap.registerPlugin === 'function' || typeof cap.nativePromise !== 'function') return;
    const made = {};
    cap.registerPlugin = (name) => made[name] || (made[name] = new Proxy({}, {
      get(_, m) {
        if (typeof m !== 'string' || m === 'then') return undefined;
        if (m === 'addListener') return (ev, cb) => Promise.resolve(cap.addListener(name, ev, cb));
        return (opts) => cap.nativePromise(name, m, opts || {});
      },
    }));
  })();
  const E = window.Okey, Bot = window.OkeyBot, Room = window.OkeyRoom, P0 = window.OkeyProfile;
  // Profil işlemleri hem telefonda hemen uygulanır hem de sunucuya bildirilir (hesap sunucuda tutulur).
  // Sunucu aynı kuralı kendi saatiyle tekrar uygular; asıl bakiye sunucudakidir.
  const P = Object.assign({}, P0);
  const ALWAYS = new Set(['track', 'handDone', 'addWeekPoints']);
  for (const name of ['claimDaily', 'claimRescue', 'loginCheck', 'checkBadges', 'weekRoll', 'claimWeekly', 'buyItem', 'equip', 'claimMission', 'track', 'handDone',
    'addWeekPoints', 'beginMatch', 'refundMatch', 'abandonMatch', 'settleMatch', 'tourneyAbandon', 'addFriend', 'removeFriend', 'block', 'unblock']) {
    P[name] = (p, ...args) => {
      const r = P0[name](p, ...args);
      if (p && p === prof && (ALWAYS.has(name) || (r && !(Array.isArray(r) && !r.length)))) record(name, args);
      return r;
    };
  }
  const seed32 = () => (Math.random() * 4294967296) >>> 0;
  P.tourneyStart = (p, def, now) => {
    const seed = seed32(), r = P0.tourneyStart(p, def, now, P0.seeded(seed));
    if (r && p === prof) record('tourneyStart', [def && def.id, seed]);
    return r;
  };
  P.tourneyFinish = (p, totals, now) => {
    const seed = seed32(), r = P0.tourneyFinish(p, totals, now, P0.seeded(seed));
    if (r && p === prof) record('tourneyFinish', [totals, seed]);
    return r;
  };
  const $ = (s) => document.querySelector(s);
  const OFFLINE = !!window.OFFLINE_ONLY || location.protocol === 'file:';
  // Android uygulaması (Capacitor): sayfa telefondan açılır, sunucu yayındaki adrestir
  // Düşük grafik (hafif mod): gölgeler, bulanıklık ve sürekli parıltı animasyonları kapanır.
  // Oyuncu Ayarlar'dan seçtiyse onun seçimi geçerli (okey.lowfx 1/0). Seçmediyse otomatik:
  // zayıf telefon (az bellek, 4 çekirdek, eski WebView) hafif modla açılır; güçlü görünen telefonda
  // da oyun kasarsa (aşağıdaki kare ölçer) hafif mod kendiliğinden açılır ve bir sonraki açılışta hatırlanır.
  const IS_ANDROID = /Android/i.test(navigator.userAgent);
  const CHROME_MAJOR = Number((navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || 0);
  const WEAK_DEVICE = (navigator.deviceMemory > 0 && navigator.deviceMemory <= 3)
    || (IS_ANDROID && (navigator.hardwareConcurrency || 8) <= 4)
    || (IS_ANDROID && CHROME_MAJOR > 0 && CHROME_MAJOR < 90);
  // Bu sürümden önce yapılan grafik seçimi sayılmaz (okey.gfxv yoksa): Android'de herkes hafif modla başlar,
  // tam grafik isteyen Ayarlar > Düşük grafik'ten kapatır ve bu seçim artık hatırlanır.
  try { if (localStorage.getItem('okey.gfxv') !== '2') { localStorage.removeItem('okey.lowfx'); localStorage.removeItem('okey.lowfx.auto'); localStorage.setItem('okey.gfxv', '2'); } } catch {}
  const gfxChoice = () => { try { const v = localStorage.getItem('okey.lowfx'); return v === '1' ? true : v === '0' ? false : null; } catch { return null; } };
  const gfxAutoSaved = () => { try { return localStorage.getItem('okey.lowfx.auto') === '1'; } catch { return false; } };
  let lowGfx = (() => { const c = gfxChoice(); return c !== null ? c : (IS_ANDROID || WEAK_DEVICE || gfxAutoSaved()); })();
  document.documentElement.classList.toggle('lite', lowGfx);
  // Android'de arka plan bulanıklığı (backdrop-filter) her karede pahalı: yerine biraz daha koyu zemin
  document.documentElement.classList.toggle('and', IS_ANDROID);
  // Aynı içerik tekrar yazılmaz: rakip hamlesinde ıstaka ve perler yeniden çizilmez
  const setHtml = (el, s) => { if (el && el._h !== s) { el._h = s; el.innerHTML = s; } };
  const setText = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };
  const VARS = {};
  const setVar = (n, v) => { if (VARS[n] === v) return; VARS[n] = v; document.documentElement.style.setProperty(n, v); };
  const NATIVE = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  // iPhone uygulaması (App Store): ödeme App Store ile, reklam izni (ATT) sorulur, promosyon kodu gösterilmez; giriş Apple, Google ya da Facebook ile
  const IOS_APP = NATIVE && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() === 'ios';
  if (IOS_APP) {
    document.documentElement.classList.add('ios-app');
  }
  // Capacitor eklentisi (AdMob, NativePurchases). Köprü (native-bridge.js) yalnızca Capacitor.Plugins altına eklenti
  // vekilleri koyar; Capacitor.registerPlugin ise @capacitor/core yüklenince gelir ve bu sayfa onu yüklemez.
  // Önceden registerPlugin yoksa eklenti hiç bulunamıyor, iPhone'da market "Uygulamada" yazıp kilitli kalıyordu.
  const nativePlugins = {};
  function nativePlugin(name) {
    if (!NATIVE || !window.Capacitor) return null;
    if (nativePlugins[name]) return nativePlugins[name];
    let pl = null;
    if (typeof window.Capacitor.registerPlugin === 'function') { try { pl = window.Capacitor.registerPlugin(name); } catch (e) { pl = null; } }
    if (!pl && window.Capacitor.Plugins) pl = window.Capacitor.Plugins[name] || null;
    if (pl) nativePlugins[name] = pl;
    return pl;
  }
  if (NATIVE && IS_ANDROID) document.documentElement.classList.add('and-app');
  const SERVER = String(window.OKEY_SERVER || (NATIVE ? 'https://okey101-tuqa.onrender.com/' : '')).replace(/\/*$/, '/');
  const API = SERVER.length > 1 ? SERVER : '';
  const SITE = API || location.origin + location.pathname.replace(/[^/]*$/, '');
  const COLS = 16, SLOTS = 32;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };

  let conn = null, snap = null, pendingRender = false, soloWait = '', soloLate = '';
  let prof = null, reward = null, friendInfo = {}, friendsOpen = false, reqs = [], reqsSeen = 0, rmAsk = '';
  let rack = Array(SLOTS).fill(null), rackKey = '', selected = null, fresh = null, wantSlot = null;
  let lastEvent = 0, lastTurn = '', turnEnds = 0, shownResult = '', drag = null, toastTimer = null, audio = null;
  const flash = { text: '', until: 0, timer: 0 }; // oyunda bildirim şeridi
  const bubbles = {};
  let setupMode = 'classic';
  let soundOn = store.get('okey.sound') !== 0;
  const flying = new Set();   // uçuş animasyonu süren hediyeler (n numarası)
  // Tüm ekranlar yatay sahnede çizilir; telefon dik tutulsa bile sahne döner
  document.body.classList.add('playing');
  document.documentElement.classList.add('lock');
  // Destekleyen telefonlarda (Android) ilk dokunuşta tam ekran + yatay kilit; desteklemeyenlerde (iPhone) sahne CSS ile döner
  (function lockLandscape() {
    const so = screen.orientation;
    if (!so || typeof so.lock !== 'function' || !matchMedia('(pointer: coarse)').matches) return;
    const tryLock = () => {
      const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
      const de = document.documentElement;
      const full = standalone || document.fullscreenElement || !de.requestFullscreen
        ? Promise.resolve() : de.requestFullscreen({ navigationUI: 'hide' });
      Promise.resolve(full).then(() => so.lock('landscape')).catch(() => {});
    };
    window.addEventListener('pointerup', tryLock, { once: true, capture: true });
    document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) so.lock('landscape').catch(() => {}); });
  })();

  /* ---------- bağlantılar ---------- */
  function onlineConn(code, token) {
    let es = null, closed = false;
    const open = () => {
      if (es) es.close();
      es = new EventSource(`${API}events?code=${code}&token=${token}`);
      es.onmessage = (m) => update(JSON.parse(m.data));
      es.addEventListener('gone', roomGone);
      es.addEventListener('voice', (m) => { try { if (window.AlazVoice) window.AlazVoice.onVoice(JSON.parse(m.data)); } catch (e) { console.error(e); } });
      es.addEventListener('rtc', (m) => { try { if (window.AlazVoice) window.AlazVoice.onRtc(JSON.parse(m.data)); } catch (e) { console.error(e); } });
      es.onerror = () => { if (!closed) toast('Bağlantı koptu, yeniden bağlanılıyor…'); };
    };
    const wake = () => { if (!document.hidden && !closed) open(); };
    document.addEventListener('visibilitychange', wake);
    open();
    const me = {
      online: true,
      async send(cmd, data) {
        try {
          const r = await fetch(API + 'api/cmd', { method: 'POST', body: JSON.stringify({ code, token, cmd, ...data }) });
          const j = await r.json();
          if (j.gone) roomGone();
          return j;
        } catch { return { ok: false, error: 'İnternet bağlantını kontrol et.' }; }
      },
      close() { closed = true; document.removeEventListener('visibilitychange', wake); es.close(); if (window.AlazVoice) window.AlazVoice.detach(); },
    };
    // sesli sohbet düğmesi oyun üst çubuğunda (masada en az iki insan oyuncu varken görünür)
    const voice = () => {
      if (!window.AlazVoice || closed) return;
      window.AlazVoice.attach({ key: 'okey:' + code, send: (c, d) => me.send(c, d), host: $('#game .hbtns'), before: $('#soundBtn2'),
        hide: () => !!(snap && (snap.solo || (snap.options && snap.options.voice === false))),
        seatEl: (abs) => (snap && abs === snap.me ? $('#roundInfo') : document.querySelector(`#game .player[data-seat="${abs}"]`)) });
      window.AlazVoice.ensure($('#lobby .lrow'), $('#lobbyLeave'), 'lobby-vc');
    };
    if (window.AlazVoice) voice(); else setTimeout(voice, 0);
    return me;
  }

  function localConn(name, saved, sel, extra) {
    extra = extra || {};
    const room = new Room({
      code: '',
      options: saved ? saved.options : Object.assign({ turnTime: 0, rounds: 5, yardimli: homeMode(), bot: botLevel(), hazard: setupMode === 'hazard', stake: (sel && sel.amt) || 0, table: sel ? sel.t : -1 }, extra.options || {}),
      botNames: extra.botNames,
      autoNext: 0,
      onChange: (r) => {
        const s = r.snapshot(0);
        if (r.game)
          store.set('okey.local', {
            options: r.options, game: r.game, round: r.round, totals: r.totals, history: r.history,
            seats: r.seats, host: r.host, firstStarter: r.firstStarter, chatLog: r.chatLog, chatSeq: r.chatSeq,
          });
        setTimeout(() => { if (conn === self) update(JSON.parse(JSON.stringify(s))); });
      },
    });
    const self = {
      online: false,
      async send(cmd, data) {
        if (cmd === 'action') return room.act(0, data.action);
        if (cmd === 'next') return room.next(0);
        if (cmd === 'start') return room.start(0);
        if (cmd === 'react') { room.react(0, data.emoji); return { ok: true }; }
        if (cmd === 'chat') { room.chat(0, data.text, data.channel); return { ok: true }; }
        if (cmd === 'gift') return room.gift(0, data.to, data.id);
        if (cmd === 'autoAdd') return room.autoAdd(0);
        if (cmd === 'leave') { room.destroy(); store.del('okey.local'); }
        return { ok: true };
      },
      close() { room.destroy(); },
    };
    conn = self;
    if (saved) {
      Object.assign(room, saved);
      room.options = room.sanitize(room.options || {});
      room.changed();
    } else {
      room.join(name, '', Object.assign({ level: prof ? myLevel() : 1, fc: prof ? prof.fc : '', pic: myPic() }, myLook()));
      room.start(0);
    }
    return self;
  }

  async function post(url, body) {
    try {
      const r = await fetch(/^https?:/.test(url) ? url : API + url, { method: 'POST', body: JSON.stringify(body) });
      return await r.json();
    } catch { return { error: 'Sunucuya ulaşılamadı. Biraz sonra tekrar dene.', retry: true }; }
  }

  /* ---------- sunucudaki hesap ----------
     okey.key: { uid, key } sunucunun verdiği gizli anahtar; okey.q: henüz sunucuya iletilmemiş işlemler */
  let actQ = (Array.isArray(store.get('okey.q')) && store.get('okey.q')) || [];
  const acct = { busy: false, timer: 0, fails: 0, ready: false };
  const acctKey = () => { const k = store.get('okey.key'); return k && prof && k.uid === prof.uid ? k.key : ''; };
  function record(f, a) {
    if (OFFLINE) return;
    actQ.push({ f, a: JSON.parse(JSON.stringify(a)) });
    if (actQ.length > 400) actQ = actQ.slice(-400);
    store.set('okey.q', actQ);
    scheduleSync(400);
  }
  function scheduleSync(ms) { clearTimeout(acct.timer); acct.timer = setTimeout(syncNow, ms); }
  // Sunucudaki profili al; yalnızca telefona ait birkaç alan korunur
  let backedUp = false;
  function adopt(sp) {
    const np = P0.normalize(sp);
    if (!np || !prof || np.uid !== prof.uid) return;
    // oturumda sunucudan ilk kez gelen hâlden önce telefondaki son hâlin yedeği
    if (!backedUp) { backedUp = true; try { store.set('okey.profile.bak', Object.assign({ bakAt: Date.now() }, prof)); } catch {} }
    np.lastHandKey = prof.lastHandKey; np.weekRank = prof.weekRank; np.sound = prof.sound;
    prof = np;
    store.set('okey.profile', prof);
    renderMenu();
  }
  function acctFail(r) {
    if (r.missing || r.badKey) {
      // sunucuda kayıt yok (ilk giriş ya da sunucu kaydı silinmiş): telefondaki ilerlemeyle yeniden aç
      store.del('okey.key');
      if (!r.badKey) { scheduleSync(200); return; }
    }
    if (r.movedTo) { toast(r.error); return; }
    acct.fails++;
    scheduleSync(Math.min(60000, 2000 * 2 ** Math.min(5, acct.fails)));
  }
  async function syncNow() {
    if (OFFLINE || !prof || acct.busy) return;
    acct.busy = true;
    try {
      const uid = prof.uid;
      let key = acctKey();
      if (!key) {
        const r = await post('api/account', { uid, local: prof });
        if (!prof || prof.uid !== uid) return;
        if (!r.key) {
          if (r.profile) { acct.ready = true; adopt(r.profile); }
          else acctFail(r);
          return;
        }
        store.set('okey.key', { uid, key: r.key });
        actQ = []; store.set('okey.q', actQ);   // telefondaki son hâl zaten hesaba taşındı
        acct.ready = true; acct.fails = 0;
        adopt(r.profile);
        return;
      }
      const batch = actQ.slice(0, 50);
      const r = await post(batch.length ? 'api/act' : 'api/account', { uid, key, acts: batch });
      if (!prof || prof.uid !== uid) return;
      if (!r.profile) { acctFail(r); return; }
      if (!batch.length) setAdmin(!!r.admin);
      if (r.key) store.set('okey.key', { uid, key: r.key });
      acct.ready = true; acct.fails = 0;
      actQ = actQ.slice(batch.length);
      store.set('okey.q', actQ);
      if (actQ.length) scheduleSync(50); else adopt(r.profile);
    } finally {
      acct.busy = false;
      if (acct.ready && !acct.recovered && NATIVE) { acct.recovered = true; setTimeout(recoverPurchases, 2500); }
    }
  }
  // Sunucuda yapılması gereken işlemden (çark, kod, reklam) önce bekleyen işlemler gönderilir
  async function flushQueue() {
    for (let i = 0; i < 8; i++) {
      while (acct.busy) await new Promise((res) => setTimeout(res, 120));
      if (!prof) return false;
      if (acctKey() && !actQ.length) return true;
      await syncNow();
      if (acct.fails && !acctKey()) return false;
      if (acct.fails > 1) return false;
    }
    return !!acctKey() && !actQ.length;
  }
  async function serverCall(url, extra) {
    if (!(await flushQueue())) return { error: 'Sunucuya ulaşılamadı. Biraz sonra tekrar dene.' };
    const r = await post(url, Object.assign({ uid: prof.uid, key: acctKey() }, extra || {}));
    if (r.profile && !actQ.length) adopt(r.profile);
    return r;
  }

  async function send(cmd, data) {
    if (!conn) return;
    const res = await conn.send(cmd, data);
    if (res && res.ok === false && res.error) { toast(res.error); wantSlot = null; }
    return res;
  }
  // Geri topla: elin ilk indirişinden önceki ıstaka düzeni
  let rackBeforeLay = null;
  const act = (action) => {
    if (action && ['open', 'lay', 'add'].includes(action.type) && snap && snap.game && !snap.game.canUndo) rackBeforeLay = rack.slice();
    if (action && action.type === 'undo') wantUndoRack = rackBeforeLay;
    return send('action', { action });
  };
  let wantUndoRack = null;

  /* ---------- ekranlar ---------- */
  function show(id) {
    if (typeof gameMenu === 'function' && $('#gamePop') && !$('#gamePop').hidden) gameMenu(false);
    for (const s of ['login', 'menu', 'setup', 'lobby', 'game']) $('#' + s).hidden = s !== id;
    if (id === 'menu') { renderMenu(); setTimeout(() => { const got = loginStreak(); setTimeout(weeklyCheck, got ? 4200 : 0); }, 900); }
    if (id === 'setup') renderSetup();
    if (id === 'login') initGoogle();
    document.body.dataset.screen = id;
    setTimeout(() => fitAllSoon(), 80);
    const pg = $('#' + id);
    if (pg) { pg.classList.remove('enter'); void pg.offsetWidth; pg.classList.add('enter'); }
    window.scrollTo(0, 0);
    layout();
  }

  function goHome() {
    if (conn) conn.close();
    conn = null; snap = null; rackKey = ''; lastEvent = 0; shownResult = ''; selected = null; chatSeen = 0; chatLast = 0; chatPrimed = false; closeChat();
    store.del('okey.session');
    closeSheet();
    show(prof ? 'menu' : 'login');
  }

  function viewport() {
    // iOS'ta visualViewport bazen alt çubuk payını eksik veriyor; en büyük ölçüyü al (sahne tüm ekranı kaplasın)
    const v = window.visualViewport, de = document.documentElement;
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '');
    let w = Math.max(window.innerWidth, de.clientWidth, v ? v.width : 0);
    let h = Math.max(window.innerHeight, de.clientHeight, v && !typing ? v.height : 0);
    const full = iosGap(w, h);
    if (full) h = full;
    return [Math.round(w), Math.round(h)];
  }

  // iPhone ana ekran uygulaması: iOS sayfanın ölçüsünü ekranın altından kısa veriyor, altta boş şerit kalıyordu.
  // Sayfa (belge) ekran boyuna uzatılır ve sahne belgenin içinde (sabit değil) durur; böylece şeride de çizilir.
  // Dönen değer: ekranın tam yüksekliği (şerit varsa), yoksa 0.
  function iosGap(w, h) {
    const d = document.documentElement;
    if (!d.classList.contains('ios') || !navigator.standalone || !screen.width || !screen.height) return 0;
    const L = Math.max(screen.width, screen.height), S = Math.min(screen.width, screen.height);
    const o = h >= w ? 'p' : 'l', full = o === 'p' ? L : S;
    // bir kez şerit görüldüyse aynı yönde kalır (belge uzayınca iOS ölçüyü değiştirirse gidip gelmesin)
    const gap = full - h <= 140 && (full - h >= 20 || (d.classList.contains('iosgap') && d.dataset.gapO === o && full - h >= 0));
    if (gap) d.dataset.gapO = o;
    d.classList.toggle('iosgap', gap);
    if (!gap) { d.style.removeProperty('--scrH'); return 0; }
    d.style.setProperty('--scrH', full + 'px');
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
    return full;
  }
  window.addEventListener('scroll', () => { if (document.documentElement.classList.contains('iosgap') && (window.scrollY || window.scrollX)) window.scrollTo(0, 0); }, { passive: true });

  // Istaka boyutu: yükseklik sınırı (--tw0) ile footer'ın gerçek boş genişliğinden hesaplanır.
  // Genişlik, ıstakanın kendi boyuna bağlı değil: "Seri diz" gibi yeniden çizimlerde küçülmez.
  function fit() {
    const g = $('#game');
    if (g.hidden) return;
    const root = document.documentElement.style;
    let tw = parseFloat(root.getPropertyValue('--tw0')) || 36;
    const ft = document.querySelector('footer'), rw = $('#rackWrap'), rk = $('#rack');
    if (ft && rw && rk && ft.clientWidth > 0) {
      const fcs = getComputedStyle(ft), rcs = getComputedStyle(rk);
      const gap = parseFloat(fcs.columnGap) || 0;
      const kids = [...ft.children].filter((c) => c !== rw && c.offsetParent !== null);
      const others = kids.reduce((sum, c) => sum + c.getBoundingClientRect().width, 0);
      const avail = ft.clientWidth - (parseFloat(fcs.paddingLeft) || 0) - (parseFloat(fcs.paddingRight) || 0) - others - gap * kids.length;
      const extra = (parseFloat(rcs.paddingLeft) || 0) + (parseFloat(rcs.paddingRight) || 0) + (parseFloat(rcs.borderLeftWidth) || 0) + (parseFloat(rcs.borderRightWidth) || 0)
        + (parseFloat(rcs.columnGap) || 0) * (COLS - 1);
      tw = Math.min(tw, Math.max(16, Math.floor((avail - extra - 2) / COLS)));
    }
    setVar('--tw', tw + 'px');
    setVar('--rt', tw + 'px');
    // Oyun ekranı hâlâ taşıyorsa taşları küçült (kaydırma gerekmesin)
    for (let i = 0; i < 20 && tw > 18 && (g.scrollHeight > g.clientHeight + 1 || g.scrollWidth > g.clientWidth + 1); i++) {
      tw = Math.max(18, tw - 2);
      setVar('--tw', tw + 'px');
      setVar('--rt', tw + 'px');
    }
    // Masaya açılan perlerin hepsi görünsün: bir bölüm taşarsa per taşlarını ölçekle küçült
    // Perler ve ekran ölçüsü değişmediyse bu ölçüm tekrarlanmaz (zayıf telefonda her hamlede ağır ölçüm yapılmasın)
    const mkKey = ($('#melds')._h || '') + '|' + VARS['--tw'] + '|' + VARS['--W'] + '|' + VARS['--H'];
    if (mkKey === fit.mkKey) return;
    fit.mkKey = mkKey;
    let mk = 1;
    root.setProperty('--mk', mk);
    const lists = [...document.querySelectorAll('.zlist')];
    const over = () => lists.some((z) => z.scrollHeight > z.clientHeight + 1);
    for (let i = 0; i < 9 && mk > 0.55 && over(); i++) {
      mk = Math.round((mk - 0.06) * 100) / 100;
      root.setProperty('--mk', mk);
    }
  }

  let lastVh = 0, STAGE_Z = 1;
  // Aynı karede gelen birçok yeniden çizim tek bir ölçümde toplanır (her çizimde ağır ölçüm yapılmaz)
  let fitQueued = false;
  function scheduleFit() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; fit(); });
  }
  let layoutQueued = false;
  function scheduleLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(() => { layoutQueued = false; layout(); });
  }
  function layout() {
    const [vw, vh] = viewport();
    // Klavye açılınca sahneyi küçültme: yazı alanı görünür kalsın, sayfa kendi içinde kayar
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '');
    if (typing && lastVh && vh < lastVh * 0.8 && vw === layout.vw) return;
    lastVh = vh; layout.vw = vw;
    const rot = vh > vw;
    const PW = rot ? vh : vw, PH = rot ? vw : vh;
    // Otomatik ölçek: sahne her telefonda aynı oranda çizilir. Kısa ekranlarda (360px altı) sahne
    // 360px yüksekliğe göre kurulup küçültülür, büyük ekranlarda (tablet) 440px'e göre kurulup büyütülür.
    // Böylece taşlar ve yazılar sıkışmaz, birbirine girmez.
    let Z = PH < 360 ? PH / 360 : PH > 440 ? PH / 440 : 1;
    Z = Math.min(Z, PW / 680, 1.7);
    Z = Math.max(0.6, Math.round(Z * 1000) / 1000);
    STAGE_Z = Z;
    const W = Math.round(PW / Z), H = Math.round(PH / Z);
    document.body.classList.toggle('rot', rot);
    const root = document.documentElement.style;
    setVar('--W', W + 'px');
    setVar('--H', H + 'px');
    setVar('--Hp', PH + 'px');
    setVar('--Z', Z);
    // Çentik payları için kenarlardan yer bırak
    const notch = rot ? (vh > 700 ? 80 : 0) : (vw > 700 && vh < 500 ? 90 : 0);
    document.body.classList.toggle('compact', H < 430);
    document.body.classList.toggle('tiny', H < 340);
    // Yüksekliğe göre üst sınır: ıstaka ekranın yaklaşık %36'sını kaplar. Genişlik fit() içinde ölçülür.
    const tw0 = Math.floor(Math.max(18, Math.min((H * 0.36 - 30) / 2.72, 46)));
    setVar('--tw0', tw0 + 'px');
    setVar('--tw', tw0 + 'px');
    setVar('--rt', tw0 + 'px');
    window.scrollTo(0, 0);
    fit();
  }

  /* ---------- yeni durum ---------- */
  function update(s) {
    const pg = snap && snap.game, pre = rackRects();
    snap = s;
    syncChat(s.chat || []);
    if (economy(s)) return;
    if (s.status === 'lobby') { renderLobby(); if ($('#lobby').hidden) show('lobby'); return; }
    if ($('#game').hidden) show('game');
    const g = s.game;
    const key = `${s.code}:${s.round}:${g.me}`;
    if (key !== rackKey) newRack(key);
    syncRack();
    turnEnds = s.timeLeft ? Date.now() + s.timeLeft : 0;

    const newGifts = [], opens = [], discSeats = [];
    const live = (ev, ms) => !ev.at || Date.now() - ev.at < ms;
    for (const ev of s.events) {
      if (ev.n <= lastEvent) continue;
      if (ev.act === 'open' && live(ev, 5000) && !calmFx()) { opens.push(ev); lastEvent = ev.n; continue; }
      if (ev.kind === 'discard' && live(ev, 4000)) discSeats.push(ev.seat);
      if (ev.kind === 'react') {
        bubbles[ev.seat] = { text: ev.text, emoji: true, until: Date.now() + 2500 };
        setTimeout(() => snap && snap.game && renderPlayers(), 2600);
      } else if (ev.kind === 'penalty' || ev.kind === 'big') toast(ev.text);
      else if (ev.kind === 'hazard') { if (!ev.at || Date.now() - ev.at < 5000) hazardFx(ev); }
      else if (ev.kind === 'discard') { if (!ev.at || Date.now() - ev.at < 4000) clack(); }
      else if (ev.kind === 'gift') {
        if (!ev.at || Date.now() - ev.at < 4000) {
          flying.add(ev.n); newGifts.push(ev);
          if (ev.to === g.me && ev.seat !== g.me) {
            const gf = P.GIFTS.find((x) => x.id === ev.gift);
            toast(`${snap.seats[ev.seat] ? snap.seats[ev.seat].name : 'Biri'} sana ${gf ? gf.name.toLowerCase() : 'hediye'} gönderdi ${gf ? gf.icon : ''}`);
          }
        }
      }
      lastEvent = ev.n;
    }
    const turnKey = `${s.round}:${g.turnNo}`;
    if (turnKey !== lastTurn && g.turn === g.me && g.phase === 'playing') {
      turnSound();
      const rr = $('#rack');
      if (rr) { rr.classList.remove('myturn'); void rr.offsetWidth; rr.classList.add('myturn'); setTimeout(() => rr.classList.remove('myturn'), 1400); }
    }
    lastTurn = turnKey;

    if (drag) pendingRender = true;
    else { try { renderGame(); } catch (err) { console.error('render', err); } }
    if (dealPending && !drag) startDeal();
    if (!drag) { try { afterFx(pg, pre, s, opens, discSeats); } catch (err) { console.error('fx', err); } }
    else { seedMelds(g); opens.forEach((ev) => toast(ev.text)); }
    if (s.status === 'playing') prevTotals = s.totals.slice();
    for (const ev of newGifts) setTimeout(() => { try { flyGift(ev); } catch (err) { flying.delete(ev.n); console.error('gift', err); } }, 30);

    const rk = `${s.code}:${s.round}:${s.status}`;
    if (s.status === 'playing') { reward = null; if (shownResult) { shownResult = ''; closeSheet(); } }
    else if (shownResult !== rk && s.solo && !(s.reward && s.reward.key === `${s.round}|${s.history.length}`) && soloLate !== rk) {
      // sunucu el sonucunu hesaba yazarken kısa bir bekleme; gelmezse sonuç ödülsüz gösterilir
      if (soloWait !== rk) { soloWait = rk; setTimeout(() => { soloLate = rk; if (snap && snap.solo && `${snap.code}:${snap.round}:${snap.status}` === rk) update(snap); }, 6000); }
    }
    else if (shownResult !== rk) {
      shownResult = rk; settleRound();
      const fin = s.status === 'matchEnd';
      if (fin) { try { celebrate(s); } catch (err) { console.error('fx', err); } }
      else { try { roundEndFx(s); } catch (err) { console.error('fx', err); } }
      setTimeout(showResult, fin ? 4300 : 600);
    }
  }

  /* ---------- dağıtım efekti: taşlar desteden ıstakalara uçar ---------- */
  let dealPending = false, dealAnims = [], dealTimers = [];
  function stopDeal() {
    dealAnims.forEach((a) => { try { a.cancel(); } catch {} });
    dealTimers.forEach(clearTimeout);
    dealAnims = []; dealTimers = [];
    document.querySelectorAll('.dealfly').forEach((x) => x.remove());
    const r = $('#rack'); if (r) r.classList.remove('dealing');
  }
  function startDeal() {
    dealPending = false;
    stopDeal();
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rk = $('#rack');
    if (calm || !rk || !rk.animate) return;
    rk.classList.add('dealing');
    // yerleşim (ölçek, döndürme) otursun diye bir kare bekle
    dealTimers.push(setTimeout(() => requestAnimationFrame(dealFx), 60));
  }
  function dealFx() {
    const rk = $('#rack'), deck = $('#deck'), stage = $('#stage');
    const tiles = [...document.querySelectorAll('#rack .tile')];
    if (!rk || !deck || !stage || !tiles.length || $('#game').hidden) { stopDeal(); return; }
    const z = STAGE_Z || 1, rot = document.body.classList.contains('rot');
    const rd = deck.getBoundingClientRect();
    if (!rd.width) { stopDeal(); return; }
    const [dx, dy] = toLocal(rd.left + rd.width / 2, rd.top + rd.height / 2);
    const step = lowGfx ? 24 : 40, dur = lowGfx ? 320 : 480, lead = 80;
    const ease = 'cubic-bezier(.2,.75,.25,1)';
    const fly = (cls, w, x, y, delay, d, endScale, fade, tilt) => {
      const el = document.createElement('span');
      el.className = `tile back dealfly ${cls}`;
      el.style.setProperty('--tw', w.toFixed(2) + 'px');
      stage.appendChild(el);
      const h = w * 1.36, sx = dx - w / 2, sy = dy - h / 2, ex = x - w / 2, ey = y - h / 2;
      const a = el.animate([
        { transform: `translate(${sx}px,${sy}px) rotate(${tilt}deg) scale(.55)`, opacity: 0 },
        { transform: `translate(${sx + (ex - sx) * 0.12}px,${sy + (ey - sy) * 0.12 - 10}px) rotate(${tilt * 0.6}deg) scale(.9)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${ex}px,${ey}px) rotate(0deg) scale(${endScale})`, opacity: fade ? 0 : 1 },
      ], { duration: d, delay, easing: ease, fill: 'both' });
      a.onfinish = () => el.remove();
      dealAnims.push(a);
    };
    const w0 = (rot ? tiles[0].getBoundingClientRect().height : tiles[0].getBoundingClientRect().width) / z;
    // rakiplere de taş gider (yalnız tam grafikte)
    if (!lowGfx) {
      const opps = [...document.querySelectorAll('.player .minirack')];
      opps.forEach((m, k) => {
        const r = m.getBoundingClientRect();
        if (!r.width) return;
        const [x, y] = toLocal(r.left + r.width / 2, r.top + r.height / 2);
        for (let j = 0; j < 5; j++) fly('opp', w0 * 0.62, x, y, lead + (j * 4 + k + 1) * step * 1.1, dur * 0.85, 0.45, true, k % 2 ? 10 : -10);
      });
    }
    tiles.forEach((t, i) => {
      const r = t.getBoundingClientRect();
      const [x, y] = toLocal(r.left + r.width / 2, r.top + r.height / 2);
      const w = (rot ? r.height : r.width) / z;
      const delay = lead + i * step;
      fly('mine', w, x, y, delay, dur, 1, false, i % 2 ? -9 : 9);
      // taş yerine oturunca yüzü dönerek açılır
      dealAnims.push(t.animate([
        { opacity: 0, transform: 'scaleX(.08)' },
        { opacity: 1, transform: 'scaleX(1.06)', offset: 0.7 },
        { opacity: 1, transform: 'none' },
      ], { duration: 200, delay: delay + dur - 30, easing: 'ease-out', fill: 'backwards' }));
      if (i % 4 === 0) dealTimers.push(setTimeout(clack, delay + dur - 40));
    });
    rk.classList.remove('dealing');
    deck.classList.add('dealing');
    const total = lead + tiles.length * step + dur + 200;
    dealTimers.push(setTimeout(() => { deck.classList.remove('dealing'); dealAnims = []; }, total));
    // elimdeki okeyler dağıtım bitince parlar
    tiles.filter((t) => t.classList.contains('wild')).forEach((t, i) => sparkle(t, total + i * 250));
  }

  /* ---------- oyun hissi: açma, çekme, atma, okey parıltısı, süre uyarısı ---------- */
  const calmFx = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function buzz(p) { if (navigator.vibrate) try { navigator.vibrate(p); } catch {} }
  // Tek ton, yumuşak zarfla
  function tone(fr, at, len, vol, type = 'sine', to = 0) {
    if (!audio || !soundOn) return;
    try {
      const t = audio.currentTime + at, o = audio.createOscillator(), gn = audio.createGain();
      o.type = type; o.frequency.setValueAtTime(fr, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(gn).connect(audio.destination); o.start(t); o.stop(t + len + 0.03);
    } catch {}
  }
  // Sıra sana geldi: iki notalı yumuşak çağrı
  function turnSound() { buzz(50); tone(659, 0, 0.22, 0.07, 'triangle'); tone(988, 0.11, 0.34, 0.07, 'triangle'); }
  // Süre azalıyor: saat tiki, son saniyelerde daha sert
  function tickSound(hard) { tone(hard ? 1180 : 880, 0, hard ? 0.09 : 0.05, hard ? 0.08 : 0.04, 'square'); }
  function openTune(big) {
    [523, 659, 784].concat(big ? [1047] : []).forEach((f, i) => tone(f, i * 0.09, 0.36, 0.06, 'triangle'));
    if (big) tone(1568, 0.42, 0.6, 0.035);
  }
  function sparkleSound() { [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, i * 0.055, 0.28, 0.03)); }
  function drawSound() { tone(520, 0, 0.06, 0.05, 'triangle', 330); }

  const ZONE_OF_K = ['zM', 'zR', 'zT', 'zL'], PILE_OF_K = ['#dMe', '#dRight', '#dTop', '#dLeft'];
  const relK = (seat) => (seat - snap.game.me + 4) % 4;
  const centerOf = (el) => { const r = el.getBoundingClientRect(); return r.width ? toLocal(r.left + r.width / 2, r.top + r.height / 2) : null; };
  const widthOf = (el) => { const r = el.getBoundingClientRect(); return (document.body.classList.contains('rot') ? r.height : r.width) / (STAGE_Z || 1); };

  let meldSeen = new Map(), fxRound = '', prevTotals = null;
  function seedMelds(g) { meldSeen = new Map(g.melds.map((m) => [m.id, m.tiles.map((x) => x.id)])); }
  // Çizimden önce ıstakadaki taşların ekran yerleri (atılan taş oradan kayar)
  function rackRects() {
    const out = new Map();
    if (!snap || !snap.game || $('#game').hidden) return out;
    document.querySelectorAll('#rack .tile[data-id]').forEach((t) => {
      const c = centerOf(t); if (c) out.set(Number(t.dataset.id), { c, w: widthOf(t) });
    });
    return out;
  }

  // Taşı bir noktadan hedef taşın yerine uçurur; hedef taş yerine oturunca belirir
  function flyTo(src, target, { back = false, dur = 320, flip = false } = {}) {
    const stage = $('#stage'), to = centerOf(target);
    if (!stage || !to || !src || !target.animate) return 0;
    const w = widthOf(target), h = w * 1.36;
    const el = back ? document.createElement('span') : target.cloneNode(true);
    el.className = back ? 'tile back dealfly' : `${target.className} dealfly`;
    el.removeAttribute('data-drag'); el.removeAttribute('data-id');
    el.style.setProperty('--tw', w.toFixed(2) + 'px');
    el.style.width = w + 'px'; el.style.height = h + 'px';
    stage.appendChild(el);
    const [sx, sy] = src.c, sc = src.w ? Math.max(0.4, Math.min(1.6, src.w / w)) : 0.6;
    const a = el.animate([
      { transform: `translate(${sx - w / 2}px,${sy - h / 2}px) scale(${sc})`, opacity: 0.4 },
      { transform: `translate(${(sx + to[0]) / 2 - w / 2}px,${Math.min(sy, to[1]) - h / 2 - 18}px) scale(1.12)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${to[0] - w / 2}px,${to[1] - h / 2}px) scale(1)`, opacity: 1 },
    ], { duration: dur, easing: 'cubic-bezier(.25,.7,.3,1)', fill: 'both' });
    a.onfinish = () => el.remove();
    a.oncancel = () => el.remove();
    target.animate(flip
      ? [{ opacity: 0, transform: 'scaleX(.08)' }, { opacity: 1, transform: 'scaleX(1.06)', offset: 0.7 }, { opacity: 1, transform: 'none' }]
      : [{ opacity: 0 }, { opacity: 1 }], { duration: flip ? 200 : 60, delay: dur - 30, fill: 'backwards' });
    return dur;
  }

  // Okey taşının etrafında yıldızlar patlar
  function sparkle(target, delay = 0) {
    const stage = $('#stage'), c = target && centerOf(target);
    if (!stage || !c) return;
    setTimeout(() => {
      if (!target.isConnected) return;
      target.classList.add('okeyshine');
      setTimeout(() => target.classList.remove('okeyshine'), 1600);
      sparkleSound();
      const n = lowGfx ? 5 : 10, w = widthOf(target);
      for (let i = 0; i < n; i++) {
        const s = document.createElement('span');
        s.className = 'spark'; s.textContent = '✦';
        stage.appendChild(s);
        const an = (i / n) * Math.PI * 2 + Math.random() * 0.4, r = w * (0.9 + Math.random() * 0.7);
        const a = s.animate([
          { transform: `translate(${c[0]}px,${c[1]}px) translate(-50%,-50%) scale(.2)`, opacity: 0 },
          { transform: `translate(${c[0] + Math.cos(an) * r * 0.6}px,${c[1] + Math.sin(an) * r * 0.6}px) translate(-50%,-50%) scale(1.1)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${c[0] + Math.cos(an) * r}px,${c[1] + Math.sin(an) * r}px) translate(-50%,-50%) scale(.3) rotate(90deg)`, opacity: 0 },
        ], { duration: 800 + Math.random() * 300, easing: 'ease-out', fill: 'both' });
        a.onfinish = () => s.remove();
      }
    }, delay);
  }

  // Yere açma: o oyuncunun alanında altın bir pano, puan sayarak yükselir
  function openFx(ev) {
    const g = snap.game, stage = $('#stage');
    const zone = document.querySelector(`#melds .zone.${ZONE_OF_K[relK(ev.seat)]}`);
    const c = (zone && centerOf(zone)) || centerOf($('#melds'));
    if (!stage || !c) return;
    const mine = ev.seat === g.me, pairs = ev.how === 'pairs', v = Number(ev.value) || 0;
    const tier = pairs ? (v >= 7 ? 3 : v >= 6 ? 2 : 1) : (v >= 150 ? 3 : v >= 125 ? 2 : 1);
    const word = tier === 3 ? 'Efsane açılış!' : tier === 2 ? 'Harika açılış!' : 'Yere açtı!';
    const who = snap.seats[ev.seat] ? snap.seats[ev.seat].name : '';
    document.querySelectorAll('.openfx').forEach((x) => x.remove());
    const el = document.createElement('div');
    el.className = `openfx t${tier}${mine ? ' mine' : ''}`;
    el.style.left = c[0] + 'px'; el.style.top = c[1] + 'px';
    el.innerHTML = `<small>${esc(mine ? 'Sen' : who)}</small><b>${word}</b><span class="ofv"><em>0</em>${pairs ? ' çift' : ' puan'}</span>`;
    stage.appendChild(el);
    const num = el.querySelector('em');
    const t0 = performance.now(), ms = pairs ? 500 : 900;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      num.textContent = String(Math.round(v * (1 - Math.pow(1 - k, 3))));
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(() => el.classList.add('out'), 2300);
    setTimeout(() => el.remove(), 2800);
    openTune(tier >= 2 || mine);
    if (mine) buzz([30, 40, 70]);
    if (!lowGfx) burstAt(c, tier === 3 ? 26 : 16);
  }
  // Küçük altın parçacık patlaması (DOM ile, kısa ömürlü)
  function burstAt(c, n) {
    const stage = $('#stage');
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      s.className = 'goldbit';
      s.style.background = ['#ffd36b', '#fff2b8', '#f0a63c', '#ffffff'][i % 4];
      stage.appendChild(s);
      const an = Math.random() * Math.PI * 2, r = 40 + Math.random() * 90;
      const a = s.animate([
        { transform: `translate(${c[0]}px,${c[1]}px) scale(1)`, opacity: 1 },
        { transform: `translate(${c[0] + Math.cos(an) * r}px,${c[1] + Math.sin(an) * r + 30}px) scale(.4) rotate(${(Math.random() * 360) | 0}deg)`, opacity: 0 },
      ], { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'both' });
      a.onfinish = () => s.remove();
    }
  }

  // Durumdaki değişikliklere göre efektler (çizimden sonra çağrılır)
  function afterFx(pg, pre, s, opens, discSeats) {
    const g = s.game, rk = `${s.code}:${s.round}:${g.me}`;
    if (!pg || rk !== fxRound || dealPending || $('#game').hidden) { fxRound = rk; seedMelds(g); opens.forEach((ev) => toast(ev.text)); return; }
    if (calmFx()) { seedMelds(g); opens.forEach((ev) => toast(ev.text)); return; }
    // yere inen ve işlenen taşlar
    const seen = meldSeen;
    seedMelds(g);
    const openSeats = new Set(opens.map((e) => e.seat));
    for (const m of g.melds) {
      const old = seen.get(m.id);
      const el = document.querySelector(`#melds .meld[data-meld="${m.id}"]`);
      if (!el || (old && old.length >= m.tiles.length)) continue;
      const kids = [...el.children].filter((_, i) => m.tiles[i] && (!old || !old.includes(m.tiles[i].id)));
      const big = openSeats.has(m.owner);
      kids.forEach((t, i) => t.animate([
        { transform: 'translateY(-22px) scale(1.25)', opacity: 0 },
        { transform: 'translateY(3px) scale(.95)', opacity: 1, offset: 0.6 },
        { transform: 'none', opacity: 1 },
      ], { duration: 420, delay: (big ? 90 : 0) + i * (big ? 45 : 70), easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }));
      el.classList.remove('meldglow', 'meldglow2'); void el.offsetWidth;
      el.classList.add(big ? 'meldglow' : 'meldglow2');
      setTimeout(() => el.classList.remove('meldglow', 'meldglow2'), 1500);
      if (!big && old && m.owner !== g.me && kids.length) chime();
    }
    opens.forEach((ev) => openFx(ev));
    // benim çektiğim taş: desteden ya da yandan ıstakama uçar
    if (pg.hand && g.hand.length === pg.hand.length + 1) {
      const id = g.hand.find((x) => !pg.hand.includes(x));
      const t = id !== undefined && document.querySelector(`#rack .tile[data-id="${id}"]`);
      if (t) {
        const fromDeck = g.deckCount < pg.deckCount;
        const srcEl = fromDeck ? $('#deck .tile') || $('#deck') : $('#dLeft');
        const src = srcEl && centerOf(srcEl) ? { c: centerOf(srcEl), w: widthOf(srcEl) } : null;
        const d = src ? flyTo(src, t, { back: fromDeck, flip: fromDeck, dur: lowGfx ? 240 : 340 }) : 0;
        setTimeout(drawSound, Math.max(0, d - 40));
        buzz(12);
        if (E.isWild(id, g.okey)) sparkle(t, d + 120);
      }
    }
    // atılan taşlar: benimki ıstakadan, rakibinki oyuncunun yerinden kayar
    for (const seat of discSeats) {
      const top = g.discards[seat] && g.discards[seat].top;
      if (top === null || top === undefined) continue;
      const pile = $(PILE_OF_K[relK(seat)]), t = pile && pile.querySelector('.tile');
      if (!t) continue;
      let src = seat === g.me ? pre.get(top) : null;
      if (!src) {
        const pl = plateEl(seat); const c = pl && centerOf(pl);
        if (c) src = { c, w: widthOf(t) * 0.6 };
      }
      if (src) flyTo(src, t, { dur: lowGfx ? 200 : 280 });
      if (seat === g.me) buzz(15);
    }
  }

  // El sonu: düşen konfeti (kısa ömürlü parçalar, ekran kartı kullanır)
  function confetti(ms = 2600) {
    const stage = $('#stage');
    if (!stage || calmFx()) return;
    document.querySelectorAll('.cfetti').forEach((x) => x.remove());
    const W = Math.max(200, stage.clientWidth), H = Math.max(120, stage.clientHeight);
    const cols = ['#ffd36b', '#ff6b5b', '#4fd1a1', '#6fb7ff', '#ff9bd5', '#ffffff'];
    const n = lowGfx ? 36 : 80;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('i');
      el.className = 'cfetti';
      el.style.background = cols[i % cols.length];
      el.style.width = (5 + Math.random() * 5).toFixed(1) + 'px';
      el.style.height = (3 + Math.random() * 4).toFixed(1) + 'px';
      stage.appendChild(el);
      const x = Math.random() * W, sway = -40 + Math.random() * 80, rot = (Math.random() * 720 - 360) | 0;
      const d = ms * (0.65 + Math.random() * 0.45), delay = Math.random() * ms * 0.35;
      const a = el.animate([
        { transform: `translate(${x}px,-14px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${x + sway}px,${H * 0.55}px) rotate(${rot / 2}deg) rotateX(180deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${x - sway / 2}px,${H + 14}px) rotate(${rot}deg) rotateX(360deg)`, opacity: 0.2 },
      ], { duration: d, delay, easing: 'linear', fill: 'both' });
      a.onfinish = () => el.remove();
    }
  }
  function roundEndFx(s) {
    const r = s.game && s.game.result;
    if (!r || r.winner === null || r.winner === undefined) return;
    confetti();
    if (r.winner === s.game.me) { openTune(true); buzz([40, 40, 90]); } else chime();
  }

  // Seviye atlama kutlaması: ışınlı rozet, büyük sayı, unvan
  function levelFx(lv) {
    const stage = $('#stage');
    if (!stage || !lv) return;
    document.querySelectorAll('.lvlfx').forEach((x) => x.remove());
    const el = document.createElement('div');
    el.className = 'lvlfx';
    el.innerHTML = `<i class="lv-rays" aria-hidden="true"></i><div class="lv-card"><small>Seviye atladın</small><b>${lv}</b><span>${esc(P.titleOf(lv))}</span></div>`;
    stage.appendChild(el);
    openTune(true); buzz([30, 30, 30, 30, 80]);
    if (!lowGfx && !calmFx()) {
      const r = stage.getBoundingClientRect(), c = toLocal(r.left + r.width / 2, r.top + r.height / 2);
      if (c) setTimeout(() => burstAt([c[0], c[1] * 0.84], 28), 250);
    }
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3200);
  }

  /* ---------- masa rengi (yalnız bu cihazda) ---------- */
  const FELTS = [['yesil', 'Yeşil'], ['lacivert', 'Lacivert'], ['bordo', 'Bordo'], ['gece', 'Gece']];
  function paintFelt() {
    const cur = store.get('okey.felt') || 'yesil';
    if (cur === 'yesil') delete document.documentElement.dataset.felt; else document.documentElement.dataset.felt = cur;
    document.querySelectorAll('.feltpick button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.felt === cur));
    });
  }
  (() => {
    for (const box of document.querySelectorAll('#feltPick, #gamePop .feltpick')) {
      box.innerHTML = FELTS.map(([id, name]) => `<button type="button" class="feltsw fs-${id}" data-felt="${id}" aria-label="${name}" title="${name}"></button>`).join('');
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-felt]');
        if (!b) return;
        e.stopPropagation();
        store.set('okey.felt', b.dataset.felt);
        paintFelt();
      });
    }
    paintFelt();
  })();
  if (/[?&]fxtest\b/.test(location.search)) window.__fx = { levelFx, confetti, sparkle };

  /* ---------- ıstaka ---------- */
  function newRack(key) {
    stopDeal();
    rackKey = key;
    selected = fresh = wantSlot = null;
    const hand = snap.game.hand;
    const saved = store.get('okey.rack');
    if (saved && saved.key === key && saved.rack.some((x) => hand.includes(x))) { rack = saved.rack; return; }
    const g0 = snap.game;
    dealPending = snap.status === 'playing' && !g0.melds.length && g0.discards.every((d) => d.top === null);
    const okey = snap.game.okey;
    const sorted = hand.slice().sort((a, b) => {
      const x = E.ident(a, okey), y = E.ident(b, okey);
      return x.c - y.c || x.n - y.n;
    });
    arrange([0, 1, 2, 3].map((c) => sorted.filter((id) => E.ident(id, okey).c === c)), []);
  }

  function arrange(groups, rest) {
    rack = Array(SLOTS).fill(null);
    let p = 0;
    const spill = [];
    for (const g of groups) {
      if (!g.length) continue;
      if ((p % COLS) + g.length > COLS) p += COLS - (p % COLS);
      if (p + g.length > SLOTS) { spill.push(...g); continue; }
      for (const id of g) rack[p++] = id;
      if (p % COLS) p++;
    }
    for (const id of [...spill, ...rest]) {
      let i = rack.findIndex((x, k) => x === null && k >= p);
      if (i < 0) i = rack.lastIndexOf(null);
      rack[i] = id;
      p = i + 1;
    }
    saveRack();
  }
  const saveRack = () => store.set('okey.rack', { key: rackKey, rack });

  function syncRack() {
    const hand = snap.game.hand;
    if (wantUndoRack) {
      const back = wantUndoRack;
      const ids = back.filter((x) => x !== null);
      if (ids.length === hand.length && ids.every((id) => hand.includes(id))) {
        rack = back.slice(); wantUndoRack = null; rackBeforeLay = null;
        if (selected !== null && !hand.includes(selected)) selected = null;
        saveRack();
        return;
      }
      if (!snap.game.canUndo && hand.length >= ids.length) wantUndoRack = null;
    }
    let vacated = null;
    rack = rack.map((id, i) => (id !== null && !hand.includes(id) ? ((vacated = i), null) : id));
    const added = hand.filter((id) => !rack.includes(id));
    for (const id of added) {
      let i = wantSlot !== null && rack[wantSlot] === null ? wantSlot : null;
      if (i === null && added.length === 1 && vacated !== null && snap.game.stage === 'play' && hand.length < 22) i = vacated;
      if (i === null) i = rack.lastIndexOf(null);
      rack[i] = id;
      wantSlot = null;
      if (added.length === 1) fresh = id;
    }
    if (selected !== null && !hand.includes(selected)) selected = null;
    saveRack();
  }

  function moveTile(from, to) {
    if (from === to) return;
    const id = rack[from];
    const sameRow = Math.floor(from / COLS) === Math.floor(to / COLS);
    const between = rack.slice(Math.min(from, to), Math.max(from, to) + 1);
    if (rack[to] === null) { rack[from] = null; rack[to] = id; }
    else if (sameRow && between.every((x) => x !== null)) {
      rack.splice(from, 1);
      rack.splice(to, 0, id);
    } else {
      const start = to - (to % COLS), end = start + COLS;
      rack[from] = null;
      let free = -1;
      for (let i = to; i < end; i++) if (rack[i] === null) { free = i; break; }
      if (free < 0) for (let i = to; i >= start; i--) if (rack[i] === null) { free = i; break; }
      if (free < 0) { rack[from] = rack[to]; rack[to] = id; }
      else {
        const step = free > to ? -1 : 1;
        for (let i = free; i !== to; i += step) rack[i] = rack[i + step];
        rack[to] = id;
      }
    }
    saveRack();
  }

  function rackGroups() {
    const out = [];
    for (let r = 0; r < 2; r++) {
      let cur = [];
      for (let c = 0; c <= COLS; c++) {
        const id = c < COLS ? rack[r * COLS + c] : null;
        if (id !== null) cur.push(id);
        else if (cur.length) { out.push(cur); cur = []; }
      }
    }
    return out;
  }

  function readRack() {
    const okey = snap.game.okey;
    const sets = [], pairs = [];
    let sum = 0;
    for (const g of rackGroups()) {
      if (g.length === 2) { if (E.analyzePair(g, okey)) pairs.push(g); }
      else if (g.length > 2) {
        const m = E.analyzeSet(g, okey);
        if (m) { sets.push(g); sum += m.value; }
      }
    }
    return { sets, pairs, sum };
  }

  /* ---------- çizim ---------- */
  function face(n, c, cls = '') {
    return `<span class="tile ${c === null ? 'cx' : 'c' + c} ${cls}"><b>${n}</b><i></i></span>`;
  }
  // Hazard 101: taş bu elin hazard taşlarından biri mi?
  function hzKind(id) {
    const h = snap && snap.game && snap.game.hazard;
    if (!h) return '';
    const t = E.TILES[id];
    if (!t || t.fake || E.isWild(id, snap.game.okey)) return '';
    const k = h.tiles.find((x) => x.c === t.c && x.n === t.n);
    return k ? k.kind : '';
  }
  function tileHtml(id, cls = '', attrs = '', inner = '') {
    const okey = snap.game.okey, t = E.TILES[id], v = E.ident(id, okey);
    const hk = hzKind(id);
    const extra = (E.isWild(id, okey) ? ' wild' : '') + (t.fake ? ' fake' : '') + (hk ? ` hz hz-${hk}` : '');
    const label = t.fake ? '✿' : v.n;
    const name = t.fake ? 'Sahte okey' : `${E.COLORS[v.c]} ${v.n}${E.isWild(id, okey) ? ' (okey)' : ''}`;
    return `<span class="tile c${v.c}${extra} ${cls}" ${attrs} aria-label="${name}"><b>${label}</b><i></i>${inner}</span>`;
  }

  const relSeat = (k) => (snap.game.me + k) % 4; // 1: sağ (sıradaki), 2: karşı, 3: sol (önceki) — saat yönünün tersi

  /* ---- profil resimleri: oyun için çizilmiş özgün avatarlar (40x40) ---- */
  const AV_ART = [
    ['Okey taşı', '#1f6b52', '<rect x="11" y="7" width="18" height="26" rx="3" fill="#f6efdc"/><rect x="11" y="29" width="18" height="4" rx="2" fill="#d9ccab"/><path d="M18 13.5l3.5-2V24" stroke="#d23b30" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="20" cy="27.5" r="1.6" fill="none" stroke="#d23b30" stroke-width="1.2"/>'],
    ['Lale', '#2c4a7a', '<path d="M20 34V21" stroke="#5fb36b" stroke-width="2.4" stroke-linecap="round"/><path d="M20 30c-4-1-7-4-7-8 3 0 6 2 7 5" fill="#5fb36b"/><path d="M13 12c0 7 3 10 7 10s7-3 7-10l-3.5 3L20 9l-3.5 6z" fill="#e2413a"/><path d="M20 9l-2 6 2 7 2-7z" fill="#f2665c"/>'],
    ['Kedi', '#f0b44c', '<path d="M10 14l3-7 6 5h2l6-5 3 7v9c0 6-4.5 10-10 10S10 29 10 23z" fill="#6f7680"/><path d="M12.5 10l1.4-.6 2.6 2.6M27.5 10l-1.4-.6-2.6 2.6" stroke="#f3a0a8" stroke-width="1.4"/><ellipse cx="16" cy="21" rx="2" ry="2.4" fill="#d9f2a0"/><ellipse cx="24" cy="21" rx="2" ry="2.4" fill="#d9f2a0"/><path d="M16 21v1.2M24 21v1.2" stroke="#1d1f22" stroke-width="1.2" stroke-linecap="round"/><path d="M19 25.5h2l-1 1.2z" fill="#f3a0a8"/><path d="M20 26.7c-.5 1.3-2 1.5-3 1M20 26.7c.5 1.3 2 1.5 3 1M8 24h6M8 27l6-1.5M32 24h-6M32 27l-6-1.5" stroke="#e7e9ec" stroke-width=".8" fill="none" stroke-linecap="round"/>'],
    ['Tilki', '#3e7c5a', '<path d="M8 10l7 4h10l7-4-2 12c-1 7-5 11-10 11s-9-4-10-11z" fill="#e8752e"/><path d="M10.5 12.5l4 2.2-2.6 4zM29.5 12.5l-4 2.2 2.6 4z" fill="#3a2a22"/><path d="M11 23c3 0 6 2 9 9-5-1-8-4-9-9zM29 23c-3 0-6 2-9 9 5-1 8-4 9-9z" fill="#fbf1e4"/><circle cx="16" cy="21" r="1.5" fill="#1d1f22"/><circle cx="24" cy="21" r="1.5" fill="#1d1f22"/><ellipse cx="20" cy="30" rx="1.8" ry="1.3" fill="#1d1f22"/>'],
    ['Baykuş', '#5b3f8c', '<path d="M10 11l4 3h12l4-3v14c0 6-4.5 9-10 9s-10-3-10-9z" fill="#9a6a43"/><path d="M14 27c2 3 4 4 6 4s4-1 6-4c-1 4-3 6-6 6s-5-2-6-6z" fill="#c99a6d"/><circle cx="15.5" cy="19.5" r="4.3" fill="#f6efdc"/><circle cx="24.5" cy="19.5" r="4.3" fill="#f6efdc"/><circle cx="15.5" cy="19.5" r="2.2" fill="#f0b44c"/><circle cx="24.5" cy="19.5" r="2.2" fill="#f0b44c"/><circle cx="15.5" cy="19.5" r="1.1" fill="#1d1f22"/><circle cx="24.5" cy="19.5" r="1.1" fill="#1d1f22"/><path d="M18.7 23.5h2.6L20 26.5z" fill="#f0b44c"/>'],
    ['Aslan', '#b8442f', '<circle cx="20" cy="21" r="13" fill="#8a4a1f"/><path d="M20 7l3 3 4-1 1 4 4 1-1 4 3 3-3 3 1 4-4 1-1 4-4-1-3 3-3-3-4 1-1-4-4-1 1-4-3-3 3-3-1-4 4-1 1-4 4 1z" fill="#a65a24"/><circle cx="20" cy="21" r="8.5" fill="#f0b44c"/><circle cx="17" cy="19.5" r="1.3" fill="#1d1f22"/><circle cx="23" cy="19.5" r="1.3" fill="#1d1f22"/><path d="M18.3 23h3.4L20 25z" fill="#5a2c14"/><path d="M20 25v1.4c-.8 1-2 1.1-2.8.5M20 26.4c.8 1 2 1.1 2.8.5" stroke="#5a2c14" stroke-width=".9" fill="none" stroke-linecap="round"/>'],
    ['Taç', '#1d2c4a', '<path d="M9 15l6 5 5-9 5 9 6-5-2 13H11z" fill="#f0c14c"/><rect x="11" y="28" width="18" height="4" rx="1" fill="#d69f2a"/><circle cx="9" cy="14.5" r="1.8" fill="#f0c14c"/><circle cx="20" cy="10.5" r="1.8" fill="#f0c14c"/><circle cx="31" cy="14.5" r="1.8" fill="#f0c14c"/><circle cx="20" cy="22" r="2" fill="#e2413a"/><circle cx="14" cy="24" r="1.3" fill="#3fa7d6"/><circle cx="26" cy="24" r="1.3" fill="#3fa7d6"/>'],
    ['Çay', '#7a2f2f', '<ellipse cx="20" cy="31.5" rx="11" ry="2.6" fill="#e8e2d2"/><path d="M14 9h12c0 4-2 6-2.4 8 .5 2 2.4 4 2.4 7 0 3-2 5-6 5s-6-2-6-5c0-3 1.9-5 2.4-7C16 15 14 13 14 9z" fill="#f6efdc" fill-opacity=".35" stroke="#f6efdc" stroke-width="1"/><path d="M14.6 12h10.8c-.4 2.2-1.8 3.6-2 5 .5 2 2.1 3.8 2.1 7 0 2.6-1.7 4.2-5.5 4.2s-5.5-1.6-5.5-4.2c0-3.2 1.6-5 2.1-7-.2-1.4-1.6-2.8-2-5z" fill="#c4471f"/><path d="M16.5 13.5c.4 1.4 1.2 2.4 1.4 3.5" stroke="#f9b27a" stroke-width="1" fill="none" stroke-linecap="round"/>'],
    ['Amca', '#4a6fa5', '<circle cx="20" cy="22" r="10" fill="#e9b48a"/><path d="M9.5 16c1-5 5-8 10.5-8s9.5 3 10.5 8c-3-1.5-7-2-10.5-2S12.5 14.5 9.5 16z" fill="#3b3f46"/><rect x="9" y="15" width="22" height="2.5" rx="1.2" fill="#2a2d33"/><circle cx="16.5" cy="21" r="1.2" fill="#1d1f22"/><circle cx="23.5" cy="21" r="1.2" fill="#1d1f22"/><path d="M13.5 26.5c2-2.5 4.5-2.5 6.5-1 2-1.5 4.5-1.5 6.5 1-2.5.5-4.5 0-6.5-.6-2 .6-4 1.1-6.5.6z" fill="#3b3f46"/><path d="M18 29.5c1.3.8 2.7.8 4 0" stroke="#a5583a" stroke-width="1" fill="none" stroke-linecap="round"/>'],
    ['Abla', '#c4577a', '<path d="M8.5 34c0-12 4-23 11.5-23s11.5 11 11.5 23z" fill="#3a2418"/><circle cx="20" cy="21" r="8.5" fill="#f0c3a0"/><path d="M11.5 20c1-6 4.5-9 8.5-9s7.5 3 8.5 9c-3-1-6-3.5-7.5-6-1.5 3-5 5.5-9.5 6z" fill="#3a2418"/><circle cx="17" cy="22" r="1.1" fill="#1d1f22"/><circle cx="23" cy="22" r="1.1" fill="#1d1f22"/><path d="M18 25.6c1.3 1 2.7 1 4 0" stroke="#c4475a" stroke-width="1.2" fill="none" stroke-linecap="round"/><circle cx="15" cy="24.5" r="1.3" fill="#f29a9a" fill-opacity=".6"/><circle cx="25" cy="24.5" r="1.3" fill="#f29a9a" fill-opacity=".6"/>'],
    ['Nazar', '#e9e2cf', '<circle cx="20" cy="20" r="13" fill="#1f4fa8"/><circle cx="20" cy="20" r="9" fill="#f6efdc"/><circle cx="20" cy="20" r="6" fill="#5fb7e8"/><circle cx="20" cy="20" r="3" fill="#13213a"/><circle cx="16.5" cy="15.5" r="1.6" fill="#fff" fill-opacity=".75"/>'],
    ['Gece', '#18264a', '<path d="M24 8a12 12 0 1 0 6 21A10 10 0 0 1 24 8z" fill="#f2d16b"/><path d="M30 10l.9 2 2.1.3-1.5 1.5.4 2.1-1.9-1-1.9 1 .4-2.1-1.5-1.5 2.1-.3zM33 20l.6 1.3 1.4.2-1 1 .2 1.4-1.2-.7-1.2.7.2-1.4-1-1 1.4-.2z" fill="#fbeec0"/>'],
  ];
  const AV_COUNT = AV_ART.length;
  const avSvg = (k) => `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect width="40" height="40" fill="${AV_ART[k][1]}"/>${AV_ART[k][2]}</svg>`;
  const okPic = (p) => Number.isInteger(p) && p >= 0 && p < AV_COUNT;
  const avatar = (name, seat, pic) => {
    if (okPic(pic)) return `<i class="av pic" title="${esc(String(name || ''))}">${avSvg(pic)}</i>`;
    let h = 0; for (const c of String(name || '?')) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `<i class="av" style="--h:${(h + seat * 47) % 360}">${esc((String(name || '?').trim()[0] || '?').toUpperCase())}</i>`;
  };

  /* ıstaka çerçevesi: oyuncunun ıstakası masadaki plakasını süsler (herkes görür) */
  const PK_EM = { buzul: '❄', zumrut: '◆', alev: '✹', elektrik: 'ϟ', galaksi: '✦', gold: '♛', elmas: '◈' };
  const pkOf = (s) => (s && s.rk && PK_EM[s.rk] ? s.rk : '');
  let pkOver = null; // yalnız test: koltuklara ıstaka giydir
  const lookSeat = (i) => { const s = snap.seats[i]; return pkOver && s ? Object.assign({}, s, { rk: pkOver[i] }) : s; };
  if (window.__fx) window.__fx.think = (seats) => { if (!snap || !snap.game) return false; for (const i of seats) { snap.game.turn = i; snap.thinking = i; renderGame(); } return true; };
  if (window.__fx) window.__fx.pk = (list) => { pkOver = list; if (snap && snap.game) renderGame(); return !!snap; };
  function setPk(el, s) {
    const id = pkOf(s);
    if (id) el.dataset.pk = id; else delete el.dataset.pk;
    return id ? `<span class="pkem" aria-hidden="true">${PK_EM[id]}</span><span class="pkfx" aria-hidden="true"></span>` : '';
  }
  function renderPlayers() {
    const g = snap.game;
    for (const [sel, k] of [['#pLeft', 3], ['#pTop', 2], ['#pRight', 1]]) {
      const seat = relSeat(k), s = snap.seats[seat], p = g.players[seat];
      const b = bubbles[seat];
      const el = $(sel);
      el.classList.toggle('turn', g.turn === seat && g.phase === 'playing');
      const think = snap.thinking === seat && g.turn === seat && g.phase === 'playing';
      el.classList.toggle('thinking', think);
      const mate = snap.options.esli && seat % 2 === g.me % 2, foe = snap.options.esli && !mate;
      el.classList.toggle('mate', mate); el.classList.toggle('foe', foe);
      el.dataset.seat = seat;
      const state = p.opened ? (p.opened === 'pairs' ? `${p.openValue} çift` : `açtı ${p.openValue}`) : 'açmadı';
      const pen = p.penalty && g.phase === 'playing' ? ` <span class="pen">+${p.penalty}</span>` : '';
      const pk = setPk(el, lookSeat(seat));
      setHtml(el, `${pk}${avatar(s && s.name, seat, s && s.pic)}<b>${esc(s ? s.name : '—')}${s && !s.connected ? ' ⚠' : ''}${mate ? '<em class="mate">Eş</em>' : ''}</b>
        <small class="st"><span>${state}</span><span class="pts">${snap.totals[seat]}p${pen}</span></small>
        <span class="minirack" aria-hidden="true"${pkOf(lookSeat(seat)) ? ` data-th="${pkOf(lookSeat(seat))}"` : ''}><i>ALAZ</i></span><span class="timer"><i></i></span>${think ? '<span class="think" role="status" aria-label="düşünüyor"><i></i><i></i><i></i></span>' : ''}
        ${giftsHtml(seat)}${b && b.until > Date.now() ? `<span class="bubble${b.emoji ? ' emoji' : ` fr-${esc(b.fr || 'sade')}`}">${esc(b.text)}</span>` : ''}`);
    }
  }
  function giftsHtml(seat) {
    const list = (snap.gifts && snap.gifts[seat]) || [];
    const out = list.filter((x) => !flying.has(x.n)).map((x) => {
      const gf = P.GIFTS.find((y) => y.id === x.id);
      return gf ? `<i title="${esc(gf.name)}">${gf.icon}</i>` : '';
    }).join('');
    return out ? `<span class="gifts">${out}</span>` : '';
  }

  function renderPile(sel, seat, hot, attrs = '') {
    const d = snap.game.discards[seat], el = $(sel);
    el.classList.toggle('hot', hot);
    setHtml(el, d.top === null ? '' : tileHtml(d.top, '', attrs));
    el.classList.toggle('vacant', d.top === null);
  }

  function renderGame() {
    const g = snap.game;
    const myTurn = g.turn === g.me && g.phase === 'playing';
    const me = g.players[g.me];
    const canDraw = myTurn && g.stage === 'draw';
    const canPlay = myTurn && g.stage === 'play';

    renderPlayers();
    // Oyun sağa akar: soldaki (önceki) oyuncunun attığı taş bana gelir, ben sağıma atarım
    renderPile('#dLeft', relSeat(3), canDraw && g.discards[relSeat(3)].top !== null, canDraw ? 'data-drag="take"' : '');
    renderPile('#dTop', relSeat(2), false);
    renderPile('#dRight', relSeat(1), false);
    const mine = g.discards[g.me];
    setHtml($('#dMe'), mine.top === null ? 'Buraya at' : tileHtml(mine.top));
    $('#dMe').classList.toggle('hot', canPlay && selected !== null);

    $('#deck').classList.toggle('hot', canDraw);
    $('#deck').dataset.n = g.deckCount;
    setHtml($('#deck'), `<span class="tile back" ${canDraw ? 'data-drag="deck"' : ''}></span><span class="tag">${g.deckCount}</span>`);
    setHtml($('#indicator'), `${tileHtml(g.indicator)}<span>gösterge</span>`);
    const mySeat = snap.seats[g.me];
    $('#roundInfo').classList.toggle('turn', myTurn);
    const myPk = setPk($('#roundInfo'), lookSeat(g.me));
    setHtml($('#roundInfo'), `${myPk}${avatar(mySeat && mySeat.name, g.me, myPic())}<b>${esc(mySeat ? mySeat.name : 'Sen')}</b>
      <small>${snap.totals[g.me]}p${me.penalty && g.phase === 'playing' ? ` <span style="color:#ff9d8a">+${me.penalty}</span>` : ''} · El ${snap.round}/${snap.options.rounds}${snap.code ? ` · #${snap.code}` : ''}</small>${giftsHtml(g.me)}`);
    const o = snap.options;
    setHtml($('#badges'), [
      [o.esli ? 'Eşli' : 'Tekli', ''],
      [o.yardimli ? 'Yardımlı' : 'Yardımsız', o.yardimli ? 'on' : ''],
      [o.katlamali ? 'Katlamalı' : 'Katlamasız', ''],
      [`${snap.round}/${o.rounds} el`, ''],
      ...(o.stake ? [[`${P.fmt(o.stake)} çip`, 'gold']] : []),
      ...(o.tourney ? [['Turnuva', 'tr']] : []),
    ].map(([t, c]) => `<span class="${c}">${t}</span>`).join(''));
    renderHazard(g);

    const last = [...snap.events].reverse().find((e) => e.kind !== 'react');
    const ticker = $('#ticker');
    ticker.classList.toggle('mine', myTurn);
    let hint = last ? last.text : '';
    if (myTurn) {
      if (g.stage === 'draw') hint = 'Sıra sende: yerden çek ya da yandan al';
      else if (g.taken !== null) hint = me.opened ? 'Yandan aldığın taşı kullan ya da geri bırak' : 'Bu taşla açmalısın, yoksa geri bırak';
      else hint = 'Sıra sende: aç, işle ya da taş at';
    }
    if (flash.until > Date.now()) hint = flash.text;
    ticker.classList.toggle('flash', flash.until > Date.now());
    ticker.textContent = hint;

    const zoneOfSeat = (m) => {
      if (m.type !== 'pair' || g.players[m.owner].opened !== 'series') return m.owner;
      for (let k = 1; k < 4; k++) { const sx = (m.owner + k) % 4; if (g.players[sx].opened === 'pairs') return sx; }
      return m.owner;
    };
    const meldHtml = (m) => {
      const can = snap.options.yardimli && canPlay && me.opened && selected !== null && E.tryAdd(m, selected, g.okey);
      const tiles = m.tiles.map((x) =>
        E.isWild(x.id, g.okey) ? '<span class="tile back okeyback" aria-label="Okey (kapalı)"></span>' : tileHtml(x.id)).join('');
      const guest = m.owner !== zoneOfSeat(m) ? ` guest" title="${esc(snap.seats[m.owner] ? snap.seats[m.owner].name : '')} işledi` : '';
      return `<div class="meld ${m.type}${can ? ' can' : ''}${guest}" data-drop="meld" data-meld="${m.id}">${tiles}</div>`;
    };
    // Seri açanın işlediği çiftler, çift açan oyuncunun bölümünde gösterilir
    const zoneOf = zoneOfSeat;
    setHtml($('#melds'), [['zL', 3], ['zM', 0], ['zT', 2], ['zR', 1]].map(([cls, k]) => {
      const seat = relSeat(k), list = g.melds.filter((m) => zoneOf(m) === seat);
      const name = k === 0 ? 'Senin perlerin' : esc(snap.seats[seat] ? snap.seats[seat].name : '');
      return `<div class="zone ${cls}${list.length ? '' : ' empty'}"><small>${name}</small><div class="zlist">${list.map(meldHtml).join('')}</div></div>`;
    }).join(''));

    renderRack();

    $('footer').classList.toggle('mine', myTurn);
    const anyPairs = g.players.some((p) => p.opened === 'pairs');
    $('#openSeries').textContent = me.opened ? 'Per indir' : 'Seri aç';
    $('#openPairs').textContent = me.opened === 'pairs' ? 'Çift indir' : 'Çift aç';
    $('#openSeries').disabled = !canPlay || (me.opened === 'pairs');
    $('#openPairs').disabled = !canPlay || (me.opened === 'series' && !anyPairs);
    $('#returnBtn').hidden = !(canPlay && g.canReturn);
    $('#undoBtn').hidden = !(canPlay && g.canUndo);
    $('#discardBtn').disabled = !canPlay || selected === null;
    const help = !!snap.options.yardimli;
    $('#autoAddBtn').hidden = !help;
    $('#sortSeries').hidden = !help;
    $('#sortPairs').hidden = !help;
    scheduleFit();
    $('#autoAddBtn').disabled = !(canPlay && me.opened && g.hand.some((id) => !E.isWild(id, g.okey) && g.melds.some((m) => E.tryAdd(m, id, g.okey))));
  }

  function renderHazard(g) {
    const hz = g.hazard, hb = $('#hazardBox');
    hb.hidden = !hz;
    if (!hz) return;
    hb.dataset.level = hz.mult >= 5 ? 'hot' : hz.mult >= 3 ? 'warm' : '';
    const tiles = hz.tiles.map((t) => {
      const used = hz.hits.filter((h) => { const x = E.TILES[h.id]; return x.c === t.c && x.n === t.n; }).length;
      return `<span class="hzk hz-${t.kind}${used ? ' hit' : ''}" title="${t.name}: ortalık +${t.add}">${face(t.n, t.c, `hz hz-${t.kind}`)}<em>+${t.add}</em></span>`;
    }).join('');
    setHtml(hb, `<div class="hzm"><small>ORTALIK</small><b>×${hz.mult}</b></div><div class="hzt">${tiles}</div>`);
  }

  function renderRack() {
    const g = snap.game;
    const { sets, pairs, sum } = readRack();
    const marked = new Set([...sets, ...pairs].flat());
    const help = !!snap.options.yardimli;
    $('#rack').dataset.th = prof ? prof.rack : 'ceviz';
    setHtml($('#rack'), rack.map((id, i) => {
      if (id === null) return `<div class="slot" data-drop="slot" data-slot="${i}"></div>`;
      const cls = (id === selected ? 'sel ' : '') + (id === fresh || id === g.taken ? 'new ' : '') + (marked.has(id) ? 'inset' : '');
      const islek = help && !E.isWild(id, g.okey) && g.melds.some((m) => E.tryAdd(m, id, g.okey));
      return `<div class="slot" data-drop="slot" data-slot="${i}">${tileHtml(id, cls, `data-drag="rack" data-id="${id}" data-slot="${i}"${islek ? ' data-islek="1"' : ''}`, islek ? '<u class="islek"></u>' : '')}</div>`;
    }).join('') + '<span class="rk-sd l" aria-hidden="true"></span><span class="rk-sd r" aria-hidden="true"></span>');
    const me = g.players[g.me];
    setHtml($('#counts'), me.opened
      ? `Elin açık<br>${me.opened === 'pairs' ? 'çift' : 'seri'}`
      : `<span class="${sum >= g.minSeries ? 'ok' : ''}">Per ${sum}/${g.minSeries}</span><br><span class="${pairs.length >= g.minPairs ? 'ok' : ''}">Çift ${pairs.length}/${g.minPairs}</span>`);
  }

  function tickTimer() {
    const on = snap && snap.game && turnEnds && snap.game.phase === 'playing';
    const frac = on ? Math.max(0, Math.min(1, (turnEnds - Date.now()) / (snap.options.turnTime * 1000))) : 0;
    const mt = $('#myTimer'), noTime = !(snap && snap.options && snap.options.turnTime > 0);
    if (mt && mt.classList.contains('none') !== noTime) mt.classList.toggle('none', noTime);
    if (!on && tickTimer.off) return;
    tickTimer.off = !on;
    const paint = (el, show) => {
      if (!el || !el.firstElementChild) return;
      el.classList.toggle('on', !!show);
      el.classList.toggle('low', frac < 0.25);
      const v = `scaleX(${show ? frac.toFixed(3) : 0})`;
      if (el.firstElementChild.style.transform !== v) el.firstElementChild.style.transform = v;
    };
    document.querySelectorAll('.player').forEach((p) => paint(p.querySelector('.timer'), on && Number(p.dataset.seat) === snap.game.turn));
    paint($('#myTimer'), on && snap.game.turn === snap.game.me);
    const ms = $('#mySec'), mine = on && snap.game.turn === snap.game.me;
    if (ms) { const t = mine ? String(Math.max(0, Math.ceil((turnEnds - Date.now()) / 1000))) : ''; if (ms.textContent !== t) ms.textContent = t; }
    // süre azalınca: ıstaka kırmızı yanar, son 10 saniyede tik, son 5 saniyede sert tik ve titreşim
    const hurry = on && snap.game.turn === snap.game.me && frac < 0.25;
    const rk = $('#rack');
    if (rk && rk.classList.contains('hurry') !== hurry) rk.classList.toggle('hurry', hurry);
    const sec = hurry ? Math.ceil((turnEnds - Date.now()) / 1000) : null;
    if (hurry && sec > 0 && sec <= 10 && sec !== tickTimer.sec && !document.hidden) {
      const hard = sec <= 5;
      tickSound(hard);
      if (hard) buzz(25);
    }
    tickTimer.sec = sec;
  }
  setInterval(tickTimer, 250);

  /* ---------- sürükle / dokun ---------- */
  const toStage = (x, y) => (document.body.classList.contains('rot') ? [y / STAGE_Z, (window.innerWidth - x) / STAGE_Z] : [x / STAGE_Z, y / STAGE_Z]);

  document.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (drag && Date.now() - drag.t > 1500) { drag = null; clearGhosts(); }
    if (drag || !snap || !snap.game) return;
    const el = e.target.closest('[data-drag]');
    if (!el) return;
    clearGhosts();
    if (e.cancelable) e.preventDefault();
    drag = {
      el, kind: el.dataset.drag, id: Number(el.dataset.id), slot: Number(el.dataset.slot),
      x: e.clientX, y: e.clientY, pointer: e.pointerId, ghost: null, t: Date.now(),
    };
  });

  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      const box = drag.el;
      drag.ghost = box.cloneNode(true);
      drag.ghost.classList.add('ghost');
      drag.ghost.classList.remove('sel');
      drag.ghost.style.width = box.offsetWidth + 'px';
      drag.ghost.style.height = box.offsetHeight + 'px';
      drag.ghost.style.fontSize = getComputedStyle(box).fontSize;
      drag.ghost.style.setProperty('--tw', box.offsetWidth + 'px');
      $('#stage').appendChild(drag.ghost);
      box.classList.add('dragging');
    }
    const [x, y] = toStage(e.clientX, e.clientY);
    drag.ghost.style.transform = `translate(${x - drag.ghost.offsetWidth / 2}px, ${y - drag.ghost.offsetHeight * 0.8}px)`;
  });

  function clearGhosts() {
    document.querySelectorAll('.ghost').forEach((g) => g.remove());
    document.querySelectorAll('.tile.dragging').forEach((t) => t.classList.remove('dragging'));
  }
  function cancelDrag() {
    if (!drag) return;
    drag = null;
    clearGhosts();
    if (pendingRender && snap && snap.game) { pendingRender = false; renderGame(); }
  }
  window.addEventListener('blur', cancelDrag);
  document.addEventListener('visibilitychange', cancelDrag);

  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const d = drag;
    drag = null;
    clearGhosts();
    if (pendingRender && snap && snap.game) { pendingRender = false; renderGame(); }
    if (cancel || !snap || !snap.game) return;
    if (!d.ghost) return tap(d);
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const target = hit && hit.closest('[data-drop]');
    if (!target) return;
    const kind = target.dataset.drop;
    if (d.kind === 'rack') {
      if (!snap.game.hand.includes(d.id) || rack.indexOf(d.id) < 0) return;
      if (kind === 'slot') { moveTile(rack.indexOf(d.id), Number(target.dataset.slot)); renderGame(); }
      else if (kind === 'discard') discard(d.id);
      else if (kind === 'meld') {
        const r = target.getBoundingClientRect();
        const first = document.body.classList.contains('rot')
          ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2;
        act({ type: 'add', meldId: Number(target.dataset.meld), tileId: d.id, side: first ? 'start' : 'end' });
      }
    } else if (kind === 'slot') {
      wantSlot = Number(target.dataset.slot);
      act({ type: d.kind === 'deck' ? 'drawDeck' : 'takeDiscard' });
    }
  }
  document.addEventListener('pointerup', (e) => endDrag(e, false));
  document.addEventListener('pointercancel', (e) => endDrag(e, true));

  function tap(d) {
    if (d.kind === 'deck') return act({ type: 'drawDeck' });
    if (d.kind === 'take') return act({ type: 'takeDiscard' });
    selected = selected === d.id ? null : d.id;
    fresh = null;
    renderGame();
  }

  function discard(id) {
    const g = snap.game;
    const risky = E.isWild(id, g.okey) ? 'Okey atıyorsun.' : '';
    const finishing = g.hand.length === 1 && g.players[g.me].opened;
    if (risky && !finishing && g.turn === g.me && g.stage === 'play')
      return confirmSheet(`${risky} Atarsan 101 ceza yazılır.`, 'Yine de at', () => act({ type: 'discard', tileId: id }));
    act({ type: 'discard', tileId: id });
  }

  $('#rack').addEventListener('click', (e) => {
    if (e.target.closest('[data-drag]') || selected === null) return;
    const slot = e.target.closest('[data-slot]');
    if (!slot) return;
    moveTile(rack.indexOf(selected), Number(slot.dataset.slot));
    selected = null;
    renderGame();
  });
  $('#dMe').onclick = () => selected !== null && discard(selected);
  $('#discardBtn').onclick = () => selected !== null && discard(selected);
  $('#melds').addEventListener('click', (e) => {
    const m = e.target.closest('[data-meld]');
    if (m && selected !== null) act({ type: 'add', meldId: Number(m.dataset.meld), tileId: selected });
  });
  $('#returnBtn').onclick = () => act({ type: 'returnDiscard' });
  $('#undoBtn').onclick = () => { selected = null; act({ type: 'undo' }); };
  $('#sortSeries').onclick = () => {
    const okey = snap.game.okey;
    const best = Bot.bestSets(snap.game.hand, okey, { mode: 'value' });
    // Perleri büyükten küçüğe; seriler sayı sırasıyla
    const sets = best.melds.map((ids) => {
      const m = E.analyzeSet(ids, okey);
      const order = m ? m.tiles.map((t) => t.id) : ids;
      return { ids: m && m.type === 'run' && m.tiles[0].as.n > m.tiles[m.tiles.length - 1].as.n ? order.reverse() : order, v: m ? m.value : 0 };
    }).sort((a, b) => b.v - a.v).map((x) => x.ids);
    const used = new Set(sets.flat());
    // Kalanlar: aynı renkte yakın sayılar yan yana, okeyler en sonda
    const rest = snap.game.hand.filter((id) => !used.has(id)).sort((a, b) => {
      const wa = E.isWild(a, okey), wb = E.isWild(b, okey);
      if (wa !== wb) return wa - wb;
      const x = E.ident(a, okey), y = E.ident(b, okey);
      return x.c - y.c || x.n - y.n;
    });
    arrange(sets, rest);
    renderGame();
  };
  $('#sortPairs').onclick = () => {
    const pairs = Bot.findPairs(snap.game.hand, snap.game.okey);
    arrange(pairs, snap.game.hand.filter((id) => !pairs.flat().includes(id)));
    renderGame();
  };
  $('#openSeries').onclick = () => {
    const g = snap.game, { sets, pairs } = readRack();
    const opened = g.players[g.me].opened;
    const melds = opened && g.players.some((p) => p.opened === 'pairs') ? [...sets, ...pairs] : sets;
    if (!melds.length) return toast('Perleri aralarında boşluk bırakarak diz (ya da "Seri diz").');
    if (opened) act({ type: 'lay', melds }); else act({ type: 'open', kind: 'series', melds }).then((r) => opensDone(r, 'series'));
  };
  $('#openPairs').onclick = () => {
    const g = snap.game, { pairs } = readRack();
    const opened = g.players[g.me].opened;
    if (!pairs.length) return toast('Çiftleri aralarında boşluk bırakarak diz (ya da "Çift diz").');
    if (opened) act({ type: 'lay', melds: pairs }); else act({ type: 'open', kind: 'pairs', melds: pairs }).then((r) => opensDone(r, 'pairs'));
  };
  // El açılınca görev ilerlemesi: aç, çiftten aç, hazard taşıyla aç
  let openCountedFor = '';
  function opensDone(r, kind) {
    if (!r || !r.ok || !r.opened) return;
    // geri toplayıp yeniden açınca görev iki kez sayılmasın
    if (rackKey && openCountedFor === rackKey) return;
    openCountedFor = rackKey;
    progress('open', 1, true);
    if (kind === 'pairs') progress('pairsOpen', 1, true);
    if (r.hazard && r.hazard.hits && r.hazard.hits.length) progress('hazardOpen', 1, true);
    flushProgress();
  }

  /* ---------- pencereler ---------- */
  function sheet(html, buttons, cls = '') {
    $('#sheet').className = cls;
    $('#sheet').innerHTML = html + '<div class="buttons"></div>';
    for (const [text, cls, fn] of buttons) {
      const b = document.createElement('button');
      b.className = 'btn ' + cls;
      b.textContent = text;
      b.onclick = () => { closeSheet(); if (fn) fn(); };
      $('#sheet .buttons').appendChild(b);
    }
    if ($('#overlay').hidden) { $('#sheet').classList.add('in'); }
    $('#overlay').hidden = false;
  }
  const closeSheet = () => { $('#overlay').hidden = true; friendsOpen = false; rmAsk = ''; };
  /* Yatay kısa ekranda pencere kaydırma istemesin: önce genişler, sığmazsa orantılı küçülür (zoom) */
  let fitBusy = false;
  function fitSheet() {
    const s = $('#sheet'), o = $('#overlay');
    if (!s || !o || o.hidden || fitBusy) return;
    fitBusy = true;
    s.style.zoom = ''; s.style.maxHeight = 'none';
    const avail = o.clientHeight - 20;
    const h0 = s.offsetHeight;
    if (innerWidth > innerHeight && avail > 120 && h0 > avail) {
      const z = Math.max(0.55, avail / h0);
      s.style.zoom = z.toFixed(3);
      if (z > 0.55) s.style.maxHeight = 'none'; else s.style.maxHeight = '';
    } else s.style.maxHeight = '';
    fitBusy = false;
  }
  { const sh = $('#sheet'); if (sh && window.MutationObserver) { let q = 0; new MutationObserver(() => { cancelAnimationFrame(q); q = requestAnimationFrame(fitSheet); }).observe(sh, { childList: true, subtree: true, characterData: true }); }
    addEventListener('resize', () => requestAnimationFrame(fitSheet)); }
  /* Kaydırmasız ekranlar: yatay telefonda bir sayfa ya da açılan pencere ekrana sığmıyorsa (içi kayıyorsa)
     içindekiler küçültülür (en az %60). Uzunluğu belli olmayan listeler (sohbet, masalar, sıralama, arkadaşlar)
     kendi içinde kaymaya devam eder. Pencereler (#sheet) için fitSheet ayrıca çalışır. */
  const FIT_SKIP = '.zlist, #chatLog, #friendList, .rlist, .blist, .lbody, .nc-list, #sheet, #game, #privacyView';
  const FIT_ROOTS = 'main.page:not(#game):not([hidden]), #setPop:not([hidden]), #gamePop:not([hidden]), #kart:not([hidden]), .tv-setup, .tv-lobby:not([hidden]), .kend-box';
  let fitAllQ = 0;
  function fitAll() {
    if (innerWidth <= innerHeight) return;
    const roots = [...document.querySelectorAll(FIT_ROOTS)].filter((r) => r.offsetParent !== null || r.tagName === 'MAIN');
    const seen = new Set();
    for (const r of roots) {
      for (const el of [r, ...r.querySelectorAll('*')]) {
        if (seen.has(el) || el.closest(FIT_SKIP) || el.matches('#kart .kt, #kart .kt *')) continue;
        seen.add(el);
        if (el.clientHeight < 60) continue;
        const oy = getComputedStyle(el).overflowY;
        if (oy !== 'auto' && oy !== 'scroll') continue;
        const kids = [...el.children].filter((c) => !c.matches(FIT_SKIP) && c.offsetParent !== null);
        if (!kids.length) continue;
        let z = 1;
        for (const c of kids) c.style.zoom = '';
        for (let i = 0; i < 3 && el.scrollHeight > el.clientHeight + 2; i++) {
          z = Math.max(0.6, z * (el.clientHeight - 4) / el.scrollHeight);
          for (const c of kids) c.style.zoom = z.toFixed(3);
          if (z <= 0.6) break;
        }
        if (z === 1) for (const c of kids) c.style.zoom = '';
      }
    }
  }
  const fitAllSoon = () => { cancelAnimationFrame(fitAllQ); fitAllQ = requestAnimationFrame(() => setTimeout(fitAll, 30)); };
  addEventListener('resize', fitAllSoon);
  document.addEventListener('click', () => { setTimeout(fitAllSoon, 60); setTimeout(fitAllSoon, 400); }, true);
  const confirmSheet = (text, yes, fn) => sheet(`<p>${esc(text)}</p>`, [['Vazgeç', '', null], [yes, 'red', fn]]);

  /* ---- gizlilik politikası oyunun içinde açılır, "Oyuna dön" ile kapanır */
  function showPrivacy(src = 'gizlilik.html') {
    let el = $('#privacyView');
    if (!el) {
      el = document.createElement('div');
      el.id = 'privacyView';
      el.innerHTML = '<iframe title="Yasal bilgiler"></iframe>';
      document.body.appendChild(el);
    }
    const f = el.querySelector('iframe');
    if (!f.src.endsWith(src)) f.src = src;
    el.hidden = false;
  }
  const hidePrivacy = () => { const el = $('#privacyView'); if (el) el.hidden = true; };
  addEventListener('message', (e) => { if (e.data === 'okey:closePrivacy') hidePrivacy(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePrivacy(); });

  // Oyun sırasında bildirimler masanın ortasını kapatmaz: ıstakanın üstündeki şeritte kısa süre görünür
  function toast(text) {
    if (!$('#game').hidden && $('#overlay').hidden) {
      const tk = $('#ticker');
      flash.text = text; flash.until = Date.now() + 3200;
      tk.textContent = text; tk.classList.add('flash');
      clearTimeout(flash.timer);
      flash.timer = setTimeout(() => {
        flash.until = 0; tk.classList.remove('flash');
        if (snap && snap.game && !drag && !$('#game').hidden) renderGame();
      }, 3200);
      return;
    }
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  function showResult() {
    if (!snap || !snap.game || !snap.game.result) return;
    $('#toast').hidden = true;
    const r = snap.game.result, done = snap.status === 'matchEnd';
    if (done && snap.options.tourney) return tourneyResultSheet();
    const name = (i) => esc(snap.seats[i] ? snap.seats[i].name : '—');
    const rows = r.rows.map((row) => `<tr><td>${name(row.seat)}<div class="hand">${row.hand.map((id) => tileHtml(id)).join('')}</div></td>
      <td>${row.label}</td><td>${row.base}</td><td>${row.extra || ''}</td><td><b class="cu" data-seat="${row.seat}">${snap.totals[row.seat]}</b></td></tr>`).join('');
    const best = Math.min(...snap.totals);
    const winners = snap.totals.map((t, i) => (t === best ? name(i) : null)).filter(Boolean);
    const title = done
      ? (snap.options.esli ? teamTitle(name) : `Maçın galibi: ${winners.join(', ')}`)
      : r.winner === null ? 'Yerde taş bitti' : `${name(r.winner)} bitirdi!`;
    const host = snap.me === snap.host;
    const buttons = [['Masayı gör', '', () => toast('Sonuçlar ☰ menüsünde')]];
    if (done) {
      if (host) buttons.push(['Yeni maç', 'gold', () => {
        const err = snap.options.stake ? P.stakeError(prof, snap.options.stake, snap.options.table) : '';
        if (err) return toast(err);
        send('start');
      }]);
      buttons.push(['Ana menü', '', leave]);
    } else if (host) buttons.push(['Sonraki el', 'gold', () => send('next')]);
    sheet(`<h2>${title}</h2>${r.notes.length ? `<p class="note">${r.notes.join(' · ')}${r.notes.length === 1 && r.notes[0].endsWith('×' + r.mult) ? '' : ` (×${r.mult})`}</p>` : ''}
      <table><tr><th>Oyuncu</th><th></th><th>El</th><th>Ceza</th><th>Toplam</th></tr>${rows}</table>
      ${rewardHtml()}<p class="note">En az puan kazanır.${!done && !host ? ' Masa sahibi sonraki eli başlatacak.' : ''}</p>`, buttons, 'ressheet');
    // toplam puanlar eski değerden yeni değere sayarak gelir
    if (prevTotals && !calmFx()) document.querySelectorAll('.ressheet b.cu').forEach((b) => {
      const seat = Number(b.dataset.seat), from = prevTotals[seat], to = snap.totals[seat];
      if (from === undefined || from === to) return;
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / 1100), e = 1 - Math.pow(1 - k, 3);
        b.textContent = String(Math.round(from + (to - from) * e));
        if (k < 1 && b.isConnected) requestAnimationFrame(step);
      };
      b.textContent = String(from);
      requestAnimationFrame(step);
    });
    if (reward && reward.levelUps && reward.levelUps.length && !reward.lvShown) {
      reward.lvShown = true;
      const lv = Math.max(...reward.levelUps);
      setTimeout(() => levelFx(lv), 900);
    }
  }
  function teamTitle(name) {
    const a = snap.totals[0] + snap.totals[2], b = snap.totals[1] + snap.totals[3];
    if (a === b) return `Berabere: ${a} puan`;
    const [x, y, pts] = a < b ? [0, 2, a] : [1, 3, b];
    return `Kazanan takım: ${name(x)} & ${name(y)} (${pts})`;
  }

  const RULES = `<h2>Nasıl oynanır?</h2><ul>
    <li><b>Açmak:</b> Toplamı en az 101 olan perler (aynı renk ardışık 3+ taş, ya da farklı renk aynı sayı 3-4 taş) veya en az 5 çift.</li>
    <li><b>Istaka:</b> Perlerin arasında bir boşluk bırak. Geçerli perlerin altında yeşil çizgi çıkar. "Seri diz" senin için dizer.</li>
    <li><b>Sıra:</b> Yerden çek ya da soldakinin attığını al, sonra bir taş at. Yandan aldığın taşı o turda kullanmak zorundasın.</li>
    <li><b>İşlemek:</b> Açtıktan sonra taşı masadaki pere sürükle. Okeyin temsil ettiği taşı koyarsan okeyi alırsın.</li>
    <li><b>Okey:</b> Göstergenin bir üstü (★). Her taşın yerine geçer. ✿ sahte okeydir, okeyin kendi taşı sayılır.</li>
    <li><b>Bitirmek:</b> Açtıktan sonra son taşını atan bitirir (−101).</li>
    <li><b>Ceza:</b> Açamayan 202; açan elinde kalanların toplamı (çift açan ×2). Okey atmak, işlek atmak, elde okey kalmak 101. Okeyle, elden ya da çiftten bitmek her biri ×2.</li>
    <li><b>Hazard 101:</b> Her elde 3 hazard taşı seçilir: Zümrüt (+${E.HAZARD.kinds[0].add}), Safir (+${E.HAZARD.kinds[1].add}), Yakut (+${E.HAZARD.kinds[2].add}). Biri masaya her indiğinde ortalık çarpanı büyür (en çok ×${E.HAZARD.cap}). El sonunda herkesin puanı, bitirenin −101'i dahil, bu çarpanla çarpılır. Riziko: bitiremeyen oyuncunun elinde kalan her hazard taşı +${E.HAZARD.handPenalty} ceza.</li>
    <li><b>Turnuva:</b> 16 kişilik eleme. Her masada en az puanlı 2 oyuncu üst tura çıkar: Çeyrek final, Yarı final, Final. Finalde ilk 4'e çip ödülü.</li>
    <li><b>Sıralama:</b> Oynadıkça haftalık puan toplarsın. Hafta pazartesi 00:00'da yenilenir, sıralamana göre ödül alırsın.</li>
  </ul>`;

  function leave() {
    if (prof && snap && snap.options && snap.options.tourney && prof.tourney && snap.status !== 'matchEnd') {
      P.tourneyAbandon(prof);
      saveProfile();
      setTimeout(() => toast('Turnuvadan çekildin'), 50);
    }
    if (prof && prof.activeMatch && snap && snap.status !== 'lobby' && snap.status !== 'matchEnd') {
      const lost = P.abandonMatch(prof);
      saveProfile();
      if (lost) setTimeout(() => toast(`Masadan kalktın: ${P.fmt(lost)} çip giriş ücreti yandı`), 50);
    }
    send('leave');
    goHome();
  }

  // Oyun içi menü: butonun hemen altında açılan, alt alta sıralı küçük liste (oyunun üstüne pencere açmaz)
  function gameMenu(on) {
    const pop = $('#gamePop'), btn = $('#menuBtn');
    if (!pop || !btn) return;
    if (on && snap) {
      const mode = [snap.options.hazard ? 'Hazard 101' : 'Klasik 101', snap.options.tourney ? 'Turnuva' : ''].filter(Boolean).join(' · ');
      pop.querySelector('.gp-title').innerHTML = esc(mode) + (snap.code ? ` <small>Masa ${esc(snap.code)}</small>` : '');
      pop.querySelector('[data-gp="results"]').hidden = snap.status === 'playing';
      pop.querySelector('[data-gp="pause"]').hidden = !(conn && (!conn.online || snap.solo) && snap.status !== 'matchEnd');
      paintSound(); paintGfx(); paintFelt();
    }
    pop.hidden = !on;
    btn.setAttribute('aria-expanded', String(!!on));
    btn.classList.toggle('on', !!on);
    const hd = pop.closest('header'); if (hd) hd.classList.toggle('gpopen', !!on);
  }
  $('#menuBtn').onclick = (e) => { e.stopPropagation(); if (!snap) return; gameMenu($('#gamePop').hidden); };
  $('#gamePop').addEventListener('click', (e) => {
    e.stopPropagation();
    const row = e.target.closest('.setrow');
    if (row && !e.target.closest('button')) { const b = row.querySelector('button:not(.feltsw)'); if (b) b.click(); return; }
    const it = e.target.closest('[data-gp]');
    if (!it || !snap) return;
    gameMenu(false);
    const what = it.dataset.gp;
    if (what === 'rules') sheet(RULES, [['Kapat', 'gold', null]]);
    else if (what === 'results') showResult();
    else if (what === 'pause') {
      // sunucudaki botlu masa da beklemeye alınır: telefon ayrılınca botlar durur
      if (snap.solo) { const ss = store.get('okey.session'); if (ss) store.set('okey.solo', { code: ss.code, token: ss.token, options: snap.options }); store.del('okey.session'); }
      conn.close(); conn = null; snap = null; rackKey = ''; lastEvent = 0; shownResult = ''; show('menu');
    } else if (what === 'leave') {
      const fee = prof && prof.activeMatch && snap.status !== 'matchEnd' ? ` ${P.fmt(prof.activeMatch.paid)} çip giriş ücretin yanar.` : '';
      const tour = snap.options.tourney && prof && prof.tourney && snap.status !== 'matchEnd' ? ' Turnuvadan çekilmiş sayılırsın, giriş ücreti iade edilmez.' : '';
      confirmSheet((conn && conn.online ? 'Masadan kalkarsan yerine bot oynar.' : 'Bu oyun silinecek.') + fee + tour, 'Kalk', leave);
    }
  });
  document.addEventListener('click', () => { if (!$('#gamePop').hidden) gameMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#gamePop').hidden) gameMenu(false); });
  // Diğer oyunlar (Dört Renk, Tavla) için okeydeki oyun menüsünün aynısı: ses, müzik, düşük grafik, masa rengi,
  // kurallar, sonuçlar, ara ver, masadan kalk. host içine, menü düğmesinin altına açılır.
  function extMenu(btn, o = {}) {
    const host = o.host || (btn && btn.parentNode);
    if (!host) return;
    const old = host.querySelector(':scope > .xpop');
    if (old) { closeExtMenu(); return; }
    closeExtMenu();
    const pop = document.createElement('div');
    pop.className = 'xpop' + (o.align === 'right' ? ' right' : '');
    pop.setAttribute('role', 'menu');
    pop.setAttribute('aria-label', 'Oyun menüsü');
    pop.innerHTML = `<div class="gp-title">${esc(o.title || '')}${o.sub ? ` <small>${esc(o.sub)}</small>` : ''}</div>
      <div class="setrow"><span>Oyun sesleri</span><button type="button" class="chip sndbtn" data-x="snd"></button></div>
      <div class="setrow"><span>Müzik</span><button type="button" class="chip musbtn" data-x="mus"></button></div>
      <div class="setrow"><span>Düşük grafik</span><button type="button" class="chip gfxbtn" data-x="gfx"></button></div>
      <div class="setrow felt"><span>Masa rengi</span><div class="feltpick">${FELTS.map(([id, name]) => `<button type="button" class="feltsw fs-${id}" data-felt="${id}" aria-label="${name}" title="${name}"></button>`).join('')}</div></div>
      ${o.rules ? '<button type="button" class="setline" data-xg="rules">Kurallar</button>' : ''}
      ${o.results ? '<button type="button" class="setline" data-xg="results">Sonuçlar</button>' : ''}
      ${o.pause ? '<button type="button" class="setline" data-xg="pause">Ara ver</button>' : ''}
      ${o.leave ? '<button type="button" class="setout" data-xg="leave">Masadan kalk</button>' : ''}`;
    host.appendChild(pop);
    if (btn) { btn.classList.add('xon'); btn.setAttribute('aria-expanded', 'true'); extMenu.btn = btn; }
    paintSound(); syncMusic(); paintGfx(); paintFelt();
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const f = e.target.closest('.feltsw[data-felt]');
      if (f) { store.set('okey.felt', f.dataset.felt); paintFelt(); if (o.onFelt) o.onFelt(); return; }
      const x = e.target.closest('[data-x]');
      const row = e.target.closest('.setrow');
      const which = x ? x.dataset.x : row && !row.classList.contains('felt') ? (row.querySelector('[data-x]') || {}).dataset.x : null;
      if (which === 'snd') return toggleSound();
      if (which === 'mus') return toggleMusic();
      if (which === 'gfx') { toggleGfx(); if (o.onGfx) o.onGfx(); return; }
      const it = e.target.closest('[data-xg]');
      if (!it) return;
      closeExtMenu();
      const fn = o[it.dataset.xg];
      if (typeof fn === 'function') fn();
    });
  }
  function closeExtMenu() {
    document.querySelectorAll('.xpop').forEach((x) => x.remove());
    if (extMenu.btn) { extMenu.btn.classList.remove('xon'); extMenu.btn.setAttribute('aria-expanded', 'false'); extMenu.btn = null; }
  }
  document.addEventListener('click', (e) => { if (document.querySelector('.xpop') && !e.target.closest('.xpop') && !(extMenu.btn && extMenu.btn.contains(e.target))) closeExtMenu(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeExtMenu(); });
  function showScores() {
    const n = (i) => esc(snap.seats[i] ? snap.seats[i].name : '—');
    const me = snap.game ? snap.game.me : snap.me;
    const picOf = (i) => (i === me ? myPic() : snap.seats[i] ? snap.seats[i].pic : -1);
    const head = [0, 1, 2, 3].map((i) => `<th${i === me ? ' class="me"' : ''}><span class="sh">${avatar(snap.seats[i] && snap.seats[i].name, i, picOf(i))}${n(i)}</span></th>`).join('');
    const rows = snap.history.map((r, k) => `<tr><td>${k + 1}. el</td>${r.map((v, i) => `<td${i === me ? ' class="me"' : ''}>${v}</td>`).join('')}</tr>`).join('')
      || '<tr><td colspan="5" class="note">Henüz biten el yok</td></tr>';
    const live = snap.game && snap.game.phase === 'playing'
      ? `<tr class="live"><td>${snap.round}. el (sürüyor)</td>${snap.game.players.map((p, i) => `<td${i === me ? ' class="me"' : ''}>${p.penalty ? '+' + p.penalty : '–'}</td>`).join('')}</tr>` : '';
    const best = Math.min(...snap.totals);
    const anyDone = snap.history.length > 0;
    const tot = snap.totals.map((t, i) => `<td class="${i === me ? 'me ' : ''}${t === best ? 'lead' : ''}">${t === best && anyDone ? '<i class="crown" aria-label="Önde">♛</i>' : ''}${t}</td>`).join('');
    const teams = snap.options.esli
      ? `<p class="note">Takım A (${n(0)} &amp; ${n(2)}): <b>${snap.totals[0] + snap.totals[2]}</b> · Takım B (${n(1)} &amp; ${n(3)}): <b>${snap.totals[1] + snap.totals[3]}</b></p>` : '';
    sheet(`<h2>Skor tablosu</h2><div class="scroll"><table class="scores"><tr><th></th>${head}</tr>${rows}${live}<tr class="total"><td>Toplam</td>${tot}</tr></table></div>${teams}
      <p class="note">${snap.round}/${snap.options.rounds}. el · ${snap.options.yardimli ? 'Yardımlı' : 'Yardımsız'} mod${snap.seats && snap.seats.some((s) => s && s.bot) ? ` · ${BOT_NAMES[snap.options.bot] || 'Orta'} botlar` : ''} · en az puan kazanır</p>`, [['Kapat', 'gold', null]]);
  }
  $('#scoreBtn').onclick = showScores;
  $('#reactBtn').onclick = () => ($('#reactions').hidden = !$('#reactions').hidden);
  for (const emoji of ['👏', '😂', '😎', '🔥', '🤔', '😡']) {
    const b = document.createElement('button');
    b.textContent = emoji;
    b.onclick = () => { $('#reactions').hidden = true; send('react', { emoji }); toast(emoji); };
    $('#reactions').appendChild(b);
  }

  /* ---------- sohbet ---------- */
  let chatSeen = 0, chatLast = 0, chatOpen = false, chatCh = 'all', chatPrimed = false;
  const QUICK = ['Selam 👋', 'Hadi!', 'Güzel oyun', 'Bekle biraz', 'Şansa bak 😂', 'Tebrikler 👏'];
  for (const q of QUICK) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = q;
    b.onclick = () => sendChat(q);
    $('#quick').appendChild(b);
  }
  function syncChat(list) {
    const latest = list.length ? list[list.length - 1].n : 0;
    if (latest < chatLast) chatSeen = 0;
    for (const m of list) {
      if (m.n <= chatLast || !snap || !chatPrimed) continue;
      if (m.seat === snap.me) continue;
      bubbles[m.seat] = { text: m.text.length > 40 ? m.text.slice(0, 38) + '…' : m.text, until: Date.now() + 4000, fr: m.fr || 'sade' };
      setTimeout(() => snap && snap.game && !drag && renderPlayers(), 4100);
    }
    chatPrimed = true;
    chatLast = latest;
    if (chatOpen) chatSeen = latest;
    const unread = list.filter((m) => m.n > chatSeen && m.seat !== snap.me).length;
    for (const d of document.querySelectorAll('#chatBtn .dot, #lobbyChat .dot')) {
      d.hidden = !unread;
      d.textContent = unread > 9 ? '9+' : unread;
    }
    const esli = !!(snap.options && snap.options.esli);
    $('#chatTabs').hidden = !esli;
    if (!esli) chatCh = 'all';
    for (const b of document.querySelectorAll('#chatTabs button')) b.classList.toggle('on', b.dataset.ch === chatCh);
    $('#chatInput').placeholder = chatCh === 'team' ? 'Takımına yaz…' : 'Herkese yaz…';
    const shown = list.filter((m) => (m.ch || 'all') === chatCh && !(prof && P0.isBlocked(prof, m.fc)));
    const log = $('#chatLog');
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.innerHTML = shown.length
      ? shown.map((m) => `<div class="msg fr-${esc(m.fr || 'sade')}${m.seat === snap.me ? ' me' : ''}${m.ch === 'team' ? ' team' : ''}${m.fc && m.seat !== snap.me ? ' act" data-n="' + m.n : ''}"><small>${m.ch === 'team' ? 'Takım · ' : ''}${esc(m.name)}</small>${esc(m.text)}</div>`).join('')
      : `<p class="empty">${chatCh === 'team' ? 'Takım kanalı boş. Burayı sadece eşin görür.' : 'Henüz mesaj yok. İlk mesajı sen yaz!'}</p>`;
    if (atBottom || chatOpen) log.scrollTop = log.scrollHeight;
  }
  function openChat() {
    chatOpen = true;
    $('#chatPanel').hidden = false;
    $('#reactions').hidden = true;
    if (snap) syncChat(snap.chat || []);
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
  }
  function closeChat() {
    chatOpen = false;
    $('#chatPanel').hidden = true;
    $('#chatInput').blur();
  }
  function sendChat(text) {
    text = text.trim();
    if (!text) return;
    send('chat', { text, channel: chatCh });
    $('#chatInput').value = '';
    progress('chat');
  }
  $('#chatBtn').onclick = () => (chatOpen ? closeChat() : openChat());
  $('#lobbyChat').onclick = () => (chatOpen ? closeChat() : openChat());
  $('#chatClose').onclick = closeChat;
  $('#chatTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ch]');
    if (!b) return;
    chatCh = b.dataset.ch;
    if (snap) syncChat(snap.chat || []);
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
  });
  $('#chatForm').onsubmit = (e) => { e.preventDefault(); sendChat($('#chatInput').value); };
  $('#chatPanel').addEventListener('pointerdown', (e) => e.stopPropagation());
  // Başka oyuncunun mesajına dokununca: engelle ya da şikayet et
  $('#chatLog').addEventListener('click', (e) => {
    const el = e.target.closest('.msg.act[data-n]');
    if (!el || !snap) return;
    const m = (snap.chat || []).find((x) => String(x.n) === el.dataset.n);
    if (!m || !m.fc) return;
    sheet(`<h2>${esc(m.name)}</h2><p class="note rp-quote">“${esc(m.text)}”</p>
      <div class="pc-acts"><button type="button" class="btn" data-act="pblock" data-fc="${esc(m.fc)}" data-name="${esc(m.name)}">🚫 Engelle</button>
      <button type="button" class="btn" data-act="preport" data-fc="${esc(m.fc)}" data-name="${esc(m.name)}" data-n="${esc(String(m.n))}">⚑ Şikayet et</button></div>`,
    [['Kapat', '', null]]);
  });

  /* ---------- lobi ---------- */
  function renderLobby() {
    const host = snap.me === snap.host;
    $('#lobbyCode').textContent = snap.code;
    const o = snap.options;
    const felt = '<div class="felt" aria-hidden="true"><span class="fl-logo">ALAZ</span><small>101 Okey</small><span class="fl-tiles"><i></i><i></i><i></i></span></div>';
    $('#seats').innerHTML = felt + snap.seats.map((s, i) => {
      const team = o.esli ? `<em class="team">${i % 2 ? 'B' : 'A'}</em>` : '';
      const cls = `seat s${i}${i === snap.me ? ' me' : ''}${s ? '' : ' free'}${o.esli ? (i % 2 ? ' team-b' : ' team-a') : ''}`;
      if (!s) return `<button type="button" class="${cls}" data-sit="${i}" aria-label="${i + 1}. koltuğa otur"><span class="sav"><i class="av plus" aria-hidden="true">+</i>${team}</span><span class="snm"><b>Otur</b><small>boşsa bot</small></span></button>`;
      const st = i === snap.me ? 'sen' : s.bot ? 'bot' : i === snap.host ? 'masa sahibi' : s.connected ? 'hazır' : 'koptu';
      const live = s.bot || s.connected ? ' on' : '';
      const crown = i === snap.host ? '<span class="crown" title="Masa sahibi" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg></span>' : '';
      return `<div class="${cls}"${pkOf(s) ? ` data-pk="${pkOf(s)}"` : ''}><span class="sav">${avatar(s.name, i, s.pic)}<i class="sdot${live}"></i>${crown}${team}</span><span class="snm"><b>${esc(s.name)}</b><small>${s.level ? 'Sv ' + s.level + ' · ' : ''}${st}</small></span></div>`;
    }).join('');
    $('#oRounds').value = o.rounds; $('#oTime').value = o.turnTime; $('#oBot').value = o.bot || 'orta';
    $('#oStake').value = String(o.stake ? (o.table >= 0 ? o.table + 1 : (P.STAKES.indexOf(P.tierFor(o.stake)) + 1)) : 0);
    paintFee(o);
    $('#oKat').checked = o.katlamali; $('#oEs').checked = o.esli; $('#oHaz').checked = !!o.hazard; $('#oMode').value = o.yardimli ? '1' : '0';
    $('#opts').disabled = !host;
    $('#startBtn').hidden = !host;
    $('#lobbyNote').textContent = host ? 'Boş koltuklara bot oturur. Arkadaşların sonradan gelirse botun yerine geçer.' : 'Masa sahibinin başlatması bekleniyor…';
    const st = o.stake ? P.tierFor(o.stake, o.table) : null;
    $('#lobbyCode').dataset.table = (st ? st.name : 'Serbest masa') + (o.hazard ? ' · Hazard 101' : '');

    $('#lpHost').textContent = host ? '' : 'Yalnızca masa sahibi değiştirir';
    paintOptCtl();
  }
  // Lobi ayarları: kısa seçimler bölmeli düğme, uzun listeler ‹ › adımlayıcı olur (asıl select gizli kalır, değişiklik onun üzerinden gider)
  (function optCtl() {
    const fire = (sel) => sel.dispatchEvent(new Event('change', { bubbles: true }));
    for (const id of ['oMode', 'oBot']) {
      const sel = $('#' + id), seg = document.createElement('div');
      seg.className = 'seg'; seg.dataset.for = id; seg.setAttribute('role', 'radiogroup');
      seg.innerHTML = [...sel.options].map((op) => `<button type="button" role="radio" data-v="${esc(op.value)}">${esc(op.textContent)}</button>`).join('');
      seg.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b || sel.disabled || $('#opts').disabled) return; e.preventDefault(); if (sel.value !== b.dataset.v) { sel.value = b.dataset.v; fire(sel); paintOptCtl(); } });
      sel.classList.add('ctl-hid'); sel.after(seg);
    }
    for (const id of ['oRounds', 'oTime']) {
      const sel = $('#' + id), st = document.createElement('div');
      st.className = 'stepper'; st.dataset.for = id;
      st.innerHTML = '<button type="button" data-d="-1" aria-label="Azalt">‹</button><output></output><button type="button" data-d="1" aria-label="Artır">›</button>';
      st.addEventListener('click', (e) => { const b = e.target.closest('button[data-d]'); if (!b || $('#opts').disabled) return; e.preventDefault(); const k = sel.selectedIndex + Number(b.dataset.d); if (k < 0 || k >= sel.options.length) return; sel.selectedIndex = k; fire(sel); paintOptCtl(); });
      sel.classList.add('ctl-hid'); sel.after(st);
    }
  })();
  function paintOptCtl() {
    for (const seg of document.querySelectorAll('#opts .seg')) { const v = $('#' + seg.dataset.for).value; for (const b of seg.children) { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } }
    for (const st of document.querySelectorAll('#opts .stepper')) { const sel = $('#' + st.dataset.for), k = sel.selectedIndex; st.querySelector('output').textContent = sel.options[k] ? sel.options[k].textContent : ''; st.children[0].disabled = k <= 0; st.children[2].disabled = k >= sel.options.length - 1; }
  }
  if (window.__fx) { window.__fx.lobby = (s) => { snap = s; show('lobby'); renderLobby(); }; window.__fx.lobbyOff = () => { snap = null; show('setup'); }; }
  // Masa sahibi, masanın sınırları içinde giriş ücretini kendi seçer
  function paintFee(o) {
    const row = $('#oFeeRow');
    const t = o.stake ? P.tierFor(o.stake, o.table) : null;
    row.hidden = !t;
    if (!t) return;
    const host = snap.me === snap.host;
    const top = host ? P.feeMax(t, prof ? prof.chips : t.entry) : o.stake;
    const r = $('#oFee');
    r.min = t.entry; r.max = Math.max(top, o.stake); r.step = t.step; r.value = o.stake;
    r.disabled = !host || r.max === r.min;
    $('#oFeeVal').textContent = `${fmt(o.stake)} çip · kazanana ${o.hazard ? '× ortalık' : fmt(o.stake * 4)}`;
  }
  slideRange($('#oFee'));
  $('#oFee').addEventListener('input', () => { $('#oFeeVal').textContent = `${fmt(Number($('#oFee').value))} çip · kazanana ${$('#oHaz') && $('#oHaz').checked ? '× ortalık' : fmt(Number($('#oFee').value) * 4)}`; });
  $('#opts').onchange = () => {
    const ti = Number($('#oStake').value) - 1, T = P.STAKES[ti];
    let stake = 0;
    if (T) stake = P.clampStake(T, snap.options.table === ti ? Number($('#oFee').value) || snap.options.stake : T.entry);
    const err = stake ? P.stakeError(prof, stake, ti) : '';
    if (err) { toast(err); return renderLobby(); }
    send('options', { options: { stake, table: T ? ti : -1, rounds: Number($('#oRounds').value), turnTime: Number($('#oTime').value), bot: $('#oBot').value, katlamali: $('#oKat').checked, esli: $('#oEs').checked, hazard: $('#oHaz').checked, yardimli: $('#oMode').value === '1' } });
  };
  $('#startBtn').onclick = () => send('start');
  $('#seats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sit]');
    if (b) send('sit', { seat: Number(b.dataset.sit) });
  });
  $('#autoAddBtn').onclick = async () => {
    const r = await send('autoAdd');
    if (r && r.ok) toast(`${r.count} taş işlendi`);
  };
  $('#lobbyLeave').onclick = leave;
  $('#share').onclick = async () => {
    const url = `${SITE}?oda=${snap.code}`;
    try {
      if (navigator.share) return await navigator.share({ title: 'ALAZ 101 Okey', text: `ALAZ 101 Okey masama gel! Kod: ${snap.code}`, url });
      await navigator.clipboard.writeText(url);
      toast('Bağlantı kopyalandı');
    } catch (e) {
      if (e.name === 'AbortError') return;
      $('#shareUrl').hidden = false;
      $('#shareUrl').value = url;
      $('#shareUrl').select();
    }
  };

  /* ---------- hesap, menü, çip ekonomisi ---------- */
  const fmt = P.fmt;
  // ?oyun=tavla ya da ?oyun=kart ile gelen davetler o oyunun ekranında açılır (oyun-online.js)
  const invite = OFFLINE || /^(tavla|kart)$/.test(new URLSearchParams(location.search).get('oyun') || '') ? null : new URLSearchParams(location.search).get('oda');
  const myName = () => (prof ? prof.name : 'Oyuncu');
  const saveProfile = () => { if (prof) store.set('okey.profile', prof); renderMenu(); };
  const myLevel = () => P.levelInfo(prof.xp).level;
  const myPic = () => (prof ? P.cleanPic(prof.pic) : -1);
  const namePic = (n) => { let h = 3; for (const c of String(n)) h = (h * 37 + c.charCodeAt(0)) % 9973; return h % 12; };
  const homeMode = () => {
    const el = document.querySelector('input[name=homeMode]:checked');
    const v = !el || el.value === '1';
    store.set('okey.mode', v ? 1 : 0);
    return v;
  };
  if (store.get('okey.mode') === 0) document.querySelector('input[name=homeMode][value="0"]').checked = true;
  const BOT_NAMES = { kolay: 'Kolay', orta: 'Orta', zor: 'Zor' };
  const botLevel = () => {
    const el = document.querySelector('input[name=botLevel]:checked');
    const v = el && BOT_NAMES[el.value] ? el.value : 'orta';
    store.set('okey.bot', v);
    return v;
  };
  { const sv = store.get('okey.bot'); const el = BOT_NAMES[sv] && document.querySelector(`input[name=botLevel][value="${sv}"]`); if (el) el.checked = true; }

  function renderMenu() {
    if (!prof) return;
    const li = P.levelInfo(prof.xp);
    $('#meBtn').innerHTML = `${avatar(prof.name, 0, myPic())}<span class="who"><b>${esc(prof.name)}</b><span class="xpbar"><i style="width:${Math.round(li.pct * 100)}%"></i></span><small>${li.title} · ${li.into}/${li.need} XP</small></span><span class="lvbadge" aria-label="Seviye ${li.level}">${li.level}</span>`;
    $('#chipsNum').textContent = fmt(prof.chips);
    $('#gemsNum').textContent = fmt(prof.gems);
    paintMissionDot();
    $('#dailyDot').hidden = !P.dailyStatus(prof, Date.now()).ready;
    paintAdDot();
    $('#friendDot').hidden = !(reqs.length || Object.values(friendInfo).some((f) => f && f.room));
    const saved = savedGame(), so = (saved && saved.options) || {};
    $('#modeClassic').classList.toggle('resume', !!saved && !so.hazard && !so.tourney);
    $('#modeHazard').classList.toggle('resume', !!saved && !!so.hazard && !so.tourney);
    P.weekRoll(prof, Date.now());
    $('#tourneyHint').textContent = prof.tourney ? `${P.T_STAGES[prof.tourney.stage]} · devam et` : `${P.TOURNEYS.length} kupa açık · 16 kişi`;
    $('#modeTourney').classList.toggle('active', !!prof.tourney);
    $('#rankHint').textContent = `${prof.weekRank ? prof.weekRank + '. sıra · ' : ''}${fmt(prof.week.pts)} haftalık puan`;
    paintSound();
    tickWheel();
  }

  /* ---------- günlük çark ---------- */
  // Görünüm: siyah-altın casino çarkı. 12 dilim aynı: çipler düşükten yükseğe, 4. ve 9. dilim nadir Elmas (safir mavi).
  // Dilimler sırayla altın ve siyah; Elmas dilimleri safir; en büyük ödülde taç ikonu.
  const WHEEL_KIND = P.WHEEL.map((v, i) => (P.WHEEL_GEM[i] ? 's' : i % 2 ? 'k' : 'g'));    // g altın, k siyah, s safir
  const WHEEL_COL = WHEEL_KIND.map((k) => ({ g: '#e9b949', k: '#16110a', s: '#1f5fd0' })[k]); // gösterge renkleri
  const gemGlyph = (x, y, rot, s) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M-6 -5h12l4 5-10 11-10-11z" fill="#bff1ff" stroke="#0b2a4a" stroke-width="1.2"/><path d="M-10 0h20M-6 -5l2 5 4-5 4 5 2-5M-4 0l4 11 4-11" fill="none" stroke="#3aa6e0" stroke-width="1"/></g>`;
  // Çip yığını (dilim ikonu): üst üste üç çip
  const chipGlyph = (x, y, rot, s, dark) => {
    const f = dark ? '#ffd76e' : '#2a1804', e = dark ? '#7a5110' : '#a8761e', t = dark ? '#fff1c2' : '#5a3a08';
    let g = '';
    for (let j = 0; j < 3; j++) g += `<ellipse cx="0" cy="${4 - j * 3.6}" rx="7" ry="2.6" fill="${e}"/><ellipse cx="0" cy="${3 - j * 3.6}" rx="7" ry="2.6" fill="${f}" stroke="${e}" stroke-width=".7"/>`;
    return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${g}<ellipse cx="0" cy="-4.2" rx="3.4" ry="1.2" fill="none" stroke="${t}" stroke-width=".8"/></g>`;
  };
  const crownPath = 'M-10 5L-12 -6L-5.5 -0.5L0 -9L5.5 -0.5L12 -6L10 5Z';
  const crownGlyph = (x, y, rot, s) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="${crownPath}" fill="url(#wgg)" stroke="#5a3a08" stroke-width="1"/><rect x="-10" y="5" width="20" height="3.2" rx="1" fill="url(#wgg)" stroke="#5a3a08" stroke-width=".8"/><circle cx="0" cy="-9" r="1.8" fill="#e0493e"/><circle cx="-12" cy="-6" r="1.4" fill="#bff1ff"/><circle cx="12" cy="-6" r="1.4" fill="#bff1ff"/></g>`;
  const kfmt = (n) => (n >= 1000 ? String(n / 1000).replace('.', ',') + 'K' : String(n));
  const pol = (deg, r) => { const a = (deg * Math.PI) / 180; return [(r * Math.cos(a)).toFixed(2), (r * Math.sin(a)).toFixed(2)]; };
  // Dilim boyaları (p: kimlik öneki; büyük çark '' , menüdeki küçük çark 'm')
  const wheelDefs = (p, r = 96) => `<radialGradient id="wg${p}" cx="0" cy="0" r="${r}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#7a4c0c"/><stop offset=".38" stop-color="#c9902c"/><stop offset=".72" stop-color="#ffe08a"/><stop offset=".9" stop-color="#f3c656"/><stop offset="1" stop-color="#b07a1c"/></radialGradient>
    <radialGradient id="wk${p}" cx="0" cy="0" r="${r}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#000"/><stop offset=".6" stop-color="#15110b"/><stop offset=".92" stop-color="#2c2416"/><stop offset="1" stop-color="#0c0905"/></radialGradient>
    <radialGradient id="ws${p}" cx="0" cy="0" r="${r}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#050f2a"/><stop offset=".55" stop-color="#133a8a"/><stop offset=".9" stop-color="#3f8ef0"/><stop offset="1" stop-color="#0d2a66"/></radialGradient>
    <linearGradient id="wgg${p}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4c4"/><stop offset=".5" stop-color="#f2c450"/><stop offset="1" stop-color="#b37a18"/></linearGradient>`;
  // Dilimler: üstten saat yönünde, düşükten yükseğe
  function wheelSlices(R, labels, p = '') {
    const n = P.WHEEL.length, step = 360 / n;
    let out = '';
    for (let i = 0; i < n; i++) {
      const a0 = -90 + step * i, a1 = a0 + step, mid = a0 + step / 2, k = WHEEL_KIND[i];
      const [x0, y0] = pol(a0, R), [x1, y1] = pol(a1, R);
      out += `<path data-s="${i}" class="wsl" d="M0 0L${x0} ${y0}A${R} ${R} 0 0 1 ${x1} ${y1}Z" fill="url(#w${k}${p})" stroke="#f5d27a" stroke-width="${labels ? 1.1 : 0.9}"/>`;
      if (!labels) continue;
      const flip = Math.cos((mid * Math.PI) / 180) < 0, rot = flip ? mid + 180 : mid;
      const [tx, ty] = pol(mid, R * 0.555), [ix, iy] = pol(mid, R * 0.865);
      const ink = k === 'g' ? '#2a1604' : k === 's' ? '#e6f7ff' : 'url(#wgg)';
      const top = i === n - 1;                                   // en büyük ödül
      if (k === 's') out += gemGlyph(ix, iy, mid + 90, 0.7);
      else if (top) out += crownGlyph(ix, iy, mid + 90, 0.62);
      else out += chipGlyph(ix, iy, mid + 90, 0.78, k === 'k');
      const lbl = k === 's' ? `<tspan x="0" dy="-3.6">${P.WHEEL[i]}</tspan><tspan x="0" dy="10" font-size="6.4" letter-spacing="1">ELMAS</tspan>` : fmt(P.WHEEL[i]);
      out += `<text transform="translate(${tx} ${ty}) rotate(${rot})" fill="${ink}" text-anchor="middle" dominant-baseline="central" font-size="${k === 's' ? 13 : 9.4}" font-weight="800" letter-spacing=".2" font-family="Sora, system-ui, sans-serif"${k === 'g' ? ' stroke="rgba(255,240,190,.55)" stroke-width=".5" paint-order="stroke"' : ''}>${lbl}</text>`;
    }
    if (labels) {                                                // dilim aralarındaki altın çiviler: ibre bunlara çarpar
      for (let i = 0; i < n; i++) { const [x, y] = pol(-90 + step * i, R - 3.2); out += `<circle cx="${x}" cy="${y}" r="2.3" fill="url(#wgg)" stroke="#5a3a08" stroke-width=".6"/>`; }
      out += `<circle r="${R}" fill="none" stroke="#3a2606" stroke-width="1.4"/>`;
    }
    return out;
  }
  // Sabit çerçeve: metalik altın halka ve yanıp sönen ampuller (çarkla dönmez)
  function wheelFrame() {
    let bulbs = '';
    for (let i = 0; i < 24; i++) {
      const [x, y] = pol(i * 15 - 90, 102);
      bulbs += `<g class="wb ${i % 2 ? 'b' : 'a'}" transform="translate(${x} ${y})"><circle r="3.6" fill="#5a3b0c"/><circle class="on" r="7" fill="url(#wbh)"/><circle class="on" r="3.1" fill="url(#wbl)"/></g>`;
    }
    return `<svg class="wframe" viewBox="-112 -112 224 224" aria-hidden="true"><defs>
      <linearGradient id="wfr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c0"/><stop offset=".22" stop-color="#e2ac3c"/><stop offset=".45" stop-color="#8a5a12"/><stop offset=".62" stop-color="#f6d27a"/><stop offset=".82" stop-color="#a8701a"/><stop offset="1" stop-color="#ffe7a0"/></linearGradient>
      <linearGradient id="wfr2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".5" stop-color="#9a6514"/><stop offset="1" stop-color="#f3cc6a"/></linearGradient>
      <radialGradient id="wbl"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fff3b0"/><stop offset="1" stop-color="#ffb52e"/></radialGradient>
      <radialGradient id="wbh"><stop offset="0" stop-color="rgba(255,230,140,.85)"/><stop offset=".5" stop-color="rgba(255,200,80,.3)"/><stop offset="1" stop-color="rgba(255,190,60,0)"/></radialGradient></defs>
      <circle r="111" fill="#0b0804"/><circle r="109" fill="none" stroke="url(#wfr)" stroke-width="3"/>
      <circle r="102" fill="none" stroke="url(#wfr)" stroke-width="13"/><circle r="102" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="5"/>
      <circle r="95.2" fill="none" stroke="url(#wfr2)" stroke-width="2.4"/><circle r="93.6" fill="#050403"/>${bulbs}</svg>`;
  }
  function wheelSvg() {
    return `<svg id="wheelSvg" class="wheel" viewBox="-112 -112 224 224" aria-hidden="true"><defs>${wheelDefs('')}</defs>${wheelSlices(93, true)}</svg>`;
  }
  // Ortadaki taçlı ALAZ OKEY göbeği ve ışık parlaması (dönmez)
  function wheelHub() {
    return `<svg class="whub" viewBox="-112 -112 224 224" aria-hidden="true"><defs>
      <radialGradient id="wgl" cx="-30" cy="-60" r="120" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="rgba(255,255,255,.22)"/><stop offset=".55" stop-color="rgba(255,255,255,.04)"/><stop offset="1" stop-color="rgba(255,255,255,0)"/></radialGradient>
      <radialGradient id="whb" cx="-6" cy="-10" r="34" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2a2218"/><stop offset="1" stop-color="#030201"/></radialGradient></defs>
      <circle r="93" fill="url(#wgl)"/>
      <circle r="29" fill="#000" opacity=".45" cy="2.5"/><circle r="28" fill="url(#wfr)"/><circle r="24.5" fill="url(#whb)" stroke="#3a2606" stroke-width="1"/>
      <g transform="translate(0 -11.5) scale(.62)"><path d="${crownPath}" fill="url(#wfr)" stroke="#3a2606" stroke-width="1"/><rect x="-10" y="5" width="20" height="3.2" rx="1" fill="url(#wfr)"/><circle cx="0" cy="-9" r="1.9" fill="#e0493e"/></g>
      <text y="2" fill="url(#wfr)" text-anchor="middle" dominant-baseline="central" font-size="11.5" font-weight="800" letter-spacing=".8" font-family="Sora, system-ui, sans-serif">ALAZ</text>
      <text y="12.5" fill="#f2cd84" text-anchor="middle" dominant-baseline="central" font-size="5.6" font-weight="700" letter-spacing="2.4" font-family="Sora, system-ui, sans-serif">OKEY</text></svg>`;
  }
  // Üstteki altın ibre: ucu aşağıda, tepesinde yakut; tık anında geri esner
  const wheelPointer = () => `<svg class="wpointer" viewBox="-20 -12 40 50" aria-hidden="true"><path d="M-15 -4Q0 -12 15 -4L2.4 34Q0 38 -2.4 34Z" fill="url(#wfr)" stroke="#3a2606" stroke-width="1.4"/><path d="M-9 -2L0 28L3 -3Z" fill="rgba(255,255,255,.35)"/><circle cy="-2" r="5.2" fill="#3a2606"/><circle cy="-2" r="4" fill="#d8352b"/><circle cx="-1.3" cy="-3.3" r="1.3" fill="#ffb3a8"/></svg>`;
  const hms = (ms) => { const t = Math.ceil(ms / 1000); return [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60].map((n) => String(n).padStart(2, '0')).join(':'); };
  let spinning = false, wheelDone = false;
  function tickWheel() {
    if (!prof) return;
    const st = P.wheelStatus(prof, Date.now());
    const b = $('#wheelBtn');
    if (document.hidden) return;
    b.classList.toggle('ready', st.ready);
    setText($('#wheelState'), st.ready ? 'Hazır!' : hms(st.wait));
    const cd = $('#wheelCd'), sb = $('#spinBtn');
    setText(cd, st.ready || spinning ? '' : `Sonraki çark ${hms(st.wait)} sonra`);
    if (sb && !spinning && !wheelDone) { sb.disabled = !st.ready; sb.textContent = st.ready ? 'ÇARKI ÇEVİR' : 'Bekle'; }
  }
  function wheelSheet() {
    if (!prof) return;
    spinning = false; wheelDone = false;
    const legend = P.WHEEL.map((v, i) => `<span class="${P.WHEEL_GEM[i] ? 'gm' : ''} k-${WHEEL_KIND[i]}" style="--c:${WHEEL_COL[i]}"><i></i>${P.WHEEL_GEM[i] ? `${v} Elmas` : fmt(v)}</span>`).join('');
    sheet(`<button type="button" class="x wclose" data-act="close" aria-label="Kapat">✕</button>
      <div class="wheelbox">
        <div class="wheelwrap"><i class="wswirl"></i><i class="wspark s1"></i><i class="wspark s2"></i><i class="wspark s3"></i><i class="wspark s4"></i><i class="wspark s5"></i>${wheelFrame()}${wheelSvg()}${wheelHub()}${wheelPointer()}</div>
        <div class="wside">
          <h2>Günlük çark</h2>
          <p class="note">24 saatte bir çevir, ${fmt(P.WHEEL_CHIPS[0])} ile ${fmt(P.WHEEL_CHIPS[P.WHEEL_CHIPS.length - 1])} çip arası hediye kazan. Mavi dilimler nadir çıkar ve Elmas verir.</p>
          <div class="wlegend">${legend}</div>
          <div id="wheelMsg" class="wmsg" aria-live="polite"></div>
          <div id="wheelCd" class="note"></div>
          <button id="spinBtn" type="button" class="btn gold big wspin">ÇARKI ÇEVİR</button>
        </div>
      </div>`, [], 'wheelsheet');
    $('#spinBtn').onclick = doSpin;
    tickWheel();
    const st = P.wheelStatus(prof, Date.now());
    $('#wheelMsg').textContent = st.ready ? 'Bugünkü hakkın hazır. Bol şans!' : 'Bugünkü çarkı çevirdin.';
  }
  // Çark sesi: ibrenin önünden geçen her dilimde bir tık; çark yavaşladıkça tıklar seyrekleşir
  let wheelTickN = 0;
  function wheelTicks(el, step) {
    const ang = () => { const m = getComputedStyle(el).transform; if (!m || m === 'none') return 0; const v = m.slice(m.indexOf('(') + 1, -1).split(',').map(Number); return (Math.atan2(v[1], v[0]) * 180 / Math.PI + 360) % 360; };
    let prev = ang(), total = 0, count = 0, last = performance.now(), hitAt = -1e9;
    const t0 = last, ptr = document.querySelector('.wpointer');
    (function frame() {
      const now = performance.now();
      if (!spinning || now - t0 > 6800) { if (ptr) ptr.style.transform = ''; return; }
      const a = ang(); total += (a - prev + 360) % 360; prev = a;
      const c = Math.floor(total / step), k = Math.min(c - count, 6), dt = Math.min((now - last) / 1000, 0.12);
      for (let j = 0; j < k; j++) { const at = (dt * j) / k; tone(1900, at, 0.03, 0.05, 'square'); tone(900, at, 0.04, 0.04, 'triangle'); }
      if (c > count) hitAt = now;
      // ibre çiviye çarpınca geri esner, sonra yerine döner; hızlıyken titrer, yavaşlayınca her çivide belirgin sekme
      if (ptr) { const kick = Math.max(0, 1 - (now - hitAt) / 140); ptr.style.transform = `translateX(-50%) rotate(${(-22 * kick).toFixed(1)}deg)`; }
      wheelTickN += c - count; count = c; last = now;
      requestAnimationFrame(frame);
    })();
  }
  // Çark durunca kazanma çanı
  function winChime() {
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.08, 0.42, 0.07, 'triangle'));
    tone(2093, 0.34, 0.7, 0.035);
  }
  async function doSpin() {
    if (spinning || wheelDone || !prof) return;
    let r;
    if (OFFLINE) {
      r = P0.wheelSpin(prof, Date.now());
      if (!r) return tickWheel();
      store.set('okey.profile', prof);
    } else {
      spinning = true;
      $('#spinBtn').disabled = true; $('#spinBtn').textContent = 'Bağlanıyor…';
      const res = await serverCall('api/wheel');
      spinning = false;
      if (!res.result) {
        $('#spinBtn').disabled = false; $('#spinBtn').textContent = 'ÇARKI ÇEVİR';
        const msg = $('#wheelMsg'); if (msg) msg.textContent = res.error || 'Çark şu an çevrilemedi.';
        return tickWheel();
      }
      r = res.result;                             // çip sunucuda yazıldı; kapatılsa bile kaybolmaz
    }
    spinning = true;
    unlockAudio();
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = 360 / P.WHEEL.length, jitter = (Math.random() - 0.5) * step * 0.6;
    const deg = 360 * 7 + (360 - (step * r.index + step / 2)) + jitter;
    const el = $('#wheelSvg'), wrap = $('.wheelwrap');
    $('#spinBtn').disabled = true; $('#spinBtn').textContent = 'Dönüyor…';
    $('#wheelMsg').textContent = '';
    if (wrap) wrap.classList.add('spin');
    const PULL = reduce ? 0 : 320;                 // elle çekilmiş gibi önce biraz geri gelir
    if (el && !reduce) { el.style.transition = 'transform .32s cubic-bezier(.3,0,.4,1)'; el.style.transform = 'rotate(-9deg)'; }
    setTimeout(() => {
      if (el) { el.style.transition = reduce ? 'none' : 'transform 6s cubic-bezier(.1,.68,.14,1)'; el.style.transform = `rotate(${deg}deg)`; }
      if (el && !reduce) wheelTicks(el, step);
    }, PULL);
    setTimeout(() => {
      spinning = false; wheelDone = true;
      if (wrap) { wrap.classList.remove('spin'); wrap.classList.add('win'); }
      const sl = document.querySelector(`#wheelSvg [data-s="${r.index}"]`); if (sl) sl.classList.add('hit');
      renderMenu();
      if (navigator.vibrate) try { navigator.vibrate(60); } catch {}
      if (!r.gem) winChime();
      const msg = $('#wheelMsg');
      if (msg) {
        msg.innerHTML = r.gem ? `<span class="won gm">${gemIco()}<b>+${fmt(r.prize)}</b> Elmas çıktı!</span>` : `<span class="won"><b>+${fmt(r.prize)}</b> çip kazandın!</span>`;
        if (r.gem) fanfare();
        const hit = document.querySelectorAll('.wlegend span')[r.index];
        if (hit) hit.classList.add('hit');
        $('#spinBtn').hidden = true;
        tickWheel();
      } else toast(r.gem ? `Çarktan +${r.prize} Elmas çıktı` : `Çarktan +${fmt(r.prize)} çip kazandın`);
    }, reduce ? 60 : PULL + 6100);
  }
  $('#wheelBtn').onclick = wheelSheet;
  if (window.__fx) window.__fx.wheel = async () => {   // test: çarkı ödülsüz döndürüp tık sayısını ölç
    wheelSheet(); const el = $('#wheelSvg'); spinning = true; wheelTickN = 0;
    el.getBoundingClientRect(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    el.style.transition = 'transform 5.2s cubic-bezier(.13,.62,.12,1)'; el.style.transform = 'rotate(2200deg)';
    wheelTicks(el, 360 / P.WHEEL.length);
    const at = []; for (let i = 0; i < 11; i++) { await new Promise((r) => setTimeout(r, 500)); at.push(wheelTickN); }
    spinning = false; closeSheet(); return at;
  };
  if (window.__fx) window.__fx.friends = () => { if (!prof) return 'profil yok'; prof.friends = [{ uid: 'tst1', name: 'Ayşe', pic: 2 }, { uid: 'tst2', name: 'Mert', pic: 5 }]; friendsSheet(true); return prof.friends.length; };
  if (window.__fx) window.__fx.friendN = () => prof ? prof.friends.length : -1;
  $('#miniWheel').innerHTML = `<defs>${wheelDefs('m', 48)}</defs>${wheelSlices(46, false, 'm')}<circle r="47.5" fill="none" stroke="url(#wggm)" stroke-width="3"/><circle r="9" fill="#0b0804" stroke="url(#wggm)" stroke-width="2.4"/>`;
  setInterval(tickWheel, 1000);

  /* giriş */
  let googleOn = false, googleLoading = false;
  // Uygulamada (Android/iPhone) giriş yerel eklentiyle (SocialLogin): Google, iPhone'da Apple, ayarlıysa Facebook.
  // Düğme yalnızca sunucuda ayarı olan sağlayıcı için görünür; yoksa misafir girişi kalır.
  let socialOn = null, socialLoading = false, socialCfg = null;
  const socialPlugin = () => nativePlugin('SocialLogin');
  async function initNativeLogin() {
    if (socialOn || socialLoading) return;
    const sl = socialPlugin();
    if (!sl) return;
    socialLoading = true;
    let cfg = null;
    try { cfg = await (await fetch(API + 'api/config')).json(); } catch { cfg = null; }
    socialLoading = false;
    if (!cfg) return;
    const init = {}, on = {};
    // iPhone'da Google ve Facebook, ancak derleme Info.plist'e ayarlarını yazdıysa (window.OKEY_GOOGLE_IOS / OKEY_FB_IOS)
    const gIos = window.OKEY_GOOGLE_IOS || '';
    if (cfg.google && (!IOS_APP || gIos)) {
      // Android: Capacitor'ın standart etkinliğinde girişten sonraki yetki adımı takılıyordu (hesap seçilince geri dönüyordu); kimlik belirteci yeterli
      init.google = IOS_APP ? { iOSClientId: gIos, iOSServerClientId: cfg.google, mode: 'online' } : { webClientId: cfg.google, mode: 'online', skipAuthOnlyAuthorizationAfterSignIn: true };
      on.google = true;
    }
    if (IOS_APP) { init.apple = {}; on.apple = true; }
    if (cfg.facebook && cfg.facebook.appId && (!IOS_APP || window.OKEY_FB_IOS === cfg.facebook.appId)) { init.facebook = { appId: cfg.facebook.appId, clientToken: cfg.facebook.clientToken }; on.facebook = true; }
    if (!Object.keys(init).length) return;
    try { await sl.initialize(init); } catch (e) { console.warn('SocialLogin', e); return; }
    socialOn = on; socialCfg = cfg;
    $('#googleWrap').hidden = !on.google;
    $('#appleBtn').hidden = !on.apple;
    $('#facebookBtn').hidden = !on.facebook;
  }
  const SOCIAL_NAME = { google: 'Google', apple: 'Apple', facebook: 'Facebook' };
  async function nativeLogin(provider) {
    const sl = socialPlugin();
    if (!sl || !socialOn || !socialOn[provider]) return toast(SOCIAL_NAME[provider] + ' girişi şu an açık değil. Misafir olarak girebilirsin.');
    let res;
    try {
      const options = provider === 'apple' ? { scopes: ['name', 'email'] } : provider === 'facebook' ? { permissions: ['public_profile'] } : {};
      // Giriş penceresi bir dakikada sonuç vermezse takılı kalmasın
      res = await Promise.race([sl.login({ provider, options }), new Promise((_, no) => setTimeout(() => no(new Error('zaman aşımı')), 60000))]);
    } catch (e) {
      const why = String((e && (e.code || e.message)) || e || '').slice(0, 90);
      if (provider === 'apple' && /1001|canceled/i.test(why)) return;   // Apple penceresini kapattı
      // Google'da istemci kimliğinin proje numarası (tire öncesi) da gösterilir: panelde Android istemcisiyle aynı projede mi, buradan görülür
      const gid = provider === 'google' && socialCfg && socialCfg.google ? ' · ' + String(socialCfg.google).split('-')[0] : '';
      return toast(SOCIAL_NAME[provider] + ' girişi tamamlanamadı' + (why ? ' (' + why + gid + ')' : '') + '. Tekrar dene.');
    }
    const r0 = (res && res.result) || {};
    const tok = (x) => (x && typeof x === 'object' ? x.token : x) || '';
    const body = { idToken: r0.idToken || '' };
    if (provider === 'apple') body.name = (r0.profile && (r0.profile.givenName || r0.profile.familyName)) || '';
    if (provider === 'facebook') body.accessToken = tok(r0.accessToken);
    if (!body.idToken && !body.accessToken) return toast(SOCIAL_NAME[provider] + ' girişi tamamlanamadı. Tekrar dene.');
    await socialDone(provider, body);
  }
  $('#appleBtn').onclick = () => nativeLogin('apple');
  $('#facebookBtn').onclick = () => nativeLogin('facebook');
  if (NATIVE) $('#googleWrap').hidden = true;   // ayar gelince açılır (initNativeLogin)
  async function initGoogle() {
    if (NATIVE) return initNativeLogin();
    if (OFFLINE || googleOn || googleLoading) return;
    googleLoading = true;
    let cfg;
    try { cfg = await (await fetch(API + 'api/config')).json(); } catch { googleLoading = false; return; }
    if (!cfg || !cfg.google) { googleLoading = false; return; }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => {
      try {
        window.google.accounts.id.initialize({ client_id: cfg.google, callback: onGoogle });
        $('#googleBtn').hidden = true;
        const gw = $('#googleWrap'), w = Math.round(Math.min(400, Math.max(200, (gw && gw.clientWidth) || 280)));
        window.google.accounts.id.renderButton(gw, { theme: 'filled_black', size: 'medium', shape: 'pill', text: 'continue_with', locale: 'tr', width: w, logo_alignment: 'left' });
        googleOn = true;
      } catch {}
    };
    document.head.appendChild(s);
  }
  // Google ile giriş: hesap Google kimliğine bağlanır, telefon değişse de aynı hesap açılır.
  // Bu telefonda misafir hesap varsa (Google hesabı ilk kez açılıyorsa) ilerlemesi Google hesabına taşınır.
  function onGoogle(resp) { return socialDone('google', { credential: resp.credential }); }
  async function socialDone(provider, body) {
    const nm = SOCIAL_NAME[provider];
    if (prof) await flushQueue();
    const r = await post('api/auth/' + provider, Object.assign({}, body, { uid: prof ? prof.uid : '', key: acctKey() }));
    if (r.error || !r.key || !r.profile) return toast(r.error || nm + ' girişi tamamlanamadı.');
    const np = P0.normalize(r.profile);
    if (!np) return toast(nm + ' girişi tamamlanamadı.');
    const first = !prof;
    store.set('okey.key', { uid: np.uid, key: r.key });
    actQ = []; store.set('okey.q', actQ);
    prof = np;
    store.set('okey.profile', prof);
    acct.ready = true;
    closeSheet();
    show('menu');
    renderMenu();
    toast(r.existing ? `Tekrar hoş geldin ${prof.name}!` : r.moved ? `Hesabın ${nm} hesabına bağlandı.` : `Hoş geldin ${prof.name}! ${fmt(P.START_CHIPS)} çip hediye.`);
    presence();
    if (first && invite) openSetup();
  }
  // Misafir hesabı Google'a bağlamak için profil ekranındaki düğme
  function googleLinkInto(el) {
    if (el && socialOn) {
      for (const pv of ['google', 'apple', 'facebook']) {
        if (!socialOn[pv]) continue;
        const src = pv === 'google' ? $('#googleBtn') : $('#' + pv + 'Btn');
        const b = src.cloneNode(true);
        b.removeAttribute('id'); b.hidden = false; b.disabled = false;
        b.onclick = () => nativeLogin(pv);
        el.appendChild(b);
      }
      return true;
    }
    if (!el || !googleOn || !window.google) return false;
    try {
      window.google.accounts.id.renderButton(el, { theme: 'filled_black', size: 'medium', shape: 'pill', text: 'continue_with', locale: 'tr', width: 240 });
      return true;
    } catch { return false; }
  }
  function startProfile(o) {
    prof = P.newProfile(o);
    store.set('okey.profile', prof);
    show('menu');
    toast(`Hoş geldin ${prof.name}! ${fmt(P.START_CHIPS)} çip hediye.`);
    syncNow().then(presence);
    if (invite) openSetup();
  }
  $('#googleBtn').onclick = () => NATIVE ? nativeLogin('google') : toast( OFFLINE ? 'Google girişi online sürümde açılır. Misafir olarak girebilirsin.' : 'Google girişi bu sunucuda henüz açık değil. Şimdilik misafir olarak gir.');
  $('#guestBtn').onclick = () => startProfile({ name: P.cleanName($('#guestName').value) || 'Oyuncu' + (100 + Math.floor(Math.random() * 900)), provider: 'guest' });
  $('#guestName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#guestBtn').click(); });

  /* maç ekonomisi */
  function economy(s) {
    if (!prof || s.solo) return false;   // sunucudaki botlu masada giriş ücretini sunucu düşer
    const stake = (s.options && s.options.stake) || 0;
    if (s.status === 'lobby') {
      const err = stake && !prof.activeMatch ? P.stakeError(prof, stake, s.options.table) : '';
      if (!err) return false;
      send('leave'); goHome(); toast(err);
      return true;
    }
    if (stake && s.status === 'playing' && s.round === 1 && !prof.activeMatch) {
      const err = P.stakeError(prof, stake, s.options.table);
      if (err) { send('leave'); goHome(); toast(err); return true; }   // yeni maçta çipi/seviyesi tutmayan oturamaz
      const paid = P.beginMatch(prof, stake, s.code);
      saveProfile();
      toast(`Giriş ücreti: ${fmt(paid)} çip`);
    }
    return false;
  }
  function settleRound() {
    reward = null;
    if (!prof || !snap || !snap.game || !snap.game.result) return;
    const g = snap.game, r = g.result;
    const key = [snap.code, snap.round, snap.totals.join(','), snap.history.length].join('|');
    if (prof.lastHandKey === key) return;
    prof.lastHandKey = key;
    if (snap.solo) {
      // sunucudaki botlu masa: el sonucunu sunucu işledi, telefon yalnızca gösterir
      const sr = snap.reward && snap.reward.key === `${snap.round}|${snap.history.length}` ? snap.reward : null;
      store.set('okey.profile', prof);
      if (!sr) { scheduleSync(1500); return; }
      reward = JSON.parse(JSON.stringify(sr.reward));
      for (const t of sr.missions || []) progQueue.push({ t: 'm', text: `Görev tamam: ${t}` });
      for (const b of sr.badges || []) progQueue.push({ t: 'b', text: `Yeni rozet: ${b.name} · +${b.gems} Elmas` });
      if (sr.profile && !actQ.length) adopt(sr.profile); else scheduleSync(300);
      paintMissionDot();
      setTimeout(flushProgress, 1200);
      return;
    }
    const hzHits = g.hazard ? g.hazard.hits.filter((x) => x.seat === g.me).length : 0;
    const h = P.handDone(prof, r.winner === g.me, hzHits * P.WEEK_POINTS.hazardHit);
    reward = { xp: h.xp, levelUps: h.levelUps.slice(), won: r.winner === g.me, match: null, points: h.points, tourney: null };
    progress('hand', 1, true);
    if (r.winner === g.me) progress('handWin', 1, true);
    if (hzHits) progress('hazardHit', hzHits, true);
    if (snap.status === 'matchEnd') {
      if (!prof.activeMatch && !snap.options.tourney) { const pts = P.WEEK_POINTS.match + (Math.min(...snap.totals) === snap.totals[g.me] ? P.WEEK_POINTS.matchWin : 0); P.addWeekPoints(prof, pts); reward.points += pts; }
      const m = P.settleMatch(prof, { totals: snap.totals, me: g.me, esli: !!snap.options.esli, hazard: snap.options.hazard ? (r.hazard || (g.hazard && g.hazard.mult) || 1) : 0 });
      if (m) { reward.match = m; reward.xp += m.xp; reward.levelUps.push(...m.levelUps); reward.points += m.points; }
      const iWon = m ? !!m.won : Math.min(...snap.totals) === snap.totals[g.me];
      progress('match', 1, true);
      if (iWon) { progress('matchWin', 1, true); if (snap.options.hazard) progress('hazardWin', 1, true); }
      if (snap.options.tourney && prof.tourney && snap.options.tourney === tourneyMatchKey(prof.tourney)) {
        reward.tourney = P.tourneyFinish(prof, snap.totals, Date.now());
        if (reward.tourney) reward.points += reward.tourney.points;
        if (reward.tourney && (reward.tourney.advanced || (reward.tourney.finished && reward.tourney.place === 1))) progress('tourneyStage', 1, true);
      }
    }
    badgeCheck(true);
    saveProfile();
    setTimeout(flushProgress, 1200);
  }
  function rewardHtml() {
    if (!reward) return '';
    const m = reward.match;
    const rows = [];
    if (m && m.entry) {
      const cls = m.net > 0 ? 'up' : m.net < 0 ? 'down' : '';
      const why = m.draw ? 'Berabere: giriş iade' : m.won ? (m.hazard ? `Kazandın · masa ×${m.hazard} ortalık` : `Kazandın · masa ×${P.WIN_X}`)
        : m.place === 2 && !m.hazard && !m.tied ? '2. oldun: çipin korundu' : m.tied ? 'İkinciler berabere: masa ücreti gitti' : m.hazard ? `Kaybettin · masa ×${m.hazard} ortalık` : 'Kaybettin · masa ücreti';
      rows.push(`<div class="rw ${cls}"><span>${why}</span><b>${m.net > 0 ? '+' : ''}${fmt(m.net)} çip</b></div>`);
    }
    rows.push(`<div class="rw"><span>Deneyim</span><b>+${reward.xp} XP</b></div>`);
    if (reward.points) rows.push(`<div class="rw wk"><span>Haftalık puan</span><b>+${reward.points}</b></div>`);
    for (const lv of reward.levelUps) rows.push(`<div class="rw lvl"><span>Seviye atladın</span><b>${lv}. seviye · ${P.titleOf(lv)}</b></div>`);
    return `<div class="reward">${rows.join('')}</div>`;
  }
  async function roomGone() {
    const sess = store.get('okey.session'), was = snap;
    if (sess && prof && !OFFLINE && (!was || was.solo)) {
      // sunucudaki botlu masa kapandıysa (sunucu yeniden başladı) giriş ücretini sunucu iade eder
      goHome();
      const r = await serverCall('api/solo/gone', { code: sess.code });
      if (r && r.refund) return toast(`Masa kapandı. ${fmt(r.refund)} çip giriş ücretin iade edildi.`);
      if (was && was.solo) return toast('Masa artık yok.');
    }
    let msg = 'Masa artık yok.';
    if (prof && prof.activeMatch) {
      const n = P.refundMatch(prof);
      saveProfile();
      if (n) msg = `Masa kapandı. ${fmt(n)} çip giriş ücretin iade edildi.`;
    }
    goHome();
    toast(msg);
  }

  const prizeText = (v) => setupMode === 'hazard' ? `Kazanan ${fmt(v)} × son ortalık çarpanı alır` : `Kazanan ${fmt(v * P.WIN_X)} çip alır`;
  /* masa seçimi */
  const stakeSel = () => {
    let s = store.get('okey.stake');
    if (typeof s === 'number') { const t = s ? P.tierFor(s) : null; s = s === 0 ? { t: -1, amt: 0 } : t ? { t: P.STAKES.indexOf(t), amt: s } : null; }
    if (s && s.t === -1) return { t: -1, amt: 0 };
    if (s && P.STAKES[s.t]) {
      const amt = P.clampStake(P.STAKES[s.t], s.amt);
      if (!P.stakeError(prof, amt, s.t)) return { t: s.t, amt };
    }
    const b = P.bestStake(prof);
    return b ? { t: P.STAKES.indexOf(b), amt: b.entry } : { t: -1, amt: 0 };
  };
  function renderSetup() {
    if (!prof) return;
    $('#setupTitle').textContent = setupMode === 'hazard' ? 'Hazard 101' : 'Klasik 101';
    $('#hazardInfo').hidden = setupMode !== 'hazard';
    $('#prizeRule').textContent = setupMode === 'hazard'
      ? 'Hazard 101: kazanan masa × son ortalık çarpanı kadar alır, diğer herkes o kadar kaybeder. Çipler yalnızca oyun içi puandır, gerçek paraya çevrilmez.'
      : 'Kazanan masa ×4 alır, 2. olan çip kaybetmez, diğerleri masa kadar kaybeder. Çipler yalnızca oyun içi puandır, gerçek paraya çevrilmez.';
    $('#setup').classList.toggle('hzmode', setupMode === 'hazard');
    const sel = stakeSel(), best = P.bestStake(prof);
    $('#stakeHint').textContent = `Çipin ${fmt(prof.chips)} · Seviye ${myLevel()} · ` + (best ? `Sana uygun: ${best.name}` : 'Şimdilik Serbest masa uygun');
    const free = `<button type="button" class="stake t0${sel.t === -1 ? ' on' : ''}" data-stake="-1">${emb(0)}<b>Serbest masa</b><span class="fee">Çipsiz</span><small class="rng">Antrenman</small><small class="lv">Çip kazanılmaz, kaybedilmez</small><span class="tag ok">Açık</span></button>`;
    $('#stakes').innerHTML = free + P.STAKES.map((s, i) => {
      const st = P.stakeStatus(prof, s.entry, i);
      const tag = st.ok ? (best === s ? 'Sana uygun' : 'Açık')
        : st.kind === 'level' ? `🔒 ${s.minLevel}. seviye` : 'Çipin yetersiz';
      const range = s.max === null ? `${fmt(s.entry)} ve üzeri` : `${fmt(s.entry)} – ${fmt(s.max)}`;
      const shown = sel.t === i ? sel.amt : s.entry;
      return `<button type="button" class="stake t${i + 1}${sel.t === i ? ' on' : ''}${st.ok ? '' : ' locked ' + st.kind}" data-stake="${i}">${emb(i + 1)}<b>${s.name}</b><span class="fee"><i class="coin sm" aria-hidden="true"></i>${fmt(shown)}</span><small class="rng">${range}</small><small class="lv">Seviye ${s.levels}</small><span class="tag ${st.ok ? 'ok' : st.kind}">${tag}</span></button>`;
    }).join('');
    // Giriş ücretini seçilen masanın sınırları içinde seç
    const box = $('#feeBox'), T = P.STAKES[sel.t];
    box.hidden = !T;
    if (T) {
      const top = P.feeMax(T, prof.chips), r = $('#feeRange');
      r.min = T.entry; r.max = top; r.step = T.step; r.value = sel.amt; r.disabled = top <= T.entry;
      $('#feeVal').textContent = fmt(sel.amt);
      $('#feeNote').textContent = `${prizeText(sel.amt)} · ${T.name} sınırı ${T.max === null ? fmt(T.entry) + '+' : fmt(T.entry) + ' – ' + fmt(T.max)}`;
    }
    $('#resume').hidden = !savedGame();
  }
  $('#stakes').addEventListener('click', (e) => {
    const b = e.target.closest('[data-stake]');
    if (!b) return;
    const i = Number(b.dataset.stake), T = P.STAKES[i];
    const err = T ? P.stakeError(prof, T.entry, i) : '';
    if (err) return P.stakeStatus(prof, T.entry, i).kind === 'low' ? lowChips(err) : toast(err);
    const cur = stakeSel();
    store.set('okey.stake', T ? { t: i, amt: cur.t === i ? cur.amt : T.entry } : { t: -1, amt: 0 });
    renderSetup();
  });
  // Kaydırıcıyı parmağın yerine göre kendimiz sürüyoruz: döndürülmüş/ölçeklenmiş ekranda yerleşik kaydırıcı yalnız uçlara atlıyordu
  function slideRange(r) {
    const at = (e) => {
      const b = r.getBoundingClientRect(), rot = document.body.classList.contains('rot');
      const f = Math.max(0, Math.min(1, rot ? (e.clientY - b.top) / b.height : (e.clientX - b.left) / b.width));
      const min = Number(r.min), max = Number(r.max), step = Number(r.step) || 1;
      const v = Math.min(max, min + Math.round((f * (max - min)) / step) * step);
      if (String(v) !== r.value) { r.value = String(v); r.dispatchEvent(new Event('input')); }
    };
    let on = false;
    r.style.touchAction = 'none';
    r.addEventListener('pointerdown', (e) => { if (r.disabled) return; e.preventDefault(); on = true; try { r.setPointerCapture(e.pointerId); } catch {} at(e); });
    r.addEventListener('pointermove', (e) => { if (on) { e.preventDefault(); at(e); } });
    const end = () => { if (!on) return; on = false; r.dispatchEvent(new Event('change')); };
    r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end);
    for (const t of ['mousedown', 'touchstart']) r.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  }
  slideRange($('#feeRange'));
  $('#feeRange').addEventListener('input', () => {
    const v = Number($('#feeRange').value);
    $('#feeVal').textContent = fmt(v);
    $('#feeNote').textContent = prizeText(v);
  });
  $('#feeRange').addEventListener('change', () => {
    const cur = stakeSel(), T = P.STAKES[cur.t];
    if (!T) return;
    store.set('okey.stake', { t: cur.t, amt: P.clampStake(T, Number($('#feeRange').value)) });
    renderSetup();
  });
  const openSetup = (mode) => { setupMode = mode === 'hazard' ? 'hazard' : 'classic'; show('setup'); };
  $('#modeClassic').onclick = () => openSetup('classic');
  $('#modeHazard').onclick = () => openSetup('hazard');
  $('#modeTourney').onclick = () => tourneySheet();
  $('#modeRank').onclick = () => rankSheet();
  $('#setupBack').onclick = () => show('menu');

  function connect(code, token) {
    store.set('okey.session', { code, token });
    conn = onlineConn(code, token);
    setTimeout(presence, 800);
  }
  async function joinCode(code) {
    code = String(code).replace(/\D/g, '');
    if (code.length !== 5) return toast('Masa kodu 5 haneli.');
    const r = await post('api/join', Object.assign({ code, name: myName(), uid: prof && prof.uid, level: prof ? myLevel() : 1, pic: myPic() }, myLook()));
    if (r.error) return toast(r.error);
    connect(r.code, r.token);
  }
  $('#create').onclick = async () => {
    const sel = stakeSel();
    $('#create').disabled = true;
    const r = await post('api/create', { ...myLook(), name: myName(), uid: prof && prof.uid, level: prof ? myLevel() : 1, pic: myPic(), options: { yardimli: homeMode(), bot: botLevel(), hazard: setupMode === 'hazard', stake: sel.amt, table: sel.t, voice: !window.AlazNet || window.AlazNet.voicePref(), open: !window.AlazLobi || window.AlazLobi.openPref() } });
    $('#create').disabled = false;
    if (r.error) return toast(r.error);
    connect(r.code, r.token);
  };
  $('#joinForm').onsubmit = (e) => { e.preventDefault(); joinCode($('#code').value); };
  // Yarım kalan oyun: telefondaki botlu masa ya da beklemeye alınmış sunucu masası
  const savedGame = () => store.get('okey.solo') || store.get('okey.local');
  function dropPausedSolo() {
    const ps = store.get('okey.solo');
    if (!ps) return;
    store.del('okey.solo');
    post('api/cmd', { code: ps.code, token: ps.token, cmd: 'leave' });
  }
  // Botlu masa sunucuda açılır; sunucuya ulaşılamazsa telefonda açılır
  let soloBusy = false;
  async function startSolo(options, local) {
    if (OFFLINE || !prof) { local(); return 'local'; }
    if (soloBusy) return null;
    soloBusy = true;
    const slow = setTimeout(() => toast('Masa hazırlanıyor…'), 700);
    try {
      const r = await serverCall('api/solo', Object.assign({ name: myName(), level: myLevel(), pic: myPic(), options }, myLook()));
      if (r && r.code && r.token) {
        store.del('okey.local'); store.del('okey.rack');
        unlockAudio();
        connect(r.code, r.token);
        if (r.paid) setTimeout(() => toast(`Giriş ücreti: ${fmt(r.paid)} çip`), 500);
        return 'solo';
      }
      if (!r || r.retry || /ulaşılamadı/.test(r.error || '')) { toast('Sunucuya ulaşılamadı, masa telefonda açıldı.'); local(); return 'local'; }
      toast(r.error || 'Masa açılamadı.');
      return null;
    } finally { clearTimeout(slow); soloBusy = false; }
  }
  $('#practice').onclick = () => {
    const sel = stakeSel();
    const start = () => {
      dropPausedSolo();
      if (prof.activeMatch) P.abandonMatch(prof);
      saveProfile();
      store.del('okey.local'); store.del('okey.rack');
      startSolo({ yardimli: homeMode(), bot: botLevel(), hazard: setupMode === 'hazard', stake: (sel && sel.amt) || 0, table: sel ? sel.t : -1, rounds: 5 }, () => localConn(myName(), null, sel));
    };
    const saved = savedGame();
    if (saved && saved.options && saved.options.tourney && prof.tourney) confirmSheet('Yarım kalan turnuva masan silinecek. Turnuva menüsünden masayı yeniden başlatabilirsin. Devam edilsin mi?', 'Yeni oyun', start);
    else if (saved) confirmSheet('Yarım kalan oyun silinip yenisi başlasın mı? Ödediğin giriş ücreti yanar.', 'Yeni oyun', start);
    else start();
  };
  $('#resume').onclick = () => {
    const ps = store.get('okey.solo');
    if (ps) { store.del('okey.solo'); return connect(ps.code, ps.token); }
    const saved = store.get('okey.local');
    if (saved) localConn(myName(), saved);
  };
  for (const b of document.querySelectorAll('[data-rules]')) b.onclick = () => sheet(RULES, [['Kapat', 'gold', null]]);

  /* profil, çipler, günlük bonus */
  const copyText = async (t, ok) => { try { await navigator.clipboard.writeText(t); toast(ok); } catch { toast('Kopyalanamadı. Kod: ' + t); } };
  const STAKE_EMB = [
    '<circle cx="20" cy="20" r="13"/><circle cx="20" cy="20" r="8"/><circle cx="20" cy="20" r="3" class="f"/>',
    '<path d="M13 9h14c-1 4-4 6-4 11s3 7 3 11H14c0-4 3-6 3-11s-3-7-4-11z"/><path d="M8 33h24"/><path d="M15.5 22h9" class="w"/>',
    '<path d="M20 6l4 8.5 9 1.2-6.6 6.3 1.7 9L20 26.6 11.9 31l1.7-9L7 15.7l9-1.2z"/>',
    '<path d="M15 10h10l-3 5c6 2 9 7 9 12 0 5-4 7-11 7s-11-2-11-7c0-5 3-10 9-12z"/><path d="M16 15h8"/><path d="M20 20v9M17 22.5c0-1.5 6-1.5 6 0s-6 1.5-6 3 6 1.5 6 0" class="w"/>',
    '<path d="M8 29l-2-15 8 6 6-10 6 10 8-6-2 15z"/><path d="M9 33h22"/><circle cx="20" cy="22" r="2" class="f"/>',
    '<path d="M12 9h16l6 9-14 16L6 18z"/><path d="M6 18h28M16 9l-2 9 6 16 6-16-2-9"/>',
  ];
  const emb = (i) => `<svg class="emb" viewBox="0 0 40 40" aria-hidden="true">${STAKE_EMB[i]}</svg>`;
  function profileSheet() {
    const li = P.levelInfo(prof.xp), st = prof.stats;
    const rate = st.matches ? Math.round((st.wins / st.matches) * 100) : 0;
    sheet(`<div class="pf-head"><button type="button" id="pfAv" class="pfav" aria-label="Profil resmini değiştir" aria-expanded="false" aria-controls="avPick">${avatar(prof.name, 0, myPic())}<span class="pfedit" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></span></button><div><b>${esc(prof.name)}</b><small>${li.title} · Seviye ${li.level}${SOCIAL_NAME[prof.provider] ? ' · ' + SOCIAL_NAME[prof.provider] : ' · Misafir'}</small><small class="pfhint">Resmini değiştirmek için resmine dokun</small></div></div>
      <div class="avpick" id="avPick" hidden><span class="avp-t">Bir profil resmi seç</span><div class="avp-grid" role="radiogroup" aria-label="Profil resmi">${picChoices()}</div></div>
      <div class="xpbar big"><i style="width:${Math.round(li.pct * 100)}%"></i></div><p class="note">${li.into}/${li.need} XP · sonraki seviyeye ${li.need - li.into} XP</p>
      <div class="stats"><div><b>${st.matches}</b><small>Maç</small></div><div><b>${st.wins}</b><small>Galibiyet</small></div><div><b>%${rate}</b><small>Başarı</small></div><div><b>${st.hands}</b><small>El</small></div><div><b>${st.cups || 0}</b><small>Kupa</small></div><div><b>${fmt(prof.week.pts)}</b><small>Hafta puanı</small></div><div class="gm"><b>${gemIco('xs')}${fmt(prof.gems)}</b><small>Elmas</small></div></div>
      <button type="button" id="pfBadges" class="pf-sec pf-tog" aria-expanded="false" aria-controls="pfBgrid"><b>Rozetler</b><small>${Object.keys(prof.badges).length}/${P.BADGES.length} kazanıldı · masada en iyi 6 rozetin görünür</small><span class="pf-chev" aria-hidden="true">▾</span></button>
      <div class="bgrid" id="pfBgrid" hidden>${badgeGrid()}</div>
      <label class="field"><span>Oyuncu adı</span><input id="pfName" maxlength="14" value="${esc(prof.name)}"></label>
      <p class="note">Arkadaş kodun: <b class="fc">${prof.fc}</b></p>
      ${!SOCIAL_NAME[prof.provider] && (googleOn || socialOn) ? '<div class="pf-google"><small>Hesabını bağla: telefon değişse de çiplerin, Elmasın ve seviyen kaybolmaz.</small><div id="pfGoogleBtn"></div></div>' : ''}`,
      [['Kapat', '', null], ['Kaydet', 'gold', () => { const n = P.cleanName($('#pfName').value); if (n) { prof.name = n; record('setName', [n]); saveProfile(); toast('Adın güncellendi'); } }]]);
    googleLinkInto($('#pfGoogleBtn'));
    $('#pfBadges').onclick = () => {
      const g = $('#pfBgrid'), b = $('#pfBadges'), on = g.hidden;
      g.hidden = !on; b.setAttribute('aria-expanded', String(on)); b.classList.toggle('open', on);
      if (on && g.scrollIntoView) g.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    for (const b of document.querySelectorAll('.avp-grid [data-pic]')) b.onclick = () => {
      prof.pic = P.cleanPic(Number(b.dataset.pic));
      record('setPic', [prof.pic]);
      saveProfile();
      for (const x of document.querySelectorAll('.avp-grid [data-pic]')) { const on = Number(x.dataset.pic) === prof.pic; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); }
      $('#pfAv .av').outerHTML = avatar(prof.name, 0, myPic());
      presence();
      toast('Profil resmin güncellendi');
      setTimeout(() => setPick(false), 220);
    };
    const setPick = (open) => {
      const p = $('#avPick'), b = $('#pfAv');
      if (!p || !b) return;
      p.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.classList.toggle('open', open);
      if (open) { const on = p.querySelector('.avp.on'); if (on) on.focus({ preventScroll: true }); if (p.scrollIntoView) p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    };
    $('#pfAv').onclick = () => setPick($('#avPick').hidden);
  }
  function picChoices() {
    const cur = myPic();
    const one = (k, inner, label) => `<button type="button" class="avp${cur === k ? ' on' : ''}" data-pic="${k}" role="radio" aria-checked="${cur === k}" aria-label="${label}">${inner}</button>`;
    return one(-1, avatar(prof.name, 0, -1), 'Baş harfim') + AV_ART.map((x, k) => one(k, avatar('', 0, k), x[0])).join('');
  }
  function logout() {
    store.del('okey.profile'); store.del('okey.local'); store.del('okey.solo'); store.del('okey.session'); store.del('okey.rack'); store.del('okey.stake'); store.del('okey.key'); store.del('okey.q'); actQ = [];
    prof = null; friendInfo = {};
    show('login');
  }
  function dailySheet() {
    const d = P.dailyStatus(prof, Date.now());
    const cur = Math.min(7, d.ready ? d.streak : prof.streak);
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => `<div class="day${i + 1 === cur ? ' now' : ''}${i + 1 < cur || (!d.ready && i + 1 === cur) ? ' done' : ''}"><small>${i + 1}. gün</small><b>${fmt(P.dailyReward(i + 1))}</b></div>`).join('');
    const buttons = d.ready
      ? [['Kapat', '', null], [`Al: +${fmt(d.reward)} çip`, 'gold', () => { const n = P.claimDaily(prof, Date.now()); saveProfile(); toast(`+${fmt(n)} çip kazandın`); }]]
      : [['Kapat', 'gold', null]];
    sheet(`<h2>Günlük bonus</h2><div class="week">${days}</div>
      <p class="note">${d.ready ? 'Bugünkü bonusun hazır. Her gün gelirsen ödül artar.' : `Sonraki bonus ${P.duration(d.wait)} sonra. Seri: ${prof.streak} gün.`}</p>`, buttons);
  }
  function chipsSheet() {
    const r = P.rescueStatus(prof, Date.now()), d = P.dailyStatus(prof, Date.now());
    const rows = P.STAKES.map((s) => `<tr><td>${s.name}</td><td>${fmt(s.entry)}</td><td>${s.max === null ? fmt(s.entry) + '+' : fmt(s.entry) + '–' + fmt(s.max)}</td><td>${s.minLevel}+</td></tr>`).join('');
    const buttons = [['Kapat', '', null]];
    if (P.wheelStatus(prof, Date.now()).ready) buttons.push(['Günlük çark', 'gold', wheelSheet]);
    else if (d.ready) buttons.push(['Günlük bonus', 'gold', dailySheet]);
    if (r.ready) buttons.push([`Acil çip +${r.reward}`, 'gold', () => { const n = P.claimRescue(prof, Date.now()); saveProfile(); toast(`+${n} çip`); }]);
    if (!OFFLINE && adLeft()) { buttons.push([`Reklam izle · +${fmt(P.AD_REWARD)}`, 'gold', watchAd]); if (NATIVE) preloadAd(); }
    if (iap() && !OFFLINE) buttons.push(['Çip satın al', 'gold', () => marketSheet('chips')]);
    sheet(`<h2>${fmt(prof.chips)} çip</h2>
      ${IOS_APP ? '' : `<form class="promo" id="promoForm" autocomplete="off"><label for="promoIn">Promosyon kodu</label>
        <div class="promo-row"><input id="promoIn" type="text" maxlength="32" placeholder="Kodu yaz" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><button class="btn gold" id="promoGo" type="submit">Kullan</button></div>
        <p class="promo-msg" id="promoMsg" role="status" aria-live="polite"></p></form>`}
      <table><tr><th>Masa</th><th>Giriş</th><th>Çip aralığı</th><th>Seviye</th></tr>${rows}</table>
      <p class="note">${r.low && !r.ready ? `Çipin bitti. Acil çip ${P.duration(r.wait)} sonra. ` : ''}Çipler oyun içi puandır, gerçek paraya çevrilmez ve geri alınamaz.${OFFLINE ? ' Hesabın bu cihazda saklanır.' : ' Hesabın sunucuda saklanır.'}</p>`, buttons);
    const form = $('#promoForm');
    if (form) form.onsubmit = async (e) => {
      e.preventDefault();
      const msg = $('#promoMsg'), go = $('#promoGo');
      if (OFFLINE) { msg.textContent = 'Kodlar online sürümde çalışır.'; msg.className = 'promo-msg bad'; return; }
      go.disabled = true; msg.textContent = 'Kontrol ediliyor…'; msg.className = 'promo-msg';
      const out = await serverCall('api/promo', { code: $('#promoIn').value });
      go.disabled = false;
      const res = out.result || { ok: false, msg: out.error || 'Kod şu an kontrol edilemedi.' };
      if (res.ok) { closeSheet(); toast(`Kod kabul edildi: ${res.msg}`); fanfare(); return; }
      msg.textContent = res.msg; msg.className = 'promo-msg bad';
    };
  }

  /* arkadaşlar */

  function paintFriends() {
    const box = $('#friendList');
    if (!box) return;
    const rq = reqs.map((f) => `<div class="fr req"><span class="avw">${avatar(f.name, 2, f.pic)}</span><span class="fn"><b>${esc(f.name)}</b><small>${f.level ? 'Seviye ' + f.level + ' · ' : ''}arkadaşlık isteği</small></span><button type="button" class="btn small gold" data-act="acc" data-uid="${esc(f.uid)}">Kabul</button><button type="button" class="btn small" data-act="rej" data-uid="${esc(f.uid)}">Reddet</button></div>`).join('');
    if (!prof.friends.length && !reqs.length) { box.innerHTML = '<p class="note">Henüz arkadaşın yok. Kodunu paylaş ya da arkadaşının kodunu yaz.</p>'; return; }
    box.innerHTML = (reqs.length ? `<p class="note req-title">Gelen istekler (${reqs.length})</p>${rq}` : '') + prof.friends.map((f) => {
      if (f.uid === rmAsk) return `<div class="fr ask"><span class="avw">${avatar((friendInfo[f.uid] || {}).name || f.name, 1, (friendInfo[f.uid] || {}).pic !== undefined ? friendInfo[f.uid].pic : f.pic)}</span><span class="fn"><b>${esc((friendInfo[f.uid] || {}).name || f.name)}</b><small>Arkadaşlıktan çıkarılsın mı? Emin misin?</small></span><button type="button" class="btn small red" data-act="rm-yes" data-uid="${esc(f.uid)}">Sil</button><button type="button" class="btn small" data-act="rm-no">Vazgeç</button></div>`;
      const i = friendInfo[f.uid] || {};
      const st = i.room ? 'Masada, katılabilirsin' : i.on ? 'Çevrimiçi' : 'Çevrimdışı';
      return `<div class="fr"><span class="avw">${avatar(i.name || f.name, 1, i.pic !== undefined ? i.pic : f.pic)}<s class="${i.on ? 'on' : ''}"></s></span><span class="fn"><b>${esc(i.name || f.name)}</b><small>${i.level ? 'Seviye ' + i.level + ' · ' : ''}${st}</small></span>${i.room ? `<button type="button" class="btn small gold" data-act="join" data-code="${i.room}" data-game="${esc(i.game || 'okey')}">Katıl</button>` : ''}<button type="button" class="x" data-act="rm" data-uid="${esc(f.uid)}" aria-label="Arkadaşı sil">✕</button></div>`;
    }).join('');
  }
  function friendsSheet(force) {
    if (OFFLINE && force !== true) return sheet('<h2>Arkadaşlar</h2><p class="note">Arkadaş ekleme ve online masalar yayındaki sürümde çalışır.</p>', [['Kapat', 'gold', null]]);
    sheet(`<h2>Arkadaşlar</h2>
      <div class="fcode-box"><small>Arkadaş kodun</small><b class="fcode">${prof.fc}</b>
        <div class="row"><button type="button" class="btn small" data-act="copy-fc">Kopyala</button><button type="button" class="btn small" data-act="share-fc">Paylaş</button></div></div>
      <form id="fAdd" class="row"><input id="fCode" maxlength="9" autocapitalize="characters" autocomplete="off" placeholder="Arkadaşının kodu" aria-label="Arkadaş kodu"><button class="btn gold">Ekle</button></form>
      <div id="friendList"></div>`, [['Kapat', 'gold', null]]);
    friendsOpen = true;
    paintFriends();
    presence();
  }
  $('#sheet').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !prof) return;
    const a = b.dataset.act;
    if (a === 'close') closeSheet();
    else if (a === 'copy-fc') copyText(prof.fc, 'Kod kopyalandı');
    else if (a === 'share-fc') {
      const t = `ALAZ 101 Okey'de arkadaşım ol! Kodum: ${prof.fc}`;
      if (navigator.share) navigator.share({ title: 'ALAZ 101 Okey', text: t, url: SITE }).catch(() => {});
      else copyText(t, 'Davet metni kopyalandı');
    } else if (a === 'rm') { rmAsk = b.dataset.uid; paintFriends(); }
    else if (a === 'rm-yes') { rmAsk = ''; P.removeFriend(prof, b.dataset.uid); saveProfile(); paintFriends(); toast('Arkadaş silindi'); }
    else if (a === 'rm-no') { rmAsk = ''; paintFriends(); }
    else if (a === 'join') { closeSheet(); if (window.AlazLobi && b.dataset.game) window.AlazLobi.joinAny(b.dataset.game, b.dataset.code); else joinCode(b.dataset.code); }
    else if (a === 'acc' || a === 'rej') respondFriend(b.dataset.uid, a === 'acc');
    else if (a === 'gift') sendGift(b.dataset.to, b.dataset.id);
    else if (a === 'pfriend') addFriendCode(b.dataset.fc);
    else if (a === 'pgifts') giftSheet(Number(b.dataset.seat));
    else if (a === 'pblock') blockPlayer(b.dataset.fc, b.dataset.name);
    else if (a === 'punblock' || a === 'unblk') { P.unblock(prof, b.dataset.fc); saveProfile(); if (a === 'unblk') blockedSheet(); else { closeSheet(); toast('Engel kaldırıldı'); } if (snap) syncChat(snap.chat || []); }
    else if (a === 'preport') reportSheet(b.dataset.fc, b.dataset.name, b.dataset.n);
    else if (a === 'rpsend') sendReport(b);
    else if (a === 'rpdel') adminReports(b.dataset.id);
  });
  $('#sheet').addEventListener('submit', async (e) => {
    if (e.target.id !== 'fAdd') return;
    e.preventDefault();
    const target = $('#fCode').value.trim();
    if (!target) return;
    const r = await post('api/friend/add', { uid: prof.uid, name: prof.name, level: myLevel(), pic: myPic(), target });
    if (r.error) return toast(r.error);
    if (r.friend) { toast(P.addFriend(prof, r.friend) ? `${r.friend.name} arkadaş eklendi` : 'Zaten arkadaşsınız'); saveProfile(); }
    else if (r.already) toast('Zaten arkadaşsınız');
    else toast(`${r.name || 'Oyuncu'} adlı oyuncuya istek gönderildi. Kabul edince arkadaş olursunuz.`);
    $('#fCode').value = '';
    presence();
  });
  async function respondFriend(uid, ok) {
    const f = reqs.find((x) => x.uid === uid);
    if (!f) return;
    const r = await post('api/friend/respond', { uid: prof.uid, name: prof.name, level: myLevel(), pic: myPic(), target: uid, accept: ok });
    if (r && r.error) return toast(r.error);
    reqs = reqs.filter((x) => x.uid !== uid);
    reqsSeen = reqs.length;
    if (ok && P.addFriend(prof, f)) { saveProfile(); toast(`${f.name} arkadaş eklendi`); }
    else toast(ok ? 'Zaten arkadaşsınız' : 'İstek reddedildi');
    paintFriends();
    presence();
  }
  async function presence() {
    if (OFFLINE || !prof) return;
    P.weekRoll(prof, Date.now());
    const r = await post('api/presence', { uid: prof.uid, key: acctKey(), name: prof.name, level: myLevel(), pic: myPic(), week: prof.week, code: conn && conn.online && snap && snap.code && !snap.solo ? snap.code : '', friends: prof.friends.map((f) => f.uid), ...(window.AlazLobi ? window.AlazLobi.presenceExtra() : {}) });
    if (!r || r.error) return;
    if (window.AlazLobi) window.AlazLobi.onPresence(r);
    if (r.rank) {
      if (prof.weekRank && r.rank < prof.weekRank) banner(`Sıralamada yükseldin: ${r.rank}. sıra`, 'up');
      prof.weekRank = r.rank;
      store.set('okey.profile', prof);
    }
    friendInfo = r.friends || {};
    let added = false;
    for (const f of r.accepted || []) if (P.addFriend(prof, f)) { added = true; toast(`${f.name} arkadaşlık isteğini kabul etti`); }
    reqs = (r.requests || []).filter((q) => !prof.friends.some((f) => f.uid === q.uid));
    if (reqs.length > reqsSeen) toast(`${reqs[reqs.length - 1].name} sana arkadaşlık isteği gönderdi`);
    reqsSeen = reqs.length;
    if (added) saveProfile(); else renderMenu();
    if (friendsOpen) paintFriends();
  }
  setInterval(presence, 25000);
  $('#meBtn').onclick = profileSheet;
  $('#dockMe').onclick = profileSheet;
  $('#chipsBtn').onclick = chipsSheet;
  $('#dockDaily').onclick = dailySheet;
  $('#dockFriends').onclick = friendsSheet;
  $('#dockMarket').onclick = () => marketSheet('rack');
  $('#dockMissions').onclick = missionsSheet;
  $('#gemsBtn').onclick = () => marketSheet('gems');


  /* ---------- Elmas, Market, görevler, rozetler ---------- */
  const gemIco = (cls = '') => `<i class="gem${cls ? ' ' + cls : ''}" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="g1" d="M6.5 3h11L22 9l-10 12L2 9z"/><path class="g2" d="M2 9h20L12 21z"/><path class="g3" d="M6.5 3L9 9l3-6 3 6 2.5-6"/><path class="g4" d="M9 9l3 12 3-12"/></svg></i>`;
  // Masada başkalarına giden görünüm: sohbet çerçevesi ve öne çıkan rozetler
  function myLook() { return prof ? { fr: prof.frame, rk: prof.rack, bd: P.showBadges(prof) } : {}; }
  // Rozet simgeleri (özgün çizimler)
  const BADGE_ICON = {
    cards: '<path d="M7 5h8a2 2 0 0 1 2 2v12H9a2 2 0 0 1-2-2z"/><path d="M11 3h7a2 2 0 0 1 2 2v11"/>',
    laurel: '<path d="M12 20V9M12 9c-3 0-5-2-5-5 3 0 5 2 5 5zM12 9c3 0 5-2 5-5-3 0-5 2-5 5z"/><path d="M6 11c0 4 2 7 6 9M18 11c0 4-2 7-6 9"/>',
    pair: '<rect x="4" y="5" width="7" height="13" rx="1.5"/><rect x="13" y="5" width="7" height="13" rx="1.5"/><path d="M7.5 9v5M16.5 9v5"/>',
    gem: '<path d="M7 4h10l4 6-9 10L3 10z"/><path d="M3 10h18M9 4l3 6 3-6M12 10v10"/>',
    bolt: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
    flame: '<path d="M12 21c-4 0-6-3-6-6 0-4 4-6 4-10 3 2 4 4 4 6 1-1 2-2 2-4 2 2 2 5 2 8 0 3-2 6-6 6z"/>',
    gift: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M12 9v11M4 13h16M12 9c-3 0-5-1-5-3s2-2 3-1 2 4 2 4zM12 9c3 0 5-1 5-3s-2-2-3-1-2 4-2 4z"/>',
    check: '<circle cx="12" cy="12" r="8"/><path d="M8 12l3 3 5-6"/>',
    cup: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3M12 14v4M8 20h8"/>',
    crown: '<path d="M4 18h16l1-10-5 4-4-7-4 7-5-4z"/><path d="M5 21h14"/>',
    coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10c0-1 1-2 2.5-2s2.5.8 2.5 2-1 1.6-2.5 2-2.5 1-2.5 2 1 2 2.5 2 2.5-1 2.5-2"/>',
    star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  };
  const TIER = ['', 'Bronz', 'Gümüş', 'Altın', 'Elmas'];
  const medal = (b, extra = '') => `<i class="medal t${b.tier}${extra}" title="${esc(b.name)}"><svg viewBox="0 0 24 24" aria-hidden="true">${BADGE_ICON[b.icon] || BADGE_ICON.star}</svg></i>`;
  const badgeRow = (ids) => (ids || []).map((id) => P.badgeDef(id)).filter(Boolean).map((b) => `<span class="bdg">${medal(b)}<small>${esc(b.name)}</small></span>`).join('');
  function badgeGrid() {
    return P.BADGES.map((b) => {
      const got = !!prof.badges[b.id], v = Math.min(b.goal, b.val(prof));
      const pct = Math.round((v / b.goal) * 100);
      return `<div class="bcell${got ? ' got' : ''}">${medal(b, got ? '' : ' off')}<b>${esc(b.name)}</b><small>${esc(b.desc)}</small>
        ${got ? `<em class="bt t${b.tier}">${TIER[b.tier]}</em>` : `<span class="bprog"><i style="width:${pct}%"></i></span><small class="bnum">${fmt(v)}/${fmt(b.goal)} · ${gemIco('xs')}${b.gems}</small>`}</div>`;
    }).join('');
  }

  // Bir ilerleme olayı: görevleri ilerletir, rozetleri kontrol eder, haber verir
  let progQueue = [];
  function progress(ev, n = 1, quiet = false) {
    if (!prof || !n) return;
    const done = P.track(prof, ev, n, Date.now());
    for (const d of done) progQueue.push({ t: 'm', text: `Görev tamam: ${d.text}` });
    badgeCheck(true);
    store.set('okey.profile', prof);
    paintMissionDot();
    if (!quiet) flushProgress();
  }
  function badgeCheck(queue) {
    const got = P.checkBadges(prof, Date.now());
    for (const b of got) progQueue.push({ t: 'b', text: `Yeni rozet: ${b.name} · +${b.gems} Elmas` });
    if (got.length && !queue) { store.set('okey.profile', prof); flushProgress(); }
    return got;
  }
  let progBusy = false;
  function flushProgress() {
    if (progBusy || !progQueue.length) return;
    progBusy = true;
    const x = progQueue.shift();
    if (x.t === 'b') { banner(x.text, 'cup'); ping(); if (x.lv) levelFx(x.lv); } else toast(x.text);
    setTimeout(() => { progBusy = false; flushProgress(); }, x.t === 'b' ? 3600 : 2700);
  }
  function paintMissionDot() {
    const d = $('#missionDot');
    if (!d || !prof) return;
    const v = P.missionView(prof, Date.now());
    d.hidden = !v.ready;
    d.textContent = v.ready;
  }
  // Uygulamaya günün ilk girişi: üst üste giriş serisi Elmas verir
  function loginStreak() {
    if (!prof) return false;
    const r = P.loginCheck(prof, Date.now());
    if (!r) return false;
    badgeCheck(true);
    store.set('okey.profile', prof);
    renderMenu();
    if (r.gems) { setTimeout(() => { banner(`${r.streak}. gün üst üste! +${r.gems} Elmas`, 'up'); ping(); }, 700); return true; }
    return false;
  }

  /* Reklam izle, çip kazan. Ödülü sunucu verir; reklam en az P.AD_WATCH saniye açık kalmalı.
     Gerçek reklam ağı bağlanınca showRewarded() onu kullanır; o zamana kadar deneme reklamı gösterilir. */
  // iPhone'da gerçek AdMob ödüllü reklam birimi. Boş bırakılırsa reklam bölümü gizlenir (App Store'a deneme reklamı gitmesin).
  const ADMOB_IOS_UNIT = window.OKEY_ADMOB_REWARDED_IOS || 'ca-app-pub-2158600232406548/2165858557';
  const IOS_NO_ADS = IOS_APP && !ADMOB_IOS_UNIT;
  if (IOS_NO_ADS) document.documentElement.classList.add('ios-noads');
  const adLeft = () => (IOS_NO_ADS ? 0 : prof ? P.adStatus(prof, Date.now()).left : 0);
  function paintAdDot() {
    const d = $('#adDot');
    if (!d || !prof) return;
    const n = OFFLINE ? 0 : adLeft();
    d.hidden = !n; d.textContent = n;
  }
  function adSheet(why) {
    if (IOS_NO_ADS) return;
    if (OFFLINE) return toast('Reklam izleyerek çip kazanma online sürümde açılır.');
    if (NATIVE && adLeft()) preloadAd();
    const st = P.adStatus(prof, Date.now());
    const pips = Array.from({ length: st.max }, (_, i) => `<i class="${i < st.used ? 'used' : ''}"></i>`).join('');
    sheet(`<h2>Reklam izle, çip kazan</h2>${why ? `<p class="ad-why">${esc(why)}</p>` : ''}
      <div class="ad-offer"><span class="coin big" aria-hidden="true"></span><b>+${fmt(st.reward)} çip</b><small>her reklam için</small></div>
      <div class="ad-pips" aria-label="Bugün ${st.used}/${st.max} reklam izlendi">${pips}</div>
      <p class="note">${st.left ? `Bugün ${st.left} hakkın kaldı. Reklamı sonuna kadar izlersen çip hesabına yazılır.` : `Bugünkü hakların bitti. Yeni haklar ${P.duration(st.wait)} sonra.`}</p>`,
    st.left ? [['Kapat', '', null], [`Reklamı izle · +${fmt(st.reward)}`, 'gold', watchAd]] : [['Kapat', 'gold', null]], 'adsheet');
  }
  let adBusy = false;
  async function watchAd() {
    if (adBusy || !prof) return;
    adBusy = true;
    try {
      const s = await serverCall('api/ad/start');
      if (!s.nonce) { toast(s.error || 'Reklam şu an açılamadı.'); return; }
      const watched = await showRewarded(s.watch || P.AD_WATCH);
      if (watched === null) return;
      if (!watched) { toast('Reklam yarıda kapandı, ödül verilmedi.'); return; }
      const r = await serverCall('api/ad/claim', { nonce: s.nonce });
      if (!r.result) { toast(r.error || 'Ödül alınamadı.'); return; }
      fanfare();
      banner(`Reklam ödülü: +${fmt(r.result.chips)} çip`, 'up');
      renderMenu();
    } finally { adBusy = false; }
  }
  // Android ve iPhone uygulamasında AdMob ödüllü reklamı (gerçek birimler). Yalnızca "Reklamı izle" düğmesine basılınca açılır.
  // window.OKEY_ADMOB_REWARDED (Android) ve window.OKEY_ADMOB_REWARDED_IOS verilirse onlar kullanılır.
  const ADMOB_UNIT = IOS_APP ? ADMOB_IOS_UNIT : (window.OKEY_ADMOB_REWARDED || 'ca-app-pub-2158600232406548/8398251102');
  const ADMOB_TEST = false;
  let admob = null, admobReady = null;
  function nativeAds() {
    if (!NATIVE) return null;
    if (!admob) {
      admob = nativePlugin('AdMob');
      if (!admob) return null;
      admobReady = admob.initialize({ initializeForTesting: ADMOB_TEST }).catch((e) => { admob = null; adErr = 'başlatma: ' + adErrTxt(e); });
    }
    return admob;
  }
  // Reklam önceden yüklenir (reklam penceresi açılınca): oyuncu "izle"ye basınca beklemeden açılır.
  // Yüklenen reklam 50 dakika geçerli sayılır; yükleme hatası bir sonraki denemede yeniden sorulur.
  let adLoad = null, adLoadAt = 0;
  let adErr = '';   // son reklam hatası (mesajda gösterilir; nedenini bulmak için)
  const adErrTxt = (e) => String((e && (e.code || e.errorCode || e.message)) || e || '').replace(/\s+/g, ' ').slice(0, 60);
  function preloadAd() {
    const ad = nativeAds();
    if (!ad || (adLoad && Date.now() - adLoadAt < 50 * 60000)) return adLoad;
    adLoadAt = Date.now();
    adLoad = Promise.resolve(admobReady).then(() => {
      if (!admob) throw new Error('admob yok');
      return ad.prepareRewardVideoAd({ adId: ADMOB_UNIT, isTesting: ADMOB_TEST });
    });
    adLoad.catch((e) => { adLoad = null; adErr = adErrTxt(e); });
    return adLoad;
  }
  // iPhone: reklam kişiselleştirme izni (App Tracking Transparency) ilk reklamdan hemen önce bir kez sorulur.
  // İzin verilmezse kişiselleştirilmemiş reklam istenir (npa).
  async function iosTrackingAllowed(ad) {
    try {
      let s = (await ad.trackingAuthorizationStatus()).status;
      if (s === 'notDetermined') { await ad.requestTrackingAuthorization(); s = (await ad.trackingAuthorizationStatus()).status; }
      return s === 'authorized';
    } catch (e) { return false; }
  }
  async function nativeRewarded() {
    const ad = nativeAds();
    if (!ad) return null;
    await admobReady;
    if (!admob) return null;
    const npa = IOS_APP ? !(await iosTrackingAllowed(ad)) : false;
    if (npa) { adLoad = null; await ad.prepareRewardVideoAd({ adId: ADMOB_UNIT, isTesting: ADMOB_TEST, npa: true }); }
    else { try { await preloadAd(); } catch (e) { adLoad = null; adErr = adErrTxt(e); await ad.prepareRewardVideoAd({ adId: ADMOB_UNIT, isTesting: ADMOB_TEST }); } }
    adLoad = null;
    return new Promise((resolve) => {
      let earned = false, settled = false;
      const hs = [];
      const fin = (v) => { if (settled) return; settled = true; hs.forEach((h) => h && h.remove && h.remove()); resolve(v); };
      Promise.all([
        ad.addListener('onRewardedVideoAdReward', () => { earned = true; }),
        ad.addListener('onRewardedVideoAdDismissed', () => setTimeout(() => fin(earned), 300)),
        ad.addListener('onRewardedVideoAdFailedToShow', () => fin(null)),
      ]).then((x) => { hs.push(...x); return ad.showRewardVideoAd(); })
        .then(() => { earned = true; })
        .catch(() => fin(earned || null));
    });
  }
  async function showRewarded(sec) {
    if (NATIVE) {
      const t0 = Date.now();
      let r = null;
      try { r = await nativeRewarded(); } catch (e) { r = null; adErr = adErrTxt(e); }
      if (r === false) return false;
      if (r === true) {
        // sunucu reklamın en az belirli süre açık kaldığını kontrol eder
        const wait = sec * 1000 - (Date.now() - t0) + 400;
        if (wait > 0) await new Promise((ok) => setTimeout(ok, wait));
        return true;
      }
      // gerçek reklam birimi varken reklam yüklenemezse ödül yok; deneme biriminde deneme reklamına düşer
      if (!ADMOB_TEST) { toast('Şu an reklam bulunamadı. Birkaç dakika sonra tekrar dene, hakkın gitmedi.' + (adErr ? ' (' + adErr + ')' : '')); return null; }
    }
    return showTestAd(sec);
  }
  function showTestAd(sec) {
    return new Promise((resolve) => {
      const box = $('#adPlayer'), cd = $('#adCd'), bar = $('#adBar'), get = $('#adGet'), close = $('#adClose');
      let left = sec, done = false;
      box.hidden = false; get.disabled = true; get.textContent = 'Ödülü al'; close.textContent = 'Kapat';
      cd.textContent = left; bar.style.transition = 'none'; bar.style.width = '0%';
      requestAnimationFrame(() => { bar.style.transition = `width ${sec}s linear`; bar.style.width = '100%'; });
      const tick = setInterval(() => {
        left--;
        cd.textContent = Math.max(0, left);
        if (left <= 0) { clearInterval(tick); done = true; get.disabled = false; cd.textContent = '✓'; ping(); }
      }, 1000);
      const end = (ok) => { clearInterval(tick); box.hidden = true; get.onclick = close.onclick = null; resolve(ok); };
      get.onclick = () => done && end(true);
      close.onclick = () => (done ? end(true) : confirmAdClose(() => end(false)));
    });
  }
  function confirmAdClose(yes) {
    const n = $('#adNote');
    if (n.dataset.warn === '1') { n.dataset.warn = ''; n.textContent = 'Gerçek reklamlar bağlanana kadar bu deneme reklamı gösterilir.'; return yes(); }
    n.dataset.warn = '1';
    n.textContent = 'Şimdi kapatırsan ödül verilmez. Yine de kapatmak için bir daha dokun.';
    setTimeout(() => { if (n.dataset.warn === '1') { n.dataset.warn = ''; n.textContent = 'Gerçek reklamlar bağlanana kadar bu deneme reklamı gösterilir.'; } }, 3500);
  }
  $('#dockAd').onclick = () => adSheet();
  // Çipi yetmeyen oyuncuya reklam ve acil çip seçeneği
  function lowChips(msg) {
    if (OFFLINE || !adLeft()) { const r = P.rescueStatus(prof, Date.now()); if (!r.ready) return toast(msg); }
    const r = P.rescueStatus(prof, Date.now());
    const buttons = [['Kapat', '', null]];
    if (r.ready) buttons.push([`Acil çip +${fmt(r.reward)}`, adLeft() && !OFFLINE ? '' : 'gold', () => { const n = P.claimRescue(prof, Date.now()); saveProfile(); toast(`+${fmt(n)} çip`); }]);
    if (!OFFLINE && adLeft()) buttons.push([`Reklam izle · +${fmt(P.AD_REWARD)}`, 'gold', watchAd]);
    sheet(`<h2>Çipin yetmiyor</h2><p class="ad-why">${esc(msg)}</p>
      <p class="note">${!OFFLINE && adLeft() ? `Kısa bir reklam izleyerek ${fmt(P.AD_REWARD)} çip kazanabilirsin. Bugün ${adLeft()} hakkın var.` : 'Acil çip hakkın hazır.'}</p>`, buttons, 'adsheet');
  }

  /* Gerçek parayla çip: Android uygulamasında Google Play, iPhone uygulamasında App Store ile.
     Çipi sunucu verir: Google'a sorar ya da Apple'ın imzalı işlem kaydını doğrular. */
  const STORE = IOS_APP ? 'App Store' : 'Google Play';
  const iap = () => nativePlugin('NativePurchases');
  let chipPrices = null, buyBusy = '', priceErr = '', priceAt = 0;
  const IAP_IDS = P.CHIP_PACKS.concat(P.GEM_PACKS).map((x) => x.id);   // çip ve Elmas paketleri (Play ürün kimlikleri)
  async function loadChipPrices() {
    const p = iap();
    // fiyatlar bir kez sorulur; Play vermezse en erken 30 sn sonra yeniden (market yeniden boyanınca döngüye girmez)
    if (!p || (chipPrices && !(priceErr && Date.now() - priceAt > 30000))) return;
    chipPrices = {}; priceAt = Date.now();
    try {
      const r = await p.getProducts({ productIdentifiers: IAP_IDS, productType: 'inapp' });
      for (const x of (r && r.products) || []) chipPrices[x.identifier] = x.priceString;
      priceErr = Object.keys(chipPrices).length ? '' : 'none';
    } catch (e) {
      // Play paketleri vermedi: market yeniden açılınca tekrar sorulur (sürekli yeniden sormaz)
      priceErr = String((e && (e.code || e.message)) || 'hata');
    }
    paintMarket();
  }
  // StoreKit'in istediği UUID biçiminde, oyuncu kimliğinden türeyen sabit etiket (sunucu apple.js accountUuid ile aynı)
  async function iosAccountToken(uid) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('alaz-okey:' + uid));
    const h = Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
  }
  async function sendPurchase(id, token, quiet) {
    const r = await serverCall('api/buy', IOS_APP ? { productId: id, token, platform: 'ios' } : { productId: id, token });
    if (r.granted) { fanfare(); banner(`+${fmt(r.granted)} çip yüklendi`, 'up'); }
    else if (r.pending && !quiet) toast(r.error);
    else if (r.error && !quiet && !r.done) toast(r.error);
    if (r.gems) { fanfare(); banner(`+${fmt(r.gems)} Elmas yüklendi`, 'up'); }
    return r;
  }
  async function buyChips(id) {
    const p = iap();
    if (!p || buyBusy || OFFLINE || !prof) return;
    buyBusy = id; paintMarket();
    try {
      if (IOS_APP) {
        const tx = await p.purchaseProduct({ productIdentifier: id, productType: 'inapp', appAccountToken: await iosAccountToken(prof.uid), isConsumable: true, autoAcknowledgePurchases: false });
        if (tx && tx.jwsRepresentation) await iosDeliver(tx);
        return;
      }
      const tx = await p.purchaseProduct({ productIdentifier: id, productType: 'inapp', appAccountToken: 'u-' + prof.uid, isConsumable: false, autoAcknowledgePurchases: false });
      const token = tx && (tx.purchaseToken || tx.transactionId);
      if (token) await sendPurchase(id, token);
    } catch (e) {
      const m = String((e && (e.code || e.message)) || '');
      const why = buyErrorText(m);
      if (why) { toast(why); if (/PENDING|ALREADY_OWNED|pending/i.test(m)) setTimeout(recoverPurchases, 1500); return; }
      if (!/cancel/i.test(m)) toast('Satın alma tamamlanamadı. Ücret alındıysa çipin otomatik yüklenecek.');
    } finally { buyBusy = ''; paintMarket(); }
  }
  // iPhone: sunucu çipi yükleyince (ya da kalıcı olarak reddedince) işlem StoreKit'te bitirilir; bitmeyen işlem sonra yeniden denenir
  async function iosDeliver(t, quiet) {
    const p = iap();
    if (!p || !t || !t.jwsRepresentation || !IAP_IDS.includes(t.productIdentifier)) return;
    const r = await sendPurchase(t.productIdentifier, t.jwsRepresentation, quiet);
    if (r && r.done && t.transactionId) { try { await p.finishTransaction({ transactionId: String(t.transactionId) }); } catch (e) { /* sonra yeniden */ } }
  }
  let iosListen = false;
  // Uygulama açılınca yarım kalan satın almalar (çip yüklenmeden kapanan uygulama, onay bekleyen ödeme) tamamlanır
  async function recoverPurchases() {
    const p = iap();
    if (!p || OFFLINE || !prof) return;
    if (IOS_APP) {
      if (!iosListen) {
        iosListen = true;
        // "Satın almayı sor" gibi sonradan onaylanan ödemeler
        try { p.addListener('transactionUpdated', (t) => { if (t && t.needsFinish) iosDeliver(t, true); }); } catch (e) {}
      }
      try {
        const r = await p.getUnfinishedTransactions();
        for (const t of (r && r.transactions) || []) await iosDeliver(t, true);
      } catch (e) { /* sonra yeniden denenir */ }
      return;
    }
    try {
      const r = await p.getPurchases({ productType: 'inapp' });
      for (const t of (r && r.purchases) || []) {
        const token = t.purchaseToken || t.transactionId;
        if (token && IAP_IDS.includes(t.productIdentifier)) await sendPurchase(t.productIdentifier, token, true);
      }
    } catch (e) { /* sonra yeniden denenir */ }
  }
  // Google Play hata kodlarının Türkçe açıklaması (bilinmeyen kodda boş döner, genel mesaj gösterilir)
  function buyErrorText(code) {
    if (/PURCHASE_PENDING|pending/i.test(code)) return 'Ödeme onay bekliyor. Onaylanınca çipin otomatik yüklenecek.';
    if (/ITEM_ALREADY_OWNED/.test(code)) return 'Önceki satın alman tamamlanıyor, çipin birazdan yüklenecek.';
    if (/ITEM_UNAVAILABLE|PRODUCT_NOT_FOUND/.test(code)) return 'Bu paket şu an satışta değil.';
    if (/BILLING_UNAVAILABLE/.test(code)) return 'Bu cihazda Google Play ödemesi açık değil. Play Store hesabını kontrol et.';
    if (/NETWORK_ERROR|SERVICE_UNAVAILABLE|SERVICE_DISCONNECTED|SERVICE_TIMEOUT/.test(code)) return 'Google Play\'e bağlanılamadı. İnternetini kontrol edip tekrar dene.';
    return '';
  }
  // Yarım kalan satın almalar: uygulamaya dönünce ve birkaç dakikada bir yeniden denenir (onay bekleyen ödeme, sunucuya ulaşamama)
  let recoverAt = 0;
  function recoverSoon() {
    if (!NATIVE || !acct.ready || Date.now() - recoverAt < 60000) return;
    recoverAt = Date.now();
    recoverPurchases();
  }
  if (NATIVE) {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(recoverSoon, 1500); });
    setInterval(recoverSoon, 4 * 60000);
  }
  // Paket düğmesi: Play'in verdiği yerel fiyatla satın al; fiyat yoksa neden yok
  function packBtn(id, can) {
    const price = can && chipPrices && chipPrices[id];
    return !can ? '<button type="button" class="btn small" disabled>Uygulamada</button>'
      : buyBusy === id ? '<button type="button" class="btn small" disabled>Bekleniyor…</button>'
      : price ? `<button type="button" class="btn small gold" data-act="mk-chips" data-id="${id}">${esc(price)}</button>`
      : `<button type="button" class="btn small" disabled>${chipPrices && (priceErr || Object.keys(chipPrices).length) ? 'Yakında' : 'Yükleniyor…'}</button>`;
  }
  // Play hiçbir paketi vermediyse kısa açıklama (ör. uygulama Play'den yüklenmemiş, ürünler henüz etkin değil)
  function priceWhy(can, list) {
    if (!can || !chipPrices || list.some((x) => chipPrices[x.id])) return '';
    if (!priceErr) return '';
    const why = IOS_APP ? 'Paketler App Store\'dan alınamadı. İnternetini kontrol et.'
      : /BILLING_UNAVAILABLE/.test(priceErr) ? 'Bu cihazda Google Play ödemesi açık değil.'
      : /NETWORK|SERVICE/.test(priceErr) ? 'Google Play\'e bağlanılamadı.'
      : 'Paketler Google Play\'den alınamadı. Oyunu Play Store\'dan yüklediğinden emin ol.';
    return `<p class="note mk-note">${why} Marketi kapatıp açınca yeniden denenir.</p>`;
  }
  function gemsBody() {
    const can = !!iap() && !OFFLINE;
    const packs = P.GEM_PACKS.map((g) => `<div class="pack${g.tag ? ' hot' : ''}">${g.tag ? `<em class="ptag">${g.tag}</em>` : ''}
        <span class="pgems">${gemIco('lg')}</span><b>${fmt(g.gems)}</b><small>${g.name}${g.bonus ? ` · %${g.bonus} bonus` : ''}</small>${packBtn(g.id, can)}</div>`).join('') + priceWhy(can, P.GEM_PACKS);
    return `<div class="packs">${packs}</div>
      <p class="note mk-note">${can ? `Ödeme ${STORE} ile yapılır. Elmas yalnızca oyunda kullanılır, gerçek paraya çevrilemez ve geri alınamaz.`
        : 'Elmas satın alma mobil uygulamada açılır.'} Elmas'ı oyunda da kazanırsın: üst üste her gün gir, günlük görevlerin üçünü bitir, rozet kazan, çarkta nadir Elmas dilimini yakala.</p>`;
  }
  function chipsBody() {
    const can = !!iap() && !OFFLINE;
    const packs = P.CHIP_PACKS.map((c) => {
      const btn = packBtn(c.id, can);
      return `<div class="pack chippack${c.tag ? ' hot' : ''}">${c.tag ? `<em class="ptag">${c.tag}</em>` : ''}
        <span class="pchip"><i></i><i></i><i></i></span><b>${fmt(c.chips)}</b><small>${c.name} · çip</small>${btn}</div>`;
    }).join('') + priceWhy(can, P.CHIP_PACKS);
    return `<div class="packs">${packs}</div>
      <p class="note mk-note">${can ? `Ödeme ${STORE} ile yapılır. Çip yalnızca oyunda kullanılır, gerçek paraya çevrilemez ve geri alınamaz.`
        : 'Çip satın alma mobil uygulamada açılır. Çip yalnızca oyunda kullanılır, gerçek paraya çevrilemez.'}</p>`;
  }

  /* Market */
  let mkTab = 'rack', mkArm = '';
  const itemList = (kind) => (kind === 'rack' ? P.RACKS : P.FRAMES);
  function rackPreview(id) {
    return `<span class="rkprev" data-th="${id}"><span class="tile c2"><b>7</b><i></i></span><span class="tile c2"><b>8</b><i></i></span><span class="tile c2"><b>9</b><i></i></span><span class="tile c0"><b>5</b><i></i></span></span>`;
  }
  const framePreview = (id) => `<span class="frprev"><span class="msg fr-${id}"><small>${esc(prof.name)}</small>Kolay gelsin!</span></span>`;
  function marketBody() {
    const lv = myLevel();
    if (mkTab === 'chips') { loadChipPrices(); return chipsBody(); }
    if (mkTab === 'gems') {
      loadChipPrices();
      return gemsBody();
    }
    const cur = prof[mkTab];
    return `<div class="mk-grid">${itemList(mkTab).map((it) => {
      const own = P.owns(prof, mkTab, it.id), on = cur === it.id, locked = !own && lv < it.lv;
      const arm = mkArm === mkTab + ':' + it.id;
      const btn = on ? '<button type="button" class="btn small" disabled>✓ Kullanılıyor</button>'
        : own ? `<button type="button" class="btn small gold" data-act="mk-eq" data-id="${it.id}">Kullan</button>`
        : locked ? `<button type="button" class="btn small" disabled>🔒 ${it.lv}. seviye</button>`
        : `<button type="button" class="btn small ${arm ? 'green' : 'gold'}" data-act="mk-buy" data-id="${it.id}">${arm ? 'Onayla' : 'Al'} ${gemIco('xs')}${fmt(it.price)}</button>`;
      return `<div class="mk-item t${it.tier}${on ? ' on' : ''}${locked ? ' lock' : ''}">${mkTab === 'rack' ? rackPreview(it.id) : framePreview(it.id)}
        <div class="mk-txt"><b>${esc(it.name)}</b><small>${esc(it.desc)}</small></div>${btn}</div>`;
    }).join('')}</div>`;
  }
  function paintMarket() {
    const box = $('#mkBody');
    if (!box) return;
    box.innerHTML = marketBody();
    for (const b of document.querySelectorAll('.mk-tabs [data-tab]')) b.classList.toggle('on', b.dataset.tab === mkTab);
    const g = $('#mkGems'); if (g) g.textContent = fmt(prof.gems);
  }
  function marketSheet(tab) {
    if (!prof) return;
    mkTab = tab || mkTab; mkArm = '';
    sheet(`<button type="button" class="x wclose" data-act="close" aria-label="Kapat">✕</button>
      <div class="mk-head"><h2>Market</h2><span class="mk-bal">${gemIco()}<b id="mkGems">${fmt(prof.gems)}</b><small>Elmas</small></span></div>
      <div class="mk-tabs" role="tablist"><button type="button" data-tab="rack" role="tab">Istaka</button><button type="button" data-tab="frame" role="tab">Sohbet çerçevesi</button><button type="button" data-tab="gems" role="tab">${gemIco('xs')}Elmas al</button><button type="button" data-tab="chips" role="tab">Çip al</button></div>
      <div id="mkBody" class="mk-body"></div>`, [], 'mksheet');
    paintMarket();
  }
  $('#sheet').addEventListener('click', (e) => {
    const t = e.target.closest('.mk-tabs [data-tab]');
    if (t) { mkTab = t.dataset.tab; mkArm = ''; return paintMarket(); }
    const cb = e.target.closest('[data-act="mk-chips"]');
    if (cb) return buyChips(cb.dataset.id);
    const b = e.target.closest('[data-act="mk-buy"],[data-act="mk-eq"]');
    if (!b || !prof) return;
    const id = b.dataset.id;
    if (b.dataset.act === 'mk-eq') {
      P.equip(prof, mkTab, id); saveProfile(); presence(); paintMarket();
      return toast(`${P.shopItem(mkTab, id).name} takıldı`);
    }
    if (mkArm !== mkTab + ':' + id) { mkArm = mkTab + ':' + id; return paintMarket(); }   // ilk dokunuş onay ister
    mkArm = '';
    const r = P.buyItem(prof, mkTab, id);
    if (!r.ok) { toast(r.msg); return paintMarket(); }
    badgeCheck(true);
    saveProfile(); presence(); paintMarket(); fanfare();
    banner(r.msg, 'up');
    setTimeout(flushProgress, 3400);
  });

  /* Günlük görevler */
  function missionsSheet() {
    if (!prof) return;
    const v = P.missionView(prof, Date.now());
    const rows = v.list.map((m) => {
      const pct = Math.round((m.n / m.goal) * 100);
      const btn = m.claimed ? '<span class="ms-ok">✓ Alındı</span>'
        : m.done ? `<button type="button" class="btn small gold" data-act="ms-claim" data-id="${m.id}">Ödülü al</button>`
        : `<span class="ms-cnt">${m.n}/${m.goal}</span>`;
      return `<div class="ms${m.done ? ' done' : ''}${m.claimed ? ' claimed' : ''}"><span class="ms-ic" aria-hidden="true">${m.claimed ? '✓' : m.done ? '★' : ''}</span>
        <div class="ms-txt"><b>${esc(m.text)}</b><span class="ms-bar"><i style="width:${pct}%"></i></span>
        <small><i class="coin sm" aria-hidden="true"></i>${fmt(m.chips)} çip · +${m.xp} XP</small></div>${btn}</div>`;
    }).join('');
    const done = v.list.filter((m) => m.claimed).length;
    const bonus = v.bonus ? '<span class="ms-ok">✓ Alındı</span>' : `<span class="ms-cnt">${done}/3</span>`;
    const next = P.loginGems(prof.loginStreak + 1);
    sheet(`<button type="button" class="x wclose" data-act="close" aria-label="Kapat">✕</button>
      <div class="ms-head"><h2>Günlük görevler</h2><small>Yenilenmesine <b id="msLeft">${hms(v.left)}</b></small></div>
      <div class="ms-list">${rows}
        <div class="ms bonus${v.bonus ? ' claimed' : ''}"><span class="ms-ic" aria-hidden="true">${gemIco()}</span><div class="ms-txt"><b>Üç görevi de bitir</b><small>+${P.MISSION_BONUS_GEMS} Elmas bonus</small></div>${bonus}</div>
      </div>
      <p class="note ms-streak">${gemIco('xs')} Giriş serin: <b>${prof.loginStreak} gün</b>. Yarın da gelirsen <b>+${next} Elmas</b>.</p>`, [], 'mssheet');
  }
  $('#sheet').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="ms-claim"]');
    if (!b || !prof) return;
    const r = P.claimMission(prof, b.dataset.id, Date.now());
    if (!r) return;
    badgeCheck(true);
    saveProfile(); paintMissionDot(); ping();
    missionsSheet();
    banner(`+${fmt(r.chips)} çip · +${r.xp} XP${r.gems ? ` · +${r.gems} Elmas` : ''}`, 'up');
    for (const lv of r.levelUps) progQueue.push({ t: 'b', text: `Seviye atladın: ${lv}. seviye`, lv });
    setTimeout(flushProgress, 3400);
  });
  setInterval(() => { const el = $('#msLeft'); if (el && prof && !document.hidden) setText(el, hms(P.dayLeft(Date.now()))); }, 1000);

  /* ---------- ses ve titreşim ---------- */
  function unlockAudio() {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
  }
  function ping() {
    if (navigator.vibrate) try { navigator.vibrate(60); } catch {}
    if (!audio || !soundOn) return;
    const o = audio.createOscillator(), v = audio.createGain();
    o.frequency.value = 660;
    v.gain.setValueAtTime(0.08, audio.currentTime);
    v.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.25);
    o.connect(v).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.25);
  }

  // Taş atma sesi: kısa tok bir "tak"
  // Taş atma sesi: kısık, yumuşak bir tık (önceki hâlinin yaklaşık üçte biri)
  function clack() {
    if (!audio || !soundOn) return;
    try {
      const t = audio.currentTime, len = Math.floor(audio.sampleRate * 0.05);
      const buf = audio.createBuffer(1, len, audio.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = audio.createBufferSource(), f = audio.createBiquadFilter(), gn = audio.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.9; gn.gain.value = 0.26;
      src.connect(f).connect(gn).connect(audio.destination); src.start(t);
      const o = audio.createOscillator(), og = audio.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.09);
      og.gain.setValueAtTime(0.08, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      o.connect(og).connect(audio.destination); o.start(t); o.stop(t + 0.12);
    } catch {}
  }
  function chime() {
    if (!audio || !soundOn) return;
    try {
      [880, 1320].forEach((fr, i) => {
        const t = audio.currentTime + i * 0.09, o = audio.createOscillator(), gn = audio.createGain();
        o.frequency.value = fr; gn.gain.setValueAtTime(0.07, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        o.connect(gn).connect(audio.destination); o.start(t); o.stop(t + 0.32);
      });
    } catch {}
  }

  /* ---------- hediyeler ---------- */
  $('#stage').addEventListener('click', (e) => {
    const p = e.target.closest('.player[data-seat]');
    if (!p || !snap || !snap.game || drag || !$('#overlay').hidden) return;
    playerCard(Number(p.dataset.seat));
  });
  // Oyuncu bilgi kartı: isim, seviye, arkadaş ekle, hediye
  function playerCard(seat) {
    const s = snap.seats[seat];
    if (!s || seat === snap.game.me || !prof) return;
    const lv = s.level || 1;
    const friend = s.fc && prof.friends.some((f) => f.fc === s.fc);
    const tag = s.bot ? '<span class="pc-tag bot">Bilgisayar</span>' : '<span class="pc-tag">Oyuncu</span>';
    const add = s.bot ? '<button type="button" class="btn" disabled>Bilgisayar oyuncusu eklenemez</button>'
      : friend ? '<button type="button" class="btn" disabled>✓ Arkadaşın</button>'
      : s.fc ? `<button type="button" class="btn gold" data-act="pfriend" data-fc="${esc(s.fc)}">＋ Arkadaş ekle</button>`
      : '<button type="button" class="btn" disabled>Arkadaş kodu yok</button>';
    sheet(`<div class="pcard"${pkOf(s) ? ` data-pk="${pkOf(s)}"` : ''}>${avatar(s.name, seat, s.pic)}<div class="pc-info"><b>${esc(s.name)}</b>${tag}
        <span class="pc-lv"><i>Seviye</i>${lv}</span>
        <small>${snap.totals[seat]} puan bu maçta${s.fc && !s.bot ? ` · kod ${esc(s.fc)}` : ''}</small>
        ${pkOf(s) ? `<span class="pc-rk" data-pk="${pkOf(s)}"><i aria-hidden="true">${PK_EM[pkOf(s)]}</i>${esc((P.shopItem('rack', s.rk) || {}).name || '')} ıstaka</span>` : ''}</div></div>
      ${s.bd && s.bd.length ? `<div class="pc-badges">${badgeRow(s.bd)}</div>` : '<p class="note pc-nob">Henüz rozeti yok.</p>'}
      <div class="pc-acts">${add}<button type="button" class="btn" data-act="pgifts" data-seat="${seat}">🎁 Hediye gönder</button></div>
      ${!s.bot && s.fc ? `<div class="pc-acts pc-mod">${P0.isBlocked(prof, s.fc)
        ? `<button type="button" class="btn" data-act="punblock" data-fc="${esc(s.fc)}">Engeli kaldır</button>`
        : `<button type="button" class="btn" data-act="pblock" data-fc="${esc(s.fc)}" data-name="${esc(s.name)}">🚫 Engelle</button>`}
        <button type="button" class="btn" data-act="preport" data-fc="${esc(s.fc)}" data-name="${esc(s.name)}">⚑ Şikayet et</button></div>` : ''}`,
    [['Kapat', '', null]], 'pcsheet');
  }
  async function addFriendCode(fc) {
    if (OFFLINE) return toast('Arkadaş eklemek için online sürümde oyna.');
    const r = await post('api/friend/add', { uid: prof.uid, name: prof.name, level: myLevel(), pic: myPic(), target: fc });
    if (!r || r.error) return toast((r && r.error) || 'Şu an eklenemedi, biraz sonra dene.');
    closeSheet();
    if (r.friend) { toast(P.addFriend(prof, r.friend) ? `${r.friend.name} arkadaş eklendi` : 'Zaten arkadaşsınız'); saveProfile(); }
    else if (r.already) toast('Zaten arkadaşsınız');
    else toast(`${r.name || 'Oyuncu'} adlı oyuncuya istek gönderildi.`);
  }
  /* ---------- engelleme ve şikayet ---------- */
  function blockPlayer(fc, name) {
    if (!prof || !fc) return;
    confirmSheet(`${name || 'Bu oyuncu'} engellensin mi? Mesajlarını artık görmezsin. Ayarlar → Engellenenler'den kaldırabilirsin.`, 'Engelle', () => {
      P.block(prof, fc, name); saveProfile();
      if (snap) syncChat(snap.chat || []);
      toast(`${name || 'Oyuncu'} engellendi`);
    });
  }
  const REASONS = [['kufur', 'Küfür / hakaret'], ['taciz', 'Taciz / rahatsız etme'], ['hile', 'Hile şüphesi'], ['isim', 'Uygunsuz isim'], ['diger', 'Diğer']];
  function reportSheet(fc, name, n) {
    if (OFFLINE) return toast('Şikayet için online sürümde oyna.');
    const m = n && snap ? (snap.chat || []).find((x) => String(x.n) === String(n)) : null;
    sheet(`<h2>${esc(name || 'Oyuncu')} için şikayet</h2>
      ${m ? `<p class="note rp-quote">“${esc(m.text)}”</p>` : ''}
      <div class="rp-reasons" role="radiogroup" aria-label="Şikayet nedeni">${REASONS.map(([id, t], i) => `<label><input type="radio" name="rpr" value="${id}"${i ? '' : ' checked'}> ${t}</label>`).join('')}</div>
      <textarea id="rpNote" maxlength="200" rows="2" placeholder="İstersen kısaca anlat (isteğe bağlı)"></textarea>
      <div class="pc-acts"><button type="button" class="btn gold" data-act="rpsend" data-fc="${esc(fc)}" data-name="${esc(name || '')}" data-text="${esc(m ? m.text : '')}">Şikayeti gönder</button></div>
      <p class="note">Şikayetin incelenir. Bu oyuncuyu ayrıca engelleyebilirsin.</p>`, [['Vazgeç', '', null]]);
  }
  async function sendReport(b) {
    const r0 = document.querySelector('input[name="rpr"]:checked');
    b.disabled = true;
    const r = await post('api/report', { uid: prof.uid, key: acctKey(), fc: b.dataset.fc, name: b.dataset.name, text: b.dataset.text,
      reason: r0 ? r0.value : 'diger', note: ($('#rpNote') || {}).value || '', room: (snap && snap.code) || '' });
    if (r && r.ok) { closeSheet(); toast('Şikayetin alındı, teşekkürler'); return; }
    b.disabled = false;
    toast((r && r.error) || 'Şikayet şu an gönderilemedi. Biraz sonra tekrar dene.');
  }
  function blockedSheet() {
    const list = (prof && prof.blocked) || [];
    sheet(`<h2>Engellenenler</h2>${list.length ? `<div class="blist">${list.map((x) => `<div class="brow"><b>${esc(x.name)}</b><small>${esc(x.fc)}</small><button type="button" class="btn" data-act="unblk" data-fc="${esc(x.fc)}">Kaldır</button></div>`).join('')}</div>`
      : '<p class="note">Engellediğin oyuncu yok. Bir oyuncuyu engellemek için masada adına ya da mesajına dokun.</p>'}`, [['Kapat', '', null]]);
  }
  let admin = false;
  function setAdmin(on) { admin = on; const b = $('#reportsBtn'); if (b) b.hidden = !on; }
  async function adminReports(remove) {
    const r = await post('api/reports', { uid: prof.uid, key: acctKey(), remove: remove || '' });
    if (!r || !r.reports) return toast((r && r.error) || 'Şikayetler açılamadı.');
    const when = (t) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    sheet(`<h2>Şikayetler (${r.reports.length})</h2>${r.reports.length ? `<div class="blist rplist">${r.reports.map((x) => `<div class="brow rprow">
        <div><b>${esc(x.target.name || '?')}</b> <small>${esc(x.target.fc)}</small> · <em>${esc(x.reasonText)}</em>
        ${x.text ? `<p class="rp-quote">“${esc(x.text)}”</p>` : ''}${x.note ? `<p>${esc(x.note)}</p>` : ''}
        <small>${when(x.at)} · şikayet eden: ${esc(x.from.name)} (${esc(x.from.fc)})${x.room ? ' · masa ' + esc(x.room) : ''}</small></div>
        <button type="button" class="btn" data-act="rpdel" data-id="${esc(x.id)}">Tamam</button></div>`).join('')}</div>`
      : '<p class="note">Bekleyen şikayet yok.</p>'}`, [['Kapat', '', null]]);
  }
  function giftSheet(seat) {
    const s = snap.seats[seat];
    if (!s || seat === snap.game.me || !prof) return;
    const cells = P.GIFTS.map((g) => `<button type="button" class="pgift${prof.chips < g.price ? ' off' : ''}" data-act="gift" data-to="${seat}" data-id="${g.id}"><em class="gi">${g.icon}</em><b>${g.name}</b><small><i class="coin sm" aria-hidden="true"></i>${fmt(g.price)}</small></button>`).join('');
    sheet(`<h2>${esc(s.name)} için hediye</h2><div class="gifts-grid">${cells}</div>
      <p class="note">Çipin: ${fmt(prof.chips)}. Hediye oyuncunun yanında oyun bitene kadar durur.</p>`, [['Kapat', '', null]]);
  }
  async function sendGift(to, id) {
    const g = P.GIFTS.find((x) => x.id === id);
    if (!g || !prof) return;
    if (prof.chips < g.price) return toast('Çipin yetmiyor.');
    closeSheet();
    const r = await send('gift', { to: Number(to), id });
    if (r && r.ok) { prof.chips = Math.max(0, prof.chips - (r.price || g.price)); record('gift', [g.id]); saveProfile(); progress('gift'); }
  }
  // Sahne koordinatları: dik tutulan telefonda sahne döndürülmüş durur
  function toLocal(px, py) {
    const r = $('#stage').getBoundingClientRect();
    const z = STAGE_Z || 1;
    return document.body.classList.contains('rot') ? [(py - r.top) / z, (r.right - px) / z] : [(px - r.left) / z, (py - r.top) / z];
  }
  function plateEl(seat) {
    const g = snap.game;
    return seat === g.me ? $('#roundInfo') : document.querySelector(`.player[data-seat="${seat}"]`);
  }
  function flyGift(ev) {
    const gf = P.GIFTS.find((x) => x.id === ev.gift);
    const a = plateEl(ev.seat), b = plateEl(ev.to);
    const done = () => { flying.delete(ev.n); if (snap && snap.game) { try { renderPlayers(); renderGame(); } catch {} } };
    if (!gf || !a || !b || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return done();
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const [x1, y1] = toLocal(ra.left + ra.width / 2, ra.top + ra.height / 2);
    const [x2, y2] = toLocal(rb.left + rb.width / 2, rb.top + rb.height + 8);
    const el = document.createElement('div');
    el.className = 'flygift'; el.textContent = gf.icon;
    $('#stage').appendChild(el);
    const mx = (x1 + x2) / 2, my = Math.min(y1, y2) - 46;
    const anim = el.animate([
      { transform: `translate(${x1}px,${y1}px) scale(.5)`, opacity: 0 },
      { transform: `translate(${x1}px,${y1}px) scale(1.4)`, opacity: 1, offset: 0.18 },
      { transform: `translate(${mx}px,${my}px) scale(1.6)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${x2}px,${y2}px) scale(1)`, opacity: 1 },
    ], { duration: 1200, easing: 'ease-in-out', fill: 'forwards' });
    anim.onfinish = () => { el.remove(); chime(); done(); };
    anim.oncancel = () => { el.remove(); done(); };
  }

  /* ---------- kazanma kutlaması ---------- */
  let fxRaf = 0, fxTimer = 0;
  function celebrate(s) {
    const t = s.totals, names = (list) => list.map((i) => (s.seats[i] ? s.seats[i].name : '—'));
    let winSeats;
    if (s.options.esli) {
      const a = t[0] + t[2], b = t[1] + t[3];
      winSeats = a === b ? [] : a < b ? [0, 2] : [1, 3];
    } else {
      const best = Math.min(...t);
      winSeats = t.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
      if (winSeats.length === 4) winSeats = [];
    }
    const win = $('#win'), cv = $('#fx');
    if (!winSeats.length) {
      win.innerHTML = '<div class="win-card"><h2>Berabere!</h2><p class="names">İyi mücadeleydi</p></div>';
      win.hidden = false; clearTimeout(fxTimer); fxTimer = setTimeout(() => { win.hidden = true; }, 3800);
      return;
    }
    const mine = winSeats.includes(s.game.me);
    win.innerHTML = `<div class="win-card"><div class="trophy">🏆</div><h2>Tebrikler!</h2><p class="names">${names(winSeats).map(esc).join(' &amp; ')}</p><small>${mine ? (winSeats.length > 1 ? 'Maçı kazandınız' : 'Maçı kazandın') : s.options.esli ? 'Kazanan takım' : 'Maçın galibi'}</small></div>`;
    win.hidden = false;
    clearTimeout(fxTimer); fxTimer = setTimeout(() => { win.hidden = true; }, 4200);
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const W = Math.max(200, $('#stage').clientWidth), H = Math.max(120, $('#stage').clientHeight);
    cv.width = W; cv.height = H; cv.hidden = false;
    const ctx = cv.getContext('2d'), parts = [], colors = ['#ffd36b', '#ff6b5b', '#4fd1a1', '#6fb7ff', '#ff9bd5', '#ffffff'];
    const burst = () => {
      const cx = W * (0.15 + Math.random() * 0.7), cy = H * (0.15 + Math.random() * 0.4), col = colors[(Math.random() * colors.length) | 0];
      const np = lowGfx ? 22 : 46;
      for (let i = 0; i < np; i++) {
        const an = (i / np) * Math.PI * 2 + Math.random() * 0.2, sp = 1.6 + Math.random() * 3.2;
        parts.push({ x: cx, y: cy, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, life: 1, col });
      }
    };
    const t0 = performance.now();
    let last = 0, nextBurst = 0;
    cancelAnimationFrame(fxRaf);
    const frame = (now) => {
      const el = now - t0;
      if (el > nextBurst && el < 4200) { burst(); nextBurst = el + 380 + Math.random() * 260; }
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.vx *= 0.992; p.life -= 0.011;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.2, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      last = now;
      if (el < 6200 || parts.length) fxRaf = requestAnimationFrame(frame);
      else { cv.hidden = true; ctx.clearRect(0, 0, W, H); }
    };
    fxRaf = requestAnimationFrame(frame);
  }

  /* ---------- ses aç / kapa ---------- */
  /* düşük grafik: efektler, gölgeler ve sürekli animasyonlar kapanır */
  function paintGfx() {
    for (const b of document.querySelectorAll('.gfxbtn')) {
      b.textContent = lowGfx ? 'Açık' : 'Kapalı';
      b.setAttribute('aria-pressed', String(lowGfx));
      b.classList.toggle('off', !lowGfx);
    }
  }
  function toggleGfx() {
    lowGfx = !lowGfx;
    store.set('okey.lowfx', lowGfx ? 1 : 0);
    document.documentElement.classList.toggle('lite', lowGfx);
    paintGfx();
    toast(lowGfx ? 'Düşük grafik açık: oyun daha akıcı' : 'Düşük grafik kapalı: tüm efektler açık');
  }
  for (const b of document.querySelectorAll('.gfxbtn')) b.onclick = (e) => { e.stopPropagation(); toggleGfx(); };
  paintGfx();
  /* Kare ölçer: oyuncu grafik ayarını kendisi seçmediyse ve tam grafikteyse, her 20 saniyede 3 saniye
     boyunca saniyedeki kare sayısını ölçer. Üst üste iki ölçümde oyun takılıyorsa (saniyede 50 kareden az
     ya da 3 saniyede 4'ten çok uzun kare) düşük grafiği kendiliğinden açar. Ölçüm dışında hiçbir şey çalışmaz. */
  (function frameWatch() {
    if (lowGfx || gfxChoice() !== null || typeof requestAnimationFrame !== 'function') return;
    let bad = 0, timer = 0;
    const burst = () => {
      timer = 0;
      if (lowGfx || gfxChoice() !== null) return;
      if (document.hidden) { timer = setTimeout(burst, 5000); return; }
      const t0 = performance.now();
      let last = t0, frames = 0, longs = 0, gone = false;
      const onHide = () => { gone = true; };
      document.addEventListener('visibilitychange', onHide, { once: true });
      const step = (now) => {
        if (gone) { timer = setTimeout(burst, 5000); return; }
        const d = now - last; last = now; frames++;
        if (d > 50) longs++;
        if (now - t0 < 3000) { requestAnimationFrame(step); return; }
        document.removeEventListener('visibilitychange', onHide);
        const fps = (frames - 1) * 1000 / (now - t0);
        const slow = fps < 50 || longs > 4;
        bad = slow ? bad + 1 : 0;
        if (bad >= 2) {
          lowGfx = true;
          store.set('okey.lowfx.auto', 1);
          document.documentElement.classList.add('lite');
          paintGfx();
          toast('Oyun daha akıcı olsun diye düşük grafik açıldı. Ayarlar\'dan kapatabilirsin.');
          return;
        }
        timer = setTimeout(burst, slow ? 1500 : 20000);
      };
      requestAnimationFrame((t) => { last = t; requestAnimationFrame(step); });
    };
    timer = setTimeout(burst, 6000);
  })();
  function paintSound() {
    for (const b of document.querySelectorAll('.sndbtn')) {
      b.innerHTML = soundOn
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/></svg>';
      b.setAttribute('aria-pressed', String(soundOn));
      b.setAttribute('aria-label', soundOn ? 'Sesi kapat' : 'Sesi aç');
      b.classList.toggle('off', !soundOn);
    }
  }
  function toggleSound() {
    soundOn = !soundOn;
    store.set('okey.sound', soundOn ? 1 : 0);
    paintSound();
    if (soundOn) { unlockAudio(); chime(); }
    if (typeof syncMusic === 'function') syncMusic();
    toast(soundOn ? 'Oyun sesleri açık' : 'Oyun sesleri kapalı');
  }
  for (const b of document.querySelectorAll('.sndbtn')) b.addEventListener('click', (e) => { e.stopPropagation(); toggleSound(); });

  /* ---------- arka plan müziği: kahvehane havası, orta tempo (ud/kanun tınısı, hafif darbuka, orta ses; tarayıcıda üretilir) ---------- */
  let musicOn = store.get('okey.music') !== 0;
  const music = (() => {
    const E8 = 60 / 94 / 2;                                  // dakikada 94 vuruş, sekizlik adım
    // La minör (nihavent havası): La3 … Mi5
    const N = [220, 246.94, 261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25, 587.33, 659.25];
    // 8 ölçü × 8 sekizlik; -1 = es
    const MEL = [
      7, -1, 8, 9, 8, 7, 6, -1,     5, 6, 7, -1, 4, -1, -1, -1,
      7, -1, 8, 9, 10, 9, 8, -1,    9, 8, 7, 6, 7, -1, -1, -1,
      11, -1, 10, 9, 10, -1, 9, 8,  9, -1, 8, 7, 8, -1, -1, -1,
      6, 7, 8, -1, 7, 6, 5, -1,     5, -1, 4, 3, 4, -1, -1, -1,
    ];
    // her ölçünün bas kökü ve beşlisi (Am Dm Am E Am Dm G E)
    const BASS = [[110, 164.81], [73.42, 110], [110, 164.81], [82.41, 123.47], [110, 164.81], [73.42, 110], [98, 146.83], [82.41, 123.47]];
    // maksum: düm . tek tek düm . tek .   (2 = düm, 1 = tek, 0.5 = hafif tek)
    const DRUM = [2, 0, 1, 0.5, 2, 0, 1, 0];
    let bus = null, noise = null, timer = 0, step = 0, next = 0;
    const ensure = () => {
      if (!audio) return false;
      if (!bus) {
        bus = audio.createGain(); bus.gain.value = 0;
        const lp = audio.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.4;
        const dl = audio.createDelay(1), fb = audio.createGain(), wet = audio.createGain();
        dl.delayTime.value = E8 * 3; fb.gain.value = 0.18; wet.gain.value = 0.18;
        bus.connect(lp); lp.connect(audio.destination);
        lp.connect(dl); dl.connect(fb).connect(dl); dl.connect(wet).connect(audio.destination);
        noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.2), audio.sampleRate);
        const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      return true;
    };
    function pluck(fr, t, len, vol) {                       // tel tınısı: hızlı çıkış, yumuşak sönüş
      for (const [mul, type, v] of [[1, 'triangle', vol], [2, 'sine', vol * 0.25], [3, 'sine', vol * 0.08]]) {
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = type; o.frequency.value = fr * mul;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.03);
      }
    }
    function dum(t, vol) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(58, t + 0.16);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g).connect(bus); o.start(t); o.stop(t + 0.25);
    }
    function tek(t, vol) {
      const src = audio.createBufferSource(), bp = audio.createBiquadFilter(), g = audio.createGain();
      src.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 1.6;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(bp).connect(g).connect(bus); src.start(t); src.stop(t + 0.06);
    }
    function tick() {
      while (next < audio.currentTime + 0.4) {
        const i = step % MEL.length, bar = Math.floor(i / 8), k = i % 8;
        const n = MEL[i];
        if (n >= 0) {
          let rest = 1; while (rest < 4 && MEL[(i + rest) % MEL.length] < 0) rest++;
          pluck(N[n], next, Math.min(0.28 + rest * 0.16, 0.9), 0.2);
        }
        if (k === 0) pluck(BASS[bar][0], next, 0.6, 0.2);
        if (k === 4) pluck(BASS[bar][1], next, 0.45, 0.13);
        const d = DRUM[k];
        if (d === 2) dum(next, 0.3); else if (d) tek(next, d === 1 ? 0.1 : 0.05);
        step++; next += E8;
      }
    }
    return {
      play() {
        if (timer || !ensure()) return;
        audio.resume && audio.resume();
        const t = audio.currentTime + 0.05;
        bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value || 0.0001, t); bus.gain.linearRampToValueAtTime(0.12, t + 2.5);
        step = 0; next = t + 0.2;
        timer = setInterval(tick, 150); tick();
      },
      stop() {
        if (!timer) return;
        clearInterval(timer); timer = 0;
        const t = audio.currentTime;
        bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(0, t + 0.6);
      },
      get playing() { return !!timer; },
    };
  })();
  function syncMusic() {
    const want = musicOn && soundOn && !document.hidden;
    if (want && audio) music.play(); else music.stop();
    for (const b of document.querySelectorAll('.musbtn')) {
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>' + (musicOn ? '' : '<path d="M3 3l18 18"/>') + '</svg>';
      b.setAttribute('aria-pressed', String(musicOn));
      b.setAttribute('aria-label', musicOn ? 'Müziği kapat' : 'Müziği aç');
      b.classList.toggle('off', !musicOn);
    }
  }
  if (window.__fx) window.__fx.music = () => ({ on: musicOn, playing: music.playing, ctx: !!audio, state: audio ? audio.state : '' });
  function toggleMusic() {
    musicOn = !musicOn;
    store.set('okey.music', musicOn ? 1 : 0);
    if (musicOn && !soundOn) { soundOn = true; store.set('okey.sound', 1); paintSound(); }
    unlockAudio(); syncMusic();
    toast(musicOn ? 'Müzik açık' : 'Müzik kapalı');
  }
  for (const b of document.querySelectorAll('.musbtn')) b.addEventListener('click', (e) => { e.stopPropagation(); toggleMusic(); });
  // Menüdeki Ayarlar butonu: ses ve müzik burada
  (() => {
    const btn = $('#setBtn'), pop = $('#setPop');
    if (!btn || !pop) return;
    const open = (on) => { pop.hidden = !on; btn.setAttribute('aria-expanded', String(on)); btn.classList.toggle('on', on); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); open(pop.hidden); });
    pop.addEventListener('click', (e) => {
      e.stopPropagation();
      const row = e.target.closest('.setrow');
      if (row && !e.target.closest('button')) { const b = row.querySelector('button'); if (b) b.click(); }
    });
    document.addEventListener('click', () => { if (!pop.hidden) open(false); });
    $('#logoutBtn').onclick = (e) => {
      e.stopPropagation(); open(false);
      if (!prof) return;
      confirmSheet(SOCIAL_NAME[prof.provider] ? `Çıkış yapınca bu cihazdan çıkarsın. Hesabın sunucuda durur, ${SOCIAL_NAME[prof.provider]} ile tekrar girebilirsin.`
        : 'Misafir hesaptan çıkınca bu hesaba bir daha giremezsin; çiplerin ve seviyen kaybolur. Önce profilinden Google\'a bağlaman önerilir. Emin misin?', 'Çık', logout);
    };
    $('#privacyLink').onclick = (e) => { e.preventDefault(); open(false); showPrivacy(); };
    $('#termsLink').onclick = (e) => { e.preventDefault(); open(false); showPrivacy('kosullar.html'); };
    $('#blockedBtn').onclick = (e) => { e.stopPropagation(); open(false); blockedSheet(); };
    $('#reportsBtn').onclick = (e) => { e.stopPropagation(); open(false); adminReports(); };
    $('#deleteBtn').onclick = (e) => {
      e.stopPropagation(); open(false);
      if (!prof) return;
      if (OFFLINE) return confirmSheet('Bu cihazdaki oyun verilerin silinecek. Emin misin?', 'Sil', logout);
      confirmSheet('Hesabın, çiplerin, Elmasın, satın aldıkların ve seviyen sunucudan kalıcı olarak silinir. Bu işlem geri alınamaz. Emin misin?', 'Kalıcı olarak sil', async () => {
        const r = await post('api/account/delete', { uid: prof.uid, key: acctKey() });
        if (r && r.deleted) { logout(); toast('Hesabın silindi'); return; }
        if (r && (r.missing || r.badKey)) { logout(); toast('Bu cihazdaki hesap verileri silindi'); return; }
        toast((r && r.error) || 'Hesap şu an silinemedi. Biraz sonra tekrar dene.');
      });
    };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) open(false); });
  })();
  // Tarayıcılar sesi ancak bir dokunuştan sonra açar: ilk dokunuşta müzik başlar
  window.addEventListener('pointerup', () => { unlockAudio(); syncMusic(); }, { once: true, capture: true });
  document.addEventListener('visibilitychange', syncMusic);
  syncMusic();

  // Kısa melodiler: [frekans, gecikme(sn), süre(sn)]
  function tune(notes, type = 'triangle', vol = 0.07) {
    if (!audio || !soundOn) return;
    try {
      for (const [fr, at, len] of notes) {
        const t = audio.currentTime + at, o = audio.createOscillator(), gn = audio.createGain();
        o.type = type; o.frequency.value = fr;
        gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(vol, t + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(gn).connect(audio.destination); o.start(t); o.stop(t + len + 0.02);
      }
    } catch {}
  }
  const hazardSound = (mult) => tune([[392, 0, 0.18], [523, 0.09, 0.18], [659, 0.18, 0.2], [784 + mult * 40, 0.28, 0.42]], 'sawtooth', 0.045);
  const fanfare = () => tune([[523, 0, 0.2], [659, 0.14, 0.2], [784, 0.28, 0.22], [1047, 0.44, 0.6]], 'triangle', 0.08);
  const sadTune = () => tune([[440, 0, 0.25], [392, 0.2, 0.25], [330, 0.4, 0.5]], 'sine', 0.06);

  /* ---------- hazard efekti ---------- */
  let hzTimer = 0;
  function hazardFx(ev) {
    const el = $('#hzfx'), kind = (ev.kinds && ev.kinds[ev.kinds.length - 1]) || 'zumrut';
    const who = snap && snap.seats[ev.seat] ? snap.seats[ev.seat].name : '';
    el.className = 'hz-' + kind;
    el.innerHTML = `<div class="hzburst"><small>HAZARD</small><b>×${ev.mult}</b><span>${esc(who)} ortalığı büyüttü</span></div>`;
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('go');
    hazardSound(ev.mult || 2);
    if (navigator.vibrate) try { navigator.vibrate([40, 40, 80]); } catch {}
    clearTimeout(hzTimer);
    hzTimer = setTimeout(() => { el.hidden = true; el.classList.remove('go'); }, 1900);
    const hb = $('#hazardBox');
    if (hb) { hb.classList.remove('pulse'); void hb.offsetWidth; hb.classList.add('pulse'); }
  }

  /* ---------- üst bildirim şeridi ---------- */
  let bannerTimer = 0;
  function banner(text, kind = '') {
    const b = $('#banner');
    b.className = kind;
    b.innerHTML = `<i aria-hidden="true">${kind === 'up' ? '▲' : kind === 'cup' ? '🏆' : '★'}</i><span>${esc(text)}</span>`;
    b.hidden = false;
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { b.classList.remove('show'); setTimeout(() => (b.hidden = true), 400); }, 3200);
  }

  // Sayı sayarak artan çip gösterimi
  function countUp(el, to, ms = 1200) {
    if (!el) return;
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(to * e));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- turnuva ---------- */
  const tourneyMatchKey = (t) => `${t.id}:${t.key}:${t.stage}`;
  // turnuva kuralı katılırken seçilir (katlamalı/katlamasız, yardımlı/yardımsız) ve turnuva bitene kadar her turda aynı kalır
  const T_TURN = P.T_TURN || 60;
  const tSet = () => { const v = store.get('okey.tset') || {}; return { katlamali: !!v.katlamali, yardimli: v.yardimli === undefined ? homeMode() : !!v.yardimli }; };
  const tSetText = (s) => `${s.katlamali ? 'Katlamalı' : 'Katlamasız'} · ${s.yardimli ? 'Yardımlı' : 'Yardımsız'} · hamle ${T_TURN} sn`;
  const tSetBtn = (k, v, on, label) => `<button type="button" data-tset="${k}" data-v="${v}" class="${on ? 'on' : ''}" aria-pressed="${on}">${label}</button>`;
  const tSetHtml = (s) => `<div class="tset">
      <div class="trule"><small>Kural</small><div class="seg" role="group" aria-label="Kural">${tSetBtn('katlamali', 0, !s.katlamali, 'Katlamasız')}${tSetBtn('katlamali', 1, s.katlamali, 'Katlamalı')}</div></div>
      <div class="trule"><small>Mod</small><div class="seg" role="group" aria-label="Mod">${tSetBtn('yardimli', 1, s.yardimli, 'Yardımlı')}${tSetBtn('yardimli', 0, !s.yardimli, 'Yardımsız')}</div></div>
    </div>`;
  function tourneyLadder(stage, state) {
    const steps = [...P.T_STAGES, 'Şampiyon'];
    return `<div class="ladder ${state || ''}" style="--at:${stage}">${steps.map((n, i) => `<div class="lstep${i < stage ? ' done' : ''}${i === stage ? ' now' : ''}"><i>${i === 3 ? '🏆' : i + 1}</i><small>${n}</small></div>`).join('')}<span class="lbar"><i></i></span></div>`;
  }
  function tourneySheet() {
    if (!prof) return;
    const t = prof.tourney;
    if (t) {
      const def = P.tourneyDef(t.id);
      const opp = P.tourneyOpponents(t).map((n, i) => `<span class="opp">${avatar(n, i + 1, namePic(n))}<b>${esc(n)}</b></span>`).join('');
      const prizes = [1, 2, 3, 4].map((k) => `<span><small>${k}.</small><b>${fmt(P.tourneyPrize(def, k))}</b></span>`).join('');
      sheet(`<div class="th"><span class="ticon">${def.icon}</span><div><h2>${def.name}</h2><p class="note">${P.T_STAGES[t.stage]} · masandaki en az puanlı 2 oyuncu üst tura çıkar</p></div></div>
        ${tourneyLadder(t.stage)}
        <p class="note sm tsetnow">${tSetText(tSet())}</p>
        <p class="note sm">Masandaki rakipler</p><div class="opps">${opp}</div>
        <div class="tprizes"><small>Final ödülleri</small>${prizes}</div>`,
      [['Kapat', '', null], ['Çekil', 'red', () => confirmSheet('Turnuvadan çekilirsen giriş ücretin (Elmas) iade edilmez.', 'Çekil', () => { P.tourneyAbandon(prof); const sv = store.get('okey.local'); if (sv && sv.options && sv.options.tourney) store.del('okey.local'); const ps = store.get('okey.solo'); if (ps && ps.options && ps.options.tourney) dropPausedSolo(); saveProfile(); toast('Turnuvadan çekildin'); })],
        ['Masaya otur', 'gold', resumeTourney]], 'tsheet');
      return;
    }
    const now = Date.now();
    const cards = P.TOURNEYS.map((d) => {
      const st = P.tourneyStatus(prof, d, now);
      return `<button type="button" class="tcup${st.ok ? '' : ' off'}${d.hazard ? ' hzc' : ''}" data-act="tpick" data-id="${d.id}">
        <span class="ticon">${d.icon}</span><b>${d.name}</b><small>${d.desc}</small>
        <span class="tfee gm">${gemIco('xs')}<b>${fmt(d.gems)}</b> Elmas</span>
        <span class="tprize">Şampiyon: <i class="coin sm" aria-hidden="true"></i><b>${fmt(P.tourneyPrize(d, 1))}</b></span>
        ${st.ok ? '' : `<em>${d.weekly && prof.tourneyWeek === P.weekKey(now) ? 'Bu hafta katıldın' : 'Elmasın yetersiz'}</em>`}</button>`;
    }).join('');
    const last = prof.tourneyLast && P.tourneyDef(prof.tourneyLast.id);
    const lastTxt = last ? `Son turnuvan: ${last.name}, ${prof.tourneyLast.stage === 2 ? prof.tourneyLast.place + '. oldun' : P.T_STAGES[prof.tourneyLast.stage] + 'de elendin'}${prof.tourneyLast.prize ? `, +${fmt(prof.tourneyLast.prize)} çip` : ''}.` : '16 kişilik eleme. Her masada en az puanlı 2 oyuncu üst tura çıkar. Rakipler bilgisayar oyuncularıdır.';
    sheet(`<h2>Turnuvalar</h2><div class="tcups">${cards}</div><p class="note">${lastTxt}</p>`, [['Kapat', 'gold', null]], 'tsheet');
  }
  function tourneyConfirm(id) {
    const d = P.tourneyDef(id);
    if (!d) return;
    const st = P.tourneyStatus(prof, d, Date.now());
    if (!st.ok) {
      toast(st.msg);
      if (st.needGems && iap() && !OFFLINE) setTimeout(() => marketSheet('gems'), 500);
      return;
    }
    sheet(`<div class="th"><span class="ticon">${d.icon}</span><div><h2>${d.name}</h2><p class="note">${d.desc}</p></div></div>
      <div class="tprizes">${[1, 2, 3, 4].map((k) => `<span><small>${k}.</small><b>${fmt(P.tourneyPrize(d, k))}</b></span>`).join('')}</div>
      ${tSetHtml(tSet())}
      <p class="note">Giriş ücreti <b class="gm">${gemIco('xs')}${fmt(d.gems)} Elmas</b>, ödüller çip. Her turda ${d.rounds} el oynanır${d.hazard ? ', Hazard 101 kurallarıyla' : ''}, her hamle için ${T_TURN} saniye. Elmasın: ${fmt(prof.gems)}.</p>`,
    [['Vazgeç', '', tourneySheet], [`Katıl · ${fmt(d.gems)} Elmas`, 'gold', () => {
      store.set('okey.tset', tSet());
      if (!P.tourneyStart(prof, d, Date.now())) return toast('Turnuvaya katılınamadı.');
      saveProfile();
      fanfare();
      startTourneyStage();
    }]], 'tsheet');
  }
  function startTourneyStage() {
    const t = prof && prof.tourney;
    if (!t) return;
    const d = P.tourneyDef(t.id);
    if (conn) conn.close();
    conn = null; snap = null; rackKey = ''; lastEvent = 0; shownResult = ''; selected = null;
    store.del('okey.local'); store.del('okey.rack'); dropPausedSolo();
    if (prof.activeMatch) P.abandonMatch(prof);
    unlockAudio();
    const ts = tSet();
    const local = () => localConn(myName(), null, null, {
      options: { rounds: d.rounds, turnTime: T_TURN, katlamali: ts.katlamali, yardimli: ts.yardimli, hazard: !!d.hazard, stake: 0, table: -1, tourney: tourneyMatchKey(t) },
      botNames: P.tourneyOpponents(t),
    });
    startSolo({ yardimli: ts.yardimli, katlamali: ts.katlamali, tourney: tourneyMatchKey(t) }, local).then((how) => { if (how) banner(`${d.name} · ${P.T_STAGES[t.stage]} başladı`, 'cup'); });
  }
  function resumeTourney() {
    const t = prof && prof.tourney;
    if (!t) return;
    const ps = store.get('okey.solo');
    if (ps && ps.options && ps.options.tourney === tourneyMatchKey(t)) { store.del('okey.solo'); return connect(ps.code, ps.token); }
    const saved = store.get('okey.local');
    if (saved && saved.options && saved.options.tourney === tourneyMatchKey(t)) localConn(myName(), saved);
    else startTourneyStage();
  }
  function tourneyResultSheet() {
    const res = reward && reward.tourney;
    if (!res) {
      return sheet('<h2>Turnuva masası bitti</h2><p class="note">Bu masanın sonucu daha önce kaydedildi.</p>', [['Turnuvalar', 'gold', () => { goHome(); tourneySheet(); }]]);
    }
    const champion = res.finished && res.stage === 2 && res.place === 1;
    const title = champion ? 'ŞAMPİYON!' : res.advanced ? `${res.next}'e yükseldin!` : res.stage === 2 ? `Finalde ${res.place}. oldun` : `${res.stageName}de elendin`;
    const rows = res.ranking.map((x, i) => `<div class="trow${x.me ? ' me' : ''}${res.stage < 2 && i < 2 ? ' up' : ''}" style="--i:${i}"><span class="pl">${i + 1}</span>${avatar(x.name, i, x.me ? myPic() : namePic(x.name))}<b>${esc(x.name)}</b><span class="pt">${x.total}p</span>${res.stage < 2 && i < 2 ? '<em>Üst tur</em>' : ''}</div>`).join('');
    const prize = res.prize ? `<div class="tpz"><i class="coin" aria-hidden="true"></i><b id="tpzNum">0</b><small>çip ödül</small></div>` : '';
    const next = res.advanced ? res.stage + 1 : res.finished && res.stage === 2 && res.place === 1 ? 3 : res.stage;
    const buttons = res.advanced
      ? [['Ana menü', '', () => { store.del('okey.local'); goHome(); }], [`${res.next} · Oyna`, 'gold', startTourneyStage]]
      : [['Ana menü', '', () => { store.del('okey.local'); goHome(); }], ['Yeni turnuva', 'gold', () => { store.del('okey.local'); goHome(); tourneySheet(); }]];
    sheet(`<div class="tres${champion ? ' champ' : res.advanced ? ' adv' : ' out'}"><h2>${title}</h2><p class="note">${esc(res.name)} · ${res.stageName}</p>
      ${tourneyLadder(next, 'anim')}<div class="trows">${rows}</div>${prize}
      <p class="note">${res.points ? `+${res.points} haftalık puan` : ''}${reward.xp ? ` · +${reward.xp} XP` : ''}</p></div>`, buttons, 'tsheet');
    if (res.prize) countUp($('#tpzNum'), res.prize, 1400);
    if (champion || res.advanced) fanfare(); else sadTune();
    if (champion) banner(`${res.name} şampiyonu oldun!`, 'cup');
  }

  /* ---------- haftalık sıralama ---------- */
  function dhm(ms) {
    const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    return d ? `${d}g ${h}sa` : h ? `${h}sa ${m % 60}dk` : `${m % 60}dk`;
  }
  const rewardList = () => P.WEEK_REWARDS.map(([r, n], i, a) => {
    const from = i ? a[i - 1][0] + 1 : 1;
    const lab = r === Infinity ? 'Katılım' : from === r ? `${r}.` : `${from}-${r}.`;
    return `<span><small>${lab}</small><b>${fmt(n)}</b></span>`;
  }).join('');
  async function rankSheet() {
    if (!prof) return;
    P.weekRoll(prof, Date.now());
    const pts = prof.week.pts;
    sheet(`<div class="rk-head"><div><h2>Haftalık sıralama</h2><p class="note">Hafta ${prof.week.key.split('-H')[1]} · bitimine <b id="rkLeft">${dhm(P.weekLeft(Date.now()))}</b></p></div>
        <div class="rk-me"><small>Senin puanın</small><b>${fmt(pts)}</b></div></div>
      <div id="rkBody" class="rk-body"><div class="rk-load"><i></i><i></i><i></i></div></div>
      <div class="rk-rew"><small>Hafta sonu ödülleri</small>${rewardList()}</div>
      <p class="note sm">Puan: el ${P.WEEK_POINTS.hand}, el kazanmak +${P.WEEK_POINTS.handWin}, maç ${P.WEEK_POINTS.match}, maç kazanmak +${P.WEEK_POINTS.matchWin}, hazard taşı indirmek +${P.WEEK_POINTS.hazardHit}, turnuvada tur atlamak +${P.WEEK_POINTS.tourneyStage}, şampiyonluk +${P.WEEK_POINTS.tourneyPlace[0]}.</p>`,
    [['Kapat', 'gold', null]], 'ranksheet');
    let data = null;
    if (!OFFLINE) {
      data = await post('api/leaderboard', { uid: prof.uid, key: acctKey(), name: prof.name, level: myLevel(), pic: myPic(), week: prof.week });
      if (data && data.error) data = null;
    }
    const body = $('#rkBody');
    if (!body) return;
    if (!data) {
      body.innerHTML = `<p class="note">${OFFLINE ? 'Sıralama tablosu yayındaki online sürümde görünür.' : 'Sıralamaya şu an ulaşılamadı. Biraz sonra tekrar dene.'} Bu hafta ${fmt(pts)} puan topladın.</p>`;
      return;
    }
    if (data.rank) { prof.weekRank = data.rank; store.set('okey.profile', prof); renderMenu(); }
    const top = data.top || [];
    if (!top.length) { body.innerHTML = '<p class="note">Bu hafta henüz puan alan yok. Bir el oyna, listenin ilk adı sen ol!</p>'; return; }
    const pod = [top[1], top[0], top[2]].map((x, k) => x ? `<div class="pod p${x.r}${x.me ? ' me' : ''}" style="--k:${k}">${x.r === 1 ? '<span class="crown" aria-hidden="true">👑</span>' : ''}${avatar(x.name, x.r, x.me ? myPic() : x.pic)}<b>${esc(x.name)}</b><small>${fmt(x.pts)}</small><span class="col"><i>${x.r}</i></span></div>` : `<div class="pod empty p${[2, 1, 3][k]}" style="--k:${k}"><span class="av" aria-hidden="true">?</span><b>Boş</b><small>—</small><span class="col"><i>${[2, 1, 3][k]}</i></span></div>`).join('');
    const rest = top.slice(3).map((x, i) => `<div class="rrow${x.me ? ' me' : ''}" style="--i:${i}"><span class="pl">${x.r}</span>${avatar(x.name, x.r, x.me ? myPic() : x.pic)}<b>${esc(x.name)}</b><small>Sv ${x.level}</small><span class="pt">${fmt(x.pts)}</span></div>`).join('');
    const mine = data.rank > 50 ? `<div class="rrow me pinned"><span class="pl">${data.rank}</span>${avatar(prof.name, 0, myPic())}<b>${esc(prof.name)}</b><small>Sv ${myLevel()}</small><span class="pt">${fmt(pts)}</span></div>` : '';
    body.innerHTML = `<div class="rk-grid"><div class="podium">${pod}</div><div class="rk-side">${rest ? `<div class="rlist">${rest}</div>` : '<p class="note sm">İlk üçten sonrası henüz boş.</p>'}${mine}</div></div><p class="note sm">${data.total} oyuncu puan topladı${data.rank ? ` · sen ${data.rank}. sıradasın` : ''}.</p>`;
  }
  // Hafta değiştiyse geçen haftanın ödülünü göster
  function weeklyCheck() {
    if (!prof || !$('#overlay').hidden || $('#menu').hidden) return;
    if (P.weekRoll(prof, Date.now())) store.set('okey.profile', prof);
    const w = prof.weekPrev;
    if (!w || w.claimed) return;
    const n = P.weeklyReward(w.rank, w.pts);
    sheet(`<div class="wkrew"><div class="chest" aria-hidden="true"><span>🎁</span></div><h2>Hafta bitti!</h2>
      <p class="note">${w.rank ? `Geçen hafta <b>${w.rank}.</b> oldun` : 'Geçen hafta sıralamada yer aldın'} · ${fmt(w.pts)} puan</p>
      <div class="tpz"><i class="coin" aria-hidden="true"></i><b>${fmt(n)}</b><small>çip ödül</small></div></div>`,
    [['Ödülü al', 'gold', () => { const got = P.claimWeekly(prof); saveProfile(); fanfare(); banner(`Haftalık ödül: +${fmt(got)} çip`, 'cup'); }]], 'wksheet');
  }
  setInterval(() => {
    if (!prof) return;
    const left = dhm(P.weekLeft(Date.now()));
    setText($('#rankTimer'), left);
    setText($('#rkLeft'), left);
  }, 1000);
  $('#sheet').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="tpick"]');
    if (b) tourneyConfirm(b.dataset.id);
    const sb = e.target.closest('[data-tset]');
    if (sb) {
      const k = sb.dataset.tset, v = sb.dataset.v === '1';
      store.set('okey.tset', Object.assign(tSet(), { [k]: v }));
      for (const x of sb.parentNode.querySelectorAll('[data-tset]')) { const on = x === sb; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }
    }
  });

  /* ---------- açılış ---------- */
  (function splash() {
    const s = $('#splash');
    if (!s) return;
    const img = $('#splashLogo'), src = $('#logoImg');
    if (img && src) img.src = src.currentSrc || src.src;
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sky = document.createElement('div');
    sky.className = 'splash-sky';
    sky.setAttribute('aria-hidden', 'true');
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < (document.documentElement.classList.contains('lite') ? 20 : 54); i++) {
      const st = document.createElement('i');
      st.style.cssText = `left:${(rnd() * 100).toFixed(1)}%;top:${(rnd() * 100).toFixed(1)}%;--sz:${(1.5 + rnd() * 3.5).toFixed(1)}px;--d:${(1.4 + rnd() * 2.2).toFixed(2)}s;--dl:${(rnd() * 2.4).toFixed(2)}s`;
      if (i % 9 === 0) st.className = 'big';
      sky.appendChild(st);
    }
    for (let i = 0; i < 3; i++) {
      const sh = document.createElement('b');
      sh.style.cssText = `left:${(10 + rnd() * 55).toFixed(0)}%;top:${(4 + rnd() * 30).toFixed(0)}%;--dl:${(0.5 + i * 0.9).toFixed(1)}s`;
      sky.appendChild(sh);
    }
    s.insertBefore(sky, s.firstChild);
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      s.classList.add('out');
      setTimeout(() => s.remove(), 700);
    };
    s.addEventListener('click', done);
    // telefonda sistem açılış logosundan sonra geldiği için daha kısa
    setTimeout(done, calm ? 900 : NATIVE ? 2200 : 3300);
  })();
  $('#oStake').innerHTML = '<option value="0">Serbest (çipsiz)</option>' + P.STAKES.map((s, i) => `<option value="${i + 1}">${s.name} · ${fmt(s.entry)}${s.max === null ? '+' : ' – ' + fmt(s.max)} çip</option>`).join('');
  (function touchIcon() {
    const img = $('#logoImg');
    const make = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = 180;
        const x = c.getContext('2d'); x.fillStyle = '#0c2247'; x.fillRect(0, 0, 180, 180); x.drawImage(img, -9, -9, 198, 198);
        let l = document.querySelector('link[rel="apple-touch-icon"]');
        if (!l) { l = document.createElement('link'); l.rel = 'apple-touch-icon'; document.head.appendChild(l); }
        l.href = c.toDataURL('image/png');
      } catch {}
    };
    if (img.complete && img.naturalWidth) make(); else img.addEventListener('load', make, { once: true });
  })();
  window.addEventListener('resize', scheduleLayout);
  // iOS ölçüleri ilk saniyelerde oturuyor: açılışta ve uygulamaya geri dönüşte birkaç kez yeniden ölç
  for (const t of [120, 500, 1200]) setTimeout(scheduleLayout, t);
  window.addEventListener('pageshow', () => { scheduleLayout(); setTimeout(scheduleLayout, 400); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleLayout);
  window.addEventListener('orientationchange', () => { setTimeout(scheduleLayout, 200); setTimeout(scheduleLayout, 700); });
  // Android'de durum çubuğu/tam ekran değişince resize olayı gelmeyebilir: ölçü değiştiyse yeniden ölç
  setInterval(() => {
    if (document.hidden) return;
    const [vw, vh] = viewport();
    if (vw !== layout.vw || vh !== lastVh) scheduleLayout();
  }, 1500);
  // Yazı tipi yüklenince ya da oyun alanı boyutu değişince ıstaka ve perleri yeniden sığdır
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => scheduleFit()); ro.observe(document.querySelector('#game')); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit);
  // Diğer oyunlar (Dört Renk) aynı hesabı, çip ekonomisini, pencereleri ve sesleri kullanır
  window.AlazHost = { get prof() { return prof; }, P, fmt, esc, avatar, namePic, myPic, myName, save: saveProfile, toast, sheet, closeSheet,
    tone, turnSound, drawSound, sparkleSound, buzz, unlockAudio, sync: () => scheduleSync(300), menu: () => show('menu'),
    gameMenu: extMenu, closeGameMenu: closeExtMenu, tickSound: (hard) => tickSound(hard), lowGfx: () => lowGfx };
  prof = P.normalize(store.get('okey.profile'));
  $('#online').hidden = OFFLINE;
  $('#offlineNote').hidden = !OFFLINE;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const homeApp = !!navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  $('#a2hs').hidden = OFFLINE || !ios || homeApp;
  // iPhone Safari: tam ekran (adres çubuğu olmadan) için Ana Ekrana Ekle ipucu; kapatılınca bir daha gösterilmez
  if (ios && !homeApp && !NATIVE && !OFFLINE && !store.get('okey.a2hsTip')) {
    setTimeout(() => { $('#a2hsTip').hidden = false; }, 2500);
    $('#a2hsX').onclick = () => { $('#a2hsTip').hidden = true; store.set('okey.a2hsTip', 1); };
  }
  // Tavla ekranı (tavla-ui.js) da aynı köprüyü kullanır; ona gereken ek parçalar
  Object.assign(window.AlazHost, { P0, record, show, OFFLINE, post, API, SITE, myLevel, myLook });
  // lobi.js için: hesap anahtarı, okey masasına katılma, oturulan okey masası, arkadaş durumu
  Object.assign(window.AlazHost, { key: acctKey, joinCode, presence: () => presence(), friendInfo: () => friendInfo,
    okeyRoom: () => (conn && conn.online && snap && snap.code && !snap.solo ? { kind: 'okey', code: snap.code, token: (store.get('okey.session') || {}).token, lobby: snap.status === 'lobby' } : null) });
  layout();
  if (!prof) { store.del('okey.session'); show('login'); }
  else {
    show('menu');
    syncNow().then(presence);
    initGoogle();
    if (!OFFLINE) {
      const session = store.get('okey.session');
      if (invite) $('#code').value = invite;
      if (session && (!invite || invite === session.code)) conn = onlineConn(session.code, session.token);
      else if (invite) openSetup();
    }
  }
})();
