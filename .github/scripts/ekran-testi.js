// Oyun ekranını farklı telefon boyutlarında açıp ekran görüntüsü alır (yalnızca test için).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = process.argv[2] || 'ekran';
// Deneme dosyasında başlık etiketleri yok: telefondaki gibi görünür alan etiketi eklenir
const SRC = fs.readFileSync('okey101-deneme.html', 'utf8');
fs.writeFileSync('ekran-test.html', '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">' + SRC);
const FILE = 'file://' + path.resolve('ekran-test.html');
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SIZES = [
  ['telefon-800x360', 800, 360, true],
  ['buyuk-yazi-692x320', 692, 320, true],
  ['kucuk-640x300', 640, 300, true],
  ['genis-915x412', 915, 412, true],
  ['dik-360x780', 360, 780, true],
  ['tablet-1280x800', 1280, 800, true],
  ['bilgisayar-1366x768', 1366, 768, false],
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const report = [];
  for (const [name, w, h, mobile] of SIZES) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile,
      userAgent: mobile ? UA_ANDROID : undefined,
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await page.addInitScript(() => {
      window.__vw = [];
      const rec = (t) => window.__vw.push(t + ':' + window.innerWidth + 'x' + window.innerHeight + '/' + document.documentElement.clientWidth);
      rec('başlangıç');
      document.addEventListener('DOMContentLoaded', () => rec('dom'));
      window.addEventListener('load', () => { rec('load'); setTimeout(() => rec('2sn'), 2000); });
    });
    await page.goto(FILE);
    await sleep(2500);
    await page.evaluate(async () => {
      const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
      if (!q('#login').hidden) { q('#guestName').value = 'Batu'; q('#guestBtn').click(); await sl(400); }
    });
    await page.screenshot({ path: `${OUT}/${name}-1-menu.png` });
    await page.evaluate(async () => {
      const q = (s) => document.querySelector(s), sl = (ms) => new Promise((r) => setTimeout(r, ms));
      q('#modeTourney').click(); await sl(300);
      document.querySelector('[data-id="gunluk"]').click(); await sl(300);
      [...document.querySelectorAll('#sheet .buttons button')].pop().click();
      for (let i = 0; i < 50 && q('#game').hidden; i++) await sl(100);
      await sl(1200);
      if (!q('#overlay').hidden) { const b = q('#sheet .buttons button'); b && b.click(); }
      // birkaç el oynansın ki masaya per açılsın
      const room = window.__room;
      if (room) { room.botDelay = 1; }
    });
    await sleep(1500);
    await page.screenshot({ path: `${OUT}/${name}-2-oyun.png` });
    // taşlar birbirine giriyor mu: ıstakadaki taşların kutuları üst üste biniyor mu
    const info = await page.evaluate(() => {
      const ts = [...document.querySelectorAll('#rack .tile')].map((t) => t.getBoundingClientRect());
      let overlap = 0;
      for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
        const a = ts[i], b = ts[j];
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1 && oy > 1) overlap++;
      }
      const g = document.querySelector('#game');
      const st = getComputedStyle(document.documentElement);
      const sw = screen.width;
      const wide = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > window.innerWidth + 2; })
        .slice(0, 8).map((e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + [...e.classList].join('.')) + ':' + Math.round(e.getBoundingClientRect().right));
      return { vw: window.__vw, screen: sw + 'x' + screen.height, wide, tiles: ts.length, overlap, tw: st.getPropertyValue('--tw'), Z: st.getPropertyValue('--Z'), W: st.getPropertyValue('--W'), H: st.getPropertyValue('--H'),
        scroll: g.scrollHeight > g.clientHeight + 1 || g.scrollWidth > g.clientWidth + 1, lite: document.body.classList.contains('lite') };
    });
    report.push({ name, ...info, errs });
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(`${OUT}/rapor.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
})();
