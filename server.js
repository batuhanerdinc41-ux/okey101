/* Online oyun sunucusu — hiçbir ek paket gerektirmez: `node server.js` */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const Room = require('./room.js');

const PORT = process.env.PORT || 3000;
const rooms = new Map();
const rng = () => crypto.randomInt(0, 2 ** 32) / 2 ** 32;

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/engine.js': ['engine.js', 'text/javascript; charset=utf-8'],
  '/bot.js': ['bot.js', 'text/javascript; charset=utf-8'],
  '/room.js': ['room.js', 'text/javascript; charset=utf-8'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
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

function broadcast(room) {
  for (const [res, token] of room.clients) {
    const seat = room.seatOf(token);
    if (seat >= 0) res.write(`data: ${JSON.stringify(room.snapshot(seat))}\n\n`);
  }
}

function createRoom(options) {
  const room = new Room({
    code: newCode(),
    options,
    rng,
    newToken: () => crypto.randomBytes(16).toString('hex'),
    onChange: broadcast,
  });
  room.clients = new Map();
  rooms.set(room.code, room);
  return room;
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
      if (data.length > 10000) { reject(new Error('çok büyük')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}') || {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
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
      if (s >= 0 && ![...room.clients.values()].includes(token)) room.setConnected(s, false);
    });
    room.seats[seat].connected = true;
    room.changed();
    return;
  }

  if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
    let body;
    try { body = await readBody(req); } catch { return json(res, 400, { error: 'Geçersiz istek.' }); }

    if (url.pathname === '/api/create') {
      if (rooms.size >= 500) return json(res, 503, { error: 'Sunucu dolu, biraz sonra dene.' });
      const room = createRoom(body.options || {});
      const j = room.join(body.name);
      return json(res, 200, { code: room.code, token: j.token });
    }
    const room = rooms.get(String(body.code));
    if (!room) return json(res, 404, { error: 'Masa bulunamadı. Kodu kontrol et.', gone: true });
    if (url.pathname === '/api/join') {
      const j = room.join(body.name, body.token);
      return j.error ? json(res, 409, j) : json(res, 200, { code: room.code, token: j.token });
    }
    if (url.pathname === '/api/cmd') {
      const seat = room.seatOf(body.token);
      if (seat < 0) return json(res, 403, { error: 'Bu masada değilsin.', gone: true });
      return json(res, 200, command(room, seat, body));
    }
    return json(res, 404, { error: 'Yok.' });
  }

  if (url.pathname === '/healthz') return json(res, 200, { ok: true, rooms: rooms.size });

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

const server = http.createServer((req, res) => {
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
      room.destroy();
      rooms.delete(code);
    }
}, 600000).unref();

server.listen(PORT, () => {
  console.log(`101 Okey çalışıyor: http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || [])
      if (i.family === 'IPv4' && !i.internal) console.log(`Telefondan (aynı Wi-Fi): http://${i.address}:${PORT}`);
});

module.exports = server;
