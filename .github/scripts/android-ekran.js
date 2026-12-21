// Android yatay telefon ekran denetimi (yalnızca test için): menü, pencereler, masa seçimleri ve oyunlar.
// Her ekranın görüntüsünü alır ve ekrandan taşan / kesilen düğmeleri listeler.
// Kullanım: node android-ekran.js <etiket> <html> ; SIZES="ad-GxY,..."
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const [, , LABEL, SRC_FILE] = process.argv;
const OUT = 'ekran-' + LABEL;
fs.mkdirSync(OUT, { recursive: true });
const SRC = fs.readFileSync(SRC_FILE, 'utf8');
const tmp = path.resolve(`ae-${LABEL}.html`);
fs.writeFileSync(tmp, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">' + SRC);
const UA = 'Mozilla/5.0 (Linux; Android 11; CPH2195) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SIZES = (process.env.SIZES || 'eski-720x320,orta-760x360,a-800x360,genis-892x412').split(',').map((s) => { const [w, h] = s.split('-').pop().split('x').map(Number); return [s, w, h]; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const report = {};
  for (const [name, w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await page.addInitScript(() => { localStorage.setItem('okey.music', '0'); localStorage.setItem('okey.lowfx', '1'); localStorage.setItem('okey.gfxv', '2'); });
    const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => 'hata: ' + String(e).slice(0, 160));
    const rep = report[name] = {};
    const check = () => ev(() => {
      const W = innerWidth, H = innerHeight, out = [];
      const scroller = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 1) return p; } return null; };
      for (const el of document.querySelectorAll('button, input, .btn, a.btn')) {
        if (el.offsetParent === null) continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
        const cut = r.bottom > H + 1 || r.right > W + 1 || r.top < -1 || r.left < -1;
        if (!cut) continue;
        const sc = scroller(el);
        const txt = (el.textContent || el.placeholder || el.getAttribute('aria-label') || el.id || el.className).trim().slice(0, 30);
        out.push(`${sc ? 'kaydırınca' : 'KESİK'}: "${txt}" ${[r.left, r.top, r.right, r.bottom].map(Math.round).join(',')}`);
      }
      return out;
    });
    const shot = async (tag) => { await sleep(600); await page.screenshot({ path: `${OUT}/${name}-${tag}.png` }); rep[tag] = await check(); };
    const closeSheet = () => ev(async () => { const q = (s) => document.querySelector(s); for (let i = 0; i < 4 && !q('#overlay').hidden; i++) { const b = [...document.querySelectorAll('#sheet .buttons button')][0]; if (b) b.click(); else q('#overlay').hidden = true; await new Promise((r) => setTimeout(r, 300)); } });
    await page.goto('file://' + tmp);
    await sleep(4500);
    await ev(async () => {
      const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
      if (q('#login') && !q('#login').hidden) { q('#guestName').value = 'Batu'; q('#guestBtn').click(); await sl(600); }
      for (let i = 0; i < 6 && !q('#overlay').hidden; i++) { const b = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (b) b.click(); await sl(500); }
    });
    await shot('01-menu');
    await ev(() => document.querySelector('#chipsBtn').click()); await shot('02-cip'); await closeSheet();
    await ev(() => document.querySelector('#gemsBtn').click()); await shot('03-market-elmas');
    await ev(() => { const b = document.querySelector('[data-tab="chips"]'); b && b.click(); }); await shot('03b-market-cip'); await closeSheet();
    await ev(() => document.querySelector('#dockDaily').click()); await shot('04-gunluk'); await closeSheet();
    await ev(() => document.querySelector('#setBtn').click()); await shot('05-ayarlar'); await ev(() => document.querySelector('#setBtn').click());
    await ev(() => document.querySelector('#modeTourney').click()); await shot('06-turnuva'); await closeSheet();
    // online bölümleri görünsün diye (yalnızca görünüm)
    await ev(() => { window.AlazHost.OFFLINE = false; });
    await ev(() => document.querySelector('#modeTavla').click()); await shot('07-tavla-masa');
    await ev(() => { const s = document.querySelector('.tv-setup'); if (s) s.scrollTop = 9999; }); await shot('07b-tavla-masa-alt');
    await ev(() => { window.AlazHost.OFFLINE = true; const b = document.querySelector('.tv-go'); b && b.click(); }); await sleep(2500); await shot('08-tavla-oyun');
    await ev(() => { const s = document.querySelector('#stage'); location.reload(); });
    await sleep(4500);
    await ev(() => { window.AlazHost.OFFLINE = false; document.querySelector('#modeKart').click(); }); await shot('09-dortrenk-masa');
    await ev(() => { window.AlazHost.OFFLINE = true; const b = document.querySelector('.kgo'); b && b.click(); }); await sleep(2500); await shot('10-dortrenk-oyun');
    await ev(() => location.reload()); await sleep(4500);
    await ev(() => document.querySelector('#modeClassic').click()); await shot('11-klasik-masa');
    await ev(async () => { const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms)); q('#practice').click(); await sl(800);
      if (!q('#overlay').hidden) { const c = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (c) c.click(); }
      for (let i = 0; i < 60 && q('#game').hidden; i++) await sl(150); });
    await sleep(3000); await shot('12-okey-oyun');
    rep.hatalar = errs;
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(`${OUT}/rapor.json`, JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
})();
