const pw = require('playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (const eng of ['chromium', 'webkit']) {
  const b = await pw[eng].launch();
  for (const [w, h] of [[844, 390], [390, 844]]) {
    const pg = await b.newPage({ viewport: { width: w, height: h } });
    const errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
    await pg.goto('file://' + require('path').resolve('t/oyun.html')); await sleep(2500);
    await pg.evaluate(async () => { const q = (s) => document.querySelector(s); if (!q('#login').hidden) { q('#guestName').value = 'Batu'; q('#guestBtn').click(); } });
    await sleep(800);
    await pg.evaluate(() => { const p = JSON.parse(localStorage.getItem('okey.profile')); p.chips = 300000; localStorage.setItem('okey.profile', JSON.stringify(p)); localStorage.removeItem('okey.stake'); });
    await pg.reload(); await sleep(2500);
    await pg.evaluate(async () => { for (let i = 0; i < 6 && !document.querySelector('#overlay').hidden; i++) { const x = [...document.querySelectorAll('#sheet .buttons button')].pop(); if (x) x.click(); await new Promise((r) => setTimeout(r, 400)); } document.querySelector('#modeClassic').click(); });
    await sleep(800);
    const tags = await pg.evaluate(() => [...document.querySelectorAll('#stakes .stake')].map((e) => e.querySelector('b').textContent + ':' + e.querySelector('.tag').textContent));
    await pg.evaluate(() => document.querySelector('#stakes [data-stake="1"]').click()); await sleep(400);
    const r = await pg.evaluate(() => { const e = document.querySelector('#feeRange'); const b = e.getBoundingClientRect(); return { min: e.min, max: e.max, x: b.left, y: b.top, w: b.width, h: b.height, rot: document.body.classList.contains('rot') }; });
    const pt = (f) => r.rot ? [r.x + r.w / 2, r.y + r.h * f] : [r.x + r.w * f, r.y + r.h / 2];
    const vals = [];
    let [x, y] = pt(0.1); await pg.mouse.move(x, y); await pg.mouse.down();
    for (const f of [0.25, 0.5, 0.75]) { [x, y] = pt(f); await pg.mouse.move(x, y, { steps: 5 }); vals.push(await pg.evaluate(() => document.querySelector('#feeVal').textContent)); }
    await pg.mouse.up(); await sleep(300);
    const after = await pg.evaluate(() => [document.querySelector('#feeRange').value, document.querySelector('#feeVal').textContent, localStorage.getItem('okey.stake')]);
    // alt masa seçilebiliyor mu (Çaylak)
    await pg.evaluate(() => document.querySelector('#stakes [data-stake="0"]').click()); await sleep(300);
    const cay = await pg.evaluate(() => document.querySelector('#stakes [data-stake="0"]').classList.contains('on'));
    await pg.screenshot({ path: `out/${eng}-lobi-${w}x${h}.png` });
    console.log(eng, w + 'x' + h, JSON.stringify({ tags, r, vals, after, cay, errs }));
  }
  await b.close();
  }
})();
