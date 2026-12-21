/* Dört Renk: arayüz. Hesap, çip, XP, haftalık puan ve sesler okeyle ortak (window.AlazHost, app.js). */
(function () {
  'use strict';
  const K = window.AlazKart, H = window.AlazHost;
  if (!K || !H) return;
  const P = H.P, fmt = H.fmt, esc = H.esc;
  const $ = (s, el = document) => el.querySelector(s);
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const SAVE = 'kart.save', OPTS = 'kart.opts';
  const TURN_SEC = 30;
  const BOT_NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Kemal', 'Elif', 'Murat', 'Selin', 'Burak', 'Derya', 'Cem', 'Gizem', 'Okan', 'Melis', 'Serkan', 'Ebru', 'Tolga'];
  const RGB = { y: '255,74,104', z: '38,214,142', s: '66,156,255', k: '255,184,48' };
  // ekrandaki yer: 0 ben (alt), 1 sağ, 2 üst, 3 sol. Sıra saat yönünün tersine döner (okeydeki gibi sağa)
  const POS = ['me', 'right', 'top', 'left'];

  const root = document.createElement('div');
  root.id = 'kart';
  root.hidden = true;
  $('#stage').insertBefore(root, $('#overlay'));

  let G = null;          // açık maç
  let net = null;        // online masa (sunucuya bağlı)
  const N = () => window.AlazNet;
  let busy = 0, botTimer = 0, tickTimer = 0, turnEnds = 0, fxEv = null, pickFor = null, lastSeq = -1, ended = false;
  let clockTimer = 0, lastDir = 0;
  const clock = { seat: -1, seq: -1, start: 0 };

  /* ---------- kart çizimi ---------- */
  const GEM = '<svg class="gem" viewBox="0 0 60 60" aria-hidden="true"><path class="f0" d="M30 2 52 16v28L30 58 8 44V16z"/><path class="f1" d="M30 2 52 16 30 24 8 16z"/>'
    + '<path class="f2" d="M8 16 30 24v34L8 44z"/><path class="f3" d="M52 16 30 24v34l22-14z"/><path class="f4" d="M19 20h22l-11 7z"/></svg>';
  const SYM = {
    pas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l7 7-7 7M12 5l7 7-7 7"/></svg>',
    don: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h13l-3.5-3.5M20 15H7l3.5 3.5"/></svg>',
  };
  const QUAD = '<span class="quad" aria-hidden="true"><i class="q-y"></i><i class="q-s"></i><i class="q-z"></i><i class="q-k"></i></span>';
  function face(c) {
    if (c.v === 'j' || c.v === 'j4') return { center: QUAD + (c.v === 'j4' ? '<b class="plus">+4</b>' : ''), corner: c.v === 'j4' ? '+4' : '✦' };
    if (c.v === 'pas' || c.v === 'don') return { center: GEM + `<b class="sym">${SYM[c.v]}</b>`, corner: SYM[c.v] };
    if (c.v === 'c2') return { center: GEM + '<b>+2</b>', corner: '+2' };
    return { center: GEM + `<b>${c.v}</b>`, corner: String(c.v) };
  }
  function cardHtml(c, extra = '', attrs = '') {
    const f = face(c), kind = c.c ? 'k-' + c.c : 'k-w';
    const name = K.describe(c);
    return `<div class="kc ${kind} ${typeof c.v === 'number' ? 'num' : 'act'} ${extra}" data-id="${c.id}" ${attrs} aria-label="${esc(name)}">`
      + `<i class="kc-c ktl">${f.corner}</i><span class="kc-mid">${f.center}</span><i class="kc-c br">${f.corner}</i></div>`;
  }
  // Masanın ortasında yatan yön halkası: üç kavisli ok, oklar sıranın gittiği yönü gösterir.
  // Çizim saat yönünün tersine (yön +1: ben → sağ → üst → sol). Ters yönde halka aynalanır.
  const DIR_SVG = (() => {
    let o = '<svg viewBox="-60 -60 120 120"><defs><linearGradient id="ktArr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d0"/><stop offset=".5" style="stop-color: rgb(var(--cur))"/><stop offset="1" stop-color="#7a5212"/></linearGradient></defs>';
    o += '<circle r="47" class="dtrack"/>';
    for (let k = 0; k < 3; k++) {
      const a0 = (k * 120 + 12) * Math.PI / 180, a1 = (k * 120 + 92) * Math.PI / 180;
      const p = (a, r) => [(Math.cos(a) * r).toFixed(2), (-Math.sin(a) * r).toFixed(2)];
      const [x0, y0] = p(a0, 47), [x1, y1] = p(a1, 47);
      o += `<path class="darc" d="M${x0} ${y0} A47 47 0 0 0 ${x1} ${y1}"/>`;
      const ah = (k * 120 + 104) * Math.PI / 180, [hx, hy] = p(ah, 47), [bx1, by1] = p(a1 - 0.02, 55), [bx2, by2] = p(a1 - 0.02, 39);
      o += `<path class="dhead" d="M${hx} ${hy} L${bx1} ${by1} L${bx2} ${by2} Z"/>`;
    }
    return o + '</svg>';
  })();
  const backHtml = (extra = '') => `<div class="kc back ${extra}"><span class="kb-in"><span class="kb-mark">ALAZ</span></span></div>`;

  /* ---------- sesler ---------- */
  const snd = {
    flick() { H.tone(780, 0, 0.07, 0.05, 'triangle', 320); },
    big() { H.tone(330, 0, 0.18, 0.06, 'sawtooth', 160); H.tone(660, 0.05, 0.25, 0.05, 'triangle'); },
    draw() { H.drawSound(); },
    alaz() { [523, 659, 784, 1047].forEach((f, i) => H.tone(f, i * 0.06, 0.24, 0.06, 'triangle')); H.buzz([40, 30, 40]); },
    bad() { H.tone(220, 0, 0.25, 0.07, 'square', 140); H.buzz(120); },
    win() { H.sparkleSound(); [523, 659, 784, 1047, 1319].forEach((f, i) => H.tone(f, 0.1 + i * 0.09, 0.4, 0.05, 'triangle')); },
  };

  /* ---------- menüdeki giriş kartı ---------- */
  function paintMenuCard() {
    const b = $('#modeKart');
    if (b) b.classList.toggle('resume', !!store.get(SAVE));
  }
  const btn = $('#modeKart');
  if (btn) btn.onclick = () => { H.unlockAudio(); open(); };
  new MutationObserver(paintMenuCard).observe($('#menu'), { attributes: true, attributeFilter: ['hidden'] });

  // Yarım kalmış kayıt yoksa ama hesapta Dört Renk maçı açık görünüyorsa (uygulama kapanmış), maç terk sayılır
  (function tidy() {
    const pr = H.prof, s = store.get(SAVE);
    const onKey = pr && pr.activeMatch && String(pr.activeMatch.key || '').startsWith('kart:on:');
    const onLive = onKey && N() && N().session('kart') && String(pr.activeMatch.key).startsWith('kart:on:' + N().session('kart').code + ':');
    if (pr && pr.activeMatch && String(pr.activeMatch.key || '').startsWith('kart:') && !onLive && (!s || s.key !== pr.activeMatch.key)) { P.abandonMatch(pr); H.save(); }
    if (s && s.stake && !(pr && pr.activeMatch && pr.activeMatch.key === s.key)) store.del(SAVE);
    paintMenuCard();
  })();

  function open() {
    if (!H.prof) return;
    const ns = N() && N().available() && N().session('kart');
    if (ns) { root.hidden = false; return netStart(ns.code, ns.token); }
    const s = store.get(SAVE);
    if (s && s.st && s.st.winner !== undefined) { G = s; root.hidden = false; showTable(); return; }
    root.hidden = false;
    showSetup();
  }
  function close() {
    netDrop();
    stopTimers();
    clearInterval(clockTimer); clockTimer = 0;
    if (H.closeGameMenu) H.closeGameMenu();
    G = null;
    root.hidden = true;
    root.innerHTML = '';
    H.menu();
  }
  function stopTimers() { clearTimeout(botTimer); clearInterval(tickTimer); botTimer = 0; tickTimer = 0; }

  /* ---------- masa seçimi ---------- */
  function showSetup() {
    const pr = H.prof, o = Object.assign({ table: -1, rounds: 3, bot: 'orta' }, store.get(OPTS) || {});
    const tiers = [{ i: -1, name: 'Serbest masa', entry: 0 }].concat(P.STAKES.map((t, i) => ({ i, name: t.name, entry: t.entry })));
    if (o.table >= 0 && pr.chips < (P.STAKES[o.table] || {}).entry) o.table = -1;
    const fan = [{ c: 'y', v: 7 }, { c: 's', v: 'c2' }, { c: null, v: 'j' }, { c: 'z', v: 'don' }].map((c, i) => cardHtml(Object.assign({ id: 'f' + i }, c), 'fan f' + i)).join('');
    root.innerHTML = `<div class="kset">
      <button type="button" class="chip kback" aria-label="Geri">‹</button>
      <div class="kset-hero">
        <div class="khero-fan">${fan}</div>
        <h2 class="ktitle">Dört Renk</h2>
        <p class="ksub">Renk ya da sayı eşle, elini ilk bitiren kazanır.</p>
        <ul class="krules">
          <li><b>Pas</b> sıradakini atlar, <b>Dön</b> yönü çevirir, <b>+2</b> iki kart çektirir.</li>
          <li><b>Joker</b> rengi sen seçersin, <b>Joker +4</b> dört kart çektirir.</li>
          <li>Tek kartın kalırken <b>ALAZ!</b> de, demezsen 2 kart çekersin.</li>
        </ul>
      </div>
      <div class="kset-side">
        <div class="kgrp"><span>Masa</span><div class="ktiers">${tiers.map((t) => {
          const lock = t.entry > pr.chips;
          return `<button type="button" class="ktier ${o.table === t.i ? 'on' : ''}" data-t="${t.i}" ${lock ? 'disabled' : ''}><b>${esc(t.name)}</b><small>${t.entry ? fmt(t.entry) + ' çip' : 'Çipsiz'}</small></button>`;
        }).join('')}</div></div>
        <div class="kgrp row"><span>El sayısı</span><div class="kseg" data-k="rounds">${[1, 3, 5].map((n) => `<button type="button" class="${o.rounds === n ? 'on' : ''}" data-v="${n}">${n}</button>`).join('')}</div></div>
        <div class="kgrp row"><span>Botlar</span><div class="kseg" data-k="bot">${[['kolay', 'Kolay'], ['orta', 'Orta'], ['zor', 'Zor']].map(([v, n]) => `<button type="button" class="${o.bot === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div></div>
        <p class="kprize" id="kPrize"></p>
        <button type="button" class="btn gold kgo" id="kGo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>Bilgisayarla oyna</button>
        ${N() ? N().setupBlock('kart') : ''}
      </div>
    </div>`;
    const paint = () => {
      const e = o.table >= 0 ? P.STAKES[o.table].entry : 0;
      $('#kPrize').textContent = e ? `Kazanan ${fmt(e * P.WIN_X)} çip alır, 2. olan kaybetmez, diğerleri ${fmt(e)} çip kaybeder. Çipler oyun içi puandır.` : 'Çipsiz masa: kazanınca XP ve haftalık puan alırsın.';
    };
    paint();
    root.querySelectorAll('.ktier').forEach((b) => { b.onclick = () => { o.table = Number(b.dataset.t); root.querySelectorAll('.ktier').forEach((x) => x.classList.toggle('on', x === b)); paint(); }; });
    root.querySelectorAll('.kseg button').forEach((b) => { b.onclick = () => { const k = b.parentNode.dataset.k; o[k] = k === 'rounds' ? Number(b.dataset.v) : b.dataset.v; b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); }; });
    $('.kback', root).onclick = close;
    $('#kGo').onclick = () => { store.set(OPTS, o); start(o); };
    const nc = root.querySelector('[data-net=create]');
    if (nc) nc.onclick = () => { store.set(OPTS, o); netCreate(o); };
    const nf = root.querySelector('[data-net-form]');
    if (nf) nf.onsubmit = (e) => { e.preventDefault(); netJoin(nf.querySelector('input').value); };
  }

  function start(o) {
    const pr = H.prof;
    const stake = o.table >= 0 ? P.STAKES[o.table].entry : 0;
    if (stake) {
      const err = P.stakeError(pr, stake, o.table);
      if (err) return H.toast(err);
    }
    const names = [pr.name];
    const pool = BOT_NAMES.filter((n) => n !== pr.name);
    while (names.length < 4) { const n = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; names.push(n); }
    const key = 'kart:' + Date.now().toString(36);
    G = { key, stake, table: o.table, rounds: o.rounds, round: 1, bot: o.bot, names, totals: [0, 0, 0, 0], hist: [], st: K.newRound({ first: Math.floor(Math.random() * 4) }), at: Date.now(), phase: 'play' };
    if (stake) { const paid = P.beginMatch(pr, stake, key); H.save(); H.toast(`Giriş ücreti: ${fmt(paid)} çip`); }
    persist();
    showTable(true);
  }
  const persist = () => { if (G) store.set(SAVE, G); };

  /* ---------- masa ---------- */
  function showTable(deal) {
    ended = false; lastSeq = -1;
    root.innerHTML = `<div class="kt">
      <div class="kt-room" aria-hidden="true"></div>
      <div class="kt-table" aria-hidden="true"><div class="kt-rim"><div class="kt-felt"><i class="ring"></i><span class="kt-logo">ALAZ</span></div></div></div>
      <div class="kt-dirwrap" aria-hidden="true"><div class="kt-dir" id="ktDir">${DIR_SVG}</div></div>
      <div class="kt-bar">
        <button type="button" class="chip kt-menu" aria-label="Menü" aria-haspopup="true" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
        <span class="kt-name">Dört Renk</span>
        <span class="kt-round" id="ktRound"></span>
        <span class="kt-stake" id="ktStake"></span>
        <span class="kt-way" id="ktWay"></span>
        <button type="button" class="chip kt-score" aria-label="Skor tablosu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4.2M16 6h3a3 3 0 0 1-3 4.2M12 13v4M10 17h4M8.5 20h7"/></svg></button>
      </div>
      ${[1, 2, 3].map((r) => `<div class="kt-p p-${POS[r]}" id="ktP${r}"></div>`).join('')}
      <div class="kt-center">
        <button type="button" class="kt-deck" id="ktDeck" aria-label="Kart çek">${backHtml('d4')}${backHtml('d3')}${backHtml('d2')}${backHtml('d1')}<span class="kt-dcount" id="ktDcount"></span></button>
        <div class="kt-pile" id="ktPile"></div>
        <div class="kt-color" id="ktColor"></div>
      </div>
      <div class="kt-flip" id="ktFlip" aria-hidden="true"></div>
      <div class="kt-me" id="ktMe"></div>
      <div class="kt-hand" id="ktHand"></div>
      <div class="kt-acts">
        <button type="button" class="kt-alaz" id="ktAlaz" disabled><span class="fl" aria-hidden="true"></span><b>ALAZ!</b></button>
        <button type="button" class="btn small kt-pass" id="ktPass" hidden>Geç</button>
      </div>
      <div class="kt-ticker" id="ktTicker" aria-live="polite"></div>
      <div class="kt-pick" id="ktPick" hidden></div>
      <div class="kt-end" id="ktEnd" hidden></div>
    </div>`;
    lastDir = 0;
    clearInterval(clockTimer);
    clockTimer = setInterval(paintClock, 200);
    $('.kt-menu', root).onclick = (e) => { e.stopPropagation(); openMenu(e.currentTarget); };
    $('.kt-score', root).onclick = scoreSheet;
    $('#ktDeck').onclick = myDraw;
    $('#ktPass').onclick = myPass;
    $('#ktAlaz').onclick = myCall;
    $('#ktHand').onclick = (e) => { const c = e.target.closest('.kc[data-id]'); if (c) myPlay(Number(c.dataset.id)); };
    if (deal) root.querySelector('.kt').classList.add('dealing');
    render();
    if (G.phase !== 'play') return showEnd();
    setTimeout(() => { const t = root.querySelector('.kt'); if (t) t.classList.remove('dealing'); }, 1400);
    loop(deal ? 1500 : 600);
  }

  const relOf = (seat) => seat;   // koltuk = ekrandaki yer (ben 0)
  const picOf = (seat) => (seat === 0 ? H.myPic() : G.pics ? G.pics[seat] : H.namePic(G.names[seat]));
  function seatHtml(seat) {
    const st = G.st, n = st.hands[seat].length, r = relOf(seat);
    const turn = st.turn === seat && st.winner < 0;
    const shown = Math.min(n, 9);
    const backs = Array.from({ length: shown }, (_, i) => `<i style="--i:${i - (shown - 1) / 2}"></i>`).join('');
    const off = G.online && G.away && G.away[seat];
    const next = st.winner < 0 && G.phase === 'play' && nextOf(st) === seat;
    return `<div class="ktp-who ${turn ? 'turn' : ''}${off ? ' off' : ''}">${clockHtml(seat, H.avatar(G.names[seat], seat, picOf(seat)))}<span><b>${esc(G.names[seat])}</b><small>${off ? 'Bağlantı yok' : fmt(G.totals[seat]) + ' puan'}</small></span>${next ? '<em class="ktp-next">Sıradaki</em>' : ''}</div>`
      + `<div class="ktp-fan ${POS[r]}">${backs}<em class="${n === 1 ? 'one' : ''}">${n}</em></div>`
      + (st.called[seat] && n <= 2 ? '<span class="ktp-alaz">ALAZ!</span>' : '');
  }

  // sıradaki oyuncu (Pas ve +2 hesaba katılmaz, sadece yön)
  const nextOf = (st) => (((st.turn + st.dir) % st.n) + st.n) % st.n;
  // avatarın çevresinde süre halkası: sıra kimdeyse onun halkası azalır
  function clockHtml(seat, av) {
    return `<span class="kclock" data-seat="${seat}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="ktr" cx="22" cy="22" r="20"/><circle class="ktf" cx="22" cy="22" r="20" pathLength="100"/></svg>${av}<b class="ksec"></b></span>`;
  }
  function clockState() {
    if (!G || !G.st || G.phase !== 'play' || G.st.winner >= 0) return null;
    const st = G.st, seat = st.turn, full = ((net || G.online) && G.turnTime ? G.turnTime : TURN_SEC) * 1000;
    let end;
    if (net) end = net.deadline || 0;
    else if (seat === 0) end = turnEnds;
    else {
      if (clock.seat !== seat || clock.seq !== st.seq) { clock.seat = seat; clock.seq = st.seq; clock.start = Date.now(); }
      end = clock.start + full;
    }
    if (!end) return { seat, p: 1, sec: 0 };
    const left = Math.max(0, end - Date.now());
    return { seat, p: Math.min(1, left / full), sec: Math.ceil(left / 1000) };
  }
  function paintClock() {
    if (!G || root.hidden || !root.querySelector('.kt')) return;
    const c = clockState();
    root.querySelectorAll('.kclock').forEach((k) => {
      const on = !!c && Number(k.dataset.seat) === c.seat;
      k.classList.toggle('on', on);
      if (!on) return;
      k.style.setProperty('--p', c.p.toFixed(3));
      k.classList.toggle('mid', c.p <= 0.5 && c.p > 0.25);
      k.classList.toggle('low', c.p <= 0.25);
      const f = k.querySelector('.ktf'), off = (100 - c.p * 100).toFixed(1);
      if (f && f.style.strokeDashoffset !== off) f.style.strokeDashoffset = off;
      const b = k.querySelector('.ksec'), t = c.sec ? String(c.sec) : '';
      if (b.textContent !== t) b.textContent = t;
    });
  }
  function openMenu(btn) {
    if (!H.gameMenu) return leaveAsk();
    const sub = net ? `Online · Masa ${net.code}` : (G && G.stake ? `${fmt(G.stake)} çiplik masa` : 'Serbest masa');
    H.gameMenu(btn, { host: btn.parentNode, title: 'Dört Renk', sub, rules: rulesSheet, results: () => { if (G) scoreSheet(); },
      pause: net ? null : pauseGame, leave: () => { if (G) leaveAsk(); } });
  }
  function rulesSheet() {
    H.sheet(`<h3>Dört Renk kuralları</h3><ul class="krules sheet">
      <li>Sıra sana gelince yerdeki karta <b>aynı renk</b> ya da <b>aynı sayı/simge</b> ile kart at.</li>
      <li>Uyan kartın yoksa desteden bir kart çek; çektiğin kart uyuyorsa atabilir ya da geçebilirsin.</li>
      <li><b>Pas</b> sıradakini atlar. <b>Dön</b> oyunun yönünü çevirir: masanın ortasındaki oklar o yöne döner.</li>
      <li><b>+2</b> sıradakine iki kart çektirir. <b>Joker</b> ile rengi sen seçersin, <b>Joker +4</b> dört kart çektirir.</li>
      <li>Tek kartın kalacaksa <b>ALAZ!</b> düğmesine bas; unutursan 2 kart ceza çekersin.</li>
      <li>Her oyuncunun sıra süresi ${TURN_SEC} saniyedir, süre avatarın çevresindeki halkada görünür. Süre biterse kart çekilir ya da sıra geçer.</li>
      <li>Eli bitiren 0 yazar, diğerleri elinde kalan kartların puanını yazar. Maç sonunda en az puan kazanır.</li></ul>`, [['Tamam', 'gold', null]], 'ksheet');
  }
  function pauseGame() {
    // maç kayıtlı: Dört Renk kartına basınca kaldığın yerden devam eder
    persist();
    stopTimers();
    clearInterval(clockTimer); clockTimer = 0;
    G = null;
    root.hidden = true;
    root.innerHTML = '';
    H.menu();
    paintMenuCard();
    H.toast('Maç kaydedildi. Dört Renk kartından devam edebilirsin.');
  }
  // Dön kartı atılınca: oklar parlar, yavaşlar ve yeni yöne döner; ortada yön simgesi büyür
  function flipFx(dir) {
    const t = root.querySelector('.kt');
    if (!t) return;
    t.classList.remove('flipping'); void t.offsetWidth; t.classList.add('flipping');
    setTimeout(() => { if (t) t.classList.remove('flipping'); }, 1100);
    const f = $('#ktFlip');
    if (f) {
      f.innerHTML = `<span class="kf-ic ${dir < 0 ? 'cw' : 'ccw'}"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20.2 3.6v4.9h-4.9"/></svg></span><b>Yön değişti</b><small>${dir < 0 ? 'Saat yönü' : 'Saat yönü tersi'}</small>`;
      f.classList.remove('show'); void f.offsetWidth; f.classList.add('show');
    }
    H.tone(520, 0, 0.12, 0.05, 'sawtooth', 900); H.tone(900, 0.1, 0.16, 0.04, 'triangle', 420);
  }
  function wayText(dir) { return dir < 0 ? '↻ Saat yönü' : '↺ Saat yönü tersi'; }

  function render() {
    if (!G || root.hidden) return;
    const st = G.st, me = 0, myTurn = st.turn === me && st.winner < 0 && G.phase === 'play';
    $('#ktRound').textContent = `El ${G.round}/${G.rounds}`;
    $('#ktStake').innerHTML = G.stake ? `<span class="coin" aria-hidden="true"></span>${fmt(G.stake)}` : 'Serbest';
    for (const s of [1, 2, 3]) {
      const el = $('#ktP' + s);
      const keep = el.querySelectorAll('.kt-bubble');
      el.innerHTML = seatHtml(s);
      keep.forEach((b) => el.appendChild(b));
      el.classList.toggle('turn', st.turn === s && st.winner < 0);
    }
    // orta: yön, deste, yerdeki kart, renk
    const t = root.querySelector('.kt');
    t.style.setProperty('--cur', RGB[st.color] || '227,178,90');
    t.classList.toggle('rev', st.dir < 0);
    if (lastDir && lastDir !== st.dir) flipFx(st.dir);
    lastDir = st.dir;
    const way = $('#ktWay');
    if (way) way.textContent = wayText(st.dir);
    t.classList.toggle('myturn', myTurn);
    $('#ktDcount').textContent = st.deck.length;
    const pile = st.pile.slice(-3);
    const ev = st.last && st.last.t === 'play' && st.seq !== lastSeq ? st.last : null;
    $('#ktPile').innerHTML = pile.map((c, i) => {
      const isTop = i === pile.length - 1;
      const rot = ((c.id * 37) % 21) - 10;
      const from = isTop && ev ? `in from-${POS[relOf(ev.seat)]}` : '';
      return cardHtml(c, `pc ${from}`, `style="--r:${rot}deg;--k:${i - pile.length + 1}"`);
    }).join('');
    $('#ktColor').innerHTML = `<i class="dot k-${st.color}"></i>${K.COLOR_NAME[st.color]}`;
    // ben
    const h = st.hands[me].slice().sort(order);
    const can = new Set(myTurn ? K.playable(st, me).map((c) => c.id) : []);
    const fresh = st.drawn;
    const n = h.length;
    const handW = $('#ktHand').clientWidth || 520;
    const cw = parseFloat(getComputedStyle(t).getPropertyValue('--cw')) || 64;
    const gap = n > 1 ? Math.min(cw + 8, (handW - cw) / (n - 1)) : 0;
    const startX = (handW - (gap * (n - 1) + cw)) / 2;
    $('#ktHand').innerHTML = h.map((c, i) => {
      const mid = i - (n - 1) / 2;
      const cls = `${can.has(c.id) ? 'ok' : myTurn ? 'no' : ''} ${c.id === fresh ? 'fresh' : ''}`;
      return cardHtml(c, cls, `style="left:${(startX + i * gap).toFixed(1)}px;--rot:${(mid * Math.min(2.2, 18 / n)).toFixed(2)}deg;--dy:${(Math.abs(mid) * Math.abs(mid) * Math.min(1.1, 9 / n)).toFixed(1)}px;z-index:${i + 1}"`);
    }).join('');
    const keepMe = $('#ktMe').querySelectorAll('.kt-bubble');
    const meNext = st.winner < 0 && G.phase === 'play' && nextOf(st) === 0;
    $('#ktMe').innerHTML = `<div class="ktp-who ${myTurn ? 'turn' : ''}">${clockHtml(0, H.avatar(G.names[0], 0, H.myPic()))}<span><b>${esc(G.names[0])}</b><small>${myTurn ? 'Sıra sende' : fmt(G.totals[0]) + ' puan'}</small></span>${meNext ? '<em class="ktp-next">Sıradaki</em>' : ''}</div>`;
    keepMe.forEach((b) => $('#ktMe').appendChild(b));
    $('#ktDeck').disabled = !myTurn || st.drawn !== null;
    $('#ktDeck').classList.toggle('hint', myTurn && st.drawn === null && !can.size);
    $('#ktPass').hidden = !(myTurn && st.drawn !== null);
    const callable = st.winner < 0 && n === 2 && !st.called[me] && G.phase === 'play';
    $('#ktAlaz').disabled = !callable;
    $('#ktAlaz').classList.toggle('ready', callable && myTurn && can.size > 0);
    $('#ktAlaz').classList.toggle('said', !!st.called[me] && n <= 2);
    if (ev) { lastSeq = st.seq; }
    if (st.last && st.last.t === 'play' && st.last.skipped >= 0 && fxEv !== st.seq) { fxEv = st.seq; bump(st.last); }
    paintClock();
  }
  const RANK = { y: 0, z: 1, s: 2, k: 3 };
  const vOrd = (v) => (typeof v === 'number' ? v : v === 'pas' ? 10 : v === 'don' ? 11 : v === 'c2' ? 12 : v === 'j' ? 13 : 14);
  const order = (a, b) => (a.c ? RANK[a.c] : 9) - (b.c ? RANK[b.c] : 9) || vOrd(a.v) - vOrd(b.v) || a.id - b.id;

  function bump(ev) {
    const el = ev.skipped === 0 ? $('#ktMe') : $('#ktP' + ev.skipped);
    if (!el) return;
    el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
    if (ev.drew) floater(el, `+${ev.drew}`);
    else floater(el, ev.card.v === 'pas' ? 'Pas!' : '');
  }
  function floater(el, text) {
    if (!text) return;
    const f = document.createElement('span');
    f.className = 'kt-float';
    f.textContent = text;
    el.appendChild(f);
    setTimeout(() => f.remove(), 1400);
  }
  function ticker(text) {
    const tk = $('#ktTicker');
    if (!tk) return;
    tk.textContent = text;
    tk.classList.remove('show'); void tk.offsetWidth; tk.classList.add('show');
  }

  /* ---------- sıra döngüsü ---------- */
  function loop(wait = 750) {
    stopTimers();
    if (!G || G.phase !== 'play' || root.hidden) return;
    if (net) return netTurn();
    const st = G.st;
    if (st.winner >= 0) return roundOver();
    if (st.turn === 0) {
      turnEnds = Date.now() + TURN_SEC * 1000;
      if (!loop.myTurnSeq || loop.myTurnSeq !== st.seq) { loop.myTurnSeq = st.seq; if (st.drawn === null) H.turnSound(); }
      tick();
      tickTimer = setInterval(tick, 250);
      return;
    }
    const s = st.turn;
    const el = $('#ktP' + s);
    if (el) el.classList.add('think');
    botTimer = setTimeout(() => {
      if (!G || G.st !== st) return;
      if (el) el.classList.remove('think');
      const evs = K.botTurn(st, s, G.bot);
      for (const ev of evs) announce(ev);
      persist();
      render();
      const drewOnly = evs.length && evs[evs.length - 1].t === 'draw';
      loop(drewOnly ? 650 : 900);
    }, wait + Math.random() * 450);
  }
  function tick() {
    const left = Math.max(0, turnEnds - Date.now()), sec = Math.ceil(left / 1000);
    const full = (net && G.turnTime ? G.turnTime : TURN_SEC) * 1000;
    void full;
    paintClock();
    if (sec <= 5 && sec > 0 && tick.last !== sec) { tick.last = sec; if (H.tickSound) H.tickSound(sec <= 3); else H.tone(sec <= 3 ? 1180 : 880, 0, 0.06, 0.04, 'square'); if (sec <= 3) H.buzz(20); }
    if (left > 0 || net) return;   // online masada süreyi sunucu tutar
    // süre doldu: kart çekilir ya da sıra geçer
    stopTimers();
    const st = G.st;
    if (st.drawn !== null) myPass();
    else { const ev = K.draw(st, 0); if (ev) { announce(ev); if (ev.playable) K.pass(st, 0); } persist(); render(); loop(); }
    ticker('Süren doldu, sıra geçti.');
  }

  function announce(ev) {
    const who = (s) => (s === 0 ? 'Sen' : G.names[s]);
    if (ev.t === 'call') { snd.alaz(); const el = ev.seat === 0 ? $('#ktMe') : $('#ktP' + ev.seat); if (el) floater(el, 'ALAZ!'); ticker(`${who(ev.seat)}: ALAZ!`); return; }
    if (ev.t === 'draw') { snd.draw(); if (ev.seat !== 0) { const el = $('#ktP' + ev.seat); if (el) floater(el, '+1'); } return; }
    if (ev.t === 'pass') return;
    if (ev.t !== 'play') return;
    const c = ev.card;
    if (ev.won) return;
    if (c.c === null || typeof c.v !== 'number') snd.big(); else snd.flick();
    if (ev.penalty) { snd.bad(); ticker(`${who(ev.seat)} ALAZ demeyi unuttu: +${ev.penalty} kart ceza!`); return; }
    if (c.v === 'j' || c.v === 'j4') ticker(`${who(ev.seat)} ${K.COLOR_NAME[ev.color]} seçti${c.v === 'j4' ? `, ${who(ev.target)} 4 kart çekti` : ''}.`);
    else if (c.v === 'c2') ticker(`${who(ev.target)} 2 kart çekti.`);
    else if (c.v === 'pas') ticker(`${who(ev.skipped)} pas geçti.`);
    else if (c.v === 'don') ticker(`${who(ev.seat)} yönü çevirdi: ${G.st.dir < 0 ? 'artık saat yönünde' : 'artık saat yönünün tersine'}.`);
  }

  /* ---------- benim hamlelerim ---------- */
  function myPlay(id) {
    const st = G && G.st;
    if (!st || st.turn !== 0 || st.winner >= 0 || G.phase !== 'play') return;
    const c = st.hands[0].find((x) => x.id === id);
    if (!c) return;
    if (!K.canPlay(st, c) || (st.drawn !== null && st.drawn !== id)) {
      const el = root.querySelector(`#ktHand .kc[data-id="${id}"]`);
      if (el) { el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); }
      ticker(st.drawn !== null ? 'Çektiğin kartı atabilir ya da geçebilirsin.' : `Yerdeki karta uymuyor: ${K.COLOR_NAME[st.color]} ya da aynı sayı.`);
      return;
    }
    if (K.isWild(c)) return pickColor(id);
    doPlay(id, null);
  }
  function doPlay(id, color) {
    if (net) return netSend('play', { id, color, call: !!G.callNext });
    const st = G.st;
    const ev = K.play(st, 0, id, color);
    if (!ev) return;
    stopTimers();
    announce(ev);
    persist();
    render();
    if (st.winner >= 0) return roundOver();
    loop(800);
  }
  function pickColor(id) {
    pickFor = id;
    const el = $('#ktPick');
    el.innerHTML = `<div class="kpick-box"><b>Renk seç</b><div class="kpick-row">${K.COLORS.map((c) => `<button type="button" class="kpick k-${c}" data-c="${c}">${GEM}<span>${K.COLOR_NAME[c]}</span></button>`).join('')}</div><button type="button" class="btn small" data-c="">Vazgeç</button></div>`;
    el.hidden = false;
    el.onclick = (e) => {
      const b = e.target.closest('button[data-c]');
      if (!b) return;
      el.hidden = true;
      if (b.dataset.c && pickFor !== null) doPlay(pickFor, b.dataset.c);
      pickFor = null;
    };
  }
  function myDraw() {
    const st = G && G.st;
    if (!st || st.turn !== 0 || st.drawn !== null || st.winner >= 0) return;
    if (net) return netSend('draw');
    const ev = K.draw(st, 0);
    if (!ev) return;
    announce(ev);
    persist();
    render();
    if (ev.playable) { ticker('Çektiğin kart uyuyor: at ya da geç.'); return; }
    stopTimers();
    loop(700);
  }
  function myPass() {
    const st = G && G.st;
    if (net) { if (st && st.turn === 0 && st.drawn !== null) netSend('pass'); return; }
    if (!st || !K.pass(st, 0)) return;
    stopTimers();
    persist();
    render();
    loop(700);
  }
  function myCall() {
    const st = G && G.st;
    if (net) {
      // sıra bendeyse ALAZ bir sonraki atışla birlikte gider, değilse hemen
      if (!st || st.hands[0].length !== 2 || st.called[0]) return;
      if (st.turn === 0) { G.callNext = true; st.called[0] = true; snd.alaz(); floater($('#ktMe'), 'ALAZ!'); render(); return; }
      return netSend('call');
    }
    if (!st || !K.call(st, 0)) return;
    announce({ t: 'call', seat: 0 });
    persist();
    render();
  }

  /* ---------- el ve maç sonu ---------- */
  function roundOver() {
    if (ended) return;
    ended = true;
    stopTimers();
    const st = G.st, sc = K.roundScores(st);
    G.hist.push(sc);
    G.totals = G.totals.map((t, i) => t + sc[i]);
    G.lastWinner = st.winner;
    if (G.round >= G.rounds) { G.phase = 'matchEnd'; settle(); } else G.phase = 'roundEnd';
    persist();
    if (st.winner === 0) snd.win(); else snd.bad();
    setTimeout(showEnd, 900);
  }
  function settle() {
    const pr = H.prof, best = Math.min(...G.totals), won = G.totals[0] === best && G.totals.filter((x) => x === best).length < 4;
    G.result = { won };
    if (G.stake && pr.activeMatch && pr.activeMatch.key === G.key) {
      const m = P.settleMatch(pr, { totals: G.totals, me: 0, esli: false, hazard: 0 });
      if (m) G.result = { won: m.won, net: m.net, place: m.place, xp: m.xp, draw: m.draw, tied: m.tied, levelUps: m.levelUps.length };
    } else if (!G.stake) {
      const pts = P.WEEK_POINTS.match + (won ? P.WEEK_POINTS.matchWin : 0);
      P.addWeekPoints(pr, pts);
      G.result.points = pts;
    }
    H.save();
    H.sync();
  }
  function showEnd() {
    const el = $('#ktEnd');
    if (!el || !G) return;
    const w = G.lastWinner, last = G.hist[G.hist.length - 1] || [0, 0, 0, 0];
    const order = [0, 1, 2, 3].sort((a, b) => G.totals[a] - G.totals[b]);
    const rows = order.map((s, i) => `<tr class="${s === 0 ? 'me' : ''}"><td>${i + 1}</td><td>${H.avatar(G.names[s], s, picOf(s))}${esc(G.names[s])}</td><td>${s === w ? '<span class="kwin">Bitirdi</span>' : '+' + last[s]}</td><td><b>${fmt(G.totals[s])}</b></td></tr>`).join('');
    const matchEnd = G.phase === 'matchEnd';
    let head, reward = '';
    if (matchEnd) {
      const r = G.result || {};
      head = r.won ? 'Maçı kazandın!' : r.draw ? 'Berabere' : `Maçı ${esc(G.names[order[0]])} kazandı`;
      if (G.stake && r.net !== undefined) {
        const cls = r.net > 0 ? 'up' : r.net < 0 ? 'down' : '';
        const why = r.draw ? 'Berabere: giriş iade' : r.won ? `Kazandın · masa ×${P.WIN_X}` : r.place === 2 && !r.tied ? '2. oldun: çipin korundu' : r.tied ? 'İkinciler berabere: masa ücreti gitti' : 'Kaybettin · masa ücreti';
        reward = `<div class="krw ${cls}"><span>${why}</span><b>${r.net > 0 ? '+' : ''}${fmt(r.net)} çip</b></div><div class="krw"><span>Deneyim</span><b>+${r.xp} XP</b></div>`;
      } else if (r.points) reward = `<div class="krw"><span>Haftalık puan</span><b>+${r.points}</b></div>`;
    } else head = w === 0 ? 'Eli sen bitirdin!' : `Eli ${esc(G.names[w])} bitirdi`;
    el.innerHTML = `<div class="kend-box ${matchEnd && G.result && G.result.won ? 'gold' : ''}">
      <h3>${head}</h3><small>${matchEnd ? `${G.rounds} el bitti · en az puan kazanır` : `El ${G.round}/${G.rounds} · elde kalan kartlar puan yazar`}</small>
      <table class="kscore"><thead><tr><th></th><th>Oyuncu</th><th>Bu el</th><th>Toplam</th></tr></thead><tbody>${rows}</tbody></table>
      ${reward}
      <div class="kend-btns">${endButtons(matchEnd)}</div>
    </div>`;
    el.hidden = false;
    el.onclick = (e) => {
      const b = e.target.closest('button[data-a]');
      if (!b) return;
      if (net) {
        if (b.dataset.a === 'next') { el.hidden = true; netSend('next'); }
        if (b.dataset.a === 'home') netLeave();
        if (b.dataset.a === 'again') { el.hidden = true; netSend('start'); }
        return;
      }
      if (b.dataset.a === 'next') nextRound();
      if (b.dataset.a === 'home') { store.del(SAVE); close(); }
      if (b.dataset.a === 'again') { store.del(SAVE); G = null; showSetup(); }
    };
  }
  function nextRound() {
    G.round++;
    G.phase = 'play';
    // sonraki eli, önceki eli bitirenin solundaki başlar
    G.st = K.newRound({ first: (G.lastWinner + 1) % 4 });
    persist();
    showTable(true);
  }

  function endButtons(matchEnd) {
    if (!net) return matchEnd ? '<button type="button" class="btn" data-a="home">Menüye dön</button><button type="button" class="btn gold" data-a="again">Yeni maç</button>' : '<button type="button" class="btn gold" data-a="next">Sonraki el</button>';
    if (!matchEnd) return '<button type="button" class="btn gold" data-a="next">Sonraki el</button><small class="kend-auto">Birkaç saniye içinde kendiliğinden başlar</small>';
    return '<button type="button" class="btn" data-a="home">Masadan kalk</button>' + (net.snap && net.snap.isHost ? '<button type="button" class="btn gold" data-a="again">Rövanş</button>' : '<small class="kend-auto">Rövanşı masa sahibi başlatır</small>');
  }
  function leaveAsk() {
    if (net) return netQuit();
    const text = G.stake && G.phase === 'play' ? `Masadan kalkarsan ${fmt(G.stake)} çiplik giriş ücreti geri gelmez.` : 'Masadan kalkmak istiyor musun?';
    H.sheet(`<p>${esc(text)}</p>`, [['Oyuna dön', '', null], ['Masadan kalk', 'red', leave]]);
  }
  function leave() {
    const pr = H.prof;
    if (G && G.stake && G.phase === 'play' && pr.activeMatch && pr.activeMatch.key === G.key) { P.abandonMatch(pr); H.save(); H.sync(); }
    store.del(SAVE);
    close();
  }
  function scoreSheet() {
    const rows = [0, 1, 2, 3].map((s) => `<tr class="${s === 0 ? 'me' : ''}"><td>${esc(G.names[s])}</td>${G.hist.map((h) => `<td>${h[s]}</td>`).join('')}<td><b>${fmt(G.totals[s])}</b></td></tr>`).join('');
    const heads = G.hist.map((_, i) => `<th>${i + 1}. el</th>`).join('');
    H.sheet(`<h3>Skor</h3><table class="kscore">${G.hist.length ? `<thead><tr><th></th>${heads}<th>Toplam</th></tr></thead>` : ''}<tbody>${rows}</tbody></table><p class="note">Elini bitiren 0 yazar, diğerleri elinde kalan kartların puanını yazar: sayı kendi değeri, Pas, Dön ve +2 20, Joker 50. Maç sonunda en az puan kazanır.</p>`, [['Tamam', 'gold', null]], 'ksheet');
  }

  /* ---------- online masa (arkadaşlarla) ----------
     Desteyi, sırayı ve kuralları sunucu tutar (games-room.js). Telefon masayı kendi gözünden görür:
     kendisi 0. koltukta, rakiplerin kartları yalnızca sayı olarak gelir. Boş koltuklara bilgisayar oturur. */
  function netOk() {
    if (N() && N().available()) return true;
    H.toast('Online masalar internet sürümünde açılır.');
    return false;
  }
  async function netCreate(o) {
    if (!netOk()) return;
    const stake = o.table >= 0 ? P.STAKES[o.table].entry : 0;
    if (stake) { const err = P.stakeError(H.prof, stake, o.table); if (err) return H.toast(err); }
    const r = await N().create('kart', { table: o.table, rounds: o.rounds, bot: o.bot });
    if (r.error) return H.toast(r.error);
    netStart(r.code, r.token);
  }
  async function netJoin(code) {
    if (!netOk()) return;
    const r = await N().join('kart', code);
    if (r.error) return H.toast(r.error);
    netStart(r.code, r.token);
  }
  function netStart(code, token) {
    netDrop();
    stopTimers();
    for (const id of ['login', 'menu', 'setup', 'lobby', 'game']) { const x = document.getElementById(id); if (x) x.hidden = true; }
    root.hidden = false;
    G = null;
    root.innerHTML = '<div class="k-lobby"></div>';
    net = { code, lastN: -1, snap: null, pending: null, running: false, began: '', settled: '', shown: '', table: '' };
    net.conn = N().connect('kart', code, token, { snap: (x) => { if (net && net.code === code) { net.pending = x; netDrain(); } }, gone: netGone });
    net.chat = N().chat(root, net.conn);
    net.chat.el = root.lastElementChild;
    net.chat.el.classList.add('k-chat');
    if (window.AlazVoice) {
      window.AlazVoice.attach({ key: 'kart:' + code, send: (c, d) => net && net.conn.send(c, d), host: net.chat.el, before: net.chat.el.querySelector('.nc-btn'),
        hide: () => !!(net && net.snap && net.snap.options && net.snap.options.voice === false),
        seatEl: (abs, me, n) => { const r = (abs - me + n) % n; return r === 0 ? document.querySelector('#ktMe .ktp-who') : document.querySelector('#ktP' + r + ' .ktp-who'); } });
    }
  }
  function netDrop() {
    if (!net) return;
    if (window.AlazVoice) window.AlazVoice.detach();
    if (net.chat) net.chat.remove();
    net.conn.close();
    net = null;
  }
  function netGone() {
    if (!net) return;
    const pr = H.prof;
    // masa sunucuda kalmadıysa (sunucu yeniden başladı) giriş ücreti iade edilir
    if (pr.activeMatch && String(pr.activeMatch.key || '').startsWith('kart:on:' + net.code + ':')) { P.refundMatch(pr); H.save(); }
    H.toast('Masa kapandı.');
    netDrop();
    G = null;
    showSetup();
  }
  async function netSend(cmd, data) {
    if (!net) return;
    const r = await net.conn.send(cmd, data);
    if (cmd === 'play') G.callNext = false;
    if (r && !r.ok && r.error) { H.toast(r.error); render(); }
    return r;
  }
  async function netDrain() {
    if (!net || net.running) return;
    net.running = true;
    try {
      while (net && net.pending) {
        const snap = net.pending;
        net.pending = null;
        await netApply(snap);
      }
    } catch (e) { console.error(e); }
    if (net) net.running = false;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const phaseOf = (status) => (status === 'playing' ? 'play' : status === 'roundEnd' ? 'roundEnd' : 'matchEnd');
  function fromSnap(snap) {
    const o = snap.options;
    const keepCall = !!(G && G.online && G.callNext);
    // sohbet ya da emoji yüzünden gelen yeni durumda, sıra bendeyken bastığım ALAZ! işareti kaybolmasın
    if (keepCall && snap.st && snap.st.turn === 0 && snap.st.called) snap.st.called[0] = true;
    return {
      online: true, key: `kart:on:${snap.code}:${snap.match}`, stake: o.stake, table: o.table, rounds: snap.rounds, round: snap.round, bot: o.bot,
      names: snap.seats.map((x, i) => (i === 0 ? H.prof.name : x ? x.name : 'Bot')), pics: snap.seats.map((x) => (x ? x.pic : -1)),
      away: snap.seats.map((x) => !!(x && !x.bot && !x.connected)), bots: snap.seats.map((x) => !!(x && x.bot)),
      totals: snap.totals.slice(), hist: snap.hist.slice(), st: snap.st, phase: phaseOf(snap.status), lastWinner: snap.lastWinner,
      turnTime: snap.turnTime, callNext: G && G.online ? G.callNext : false,
    };
  }
  async function netApply(snap) {
    net.snap = snap;
    net.deadline = snap.timeLeft ? Date.now() + snap.timeLeft : 0;
    net.chat.update(snap, (seat, text) => netBubble(seat, text));
    const maxN = snap.log.length ? snap.log[snap.log.length - 1].n : 0;
    if (snap.status === 'lobby') {
      stopTimers();
      G = null;
      let box = root.querySelector('.k-lobby');
      if (!box) { root.querySelectorAll('.kt').forEach((x) => x.remove()); box = document.createElement('div'); box.className = 'k-lobby'; root.insertBefore(box, root.firstChild); }
      const o = snap.options;
      N().lobby(box, snap, { title: 'Online Dört Renk', rows: [['Masa', o.tableName], ['Giriş', o.stake ? fmt(o.stake) + ' çip' : 'Çipsiz'], ['El', o.rounds + ' el'], ['Sesli sohbet', o.voice === false ? 'Kapalı' : 'Açık']],
        botNote: 'Arkadaşların katılınca maçı başlat. Boş koltuklara bilgisayar oturur.', soloOk: true }, { start: () => netSend('start'), leave: netLeave });
      net.lastN = maxN;
      return;
    }
    if (!netEconomy(snap)) return;
    const tableKey = snap.match + ':' + snap.round;
    const gap = snap.log.length && snap.log[0].n > net.lastN + 1;
    if (!G || !root.querySelector('.kt') || net.table !== tableKey || gap || net.lastN < 0) {
      const fresh = net.table !== tableKey && net.lastN >= 0 && snap.status === 'playing';
      net.table = tableKey;
      net.lastN = maxN;
      const lb = root.querySelector('.k-lobby');
      if (lb) lb.remove();
      G = fromSnap(snap);
      netShowTable(fresh || snap.log.some((e) => e.t === 'deal' && e.n === maxN));
    } else {
      // yeni olaylar sırayla seslendirilir, sonra masa sunucudaki haliyle çizilir
      const evs = snap.log.filter((e) => e.n > net.lastN);
      net.lastN = maxN;
      Object.assign(G, fromSnap(snap));
      for (const e of evs) {
        if (e.t === 'ev') { announce(e.ev); if (e.ev.t === 'play' && evs.length > 1) { render(); await wait(450); if (!net) return; } }
        else if (e.t === 'react') netBubble(e.seat, e.emoji, true);
        else if (e.t === 'info' && e.seat !== 0) ticker(e.text);
      }
      render();
    }
    if (!net) return;
    if (snap.status === 'playing') { const end = $('#ktEnd'); if (end) end.hidden = true; ended = false; netTurn(); }
    else {
      stopTimers();
      const k = snap.status + ':' + tableKey;
      if (net.shown !== k) {
        net.shown = k;
        if (snap.status === 'matchEnd' || snap.status === 'roundEnd') {
          if (G.lastWinner === 0) snd.win(); else snd.bad();
          setTimeout(() => { if (net && G) showEnd(); }, 900);
        }
      }
    }
  }
  function netShowTable(deal) {
    showTable(deal);
    if (net.chat && net.chat.el) root.appendChild(net.chat.el);   // masa yeniden çizilince sohbet kaybolmasın
    const t = root.querySelector('.kt');
    if (t) t.classList.add('online');
    const nm = root.querySelector('.kt-name');
    if (nm) nm.innerHTML = `Dört Renk <i class="kt-live">Online · ${esc(net.code)}</i>`;
  }
  function netTurn() {
    stopTimers();
    if (!G || !G.st || G.phase !== 'play') return;
    const st = G.st;
    for (const s of [1, 2, 3]) { const el = $('#ktP' + s); if (el) el.classList.toggle('think', st.turn === s && !!G.bots[s]); }
    if (st.turn !== 0) return;
    turnEnds = net.deadline || Date.now() + (G.turnTime || TURN_SEC) * 1000;
    if (!loop.myTurnSeq || loop.myTurnSeq !== st.seq) { loop.myTurnSeq = st.seq; if (st.drawn === null) H.turnSound(); }
    tick();
    tickTimer = setInterval(tick, 250);
  }
  function netBubble(seat, text, emoji) {
    const el = seat === 0 ? $('#ktMe') : $('#ktP' + seat);
    if (!el) return;
    const b = document.createElement('span');
    b.className = 'kt-bubble' + (emoji ? ' emo' : '');
    b.textContent = text;
    el.appendChild(b);
    setTimeout(() => b.remove(), emoji ? 2200 : 4200);
  }
  // giriş ücreti maç başlarken düşer, sonuç maç bitince yazılır (okeyin online masası gibi)
  function netEconomy(snap) {
    const pr = H.prof, key = `kart:on:${snap.code}:${snap.match}`, o = snap.options;
    if ((snap.status === 'playing' || snap.status === 'roundEnd') && net.began !== key) {
      net.began = key;
      if (o.stake && !(pr.activeMatch && pr.activeMatch.key === key)) {
        const err = P.stakeError(pr, o.stake, o.table);
        if (err) { H.toast(err); net.conn.send('leave'); N().forget('kart'); netDrop(); G = null; showSetup(); return false; }
        if (pr.activeMatch) P.abandonMatch(pr);
        const paid = P.beginMatch(pr, o.stake, key);
        H.save();
        H.toast(`Giriş ücreti: ${fmt(paid)} çip`);
      }
    }
    if (snap.status === 'matchEnd' && snap.result && net.settled !== key) {
      net.settled = key;
      const totals = snap.result.totals, best = Math.min(...totals);
      const won = totals[0] === best && totals.filter((x) => x === best).length < 4;
      let result = { won };
      if (o.stake && pr.activeMatch && pr.activeMatch.key === key) {
        const m = P.settleMatch(pr, { totals, me: 0, esli: false, hazard: 0 });
        if (m) result = { won: m.won, net: m.net, place: m.place, xp: m.xp, draw: m.draw, tied: m.tied, levelUps: m.levelUps.length };
      } else if (!o.stake) {
        const pts = P.WEEK_POINTS.match + (won ? P.WEEK_POINTS.matchWin : 0);
        P.addWeekPoints(pr, pts);
        result.points = pts;
      }
      net.result = result;
      H.save();
      H.sync();
    }
    if (G && net.result && net.settled === key) G.result = net.result;
    return true;
  }
  function netQuit() {
    const snap = net.snap, live = snap && (snap.status === 'playing' || snap.status === 'roundEnd');
    const stake = snap ? snap.options.stake : 0;
    const text = live ? `Masadan kalkarsan yerine bilgisayar oturur.${stake ? ` ${fmt(stake)} çiplik giriş ücretin geri gelmez.` : ''}` : 'Masadan kalkmak istiyor musun?';
    H.sheet(`<p>${esc(text)}</p>`, [['Oyuna dön', '', null], ['Masadan kalk', 'red', netLeave]]);
  }
  function netLeave() {
    if (!net) return close();
    const pr = H.prof, snap = net.snap;
    const live = snap && (snap.status === 'playing' || snap.status === 'roundEnd');
    if (live && pr.activeMatch && String(pr.activeMatch.key || '').startsWith('kart:on:')) { P.abandonMatch(pr); H.save(); H.sync(); }
    net.conn.send('leave');
    N().forget('kart');
    close();
  }
  window.AlazKartUI = { joinCode: (code) => { H.unlockAudio(); netJoin(code); }, get net() { return net; } };

  // Ekran dönünce ya da boyut değişince el yeniden dizilir
  addEventListener('resize', () => { if (G && !root.hidden) render(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
  // yalnız test: durumu dışarıdan kurmak için
  if (window.__fx) window.__fx.kart = { get G() { return G; }, render, open, loop, stop: stopTimers, showEnd, roundOver };
})();
