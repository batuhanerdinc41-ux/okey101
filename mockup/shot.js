const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
(async () => {
  fs.mkdirSync('out', { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1000, height: 760 }, deviceScaleFactor: 2 });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('file://' + path.resolve('mockup/index.html'));
  await p.waitForTimeout(800);
  await p.screenshot({ path: 'out/ornek.png' });
  for (const id of ['r1', 'r2']) { const el = await p.$('#' + id); if (el) await el.screenshot({ path: `out/${id}.png` }); }
  fs.writeFileSync('out/errs.txt', errs.join('\n'));
  await b.close();
})();
