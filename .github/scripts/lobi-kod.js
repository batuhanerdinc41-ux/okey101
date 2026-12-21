// Özel masa ekranı (masa kodu çubuğu) yalnızca görünüm denetimi: kod, düğmelerle çakışıyor mu?
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const [, , SRC_FILE, OUT] = process.argv;
fs.mkdirSync(OUT, { recursive: true });
const tmp = path.resolve('lk.html');
fs.writeFileSync(tmp, '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">' + fs.readFileSync(SRC_FILE, 'utf8'));
(async () => {
  const b = await chromium.launch(), rep = {};
  for (const [w, h] of [[780, 360], [800, 360], [720, 320], [892, 412]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 11; CPH2195) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    const p = await ctx.newPage();
    await p.goto('file://' + tmp); await p.waitForTimeout(1500);
    rep[w + 'x' + h] = await p.evaluate(() => {
      document.querySelectorAll('main.page').forEach((m) => { m.hidden = true; }); const sp = document.getElementById('splash'); if (sp) sp.remove();
      const l = document.querySelector('#lobby'); l.hidden = false;
      const c = document.querySelector('#lobbyCode'); c.textContent = '28135'; c.dataset.table = 'Usta Masa';
      document.body.click();
      return new Promise((r) => setTimeout(() => {
        const cr = c.getBoundingClientRect(), out = {};
        for (const id of ['callBtn', 'share']) { const e = document.getElementById(id).getBoundingClientRect(); out[id] = e.left < cr.right - 1 && e.right > cr.left && e.top < cr.bottom && e.bottom > cr.top ? 'ÇAKIŞIYOR' : 'ayrı'; }
        r(out);
      }, 700));
    });
    await p.screenshot({ path: `${OUT}/lobi-${w}x${h}.png` });
    await ctx.close();
  }
  fs.writeFileSync(`${OUT}/lobi-rapor.json`, JSON.stringify(rep, null, 1));
  console.log(JSON.stringify(rep));
  await b.close();
})();
