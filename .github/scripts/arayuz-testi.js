// Arayüz testi: menü, ayarlar, pencereler ve oyun masası telefon boyutlarında (yalnızca test için).
// Kullanım: node arayuz-testi.js <klasör>
const PW = require('playwright');
const ENGINE = process.env.ENGINE === 'webkit' ? 'webkit' : 'chromium';
const path = require('path');
const fs = require('fs');
const OUT = process.argv[2] || 'arayuz';
const SRC = fs.readFileSync('okey101-deneme.html', 'utf8');
fs.writeFileSync('arayuz-test.html', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">' + SRC);
const FILE = 'file://' + path.resolve('arayuz-test.html');
const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const UA = 'Mozilla/5.0 (Linux; Android 11; CPH2195) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SIZES = (process.env.SIZES || 'a54-800x360,a54nav-752x360,genis-915x412,tablet-1280x800').split(',').map((s) => {
  const [name, wh] = [s, s.split('-').pop()]; const [w, h] = wh.split('x').map(Number); return [name, w, h];
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (page, fn, arg) => page.evaluate(fn, arg).catch((e) => 'hata: ' + String(e).slice(0, 120));
const closeSheet = (page) => ev(page, async () => {
  const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 5 && !q('#overlay').hidden; i++) { const x = q('#sheet .x, #sheet [data-close], #sheet .close'); if (x) x.click(); else q('#overlay').click(); await sl(250); }
  if (!q('#overlay').hidden) q('#overlay').hidden = true;
});
// Görünen öğeler birbirinin üstüne biniyor mu (oyun masası)
const overlaps = (page, sels) => ev(page, (sels) => {
  const box = (s) => { const e = document.querySelector(s); if (!e || e.hidden || e.offsetParent === null) return null; const r = e.getBoundingClientRect(); return r.width && r.height ? r : null; };
  const out = [];
  for (let i = 0; i < sels.length; i++) for (let j = i + 1; j < sels.length; j++) {
    const a = box(sels[i]), b = box(sels[j]); if (!a || !b) continue;
    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ox > 2 && oy > 2) out.push(`${sels[i]} ∩ ${sels[j]} (${Math.round(ox)}x${Math.round(oy)})`);
  }
  const boxes = {}; for (const s of sels) { const r = box(s); if (r) boxes[s] = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }
  return { out, boxes };
}, sels);
const GAME = ['header .hbtns', '#ticker', '#pTop', '#roundInfo', '#pLeft', '#pRight', '#dTop', '#dLeft', '#dRight', '#dMe', '#table', '#rackWrap', 'footer .tools:first-child', 'footer .tools:last-child', '#indicator', '#deck'];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await PW[ENGINE].launch();
  const report = [];
  for (const [name, w, h] of SIZES) {
    const mobile = w < 1000 || /^iphone/.test(name);
    const ios = /^iphone/.test(name);
    const gap = +((name.match(/gap(\d+)/) || [])[1] || 0), ins = name.match(/ins(\d+)_(\d+)/);
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h + gap }, deviceScaleFactor: ios ? 3 : 2, isMobile: mobile, hasTouch: mobile, userAgent: ios ? UA_IOS : mobile ? UA : undefined });
    const page = await ctx.newPage();
    const errs = [], rep = { name };
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await page.addInitScript(() => { localStorage.setItem('okey.music', '0'); });
    // Ana ekran uygulaması benzetimi: sayfa (WebView) ekrandan 'gap' kadar kısa; ekran ölçüsü gerçek telefonunki
    if (/anaekran/.test(name)) await page.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
    // Güvenli alan benzetimi (Playwright env() veremiyor): üst/alt pay, uygulamanın kurallarıyla aynı eşleme
    if (ins) await page.addInitScript(([T, B]) => {
      document.addEventListener('DOMContentLoaded', () => {
        const st = document.createElement('style');
        st.textContent = `#stage{--sat:${T}px;--sar:0px;--sab:${B}px;--sal:0px} body.rot #stage{--sat:0px;--sar:${B}px;--sab:0px;--sal:${T}px}`
          + ` html.iosgap #stage{--sab:${Math.max(B, 20)}px} html.iosgap body.rot #stage{--sab:0px;--sar:${Math.max(B, 24)}px}`;
        document.head.appendChild(st);
      });
    }, [+ins[1], +ins[2]]);
    const shot = async (tag) => { await sleep(450); await page.screenshot({ path: `${OUT}/${name}-${tag}.png` }); };
    await page.goto(FILE + '?fxtest');
    await sleep(3200);
    await sleep(1800);
    await shot('00-giris');
    rep.giris = await ev(page, () => { const L = document.querySelector('#login'); if (!L || L.hidden) return 'giriş görünmüyor'; const out = [], b = (e) => e.getBoundingClientRect();
      for (const s of ['#login .panel', '#googleBtn', '#appleBtn', '#guestName', '#guestBtn', '#login .gift', '#logoImg']) { const e = document.querySelector(s); if (!e || e.offsetParent === null) { out.push(s + ' yok'); continue; } const r = b(e); out.push(s + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')); }
      return { W: innerWidth, H: innerHeight, kutular: out, kaydir: [L.scrollHeight, L.clientHeight] }; });
    await ev(page, async () => {
      const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
      if (!q('#login').hidden) { q('#guestName').value = 'Batu'; q('#guestBtn').click(); await sl(500); }
      for (let i = 0; i < 6 && !q('#overlay').hidden; i++) { const b = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (b) b.click(); await sl(500); }
    });
    await sleep(800);
    await shot('01-menu');
    if (ios) {
      rep.ilkKare = await ev(page, () => ({ ios: document.documentElement.classList.contains('ios'), rot: document.body.classList.contains('rot') }));
      rep.kaplama = await ev(page, () => {
        const r = document.querySelector('#stage').getBoundingClientRect(), W = innerWidth, gp = document.documentElement.classList.contains('iosgap'), H = gp ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scrH')) : innerHeight, disari = [];
        for (const s of ['#setBtn', '#meBtn', '#gemsBtn', '#modeClassic', '#modeTourney', '#modeRank', '#dockMe', '#dockRules']) {
          const e = document.querySelector(s); if (!e || e.offsetParent === null) continue;
          const b = e.getBoundingClientRect(); if (b.left < -1 || b.top < -1 || b.right > W + 1 || b.bottom > H + 1) disari.push(s + ' ' + [b.left, b.top, b.right, b.bottom].map(Math.round));
        }
        return { stage: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], ekran: [screen.width, screen.height], ic: [W, H],
          iosgap: gp, belge: document.documentElement.scrollHeight, kaydi: scrollY, disari };
      });
      if (/gap/.test(name)) await page.screenshot({ path: `${OUT}/${name}-01c-tamsayfa.png`, fullPage: true });
      await ev(page, () => { document.querySelector('#a2hsTip').hidden = false; });
      await shot('01b-ipucu');
      await ev(page, () => { document.querySelector('#a2hsTip').hidden = true; });
    }
    rep.menuScroll = await ev(page, () => { const m = document.querySelector('#menu'); return [m.scrollHeight, m.clientHeight, document.scrollingElement.scrollHeight, innerHeight]; });
    await ev(page, () => document.querySelector('#setBtn').click());
    await shot('02-ayarlar');
    rep.ayarlar = await ev(page, () => { const p = document.querySelector('#setPop'); const r = p.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), scrollH: p.scrollHeight, clientH: p.clientHeight, ih: innerHeight, ow: getComputedStyle(p).overflowY }; });
    await ev(page, () => document.querySelector('#setBtn').click());
    await sleep(200);
    for (const [tag, fn] of [['03-profil', () => document.querySelector('#meBtn').click()], ['04-market', () => document.querySelector('#gemsBtn').click()],
      ['05-turnuva', () => document.querySelector('#modeTourney').click()], ['06-siralama', () => document.querySelector('#modeRank').click()]]) {
      await ev(page, fn); await shot(tag); await closeSheet(page); await sleep(300);
    }
    // mağazadaki ıstaka önizlemeleri (3B)
    await ev(page, () => document.querySelector('#gemsBtn').click()); await sleep(300);
    await ev(page, () => { const b = document.querySelector('.mk-tabs [data-tab="rack"]'); b && b.click(); }); await sleep(400);
    await shot('04b-market-istaka'); await closeSheet(page); await sleep(300);
    await ev(page, () => document.querySelector('#modeClassic').click());
    await shot('07-masa-sec');
    // masa bekleme ekranı (online lobi) örnek verilerle
    const lob = (host) => ev(page, (host) => { if (!window.__fx || !window.__fx.lobby) return 'kanca yok';
      window.__fx.lobby({ code: '68879', me: host ? 0 : 2, host: 0, seats: [{ name: 'Batuhan', connected: true, level: 12, pic: 3 }, null, { name: 'Emre', bot: false, connected: true, level: 8, pic: -1 }, { name: 'Derya', bot: true, connected: true, level: 5, pic: 6 }],
        options: { rounds: 5, turnTime: 60, bot: 'kolay', stake: 0, table: -1, katlamali: false, esli: !host, hazard: true, yardimli: false }, chat: [] }); }, host);
    rep.lobi = await lob(true);
    await shot('07b-lobi');
    rep.lobiKutular = await ev(page, () => { const W = innerWidth, H = innerHeight, out = [], box = (e) => e.getBoundingClientRect();
      for (const s of ['#lobbyCode', '#share', '#seats .s0', '#seats .s1', '#seats .s2', '#seats .s3', '#seats .felt', '#opts', '#startBtn', '#lobbyChat', '#lobbyLeave', '.checks']) {
        const e = document.querySelector(s); if (!e || e.offsetParent === null) { out.push(s + ' görünmüyor'); continue; } const b = box(e);
        out.push(s + ' ' + [b.left, b.top, b.right, b.bottom].map(Math.round).join(',')); }
      return { W, H, kutular: out, lobiKaydir: [document.querySelector('#lobby').scrollHeight, document.querySelector('#lobby').clientHeight] }; });
    rep.lobiSecim = await ev(page, () => { const sent = []; const b = document.querySelector('#opts .seg[data-for="oBot"] button[data-v="zor"]'); document.querySelector('#opts').addEventListener('change', () => sent.push(document.querySelector('#oBot').value + '/' + document.querySelector('#oTime').value), { once: false });
      b.click(); document.querySelector('#opts .stepper[data-for="oTime"] button[data-d="1"]').click(); return { sent, bot: document.querySelector('#oBot').value, sure: document.querySelector('#opts .stepper[data-for="oTime"] output').textContent }; });
    await lob(false);
    await shot('07c-lobi-misafir');
    await ev(page, () => { if (window.__fx && window.__fx.lobbyOff) window.__fx.lobbyOff(); });
    rep.muzik = await ev(page, async () => { const sl = (ms) => new Promise((r) => setTimeout(r, ms)), b = document.querySelector('.musbtn'), m = window.__fx && window.__fx.music; if (!b || !m) return 'yok';
      const out = [m()]; b.click(); await sl(400); out.push(m()); b.click(); await sl(400); out.push(m()); return out; });
    rep.cark = await ev(page, () => window.__fx && window.__fx.wheel ? window.__fx.wheel() : 'yok');
    rep.arkadas = await ev(page, () => window.__fx && window.__fx.friends ? window.__fx.friends() : 'yok');
    if (rep.arkadas !== 'yok') {
      await ev(page, () => document.querySelector('#friendList .fr [data-act="rm"]').click());
      await shot('07d-arkadas-sil');
      rep.arkadasSil = await ev(page, async () => { const sl = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector(s), out = [];
        out.push('soru:' + !!q('#friendList .fr.ask') + ' kalan:' + window.__fx.friendN());
        q('#friendList [data-act="rm-no"]').click(); await sl(100); out.push('vazgeç kalan:' + window.__fx.friendN() + ' soru:' + !!q('#friendList .fr.ask'));
        q('#friendList .fr [data-act="rm"]').click(); await sl(100); q('#friendList [data-act="rm-yes"]').click(); await sl(100);
        out.push('sil kalan:' + window.__fx.friendN());
        const c = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (c) c.click(); return out; });
    }
    // oyuna gir: klasik, ilk uygun masa
    await ev(page, async () => {
      const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
      q('#practice').click(); await sl(600);
      if (!q('#overlay').hidden) { const c = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (c) c.click(); }
      for (let i = 0; i < 60 && q('#game').hidden; i++) await sl(150);
    });
    if (await ev(page, () => document.querySelector('#game').hidden)) {
      await ev(page, async () => {
        const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
        q('#setup').hidden = true; q('#menu').hidden = false; q('#modeTourney').click(); await sl(400);
        q('[data-id="gunluk"]').click(); await sl(400);
        [...document.querySelectorAll('#sheet .buttons button')].pop().click();
        for (let i = 0; i < 60 && q('#game').hidden; i++) await sl(150);
      });
    }
    await sleep(250); await page.screenshot({ path: `${OUT}/${name}-08a-dagitim.png` });
    await sleep(400); await page.screenshot({ path: `${OUT}/${name}-08b-dagitim.png` });
    await sleep(950);
    await ev(page, () => { const q = (s) => document.querySelector(s); if (!q('#overlay').hidden) { const b = q('#sheet .buttons button'); b && b.click(); } });
    await shot('08-oyun-basi');
    // ıstaka çerçeveleri: dört koltuğa farklı ıstaka giydir, görüntü al, taşma ölç
    for (const [tag, list] of [['08e-cerceve1', ['gold', 'buzul', 'alev', 'elmas']], ['08f-cerceve2', ['galaksi', 'elektrik', 'zumrut', 'gold']]]) {
      await ev(page, (l) => window.__fx && window.__fx.pk && window.__fx.pk(l), list); await sleep(700);
      await shot(tag);
      rep[tag] = await ev(page, () => [...document.querySelectorAll('[data-pk]')].map((e) => { const b = e.getBoundingClientRect(), m = e.querySelector('.pkem'), mb = m && m.getBoundingClientRect();
        return `${e.id || e.className.split(' ')[0]}:${e.dataset.pk} ${Math.round(b.left)},${Math.round(b.top)}-${Math.round(b.right)},${Math.round(b.bottom)} em:${mb ? Math.round(mb.top) + '/' + getComputedStyle(m).visibility : '-'}`; }));
    }
    await ev(page, () => window.__fx && window.__fx.pk && window.__fx.pk(null));
    // 3B ıstaka: her ıstaka görünümü yakından
    {
      const orig = await ev(page, () => document.querySelector('#rack').dataset.th);
      for (const th of ['ceviz', 'gold', 'buzul', 'alev', 'elmas', 'galaksi', 'elektrik', 'zumrut']) {
        await ev(page, (t) => { document.querySelector('#rack').dataset.th = t; }, th); await sleep(350);
        await page.locator('#rackWrap').screenshot({ path: `${OUT}/${name}-08i-istaka-${th}.png` }).catch(() => {});
      }
      await ev(page, (t) => { document.querySelector('#rack').dataset.th = t; }, orig);
      rep.istaka3b = await ev(page, () => { const r = document.querySelector('#rack'), a = getComputedStyle(r, '::after'), t = r.querySelector('.tile'), tb = t && t.getBoundingClientRect(), rb = r.getBoundingClientRect();
        return { th: r.dataset.th, after: a.backgroundImage.slice(0, 40), tasAlt: tb ? Math.round(tb.bottom - rb.top) : null, h: Math.round(rb.height), bg: getComputedStyle(r).backgroundImage.length }; });
    }
    for (const [tag, seat] of [['08g-dusunuyor-ust', 2], ['08h-dusunuyor-sag', 1]]) {
      await ev(page, (i) => window.__fx && window.__fx.think && window.__fx.think([i]), seat); await sleep(600);
      await shot(tag);
      rep[tag] = await ev(page, () => [...document.querySelectorAll('.player .think')].map((e) => { const b = e.getBoundingClientRect(); return `${e.closest('.player').id} ${Math.round(b.left)},${Math.round(b.top)}-${Math.round(b.right)},${Math.round(b.bottom)}`; }));
    }
    rep.dagitim = await ev(page, () => ({ kalanUcan: document.querySelectorAll('.dealfly').length, gizliTas: [...document.querySelectorAll('#rack .tile')].filter((t) => getComputedStyle(t).opacity !== '1').length, tas: document.querySelectorAll('#rack .tile').length }));
    rep.oyunBasi = await overlaps(page, GAME);
    rep.rot = await ev(page, () => document.body.classList.contains('rot'));
    // dokunma: ıstakadaki bir taşın ekrandaki ortasına dokun, seçilmeli; sonra boş bir yuvaya sürükle, yer değiştirmeli
    {
      const r = await ev(page, () => { const t = document.querySelector('#rack .tile[data-id]'); if (!t) return null; const b = t.getBoundingClientRect(); return { id: t.dataset.id, x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
      if (r && typeof r === 'object') {
        await page.touchscreen.tap(r.x, r.y); await sleep(250);
        const sel = await ev(page, (id) => !!document.querySelector(`#rack .tile.sel[data-id="${id}"]`), r.id);
        await sleep(200); await page.locator('#rackWrap').screenshot({ path: `${OUT}/${name}-08j-istaka-secili.png` }).catch(() => {});
        await page.touchscreen.tap(r.x, r.y); await sleep(250);
        const tgt = await ev(page, () => { const s = [...document.querySelectorAll('#rack .slot')].filter((x) => !x.children.length).pop(); if (!s) return null; const b = s.getBoundingClientRect(); return { slot: s.dataset.slot, x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
        let moved = null;
        if (tgt && typeof tgt === 'object') {
          await page.mouse.move(r.x, r.y); await page.mouse.down();
          for (let i = 1; i <= 8; i++) { await page.mouse.move(r.x + (tgt.x - r.x) * i / 8, r.y + (tgt.y - r.y) * i / 8); await sleep(30); if (i === 4) await page.screenshot({ path: `${OUT}/${name}-08k-tas-elde.png` }); }
          await page.mouse.up(); await sleep(300);
          moved = await ev(page, (a) => !!document.querySelector(`#rack .slot[data-slot="${a.slot}"] .tile[data-id="${a.id}"]`), { slot: tgt.slot, id: r.id });
        }
        rep.dokunma = { secildi: sel, suruklendi: moved };
      } else rep.dokunma = r;
    }
    // otomatik oyna: yerden çek, son taşı at; botlar per açsın
    const t0 = Date.now();
    let moves = 0;
    while (Date.now() - t0 < 55000) {
      const st = await ev(page, () => {
        const q = (s) => document.querySelector(s);
        if (!q('#overlay').hidden) { const b = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (b) b.click(); return 'sheet'; }
        if (q('#deck').classList.contains('hot')) return 'draw';
        if (q('footer').classList.contains('mine')) return 'play';
        return 'wait';
      });
      if (st === 'draw') { await page.tap('#deck .tile').catch(() => {}); moves++; }
      else if (st === 'play') {
        const tiles = await page.$$('#rack .tile:not(.wild)');
        if (tiles.length) { await tiles[tiles.length - 1].tap().catch(() => {}); await sleep(120); await page.tap('#discardBtn').catch(() => {}); moves++; }
      }
      await sleep(350);
      const fx = await ev(page, () => ({ open: !!document.querySelector('.openfx'), spark: !!document.querySelector('.spark'), fly: !!document.querySelector('.dealfly'), glow: !!document.querySelector('.meld.meldglow, .meld.meldglow2') }));
      if (fx && typeof fx === 'object') {
        rep.fx = rep.fx || { open: 0, spark: 0, fly: 0, glow: 0 };
        for (const k of Object.keys(rep.fx)) if (fx[k]) rep.fx[k]++;
        if (fx.open && rep.fx.open === 1) await page.screenshot({ path: `${OUT}/${name}-08c-acma-efekti.png` });
        if (fx.glow && rep.fx.glow === 1 && !fx.open) await page.screenshot({ path: `${OUT}/${name}-08d-isleme.png` });
      }
      const melds = await ev(page, () => document.querySelectorAll('#melds .meld').length);
      if (melds >= 6 && Date.now() - t0 > 20000) break;
    }
    rep.moves = moves;
    // sıra bana gelene kadar bekle (yerden çekme anı)
    for (let i = 0; i < 30; i++) { if (await ev(page, () => document.querySelector('#deck').classList.contains('hot'))) break; await sleep(300); }
    await shot('09-oyun-ortasi');
    // geri topla düğmesi sığıyor mu: bir an görünür yap
    await ev(page, () => { const b = document.querySelector('#undoBtn'); if (b) { b.hidden = false; b.dataset.peek = '1'; } });
    await shot('09b-geri-topla');
    await ev(page, () => { const b = document.querySelector('#undoBtn'); if (b && b.dataset.peek) { b.hidden = true; delete b.dataset.peek; } });
    // süre azalınca ıstaka kırmızı yanar
    for (let i = 0; i < 120; i++) { if (await ev(page, () => document.querySelector('#rack').classList.contains('hurry'))) break; await sleep(400); }
    rep.hurry = await ev(page, () => document.querySelector('#rack').classList.contains('hurry'));
    await page.screenshot({ path: `${OUT}/${name}-09d-sure-azaldi.png` });
    await ev(page, () => { const w = document.querySelector('#rack .tile.wild') || document.querySelector('#rack .tile'); if (window.__fx && w) window.__fx.sparkle(w); });
    await sleep(380); await page.screenshot({ path: `${OUT}/${name}-09e-okey-parilti.png` });
    // oyun içi menü: butonun altında açılır, masa rengi oradan seçilir
    await ev(page, () => document.querySelector('#menuBtn').click());
    await sleep(300); await page.screenshot({ path: `${OUT}/${name}-09i-oyun-menu.png` });
    rep.gamePop = await ev(page, () => {
      const p = document.querySelector('#gamePop'), b = document.querySelector('#menuBtn');
      if (!p || p.hidden) return 'kapalı';
      const r = p.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
      const hits = [...p.querySelectorAll('.setrow, .setline:not([hidden]), .setout')].filter((el) => { const q = el.getBoundingClientRect(); const x = q.left + q.width / 2, y = q.top + q.height / 2; const t = document.elementFromPoint(x, y); return !(t && p.contains(t)); }).map((el) => el.textContent.trim().slice(0, 14));
      return { inView: r.left >= -1 && r.top >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1, rect: [r.left, r.top, r.right, r.bottom].map(Math.round), vw, vh, covered: hits, sheet: !document.querySelector('#overlay').hidden, expanded: b.getAttribute('aria-expanded') };
    });
    await ev(page, () => { const s = document.querySelector('#gamePop .feltsw[data-felt="lacivert"]'); if (s) s.click(); });
    await sleep(250); await page.screenshot({ path: `${OUT}/${name}-09f-masa-lacivert.png` });
    rep.feltFromMenu = await ev(page, () => [document.documentElement.dataset.felt || 'yesil', document.querySelector('#gamePop').hidden ? 'kapandı' : 'açık']);
    await ev(page, () => document.querySelector('#middle').click());
    rep.gamePopClosed = await ev(page, () => document.querySelector('#gamePop').hidden);
    await ev(page, () => { const s = document.querySelector('#gamePop .feltsw[data-felt="yesil"]'); if (s) s.click(); });
    await ev(page, () => { if (window.__fx) window.__fx.levelFx(7); });
    await sleep(800); await page.screenshot({ path: `${OUT}/${name}-09g-seviye.png` });
    await ev(page, () => { if (window.__fx) window.__fx.confetti(1500); });
    await sleep(600); await page.screenshot({ path: `${OUT}/${name}-09h-konfeti.png` });
    await sleep(1800);
    rep.oyunOrtasi = await overlaps(page, GAME);
    rep.melds = await ev(page, () => document.querySelectorAll('#melds .meld').length);
    rep.vars = await ev(page, () => { const s = getComputedStyle(document.documentElement); return ['--W', '--H', '--Z', '--tw', '--tw0'].map((k) => k + '=' + s.getPropertyValue(k)).join(' '); });
    // el sonu ekranı: 4 oyuncunun eli ve ödül satırlarıyla örnek bir sonuç penceresi
    await ev(page, () => {
      const t = (n, c) => `<span class="tile c${c}"><b>${n}</b><i></i></span>`;
      const hand = (k) => Array.from({ length: k }, (_, i) => t((i % 13) + 1, i % 4)).join('');
      const row = (nm, k, lab, b, x, tot) => `<tr><td>${nm}<div class="hand">${hand(k)}</div></td><td>${lab}</td><td>${b}</td><td>${x}</td><td><b>${tot}</b></td></tr>`;
      const sh = document.querySelector('#sheet');
      sh.className = 'ressheet';
      sh.innerHTML = `<h2>Zeynep bitirdi!</h2><p class="note">Elden bitti (×2)</p><table><tr><th>Oyuncu</th><th></th><th>El</th><th>Ceza</th><th>Toplam</th></tr>`
        + row('Batu', 14, 'açtı', 38, '', 38) + row('Zeynep', 0, 'bitirdi', -202, '', -202) + row('Mehmet', 21, 'açamadı', 404, '101', 505) + row('Ayşe', 12, 'açtı', 52, '', 52)
        + `</table><div class="reward"><div class="rw down"><span>Kaybettin · masa ücreti</span><b>-3.500 çip</b></div><div class="rw"><span>Deneyim</span><b>+25 XP</b></div><div class="rw wk"><span>Haftalık puan</span><b>+12</b></div></div><p class="note">En az puan kazanır.</p><div class="buttons"><button class="btn">Masayı gör</button><button class="btn gold">Sonraki el</button></div>`;
      document.querySelector('#overlay').hidden = false;
    });
    await shot('09c-el-sonu');
    await ev(page, () => { const s = document.querySelector('#sheet'); const b = s.querySelector('.buttons').getBoundingClientRect(); window.__elSonu = { sheetBottom: Math.round(s.getBoundingClientRect().bottom), buttonsBottom: Math.round(b.bottom), scroll: s.scrollHeight - s.clientHeight, ih: innerHeight }; document.querySelector('#overlay').hidden = true; });
    await ev(page, () => document.querySelector('#menuBtn').click()); await shot('10-oyun-menu'); await closeSheet(page);
    await ev(page, () => document.querySelector('#chatBtn').click()); await shot('11-sohbet');
    rep.elSonu = await ev(page, () => window.__elSonu);
    report.push({ ...rep, errs });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(`${OUT}/rapor.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
})();
