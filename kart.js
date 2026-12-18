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
  let busy = 0, botTimer = 0, tickTimer = 0, turnEnds = 0, fxEv = null, pickFor = null, lastSeq = -1, ended = false;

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
      + `<i class="kc-c tl">${f.corner}</i><span class="kc-mid">${f.center}</span><i class="kc-c br">${f.corner}</i></div>`;
  }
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
    if (pr && pr.activeMatch && String(pr.activeMatch.key || '').startsWith('kart:') && (!s || s.key !== pr.activeMatch.key)) { P.abandonMatch(pr); H.save(); }
    if (s && s.stake && !(pr && pr.activeMatch && pr.activeMatch.key === s.key)) store.del(SAVE);
    paintMenuCard();
  })();

  function open() {
    if (!H.prof) return;
    const s = store.get(SAVE);
    if (s && s.st && s.st.winner !== undefined) { G = s; root.hidden = false; showTable(); return; }
    root.hidden = false;
    showSetup();
  }
  function close() {
    stopTimers();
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
        <button type="button" class="btn gold kgo" id="kGo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>Masaya otur</button>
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
      <div class="kt-felt" aria-hidden="true"><i class="ring"></i></div>
      <div class="kt-bar">
        <button type="button" class="chip kt-leave" aria-label="Masadan kalk"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/></svg></button>
        <span class="kt-name">Dört Renk</span>
        <span class="kt-round" id="ktRound"></span>
        <span class="kt-stake" id="ktStake"></span>
        <button type="button" class="chip kt-score" aria-label="Skor tablosu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4.2M16 6h3a3 3 0 0 1-3 4.2M12 13v4M10 17h4M8.5 20h7"/></svg></button>
      </div>
      ${[1, 2, 3].map((r) => `<div class="kt-p p-${POS[r]}" id="ktP${r}"></div>`).join('')}
      <div class="kt-center">
        <div class="kt-dir" id="ktDir" aria-hidden="true"><svg viewBox="0 0 100 100"><path d="M50 6a44 44 0 0 1 44 44"/><path d="M88 41l6 9 6-9"/><path d="M50 94A44 44 0 0 1 6 50"/><path d="M12 59l-6-9-6 9"/></svg></div>
        <button type="button" class="kt-deck" id="ktDeck" aria-label="Kart çek">${backHtml('d3')}${backHtml('d2')}${backHtml('d1')}<span class="kt-dcount" id="ktDcount"></span></button>
        <div class="kt-pile" id="ktPile"></div>
        <div class="kt-color" id="ktColor"></div>
      </div>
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
    $('.kt-leave', root).onclick = leaveAsk;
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
  function seatHtml(seat) {
    const st = G.st, n = st.hands[seat].length, r = relOf(seat);
    const turn = st.turn === seat && st.winner < 0;
    const shown = Math.min(n, 9);
    const backs = Array.from({ length: shown }, (_, i) => `<i style="--i:${i - (shown - 1) / 2}"></i>`).join('');
    return `<div class="ktp-who ${turn ? 'turn' : ''}">${H.avatar(G.names[seat], seat, H.namePic(G.names[seat]))}<span><b>${esc(G.names[seat])}</b><small>${fmt(G.totals[seat])} puan</small></span></div>`
      + `<div class="ktp-fan ${POS[r]}">${backs}<em class="${n === 1 ? 'one' : ''}">${n}</em></div>`
      + (st.called[seat] && n <= 2 ? '<span class="ktp-alaz">ALAZ!</span>' : '');
  }

  function render() {
    if (!G || root.hidden) return;
    const st = G.st, me = 0, myTurn = st.turn === me && st.winner < 0 && G.phase === 'play';
    $('#ktRound').textContent = `El ${G.round}/${G.rounds}`;
    $('#ktStake').innerHTML = G.stake ? `<span class="coin" aria-hidden="true"></span>${fmt(G.stake)}` : 'Serbest';
    for (const s of [1, 2, 3]) {
      const el = $('#ktP' + s);
      el.innerHTML = seatHtml(s);
      el.classList.toggle('turn', st.turn === s && st.winner < 0);
    }
    // orta: yön, deste, yerdeki kart, renk
    const t = root.querySelector('.kt');
    t.style.setProperty('--cur', RGB[st.color] || '227,178,90');
    t.classList.toggle('rev', st.dir < 0);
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
    $('#ktMe').innerHTML = `<div class="ktp-who ${myTurn ? 'turn' : ''}">${H.avatar(G.names[0], 0, H.myPic())}<span><b>${esc(G.names[0])}</b><small>${fmt(G.totals[0])} puan</small></span></div>`
      + `<div class="kt-timer" id="ktTimer" ${myTurn ? '' : 'hidden'}><i></i><b id="ktSec"></b></div>`;
    $('#ktDeck').disabled = !myTurn || st.drawn !== null;
    $('#ktDeck').classList.toggle('hint', myTurn && st.drawn === null && !can.size);
    $('#ktPass').hidden = !(myTurn && st.drawn !== null);
    const callable = st.winner < 0 && n === 2 && !st.called[me] && G.phase === 'play';
    $('#ktAlaz').disabled = !callable;
    $('#ktAlaz').classList.toggle('ready', callable && myTurn && can.size > 0);
    $('#ktAlaz').classList.toggle('said', !!st.called[me] && n <= 2);
    if (ev) { lastSeq = st.seq; }
    if (st.last && st.last.t === 'play' && st.last.skipped >= 0 && fxEv !== st.seq) { fxEv = st.seq; bump(st.last); }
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
    const tm = $('#ktTimer');
    if (tm) { tm.style.setProperty('--p', (left / (TURN_SEC * 1000)).toFixed(3)); $('#ktSec').textContent = sec; tm.classList.toggle('low', sec <= 8); }
    if (sec <= 5 && sec > 0 && tick.last !== sec) { tick.last = sec; H.tone(sec <= 3 ? 1180 : 880, 0, 0.06, 0.04, 'square'); }
    if (left > 0) return;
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
    else if (c.v === 'don') ticker('Yön değişti!');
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
    if (!st || !K.pass(st, 0)) return;
    stopTimers();
    persist();
    render();
    loop(700);
  }
  function myCall() {
    const st = G && G.st;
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
    const rows = order.map((s, i) => `<tr class="${s === 0 ? 'me' : ''}"><td>${i + 1}</td><td>${H.avatar(G.names[s], s, s === 0 ? H.myPic() : H.namePic(G.names[s]))}${esc(G.names[s])}</td><td>${s === w ? '<span class="kwin">Bitirdi</span>' : '+' + last[s]}</td><td><b>${fmt(G.totals[s])}</b></td></tr>`).join('');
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
      <div class="kend-btns">${matchEnd ? '<button type="button" class="btn" data-a="home">Menüye dön</button><button type="button" class="btn gold" data-a="again">Yeni maç</button>' : '<button type="button" class="btn gold" data-a="next">Sonraki el</button>'}</div>
    </div>`;
    el.hidden = false;
    el.onclick = (e) => {
      const b = e.target.closest('button[data-a]');
      if (!b) return;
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

  function leaveAsk() {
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

  // Ekran dönünce ya da boyut değişince el yeniden dizilir
  addEventListener('resize', () => { if (G && !root.hidden) render(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
  // yalnız test: durumu dışarıdan kurmak için
  if (window.__fx) window.__fx.kart = { get G() { return G; }, render, open, loop, stop: stopTimers, showEnd, roundOver };
})();
