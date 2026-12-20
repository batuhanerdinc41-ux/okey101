/* Online oyun sunucusu — hiçbir ek paket gerektirmez: `node server.js` */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const https = require('https');
const Room = require('./room.js');
const { TavlaRoom, KartRoom } = require('./games-room.js');
const Profile = require('./profile.js');
const Accounts = require('./accounts.js');
const accounts = Accounts.create();

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const rng = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32;

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/onizleme': ['onizleme.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/engine.js': ['engine.js', 'text/javascript; charset=utf-8'],
  '/bot.js': ['bot.js', 'text/javascript; charset=utf-8'],
  '/room.js': ['room.js', 'text/javascript; charset=utf-8'],
  '/profile.js': ['profile.js', 'text/javascript; charset=utf-8'],
  '/kart.css': ['kart.css', 'text/css; charset=utf-8'],
  '/kart-engine.js': ['kart-engine.js', 'text/javascript; charset=utf-8'],
  '/kart.js': ['kart.js', 'text/javascript; charset=utf-8'],
  '/tavla.js': ['tavla.js', 'text/javascript; charset=utf-8'],
  '/tavla-ui.js': ['tavla-ui.js', 'text/javascript; charset=utf-8'],
  '/tavla.css': ['tavla.css', 'text/css; charset=utf-8'],
  '/oyun-online.js': ['oyun-online.js', 'text/javascript; charset=utf-8'],
  '/oyun-online.css': ['oyun-online.css', 'text/css; charset=utf-8'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
  '/logo.webp': ['logo.webp', 'image/webp'],
  '/icon-180.png': ['icon-180.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/apple-touch-icon.png': ['icon-180.png', 'image/png'],
};

function newCode() {
  let code;
  do code = String(crypto.randomInt(10000, 100000));
  while (rooms.has(code));
  return code;
}

/* SESLİ SOHBET ANAHTARI: şimdilik kapalı. Açmak için ortam değişkeni SESLI_SOHBET=1
   (istemcide oyun-online.js içindeki ALAZ_SESLI_SOHBET de true olmalı). Kapalıyken her masa sesli sohbetsiz açılır,
   eski sürümden gelen sesli sohbet istekleri reddedilir. */
const SESLI_SOHBET = process.env.SESLI_SOHBET === '1';
const noVoice = (o) => (SESLI_SOHBET ? o : Object.assign({}, o, { voice: false }));
/* Sesli sohbet: ses sunucudan geçmez, oyuncular arasında doğrudan (WebRTC) gider. Sunucu yalnızca
   kimlerin sesli sohbeti açtığını duyurur ve bağlantı kurulurken gereken kısa mesajları ilgili oyuncuya iletir. */
function voiceSet(room) { if (!room.voice) room.voice = new Set(); return room.voice; }
function voiceSend(room) {
  const v = voiceSet(room);
  const n = room.size || room.seats.length;
  for (const [res, token] of room.clients) {
    const seat = room.seatOf(token);
    if (seat >= 0) res.write(`event: voice\ndata: ${JSON.stringify({ me: seat, n, on: [...v].filter((x) => room.seatOf(room.seats[x] && room.seats[x].token) === x) })}\n\n`);
  }
}
function voiceOff(room, seat) {
  const v = voiceSet(room);
  if (v.delete(seat)) voiceSend(room);
}
function voiceCmd(room, seat, body) {
  const v = voiceSet(room);
  if (!SESLI_SOHBET) return { ok: false, error: 'Sesli sohbet şimdilik kapalı.' };
  if (room.options && room.options.voice === false) return { ok: false, error: 'Bu masada sesli sohbet kapalı.' };
  if (body.cmd === 'voice') {
    const on = !!body.on;
    if (on && !v.has(seat)) { if (v.size >= 4) return { ok: false, error: 'Sesli sohbette en çok 4 kişi olabilir.' }; v.add(seat); voiceSend(room); }
    else if (!on && v.has(seat)) { v.delete(seat); voiceSend(room); }
    return { ok: true };
  }
  // rtc: bağlantı kurma mesajı (teklif, cevap, ağ adresi); yalnızca ikisi de sesli sohbetteyse iletilir
  const to = Number(body.to);
  if (!Number.isInteger(to) || to === seat || !v.has(seat) || !v.has(to)) return { ok: false };
  const data = JSON.stringify({ from: seat, d: body.data });
  if (data.length > 16000) return { ok: false };
  for (const [res, token] of room.clients) if (room.seatOf(token) === to) res.write(`event: rtc\ndata: ${data}\n\n`);
  return { ok: true };
}

function broadcast(room) {
  for (const [res, token] of room.clients) {
    const seat = room.seatOf(token);
    if (seat >= 0) res.write(`data: ${JSON.stringify(room.snapshot(seat))}\n\n`);
  }
}

function createRoom(options, extra) {
  extra = extra || {};
  const room = new Room({
    code: extra.code || newCode(),
    options,
    rng,
    botNames: extra.botNames,
    autoNext: extra.autoNext,
    ...(Number(process.env.BOT_DELAY) > 0 ? { botDelay: Number(process.env.BOT_DELAY) } : {}),
    newToken: () => crypto.randomBytes(16).toString('hex'),
    onChange: (r) => { broadcast(r); if (r.solo) soloWatch(r); },
  });
  room.clients = new Map();
  rooms.set(room.code, room);
  return room;
}

/* Botlu masa sunucuda: taşları sunucu dağıtır, botları sunucu oynatır, el sonucunu hesaba sunucu yazar.
   Telefon yalnızca kendi hamlesini gönderir ve masayı gösterir. */
// Online tavla ve Dört Renk masası
function createGameRoom(kind, options) {
  const R = kind === 'tavla' ? TavlaRoom : KartRoom;
  const room = new R({
    code: newCode(), options, rng,
    ...(Number(process.env.BOT_DELAY) > 0 ? { botDelay: Number(process.env.BOT_DELAY) } : {}),
    newToken: () => crypto.randomBytes(16).toString('hex'),
    onChange: (r) => broadcast(r),
  });
  room.clients = new Map();
  rooms.set(room.code, room);
  return room;
}
const GAME_NAMES = { okey: 'okey', tavla: 'tavla', kart: 'Dört Renk' };

function soloWatch(room) {
  const g = room.game, st = room.status;
  if (!g || !g.result || (st !== 'roundEnd' && st !== 'matchEnd')) return;
  const key = room.round + '|' + room.history.length;
  if (room.solo.handled.has(key)) return;
  room.solo.handled.add(key);
  const s = room.snapshot(0);
  accounts.soloHand(room.solo.uid, room.code, s).then((x) => {
    if (!x) return;
    room.solo.reward = { key, reward: x.reward, missions: x.missions, badges: x.badges, profile: x.profile };
    if (st === 'matchEnd') room.solo.settled = true;
    broadcast(room);
  }).catch((e) => console.error('solo', e));
}
function soloClose(room, refund) {
  if (!room || !room.solo) return;
  const playing = room.game && !room.solo.settled;
  room.destroy();
  rooms.delete(room.code);
  for (const [res] of room.clients) { try { res.end(); } catch {} }
  if (playing) accounts.soloEnd(room.solo.uid, room.code, refund).catch((e) => console.error('solo', e));
}

const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 150000) { reject(new Error('çok büyük')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}') || {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

/* ---------- oyuncular, arkadaşlar, Google girişi (bellekte tutulur) ---------- */
const GOOGLE_ID = process.env.GOOGLE_CLIENT_ID || '';
const users = new Map();    // uid -> { uid, fc, name, level, seen, code, friends:Set }
const fcIndex = new Map();  // 'ABCD-EFGH' -> uid
const requests = new Map(); // uid -> bekleyen arkadaşlık istekleri [{ uid, name, fc, level }]
const accepted = new Map(); // uid -> kabul edilen istekler (istek atana bildirilir)
const board = new Map();    // uid -> { uid, name, level, pts, key, at } haftalık sıralama (telefonlar puanlarını gönderdikçe dolar)

function boardUpdate(u, week) {
  const key = Profile.weekKey(Date.now());
  if (!week || week.key !== key) return;
  const pts = Math.min(Profile.WEEK_MAX, Math.max(0, Math.floor(Number(week.pts) || 0)));
  if (!pts) return;
  const old = board.get(u.uid);
  if (!old && board.size >= 50000) return;
  board.set(u.uid, { uid: u.uid, name: u.name, level: u.level, pic: u.pic, pts, key, at: old && old.pts === pts ? old.at : Date.now() });
}
function boardView(uid) {
  const key = Profile.weekKey(Date.now());
  for (const [id, x] of board) if (x.key !== key) board.delete(id);
  const list = Profile.rankBoard([...board.values()]);
  const rank = list.findIndex((x) => x.uid === uid) + 1;
  return {
    key, left: Profile.weekLeft(Date.now()), total: list.length, rank,
    top: list.slice(0, 50).map((x, i) => ({ r: i + 1, name: x.name, level: x.level, pic: x.pic === undefined ? -1 : x.pic, pts: x.pts, me: x.uid === uid })),
  };
}

// Masada görünen seviye ve arkadaş kodu (kod, oyuncunun kimliğinden sunucuda türetilir)
function seatInfo(b) {
  const uid = String(b.uid || '');
  return { level: Number(b.level) || 1, pic: Profile.cleanPic(b.pic), fc: /^[A-Za-z0-9_-]{6,40}$/.test(uid) ? Profile.friendCode(uid) : '',
    fr: Profile.cleanFrame(b.fr), rk: Profile.cleanRack(b.rk), bd: Profile.cleanBadges(b.bd) };
}
function touchUser(b) {
  const uid = String(b.uid || '');
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(uid)) return null;
  let u = users.get(uid);
  if (!u) {
    if (users.size >= 20000) return null;
    u = { uid, fc: Profile.friendCode(uid), friends: new Set(), code: '' };
    users.set(uid, u);
    fcIndex.set(u.fc, uid);
  }
  u.name = Profile.cleanName(b.name) || 'Oyuncu';
  u.level = Math.min(99, Math.max(1, Number(b.level) | 0 || 1));
  u.pic = Profile.cleanPic(b.pic);
  u.seen = Date.now();
  return u;
}

function forgetUser(uid) {
  const u = users.get(uid);
  if (u && fcIndex.get(u.fc) === uid) fcIndex.delete(u.fc);
  users.delete(uid); requests.delete(uid); accepted.delete(uid); board.delete(uid);
}

// Gizlilik sayfası: iletişim e-postası Render'daki CONTACT_EMAIL ayarından gelir
const CONTACT = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}$/.test(String(process.env.CONTACT_EMAIL || '').trim()) ? String(process.env.CONTACT_EMAIL).trim() : '';
const LEGAL = { '/gizlilik': 'gizlilik.html', '/privacy': 'gizlilik.html', '/gizlilik.html': 'gizlilik.html', '/kosullar': 'kosullar.html', '/terms': 'kosullar.html', '/kosullar.html': 'kosullar.html' };
function privacyPage(html) {
  if (CONTACT) return html.split('{{EPOSTA}}').join(CONTACT);
  return html.replace(/<p data-contact>[\s\S]*?<\/p>\n?/g, '').replace('<h2>İletişim</h2>\n', '').replace('<h2>Contact</h2>\n', '');
}

function verifyGoogle(credential) {
  return new Promise((resolve) => {
    const req = https.get('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential), { timeout: 6000 }, (r) => {
      let d = '';
      r.on('data', (c) => { d += c; if (d.length > 20000) r.destroy(); });
      r.on('end', () => {
        try {
          const j = JSON.parse(d);
          const ok = r.statusCode === 200 && j.aud === GOOGLE_ID && j.sub && String(j.email_verified) === 'true' && Number(j.exp) * 1000 > Date.now();
          resolve(ok ? j : null);
        } catch { resolve(null); }
      });
      r.on('error', () => resolve(null));
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

function command(room, seat, body) {
  switch (body.cmd) {
    case 'action': return room.act(seat, body.action);
    case 'start': return room.start(seat);
    case 'next': return room.next(seat);
    case 'options': return room.setOptions(seat, body.options || {});
    case 'react': room.react(seat, body.emoji); return { ok: true };
    case 'chat': room.chat(seat, body.text, body.channel); return { ok: true };
    case 'gift': return room.gift(seat, body.to, body.id);
    case 'sit': return room.sit(seat, body.seat);
    case 'autoAdd': return room.autoAdd(seat);
    case 'leave': room.leave(seat); return { ok: true };
    default: return { ok: false, error: 'Bilinmeyen komut.' };
  }
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');

  if (req.method === 'GET' && url.pathname === '/events') {
    const room = rooms.get(url.searchParams.get('code'));
    const token = url.searchParams.get('token');
    const seat = room ? room.seatOf(token) : -1;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    });
    if (seat < 0) return res.end('event: gone\ndata: {}\n\n');
    res.write('retry: 1500\n\n');
    room.clients.set(res, token);
    const beat = setInterval(() => res.write(': ping\n\n'), 15000);
    req.on('close', () => {
      clearInterval(beat);
      room.clients.delete(res);
      const s = room.seatOf(token);
      if (s >= 0 && ![...room.clients.values()].includes(token)) { room.setConnected(s, false); voiceOff(room, s); }
    });
    if (SESLI_SOHBET) { const v = voiceSet(room); res.write(`event: voice\ndata: ${JSON.stringify({ me: seat, n: room.size || room.seats.length, on: [...v] })}\n\n`); }
    room.seats[seat].connected = true;
    room.changed();
    return;
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    let body;
    try { body = await readBody(req); } catch { return json(res, 400, { error: 'Geçersiz istek.' }); }

    // Hesabı doğrulanan oyuncunun adı, seviyesi ve haftalık puanı sunucudaki kayıttan alınır
    if ((url.pathname === '/api/presence' || url.pathname === '/api/leaderboard') && body.key) {
      const pr = await accounts.peek(body.uid, body.key);
      if (pr) Object.assign(body, { name: pr.name, level: Profile.levelInfo(pr.xp).level, pic: pr.pic, week: pr.week });
    }
    if (url.pathname === '/api/presence') {
      const u = touchUser(body);
      if (!u) return json(res, 400, { error: 'Geçersiz oyuncu.' });
      u.code = /^\d{5}$/.test(String(body.code)) ? String(body.code) : '';
      boardUpdate(u, body.week);
      u.friends = new Set((Array.isArray(body.friends) ? body.friends : []).slice(0, 50).map(String));
      const out = {};
      for (const fid of u.friends) {
        const f = users.get(fid);
        if (!f || !f.friends.has(u.uid)) continue; // karşılıklı arkadaşlık gerekir
        const room = f.code && rooms.get(f.code);
        out[fid] = { on: Date.now() - f.seen < 45000, name: f.name, level: f.level, pic: f.pic === undefined ? -1 : f.pic, room: room && (room.kind ? room.hasSpace() : room.humans().length < 4) ? f.code : '', game: room ? room.kind || 'okey' : '' };
      }
      const got = accepted.get(u.uid) || [];
      accepted.delete(u.uid);
      const bv = board.has(u.uid) ? boardView(u.uid) : null;
      return json(res, 200, { friends: out, requests: requests.get(u.uid) || [], accepted: got, rank: bv ? bv.rank : 0 });
    }
    if (url.pathname === '/api/leaderboard') {
      const u = touchUser(body);
      if (!u) return json(res, 400, { error: 'Geçersiz oyuncu.' });
      boardUpdate(u, body.week);
      return json(res, 200, boardView(u.uid));
    }
    if (url.pathname === '/api/friend/add') {
      const me = touchUser(body);
      if (!me) return json(res, 400, { error: 'Geçersiz oyuncu.' });
      const n = Profile.normCode(body.target);
      const target = n.length === 8 ? users.get(fcIndex.get(n.slice(0, 4) + '-' + n.slice(4))) : null;
      if (!target) return json(res, 404, { error: 'Bu kodla oyuncu bulunamadı. Arkadaşın uygulamayı bir kez açmış olmalı.' });
      if (target.uid === me.uid) return json(res, 400, { error: 'Bu senin kendi kodun.' });
      if (me.friends.has(target.uid) && target.friends.has(me.uid)) return json(res, 200, { ok: true, already: true, name: target.name });
      const mine = requests.get(me.uid) || [];
      const back = mine.findIndex((x) => x.uid === target.uid);
      if (back >= 0) {   // karşı taraf zaten istek atmışsa direkt arkadaş olunur
        mine.splice(back, 1);
        requests.set(me.uid, mine);
        me.friends.add(target.uid); target.friends.add(me.uid);
        const got = accepted.get(target.uid) || [];
        got.push({ uid: me.uid, name: me.name, fc: me.fc, level: me.level, pic: me.pic });
        accepted.set(target.uid, got.slice(-30));
        return json(res, 200, { ok: true, friend: { uid: target.uid, name: target.name, fc: target.fc, level: target.level, pic: target.pic === undefined ? -1 : target.pic } });
      }
      const list = requests.get(target.uid) || [];
      if (!list.some((x) => x.uid === me.uid)) {
        if (list.length >= 30) return json(res, 429, { error: 'Bu oyuncunun istek kutusu dolu.' });
        list.push({ uid: me.uid, name: me.name, fc: me.fc, level: me.level, pic: me.pic });
        requests.set(target.uid, list);
      }
      return json(res, 200, { ok: true, pending: true, name: target.name });
    }
    if (url.pathname === '/api/friend/respond') {
      const me = touchUser(body);
      if (!me) return json(res, 400, { error: 'Geçersiz oyuncu.' });
      const list = requests.get(me.uid) || [];
      const k = list.findIndex((x) => x.uid === String(body.target));
      if (k < 0) return json(res, 200, { ok: true });
      const [req] = list.splice(k, 1);
      requests.set(me.uid, list);
      if (body.accept) {
        const other = users.get(req.uid);
        me.friends.add(req.uid);
        if (other) other.friends.add(me.uid);
        const got = accepted.get(req.uid) || [];
        got.push({ uid: me.uid, name: me.name, fc: me.fc, level: me.level, pic: me.pic });
        accepted.set(req.uid, got.slice(-30));
      }
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/api/auth/google') {
      if (!GOOGLE_ID) return json(res, 503, { error: 'Google girişi bu sunucuda henüz açık değil.' });
      const cred = typeof body.credential === 'string' && body.credential.length < 4000 ? body.credential : '';
      const j = cred && await verifyGoogle(cred);
      if (!j) return json(res, 401, { error: 'Google girişi doğrulanamadı. Tekrar dene.' });
      const r = await accounts.linkGoogle({ sub: j.sub, name: j.given_name || j.name, email: j.email || '' }, body);
      return json(res, r.status, r.body);
    }
    // Hesap: aç / işlemleri uygula / çark / kod / reklam
    const ACCOUNT_API = { '/api/account': 'open', '/api/act': 'act', '/api/wheel': 'wheel', '/api/promo': 'promo', '/api/ad/start': 'adStart', '/api/ad/claim': 'adClaim', '/api/account/delete': 'remove', '/api/buy': 'buy', '/api/report': 'report', '/api/reports': 'reports' };
    if (ACCOUNT_API[url.pathname]) {
      try {
        const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
        const r = await accounts[ACCOUNT_API[url.pathname]](body, ip);
        if (url.pathname === '/api/account/delete' && r.status === 200) forgetUser(String(body.uid || ''));
        return json(res, r.status, r.body);
      } catch (e) {
        console.error('hesap', e);
        return json(res, 503, { error: 'Hesap sunucusuna şu an ulaşılamıyor. Biraz sonra tekrar dene.', retry: true });
      }
    }
    if (url.pathname === '/api/create') {
      if (rooms.size >= 500) return json(res, 503, { error: 'Sunucu dolu, biraz sonra dene.' });
      if (body.game === 'tavla' || body.game === 'kart') {
        const gr = createGameRoom(body.game, noVoice(body.options || {}));
        const j = gr.join(body.name, '', seatInfo(body));
        return json(res, 200, { code: gr.code, token: j.token, game: gr.kind });
      }
      const room = createRoom(noVoice(body.options || {}));
      const j = room.join(body.name, '', seatInfo(body));
      return json(res, 200, { code: room.code, token: j.token });
    }
    if (url.pathname === '/api/solo') {
      if (rooms.size >= 500) return json(res, 503, { error: 'Sunucu dolu, biraz sonra dene.' });
      const code = newCode();
      let r;
      try { r = await accounts.soloStart(body, code); }
      catch (e) { console.error('solo', e); return json(res, 503, { error: 'Hesap sunucusuna şu an ulaşılamıyor. Biraz sonra tekrar dene.', retry: true }); }
      if (r.status !== 200) return json(res, r.status, r.body);
      const room = createRoom(r.body.options, { code, botNames: r.body.botNames, autoNext: 0 });
      room.solo = { uid: String(body.uid), handled: new Set(), reward: null, settled: false };
      const j = room.join(body.name, '', seatInfo(body));
      room.start(j.seat);
      return json(res, 200, { code: room.code, token: j.token, profile: r.body.profile, paid: r.body.paid });
    }
    if (url.pathname === '/api/solo/gone') {
      // telefon masayı bulamadı (sunucu yeniden başladı): masa sunucuda gerçekten yoksa giriş ücreti iade edilir
      const code = String(body.code || '').replace(/\D/g, '').slice(0, 5);
      if (!code || rooms.has(code) || !(await accounts.peek(body.uid, body.key))) return json(res, 200, { refund: 0 });
      const n = await accounts.soloEnd(String(body.uid), code, true).catch(() => 0);
      const p = await accounts.peek(body.uid, body.key);
      return json(res, 200, { refund: n || 0, profile: p });
    }
    const room = rooms.get(String(body.code));
    if (!room) return json(res, 404, { error: 'Masa bulunamadı. Kodu kontrol et.', gone: true });
    if (room.solo && room.seatOf(body.token) < 0) return json(res, 404, { error: 'Masa bulunamadı. Kodu kontrol et.', gone: true });
    if (url.pathname === '/api/join') {
      const want = body.game === 'tavla' || body.game === 'kart' ? body.game : 'okey', kind = room.kind || 'okey';
      if (want !== kind) return json(res, 409, { error: `Bu kod bir ${GAME_NAMES[kind]} masasının. ${kind === 'okey' ? 'Okey menüsünden' : kind === 'tavla' ? 'Tavla ekranından' : 'Dört Renk ekranından'} katıl.`, game: kind });
      const j = room.join(body.name, body.token, seatInfo(body));
      return j.error ? json(res, 409, j) : json(res, 200, { code: room.code, token: j.token });
    }
    if (url.pathname === '/api/cmd') {
      const seat = room.seatOf(body.token);
      if (seat < 0) return json(res, 403, { error: 'Bu masada değilsin.', gone: true });
      if (room.solo && body.cmd === 'leave') { soloClose(room, false); return json(res, 200, { ok: true }); }
      if (room.solo && ['options', 'sit', 'start'].includes(body.cmd)) return json(res, 200, { ok: false, error: 'Bu masada yapılamaz.' });
      if (body.cmd === 'voice' || body.cmd === 'rtc') return json(res, 200, voiceCmd(room, seat, body));
      if (body.cmd === 'options' && body.options) body.options = noVoice(body.options);
      if (body.cmd === 'leave') voiceOff(room, seat);
      return json(res, 200, room.kind ? room.command(seat, body) : command(room, seat, body));
    }
    return json(res, 404, { error: 'Yok.' });
  }

  if (req.method === 'GET' && url.pathname === '/api/config') return json(res, 200, { google: GOOGLE_ID, buy: accounts.buyReady(), buyIos: accounts.buyIosReady() });
  if (url.pathname === '/healthz') return json(res, 200, { ok: true, version: (process.env.RENDER_GIT_COMMIT || 'yerel').slice(0, 7), rooms: rooms.size, accounts: accounts.info() });

  if (req.method === 'GET' && LEGAL[url.pathname]) {
    return fs.readFile(path.join(__dirname, LEGAL[url.pathname]), 'utf8', (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(privacyPage(data));
    });
  }
  const file = FILES[url.pathname];
  if (req.method === 'GET' && file) {
    return fs.readFile(path.join(__dirname, file[0]), (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Bulunamadı');
}

// Android uygulaması oyunu telefondan açar (https://localhost) ve sunucuya buradan bağlanır
const APP_ORIGINS = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost']);
const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && APP_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }
  handle(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});

// Boş kalan masaları temizle
setInterval(() => {
  for (const [code, room] of rooms)
    if (!room.clients.size && Date.now() - room.touched > 2 * 3600 * 1000) {
      if (room.solo) { soloClose(room, false); continue; }
      room.destroy();
      rooms.delete(code);
    }
  for (const [uid, u] of users)
    if (Date.now() - u.seen > 24 * 3600 * 1000) { users.delete(uid); if (fcIndex.get(u.fc) === uid) fcIndex.delete(u.fc); requests.delete(uid); accepted.delete(uid); }
}, 600000).unref();

server.listen(PORT, () => {
  console.log(`101 Okey çalışıyor: http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || [])
      if (i.family === 'IPv4' && !i.internal) console.log(`Telefondan (aynı Wi-Fi): http://${i.address}:${PORT}`);
});

// Render yeni sürüm açarken eskisini kapatır: bekleyen hesap kayıtları önce yazılır
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { accounts.flush().finally(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });

module.exports = server;
