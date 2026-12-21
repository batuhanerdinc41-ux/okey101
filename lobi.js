/* ALAZ Salon: açık masalar, Hemen Oyna, oyuncu çağırma ve gelen masa davetleri.
   Sunucu tarafı server.js içinde (/api/tables, /api/online, /api/invite, /api/invite/answer, /inbox).
   Ücretsiz sunucu yorulmasın diye listeler yalnız pencere açılınca ya da "Yenile" ile istenir;
   davetler tek bir canlı bağlantıdan anında gelir, uygulama arka plana geçince bağlantı kapanır. */
(function () {
  'use strict';
  const H = () => window.AlazHost;
  const $ = (s, r = document) => r.querySelector(s);
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const TITLE = { okey: 'Klasik 101', hazard: 'Hazard 101', tavla: 'Tavla', kart: 'Dört Renk' };
  const GAME = { okey: '101 Okey', tavla: 'Tavla', kart: 'Dört Renk' };
  const TABS = [['', 'Tümü'], ['okey', 'Klasik 101'], ['hazard', 'Hazard'], ['tavla', 'Tavla'], ['kart', 'Dört Renk']];
  const INV_LABEL = { all: 'Herkes', friends: 'Arkadaşlar', off: 'Kapalı' };

  const pref = () => Object.assign({ vis: true, inv: 'all', open: true }, store.get('lobi.pref') || {});
  function setPref(k, v) {
    const p = pref(); p[k] = v; store.set('lobi.pref', p);
    paintPrefs();
    if (k !== 'open' && H() && H().presence) H().presence();
  }
  const on = () => !!(H() && H().prof && !H().OFFLINE);
  const ident = () => ({ uid: H().prof.uid, key: H().key ? H().key() : '' });
  const blk = () => ((H().prof && H().prof.blocked) || []).map((b) => b.fc);
  const friendFc = () => new Set(((H().prof && H().prof.friends) || []).map((f) => f.fc).filter(Boolean));
  const kindOf = (t) => (t.game === 'okey' && t.tags && t.tags[0] === 'Hazard' ? 'hazard' : t.game);
  // menüde ya da masa seçiminde değilse oyuncu bir masada/oyunda demektir: davet kartı açılmaz, zil yanar
  const busy = () => { const m = $('#menu'), s = $('#setup'); return !((m && !m.hidden) || (s && !s.hidden)); };

  /* ---------- sayılar (presence yanıtından, ek istek yok) ---------- */
  let stats = null;
  function paintCounts() {
    if (!stats) return;
    const fmt = H().fmt;
    for (const el of document.querySelectorAll('[data-live]')) {
      const g = el.dataset.live, n = (stats.play && stats.play[g]) || 0, o = (stats.open && stats.open[g]) || 0;
      el.classList.toggle('none', !n && !o);
      el.querySelector('span').textContent = n ? `${fmt(n)} oyuncu${o ? ` · ${fmt(o)} açık masa` : ''}` : o ? `${fmt(o)} açık masa` : 'Masa kur, ilk sen ol';
    }
    const q = $('#onlineNum');
    if (q) q.textContent = stats.online > 1 ? `${fmt(stats.online)} oyuncu çevrimiçi` : 'Açık bir masaya otur';
  }
  /* ---------- masaya katıl (oyun türüne göre) ---------- */
  function joinAny(kind, code) {
    const h = H();
    if (h.unlockAudio) h.unlockAudio();
    if (kind === 'tavla') return window.AlazTavlaUI ? window.AlazTavlaUI.joinCode(code) : h.toast('Tavla şu an açılamadı.');
    if (kind === 'kart') return window.AlazKartUI ? window.AlazKartUI.joinCode(code) : h.toast('Dört Renk şu an açılamadı.');
    return h.joinCode(code);
  }

  // Masaya oturma engeli (çip, seviye, kendi masası)
  function seatBlock(t) {
    const h = H(), P = h.P, p = h.prof;
    if (!t.space) return t.state === 'play' ? 'Oyun sürüyor, boş yer yok' : 'Masa dolu';
    if (t.stake) {
      if (t.game === 'tavla') {
        if (p.chips < t.stake) return 'Çipin yetmiyor';
        if (h.myLevel() < (t.minLevel || 1)) return `${t.minLevel}. seviye gerekir`;
      } else {
        const err = P.stakeError(p, t.stake, t.table >= 0 ? t.table : undefined);
        if (err) return /seviye/i.test(err) ? 'Seviyen yetmiyor' : 'Çipin yetmiyor';
      }
    }
    return '';
  }

  /* ---------- açık masalar penceresi ---------- */
  let tab = '', tables = [], tablesAt = 0, loading = false;
  function tablesSheet(want) {
    const h = H();
    if (!on()) return h.toast('Açık masalar online sürümde görünür. Botlara karşı oynayabilirsin.');
    tab = want || '';
    h.sheet(`<div class="lh"><h2>Açık masalar</h2><button type="button" class="b3 gray" data-lx="ref">Yenile</button><button type="button" class="b3 gray" data-lx="close" aria-label="Kapat">Kapat</button></div>
      <div class="ltabs" role="tablist">${TABS.map(([k, n]) => `<button type="button" role="tab" data-ltab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="lbody" id="lBody"><div class="lload"><i></i><i></i><i></i></div></div>
      <div class="lfoot"><span id="lNote">Herkese açık masalar. Boş koltuğa oturabilirsin.</span><button type="button" class="b3 amber" data-lx="new">Kendi masanı kur</button></div>`, [], 'lsheet');
    loadTables(true);
  }
  async function loadTables(force) {
    const h = H();
    if (loading) return;
    if (!force && Date.now() - tablesAt < 1600) return paintTables();
    loading = true;
    const r = await h.post('api/tables', { uid: h.prof.uid });
    loading = false;
    if (r && r.tables) { tables = r.tables; tablesAt = Date.now(); if (r.stats) { stats = r.stats; paintCounts(); } }
    else if (r && r.error && !/Biraz bekle/.test(r.error)) h.toast(r.error);
    paintTables();
  }
  function felt(t) {
    const h = H();
    const seats = t.seats.map((s, i) => {
      if (!s) return `<span class="ltp p${i} free" title="Boş koltuk"></span>`;
      return `<span class="ltp p${i}${s.bot ? ' bot' : ''}" title="${esc(s.bot ? 'Bot' : s.name)}">${h.avatar(s.name, i, s.pic)}</span>`;
    }).join('');
    return `<span class="lt-felt g-${kindOf(t)} n${t.size}">${seats}</span>`;
  }
  function paintTables() {
    const box = $('#lBody');
    if (!box) return;
    const h = H(), fmt = h.fmt, bad = new Set(blk()), fr = friendFc();
    const mine = curRoom();
    const list = tables.filter((t) => (!tab || kindOf(t) === tab) && !t.seats.some((s) => s && s.fc && bad.has(s.fc)));
    if (!list.length) {
      box.innerHTML = `<div class="lempty"><b>Şu an açık masa yok</b>${tab ? TITLE[tab] + ' için ' : ''}ilk masayı sen kur, çevrimiçi oyuncuları çağır.</div>`;
      return;
    }
    box.innerHTML = list.map((t) => {
      const humans = t.seats.filter((s) => s && !s.bot), friends = humans.filter((s) => s.fc && fr.has(s.fc));
      const here = mine && mine.code === t.code;
      const why = here ? 'Bu masadasın' : seatBlock(t);
      const tags = [`<span class="st-${t.state}">${t.state === 'lobby' ? 'Bekliyor' : 'Oyunda'}</span>`, `<span>${esc(TITLE[kindOf(t)])}</span>`,
        t.stake ? `<span class="stake">${fmt(t.stake)} çip</span>` : '<span>Çipsiz</span>',
        ...t.tags.filter((x) => x !== 'Hazard' && x !== 'Klasik').map((x) => `<span>${esc(x)}</span>`),
        friends.length ? `<span class="fr">Arkadaşın burada</span>` : ''].join('');
      return `<div class="lt${here ? ' mine' : ''}">${felt(t)}
        <span class="lt-mid"><b>${esc(t.host || humans[0] && humans[0].name || 'Masa')} <em>· ${humans.length}/${t.size} oyuncu</em></b><span class="lt-tags">${tags}</span></span>
        <span class="lt-go">${why ? `<button type="button" class="b3 gray" disabled>Otur</button><small>${esc(why)}</small>` : `<button type="button" class="b3 green" data-sit="${t.code}" data-game="${t.game}">Otur</button>`}</span></div>`;
    }).join('');
  }

  /* ---------- Hemen Oyna: uygun açık okey masasına oturur, yoksa masa kurma ekranı ---------- */
  let quickBusy = false;
  async function quick() {
    const h = H(), btn = $('#quickBtn');
    if (!on()) { const c = $('#modeClassic'); if (c) c.click(); return; }
    if (quickBusy) return;
    quickBusy = true; if (btn) btn.classList.add('busy');
    const r = await h.post('api/tables', { uid: h.prof.uid, game: 'okey' });
    quickBusy = false; if (btn) btn.classList.remove('busy');
    if (r && r.tables) { tables = r.tables; tablesAt = Date.now(); }
    const bad = new Set(blk());
    const pick = (tables || []).filter((t) => t.game === 'okey' && kindOf(t) === 'okey' && !seatBlock(t) && !t.seats.some((s) => s && s.fc && bad.has(s.fc)))
      .sort((a, b) => (a.state === 'lobby' ? 0 : 1) - (b.state === 'lobby' ? 0 : 1) || b.seats.filter((s) => s && !s.bot).length - a.seats.filter((s) => s && !s.bot).length)[0];
    if (pick) { h.toast(`${pick.host || 'Açık'} masasına oturuyorsun`); joinAny('okey', pick.code); return; }
    h.toast('Şu an boş masa yok. Kendi masanı kur ya da botlarla oyna.');
    const c = $('#modeClassic'); if (c) c.click();
  }

  /* ---------- oyuncu çağır (bekleme odasından) ---------- */
  function curRoom() {
    const h = H();
    const ok = h && h.okeyRoom && h.okeyRoom();
    if (ok) return ok;
    for (const [kind, ui] of [['tavla', window.AlazTavlaUI], ['kart', window.AlazKartUI]]) {
      const net = ui && (typeof ui.net === 'function' ? ui.net() : ui.net);
      const s = window.AlazNet && window.AlazNet.session(kind);
      if (net && net.code && s && s.code === net.code) return { kind, code: net.code, token: s.token };
    }
    return null;
  }
  let itab = 'online', players = [], playersAt = 0, sentTo = new Map();
  function inviteSheet(which) {
    const h = H();
    if (!on()) return h.toast('Davet online sürümde çalışır.');
    const room = curRoom();
    if (!room) return h.toast('Önce bir online masaya otur.');
    itab = which || itab;
    h.sheet(`<div class="lh"><h2>Oyuncu çağır</h2><button type="button" class="b3 gray" data-lx="iref">Yenile</button><button type="button" class="b3 gray" data-lx="close">Kapat</button></div>
      <div class="ltabs" role="tablist"><button type="button" role="tab" data-itab="online" class="${itab === 'online' ? 'on' : ''}">Çevrimiçi</button><button type="button" role="tab" data-itab="friends" class="${itab === 'friends' ? 'on' : ''}">Arkadaşlar</button></div>
      <div class="lbody" id="lBody"><div class="lload"><i></i><i></i><i></i></div></div>
      <div class="lfoot"><span>Davet 90 saniye geçerli. Kabul eden doğrudan masana gelir.</span><button type="button" class="b3 blue" data-lx="link">Bağlantı paylaş</button></div>`, [], 'lsheet');
    loadPlayers(true);
  }
  async function loadPlayers(force) {
    const h = H(), room = curRoom();
    if (!room) return;
    if (itab === 'friends') { if (h.presence) h.presence(); return paintPlayers(); }
    if (!force && Date.now() - playersAt < 1600) return paintPlayers();
    const r = await h.post('api/online', Object.assign(ident(), { code: room.code, blk: blk() }));
    if (r && r.players) { players = r.players; playersAt = Date.now(); if (r.stats) { stats = r.stats; paintCounts(); } }
    else if (r && r.error && !/Biraz bekle/.test(r.error)) h.toast(r.error);
    paintPlayers();
  }
  function playerRow(p) {
    const h = H(), room = curRoom();
    const key = room ? room.code + ':' + p.uid : '';
    const sent = sentTo.get(key) && Date.now() - sentTo.get(key) < 45000;
    const st = p.off ? 'Çevrimdışı' : p.here ? 'Masanda' : p.st === 'oyun' ? `${GAME[p.game] || 'Oyunda'} oynuyor` : p.st === 'masa' ? 'Bir masada bekliyor' : 'Lobide';
    const dot = p.off ? 'off' : p.st === 'menu' ? '' : 'busy';
    let act;
    if (p.here) act = '<span class="no">Masanda</span>';
    else if (sent) act = '<span class="sent">Gönderildi ✓</span>';
    else if (p.off) act = '<span class="no">Çevrimiçi değil</span>';
    else if (!p.can) act = '<span class="no">Davet almıyor</span>';
    else act = `<button type="button" class="b3 green" data-inv="${esc(p.uid)}" data-name="${esc(p.name)}">Davet et</button>`;
    return `<div class="lp"><span class="avw">${h.avatar(p.name, 1, p.pic)}<s class="${dot}"></s></span><span class="lp-mid"><b>${esc(p.name)}${p.friend ? '<i class="tagf">ARKADAŞ</i>' : ''}</b><small>${p.level ? p.level + '. seviye · ' : ''}${st}</small></span>${act}</div>`;
  }
  function paintPlayers() {
    const box = $('#lBody');
    if (!box) return;
    const h = H();
    if (itab === 'friends') {
      const info = (h.friendInfo && h.friendInfo()) || {}, fl = (h.prof && h.prof.friends) || [];
      if (!fl.length) { box.innerHTML = '<div class="lempty"><b>Henüz arkadaşın yok</b>Arkadaşlar bölümünden kodunu paylaş, ya da Çevrimiçi sekmesinden davet et.</div>'; return; }
      const list = fl.map((f) => { const i = info[f.uid] || {}, o = players.find((x) => x.uid === f.uid);
        return { uid: f.uid, name: i.name || f.name, level: i.level || 0, pic: i.pic !== undefined ? i.pic : f.pic, friend: true, off: !i.on, st: i.room ? 'masa' : (o && o.st) || 'menu', game: i.game || '', here: !!(o && o.here), can: o ? o.can : true }; })
        .sort((a, b) => a.off - b.off);
      box.innerHTML = list.map(playerRow).join('');
      return;
    }
    if (!players.length) { box.innerHTML = '<div class="lempty"><b>Şu an çevrimiçi başka oyuncu yok</b>Bağlantını paylaşıp arkadaşlarını çağırabilirsin.</div>'; return; }
    box.innerHTML = players.map(playerRow).join('');
  }
  async function sendInvite(btn) {
    const h = H(), room = curRoom();
    if (!room) { h.closeSheet(); return h.toast('Masa bulunamadı.'); }
    btn.disabled = true;
    const r = await h.post('api/invite', Object.assign(ident(), { code: room.code, token: room.token, to: btn.dataset.inv }));
    if (!r || r.error) { btn.disabled = false; return h.toast((r && r.error) || 'Davet gönderilemedi.'); }
    sentTo.set(room.code + ':' + btn.dataset.inv, Date.now());
    h.toast(`${r.name || btn.dataset.name} davet edildi`);
    paintPlayers();
  }

  /* ---------- gelen davetler ---------- */
  let invites = [], popId = '', popTimer = 0;
  const seen = new Set();
  function setInvites(list, add) {
    const now = Date.now();
    const fresh = (list || []).map((x) => Object.assign({}, x, { exp: now + (x.left !== undefined ? x.left : Math.max(0, x.exp - now)) }));
    invites = (add ? invites.concat(fresh) : fresh).filter((x, i, a) => x.exp > now && a.findIndex((y) => y.id === x.id) === i);
    const nu = invites.filter((x) => !seen.has(x.id));
    for (const x of nu) seen.add(x.id);
    paintBell();
    if (!nu.length) return;
    const x = nu[nu.length - 1];
    if (busy()) H().toast(`${x.from.name} seni ${GAME[x.game] || ''} masasına çağırıyor. Davet zilde bekliyor.`);
    else showPop(x);
    if (H().buzz) H().buzz(60);
    if (H().tone) { H().tone(880, 0, 0.12, 0.05, 'triangle'); H().tone(1175, 0.12, 0.16, 0.05, 'triangle'); }
  }
  function paintBell() {
    const now = Date.now();
    invites = invites.filter((x) => x.exp > now);
    const d = $('#inboxDot'), b = $('#inboxBtn');
    if (d) { d.hidden = !invites.length; d.textContent = invites.length; }
    if (b) b.classList.toggle('ring', invites.length > 0);
    if (popId && !invites.some((x) => x.id === popId)) hidePop();
    const box = $('#ibxList');
    if (box) box.innerHTML = invites.length ? invites.map((x) => card(x, false)).join('') : '<div class="lempty"><b>Bekleyen davet yok</b>Biri seni masasına çağırınca burada görünür.</div>';
  }
  function card(x, pop) {
    const h = H(), fmt = h.fmt, left = Math.max(0, x.exp - Date.now());
    const tags = [x.stake ? `<span class="stake">${fmt(x.stake)} çip</span>` : '<span>Çipsiz</span>', ...(x.tags || []).filter((t) => t !== 'Klasik').slice(0, 4).map((t) => `<span>${esc(t)}</span>`)].join('');
    const more = pop && invites.length > 1 ? `<span class="ivc-more">+${invites.length - 1} davet daha zilde bekliyor</span>` : '';
    return `<div class="ivc" data-id="${esc(x.id)}">${h.avatar(x.from.name, 1, x.from.pic)}
      <span class="ivc-t"><b>${esc(x.from.name)}</b>${x.from.friend ? ' (arkadaşın)' : x.from.level ? ` (${x.from.level}. seviye)` : ''} seni <b>${esc(x.title || GAME[x.game] || 'oyun')}</b> masasına çağırıyor</span>
      <span class="ivc-tags">${tags}</span>
      <span class="ivc-btns"><button type="button" class="b3 green" data-iv="yes">Katıl</button><button type="button" class="b3 red" data-iv="no">Hayır</button><button type="button" class="ivc-mute" data-iv="mute">Davet alma</button></span>${more}
      ${pop ? `<i class="ivc-bar" style="animation-duration:${left}ms"></i>` : ''}</div>`;
  }
  function popEl() {
    let el = $('#invPop');
    if (!el) { el = document.createElement('div'); el.id = 'invPop'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', 'Masa daveti'); el.hidden = true; ($('#stage') || document.body).appendChild(el); }
    return el;
  }
  function showPop(x) {
    const el = popEl();
    popId = x.id;
    el.innerHTML = card(x, true);
    el.hidden = false;
    clearTimeout(popTimer);
    popTimer = setTimeout(() => { hidePop(); paintBell(); }, Math.max(1000, x.exp - Date.now()));
  }
  function hidePop() { const el = $('#invPop'); if (el) { el.hidden = true; el.innerHTML = ''; } popId = ''; clearTimeout(popTimer); }
  async function answer(id, how) {
    const h = H(), x = invites.find((y) => y.id === id);
    invites = invites.filter((y) => y.id !== id);
    hidePop(); paintBell();
    if (how === 'yes' && busy()) return h.toast('Önce bulunduğun masadan kalk, sonra davete katıl.');
    const body = Object.assign(ident(), { id, accept: how === 'yes' });
    if (how === 'mute') { body.inv = 'off'; body.quiet = true; setPref('inv', 'off'); }
    const r = await h.post('api/invite/answer', body);
    if (how === 'mute') return h.toast('Masa davetlerini kapattın. Ayarlardan yeniden açabilirsin.');
    if (how !== 'yes') return;
    if (!r || r.error) return h.toast((r && r.error) || 'Davete katılınamadı.');
    if ($('#overlay') && !$('#overlay').hidden) h.closeSheet();
    joinAny(r.game || (x && x.game) || 'okey', r.code);
  }
  function inboxSheet() {
    const h = H();
    if (!on()) return h.toast('Davetler online sürümde çalışır.');
    const p = pref();
    h.sheet(`<div class="lh"><h2>Masa davetleri</h2><button type="button" class="b3 gray" data-lx="close">Kapat</button></div>
      <div class="ibx" id="ibxList"></div>
      <div class="iset">
        <div class="row"><span>Kimler davet edebilir<small>Kapalıyken kimse seni masasına çağıramaz</small></span><span class="seg3" role="radiogroup" aria-label="Masa davetleri">${Object.entries(INV_LABEL).map(([k, n]) => `<button type="button" role="radio" aria-checked="${p.inv === k}" data-pinv="${k}" class="${p.inv === k ? 'on' : ''}">${n}</button>`).join('')}</span></div>
        <div class="row"><span>Çevrimiçi listesinde görün<small>Kapalıyken başkalarının listesinde çıkmazsın</small></span><span class="seg3" role="radiogroup" aria-label="Çevrimiçi görün"><button type="button" role="radio" data-pvis="1" class="${p.vis ? 'on' : ''}">Açık</button><button type="button" role="radio" data-pvis="0" class="${p.vis ? '' : 'on'}">Kapalı</button></span></div>
      </div>`, [], 'lsheet');
    paintBell();
  }

  /* ---------- canlı davet kutusu ---------- */
  let es = null, lastTry = 0;
  async function openInbox() {
    const h = H();
    if (!on() || document.hidden || es || Date.now() - lastTry < 20000 || !h.key || !h.key()) return;
    lastTry = Date.now();
    const r = await h.post('api/inbox/open', ident());
    if (!r || !r.t || es) return;
    setInvites(r.invites || []);
    const src = new EventSource(`${h.API || ''}inbox?t=${r.t}`);
    es = src;
    src.addEventListener('hello', (m) => { try { setInvites(JSON.parse(m.data).invites); } catch {} });
    src.addEventListener('invite', (m) => { try { setInvites([JSON.parse(m.data)], true); } catch {} });
    src.addEventListener('note', (m) => { try { h.toast(JSON.parse(m.data).text); } catch {} });
    src.addEventListener('gone', () => { closeInbox(); lastTry = Date.now() - 15000; });
  }
  function closeInbox() { if (es) es.close(); es = null; }
  document.addEventListener('visibilitychange', () => { if (document.hidden) closeInbox(); else { lastTry = 0; openInbox(); } });
  setInterval(() => { if (!es) openInbox(); paintBell(); }, 30000);

  /* ---------- ayarlar ---------- */
  function paintPrefs() {
    const p = pref(), ib = $('#invPrefBtn'), vb = $('#visPrefBtn');
    if (ib) { ib.textContent = INV_LABEL[p.inv] || 'Herkes'; ib.classList.toggle('off', p.inv === 'off'); }
    if (vb) { vb.textContent = p.vis ? 'Açık' : 'Kapalı'; vb.setAttribute('aria-pressed', String(!!p.vis)); vb.classList.toggle('off', !p.vis); }
    for (const b of document.querySelectorAll('[data-open]')) b.classList.toggle('on', (b.dataset.open === '1') === !!p.open);
    for (const b of document.querySelectorAll('[data-pinv]')) { const on = b.dataset.pinv === p.inv; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    for (const b of document.querySelectorAll('[data-pvis]')) b.classList.toggle('on', (b.dataset.pvis === '1') === !!p.vis);
  }

  /* ---------- olaylar ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target;
    const tb = t.closest('[data-tables]');
    if (tb) { e.preventDefault(); return tablesSheet(tb.dataset.tables); }
    const pl = t.closest('[data-play]');
    if (pl) { e.preventDefault(); const c = document.getElementById(pl.dataset.play); if (c) c.click(); return; }
    const lt = t.closest('[data-ltab]');
    if (lt) { tab = lt.dataset.ltab; for (const b of document.querySelectorAll('[data-ltab]')) b.classList.toggle('on', b === lt); return loadTables(false); }
    const it = t.closest('[data-itab]');
    if (it) { itab = it.dataset.itab; for (const b of document.querySelectorAll('[data-itab]')) b.classList.toggle('on', b === it); return loadPlayers(false); }
    const sit = t.closest('[data-sit][data-game]');
    if (sit && t.closest('#sheet')) { H().closeSheet(); return joinAny(sit.dataset.game, sit.dataset.sit); }
    const inv = t.closest('[data-inv]');
    if (inv) return sendInvite(inv);
    const iv = t.closest('[data-iv]');
    if (iv) { const c = iv.closest('.ivc'); if (c) answer(c.dataset.id, iv.dataset.iv); return; }
    const op = t.closest('[data-open]');
    if (op) { e.preventDefault(); return setPref('open', op.dataset.open === '1'); }
    const pi = t.closest('[data-pinv]');
    if (pi) return setPref('inv', pi.dataset.pinv);
    const pv = t.closest('[data-pvis]');
    if (pv) return setPref('vis', pv.dataset.pvis === '1');
    const lx = t.closest('[data-lx]');
    if (!lx) return;
    const a = lx.dataset.lx;
    if (a === 'close') H().closeSheet();
    else if (a === 'ref') loadTables(true);
    else if (a === 'iref') loadPlayers(true);
    else if (a === 'new') { H().closeSheet(); const id = { hazard: 'modeHazard', tavla: 'modeTavla', kart: 'modeKart' }[tab] || 'modeClassic'; const c = document.getElementById(id); if (c) c.click(); }
    else if (a === 'link') { const r = curRoom(); H().closeSheet(); if (!r) return; if (r.kind === 'okey') { const s = $('#share'); if (s) s.click(); } else if (window.AlazNet) window.AlazNet.share(r.kind, r.code); }
  });
  // dar sahne (ör. iPhone yatay, çentik payıyla): üst çubuk sıkışmasın
  const narrow = () => { const st = $('#stage'); if (st) document.body.classList.toggle('dar', st.clientWidth < 860); };
  addEventListener('resize', () => setTimeout(narrow, 60));
  addEventListener('orientationchange', () => setTimeout(narrow, 300));
  setTimeout(narrow, 0); setTimeout(narrow, 800);
  const qb = $('#quickBtn'); if (qb) qb.onclick = quick;
  const ib = $('#inboxBtn'); if (ib) ib.onclick = inboxSheet;
  const cb = $('#callBtn'); if (cb) cb.onclick = () => inviteSheet();
  const pib = $('#invPrefBtn'); if (pib) pib.onclick = (e) => { e.stopPropagation(); const o = ['all', 'friends', 'off']; setPref('inv', o[(o.indexOf(pref().inv) + 1) % o.length]); };
  const pvb = $('#visPrefBtn'); if (pvb) pvb.onclick = (e) => { e.stopPropagation(); setPref('vis', !pref().vis); };
  paintPrefs();

  window.AlazLobi = {
    // presence isteğine eklenenler ve yanıtın işlenmesi (app.js)
    presenceExtra: () => { const p = pref(); return { vis: !!p.vis, inv: p.inv, blk: blk() }; },
    onPresence(r) {
      if (r.stats) { stats = r.stats; paintCounts(); }
      if (Array.isArray(r.invites)) setInvites(r.invites);
      for (const n of r.notes || []) H().toast(n.text);
      if (!es) openInbox();
    },
    openPref: () => !!pref().open,
    tablesSheet, inviteSheet, inboxSheet, quick, joinAny, curRoom,
    get invites() { return invites.slice(); },
    _test: { setInvites, showPop },
  };
})();
