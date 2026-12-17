const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
(async () => {
  fs.mkdirSync('out', { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 960, height: 940 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('file://' + path.resolve('mockup/lobi.html'));
  await p.waitForTimeout(1500);
  const fit = await p.evaluate(() => [...document.querySelectorAll('.screen')].map(s => {
    const sb = s.getBoundingClientRect(); const bad = [];
    s.querySelectorAll('*').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && (r.bottom > sb.bottom - 4 || r.right > sb.right - 4)) bad.push(e.className + ' ' + Math.round(r.bottom - sb.bottom)); });
    s.querySelectorAll('.card,.name,.meta,.stake,.win,.hzline').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) bad.push('taşma ' + e.className + ' ' + e.textContent.slice(0, 20)); });
    return s.id + ': ' + (bad.slice(0, 12).join(' | ') || 'sığıyor');
  }));
  errs.push(...fit);
  await p.screenshot({ path: 'out/ornek.png', fullPage: true });
  for (const id of ['r1', 'r2']) { const el = await p.$('#' + id); if (el) await el.screenshot({ path: `out/${id}.png` }); }
  fs.writeFileSync('out/errs.txt', errs.join('\n'));
  await b.close();
})();
