/* Botlu masanın sunucuda baştan sona oynandığı deneme: `node test-solo-e2e.js http://localhost:3456/`
   (sunucu BOT_DELAY=5 ile açık olmalı). Çipin yalnızca sunucunun sonucu ile değiştiğini doğrular. */
'use strict';
const assert = require('assert');
const P = require('./profile.js');
const base = process.argv[2] || 'http://localhost:3456/';
const post = async (p, b) => (await fetch(new URL(p, base), { method: 'POST', body: JSON.stringify(b) })).json();

(async () => {
  const local = P.newProfile({ name: 'Deneme', uid: 'uE2E' + Date.now().toString(36).slice(-8) });
  const acc = await post('api/account', { uid: local.uid, local });
  const key = acc.key, c0 = acc.profile.chips;
  const solo = await post('api/solo', { uid: local.uid, key, name: 'Deneme', options: { stake: 1000, table: 0, rounds: 1, yardimli: true } });
  assert.ok(solo.code && solo.token, 'masa açılmalı: ' + JSON.stringify(solo));
  assert.strictEqual(solo.profile.chips, c0 - 1000);
  // telefondan sonuç yazma denemesi işe yaramaz
  const cheat = await post('api/act', { uid: local.uid, key, acts: [{ f: 'beginMatch', a: [1000, 'X'] }, { f: 'settleMatch', a: [{ totals: [-900, 1, 2, 3], me: 0 }] }] });
  assert.strictEqual(cheat.results[1], null);
  // masada izin verilmeyen komutlar
  const bad = await post('api/cmd', { code: solo.code, token: solo.token, cmd: 'options', options: { stake: 0 } });
  assert.strictEqual(bad.ok, false);
  const ctl = new AbortController();
  const r = await fetch(new URL(`events?code=${solo.code}&token=${solo.token}`, base), { signal: ctl.signal });
  const dec = new TextDecoder(); let buf = '', last = null, busy = false, moves = 0;
  const t0 = Date.now();
  for await (const ch of r.body) {
    buf += dec.decode(ch, { stream: true }); let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const blk = buf.slice(0, i); buf = buf.slice(i + 2);
      const d = blk.split('\n').find((l) => l.startsWith('data:'));
      if (d) last = JSON.parse(d.slice(5));
    }
    if (!last) continue;
    if (last.status === 'matchEnd' && last.reward && last.reward.reward && last.reward.reward.match) break;
    const g = last.game;
    if (!busy && g && g.phase === 'playing' && g.turn === last.me) {
      busy = true; moves++;
      const a = g.stage === 'draw' ? { type: 'drawDeck' } : { type: 'discard', tileId: g.hand[g.hand.length - 1] && (g.hand[g.hand.length - 1].id ?? g.hand[g.hand.length - 1]) };
      post('api/cmd', { code: solo.code, token: solo.token, cmd: 'action', action: a }).finally(() => { busy = false; });
    }
    if (Date.now() - t0 > 240000) throw new Error('maç bitmedi, son durum ' + last.status);
  }
  ctl.abort();
  const rw = last.reward.reward;
  const after = await post('api/act', { uid: local.uid, key, acts: [] });
  console.log('hamle', moves, 'toplam', last.totals.join(','), 'sonuç', JSON.stringify({ won: rw.match.won, place: rw.match.place, net: rw.match.net }), 'çip', c0, '->', after.profile.chips);
  assert.strictEqual(after.profile.chips, c0 + rw.match.net, 'çip yalnızca sunucunun sonucu kadar değişmeli');
  assert.strictEqual(after.profile.activeMatch, null);
  // masa bitince kalk: hesap değişmez
  await post('api/cmd', { code: solo.code, token: solo.token, cmd: 'leave' });
  const fin = await post('api/act', { uid: local.uid, key, acts: [] });
  assert.strictEqual(fin.profile.chips, after.profile.chips);
  console.log('botlu masa sunucu denemesi geçti.');
})().catch((e) => { console.error(e); process.exit(1); });
