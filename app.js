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

  let conn = null, snap = null;
  let rack = Array(SLOTS).fill(null), rackKey = '', selected = null, fresh = null, wantSlot = null;
  let lastEvent = 0, lastTurn = '', turnEnds = 0, drag = null, toastTimer = null, audio = null;
  let shownResult = '';
  const bubbles = {};

  function clearDrag() {
    if (!drag) return;
    if (drag.ghost && drag.ghost.parentNode) drag.ghost.remove();
    if (drag.el) drag.el.classList.remove('dragging');
    document.querySelectorAll('.tile.dragging, .ghost').forEach((n) => {
      if (n.classList.contains('ghost')) n.remove();
      else n.classList.remove('dragging');
    });
    drag = null;
  }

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
      options: saved ? saved.options : { turnTime: 0, rounds: 5, esli: false, yardimsiz: false },
      autoNext: 0,
      onChange: (r) => {
        const s = r.snapshot(0);
        if (r.game)
          store.set('okey.local', {
            options: r.options, game: r.game, round: r.round, totals: r.totals, history: r.history,
            messages: r.messages, seats: r.seats, host: r.host, firstStarter: r.firstStarter,
          });
        setTimeout(() => { if (conn === self) update(JSON.parse(JSON.stringify(s))); });
      },
    });
    const self = {
      online: false,
      async send(cmd, data) {
        if (cmd === 'action') return room.act(0, data.action);
        if (cmd === 'chat') return room.chat(0, data.text, data.channel);
        if (cmd === 'next') return room.next(0);
        if (cmd === 'start') return room.start(0);
        if (cmd === 'react') { room.react(0, data.emoji); return { ok: true }; }
        if (cmd === 'leave') { room.destroy(); store.del('okey.local'); }
        return { ok: true };
      },
      close() { room.destroy(); },
    };
    conn = self;
    if (saved) {
      Object.assign(room, saved);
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

  function show(id) {
    for (const s of ['home', 'lobby', 'game']) $('#' + s).hidden = s !== id;
    const playing = id === 'game';
    document.body.classList.toggle('playing', playing);
    if (playing) window.scrollTo(0, 0);
    layout();
  }

  function goHome() {
    clearDrag();
    if (conn) conn.close();
    conn = null; snap = null; rackKey = ''; lastEvent = 0; shownResult = ''; selected = null;
    store.del('okey.session');
    closeSheet();
    $('#resume').hidden = !store.get('okey.local');
    show('home');
  }

  function layout() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const rot = document.body.classList.contains('playing') && vh > vw;
    const W = rot ? vh : vw, H = rot ? vw : vh;
    document.body.classList.toggle('rot', rot);
    const root = document.documentElement.style;
    root.setProperty('--W', W + 'px');
    root.setProperty('--H', H + 'px');
    const notch = rot ? (vh > 700 ? 80 : 0) : (vw > 700 && vh < 500 ? 90 : 0);
    const tw = Math.max(22, Math.min((W - notch - 2 * 66 - 40) / COLS, (H * 0.34) / 2 / 1.36, 56));
    root.setProperty('--tw', tw.toFixed(1) + 'px');
  }

  function update(s) {
    snap = s;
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
        bubbles[ev.seat] = { text: ev.text, until: Date.now() + 2500 };
        setTimeout(() => snap && snap.game && renderPlayers(), 2600);
      } else if (ev.kind === 'penalty' || ev.kind === 'big') toast(ev.text);
      lastEvent = ev.n;
    }
    const turnKey = `${s.round}:${g.turnNo}`;
    if (turnKey !== lastTurn && g.turn === g.me && g.phase === 'playing') ping();
    lastTurn = turnKey;

    renderGame();

    const rk = `${s.code}:${s.round}:${s.status}`;
    if (s.status === 'playing') { if (shownResult) { shownResult = ''; closeSheet(); } }
    else if (shownResult !== rk) { shownResult = rk; setTimeout(showResult, 600); }
  }

  function newRack(key) {
    rackKey = key;
    selected = fresh = wantSlot = null;
    const hand = snap.game.hand;
    const saved = store.get('okey.rack');
    if (saved && saved.key === key && Array.isArray(saved.rack) && saved.rack.some((x) => hand.includes(x))) {
      rack = saved.rack.slice(0, SLOTS);
      while (rack.length < SLOTS) rack.push(null);
      return;
    }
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
      if (rack.includes(id)) continue;
      let i = rack.findIndex((x, k) => x === null && k >= p);
      if (i < 0) i = rack.findIndex((x) => x === null);
      if (i >= 0) { rack[i] = id; p = i + 1; }
    }
    saveRack();
  }
  const saveRack = () => store.set('okey.rack', { key: rackKey, rack });

  function syncRack() {
    const hand = snap.game.hand;
    let vacated = null;
    const seen = new Set();
    rack = rack.map((id, i) => {
      if (id === null || !hand.includes(id) || seen.has(id)) {
        if (id !== null && !hand.includes(id)) vacated = i;
        return null;
      }
      seen.add(id);
      return id;
    });
    const added = hand.filter((id) => !rack.includes(id));
    for (const id of added) {
      let i = wantSlot !== null && rack[wantSlot] === null ? wantSlot : null;
      if (i === null && added.length === 1 && vacated !== null && snap.game.stage === 'play' && hand.length < 22) i = vacated;
      if (i === null) i = rack.findIndex((x) => x === null);
      if (i < 0) i = rack.lastIndexOf(null);
      if (i >= 0) rack[i] = id;
      wantSlot = null;
      if (added.length === 1) fresh = id;
    }
    if (selected !== null && !hand.includes(selected)) selected = null;
    saveRack();
  }

  function moveTile(from, to) {
    if (from < 0 || to < 0 || from >= SLOTS || to >= SLOTS || from === to) return;
    const id = rack[from];
    if (id === null) return;
    const sameRow = Math.floor(from / COLS) === Math.floor(to / COLS);
    const min = Math.min(from, to), max = Math.max(from, to);
    const between = rack.slice(min, max + 1);
    if (rack[to] === null) {
      rack[from] = null;
      rack[to] = id;
    } else if (sameRow && between.every((x) => x !== null)) {
      rack[from] = null;
      const rowStart = Math.floor(to / COLS) * COLS;
      const rowEnd = rowStart + COLS;
      const rowSlice = rack.slice(rowStart, rowEnd).filter((x) => x !== null);
      const targetIdx = Math.min(to - rowStart, rowSlice.length);
      rowSlice.splice(targetIdx, 0, id);
      for (let c = 0; c < COLS; c++) rack[rowStart + c] = rowSlice[c] !== undefined ? rowSlice[c] : null;
    } else {
      const start = Math.floor(to / COLS) * COLS, end = start + COLS;
      rack[from] = null;
      let free = -1;
      for (let i = to; i < end; i++) if (rack[i] === null) { free = i; break; }
      if (free < 0) for (let i = to; i >= start; i--) if (rack[i] === null) { free = i; break; }
      if (free < 0) {
        const anyEmpty = rack.findIndex((x) => x === null);
        if (anyEmpty >= 0) rack[anyEmpty] = id;
        else { rack[from] = rack[to]; rack[to] = id; }
      } else {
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

  function face(n, c, cls = '') {
    return `<span class="tile ${c === null ? 'cx' : 'c' + c} ${cls}"><b>${n}</b><i></i></span>`;
  }
  function tileHtml(id, cls = '', attrs = '') {
    const okey = snap.game.okey, t = E.TILES[id], v = E.ident(id, okey);
    const extra = (E.isWild(id, okey) ? ' wild' : '') + (t.fake ? ' fake' : '');
    const label = t.fake ? '✿' : v.n;
    const name = t.fake ? 'Sahte okey' : `${E.COLORS[v.c]} ${v.n}${E.isWild(id, okey) ? ' (okey)' : ''}`;
    return `<span class="tile c${v.c}${extra} ${cls}" ${attrs} aria-label="${name}"><b>${label}</b><i></i></span>`;
  }

  const relSeat = (k) => (snap.game.me + k) % 4;

  function oppRackHtml(inverted = false) {
    const cls = inverted ? 'opp-rack inverted' : 'opp-rack';
    const miniTiles = Array.from({ length: 7 }, () => '<span class="mini-t"></span>').join('');
    return `<div class="${cls}" aria-hidden="true"><div class="mini-row">${miniTiles}</div><span class="alaz-back">ALAZ</span></div>`;
  }

  function renderPlayers() {
    const g = snap.game;
    for (const [sel, k] of [['#pRight', 1], ['#pTop', 2], ['#pLeft', 3]]) {
      const seat = relSeat(k), s = snap.seats[seat], p = g.players[seat];
      const b = bubbles[seat];
      const el = $(sel);
      if (!el) continue;
      let wrap = el.parentElement;
      if (!wrap || !wrap.classList.contains('player-wrap')) {
        wrap = document.createElement('div');
        wrap.className = 'player-wrap';
        el.parentNode.insertBefore(wrap, el);
        wrap.appendChild(el);
      }
      el.classList.toggle('turn', g.turn === seat && g.phase === 'playing');
      el.dataset.seat = seat;
      const state = p.opened ? (p.opened === 'pairs' ? `${p.openValue} çift` : `açtı ${p.openValue}`) : 'açmadı';
      const teamTag = snap.options.esli ? ` · T${(seat % 2) + 1}` : '';
      el.innerHTML = `<b>${esc(s ? s.name : '—')}${s && !s.connected ? ' ⚠' : ''}</b>
        <small>${state}${teamTag}</small><br><small>${snap.totals[seat]}p${p.penalty && g.phase === 'playing' ? ` <span style="color:#ff9d8a">+${p.penalty}</span>` : ''}</small>
        ${b && b.until > Date.now() ? `<span class="bubble">${b.text}</span>` : ''}`;

      if (!wrap.querySelector('.opp-rack')) {
        wrap.insertAdjacentHTML('beforeend', oppRackHtml(k !== 2));
      }
      if (!wrap.querySelector('.time-gauge')) {
        const gauge = document.createElement('div');
        gauge.className = 'time-gauge';
        gauge.innerHTML = '<i></i>';
        wrap.appendChild(gauge);
      }
    }
  }

  function renderPile(sel, seat, hot, attrs = '') {
    const d = snap.game.discards[seat], el = $(sel);
    if (!el) return;
    el.classList.toggle('hot', hot);
    el.innerHTML = d.top === null ? '' : tileHtml(d.top, '', attrs);
  }

  function renderMeldsByOwner(g, canPlay, openedMe) {
    const order = [g.me, relSeat(1), relSeat(2), relSeat(3)];
    const chunks = [];
    for (const seat of order) {
      const ownerMelds = g.melds.filter((m) => m.owner === seat);
      if (!ownerMelds.length) continue;
      const s = snap.seats[seat];
      const label = seat === g.me ? 'Önüm' : esc(s ? s.name : `Oyuncu ${seat + 1}`);
      const listHtml = ownerMelds.map((m) => {
        const can = canPlay && openedMe && selected !== null && E.tryAdd(m, selected, g.okey);
        const tiles = m.tiles.map((x) =>
          E.isWild(x.id, g.okey) ? face(x.as.n, x.as.c, 'wild') : tileHtml(x.id)).join('');
        return `<div class="meld ${m.type}${can ? ' can' : ''}" data-drop="meld" data-meld="${m.id}">${tiles}</div>`;
      }).join('');
      chunks.push(`<div class="owner-melds" data-owner="${seat}"><div class="owner-melds-label">${label}</div><div class="owner-melds-list">${listHtml}</div></div>`);
    }
    return chunks.join('');
  }

  function renderChat() {
    const feed = $('#chatFeed');
    const selCh = $('#chatChannel');
    if (!feed) return;
    if (selCh) {
      const teamOpt = selCh.querySelector('option[value="team"]');
      if (teamOpt) {
        teamOpt.hidden = !snap.options.esli;
        if (!snap.options.esli && selCh.value === 'team') selCh.value = 'all';
      }
    }
    const items = [];
    for (const ev of snap.events.slice(-6)) {
      if (ev.kind === 'react') continue;
      items.push({ t: ev.n * 10, cls: 'chat-line auto', html: `<span>${esc(ev.text)}</span>` });
    }
    for (const m of (snap.messages || []).slice(-10)) {
      const tag = m.channel === 'team' ? ' [Takım]' : '';
      items.push({
        t: m.ts || 0,
        cls: `chat-line ${m.channel === 'team' ? 'team' : ''}`,
        html: `<b>${esc(m.name)}${tag}:</b> <span>${esc(m.text)}</span>`,
      });
    }
    items.sort((a, b) => a.t - b.t);
    feed.innerHTML = items.slice(-8).map((x) => `<div class="${x.cls}">${x.html}</div>`).join('');
    feed.scrollTop = feed.scrollHeight;
  }

  function renderGame() {
    const g = snap.game;
    const myTurn = g.turn === g.me && g.phase === 'playing';
    const me = g.players[g.me];
    const canDraw = myTurn && g.stage === 'draw';
    const canPlay = myTurn && g.stage === 'play';

    renderPlayers();
    renderPile('#dLeft', relSeat(3), canDraw && g.discards[relSeat(3)].top !== null, canDraw ? 'data-drag="take"' : '');
    renderPile('#dTop', relSeat(2), false);
    renderPile('#dRight', relSeat(1), false);
    const mine = g.discards[g.me];
    $('#dMe').innerHTML = mine.top === null ? 'Buraya at' : tileHtml(mine.top);
    $('#dMe').classList.toggle('hot', canPlay && selected !== null);

    $('#deck').classList.toggle('hot', canDraw);
    $('#deck').innerHTML = `<span class="tile back" ${canDraw ? 'data-drag="deck"' : ''}></span><span class="tag">${g.deckCount}</span>`;
    $('#indicator').innerHTML = `<div class="okey-frosted">${tileHtml(g.indicator)}</div><span>gösterge</span>`;
    $('#roundInfo').innerHTML = `El ${snap.round}/${snap.options.rounds}<br>Sen: ${snap.totals[g.me]}${me.penalty && g.phase === 'playing' ? ` <span style="color:#ff9d8a">+${me.penalty}</span>` : ''}${snap.code ? ` · #${snap.code}` : ''}`;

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

    $('#melds').innerHTML = renderMeldsByOwner(g, canPlay, !!me.opened);

    renderRack();
    renderChat();

    $('footer').classList.toggle('mine', myTurn);
    const anyPairs = g.players.some((p) => p.opened === 'pairs');
    const assisted = !snap.options.yardimsiz;
    $('#sortSeries').hidden = !assisted;
    $('#sortPairs').hidden = !assisted;
    $('#openSeries').textContent = me.opened ? 'Per indir' : 'Seri aç';
    $('#openPairs').textContent = me.opened === 'pairs' ? 'Çift indir' : 'Çift aç';
    $('#openSeries').disabled = !canPlay || (me.opened === 'pairs');
    $('#openPairs').disabled = !canPlay || (me.opened === 'series' && !anyPairs);
    $('#returnBtn').hidden = !(canPlay && g.canReturn);
    $('#discardBtn').disabled = !canPlay || selected === null;
  }

  function renderRack() {
    const g = snap.game;
    const assisted = !snap.options.yardimsiz;
    const { sets, pairs, sum } = assisted ? readRack() : { sets: [], pairs: [], sum: 0 };
    const marked = assisted ? new Set([...sets, ...pairs].flat()) : new Set();
    const draggingId = drag && drag.kind === 'rack' ? drag.id : null;
    $('#rack').innerHTML = rack.map((id, i) => {
      if (id === null) return `<div class="slot" data-drop="slot" data-slot="${i}"></div>`;
      const cls =
        (id === selected ? 'sel ' : '') +
        (id === fresh || id === g.taken ? 'new ' : '') +
        (marked.has(id) ? 'inset ' : '') +
        (id === draggingId ? 'dragging ' : '');
      return `<div class="slot" data-drop="slot" data-slot="${i}">${tileHtml(id, cls.trim(), `data-drag="rack" data-id="${id}" data-slot="${i}"`)}</div>`;
    }).join('');
    const me = g.players[g.me];
    $('#counts').innerHTML = me.opened
      ? `Açık el`
      : assisted
        ? `<span class="${sum >= g.minSeries ? 'ok' : ''}">Per ${sum}/${g.minSeries}</span><br><span class="${pairs.length >= g.minPairs ? 'ok' : ''}">Çift ${pairs.length}/${g.minPairs}</span>`
        : `Yardımsız`;
  }

  setInterval(() => {
    document.querySelectorAll('#timeLeft').forEach((b) => b.remove());
    document.querySelectorAll('.time-gauge > i').forEach((bar) => { bar.style.width = '0%'; });
    if (!snap || !snap.game || !turnEnds || snap.game.phase !== 'playing') return;
    const totalMs = (snap.options.turnTime || 60) * 1000;
    const remMs = Math.max(0, turnEnds - Date.now());
    const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
    if (snap.game.turn === snap.game.me) {
      const t = $('#roundInfo').appendChild(Object.assign(document.createElement('div'), { id: 'timeLeft' }));
      t.textContent = `Süre: ${Math.max(0, Math.ceil(remMs / 1000))}`;
    }
    const gaugeBar = document.querySelector(`.player[data-seat="${snap.game.turn}"]`)?.parentElement?.querySelector('.time-gauge > i');
    if (gaugeBar) gaugeBar.style.width = pct.toFixed(1) + '%';
  }, 350);

  const toStage = (x, y) => (document.body.classList.contains('rot') ? [y, window.innerWidth - x] : [x, y]);

  document.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (!snap || !snap.game) return;
    if (drag && drag.pointer !== e.pointerId) clearDrag();
    const el = e.target.closest('[data-drag]');
    if (!el) return;
    drag = {
      el,
      kind: el.dataset.drag,
      id: Number(el.dataset.id),
      slot: Number(el.dataset.slot),
      x: e.clientX,
      y: e.clientY,
      pointer: e.pointerId,
      ghost: null,
    };
  });

  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if ((e.buttons !== undefined && e.buttons === 0) && drag.ghost) {
      endDrag(e, true);
      return;
    }
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      const box = drag.el;
      if (!box || !box.isConnected) { clearDrag(); return; }
      drag.ghost = box.cloneNode(true);
      drag.ghost.classList.add('ghost');
      drag.ghost.classList.remove('sel', 'dragging');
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

  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const d = drag;
    clearDrag();
    if (cancel || !snap || !snap.game) return;
    if (!d.ghost) return tap(d);
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const target = hit && hit.closest('[data-drop]');
    if (!target) {
      selected = d.kind === 'rack' ? d.id : null;
      renderGame();
      return;
    }
    const kind = target.dataset.drop;
    if (d.kind === 'rack') {
      if (!snap.game.hand.includes(d.id)) return;
      if (kind === 'slot') {
        const fromIdx = rack.indexOf(d.id) >= 0 ? rack.indexOf(d.id) : d.slot;
        moveTile(fromIdx, Number(target.dataset.slot));
        renderGame();
      } else if (kind === 'discard') discard(d.id);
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
  window.addEventListener('blur', clearDrag);

  function tap(d) {
    if (d.kind === 'deck') return act({ type: 'drawDeck' });
    if (d.kind === 'take') return act({ type: 'takeDiscard' });
    selected = selected === d.id ? null : d.id;
    fresh = null;
    renderGame();
  }

  function discard(id) {
    const g = snap.game;
    const risky = E.isWild(id, g.okey)
      ? 'Okey atıyorsun.' : g.melds.some((m) => E.tryAdd(m, id, g.okey)) ? 'Bu taş işlek.' : '';
    const finishing = g.hand.length === 1 && g.players[g.me].opened;
    if (risky && !finishing && g.turn === g.me && g.stage === 'play')
      return confirmSheet(`${risky} Atarsan 101 ceza yazılır.`, 'Yine de at', () => act({ type: 'discard', tileId: id }));
    act({ type: 'discard', tileId: id });
  }

  $('#rack').addEventListener('click', (e) => {
    if (e.target.closest('[data-drag]') || selected === null) return;
    const slot = e.target.closest('[data-slot]');
    if (!slot) return;
    const fromIdx = rack.indexOf(selected);
    if (fromIdx >= 0) moveTile(fromIdx, Number(slot.dataset.slot));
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
    if (snap?.options?.yardimsiz) return toast('Yardımsız modda seri dizme kapalı.');
    const okey = snap.game.okey;
    const sets = Bot.bestSets(snap.game.hand, okey, { mode: 'value' }).melds;
    const used = new Set(sets.flat());
    const rest = snap.game.hand.filter((id) => !used.has(id)).sort((a, b) => {
      const x = E.ident(a, okey), y = E.ident(b, okey);
      return y.n - x.n || x.c - y.c;
    });
    arrange(sets, rest);
    renderGame();
  };
  $('#sortPairs').onclick = () => {
    if (snap?.options?.yardimsiz) return toast('Yardımsız modda çift dizme kapalı.');
    const pairs = Bot.findPairs(snap.game.hand, snap.game.okey);
    const used = new Set(pairs.flat());
    arrange(pairs, snap.game.hand.filter((id) => !used.has(id)));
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

  $('#chatForm').onsubmit = (e) => {
    e.preventDefault();
    const inp = $('#chatInput');
    const txt = inp.value.trim();
    if (!txt) return;
    send('chat', { text: txt, channel: $('#chatChannel').value });
    inp.value = '';
  };

  function showScoreboard() {
    if (!snap) return;
    const names = [0, 1, 2, 3].map((i) => esc(snap.seats[i] ? snap.seats[i].name : `Oyuncu ${i + 1}`));
    const histRows = (snap.history || []).map((pts, idx) =>
      `<tr><td>${idx + 1}. El</td><td>${pts[0] ?? 0}</td><td>${pts[1] ?? 0}</td><td>${pts[2] ?? 0}</td><td>${pts[3] ?? 0}</td></tr>`
    ).join('');
    const teamSummary = snap.options.esli
      ? `<p class="note">Takım 1 (${names[0]} & ${names[2]}): <b>${(snap.totals[0] || 0) + (snap.totals[2] || 0)}</b> · Takım 2 (${names[1]} & ${names[3]}): <b>${(snap.totals[1] || 0) + (snap.totals[3] || 0)}</b></p>`
      : '';
    sheet(`<h2>Skor Tablosu</h2>
      ${teamSummary}
      <table>
        <tr><th>El</th><th>${names[0]}</th><th>${names[1]}</th><th>${names[2]}</th><th>${names[3]}</th></tr>
        ${histRows || '<tr><td colspan="5" style="text-align:center;color:var(--muted)">Henüz tamamlanan el yok</td></tr>'}
        <tr><th>Toplam</th><th>${snap.totals[0] ?? 0}</th><th>${snap.totals[1] ?? 0}</th><th>${snap.totals[2] ?? 0}</th><th>${snap.totals[3] ?? 0}</th></tr>
      </table>`, [['Kapat', 'gold', null]]);
  }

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
    const buttons = [['Masayı gör', '', () => toast('Sonuçlar ☰ menüsünde')], ['Skor tablosu', '', showScoreboard]];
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
    <li><b>Istaka:</b> Perlerin arasında bir boşluk bırak. Geçerli perlerin altında yeşil çizgi çıkar. "Seri diz" en yüksek sayıya göre dizer.</li>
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

  $('#scoreBtn').onclick = showScoreboard;
  $('#menuBtn').onclick = () => {
    const buttons = [
      ['Kapat', 'gold', null],
      ['Skor tablosu', '', showScoreboard],
      ['Kurallar', '', () => sheet(RULES, [['Kapat', 'gold', null]])],
    ];
    if (snap.status !== 'playing') buttons.push(['Sonuçlar', '', showResult]);
    if (conn && !conn.online) buttons.push(['Ara ver', '', () => { conn.close(); conn = null; rackKey = ''; lastEvent = 0; shownResult = ''; $('#resume').hidden = false; show('home'); }]);
    buttons.push(['Masadan kalk', 'red', () => confirmSheet(conn && conn.online ? 'Masadan kalkarsan yerine bot oynar.' : 'Bu oyun silinecek.', 'Kalk', leave)]);
    sheet(`<h2>101 Okey</h2>${snap.code ? `<p class="note">Masa kodu: <b>${snap.code}</b></p>` : ''}`, buttons);
  };
  $('#reactBtn').onclick = () => ($('#reactions').hidden = !$('#reactions').hidden);
  for (const emoji of ['👏', '😂', '😎', '🔥', '🤔', '😡']) {
    const b = document.createElement('button');
    b.textContent = emoji;
    b.onclick = () => { $('#reactions').hidden = true; send('react', { emoji }); toast(emoji); };
    $('#reactions').appendChild(b);
  }

  function renderLobby() {
    const host = snap.me === snap.host;
    $('#lobbyCode').textContent = snap.code;
    $('#seats').innerHTML = snap.seats.map((s, i) =>
      `<li><span>${s ? esc(s.name) : 'Boş koltuk'}${i === snap.me ? ' (sen)' : ''}</span><span>${s ? (i === snap.host ? 'masa sahibi' : s.connected ? 'hazır' : 'koptu') : 'bot oturacak'}</span></li>`).join('');
    const o = snap.options;
    $('#oRounds').value = o.rounds; $('#oTime').value = o.turnTime;
    $('#oKat').checked = !!o.katlamali; $('#oEs').checked = !!o.esli;
    $('#oYardimsiz').checked = !!o.yardimsiz;
    $('#opts').disabled = !host;
    $('#startBtn').hidden = !host;
    $('#lobbyNote').textContent = host ? 'Boş koltuklara bot oturur. Arkadaşların sonradan gelirse botun yerine geçer.' : 'Masa sahibinin başlatması bekleniyor…';
  }
  $('#opts').onchange = () => send('options', {
    options: {
      rounds: Number($('#oRounds').value),
      turnTime: Number($('#oTime').value),
      katlamali: $('#oKat').checked,
      esli: $('#oEs').checked,
      yardimsiz: $('#oYardimsiz').checked,
    },
  });
  $('#startBtn').onclick = () => send('start');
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
    const r = await post('api/create', { name: myName() });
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
  $('#rulesBtn').onclick = () => sheet(RULES, [['Kapat', 'gold', null]]);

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

  window.addEventListener('resize', layout);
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
