/* ALAZ Tavla: ekran (masa seçimi, tahta, zarlar, bilgisayar rakibi).
   Okey uygulamasının hesabını, çipini ve seslerini window.AlazHost üzerinden kullanır. */
(function () {
  'use strict';
  const T = window.AlazTavla, H = () => window.AlazHost;
  if (!T) return;
  const $ = (s, r = document) => r.querySelector(s);
  const SAVE = 'alaz.tavla';
  const BOTS = { kolay: ['Çaycı Remzi', 'Kolay'], orta: ['Hüsnü Usta', 'Orta'], zor: ['Kara Rıza', 'Zor'] };
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const fmt = (n) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  // sıra süresi: bilgisayara karşı oyunda da her sıra 60 sn; süre avatarın çevresindeki halkada görünür
  const TURN_SEC = 60;
  let turnId = 0, clockTimer = 0, outFor = '';
  const tclock = { key: '', start: 0 };
  const bumpTurn = () => { turnId++; };

  /* ---------- tahta ölçüleri (viewBox 1000 × 640) ---------- */
  const VB = { w: 1000, h: 640 };
  const PW = 380 / 6, R = 27, TOP = 42, BOT = 598, HALF = 262, STACK = 246;
  const colX = (c) => (c < 6 ? 46 + PW * (c + 0.5) : 490 + PW * (c - 6 + 0.5));
  const BARX = 458, TRAYX = 926;
  const ptCol = (i) => (i >= 12 ? i - 12 : 11 - i);
  const isTop = (i) => i >= 12;
  function stackPos(i, k, n) {
    const step = n <= 1 ? 2 * R : Math.min(2 * R, (STACK - 2 * R) / (n - 1));
    const x = colX(ptCol(i));
    return isTop(i) ? [x, TOP + R + 2 + k * step] : [x, BOT - R - 2 - k * step];
  }
  function barPos(p, k) { return p === 0 ? [BARX, 262 - k * 50] : [BARX, 378 + k * 50]; }
  function trayPos(p, k) { return p === 0 ? [TRAYX, BOT - 8 - k * 15] : [TRAYX, TOP + 8 + k * 15]; }

  /* ---------- durum ---------- */
  let st = null;            // { s, len, score:[0,0], game, turn, dice:[], used:[], phase, lvl, stake, seqs, hist, played, starter }
  let sel = null, busy = false, lastMove = null, rolling = false;
  let net = null;           // online masa: { conn, snap, lastN, chat, ... } (oyun-online.js, sunucuda games-room.js)
  const N = () => window.AlazNet;

  function el() { return $('#tavla'); }
  function hostOk() { return H() && H().prof; }

  /* ---------- SVG çizimi ---------- */
  const DEFS = `<defs>
    <linearGradient id="tvWood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5a2f14"/><stop offset=".35" stop-color="#3a1c0a"/><stop offset=".7" stop-color="#4c2610"/><stop offset="1" stop-color="#2a1206"/></linearGradient>
    <pattern id="tvGrain" width="220" height="16" patternUnits="userSpaceOnUse"><path d="M0 4C40 1 80 7 120 4S190 2 220 5" stroke="rgba(255,200,140,.07)" stroke-width="2" fill="none"/><path d="M0 12C50 9 100 15 150 11S200 10 220 13" stroke="rgba(0,0,0,.18)" stroke-width="1.6" fill="none"/></pattern>
    <radialGradient id="tvFelt" cx=".5" cy=".45" r=".8"><stop offset="0" style="stop-color: var(--felt-hi, #16382c)"/><stop offset=".65" style="stop-color: var(--felt, #0b2219)"/><stop offset="1" style="stop-color: var(--felt-edge, #05110c)"/></radialGradient>
    <linearGradient id="tvSideW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1a08"/><stop offset="1" stop-color="#150702"/></linearGradient>
    <radialGradient id="tvLamp" cx=".5" cy=".42" r=".62"><stop offset="0" stop-color="#fff2d0" stop-opacity=".13"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <pattern id="tvWeave" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 0L6 6M6 0L0 6" stroke="rgba(255,255,255,.025)" stroke-width="1"/></pattern>
    <linearGradient id="tvGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".45" stop-color="#f0c45a"/><stop offset="1" stop-color="#a8721a"/></linearGradient>
    <linearGradient id="tvGoldH" x1="0" x2="1"><stop offset="0" stop-color="#8a5a08"/><stop offset=".25" stop-color="#e6ad2e"/><stop offset=".5" stop-color="#fff3bf"/><stop offset=".75" stop-color="#d99a22"/><stop offset="1" stop-color="#6e4604"/></linearGradient>
    <linearGradient id="tvIvoryPt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4e6c2"/><stop offset="1" stop-color="#c8a96a"/></linearGradient>
    <linearGradient id="tvIvoryPtB" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f4e6c2"/><stop offset="1" stop-color="#c8a96a"/></linearGradient>
    <linearGradient id="tvRedPt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a1b22"/><stop offset="1" stop-color="#3a070b"/></linearGradient>
    <linearGradient id="tvRedPtB" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#9a1b22"/><stop offset="1" stop-color="#3a070b"/></linearGradient>
    <radialGradient id="tvW" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#f6efe0"/><stop offset=".85" stop-color="#d8c8a6"/><stop offset="1" stop-color="#a99064"/></radialGradient>
    <radialGradient id="tvB" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#5a5a60"/><stop offset=".4" stop-color="#232327"/><stop offset=".85" stop-color="#0a0a0c"/><stop offset="1" stop-color="#000"/></radialGradient>
    <radialGradient id="tvGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe08a" stop-opacity=".9"/><stop offset="1" stop-color="#ffb22e" stop-opacity="0"/></radialGradient>
    <linearGradient id="tvDie" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf6"/><stop offset=".6" stop-color="#f1e6cc"/><stop offset="1" stop-color="#c9b48a"/></linearGradient>
    <filter id="tvSh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="3.5" stdDeviation="2.6" flood-color="#000" flood-opacity=".55"/></filter>
    <filter id="tvSh2" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#000" flood-opacity=".6"/></filter>
  </defs>`;

  function checker(p, x, y, extra = '') {
    const ring = p === 0 ? '#b79a62' : '#c9a24a';
    const inner = p === 0 ? 'rgba(160,130,80,.55)' : 'rgba(230,190,100,.35)';
    const side = p === 0 ? '#8f7646' : '#000';
    return `<g class="ck p${p}" ${extra}><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle class="cside" cy="4" r="${R}" fill="${side}" filter="url(#tvSh)"/><circle r="${R}" fill="url(#tv${p ? 'B' : 'W'})" stroke="${ring}" stroke-width="2.4"/>
      <circle r="${R - 7}" fill="none" stroke="${inner}" stroke-width="1.6"/><circle r="${R - 13}" fill="none" stroke="${inner}" stroke-width="1"/>
      <path d="M-4 -${R - 17}l4 -4 4 4 -4 4z" fill="${p ? '#e8c060' : '#b08a48'}" opacity=".8" transform="translate(0 ${R - 17})"/></g></g>`;
  }
  function pipsSvg(n, s) {
    const a = s * 0.27, P = { 1: [[0, 0]], 2: [[-a, -a], [a, a]], 3: [[-a, -a], [0, 0], [a, a]], 4: [[-a, -a], [a, -a], [-a, a], [a, a]], 5: [[-a, -a], [a, -a], [0, 0], [-a, a], [a, a]], 6: [[-a, -a], [a, -a], [-a, 0], [a, 0], [-a, a], [a, a]] }[n] || [];
    return P.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${s * 0.095}" fill="${n === 1 ? '#b3141c' : '#1a1410'}"/>`).join('');
  }
  function dieSvg(n, x, y, s, used, rot, cls = '') {
    return `<g class="die ${cls}${used ? ' used' : ''}" transform="translate(${x} ${y}) rotate(${rot})"><rect x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="${s * 0.2}" fill="url(#tvDie)" stroke="#8a6a2a" stroke-width="1.5" filter="url(#tvSh2)"/>
      <rect x="${-s / 2 + 3}" y="${-s / 2 + 3}" width="${s - 6}" height="${s - 6}" rx="${s * 0.16}" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="1.2"/>${pipsSvg(n, s)}</g>`;
  }

  // Zarların tahtadaki yeri ve nereden atıldığı (bizim zarlar sağ alttan, rakibinkiler sol üstten gelir)
  function diceSpots() {
    if (st.phase === 'start' && st.open) return [
      { n: st.open[1], x: 236, y: 320, rot: -6, from: [30, 70], side: 1 },
      { n: st.open[0], x: 680, y: 320, rot: 6, from: [960, 590], side: 0 }];
    const mine = st.turn === 0, cx = mine ? 680 : 236, from = mine ? [960, 590] : [40, 50];
    return st.dice.slice(0, 2).map((n, j) => ({ n, x: cx + (j ? 38 : -38), y: 320 + (j ? 6 : -6), rot: j ? 9 : -7, from: [from[0] + (j ? 22 : -10), from[1] + (j ? -18 : 12)], side: mine ? 0 : 1 }));
  }

  function boardSvg() {
    const s = st.s;
    let o = `<svg class="tv-board" viewBox="0 0 ${VB.w} ${VB.h + 16}" preserveAspectRatio="xMidYMid meet" aria-label="Tavla tahtası">${DEFS}`;
    // tahtanın kalınlığı (yan yüz) ve çerçeve
    o += `<rect x="4" y="16" width="992" height="638" rx="30" fill="url(#tvSideW)"/><rect x="4" y="16" width="992" height="638" rx="30" fill="none" stroke="rgba(255,200,140,.12)" stroke-width="1.5"/>`;
    o += `<rect x="2" y="2" width="996" height="636" rx="30" fill="url(#tvWood)"/><rect x="2" y="2" width="996" height="636" rx="30" fill="url(#tvGrain)"/>
      <rect x="9" y="9" width="982" height="622" rx="25" fill="none" stroke="url(#tvGoldH)" stroke-width="3"/>
      <rect x="40" y="36" width="390" height="568" rx="8" fill="url(#tvFelt)"/><rect x="484" y="36" width="390" height="568" rx="8" fill="url(#tvFelt)"/>
      <rect x="40" y="36" width="390" height="568" rx="8" fill="url(#tvWeave)"/><rect x="484" y="36" width="390" height="568" rx="8" fill="url(#tvWeave)"/>
      <rect x="40" y="36" width="390" height="568" rx="8" fill="none" stroke="#c99a3a" stroke-opacity=".55" stroke-width="2"/><rect x="484" y="36" width="390" height="568" rx="8" fill="none" stroke="#c99a3a" stroke-opacity=".55" stroke-width="2"/>
      <rect x="890" y="36" width="72" height="568" rx="10" fill="#120804" stroke="url(#tvGoldH)" stroke-width="2"/><rect x="896" y="316" width="60" height="8" rx="3" fill="url(#tvGoldH)" opacity=".7"/>
      <rect x="40" y="36" width="834" height="568" fill="url(#tvLamp)" pointer-events="none"/>`;
    // orta çubuk ve amblem
    o += `<g class="tv-emb" transform="translate(${BARX} 320)"><circle r="31" fill="#1a0c04" stroke="url(#tvGoldH)" stroke-width="2.5"/><circle r="25" fill="none" stroke="#c99a3a" stroke-opacity=".5"/>
      <text y="5" text-anchor="middle" font-family="Sora, sans-serif" font-weight="700" font-size="15" letter-spacing="1" fill="url(#tvGold)">ALAZ</text></g>`;
    // haneler
    for (let i = 0; i < 24; i++) {
      const x = colX(ptCol(i)), top = isTop(i), red = (ptCol(i) + (top ? 0 : 1)) % 2 === 0;
      const by = top ? TOP - 4 : BOT + 4, ty = top ? TOP + HALF : BOT - HALF;
      const fill = red ? (top ? 'url(#tvRedPt)' : 'url(#tvRedPtB)') : (top ? 'url(#tvIvoryPt)' : 'url(#tvIvoryPtB)');
      o += `<path d="M${(x - PW / 2 + 3).toFixed(1)} ${by} L${(x + PW / 2 - 3).toFixed(1)} ${by} L${x.toFixed(1)} ${ty} Z" fill="${fill}" stroke="#d8b25a" stroke-opacity=".55" stroke-width="1.2"/>`;
      o += `<text class="pn" x="${x.toFixed(1)}" y="${top ? 27 : 622}" text-anchor="middle">${i + 1}</text>`;
    }
    // vurgular (hedef haneler): hanenin üçgeni parlar, pulun ineceği yere altın disk, üstünde hangi zarla gidildiği
    const pts = paths(); let late = '';
    for (const { to: t, moves } of pts) {
      const lbl = moves.map((m) => m.die).join('+'), multi = moves.length > 1;
      if (t === T.OFF) {
        o += `<rect class="hl tray${multi ? ' far' : ''}" x="892" y="${BOT - 270}" width="68" height="270" rx="10"/>`;
        late += `<g class="hlbadge${multi ? ' far' : ''}" transform="translate(926 ${BOT - 300})"><rect x="${-14 - lbl.length * 4}" y="-15" width="${28 + lbl.length * 8}" height="30" rx="15"/><text y="6" text-anchor="middle">${lbl}</text></g>`;
        continue;
      }
      const top = isTop(t), x = colX(ptCol(t));
      const by = top ? TOP - 4 : BOT + 4, ty = top ? TOP + HALF : BOT - HALF;
      o += `<path class="hl pt${multi ? ' far' : ''}" d="M${(x - PW / 2 + 3).toFixed(1)} ${by} L${(x + PW / 2 - 3).toFixed(1)} ${by} L${x.toFixed(1)} ${ty} Z"/>`;
      const mine = s.b[t] !== 0 && ((s.b[t] > 0) === (st.turn === 0));
      const n = mine ? Math.abs(s.b[t]) : 0;
      const [cx, cy] = stackPos(t, n, n + 1);
      const blot = !mine && Math.abs(s.b[t]) === 1;
      late += `<circle class="hl tgt${multi ? ' far' : ''}${blot ? ' kill' : ''}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${R - 2}"/>`;
      const ly = top ? Math.min(cy + R + 22, TOP + HALF - 4) : Math.max(cy - R - 22, BOT - HALF + 4);
      late += `<g class="hlbadge${multi ? ' far' : ''}" transform="translate(${cx.toFixed(1)} ${ly.toFixed(1)})"><rect x="${-14 - (lbl.length - 1) * 4}" y="-14" width="${28 + (lbl.length - 1) * 8}" height="28" rx="14"/><text y="6" text-anchor="middle">${lbl}</text></g>`;
    }
    // taşlar
    for (let i = 0; i < 24; i++) {
      const v = s.b[i]; if (!v) continue;
      const p = v > 0 ? 0 : 1, n = Math.abs(v);
      for (let k = 0; k < n; k++) {
        const [x, y] = stackPos(i, k, n);
        const top = k === n - 1;
        const cls = top && isSource(i) ? ' data-src="1"' : '';
        o += checker(p, x, y, `data-pt="${i}" data-k="${k}"${cls}`);
      }
      if (n > 6) { const [x, y] = stackPos(i, n - 1, n); o += `<text class="cnt" x="${x.toFixed(1)}" y="${(y + 6).toFixed(1)}" text-anchor="middle">${n}</text>`; }
    }
    for (const p of [0, 1]) {
      for (let k = 0; k < s.bar[p]; k++) { const [x, y] = barPos(p, Math.min(k, 3)); o += checker(p, x, y, `data-pt="bar${p}" data-k="${k}"${p === st.turn && k === s.bar[p] - 1 && isSource(T.BAR) ? ' data-src="1"' : ''}`); }
      for (let k = 0; k < s.off[p]; k++) {
        const [x, y] = trayPos(p, k);
        o += `<g class="offck p${p}"><rect x="${x - 28}" y="${y - 6.5}" width="56" height="13" rx="5" fill="${p ? 'url(#tvB)' : 'url(#tvW)'}" stroke="${p ? '#c9a24a' : '#a88c58'}" stroke-width="1.4"/></g>`;
      }
    }
    // seçili taş parıltısı
    if (sel !== null) {
      let pos = null;
      if (sel === T.BAR) pos = barPos(st.turn, Math.max(0, Math.min(st.s.bar[st.turn] - 1, 3)));
      else { const n = Math.abs(s.b[sel]); pos = stackPos(sel, n - 1, n); }
      o += `<circle class="selring" cx="${pos[0].toFixed(1)}" cy="${pos[1].toFixed(1)}" r="${R + 5}"/>`;
    }
    // zarlar
    if (st.dice.length && st.phase !== 'start' && !rolling) {
      const left = st.dice.length === 4 ? 4 - st.used.length : null;
      diceSpots().forEach((p, j) => {
        const used = st.dice.length === 4 ? (j === 0 ? left <= 2 : left <= 0) : st.used.includes(j);
        o += dieSvg(p.n, p.x, p.y, 58, used, p.rot);
      });
      if (st.dice.length === 4) o += `<text class="dbl" x="${st.turn === 0 ? 680 : 236}" y="378" text-anchor="middle">ÇİFT × ${left}</text>`;
    }
    if (st.phase === 'start' && st.open && !rolling) diceSpots().forEach((p) => { o += dieSvg(p.n, p.x, p.y, 58, false, p.rot); });
    o += late;
    // tıklama alanları
    for (let c = 0; c < 12; c++) {
      const x = colX(c);
      const it = 12 + c, ib = 11 - c;
      o += `<rect class="hit" data-hit="${it}" x="${(x - PW / 2).toFixed(1)}" y="36" width="${PW.toFixed(1)}" height="284"/>`;
      o += `<rect class="hit" data-hit="${ib}" x="${(x - PW / 2).toFixed(1)}" y="320" width="${PW.toFixed(1)}" height="284"/>`;
    }
    o += `<rect class="hit" data-hit="bar" x="430" y="36" width="54" height="568"/><rect class="hit" data-hit="off" x="884" y="36" width="84" height="568"/>`;
    return o + '</svg>';
  }

  /* ---------- hamle yardımcıları ---------- */
  function firsts() { return st && st.phase === 'move' && st.turn === 0 && st.seqs ? st.seqs.filter((x) => x.moves.length).map((x) => x.moves[0]) : []; }
  function isSource(i) { return firsts().some((m) => m.from === i); }
  // Seçili pulun gidebileceği her yer: tek zarla gidilen haneler ve aynı pulla iki (çiftte dört) zarın toplamıyla gidilenler.
  // Her hedef için en kısa yol tutulur; yol, kurallara uygun bir tam hamlenin baştan devamıdır.
  function paths() {
    if (sel === null || !st || !st.seqs) return [];
    const best = new Map();
    for (const q of st.seqs) {
      let at = sel; const chain = [];
      for (const m of q.moves) {
        if (m.from !== at) break;
        chain.push(m);
        const cur = best.get(m.to);
        if (!cur || cur.length > chain.length || (cur.length === chain.length && cur[0].die > chain[0].die)) best.set(m.to, chain.slice());
        if (m.to === T.OFF) break;
        at = m.to;
      }
    }
    return [...best.entries()].map(([to, moves]) => ({ to, moves }));
  }
  function targets() { return paths().map((x) => x.to); }

  /* ---------- ekran ---------- */
  function ensureDom() {
    if (el()) return el();
    const m = document.createElement('main');
    m.id = 'tavla'; m.className = 'tv-page'; m.hidden = true;
    m.innerHTML = `<div class="tv-setup" hidden></div><div class="tv-play" hidden>
      <aside class="tv-side l"><div class="tv-pl foe"></div><div class="tv-score"></div><div class="tv-pl me"></div></aside>
      <div class="tv-wrap"></div>
      <button type="button" class="tv-menu chip" aria-label="Menü"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      <aside class="tv-side r">
        <button type="button" class="tv-roll" disabled><span class="tv-dice" aria-hidden="true"><i></i><i></i></span><b>ZAR AT</b></button>
        <button type="button" class="tv-undo btn" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2"/></svg>Geri al</button>
        <div class="tv-msg" aria-live="polite"></div></aside></div><div class="tv-over" hidden></div><div class="tv-lobby" hidden></div>`;
    ($('#stage') || document.body).appendChild(m);
    m.addEventListener('click', onClick);
    m.addEventListener('submit', (e) => {
      const f = e.target.closest('[data-net-form]');
      if (!f) return;
      e.preventDefault();
      netJoin(f.querySelector('input').value);
    });
    return m;
  }
  function open() {
    if (!hostOk()) return;
    ensureDom();
    for (const id of ['login', 'menu', 'setup', 'lobby', 'game']) { const x = document.getElementById(id); if (x) x.hidden = true; }
    el().hidden = false;
    document.body.dataset.screen = 'tavla';
    const ns = N() && N().available() && N().session('tavla');
    if (ns) return netStart(ns.code, ns.token);
    const saved = store.get(SAVE);
    if (saved && saved.prof === H().prof.uid && saved.s) { st = saved; st.seqs = null; resume(); }
    else setup();
  }
  function close() {
    netDrop();
    clearInterval(clockTimer); clockTimer = 0;
    if (H().closeGameMenu) H().closeGameMenu();
    if (el()) el().hidden = true;
    st = null; sel = null;
    H().show('menu');
  }
  function save() { if (st && st.phase !== 'matchover') { const c = Object.assign({}, st, { seqs: null, prof: H().prof.uid }); store.set(SAVE, c); } }

  /* ---------- masa seçimi ---------- */
  let pick = { stake: 't1', len: 3, lvl: 'orta' };
  { const sv = store.get('alaz.tavla.pick'); if (sv && T.STAKES.some((x) => x.id === sv.stake)) pick = Object.assign(pick, sv); }
  function setup() {
    const P = H().P, prof = H().prof, lv = P.levelInfo(prof.xp).level;
    el().querySelector('.tv-play').hidden = true;
    el().querySelector('.tv-over').hidden = true;
    el().querySelector('.tv-lobby').hidden = true;
    const box = el().querySelector('.tv-setup');
    box.hidden = false;
    const cards = T.STAKES.map((t, i) => {
      const lock = lv < t.minLevel, low = t.entry > prof.chips;
      return `<button type="button" class="tv-stake tsk${i}${pick.stake === t.id ? ' on' : ''}${lock || low ? ' off' : ''}" data-stake="${t.id}"${lock ? ` data-lock="${t.minLevel}"` : ''}>
        <span class="ts-gem" aria-hidden="true">${miniBoard(i)}</span><b>${esc(t.name)}</b>
        <small>${t.entry ? `<i class="coin"></i>${fmt(t.entry)}` : 'Çipsiz'}</small>
        <em>${lock ? `${t.minLevel}. seviye` : t.entry ? `Kazanan +${fmt(t.entry)}` : 'Antrenman'}</em></button>`;
    }).join('');
    box.innerHTML = `<header class="tv-head"><button type="button" class="chip tv-back" aria-label="Geri">‹</button>
      <h2><span class="tv-logo">${logoSvg()}</span>Tavla</h2><span class="tv-chips"><i class="coin"></i><b>${fmt(prof.chips)}</b></span></header>
      <div class="tv-stakes">${cards}</div>
      <div class="tv-opts">
        <div class="tv-seg" role="group" aria-label="Maç uzunluğu"><span>Maç</span>${T.LENGTHS.map((n) => `<button type="button" data-len="${n}" class="${pick.len === n ? 'on' : ''}">${n} sayı</button>`).join('')}</div>
        <div class="tv-seg" role="group" aria-label="Rakip"><span>Rakip</span>${Object.keys(BOTS).map((k) => `<button type="button" data-lvl="${k}" class="${pick.lvl === k ? 'on' : ''}">${BOTS[k][1]}</button>`).join('')}</div>
        <button type="button" class="btn gold big tv-go">Bilgisayara karşı oyna</button>
      </div>
      ${N() ? N().setupBlock('tavla') : ''}
      <p class="tv-rule">Türk tavlası: çift gelirse dört hamle, mars 2 sayı. ${pick.len > 1 ? `${pick.len} sayıya ulaşan maçı alır.` : 'Tek el: mars yaparsan masanın iki katını alırsın.'} Çipler yalnızca oyun içi puandır.</p>`;
  }
  function miniBoard(i) {
    const c = ['#3aa36e', '#e3b25a', '#c94a4a', '#7a5cff', '#ffd76e'][i];
    return `<svg viewBox="0 0 60 40"><rect x="1" y="1" width="58" height="38" rx="5" fill="#2a1206" stroke="${c}" stroke-width="1.5"/><rect x="5" y="5" width="23" height="30" rx="2" fill="#0d2a1f"/><rect x="32" y="5" width="23" height="30" rx="2" fill="#0d2a1f"/>
      ${[0, 1, 2].map((k) => `<path d="M${6 + k * 7.6} 5l3.8 11 3.8 -11z" fill="${k % 2 ? '#f1e2bc' : '#8e1a20'}"/><path d="M${33 + k * 7.6} 35l3.8 -11 3.8 11z" fill="${k % 2 ? '#8e1a20' : '#f1e2bc'}"/>`).join('')}
      <circle cx="44" cy="20" r="4" fill="#f6efe0" stroke="#a88c58"/><circle cx="16" cy="20" r="4" fill="#1b1b1e" stroke="${c}"/></svg>`;
  }
  function logoSvg() {
    return `<svg viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="tvLg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff2b8"/><stop offset=".5" stop-color="#f0c45a"/><stop offset="1" stop-color="#a8721a"/></linearGradient></defs>
      <rect x="4" y="8" width="20" height="20" rx="4" fill="#fffaf0" stroke="url(#tvLg)" stroke-width="2" transform="rotate(-12 14 18)"/><circle cx="10" cy="13" r="2" fill="#1a1410" transform="rotate(-12 14 18)"/><circle cx="18" cy="21" r="2" fill="#1a1410" transform="rotate(-12 14 18)"/><circle cx="14" cy="17" r="2" fill="#b3141c" transform="rotate(-12 14 18)"/>
      <rect x="17" y="15" width="19" height="19" rx="4" fill="#fffaf0" stroke="url(#tvLg)" stroke-width="2" transform="rotate(10 26 24)"/><circle cx="22" cy="20" r="2" fill="#1a1410" transform="rotate(10 26 24)"/><circle cx="30" cy="28" r="2" fill="#1a1410" transform="rotate(10 26 24)"/><circle cx="30" cy="20" r="2" fill="#1a1410" transform="rotate(10 26 24)"/><circle cx="22" cy="28" r="2" fill="#1a1410" transform="rotate(10 26 24)"/></svg>`;
  }

  function startMatch() {
    const P = H().P, prof = H().prof, t = T.STAKES.find((x) => x.id === pick.stake) || T.STAKES[0];
    const lv = P.levelInfo(prof.xp).level;
    if (lv < t.minLevel) return H().toast(`${t.name} masası ${t.minLevel}. seviyede açılır.`);
    if (t.entry > prof.chips) return H().toast(`Çipin yetersiz. ${t.name} için ${fmt(t.entry)} çip gerekir.`);
    if (prof.activeMatch) P.abandonMatch(prof);
    if (t.entry) P.beginMatch(prof, t.entry, 'tavla:' + t.id);
    H().save();
    store.set('alaz.tavla.pick', pick);
    st = { s: T.newGame(), len: pick.len, score: [0, 0], game: 1, turn: 0, dice: [], used: [], phase: 'start', lvl: pick.lvl, stake: t.id, entry: t.entry, hist: [], open: null, startedAt: Date.now() };
    showPlay();
    openingRoll();
  }
  function resume() {
    showPlay();
    if (st.phase === 'start') return openingRoll();
    if (st.phase === 'over') return nextGame();
    if (st.turn === 1) { st.phase = 'bot'; st.dice = []; st.used = []; paint(); return botTurn(); }
    if (st.phase === 'move' && st.dice.length) { prepareMoves(); paint(); return; }
    st.phase = 'roll'; st.dice = []; st.used = []; paint();
  }
  function showPlay() {
    startClock();
    el().querySelector('.tv-setup').hidden = true;
    el().querySelector('.tv-over').hidden = true;
    el().querySelector('.tv-play').hidden = false;
    paint();
  }

  /* ---------- çizim ---------- */
  function paint() {
    if (!st || !el()) return;
    const prof = H().prof, P = H().P;
    el().querySelector('.tv-wrap').innerHTML = boardSvg();
    const bot = oppInfo();
    const pipMe = T.pips(st.s, 0), pipBot = T.pips(st.s, 1);
    const av = (H().avatar ? H().avatar(prof.name, 0, H().myPic ? H().myPic() : -1) : '');
    el().querySelector('.tv-pl.me').className = `tv-pl me${st.turn === 0 && st.phase !== 'start' ? ' turn' : ''}`;
    el().querySelector('.tv-pl.foe').className = `tv-pl foe${st.turn === 1 && st.phase !== 'start' ? ' turn' : ''}`;
    const keepB = [...el().querySelectorAll('.tv-pl .tv-bubble')].map((b) => [b.parentNode.classList.contains('me'), b]);
    el().querySelector('.tv-pl.me').innerHTML = `<span class="tv-av">${clockHtml(0, av)}</span><span class="tv-nm"><b>${esc(prof.name)}</b><small><i class="tv-pc w"></i>${pipMe} pip</small></span>`;
    el().querySelector('.tv-pl.foe').innerHTML = (bot.av ? `<span class="tv-av">${clockHtml(1, bot.av)}</span>` : `<span class="tv-av bot">${clockHtml(1, '<i class="av tv-botav"><svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="4"/><path d="M4 21c1-4.5 4-7 8-7s7 2.5 8 7"/></svg></i>')}</span>`)
      + `<span class="tv-nm"><b>${esc(bot[0])}</b><small><i class="tv-pc b"></i>${esc(bot[1])} · ${pipBot}</small></span>`;
    for (const [me, b] of keepB) el().querySelector(me ? '.tv-pl.me' : '.tv-pl.foe').appendChild(b);
    const t = T.STAKES.find((x) => x.id === st.stake);
    el().querySelector('.tv-score').innerHTML = `<div class="sc"><b>${st.score[1]}</b><span>${st.len > 1 ? st.len + ' sayı' : 'Tek el'}</span><b>${st.score[0]}</b></div><small>${t && t.entry ? `<i class="coin"></i>${fmt(t.entry)}` : 'Çipsiz'}</small>`;
    const roll = el().querySelector('.tv-roll');
    roll.disabled = !(st.phase === 'roll' && st.turn === 0) && !(st.phase === 'start' && !st.open);
    roll.classList.toggle('ready', !roll.disabled);
    el().querySelector('.tv-undo').disabled = !(st.phase === 'move' && st.turn === 0 && st.hist.length);
    const msg = rolling ? 'Zarlar yuvarlanıyor…' : st.phase === 'start' ? (st.open ? (st.open[0] === st.open[1] ? 'Eşit! Yeniden atılıyor…' : st.open[0] > st.open[1] ? 'Sen başlıyorsun' : `${bot[0]} başlıyor`) : 'Kim başlayacak? Zar at')
      : st.phase === 'roll' ? 'Sıra sende, zar at' : st.phase === 'move' ? (sel === null ? 'Oynayacağın taşı seç' : 'Gideceği haneyi seç') : st.phase === 'bot' ? (net && net.snap && st.dice.length === 0 ? `${bot[0]} zar atacak…` : `${bot[0]} oynuyor…`) : st.phase === 'wait' ? 'Zarlar geliyor…' : '';
    const me = el().querySelector('.tv-msg');
    me.dataset.base = msg;
    me.textContent = msg;
    el().querySelector('.tv-play').classList.toggle('online', !!net);
    paintClock();
  }

  /* ---------- sıra süresi (halka) ---------- */
  function clockHtml(seat, av) {
    return `<span class="kclock" data-seat="${seat}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="ktr" cx="22" cy="22" r="20"/><circle class="ktf" cx="22" cy="22" r="20" pathLength="100"/></svg>${av}<b class="ksec"></b></span>`;
  }
  function clockState() {
    if (!st || !(st.phase === 'roll' || st.phase === 'move' || st.phase === 'bot' || st.phase === 'wait')) return null;
    const seat = st.turn;
    let full = TURN_SEC * 1000, end;
    if (net) {
      full = ((net.snap && net.snap.turnTime) || TURN_SEC) * 1000;
      end = net.deadline;
      if (!end) return { seat, p: 1, sec: 0 };
    } else {
      const key = seat + ':' + st.game + ':' + turnId;
      if (tclock.key !== key) { tclock.key = key; tclock.start = Date.now(); }
      end = tclock.start + full;
    }
    const left = Math.max(0, end - Date.now());
    return { seat, p: Math.min(1, left / full), sec: Math.ceil(left / 1000), left };
  }
  function paintClock() {
    if (!el() || el().hidden) return null;
    const c = clockState();
    el().querySelectorAll('.tv-pl .kclock').forEach((k) => {
      const on = !!c && Number(k.dataset.seat) === c.seat;
      k.classList.toggle('on', on);
      if (!on) return;
      k.classList.toggle('mid', c.p <= 0.5 && c.p > 0.25);
      k.classList.toggle('low', c.p <= 0.25);
      const f = k.querySelector('.ktf'), off = (100 - c.p * 100).toFixed(1);
      if (f && f.style.strokeDashoffset !== off) f.style.strokeDashoffset = off;
      const b = k.querySelector('.ksec'), t = c.sec ? String(c.sec) : '';
      if (b.textContent !== t) b.textContent = t;
    });
    return c;
  }
  function clockTick() {
    if (!st || !el() || el().hidden) return;
    const c = paintClock();
    if (!c || c.seat !== 0 || !c.sec) return;
    if (c.sec <= 10 && clockTick.last !== c.sec) {
      clockTick.last = c.sec;
      const h = H();
      if (h && h.tickSound) h.tickSound(c.sec <= 5); else if (h && h.tone) h.tone(880, 0, 0.05, 0.04, 'square');
      if (c.sec <= 5 && h && h.buzz) h.buzz(20);
    }
  }
  function startClock() {
    clearInterval(clockTimer);
    clockTimer = setInterval(() => {
      clockTick();
      // bilgisayara karşı oyunda süre biterse: zar atılır, hamle otomatik oynanır
      if (net || !st || st.turn !== 0 || busy || rolling || !(st.phase === 'roll' || st.phase === 'move')) return;
      const c = clockState();
      if (!c || c.left > 0) return;
      const key = tclock.key;
      if (outFor === key) return;
      outFor = key;
      timeUp();
    }, 250);
  }
  async function timeUp() {
    H().toast('Süren doldu, hamlen otomatik oynanıyor');
    if (st.phase === 'roll') { await myRoll(); if (!st || st.turn !== 0 || st.phase !== 'move') return; }
    if (busy) return;
    busy = true;
    if (st.hist.length) { const h0 = st.hist[0]; st.s = h0.s; st.used = h0.used.slice(); st.hist = []; }
    sel = null;
    const d = st.dice.length === 4 ? [st.dice[0], st.dice[0]] : st.dice.slice(0, 2);
    const mv = T.choose(st.s, 0, d, 'orta');
    for (const m of mv) {
      if (!st) return;
      if (st.dice.length === 4) st.used.push(st.used.length);
      else { const j = st.dice.findIndex((x, k) => x === m.die && !st.used.includes(k)); st.used.push(j); }
      await playMove(m);
      await sleep(260);
      if (T.winner(st.s) === 0) { busy = false; return gameOver(0); }
    }
    busy = false;
    if (st && st.turn === 0) endTurn();
  }

  /* ---------- ses ---------- */
  function rattle() { const h = H(); if (!h || !h.tone) return; for (let i = 0; i < 7; i++) h.tone(300 + Math.random() * 500, i * 0.055, 0.04, 0.05, 'square'); h.tone(180, 0.42, 0.08, 0.06, 'triangle'); }
  function clack(hit) { const h = H(); if (!h || !h.tone) return; h.tone(hit ? 160 : 240, 0, 0.07, 0.09, 'triangle', hit ? 90 : 160); h.tone(1600, 0, 0.025, 0.03, 'square'); if (hit && h.buzz) h.buzz(30); }
  function chime() { const h = H(); if (!h || !h.tone) return; [523, 659, 784, 1047].forEach((f, i) => h.tone(f, i * 0.1, 0.4, 0.06, 'triangle')); }

  /* ---------- zar ---------- */
  const die = () => 1 + Math.floor(Math.random() * 6);
  // Zar atışı: zarlar oyuncunun kenarından yay çizerek gelir, dönerek iki kez seker,
  // yüzleri dönerken değişir, keçeye oturunca altın bir halka ve çiftte "ÇİFT!" parlaması çıkar.
  async function animRoll(final) {
    final(false);
    const svg = el() && el().querySelector('.tv-board');
    if (calm() || !svg || !svg.animate) { rattle(); paint(); return; }
    rolling = true; paint();
    const board = el().querySelector('.tv-board');
    const spots = diceSpots();
    const NS = 'http://www.w3.org/2000/svg';
    const fx = document.createElementNS(NS, 'g'); fx.setAttribute('class', 'dicefx'); board.appendChild(fx);
    const D = 980, anims = [];
    const flick = [];
    spots.forEach((p, j) => {
      const [fx0, fy0] = p.from, dx = fx0 - p.x, dy = fy0 - p.y;
      const sh = document.createElementNS(NS, 'ellipse');
      sh.setAttribute('class', 'dshadow'); sh.setAttribute('cx', p.x); sh.setAttribute('cy', p.y + 30); sh.setAttribute('rx', 30); sh.setAttribute('ry', 9);
      sh.style.transformOrigin = `${p.x}px ${p.y + 30}px`;
      fx.appendChild(sh);
      const w = document.createElementNS(NS, 'g'); w.setAttribute('class', 'dfly');
      w.style.transformOrigin = `${p.x}px ${p.y}px`;
      w.innerHTML = dieSvg(p.n, p.x, p.y, 58, false, p.rot);
      fx.appendChild(w);
      const pipsG = w.querySelector('.die');
      flick.push(() => { const r = die(); pipsG.querySelectorAll('circle').forEach((c) => c.remove()); pipsG.insertAdjacentHTML('beforeend', pipsSvg(r, 58)); });
      const spin = (p.side ? -1 : 1) * (720 + j * 140), lift = -150 - j * 30;
      const kx = (f) => dx * f, ky = (f, up) => dy * f + up;
      const frames = [
        { transform: `translate(${kx(1)}px, ${ky(1, 0)}px) rotate(${spin}deg) scale(1.35)`, opacity: 0, offset: 0 },
        { transform: `translate(${kx(.78)}px, ${ky(.78, lift * .55)}px) rotate(${spin * .8}deg) scale(1.28)`, opacity: 1, offset: .12 },
        { transform: `translate(${kx(.42)}px, ${ky(.42, lift * .45)}px) rotate(${spin * .5}deg) scale(1.18)`, offset: .3 },
        { transform: `translate(${kx(.2)}px, ${ky(.2, 0)}px) rotate(${spin * .28}deg) scale(.92, 1.04)`, offset: .46, easing: 'ease-out' },
        { transform: `translate(${kx(.11)}px, ${ky(.11, -46)}px) rotate(${spin * .13}deg) scale(1.08)`, offset: .6, easing: 'ease-in' },
        { transform: `translate(${kx(.04)}px, ${ky(.04, 0)}px) rotate(${spin * .04}deg) scale(.95, 1.03)`, offset: .73, easing: 'ease-out' },
        { transform: `translate(${kx(.01)}px, ${ky(.01, -12)}px) rotate(${-spin * .012}deg) scale(1.02)`, offset: .83, easing: 'ease-in' },
        { transform: 'translate(0px, 0px) rotate(0deg) scale(.98, 1.02)', offset: .92 },
        { transform: 'translate(0px, 0px) rotate(0deg) scale(1)', opacity: 1, offset: 1 }];
      anims.push(w.animate(frames, { duration: D + j * 70, easing: 'linear', fill: 'both' }));
      const sf = [
        { transform: `translate(${kx(1)}px, ${dy}px) scale(.4)`, opacity: 0, offset: 0 },
        { transform: `translate(${kx(.42)}px, ${dy * .42}px) scale(.55)`, opacity: .35, offset: .3 },
        { transform: `translate(${kx(.2)}px, ${dy * .2}px) scale(1)`, opacity: .8, offset: .46 },
        { transform: `translate(${kx(.11)}px, ${dy * .11}px) scale(.7)`, opacity: .5, offset: .6 },
        { transform: `translate(${kx(.04)}px, ${dy * .04}px) scale(1)`, opacity: .8, offset: .73 },
        { transform: 'translate(0px, 0px) scale(1)', opacity: .8, offset: 1 }];
      anims.push(sh.animate(sf, { duration: D + j * 70, easing: 'linear', fill: 'both' }));
    });
    const h = H();
    if (h && h.tone) {
      for (let i = 0; i < 9; i++) h.tone(320 + Math.random() * 520, i * 0.045, 0.035, 0.045, 'square');
      [0.45, 0.72, 0.86].forEach((t, i) => { h.tone(220 - i * 30, t, 0.07, 0.08 - i * 0.02, 'triangle', 120); h.tone(1500, t, 0.02, 0.03 - i * 0.008, 'square'); });
    }
    const iv = setInterval(() => flick.forEach((f) => f()), 75);
    await sleep(D * 0.7);
    clearInterval(iv);
    spots.forEach((p, j) => { const g = fx.querySelectorAll('.dfly .die')[j]; if (!g) return; g.querySelectorAll('circle').forEach((c) => c.remove()); g.insertAdjacentHTML('beforeend', pipsSvg(p.n, 58)); });
    await Promise.race([Promise.all(anims.map((a) => a.finished.catch(() => {}))), sleep(D * 0.3 + 160)]);
    if (h && h.buzz) h.buzz(18);
    // inişte altın halka ve parıltı
    spots.forEach((p) => {
      const ring = document.createElementNS(NS, 'circle');
      ring.setAttribute('class', 'dring'); ring.setAttribute('cx', p.x); ring.setAttribute('cy', p.y); ring.setAttribute('r', 34); ring.style.transformOrigin = `${p.x}px ${p.y}px`;
      fx.appendChild(ring);
      ring.animate([{ transform: 'scale(.7)', opacity: .95 }, { transform: 'scale(1.9)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
      fx.querySelectorAll('.dfly').forEach((w) => w.classList.add('lit'));
    });
    const dbl = spots.length === 2 && spots[0].n === spots[1].n && st.phase !== 'start';
    if (dbl) {
      const cx = (spots[0].x + spots[1].x) / 2;
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('class', 'dblpop'); t.setAttribute('x', cx); t.setAttribute('y', 262); t.setAttribute('text-anchor', 'middle'); t.textContent = 'ÇİFT!'; t.style.transformOrigin = `${cx}px 250px`;
      fx.appendChild(t);
      for (let i = 0; i < 14; i++) {
        const sp = document.createElementNS(NS, 'circle'), a = (i / 14) * Math.PI * 2, rr = 70 + Math.random() * 40;
        sp.setAttribute('class', 'dspark'); sp.setAttribute('cx', cx); sp.setAttribute('cy', 320); sp.setAttribute('r', 3 + Math.random() * 2.5);
        fx.appendChild(sp);
        sp.animate([{ transform: 'translate(0px, 0px)', opacity: 1 }, { transform: `translate(${Math.cos(a) * rr}px, ${Math.sin(a) * rr * .7}px)`, opacity: 0 }], { duration: 700 + Math.random() * 250, easing: 'cubic-bezier(.15,.7,.3,1)', fill: 'both' });
      }
      t.animate([{ transform: 'translateY(16px) scale(.4)', opacity: 0 }, { transform: 'translateY(0) scale(1.15)', opacity: 1, offset: .35 }, { transform: 'translateY(-4px) scale(1)', opacity: 1, offset: .75 }, { transform: 'translateY(-14px) scale(1)', opacity: 0 }], { duration: 1100, easing: 'ease-out', fill: 'both' });
      if (h && h.tone) [784, 988, 1175, 1568].forEach((f, i) => h.tone(f, i * 0.07, 0.25, 0.05, 'triangle'));
    }
    await sleep(dbl ? 520 : 260);
    rolling = false;
    if (!st) return;
    paint();
  }
  async function openingRoll() {
    st.phase = 'start'; st.open = null; paint();
  }
  async function doOpening() {
    if (busy) return; busy = true;
    let a, b;
    do {
      await animRoll((tmp) => { st.open = [die(), die()]; if (!tmp) { a = st.open[0]; b = st.open[1]; } });
      paint();
      await sleep(900);
    } while (a === b);
    st.turn = a > b ? 0 : 1; st.starter = st.turn; bumpTurn();
    await sleep(500);
    st.open = null;
    busy = false;
    if (st.turn === 0) { st.phase = 'roll'; paint(); save(); }
    else { st.phase = 'bot'; paint(); save(); botTurn(); }
  }
  async function myRoll() {
    if (busy || st.phase !== 'roll' || st.turn !== 0) return;
    busy = true;
    let d;
    await animRoll((tmp) => { const x = [die(), die()]; st.dice = x; if (!tmp) d = x; });
    st.dice = d[0] === d[1] ? [d[0], d[0], d[0], d[0]] : d; st.used = []; st.hist = [];
    st.phase = 'move'; sel = null;
    prepareMoves();
    busy = false;
    paint(); save();
    if (!st.seqs.length || !st.seqs[0].moves.length) {
      H().toast('Oynanacak hamle yok');
      await sleep(1300);
      endTurn();
    } else autoSelect();
  }
  function prepareMoves() {
    const left = remainingDice();
    st.seqs = left.length ? T.sequences(st.s, st.turn, left, true) : [];
  }
  function remainingDice() {
    if (st.dice.length === 4) return st.dice.slice(st.used.length);
    return st.dice.filter((_, j) => !st.used.includes(j));
  }
  function autoSelect() {
    // tek bir taş oynanabiliyorsa kendiliğinden seçilir
    const src = [...new Set(firsts().map((m) => m.from))];
    if (src.length === 1) { sel = src[0]; paint(); }
  }

  async function playMove(m) {
    const from = m.from, to = m.to, p = st.turn;
    const before = st.s;
    const startPos = from === T.BAR ? barPos(p, Math.max(0, Math.min(before.bar[p] - 1, 3))) : stackPos(from, Math.abs(before.b[from]) - 1, Math.abs(before.b[from]));
    st.s = T.apply(st.s, p, m);
    lastMove = m;
    sel = null;
    paint();
    clack(m.hit);
    // taşı başladığı yerden kaydır
    const svg = el().querySelector('.tv-board');
    let node = null;
    if (to === T.OFF) node = [...svg.querySelectorAll(`.offck.p${p}`)].pop();
    else { const n = Math.abs(st.s.b[to]); node = svg.querySelector(`.ck[data-pt="${to}"][data-k="${n - 1}"]`); }
    if (node && node.animate && !calm()) {
      const endPos = to === T.OFF ? trayPos(p, st.s.off[p] - 1) : stackPos(to, Math.abs(st.s.b[to]) - 1, Math.abs(st.s.b[to]));
      const dx = startPos[0] - endPos[0], dy = startPos[1] - endPos[1];
      const a = node.animate([{ transform: `translate(${dx}px, ${dy}px) scale(1.12)` }, { transform: `translate(${dx * 0.4}px, ${dy * 0.4}px) scale(1.18)`, offset: 0.55 }, { transform: 'translate(0px, 0px) scale(1)' }], { duration: 360, easing: 'cubic-bezier(.25,.8,.25,1)' });
      await Promise.race([a.finished.catch(() => {}), sleep(420)]);
    }
    if (m.hit) {
      const bars = [...svg.querySelectorAll(`.ck[data-pt="bar${1 - p}"]`)];
      const b = bars.pop();
      if (b && b.animate && !calm()) b.animate([{ opacity: 0, transform: 'scale(1.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 320 });
    }
  }

  async function onTarget(to) {
    const path = paths().find((x) => x.to === to);
    if (!path) return;
    busy = true;
    for (const want of path.moves) {
      // her adımda güncel kurallı hamleler içinden aynısını bul (zarı doğru işaretlemek için)
      const ms = firsts().filter((m) => m.from === want.from && m.to === want.to && m.die === want.die);
      if (!ms.length) break;
      const m = ms[0];
      st.hist.push({ s: T.clone(st.s), used: st.used.slice() });
      if (st.dice.length === 4) st.used.push(st.used.length);
      else { const j = st.dice.findIndex((d, k) => d === m.die && !st.used.includes(k)); st.used.push(j); }
      sel = null;
      await playMove(m);
      prepareMoves();
      paint();
      if (T.winner(st.s) === 0) break;
    }
    busy = false;
    sel = null;
    paint(); save();
    if (T.winner(st.s) === 0) return gameOver(0);
    if (!st.seqs.length || !st.seqs[0].moves.length) { await sleep(450); endTurn(); }
    else autoSelect();
  }
  function undo() {
    if (busy || !st.hist.length) return;
    const h = st.hist.pop();
    st.s = h.s; st.used = h.used; sel = null;
    prepareMoves(); paint(); save();
  }
  function endTurn() {
    st.dice = []; st.used = []; st.hist = []; st.seqs = null; sel = null;
    st.turn = 1 - st.turn;
    bumpTurn();
    if (st.turn === 1) { st.phase = 'bot'; paint(); save(); botTurn(); }
    else { st.phase = 'roll'; paint(); save(); if (H().buzz) H().buzz(40); }
  }
  async function botTurn() {
    if (!st || st.turn !== 1) return;
    busy = true;
    await sleep(650);
    let d;
    await animRoll((tmp) => { const x = [die(), die()]; st.dice = x; if (!tmp) d = x; });
    if (!st) return;
    st.dice = d[0] === d[1] ? [d[0], d[0], d[0], d[0]] : d; st.used = [];
    paint();
    await sleep(520);
    const mv = T.choose(st.s, 1, d, st.lvl);
    if (!mv.length) { H().toast(`${(BOTS[st.lvl] || BOTS.orta)[0]} oynayamıyor`); await sleep(1100); }
    for (const m of mv) {
      if (!st) return;
      if (st.dice.length === 4) st.used.push(st.used.length);
      else { const j = st.dice.findIndex((x, k) => x === m.die && !st.used.includes(k)); st.used.push(j); }
      await playMove(m);
      await sleep(380);
      if (T.winner(st.s) === 1) { busy = false; return gameOver(1); }
    }
    busy = false;
    if (st) endTurn();
  }

  /* ---------- el ve maç sonu ---------- */
  async function gameOver(w) {
    const pts = T.gamePoints(st.s, w);
    st.score[w] += pts; st.lastW = w;
    const matchDone = st.score[w] >= st.len;
    st.phase = matchDone ? 'matchover' : 'over';
    if (w === 0) chime();
    paint();
    const bot = (BOTS[st.lvl] || BOTS.orta)[0];
    let res = null;
    if (matchDone) {
      store.del(SAVE);
      const prof = H().prof, P0 = H().P0;
      if (prof.activeMatch && String(prof.activeMatch.key || '').startsWith('tavla:')) {
        const mult = st.len === 1 && pts === 2 ? 2 : 1;
        res = T.settle(prof, P0, w === 0, mult);
        if (res) { H().record('tavlaSettle', [w === 0, mult]); H().save(); }
      } else if (!st.entry) {
        const P = H().P, pts2 = P.WEEK_POINTS.match + (w === 0 ? P.WEEK_POINTS.matchWin : 0);
        P.addWeekPoints(prof, pts2); H().save();
      }
    } else save();
    await sleep(700);
    const ov = el().querySelector('.tv-over');
    const mars = pts === 2;
    const title = matchDone ? (w === 0 ? 'Maçı kazandın!' : 'Maçı kaybettin') : (w === 0 ? (mars ? 'Mars yaptın!' : 'Eli aldın') : (mars ? 'Mars oldun' : `${bot} eli aldı`));
    const chips = res ? `<div class="tv-net ${res.net >= 0 ? 'up' : 'down'}"><i class="coin"></i><b>${res.net >= 0 ? '+' : '−'}${fmt(Math.abs(res.net))}</b></div>` : '';
    ov.innerHTML = `<div class="tv-card ${w === 0 ? 'win' : 'lose'}">
      <div class="tv-burst" aria-hidden="true"></div>
      <div class="tv-trophy" aria-hidden="true">${w === 0 ? trophySvg() : logoSvg()}</div>
      <h2>${title}</h2>
      <p>${mars ? '<span class="mars">MARS</span> ' : ''}${pts} sayı · Skor <b>${st.score[0]}</b> – <b>${st.score[1]}</b>${st.len > 1 ? ` (${st.len} sayılık maç)` : ''}</p>
      ${chips}${res ? `<small>+${res.xp} XP · +${res.points} haftalık puan</small>` : ''}
      <div class="tv-btns">${matchDone ? '<button type="button" class="btn tv-home">Menüye dön</button><button type="button" class="btn gold tv-again">Rövanş</button>' : '<button type="button" class="btn gold tv-next">Sonraki el</button>'}</div></div>`;
    ov.hidden = false;
  }
  function trophySvg() {
    return `<svg viewBox="0 0 64 64"><defs><linearGradient id="tvTr" x1="0" x2="1"><stop offset="0" stop-color="#8a5a08"/><stop offset=".3" stop-color="#e6ad2e"/><stop offset=".5" stop-color="#fff3bf"/><stop offset=".75" stop-color="#d99a22"/><stop offset="1" stop-color="#6e4604"/></linearGradient></defs>
      <path d="M18 8h28v14c0 10-6 17-14 18-8-1-14-8-14-18z" fill="url(#tvTr)"/><path d="M18 12H9c0 9 4 14 10 15M46 12h9c0 9-4 14-10 15" fill="none" stroke="url(#tvTr)" stroke-width="3.5"/>
      <rect x="28" y="40" width="8" height="8" fill="url(#tvTr)"/><rect x="19" y="48" width="26" height="7" rx="2" fill="url(#tvTr)"/><path d="M32 15l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="#fff6d0"/></svg>`;
  }
  function nextGame() {
    el().querySelector('.tv-over').hidden = true;
    st.s = T.newGame(); st.game++; st.dice = []; st.used = []; st.hist = []; st.seqs = null; sel = null;
    // sonraki eli önceki eli kazanan başlatır
    st.turn = st.lastW === 1 ? 1 : 0;
    bumpTurn();
    st.phase = st.turn === 0 ? 'roll' : 'bot';
    paint(); save();
    if (st.turn === 1) botTurn();
  }

  function quit() {
    if (net) return netQuit();
    if (!st || st.phase === 'matchover') return close();
    const t = T.STAKES.find((x) => x.id === st.stake);
    const warn = t && t.entry ? ` ${fmt(t.entry)} çip giriş ücretin yanar.` : '';
    H().sheet(`<h3>Masadan kalk</h3><p>Maçı bırakırsan yenilmiş sayılırsın.${esc(warn)}</p>`, [['Vazgeç', '', null], ['Masadan kalk', 'red', () => {
      const prof = H().prof;
      if (prof.activeMatch && String(prof.activeMatch.key || '').startsWith('tavla:')) { H().P.abandonMatch(prof); H().save(); }
      store.del(SAVE);
      close();
    }]]);
  }
  // okeydeki oyun menüsünün aynısı: ses, müzik, düşük grafik, masa rengi, kurallar, sonuçlar, ara ver, masadan kalk
  function openMenu(b) {
    if (!H().gameMenu) return H().sheet('<h3>Tavla</h3>', [['Kurallar', '', rules], ['Masadan kalk', 'red', quit], ['Oyuna dön', 'gold', null]]);
    const t = st && T.STAKES.find((x) => x.id === st.stake);
    const sub = net ? `Online · Masa ${net.code}` : t ? `${t.name}${t.entry ? ' · ' + fmt(t.entry) + ' çip' : ''}` : '';
    H().gameMenu(b, { host: el().querySelector('.tv-play'), align: 'right', title: 'Tavla', sub, rules, results: scoreSheet,
      pause: net ? null : pause, leave: quit, onFelt: paint });
  }
  function scoreSheet() {
    if (!st) return;
    const bot = oppInfo(), prof = H().prof;
    const pm = T.pips(st.s, 0), pb = T.pips(st.s, 1);
    H().sheet(`<h3>Sonuçlar</h3><table class="kscore tv-scoretab"><thead><tr><th></th><th>${esc(prof.name)}</th><th>${esc(bot[0])}</th></tr></thead><tbody>
      <tr><td>Skor</td><td><b>${st.score[0]}</b></td><td><b>${st.score[1]}</b></td></tr>
      <tr><td>Kalan pip</td><td>${pm}</td><td>${pb}</td></tr>
      <tr><td>Toplanan taş</td><td>${st.s.off[0]}</td><td>${st.s.off[1]}</td></tr></tbody></table>
      <p class="note">${st.len > 1 ? `${st.len} sayılık maç, ${st.game}. el oynanıyor. ${st.len} sayıya ilk ulaşan kazanır.` : 'Tek ellik maç. Mars yapan iki kat alır.'}</p>`, [['Tamam', 'gold', null]], 'ksheet');
  }
  function pause() {
    // maç kayıtlı: Tavla kartına basınca kaldığın yerden devam eder
    save();
    close();
    H().toast('Maç kaydedildi. Tavla kartından devam edebilirsin.');
  }
  function rules() {
    H().sheet(`<h3>Tavla kuralları</h3><div class="tv-rules"><p><b>Amaç:</b> 15 taşını kendi evine (sağ alt çeyrek) getirip topla. Beyaz taşlar senin, saat yönünün tersine yürür.</p>
      <p><b>Zar:</b> İki zarı ayrı ayrı oynarsın. Çift gelirse dört hamle. Oynanabilecek en çok zarı oynamak zorunludur; yalnız biri oynanabiliyorsa büyük zar oynanır.</p>
      <p><b>Kapı ve kırma:</b> İki ya da daha çok taşın olduğu hane kapıdır, rakip oraya giremez. Tek taşa (açık) gelirsen kırarsın; kırık taş ortaya çıkar ve önce o girmelidir.</p>
      <p><b>Toplama:</b> Bütün taşların evdeyse toplamaya başlarsın. Büyük zarla, daha geride taşın yoksa en uzaktaki taş toplanır.</p>
      <p><b>Mars:</b> Rakip hiç taş toplamadan sen bitirirsen 2 sayı alırsın. Maç seçtiğin sayıya ulaşınca biter.</p>
      <p><b>Süre:</b> Her sıra ${TURN_SEC} saniyedir, kalan süre avatarın çevresindeki halkada görünür. Süre biterse zar atılır ve hamlen otomatik oynanır.</p></div>`, [['Tamam', 'gold', null]]);
  }


  /* ---------- online masa (arkadaşla) ----------
     Zarı ve hamlelerin doğruluğunu sunucu tutar. Telefon kendi gözünden tahtayı görür (kendi taşları beyaz, altta),
     sunucudan gelen olayları (zar, hamle) sırayla canlandırır, sonra sunucudaki durumu aynen alır. */
  function oppInfo() {
    const x = net && net.snap && net.snap.seats[1];
    if (!x) return BOTS[st && st.lvl] || BOTS.orta;
    const sub = x.bot ? 'Bilgisayar' : x.connected ? `${x.level}. seviye` : 'Bağlantı yok';
    return Object.assign([x.name, sub], { av: H().avatar ? H().avatar(x.name, 1, x.pic) : '' });
  }
  function stakeOk(t) {
    const P = H().P, prof = H().prof, lv = P.levelInfo(prof.xp).level;
    if (lv < t.minLevel) { H().toast(`${t.name} masası ${t.minLevel}. seviyede açılır.`); return false; }
    if (t.entry > prof.chips) { H().toast(`Çipin yetersiz. ${t.name} için ${fmt(t.entry)} çip gerekir.`); return false; }
    return true;
  }
  async function netCreate() {
    if (!N() || !N().available()) return H().toast('Online masalar internet sürümünde açılır.');
    const t = T.STAKES.find((x) => x.id === pick.stake) || T.STAKES[0];
    if (!stakeOk(t)) return;
    store.set('alaz.tavla.pick', pick);
    const r = await N().create('tavla', { len: pick.len, stake: t.id });
    if (r.error) return H().toast(r.error);
    netStart(r.code, r.token);
  }
  async function netJoin(code) {
    if (!N() || !N().available()) return H().toast('Online masalar internet sürümünde açılır.');
    if (!hostOk()) return;
    const r = await N().join('tavla', code);
    if (r.error) return H().toast(r.error);
    netStart(r.code, r.token);
  }
  function netStart(code, token) {
    netDrop();
    ensureDom();
    for (const id of ['login', 'menu', 'setup', 'lobby', 'game']) { const x = document.getElementById(id); if (x) x.hidden = true; }
    el().hidden = false;
    document.body.dataset.screen = 'tavla';
    el().querySelector('.tv-setup').hidden = true;
    st = null; sel = null;
    net = { code, lastN: -1, snap: null, pending: null, running: false, began: '', settled: '', shown: '', deadline: 0 };
    net.conn = N().connect('tavla', code, token, { snap: (x) => { if (net && net.code === code) { net.pending = x; drain(); } }, gone: netGone });
    net.chat = N().chat(el(), net.conn);
    net.tick = setInterval(() => { if (net) paintClock(); }, 1000);
    if (window.AlazVoice) {
      const wrap = el().querySelector('.net-chat');
      window.AlazVoice.attach({ key: 'tavla:' + code, send: (c, d) => net && net.conn.send(c, d), host: wrap, before: wrap && wrap.querySelector('.nc-btn'),
        hide: () => !!(net && net.snap && net.snap.options && net.snap.options.voice === false),
        seatEl: (abs, me, n) => el().querySelector(((abs - me + n) % n) === 0 ? '.tv-pl.me' : '.tv-pl.foe') });
    }
  }
  function netDrop() {
    if (!net) return;
    clearInterval(net.tick);
    if (window.AlazVoice) window.AlazVoice.detach();
    if (net.chat) net.chat.remove();
    net.conn.close();
    net = null;
  }
  function netGone() {
    if (!net) return;
    const prof = H().prof;
    // masa sunucuda yoksa (sunucu yeniden başladı) giriş ücreti iade edilir
    if (prof.activeMatch && String(prof.activeMatch.key || '').startsWith('tavla:on:' + net.code)) { H().P.refundMatch(prof); H().save(); }
    H().toast('Masa kapandı.');
    netDrop();
    st = null;
    setup();
  }
  async function drain() {
    if (!net || net.running) return;
    net.running = true;
    try {
      while (net && net.pending) {
        const snap = net.pending;
        net.pending = null;
        await applySnap(snap);
      }
    } catch (e) { console.error(e); }
    if (net) net.running = false;
  }
  const phaseOf = (snap) => {
    if (snap.status === 'roundEnd') return 'over';
    if (snap.status === 'matchEnd') return 'matchover';
    if (snap.turn !== 0) return 'bot';
    return snap.phase === 'move' ? 'move' : 'roll';
  };
  function fromSnap(snap) {
    return { s: snap.s, len: snap.options.len, score: snap.score.slice(), game: snap.game, turn: snap.turn, dice: snap.dice.slice(), used: snap.used.slice(),
      phase: phaseOf(snap), lvl: 'orta', stake: snap.options.stake, entry: snap.options.entry, hist: snap.canUndo ? [0] : [], open: null, online: true, match: snap.match };
  }
  // oyunun kendisini değiştiren alanlar: sohbet, tepki ya da bağlantı haberi gelince bunlar aynı kalır
  const gameKey = (snap) => JSON.stringify([snap.status, snap.match, snap.game, snap.turn, snap.phase, snap.dice, snap.used, snap.s, snap.canUndo, snap.score]);
  async function applySnap(snap) {
    const prevSel = sel, prevBusy = busy, prevKey = net.gkey, key = gameKey(snap);
    net.snap = snap;
    net.deadline = snap.timeLeft ? Date.now() + snap.timeLeft : 0;
    net.chat.update(snap, (seat, text) => bubble(seat, text));
    const box = el().querySelector('.tv-lobby');
    const maxN = snap.log.length ? snap.log[snap.log.length - 1].n : 0;
    if (snap.status === 'lobby') {
      st = null;
      el().querySelector('.tv-play').hidden = true;
      el().querySelector('.tv-over').hidden = true;
      box.hidden = false;
      const t = T.STAKES.find((x) => x.id === snap.options.stake) || T.STAKES[0];
      N().lobby(box, snap, { title: 'Online Tavla', rows: [['Masa', t.name], ['Giriş', t.entry ? fmt(t.entry) + ' çip' : 'Çipsiz'], ['Maç', snap.options.len > 1 ? snap.options.len + ' sayı' : 'Tek el'], ['Sesli sohbet', snap.options.voice === false ? 'Kapalı' : 'Açık']],
        botNote: 'Arkadaşın katılınca maçı başlat. İstersen bilgisayarla da başlatabilirsin.', soloOk: true }, { start: () => net.conn.send('start'), leave: netLeave });
      net.lastN = maxN;
      return;
    }
    box.hidden = true;
    if (!netEconomy(snap)) return;
    const fresh = !st || st.match !== snap.match;
    const gap = snap.log.length && snap.log[0].n > net.lastN + 1;
    net.gkey = key;
    // Yalnız sohbet, emoji ya da bağlantı haberi geldiyse: tahta aynı, seçili pul ve bekleyen hamle korunur
    if (!fresh && !gap && net.lastN >= 0 && prevKey === key) {
      for (const e of snap.log) {
        if (e.n <= net.lastN) continue;
        net.lastN = e.n;
        if (e.t === 'react') bubble(e.seat, e.emoji, true);
        else if (e.t === 'info' && e.seat !== 0) H().toast(e.text);
      }
      Object.assign(st, fromSnap(snap));
      busy = prevBusy;
      sel = prevSel !== null && isSource(prevSel) ? prevSel : null;
      paint();
      return;
    }
    if (fresh || gap || net.lastN < 0) {
      st = fromSnap(snap);
      el().querySelector('.tv-play').hidden = false;
      el().querySelector('.tv-over').hidden = true;
      // maçın ilk anı: açılış zarı gösterilir
      const op = fresh ? snap.log.find((e) => e.t === 'open' && e.game === 1 && e.n > net.lastN) : null;
      net.lastN = maxN;
      if (op && snap.game === 1 && snap.status === 'playing' && !snap.dice.length && snap.score[0] + snap.score[1] === 0) { await replay(op); st = fromSnap(snap); }
    } else {
      for (const e of snap.log) {
        if (e.n <= net.lastN) continue;
        net.lastN = e.n;
        await replay(e);
        if (!net) return;
      }
      Object.assign(st, fromSnap(snap));
    }
    sel = null;
    st.seqs = null;
    if (st.phase === 'move') prepareMoves();
    busy = false;
    paint();
    if (st.phase === 'move') autoSelect();
    if ((snap.status === 'roundEnd' || snap.status === 'matchEnd') && net.shown !== snap.match + ':' + snap.game) {
      net.shown = snap.match + ':' + snap.game;
      showNetOver(snap);
    }
    if (snap.status === 'playing') el().querySelector('.tv-over').hidden = true;
  }
  async function replay(e) {
    const opp = oppInfo()[0];
    busy = true;
    if (e.t === 'open') {
      st.phase = 'start'; st.turn = 0;
      await animRoll(() => { st.open = e.d.slice(); });
      paint();
      await sleep(900);
      el().querySelector('.tv-msg').textContent = e.starter === 0 ? 'Sen başlıyorsun' : `${opp} başlıyor`;
      await sleep(700);
      st.open = null;
    } else if (e.t === 'roll') {
      st.turn = e.p; st.phase = e.p === 0 ? 'move' : 'bot'; st.used = [];
      await animRoll(() => { st.dice = e.d.slice(); });
      st.dice = e.d[0] === e.d[1] ? [e.d[0], e.d[0], e.d[0], e.d[0]] : e.d.slice();
      paint();
      if (e.p === 0 && H().buzz) H().buzz(30);
    } else if (e.t === 'nomove') {
      H().toast(e.p === 0 ? 'Oynanacak hamle yok' : `${opp} oynayamıyor`);
      await sleep(1200);
    } else if (e.t === 'move') {
      st.turn = e.p;
      if (st.dice.length === 4) st.used.push(st.used.length);
      else { const j = st.dice.findIndex((d, k) => d === e.m.die && !st.used.includes(k)); if (j >= 0) st.used.push(j); }
      await playMove(e.m);
      await sleep(e.p === 0 ? 60 : 320);
    } else if (e.t === 'game') {
      el().querySelector('.tv-over').hidden = true;
      st.s = T.newGame(); st.dice = []; st.used = []; st.turn = e.starter;
      paint();
    } else if (e.t === 'over') {
      if (e.w === 0) chime();
    } else if (e.t === 'react') {
      bubble(e.seat, e.emoji, true);
    } else if (e.t === 'info' && e.seat !== 0 && net && net.snap) {
      H().toast(e.text);
    }
  }
  // oyuncunun yanında kısa mesaj ya da tepki balonu
  function bubble(seat, text, emoji) {
    const box = el().querySelector(seat === 0 ? '.tv-pl.me' : '.tv-pl.foe');
    if (!box) return;
    const b = document.createElement('span');
    b.className = 'tv-bubble' + (emoji ? ' emo' : '');
    b.textContent = text;
    box.appendChild(b);
    setTimeout(() => b.remove(), emoji ? 2200 : 4200);
  }
  // giriş ücreti maç başlarken düşer, sonuç maç bitince yazılır (okeyin online masası gibi)
  function netEconomy(snap) {
    const prof = H().prof, P = H().P, key = `tavla:on:${snap.code}:${snap.match}`;
    const entry = snap.options.entry || 0;
    if ((snap.status === 'playing' || snap.status === 'roundEnd') && net.began !== key) {
      net.began = key;
      if (entry && !(prof.activeMatch && prof.activeMatch.key === key)) {
        const t = T.STAKES.find((x) => x.id === snap.options.stake) || T.STAKES[0];
        if (!stakeOk(t)) { net.conn.send('leave'); N().forget('tavla'); netDrop(); st = null; setup(); return false; }
        if (prof.activeMatch) P.abandonMatch(prof);
        P.beginMatch(prof, entry, key);
        net.startedAt = Date.now();
        H().save();
        H().toast(`Giriş ücreti: ${fmt(entry)} çip`);
      }
    }
    if (snap.status === 'matchEnd' && snap.result && net.settled !== key) {
      net.settled = key;
      const won = snap.result.winner === 0, mult = snap.result.mult === 2 ? 2 : 1;
      net.res = null;
      if (prof.activeMatch && prof.activeMatch.key === key) {
        if (snap.result.reason === 'left' && won && Date.now() - (net.startedAt || 0) < 25000) { P.refundMatch(prof); net.res = { refund: true }; }
        else {
          net.res = T.settle(prof, H().P0, won, mult);
          if (net.res) H().record('tavlaSettle', [won, mult]);
        }
        H().save();
      } else if (!entry) {
        const pts = P.WEEK_POINTS.match + (won ? P.WEEK_POINTS.matchWin : 0);
        P.addWeekPoints(prof, pts); H().save();
      }
    }
    return true;
  }
  async function showNetOver(snap) {
    await sleep(600);
    if (!net) return;
    const w = snap.win ? snap.win.w : snap.result ? snap.result.winner : 0, pts = snap.win ? snap.win.pts : 0;
    const matchDone = snap.status === 'matchEnd', left = snap.result && snap.result.reason === 'left';
    const opp = oppInfo()[0], mars = pts === 2, res = net.res;
    const title = left ? (w === 0 ? 'Rakip masadan kalktı' : 'Masadan kalktın') : matchDone ? (w === 0 ? 'Maçı kazandın!' : 'Maçı kaybettin') : (w === 0 ? (mars ? 'Mars yaptın!' : 'Eli aldın') : (mars ? 'Mars oldun' : `${opp} eli aldı`));
    const chips = res && res.refund ? '<small>Maç hemen bittiği için giriş ücretin iade edildi.</small>'
      : res ? `<div class="tv-net ${res.net >= 0 ? 'up' : 'down'}"><i class="coin"></i><b>${res.net >= 0 ? '+' : '−'}${fmt(Math.abs(res.net))}</b></div><small>+${res.xp} XP · +${res.points} haftalık puan</small>` : '';
    const again = matchDone ? (snap.isHost ? '<button type="button" class="btn gold tv-again">Rövanş</button>' : '<small class="tv-wait">Rövanşı masa sahibi başlatır</small>') : '';
    const ov = el().querySelector('.tv-over');
    ov.innerHTML = `<div class="tv-card ${w === 0 ? 'win' : 'lose'}">
      <div class="tv-burst" aria-hidden="true"></div>
      <div class="tv-trophy" aria-hidden="true">${w === 0 ? trophySvg() : logoSvg()}</div>
      <h2>${esc(title)}</h2>
      <p>${left ? (w === 0 ? 'Maçı sen kazandın. ' : '') : `${mars ? '<span class="mars">MARS</span> ' : ''}${pts} sayı · `}Skor <b>${snap.score[0]}</b> – <b>${snap.score[1]}</b>${snap.options.len > 1 ? ` (${snap.options.len} sayılık maç)` : ''}</p>
      ${chips}
      <div class="tv-btns">${matchDone ? `<button type="button" class="btn tv-home">Masadan kalk</button>${again}` : '<button type="button" class="btn gold tv-next">Sonraki el</button>'}</div></div>`;
    ov.hidden = false;
  }
  async function netRoll() {
    if (!net || busy || !st || st.phase !== 'roll' || st.turn !== 0) return;
    st.phase = 'wait'; paint();
    const r = await net.conn.send('roll');
    if (r && !r.ok && r.error) { H().toast(r.error); if (st && st.phase === 'wait') { st.phase = 'roll'; paint(); } }
  }
  async function netTarget(to) {
    const path = paths().find((x) => x.to === to);
    if (!path || !net) return;
    busy = true; sel = null; paint();
    for (const m of path.moves) {
      const r = await net.conn.send('move', { move: { from: m.from, to: m.to, die: m.die } });
      if (!r || !r.ok) { if (r && r.error) H().toast(r.error); break; }
    }
    if (net && !net.running && !net.pending) busy = false;
  }
  function netUndo() { if (net && !busy && st && st.hist.length) { busy = true; net.conn.send('undo'); } }
  function netAgain() { if (net) { el().querySelector('.tv-over').hidden = true; net.conn.send('start'); } }
  function netQuit() {
    const snap = net.snap, live = snap && (snap.status === 'playing' || snap.status === 'roundEnd');
    const entry = snap ? snap.options.entry : 0;
    const warn = live ? `Maçı bırakırsan yenilmiş sayılırsın.${entry ? ` ${fmt(entry)} çip giriş ücretin yanar.` : ''}` : 'Masadan kalkmak istiyor musun?';
    H().sheet(`<h3>Masadan kalk</h3><p>${esc(warn)}</p>`, [['Vazgeç', '', null], ['Masadan kalk', 'red', netLeave]]);
  }
  function netLeave() {
    if (!net) return close();
    const prof = H().prof, snap = net.snap;
    const live = snap && (snap.status === 'playing' || snap.status === 'roundEnd');
    if (live && prof.activeMatch && String(prof.activeMatch.key || '').startsWith('tavla:on:')) { H().P.abandonMatch(prof); H().save(); }
    net.conn.send('leave');
    N().forget('tavla');
    close();
  }

  /* ---------- dokunma ---------- */
  function onClick(e) {
    const b = e.target.closest('button');
    if (b) {
      if (b.classList.contains('tv-back')) return close();
      if (b.dataset.stake) { if (b.dataset.lock) return H().toast(`Bu masa ${b.dataset.lock}. seviyede açılır.`); pick.stake = b.dataset.stake; return setup(); }
      if (b.dataset.len) { pick.len = Number(b.dataset.len); return setup(); }
      if (b.dataset.lvl) { pick.lvl = b.dataset.lvl; return setup(); }
      if (b.classList.contains('tv-go')) return startMatch();
      if (b.dataset.net === 'create') return netCreate();
      if (b.classList.contains('tv-roll')) { if (net) return netRoll(); if (st && st.phase === 'start') return doOpening(); return myRoll(); }
      if (b.classList.contains('tv-undo')) return net ? netUndo() : undo();
      if (b.classList.contains('tv-menu')) return openMenu(b);
      if (b.classList.contains('tv-next')) return net ? net.conn.send('next') : nextGame();
      if (b.classList.contains('tv-again')) { if (net) return netAgain(); el().querySelector('.tv-over').hidden = true; return startMatch(); }
      if (b.classList.contains('tv-home')) { if (net) return netLeave(); return close(); }
      return;
    }
    const h = e.target.closest('[data-hit]');
    if (!h || !st || busy || st.phase !== 'move' || st.turn !== 0) return;
    const v = h.dataset.hit;
    const pt = v === 'bar' ? T.BAR : v === 'off' ? T.OFF : Number(v);
    const tg = targets();
    if (sel !== null && tg.includes(pt)) return net ? netTarget(pt) : onTarget(pt);
    if (pt !== T.OFF && isSource(pt)) {
      // aynı taşa ikinci dokunuş: tek hedef varsa oraya oynar
      if (sel === pt && tg.length === 1) return net ? netTarget(tg[0]) : onTarget(tg[0]);
      sel = pt; paint(); return;
    }
    if (st.s.bar[0] && isSource(T.BAR)) { sel = T.BAR; paint(); H().toast('Önce kırılan pulunu oyuna sok'); return; }
    // oynayamayan kendi pulumuza dokunulduysa nedenini söyle
    if (pt !== T.OFF && pt !== T.BAR && st.s.b[pt] > 0) H().toast('Bu pul bu zarlarla oynayamıyor');
    sel = null; paint();
  }

  window.AlazTavlaUI = { open, close, joinCode: netJoin, isOpen: () => !!(el() && !el().hidden), state: () => st, busy: () => busy, sel: () => sel, net: () => net };
  document.addEventListener('click', (e) => {
    if (e.target.closest('#modeTavla, [data-open-tavla]')) { e.preventDefault(); open(); }
  });
})();
