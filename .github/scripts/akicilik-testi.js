// Zayıf telefon benzetimi (işlemci 6 kat yavaş, 914x411, Android): menüde ve botlu oyunda
// ne kadar iş yapıldığını ve kaç karenin geciktiğini ölçer. Yalnızca test için.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const [, , label, srcFile, lowfx] = process.argv;
const SRC = fs.readFileSync(srcFile, 'utf8');
const tmp = path.resolve(`akicilik-${label}.html`);
fs.writeFileSync(tmp, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">' + SRC);
const UA = 'Mozilla/5.0 (Linux; Android 11; CPH2195) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 914, height: 411 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true, userAgent: UA });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.addInitScript((lf) => {
    // izle: güçlü telefon gibi görünür (8 çekirdek, 8 GB), ayar seçilmemiş: kare ölçer kasmayı görüp düşük grafiği açmalı
    if (lf === 'izle') {
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
      Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
    } else if (lf !== 'auto') { localStorage.setItem('okey.lowfx', lf); localStorage.setItem('okey.gfxv', '2'); }
    localStorage.setItem('okey.music', '0');
    window.__frames = []; window.__long = [];
    let last = performance.now();
    const loop = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: true }); } catch {}
  }, lowfx);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto('file://' + tmp);
  await sleep(3000);
  await page.evaluate(async () => {
    const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
    if (!q('#login').hidden) { q('#guestName').value = 'Batu'; q('#guestBtn').click(); await sl(400); }
    for (let i = 0; i < 6 && !q('#overlay').hidden; i++) { const b = q('#sheet .buttons button'); if (b) b.click(); await sl(500); }
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const window_ = async (ms, act) => {
    await page.evaluate(() => { window.__frames = []; window.__long = []; });
    const a = await metrics();
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (act) await act(); else await sleep(500); }
    const b = await metrics();
    const fr = await page.evaluate(() => ({ f: window.__frames, l: window.__long }));
    const d = (k) => Math.round((b[k] - a[k]) * 1000);
    const secs = ms / 1000;
    return {
      sureSn: secs,
      isMs: d('TaskDuration'), betikMs: d('ScriptDuration'), yerlesimMs: d('LayoutDuration'), stilMs: d('RecalcStyleDuration'),
      yerlesimSayisi: b.LayoutCount - a.LayoutCount, stilSayisi: b.RecalcStyleCount - a.RecalcStyleCount,
      kare: fr.f.length, takilanKare50: fr.f.filter((x) => x > 50).length, takilanKare100: fr.f.filter((x) => x > 100).length,
      uzunIs: fr.l.length, uzunIsMs: Math.round(fr.l.reduce((s, x) => s + x, 0)),
    };
  };
  const out = { label, lite: await page.evaluate(() => document.documentElement.classList.contains('lite')) };
  out.menu = await window_(10000);
  await page.evaluate(async () => {
    const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
    q('#modeTourney').click(); await sl(600);
    document.querySelector('[data-id="gunluk"]').click(); await sl(600);
    [...document.querySelectorAll('#sheet .buttons button')].pop().click();
    for (let i = 0; i < 80 && q('#game').hidden; i++) await sl(150);
    await sl(1500);
    if (!q('#overlay').hidden) { const b = q('#sheet .buttons button'); b && b.click(); }
  });
  let moves = 0;
  // Sıra bende olunca: yerden çek, sonra son taşı at
  const play = async () => {
    const st = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      if (!q('#overlay').hidden) { const b = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (b) b.click(); return 'sheet'; }
      if (q('#deck').classList.contains('hot')) return 'draw';
      if (!q('#discardBtn').disabled || q('footer').classList.contains('mine')) return 'play';
      return 'wait';
    });
    if (st === 'draw') { await page.tap('#deck .tile').catch(() => {}); moves++; }
    else if (st === 'play') {
      const tiles = await page.$$('#rack .tile:not(.wild)');
      if (tiles.length) { await tiles[tiles.length - 1].tap().catch(() => {}); await sleep(150); await page.tap('#discardBtn').catch(() => {}); moves++; }
    }
    await sleep(400);
  };
  out.oyun = await window_(30000, play);
  out.oyun.benimHamle = moves;
  out.liteSonunda = await page.evaluate(() => document.documentElement.classList.contains('lite'));
  out.hatalar = errs;
  await page.screenshot({ path: `akicilik-${label}.png` });
  await browser.close();
  fs.writeFileSync(`akicilik-${label}.json`, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
})();
