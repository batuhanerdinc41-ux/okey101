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
  '/lobi.js': ['lobi.js', 'text/javascript; charset=utf-8'],
  '/lobi.css': ['lobi.css', 'text/css; charset=utf-8'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
  '/app-ads.txt': ['app-ads.txt', 'text/plain; charset=utf-8'],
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
// Uygulamadaki Google girişi (iPhone) kendi istemci kimliğiyle gelebilir: GOOGLE_IOS_CLIENT_ID
const GOOGLE_IOS_ID = process.env.GOOGLE_IOS_CLIENT_ID || '';
const GOOGLE_AUDS = [GOOGLE_ID, GOOGLE_IOS_ID].filter(Boolean);
const social = require('./social.js').create(process.env);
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
  if (u && u.inboxT) inboxTokens.delete(u.inboxT);
  users.delete(uid); requests.delete(uid); accepted.delete(uid); board.delete(uid);
}

/* ---------- açık masalar, çevrimiçi oyuncular, masa davetleri ----------
   Ücretsiz sunucu yorulmasın diye sürekli sorgu yok: liste yalnız pencere açılınca (ve elle yenileyince) istenir,
   davetler oyuncunun açık tuttuğu tek bir canlı bağlantıdan (/inbox) anında gider. Bağlantı kurulamazsa
   davet 25 sn'lik presence yanıtıyla da gelir. */
const ONLINE_MS = 45000;          // son 45 sn içinde haber veren oyuncu çevrimiçi sayılır
const INV_TTL = 90000;            // davet 90 sn geçerli
const INV_PER_MIN = 8;            // bir oyuncu dakikada en çok 8 davet gönderir
const INV_SAME_MS = 45000;        // aynı oyuncuya 45 sn'de bir davet
const INV_BOX = 10;               // bir oyuncunun bekleyen davet sınırı
const inboxTokens = new Map();    // canlı bağlantı anahtarı -> uid
let inboxCount = 0;
const kindOf = (room) => room.kind || 'okey';
const GAME_TITLE = { okey: '101 Okey', tavla: 'Tavla', kart: 'Dört Renk' };
// listede görünür: botlu tek kişilik ya da turnuva masası değil, sahibi "kodla" seçmemiş, masada bağlı biri var
const roomListed = (room) => !room.solo && !(room.options && (room.options.open === false || room.options.tourney)) && room.clients.size > 0 && room.humans().length > 0;
// oturulabilir mi: okey bekleme odasında boş/bot koltuk; oyun sürerken yalnız çipsiz masada botun yerine
function roomSpace(room) {
  if (room.kind) return room.hasSpace();
  if (room.humans().length >= 4) return false;
  if (room.status === 'lobby' || room.status === 'matchEnd') return true;
  return !(room.options && room.options.stake > 0) && room.seats.some((s) => s && s.bot);
}
function tableTags(kind, o) {
  if (kind === 'tavla') return [`${o.len} sayı`, `${o.turnTime} sn`];
  if (kind === 'kart') return [`${o.rounds} el`, `${o.turnTime} sn`];
  return [o.hazard ? 'Hazard' : 'Klasik', o.yardimli ? 'Yardımlı' : 'Yardımsız', o.esli ? 'Eşli' : 'Tek', ...(o.katlamali ? ['Katlamalı'] : []), `${o.rounds} el`];
}
function tableInfo(room) {
  const o = room.options || {}, kind = kindOf(room), host = room.seats[room.host];
  return {
    code: room.code, game: kind, size: room.seats.length, state: room.status === 'lobby' ? 'lobby' : 'play',
    host: host && !host.bot ? host.name : '', space: roomSpace(room),
    stake: kind === 'tavla' ? o.entry || 0 : o.stake || 0, table: kind === 'tavla' ? -1 : (o.table === undefined ? -1 : o.table),
    minLevel: kind === 'tavla' ? o.minLevel || 1 : 0, tableName: o.tableName || '',
    seats: room.seats.map((s) => (s ? { name: s.name, level: s.bot ? 0 : s.level || 1, pic: s.pic === undefined ? -1 : s.pic, bot: !!s.bot, fc: s.bot ? '' : s.fc || '' } : null)),
    tags: tableTags(kind, o),
  };
}
let statCache = { at: 0, v: null };
function lobbyStats() {
  const now = Date.now();
  if (statCache.v && now - statCache.at < 5000) return statCache.v;
  let online = 0;
  for (const u of users.values()) if (now - u.seen < ONLINE_MS) online++;
  const play = { okey: 0, hazard: 0, tavla: 0, kart: 0 }, open = { okey: 0, hazard: 0, tavla: 0, kart: 0 };
  for (const r of rooms.values()) {
    const k = kindOf(r) === 'okey' && r.options && r.options.hazard ? 'hazard' : kindOf(r), n = r.humans().filter((s) => s.connected !== false).length;
    play[k] += n;
    if (roomListed(r) && roomSpace(r)) open[k]++;
  }
  statCache = { at: now, v: { online: Math.max(online, play.okey + play.hazard + play.tavla + play.kart), play, open } };
  return statCache.v;
}
// arkadaş kodu -> oyuncunun oturduğu masa (her istekte bir kez kurulur)
function seatIndex() {
  const m = new Map();
  for (const r of rooms.values()) for (const s of r.seats) if (s && !s.bot && s.fc && s.connected !== false) m.set(s.fc, r);
  return m;
}
const isFriend = (a, b) => a.friends.has(b.uid) && b.friends.has(a.uid);
const blocks = (a, b) => !!(a.blk && a.blk.has(b.fc));
function canInvite(from, to) {
  if (blocks(to, from) || blocks(from, to)) return false;
  if (to.inv === 'off') return false;
  if (to.inv === 'friends') return isFriend(from, to);
  return true;
}
// hesabı doğrulanan oyuncu (adı ve seviyesi sunucudaki kayıttan)
async function verifiedUser(body) {
  let pr = null;
  try { pr = body && body.key ? await accounts.peek(body.uid, body.key) : null; } catch { pr = null; }
  if (!pr) return null;
  return touchUser({ uid: body.uid, name: pr.name, level: Profile.levelInfo(pr.xp).level, pic: pr.pic });
}
function pendingInvites(u) {
  const now = Date.now();
  u.inbox = (u.inbox || []).filter((x) => x.exp > now && rooms.has(x.code));
  return u.inbox.map(publicInvite);
}
const publicInvite = (x) => ({ id: x.id, game: x.game, title: GAME_TITLE[x.game], code: x.code, exp: x.exp, left: Math.max(0, x.exp - Date.now()), from: x.from, stake: x.stake, tableName: x.tableName, tags: x.tags });
function inboxPush(u, event, data) {
  if (!u.sse) return false;
  const line = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of u.sse) { try { res.write(line); } catch {} }
  return u.sse.size > 0;
}
function note(u, text) {
  if (!u) return;
  if (!inboxPush(u, 'note', { text })) { u.notes = (u.notes || []).concat({ text, at: Date.now() }).slice(-5); }
}
// basit hız sınırı: aynı oyuncu (ya da adres) aynı işi en sık `ms` aralıkla yapar
const hits = new Map();
function tooFast(key, ms) {
  const now = Date.now(), t = hits.get(key) || 0;
  if (now - t < ms) return true;
  hits.set(key, now);
  if (hits.size > 20000) for (const [k, v] of hits) if (now - v > 60000) hits.delete(k);
  return false;
}
function cleanBlk(list) {
  return new Set((Array.isArray(list) ? list : []).slice(0, 100).map(String).filter((x) => /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(x)));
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
          const ok = r.statusCode === 200 && GOOGLE_AUDS.includes(j.aud) && j.sub && String(j.email_verified) === 'true' && Number(j.exp) * 1000 > Date.now();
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

  // Canlı davet kutusu: davetler ve kısa notlar anında gelir (yalnız 25 sn'de bir sessiz nabız)
  if (req.method === 'GET' && url.pathname === '/inbox') {
    const u = users.get(inboxTokens.get(String(url.searchParams.get('t') || '')) || '');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    if (!u || inboxCount >= 4000) return res.end('event: gone\ndata: {}\n\n');
    if (!u.sse) u.sse = new Set();
    if (u.sse.size >= 3) { const old = u.sse.values().next().value; u.sse.delete(old); inboxCount--; try { old.end(); } catch {} }
    u.sse.add(res); inboxCount++;
    u.seen = Date.now();
    res.write('retry: 4000\n\n');
    res.write(`event: hello\ndata: ${JSON.stringify({ invites: pendingInvites(u) })}\n\n`);
    const beat = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => { clearInterval(beat); if (u.sse.delete(res)) inboxCount--; });
    return;
  }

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
      if (typeof body.vis === 'boolean') u.vis = body.vis;
      if (['all', 'friends', 'off'].includes(body.inv)) u.inv = body.inv;
      if (Array.isArray(body.blk)) u.blk = cleanBlk(body.blk);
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
      const notes = u.notes || [];
      u.notes = [];
      return json(res, 200, { friends: out, requests: requests.get(u.uid) || [], accepted: got, rank: bv ? bv.rank : 0, stats: lobbyStats(), invites: pendingInvites(u), notes });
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
    // Açık masalar: herkese açık, oturulabilir masalar (oyuna göre süzülebilir)
    if (url.pathname === '/api/tables') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      if (tooFast('t:' + (String(body.uid || '') || ip), 1500)) return json(res, 429, { error: 'Biraz bekle, liste az önce yenilendi.' });
      const want = ['okey', 'tavla', 'kart'].includes(body.game) ? body.game : '';
      const list = [];
      for (const r of rooms.values()) if (roomListed(r) && (!want || kindOf(r) === want)) list.push(tableInfo(r));
      const hum = (t) => t.seats.filter((s) => s && !s.bot).length;
      list.sort((a, b) => (b.space - a.space) || ((a.state === 'lobby' ? 0 : 1) - (b.state === 'lobby' ? 0 : 1)) || (hum(b) - hum(a)));
      return json(res, 200, { tables: list.slice(0, 40), total: list.length, stats: lobbyStats() });
    }
    // Çevrimiçi oyuncular: davet listesi (çevrimiçi görünmeyi kapatanlar ve engellenenler çıkmaz)
    if (url.pathname === '/api/online') {
      const me = await verifiedUser(body);
      if (!me) return json(res, 401, { error: 'Hesabın doğrulanamadı. Uygulamayı yeniden açıp tekrar dene.' });
      if (Array.isArray(body.blk)) me.blk = cleanBlk(body.blk);
      if (tooFast('o:' + me.uid, 1500)) return json(res, 429, { error: 'Biraz bekle, liste az önce yenilendi.' });
      const now = Date.now(), at = seatIndex(), out = [];
      for (const u of users.values()) {
        if (u.uid === me.uid || now - u.seen > ONLINE_MS || u.vis === false || blocks(me, u) || blocks(u, me)) continue;
        const r = at.get(u.fc);
        out.push({ uid: u.uid, name: u.name, level: u.level, pic: u.pic === undefined ? -1 : u.pic, fc: u.fc, friend: isFriend(me, u),
          st: r ? (r.status === 'lobby' ? 'masa' : 'oyun') : 'menu', game: r ? kindOf(r) : '', here: !!(r && r.code === String(body.code || '')), can: canInvite(me, u) });
      }
      const rank = (p) => (p.friend ? 0 : 4) + (p.st === 'menu' ? 0 : p.st === 'masa' ? 1 : 2) + (p.can ? 0 : 8);
      out.sort((a, b) => rank(a) - rank(b) || b.level - a.level);
      return json(res, 200, { players: out.slice(0, 60), total: out.length, stats: lobbyStats() });
    }
    // Masaya davet: gönderen masada oturuyor olmalı, masada yer olmalı, alan davetleri açık tutmalı
    if (url.pathname === '/api/invite') {
      const me = await verifiedUser(body);
      if (!me) return json(res, 401, { error: 'Hesabın doğrulanamadı. Uygulamayı yeniden açıp tekrar dene.' });
      const room = rooms.get(String(body.code || ''));
      const seat = room ? room.seatOf(body.token) : -1;
      if (!room || seat < 0) return json(res, 403, { error: 'Davet etmek için masada oturuyor olmalısın.' });
      if (room.solo || (room.options && room.options.tourney)) return json(res, 409, { error: 'Bu masaya davet gönderilemez.' });
      if (!roomSpace(room)) return json(res, 409, { error: 'Masada boş yer yok.' });
      const to = users.get(String(body.to || ''));
      const now = Date.now();
      if (!to || to.uid === me.uid || now - to.seen > ONLINE_MS) return json(res, 404, { error: 'Bu oyuncu şu an çevrimiçi değil.' });
      if (!canInvite(me, to)) return json(res, 403, { error: to.inv === 'friends' ? 'Bu oyuncu yalnız arkadaşlarından davet alıyor.' : 'Bu oyuncu şu an davet almıyor.' });
      me.invLog = (me.invLog || []).filter((t) => now - t < 60000);
      if (me.invLog.length >= INV_PER_MIN) return json(res, 429, { error: 'Çok sık davet gönderdin. Bir dakika bekle.' });
      if (!me.invTo) me.invTo = new Map();
      if (now - (me.invTo.get(to.uid) || 0) < INV_SAME_MS) return json(res, 429, { error: `${to.name} adlı oyuncuyu az önce davet ettin.` });
      to.inbox = (to.inbox || []).filter((x) => x.exp > now && x.fromUid !== me.uid);
      if (to.inbox.length >= INV_BOX) return json(res, 429, { error: 'Bu oyuncunun bekleyen daveti çok, biraz sonra dene.' });
      const t = tableInfo(room);
      const inv = { id: crypto.randomBytes(6).toString('hex'), fromUid: me.uid, game: t.game, code: room.code, exp: now + INV_TTL,
        from: { name: me.name, level: me.level, pic: me.pic === undefined ? -1 : me.pic, fc: me.fc, friend: isFriend(me, to) },
        stake: t.stake, tableName: t.tableName, tags: t.tags };
      to.inbox.push(inv);
      me.invLog.push(now);
      me.invTo.set(to.uid, now);
      if (me.invTo.size > 200) for (const [k, v] of me.invTo) if (now - v > INV_SAME_MS) me.invTo.delete(k);
      const live = inboxPush(to, 'invite', publicInvite(inv));
      return json(res, 200, { ok: true, name: to.name, live });
    }
    // Davete cevap: kabul edilirse masanın hâlâ yeri var mı bakılır; reddedilirse gönderene kısa not gider
    if (url.pathname === '/api/invite/answer') {
      const me = await verifiedUser(body);
      if (!me) return json(res, 401, { error: 'Hesabın doğrulanamadı.' });
      if (['all', 'friends', 'off'].includes(body.inv)) me.inv = body.inv;
      const list = me.inbox || [];
      const k = list.findIndex((x) => x.id === String(body.id || ''));
      if (k < 0) return json(res, 410, { error: 'Davetin süresi doldu.' });
      const [inv] = list.splice(k, 1);
      const sender = users.get(inv.fromUid);
      if (!body.accept) {
        if (!body.quiet) note(sender, `${me.name} davetine şimdilik katılmıyor.`);
        return json(res, 200, { ok: true });
      }
      const room = rooms.get(inv.code);
      if (!room || inv.exp < Date.now()) return json(res, 410, { error: 'Bu masa kapanmış.' });
      if (!roomSpace(room)) return json(res, 409, { error: 'Masa doldu.' });
      note(sender, `${me.name} davetini kabul etti, masaya geliyor.`);
      return json(res, 200, { ok: true, game: inv.game, code: inv.code });
    }
    // Canlı davet kutusu için kısa ömürlü anahtar (hesap anahtarı adres satırına yazılmasın diye)
    if (url.pathname === '/api/inbox/open') {
      const me = await verifiedUser(body);
      if (!me) return json(res, 401, { error: 'Hesabın doğrulanamadı.' });
      if (me.inboxT) inboxTokens.delete(me.inboxT);
      me.inboxT = crypto.randomBytes(16).toString('hex');
      inboxTokens.set(me.inboxT, me.uid);
      return json(res, 200, { t: me.inboxT, invites: pendingInvites(me) });
    }
    if (url.pathname === '/api/auth/google') {
      if (!GOOGLE_ID) return json(res, 503, { error: 'Google girişi bu sunucuda henüz açık değil.' });
      const c0 = body.credential || body.idToken;
      const cred = typeof c0 === 'string' && c0.length < 4000 ? c0 : '';
      const j = cred && await verifyGoogle(cred);
      if (!j) return json(res, 401, { error: 'Google girişi doğrulanamadı. Tekrar dene.' });
      const r = await accounts.linkGoogle({ sub: j.sub, name: j.given_name || j.name, email: j.email || '' }, body);
      return json(res, r.status, r.body);
    }
    if (url.pathname === '/api/auth/apple') {
      const j = await social.apple(typeof body.idToken === 'string' ? body.idToken : '');
      if (!j) return json(res, 401, { error: 'Apple girişi doğrulanamadı. Tekrar dene.' });
      // Apple adı yalnızca ilk girişte telefona verir; telefon onu gönderir
      const r = await accounts.linkSocial('apple', { sub: j.sub, name: typeof body.name === 'string' ? body.name : '', email: j.email || '' }, body);
      return json(res, r.status, r.body);
    }
    if (url.pathname === '/api/auth/facebook') {
      if (!social.facebookConfig()) return json(res, 503, { error: 'Facebook girişi bu sunucuda henüz açık değil.' });
      const str = (v) => (typeof v === 'string' ? v : '');
      const j = await social.facebook({ idToken: str(body.idToken), accessToken: str(body.accessToken) });
      if (!j) return json(res, 401, { error: 'Facebook girişi doğrulanamadı. Tekrar dene.' });
      const r = await accounts.linkSocial('facebook', { sub: j.sub, name: j.name || '' }, body);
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

  if (req.method === 'GET' && url.pathname === '/api/config') return json(res, 200, { google: GOOGLE_ID, googleIos: GOOGLE_IOS_ID, facebook: social.facebookConfig(), buy: accounts.buyReady(), buyIos: accounts.buyIosReady() });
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
    if (Date.now() - u.seen > 24 * 3600 * 1000 && !(u.sse && u.sse.size)) { users.delete(uid); if (fcIndex.get(u.fc) === uid) fcIndex.delete(u.fc); if (u.inboxT) inboxTokens.delete(u.inboxT); requests.delete(uid); accepted.delete(uid); }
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
