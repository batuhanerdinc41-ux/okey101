/* Telefon arayüzü */
(function () {
  'use strict';
  const E = window.Okey, Bot = window.OkeyBot, Room = window.OkeyRoom;
  const $ = (s) => document.querySelector(s);
  const OFFLINE = !!window.OFFLINE_ONLY || location.protocol === 'file:';
  const COLS = 16, SLOTS = 32;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };

  let conn = null, snap = null, pendingRender = false;
  let rack = Array(SLOTS).fill(null), rackKey = '', selected = null, fresh = null, wantSlot = null;
  let lastEvent = 0, lastTurn = '', turnEnds = 0, shownResult = '', drag = null, toastTimer = null, audio = null;
  const bubbles = {};

  /* ---------- bağlantılar ---------- */
  function onlineConn(code, token) {
    let es = null, closed = false;
    const open = () => {
      if (es) es.close();
      es = new EventSource(`events?code=${code}&token=${token}`);
      es.onmessage = (m) => update(JSON.parse(m.data));
      es.addEventListener('gone', () => { toast('Masa artık yok.'); goHome(); });
      es.onerror = () => { if (!closed) toast('Bağlantı koptu, yeniden bağlanılıyor…'); };
    };
    const wake = () => { if (!document.hidden && !closed) open(); };
    document.addEventListener('visibilitychange', wake);
    open();
    return {
      online: true,
      async send(cmd, data) {
        try {
          const r = await fetch('api/cmd', { method: 'POST', body: JSON.stringify({ code, token, cmd, ...data }) });
          const j = await r.json();
          if (j.gone) goHome();
          return j;
        } catch { return { ok: false, error: 'İnternet bağlantını kontrol et.' }; }
      },
      close() { closed = true; document.removeEventListener('visibilitychange', wake); es.close(); },
    };
  }

  function localConn(name, saved) {
    const room = new Room({
      code: '',
      options: saved ? saved.options : { turnTime: 0, rounds: 5, yardimli: homeMode() },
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
      room.join(name);
      room.start(0);
    }
    return self;
  }

  async function post(url, body) {
    try {
      const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) });
      return await r.json();
    } catch { return { error: 'Sunucuya ulaşılamadı. Biraz sonra tekrar dene.' }; }
  }

  async function send(cmd, data) {
    if (!conn) return;
    const res = await conn.send(cmd, data);
    if (res && res.ok === false && res.error) { toast(res.error); wantSlot = null; }
    return res;
  }
  const act = (action) => send('action', { action });

  /* ---------- ekranlar ---------- */
  function show(id) {
    for (const s of ['home', 'lobby', 'game']) $('#' + s).hidden = s !== id;
    const playing = id === 'game';
    document.body.classList.toggle('playing', playing);
    document.documentElement.classList.toggle('lock', playing);
    if (playing) window.scrollTo(0, 0);
    layout();
  }

  function goHome() {
    if (conn) conn.close();
    conn = null; snap = null; rackKey = ''; lastEvent = 0; shownResult = ''; selected = null; chatSeen = 0; chatLast = 0; chatPrimed = false; closeChat();
    store.del('okey.session');
    closeSheet();
    $('#resume').hidden = !store.get('okey.local');
    show('home');
  }

  function viewport() {
    const v = window.visualViewport;
    return v ? [Math.round(v.width), Math.round(v.height)] : [window.innerWidth, window.innerHeight];
  }

  // Oyun ekranı taşıyorsa taşları küçült (kaydırma gerekmesin)
  function fit() {
    const g = $('#game');
    if (!document.body.classList.contains('playing') || g.hidden) return;
    const root = document.documentElement.style;
    let tw = parseFloat(root.getPropertyValue('--rt')) || 36;
    for (let i = 0; i < 40 && tw > 18 && (g.scrollHeight > g.clientHeight + 1 || g.scrollWidth > g.clientWidth + 1); i++) {
      tw -= 1;
      root.setProperty('--tw', tw + 'px');
      root.setProperty('--rt', tw + 'px');
    }
  }

  function layout() {
    const [vw, vh] = viewport();
    const rot = document.body.classList.contains('playing') && vh > vw;
    const W = rot ? vh : vw, H = rot ? vw : vh;
    document.body.classList.toggle('rot', rot);
    const root = document.documentElement.style;
    root.setProperty('--W', W + 'px');
    root.setProperty('--H', H + 'px');
    // Çentik payları için kenarlardan yer bırak
    const notch = rot ? (vh > 700 ? 80 : 0) : (vw > 700 && vh < 500 ? 90 : 0);
    document.body.classList.toggle('compact', H < 430);
    const tw = Math.floor(Math.max(18, Math.min((W - notch - 2 * 66 - 40) / COLS, (H * 0.355) / 2 / 1.36, 56)));
    root.setProperty('--tw', tw + 'px');
    root.setProperty('--rt', tw + 'px');
    if (document.body.classList.contains('playing')) window.scrollTo(0, 0);
    fit();
  }

  /* ---------- yeni durum ---------- */
  function update(s) {
    snap = s;
    syncChat(s.chat || []);
    if (s.status === 'lobby') { renderLobby(); if ($('#lobby').hidden) show('lobby'); return; }
    if ($('#game').hidden) show('game');
    const g = s.game;
    const key = `${s.code}:${s.round}:${g.me}`;
    if (key !== rackKey) newRack(key);
    syncRack();
    turnEnds = s.timeLeft ? Date.now() + s.timeLeft : 0;

    for (const ev of s.events) {
      if (ev.n <= lastEvent) continue;
      if (ev.kind === 'react') {
        bubbles[ev.seat] = { text: ev.text, emoji: true, until: Date.now() + 2500 };
        setTimeout(() => snap && snap.game && renderPlayers(), 2600);
      } else if (ev.kind === 'penalty' || ev.kind === 'big') toast(ev.text);
      lastEvent = ev.n;
    }
    const turnKey = `${s.round}:${g.turnNo}`;
    if (turnKey !== lastTurn && g.turn === g.me && g.phase === 'playing') ping();
    lastTurn = turnKey;

    if (drag) pendingRender = true;
    else { try { renderGame(); } catch (err) { console.error('render', err); } }

    const rk = `${s.code}:${s.round}:${s.status}`;
    if (s.status === 'playing') { if (shownResult) { shownResult = ''; closeSheet(); } }
    else if (shownResult !== rk) { shownResult = rk; setTimeout(showResult, 600); }
  }

  /* ---------- ıstaka ---------- */
  function newRack(key) {
    rackKey = key;
    selected = fresh = wantSlot = null;
    const hand = snap.game.hand;
    const saved = store.get('okey.rack');
    if (saved && saved.key === key && saved.rack.some((x) => hand.includes(x))) { rack = saved.rack; return; }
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
  function tileHtml(id, cls = '', attrs = '', inner = '') {
    const okey = snap.game.okey, t = E.TILES[id], v = E.ident(id, okey);
    const extra = (E.isWild(id, okey) ? ' wild' : '') + (t.fake ? ' fake' : '');
    const label = t.fake ? '✿' : v.n;
    const name = t.fake ? 'Sahte okey' : `${E.COLORS[v.c]} ${v.n}${E.isWild(id, okey) ? ' (okey)' : ''}`;
    return `<span class="tile c${v.c}${extra} ${cls}" ${attrs} aria-label="${name}"><b>${label}</b><i></i>${inner}</span>`;
  }

  const relSeat = (k) => (snap.game.me + k) % 4; // 1: sağ (sıradaki), 2: karşı, 3: sol (önceki) — saat yönünün tersi

  const avatar = (name, seat) => {
    let h = 0; for (const c of String(name || '?')) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `<i class="av" style="--h:${(h + seat * 47) % 360}">${esc((String(name || '?').trim()[0] || '?').toUpperCase())}</i>`;
  };

  function renderPlayers() {
    const g = snap.game;
    for (const [sel, k] of [['#pLeft', 3], ['#pTop', 2], ['#pRight', 1]]) {
      const seat = relSeat(k), s = snap.seats[seat], p = g.players[seat];
      const b = bubbles[seat];
      const el = $(sel);
      el.classList.toggle('turn', g.turn === seat && g.phase === 'playing');
      el.classList.toggle('hasav', sel === '#pTop');
      el.dataset.seat = seat;
      const state = p.opened ? (p.opened === 'pairs' ? `${p.openValue} çift` : `açtı ${p.openValue}`) : 'açmadı';
      const team = snap.options.esli ? `<em class="${seat % 2 === g.me % 2 ? 'mate' : 'foe'}">${seat % 2 === g.me % 2 ? 'Eş' : 'Rakip'}</em>` : '';
      el.innerHTML = `${sel === '#pTop' ? avatar(s && s.name, seat) : ''}<b>${esc(s ? s.name : '—')}${s && !s.connected ? ' ⚠' : ''}</b>
        <small>${state} · ${snap.totals[seat]}p${p.penalty && g.phase === 'playing' ? ` <span style="color:#ff9d8a">+${p.penalty}</span>` : ''}</small>${team}
        <span class="minirack" aria-hidden="true"><i>ALAZ</i></span><span class="timer"><i></i></span>
        ${b && b.until > Date.now() ? `<span class="bubble${b.emoji ? ' emoji' : ''}">${esc(b.text)}</span>` : ''}`;
    }
  }

  function renderPile(sel, seat, hot, attrs = '') {
    const d = snap.game.discards[seat], el = $(sel);
    el.classList.toggle('hot', hot);
    el.innerHTML = d.top === null ? '' : tileHtml(d.top, '', attrs);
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
    $('#dMe').innerHTML = mine.top === null ? 'Buraya at' : tileHtml(mine.top);
    $('#dMe').classList.toggle('hot', canPlay && selected !== null);

    $('#deck').classList.toggle('hot', canDraw);
    $('#deck').dataset.n = g.deckCount;
    $('#deck').innerHTML = `<span class="tile back" ${canDraw ? 'data-drag="deck"' : ''}></span><span class="tag">${g.deckCount}</span>`;
    $('#indicator').innerHTML = `${tileHtml(g.indicator)}<span>gösterge</span>`;
    const mySeat = snap.seats[g.me];
    $('#roundInfo').classList.toggle('turn', myTurn);
    $('#roundInfo').innerHTML = `${avatar(mySeat && mySeat.name, g.me)}<b>${esc(mySeat ? mySeat.name : 'Sen')}</b>
      <small>${snap.totals[g.me]}p${me.penalty && g.phase === 'playing' ? ` <span style="color:#ff9d8a">+${me.penalty}</span>` : ''} · El ${snap.round}/${snap.options.rounds}${snap.code ? ` · #${snap.code}` : ''}</small>`;
    const o = snap.options;
    $('#badges').innerHTML = [
      [o.esli ? 'Eşli' : 'Tekli', ''],
      [o.yardimli ? 'Yardımlı' : 'Yardımsız', o.yardimli ? 'on' : ''],
      [o.katlamali ? 'Katlamalı' : 'Katlamasız', ''],
      [`${snap.round}/${o.rounds} el`, ''],
    ].map(([t, c]) => `<span class="${c}">${t}</span>`).join('');

    const last = [...snap.events].reverse().find((e) => e.kind !== 'react');
    const ticker = $('#ticker');
    ticker.classList.toggle('mine', myTurn);
    let hint = last ? last.text : '';
    if (myTurn) {
      if (g.stage === 'draw') hint = 'Sıra sende: yerden çek ya da yandan al';
      else if (g.taken !== null) hint = me.opened ? 'Yandan aldığın taşı kullan ya da geri bırak' : 'Bu taşla açmalısın, yoksa geri bırak';
      else hint = 'Sıra sende: aç, işle ya da taş at';
    }
    ticker.textContent = hint;

    const meldHtml = (m) => {
      const can = snap.options.yardimli && canPlay && me.opened && selected !== null && E.tryAdd(m, selected, g.okey);
      const tiles = m.tiles.map((x) =>
        E.isWild(x.id, g.okey) ? '<span class="tile back okeyback" aria-label="Okey (kapalı)"></span>' : tileHtml(x.id)).join('');
      return `<div class="meld ${m.type}${can ? ' can' : ''}" data-drop="meld" data-meld="${m.id}">${tiles}</div>`;
    };
    $('#melds').innerHTML = [['zL', 3], ['zM', 0], ['zT', 2], ['zR', 1]].map(([cls, k]) => {
      const seat = relSeat(k), list = g.melds.filter((m) => m.owner === seat);
      const name = k === 0 ? 'Senin perlerin' : esc(snap.seats[seat] ? snap.seats[seat].name : '');
      return `<div class="zone ${cls}${list.length ? '' : ' empty'}"><small>${name}</small><div class="zlist">${list.map(meldHtml).join('')}</div></div>`;
    }).join('');

    renderRack();

    $('footer').classList.toggle('mine', myTurn);
    const anyPairs = g.players.some((p) => p.opened === 'pairs');
    $('#openSeries').textContent = me.opened ? 'Per indir' : 'Seri aç';
    $('#openPairs').textContent = me.opened === 'pairs' ? 'Çift indir' : 'Çift aç';
    $('#openSeries').disabled = !canPlay || (me.opened === 'pairs');
    $('#openPairs').disabled = !canPlay || (me.opened === 'series' && !anyPairs);
    $('#returnBtn').hidden = !(canPlay && g.canReturn);
    $('#discardBtn').disabled = !canPlay || selected === null;
    const help = !!snap.options.yardimli;
    $('#autoAddBtn').hidden = !help;
    $('#sortSeries').hidden = !help;
    $('#sortPairs').hidden = !help;
    requestAnimationFrame(fit);
    $('#autoAddBtn').disabled = !(canPlay && me.opened && g.hand.some((id) => !E.isWild(id, g.okey) && g.melds.some((m) => E.tryAdd(m, id, g.okey))));
  }

  function renderRack() {
    const g = snap.game;
    const { sets, pairs, sum } = readRack();
    const marked = new Set([...sets, ...pairs].flat());
    const help = !!snap.options.yardimli;
    $('#rack').innerHTML = rack.map((id, i) => {
      if (id === null) return `<div class="slot" data-drop="slot" data-slot="${i}"></div>`;
      const cls = (id === selected ? 'sel ' : '') + (id === fresh || id === g.taken ? 'new ' : '') + (marked.has(id) ? 'inset' : '');
      const islek = help && !E.isWild(id, g.okey) && g.melds.some((m) => E.tryAdd(m, id, g.okey));
      return `<div class="slot" data-drop="slot" data-slot="${i}">${tileHtml(id, cls, `data-drag="rack" data-id="${id}" data-slot="${i}"${islek ? ' data-islek="1"' : ''}`, islek ? '<u class="islek"></u>' : '')}</div>`;
    }).join('');
    const me = g.players[g.me];
    $('#counts').innerHTML = me.opened
      ? `Elin açık<br>${me.opened === 'pairs' ? 'çift' : 'seri'}`
      : `<span class="${sum >= g.minSeries ? 'ok' : ''}">Per ${sum}/${g.minSeries}</span><br><span class="${pairs.length >= g.minPairs ? 'ok' : ''}">Çift ${pairs.length}/${g.minPairs}</span>`;
  }

  function tickTimer() {
    const on = snap && snap.game && turnEnds && snap.game.phase === 'playing';
    const frac = on ? Math.max(0, Math.min(1, (turnEnds - Date.now()) / (snap.options.turnTime * 1000))) : 0;
    const paint = (el, show) => {
      if (!el) return;
      el.classList.toggle('on', !!show);
      el.classList.toggle('low', frac < 0.25);
      el.firstElementChild.style.width = (show ? frac * 100 : 0) + '%';
    };
    document.querySelectorAll('.player').forEach((p) => paint(p.querySelector('.timer'), on && Number(p.dataset.seat) === snap.game.turn));
    paint($('#myTimer'), on && snap.game.turn === snap.game.me);
  }
  setInterval(tickTimer, 250);

  /* ---------- sürükle / dokun ---------- */
  const toStage = (x, y) => (document.body.classList.contains('rot') ? [y, window.innerWidth - x] : [x, y]);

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
    toast(`Seri dizildi: ${best.value} puan`);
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
    act(opened ? { type: 'lay', melds } : { type: 'open', kind: 'series', melds });
  };
  $('#openPairs').onclick = () => {
    const g = snap.game, { pairs } = readRack();
    const opened = g.players[g.me].opened;
    if (!pairs.length) return toast('Çiftleri aralarında boşluk bırakarak diz (ya da "Çift diz").');
    act(opened ? { type: 'lay', melds: pairs } : { type: 'open', kind: 'pairs', melds: pairs });
  };

  /* ---------- pencereler ---------- */
  function sheet(html, buttons) {
    $('#sheet').innerHTML = html + '<div class="buttons"></div>';
    for (const [text, cls, fn] of buttons) {
      const b = document.createElement('button');
      b.className = 'btn ' + cls;
      b.textContent = text;
      b.onclick = () => { closeSheet(); if (fn) fn(); };
      $('#sheet .buttons').appendChild(b);
    }
    $('#overlay').hidden = false;
  }
  const closeSheet = () => ($('#overlay').hidden = true);
  const confirmSheet = (text, yes, fn) => sheet(`<p>${esc(text)}</p>`, [['Vazgeç', '', null], [yes, 'red', fn]]);

  function toast(text) {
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
    const name = (i) => esc(snap.seats[i] ? snap.seats[i].name : '—');
    const rows = r.rows.map((row) => `<tr><td>${name(row.seat)}<div class="hand">${row.hand.map((id) => tileHtml(id)).join('')}</div></td>
      <td>${row.label}</td><td>${row.base}</td><td>${row.extra || ''}</td><td><b>${snap.totals[row.seat]}</b></td></tr>`).join('');
    const best = Math.min(...snap.totals);
    const winners = snap.totals.map((t, i) => (t === best ? name(i) : null)).filter(Boolean);
    const title = done
      ? (snap.options.esli ? teamTitle(name) : `Maçın galibi: ${winners.join(', ')}`)
      : r.winner === null ? 'Yerde taş bitti' : `${name(r.winner)} bitirdi!`;
    const host = snap.me === snap.host;
    const buttons = [['Masayı gör', '', () => toast('Sonuçlar ☰ menüsünde')]];
    if (done) {
      if (host) buttons.push(['Yeni maç', 'gold', () => send('start')]);
      buttons.push(['Ana menü', '', leave]);
    } else if (host) buttons.push(['Sonraki el', 'gold', () => send('next')]);
    sheet(`<h2>${title}</h2>${r.notes.length ? `<p class="note">${r.notes.join(' · ')} (×${r.mult})</p>` : ''}
      <table><tr><th>Oyuncu</th><th></th><th>El</th><th>Ceza</th><th>Toplam</th></tr>${rows}</table>
      <p class="note">En az puan kazanır.${!done && !host ? ' Masa sahibi sonraki eli başlatacak.' : ''}</p>`, buttons);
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
  </ul>`;

  function leave() {
    send('leave');
    goHome();
  }

  $('#menuBtn').onclick = () => {
    const buttons = [['Kapat', 'gold', null], ['Kurallar', '', () => sheet(RULES, [['Kapat', 'gold', null]])]];
    if (snap.status !== 'playing') buttons.push(['Sonuçlar', '', showResult]);
    if (conn && !conn.online) buttons.push(['Ara ver', '', () => { conn.close(); conn = null; rackKey = ''; lastEvent = 0; shownResult = ''; $('#resume').hidden = false; show('home'); }]);
    buttons.push(['Masadan kalk', 'red', () => confirmSheet(conn && conn.online ? 'Masadan kalkarsan yerine bot oynar.' : 'Bu oyun silinecek.', 'Kalk', leave)]);
    sheet(`<h2>101 Okey</h2>${snap.code ? `<p class="note">Masa kodu: <b>${snap.code}</b></p>` : ''}`, buttons);
  };
  function showScores() {
    const n = (i) => esc(snap.seats[i] ? snap.seats[i].name : '—');
    const me = snap.game ? snap.game.me : snap.me;
    const head = [0, 1, 2, 3].map((i) => `<th${i === me ? ' class="me"' : ''}>${n(i)}</th>`).join('');
    const rows = snap.history.map((r, k) => `<tr><td>${k + 1}. el</td>${r.map((v, i) => `<td${i === me ? ' class="me"' : ''}>${v}</td>`).join('')}</tr>`).join('')
      || '<tr><td colspan="5" class="note">Henüz biten el yok</td></tr>';
    const live = snap.game && snap.game.phase === 'playing'
      ? `<tr class="live"><td>${snap.round}. el (sürüyor)</td>${snap.game.players.map((p, i) => `<td${i === me ? ' class="me"' : ''}>${p.penalty ? '+' + p.penalty : '–'}</td>`).join('')}</tr>` : '';
    const best = Math.min(...snap.totals);
    const tot = snap.totals.map((t, i) => `<td class="${i === me ? 'me ' : ''}${t === best ? 'lead' : ''}">${t}</td>`).join('');
    const teams = snap.options.esli
      ? `<p class="note">Takım A (${n(0)} &amp; ${n(2)}): <b>${snap.totals[0] + snap.totals[2]}</b> · Takım B (${n(1)} &amp; ${n(3)}): <b>${snap.totals[1] + snap.totals[3]}</b></p>` : '';
    sheet(`<h2>Skor tablosu</h2><div class="scroll"><table class="scores"><tr><th></th>${head}</tr>${rows}${live}<tr class="total"><td>Toplam</td>${tot}</tr></table></div>${teams}
      <p class="note">${snap.round}/${snap.options.rounds}. el · ${snap.options.yardimli ? 'Yardımlı' : 'Yardımsız'} mod · en az puan kazanır</p>`, [['Kapat', 'gold', null]]);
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
      bubbles[m.seat] = { text: m.text.length > 40 ? m.text.slice(0, 38) + '…' : m.text, until: Date.now() + 4000 };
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
    const shown = list.filter((m) => (m.ch || 'all') === chatCh);
    const log = $('#chatLog');
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.innerHTML = shown.length
      ? shown.map((m) => `<div class="msg${m.seat === snap.me ? ' me' : ''}${m.ch === 'team' ? ' team' : ''}"><small>${m.ch === 'team' ? 'Takım · ' : ''}${esc(m.name)}</small>${esc(m.text)}</div>`).join('')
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

  /* ---------- lobi ---------- */
  function renderLobby() {
    const host = snap.me === snap.host;
    $('#lobbyCode').textContent = snap.code;
    const o = snap.options;
    $('#seats').innerHTML = '<div class="felt">Masa</div>' + snap.seats.map((s, i) => {
      const team = o.esli ? `<small class="team">${i % 2 ? 'B' : 'A'} takımı</small>` : '';
      const cls = `seat s${i}${i === snap.me ? ' me' : ''}${s ? '' : ' free'}${o.esli ? (i % 2 ? ' team-b' : ' team-a') : ''}`;
      if (!s) return `<button type="button" class="${cls}" data-sit="${i}"><b>Buraya otur</b><small>${i + 1}. koltuk<span class="port-only"> · boşsa bot</span></small>${team}</button>`;
      const st = i === snap.me ? 'sen' : i === snap.host ? 'masa sahibi' : s.connected ? 'hazır' : 'koptu';
      return `<div class="${cls}"><b>${esc(s.name)}</b><small>${i + 1}. koltuk · ${st}</small>${team}</div>`;
    }).join('');
    $('#oRounds').value = o.rounds; $('#oTime').value = o.turnTime;
    $('#oKat').checked = o.katlamali; $('#oEs').checked = o.esli; $('#oMode').value = o.yardimli ? '1' : '0';
    $('#opts').disabled = !host;
    $('#startBtn').hidden = !host;
    $('#lobbyNote').textContent = host ? 'Boş koltuklara bot oturur. Arkadaşların sonradan gelirse botun yerine geçer.' : 'Masa sahibinin başlatması bekleniyor…';
  }
  $('#opts').onchange = () => send('options', { options: { rounds: Number($('#oRounds').value), turnTime: Number($('#oTime').value), katlamali: $('#oKat').checked, esli: $('#oEs').checked, yardimli: $('#oMode').value === '1' } });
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
    const url = `${location.origin}${location.pathname}?oda=${snap.code}`;
    try {
      if (navigator.share) return await navigator.share({ title: '101 Okey', text: `101 Okey masama gel! Kod: ${snap.code}`, url });
      await navigator.clipboard.writeText(url);
      toast('Bağlantı kopyalandı');
    } catch (e) {
      if (e.name === 'AbortError') return;
      $('#shareUrl').hidden = false;
      $('#shareUrl').value = url;
      $('#shareUrl').select();
    }
  };

  /* ---------- ana ekran ---------- */
  const homeMode = () => {
    const el = document.querySelector('input[name=homeMode]:checked');
    const v = !el || el.value === '1';
    store.set('okey.mode', v ? 1 : 0);
    return v;
  };
  if (store.get('okey.mode') === 0) document.querySelector('input[name=homeMode][value="0"]').checked = true;
  const myName = () => {
    const n = $('#name').value.trim() || 'Oyuncu';
    store.set('okey.name', n);
    return n;
  };
  function connect(code, token) {
    store.set('okey.session', { code, token });
    conn = onlineConn(code, token);
  }
  $('#create').onclick = async () => {
    $('#create').disabled = true;
    const r = await post('api/create', { name: myName(), options: { yardimli: homeMode() } });
    $('#create').disabled = false;
    if (r.error) return toast(r.error);
    connect(r.code, r.token);
  };
  $('#joinForm').onsubmit = async (e) => {
    e.preventDefault();
    const code = $('#code').value.replace(/\D/g, '');
    if (code.length !== 5) return toast('Masa kodu 5 haneli.');
    const r = await post('api/join', { code, name: myName() });
    if (r.error) return toast(r.error);
    connect(r.code, r.token);
  };
  $('#practice').onclick = () => {
    const start = () => { store.del('okey.local'); store.del('okey.rack'); localConn(myName()); };
    if (store.get('okey.local')) confirmSheet('Yarım kalan oyun silinip yenisi başlasın mı?', 'Yeni oyun', start);
    else start();
  };
  $('#resume').onclick = () => {
    const saved = store.get('okey.local');
    if (saved) localConn(myName(), saved);
  };
  for (const b of document.querySelectorAll('[data-rules]')) b.onclick = () => sheet(RULES, [['Kapat', 'gold', null]]);

  /* ---------- ses ve titreşim ---------- */
  function unlockAudio() {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
  }
  function ping() {
    if (navigator.vibrate) try { navigator.vibrate(60); } catch {}
    if (!audio) return;
    const o = audio.createOscillator(), v = audio.createGain();
    o.frequency.value = 660;
    v.gain.setValueAtTime(0.08, audio.currentTime);
    v.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.25);
    o.connect(v).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.25);
  }

  /* ---------- açılış ---------- */
  window.addEventListener('resize', layout);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));
  $('#name').value = store.get('okey.name') || '';
  $('#online').hidden = OFFLINE;
  $('#offlineNote').hidden = !OFFLINE;
  $('#resume').hidden = !store.get('okey.local');
  const ios = /iphone|ipad/i.test(navigator.userAgent);
  $('#a2hs').hidden = OFFLINE || !ios || navigator.standalone;
  layout();
  if (!OFFLINE) {
    const invite = new URLSearchParams(location.search).get('oda');
    const session = store.get('okey.session');
    if (invite) $('#code').value = invite;
    if (session && (!invite || invite === session.code)) conn = onlineConn(session.code, session.token);
  }
})();
