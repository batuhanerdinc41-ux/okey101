/* Lobi: açık masalar, çevrimiçi oyuncular, masa davetleri, canlı davet kutusu (node test-lobi.js)
   Kendi sunucusunu boş bir geçici klasörle açar, iş bitince kapatır. */
'use strict';
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const P = require('./profile.js');

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lobi-'));
process.env.PORT = '0';
const server = require('./server.js');

(async () => {
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const post = async (p, b) => { const r = await fetch(new URL(p, base), { method: 'POST', body: JSON.stringify(b) }); const j = await r.json(); j._s = r.status; return j; };
  async function player(name) {
    const local = P.newProfile({ name, uid: 'u' + name.toLowerCase() + Math.random().toString(36).slice(2, 10) });
    const acc = await post('api/account', { uid: local.uid, local });
    ok(acc.key, 'hesap açıldı ' + name);
    const me = { uid: local.uid, key: acc.key, name, fc: P.friendCode(local.uid), friends: [] };
    me.presence = (extra) => post('api/presence', Object.assign({ uid: me.uid, key: me.key, name, level: 1, friends: me.friends }, extra || {}));
    await me.presence();
    return me;
  }
  // canlı davet kutusunu dinle
  function listen(t) {
    const got = [], ctl = new AbortController();
    (async () => {
      try {
        const r = await fetch(new URL('inbox?t=' + t, base), { signal: ctl.signal });
        const dec = new TextDecoder(); let buf = '';
        for await (const ch of r.body) {
          buf += dec.decode(ch, { stream: true }); let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const blk = buf.slice(0, i); buf = buf.slice(i + 2);
            const ev = (blk.match(/^event: (.+)$/m) || [])[1], d = (blk.match(/^data: (.+)$/m) || [])[1];
            if (ev && d) got.push({ ev, d: JSON.parse(d) });
          }
        }
      } catch {}
    })();
    return { got, stop: () => ctl.abort() };
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const ali = await player('Ali'), ayse = await player('Ayse'), can = await player('Can'), deniz = await player('Deniz');

  // Ali herkese açık bir okey masası kurar, Can kodla (gizli) bir masa kurar
  const t1 = await post('api/create', { uid: ali.uid, name: 'Ali', options: { yardimli: true } });
  const t2 = await post('api/create', { uid: can.uid, name: 'Can', options: { open: false } });
  const tv = await post('api/create', { uid: deniz.uid, name: 'Deniz', game: 'tavla', options: {} });
  ok(t1.code && t2.code && tv.code, 'masalar kuruldu');
  // masalar listede yalnız bağlı biri varken görünür
  const es = [];
  for (const [code, token] of [[t1.code, t1.token], [t2.code, t2.token], [tv.code, tv.token]]) {
    const ctl = new AbortController(); es.push(ctl);
    fetch(new URL(`events?code=${code}&token=${token}`, base), { signal: ctl.signal }).then((r) => r.body.getReader().read()).catch(() => {});
  }
  await wait(250);
  let L = await post('api/tables', { uid: ayse.uid });
  ok(L.tables.some((t) => t.code === t1.code && t.game === 'okey' && t.space && t.host === 'Ali'), 'açık okey masası listede');
  ok(!L.tables.some((t) => t.code === t2.code), 'kodla açılan masa listede yok');
  ok(L.tables.some((t) => t.code === tv.code && t.game === 'tavla'), 'tavla masası listede');
  ok(L.stats && typeof L.stats.online === 'number' && L.stats.play && L.stats.open, 'sayılar');
  const again = await post('api/tables', { uid: ayse.uid });
  ok(again._s === 429, 'liste çok sık istenemez');
  await wait(1600);
  L = await post('api/tables', { uid: ayse.uid, game: 'tavla' });
  ok(L.tables.length === 1 && L.tables[0].game === 'tavla', 'oyuna göre süzme');
  ok(L.tables[0].seats.every((s) => !s || !('token' in s)), 'koltuk anahtarı sızmaz');

  // çevrimiçi oyuncular: Ayşe listede, Ali kendini görmez
  let O = await post('api/online', { uid: ali.uid, key: ali.key, code: t1.code });
  ok(O.players.some((p) => p.uid === ayse.uid && p.can && p.st === 'menu'), 'Ayşe çevrimiçi ve davet edilebilir');
  ok(!O.players.some((p) => p.uid === ali.uid), 'kendini görmez');
  ok(O.players.some((p) => p.uid === can.uid && p.st === 'masa'), 'masadaki oyuncu "masada" görünür');
  ok((await post('api/online', { uid: ali.uid, key: 'yanlis' }))._s === 401, 'anahtarsız liste yok');

  // Ayşe canlı kutuyu açar, Ali davet eder
  const ib = await post('api/inbox/open', { uid: ayse.uid, key: ayse.key });
  ok(ib.t && Array.isArray(ib.invites), 'kutu anahtarı');
  const box = listen(ib.t);
  await wait(200);
  ok((await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: 'yok', to: ayse.uid }))._s === 403, 'masada olmayan davet edemez');
  const inv = await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: ayse.uid });
  ok(inv.ok && inv.live, 'davet gitti (canlı)');
  await wait(200);
  const ev = box.got.find((x) => x.ev === 'invite');
  ok(ev && ev.d.code === t1.code && ev.d.from.name === 'Ali' && !ev.d.fromUid, 'davet anında geldi, gönderenin kimliği sızmadı');
  ok((await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: ayse.uid }))._s === 429, 'aynı oyuncuya üst üste davet yok');
  // presence yanıtında da bekleyen davet var (canlı bağlantı yoksa)
  const pr = await ayse.presence();
  ok(pr.invites.length === 1 && pr.stats, 'presence davetleri de taşır');
  // kabul: masa kodu döner, Ali'ye not gider
  const aliBox = listen((await post('api/inbox/open', { uid: ali.uid, key: ali.key })).t);
  await wait(200);
  const acc = await post('api/invite/answer', { uid: ayse.uid, key: ayse.key, id: ev.d.id, accept: true });
  ok(acc.ok && acc.code === t1.code && acc.game === 'okey', 'kabul edilen davetin masası');
  await wait(200);
  ok(aliBox.got.some((x) => x.ev === 'note' && /kabul/.test(x.d.text)), 'gönderen kabulü öğrendi');
  ok((await post('api/invite/answer', { uid: ayse.uid, key: ayse.key, id: ev.d.id, accept: true }))._s === 410, 'aynı davet iki kez kullanılmaz');

  // davetleri kapatan oyuncuya davet gitmez; yalnız arkadaştan alan
  await deniz.presence({ inv: 'off' });
  ok((await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: deniz.uid }))._s === 403, 'davet kapalı');
  await deniz.presence({ inv: 'friends' });
  const r2 = await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: deniz.uid });
  ok(r2._s === 403 && /arkadaş/.test(r2.error), 'yalnız arkadaştan');
  // engellenen oyuncu listede görünmez, davet edemez
  await can.presence({ blk: [ali.fc] });
  await wait(1600);
  O = await post('api/online', { uid: ali.uid, key: ali.key });
  ok(!O.players.some((p) => p.uid === can.uid), 'engelleyen listede yok');
  ok((await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: can.uid }))._s === 403, 'engelleyene davet yok');
  // çevrimiçi görünmeyi kapatan listede yok
  await ayse.presence({ vis: false });
  await wait(1600);
  O = await post('api/online', { uid: ali.uid, key: ali.key });
  ok(!O.players.some((p) => p.uid === ayse.uid), 'görünmez oyuncu listede yok');
  // reddetme: gönderene not, ayrıca "bir daha sorma" davetleri kapatır
  await deniz.presence({ inv: 'all' });
  await wait(100);
  const i3 = await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: deniz.uid });
  ok(i3.ok && !i3.live, 'canlı kutusu kapalı oyuncuya da davet bekler');
  const dp = await deniz.presence();
  ok(dp.invites.length === 1, 'davet presence ile geldi');
  ok((await post('api/invite/answer', { uid: deniz.uid, key: deniz.key, id: dp.invites[0].id, accept: false, inv: 'off' })).ok, 'reddetti ve davetleri kapattı');
  await wait(200);
  ok(aliBox.got.some((x) => x.ev === 'note' && /katılmıyor/.test(x.d.text)), 'gönderen reddi öğrendi');
  ok((await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: deniz.uid }))._s === 403, 'kapattıktan sonra davet yok');
  // hız sınırı: dakikada en çok 8 davet
  const many = [];
  for (let i = 0; i < 9; i++) many.push(await player('Kisi' + i));
  let sent = 0, limited = 0;
  for (const p of many) { const r = await post('api/invite', { uid: ali.uid, key: ali.key, code: t1.code, token: t1.token, to: p.uid }); if (r.ok) sent++; else if (r._s === 429) limited++; }
  ok(sent + 2 <= 8 + 2 && limited >= 1, 'dakikalık davet sınırı');

  box.stop(); aliBox.stop(); for (const c of es) c.abort();
  console.log(`${n} lobi testi geçti.`);
  server.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
