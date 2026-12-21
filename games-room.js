/* Online tavla ve Dört Renk masaları (sunucuda çalışır).
   Okey masası (room.js) gibi: koltuklar, masa sahibi, sohbet, tepki, süre, bağlantı kopması.
   Zarı ve desteyi sunucu tutar, her hamleyi kurallara göre sunucu doğrular.
   Her oyuncuya masa kendi gözünden gönderilir: tavlada kendi taşları beyaz ve altta,
   Dört Renk'te kendisi 0. koltukta; rakiplerin kartları ve deste yalnızca sayı olarak gider. */
'use strict';
const T = require('./tavla.js');
const K = require('./kart-engine.js');
const Room = require('./room.js');
const Profile = require('./profile.js');

const clean = (name) => String(name || '').replace(/[<>&"'\\\u0000-\u001f]/g, '').trim().slice(0, 14) || 'Oyuncu';
const hash = (s, a, b) => { let h = a; for (const c of String(s)) h = (h * b + c.charCodeAt(0)) % 9973; return h; };
const botPic = (name) => hash(name, 3, 37) % 12;
const botLevel = (name) => 4 + (hash(name, 7, 31) % 35);
const EMOJI = ['👏', '😂', '😡', '😎', '🔥', '🤔'];
const BOT_NAMES = { tavla: ['Hüsnü Usta', 'Kara Rıza', 'Çaycı Remzi'], kart: ['Ayşe', 'Mehmet', 'Zeynep', 'Kemal', 'Elif', 'Murat'] };

class GameRoom {
  constructor({ code = '', kind, size, options = {}, onChange = () => {}, rng, newToken, botDelay = 900, autoNext = 12000 }) {
    this.kind = kind;
    this.size = size;
    this.code = code;
    this.rng = rng || Math.random;
    this.newToken = newToken || (() => Math.random().toString(36).slice(2));
    this.onChange = onChange;
    this.botDelay = botDelay;
    this.autoNext = autoNext;
    this.seats = Array(size).fill(null);
    this.host = 0;
    this.options = this.sanitize(options);
    this.status = 'lobby';
    this.match = 0;           // kaçıncı maç (rövanşta artar, telefon sonucu bir kez işler)
    this.log = [];            // son olaylar (çizim ve ses için)
    this.seq = 0;
    this.chatLog = [];
    this.chatSeq = 0;
    this.timer = null;
    this.deadline = 0;
    this.turnKey = '';
    this.touched = Date.now();
  }

  humans() { return this.seats.filter((s) => s && !s.bot); }
  seatOf(token) { return this.seats.findIndex((s) => s && !s.bot && s.token === token); }
  hasSpace() { return this.status === 'lobby' ? this.seats.some((s) => !s) : this.lateJoin() && this.seats.some((s) => s && s.bot); }
  // Dört Renk'te maç sürerken botun yerine yalnız çipsiz masada oturulur (girişi ödenmemiş maça katılınmasın)
  lateJoin() { return this.kind === 'kart' && this.playing && !this.options.stake; }
  get playing() { return this.status === 'playing' || this.status === 'roundEnd'; }

  push(ev) {
    this.log.push(Object.assign({ n: ++this.seq }, ev));
    if (this.log.length > 16) this.log.shift();
  }

  join(name, token, info) {
    const existing = token ? this.seatOf(token) : -1;
    if (existing >= 0) return { seat: existing, token };
    let seat = this.status === 'lobby' || this.status === 'matchEnd' ? this.seats.findIndex((s) => !s) : -1;
    if (seat < 0 && this.lateJoin()) seat = this.seats.findIndex((s) => s && s.bot);   // botun yerine otur
    if (seat < 0) return { error: this.playing ? 'Bu masada maç başladı.' : 'Masa dolu.' };
    const t = this.newToken();
    const lv = info && Number(info.level), fc = info && String(info.fc || ''), pc = info ? Number(info.pic) : -1;
    this.seats[seat] = { name: clean(name), token: t, bot: false, connected: true,
      level: lv >= 1 && lv <= 999 ? Math.floor(lv) : 1, fc: /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(fc) ? fc : '', pic: Number.isInteger(pc) && pc >= 0 && pc < 12 ? pc : -1,
      fr: Profile.cleanFrame(info && info.fr) };
    this.turnKey = '';
    if (!this.humans().includes(this.seats[this.host])) this.host = seat;
    this.push({ t: 'info', seat, text: `${this.seats[seat].name} masaya katıldı` });
    this.changed();
    return { seat, token: t };
  }

  botSeat(i) {
    const used = this.seats.filter(Boolean).map((s) => s.name);
    const name = BOT_NAMES[this.kind].find((n) => !used.includes(n)) || 'Bot ' + (i + 1);
    return { name, bot: true, connected: true };
  }

  leave(seat) {
    const s = this.seats[seat];
    if (!s) return;
    this.push({ t: 'info', seat, text: `${s.name} masadan kalktı` });
    this.seats[seat] = null;
    if (this.playing) this.onLeave(seat, s);
    if (seat === this.host) { const h = this.seats.findIndex((x) => x && !x.bot); if (h >= 0) this.host = h; }
    this.changed();
  }

  setConnected(seat, on) {
    const s = this.seats[seat];
    if (!s || s.bot || s.connected === on) return;
    s.connected = on;
    this.changed();
  }

  setOptions(seat, o) {
    if (seat !== this.host || this.playing) return { ok: false, error: 'Ayarları sadece masa sahibi değiştirebilir.' };
    this.options = this.sanitize(Object.assign({}, this.options, o));
    this.changed();
    return { ok: true };
  }

  chat(seat, text) {
    const s = this.seats[seat];
    text = Room.cleanChat(String(text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120));
    const now = Date.now();
    if (!s || !text || now - (s.lastChat || 0) < 250) return;
    s.lastChat = now;
    this.chatLog.push({ n: ++this.chatSeq, seat, name: s.name, text });
    if (this.chatLog.length > 40) this.chatLog.shift();
    this.changed();
  }

  react(seat, emoji) {
    const s = this.seats[seat], now = Date.now();
    if (!EMOJI.includes(emoji) || !s || now - (s.lastReact || 0) < 1500) return;
    s.lastReact = now;
    this.push({ t: 'react', seat, emoji });
    this.changed();
  }

  command(seat, body) {
    switch (body.cmd) {
      case 'start': return this.start(seat);
      case 'options': return this.setOptions(seat, body.options || {});
      case 'chat': this.chat(seat, body.text); return { ok: true };
      case 'react': this.react(seat, body.emoji); return { ok: true };
      case 'leave': this.leave(seat); return { ok: true };
      default: return this.gameCommand(seat, body);
    }
  }

  changed() {
    this.touched = Date.now();
    this.schedule();
    this.onChange(this);
  }

  // sıradaki oyuncu: bot ise oynatılır, insansa süresi tutulur (bağlantısı koptuysa kısa süre)
  schedule() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.humans().some((s) => s.connected)) { this.turnKey = ''; this.deadline = 0; return; }
    if (this.status === 'roundEnd') {
      if (this.autoNext) this.timer = setTimeout(() => { if (this.status === 'roundEnd') { this.nextRound(); this.changed(); } }, this.autoNext);
      return;
    }
    if (this.status !== 'playing') { this.deadline = 0; return; }
    const turn = this.turnSeat(), s = this.seats[turn];
    const key = this.turnId();
    if (key !== this.turnKey) {
      this.turnKey = key;
      this.deadline = this.options.turnTime ? Date.now() + this.options.turnTime * 1000 : 0;
    }
    if (!s || s.bot) {
      const d = this.botDelay;
      this.timer = setTimeout(() => { this.botStep(); this.changed(); }, Math.round(d * (0.7 + this.rng() * 0.8)));
      return;
    }
    let wait = this.deadline ? this.deadline - Date.now() : null;
    if (!s.connected) wait = wait === null ? 15000 : Math.min(wait, 15000);
    if (wait !== null) this.timer = setTimeout(() => { this.timeout(); this.changed(); }, Math.max(0, wait));
  }

  seatInfo(s) {
    if (!s) return null;
    return { name: s.name, bot: !!s.bot, connected: s.connected !== false, level: s.bot ? botLevel(s.name) : s.level || 1,
      pic: s.bot ? botPic(s.name) : (Number.isInteger(s.pic) ? s.pic : -1), fc: s.bot ? '' : s.fc || '', fr: s.bot ? 'sade' : s.fr || 'sade' };
  }

  base(seat, rel) {
    return {
      code: this.code, kind: this.kind, status: this.status, match: this.match,
      me: seat, host: rel(this.host), isHost: seat === this.host,
      seats: this.seats.map((_, i) => this.seatInfo(this.seats[(i + seat) % this.size])),
      options: this.options,
      timeLeft: this.deadline && this.status === 'playing' ? Math.max(0, this.deadline - Date.now()) : 0,
      turnTime: this.options.turnTime,
      chat: this.chatLog.map((m) => ({ n: m.n, seat: rel(m.seat), name: m.name, text: m.text })),
    };
  }

  destroy() { clearTimeout(this.timer); }
}

/* ---------------- Tavla ---------------- */
const flipPt = (i) => (i === T.BAR || i === T.OFF ? i : 23 - i);
const flipMove = (m) => Object.assign({}, m, { from: flipPt(m.from), to: flipPt(m.to) });
function flipState(s) {
  const b = Array(24).fill(0);
  for (let i = 0; i < 24; i++) b[i] = -s.b[23 - i];
  return { b, bar: [s.bar[1], s.bar[0]], off: [s.off[1], s.off[0]] };
}

class TavlaRoom extends GameRoom {
  constructor(o) { super(Object.assign({ kind: 'tavla', size: 2, autoNext: 9000 }, o)); this.score = [0, 0]; }

  sanitize(o) {
    const st = T.STAKES.find((x) => x.id === o.stake) || T.STAKES[0];
    return {
      len: T.LENGTHS.includes(Number(o.len)) ? Number(o.len) : 3,
      stake: st.id, entry: st.entry, minLevel: st.minLevel, tableName: st.name,
      turnTime: [30, 60, 90].includes(Number(o.turnTime)) ? Number(o.turnTime) : 60,
      voice: o.voice === undefined ? true : !!o.voice,   // masa açılırken seçilir: sesli sohbet olsun mu
      open: o.open === undefined ? true : !!o.open,   // herkese açık masa: açık masalar listesinde görünür
    };
  }

  start(seat) {
    if (seat !== this.host) return { ok: false, error: 'Maçı masa sahibi başlatır.' };
    if (this.playing) return { ok: false, error: 'Maç zaten başladı.' };
    for (let i = 0; i < 2; i++) if (!this.seats[i]) this.seats[i] = this.botSeat(i);
    this.match++;
    this.score = [0, 0];
    this.game = 0;
    this.result = null;
    this.newGame(-1);
    this.changed();
    return { ok: true };
  }

  die() { return 1 + Math.floor(this.rng() * 6); }

  newGame(starter) {
    this.game++;
    this.s = T.newGame();
    this.dice = []; this.used = []; this.hist = []; this.plan = null;
    this.status = 'playing';
    this.winInfo = null;
    if (starter >= 0) { this.turn = starter; this.phase = 'roll'; this.push({ t: 'game', game: this.game, starter }); return; }
    // ilk el: iki oyuncu birer zar atar, büyük atan başlar
    let a, b, ties = 0;
    do { a = this.die(); b = this.die(); if (a === b) ties++; } while (a === b && ties < 50);
    this.turn = a > b ? 0 : 1;
    this.phase = 'roll';
    this.push({ t: 'open', d: [a, b], ties, starter: this.turn, game: this.game });
  }

  turnSeat() { return this.turn; }
  turnId() { return `${this.match}:${this.game}:${this.seq0 || 0}:${this.turn}`; }

  left() { return this.dice.length === 4 ? this.dice.slice(this.used.length) : this.dice.filter((_, j) => !this.used.includes(j)); }
  firsts() {
    const left = this.left();
    if (!left.length) return [];
    return T.sequences(this.s, this.turn, left, true).filter((x) => x.moves.length).map((x) => x.moves[0]);
  }

  roll(seat) {
    if (this.status !== 'playing' || seat !== this.turn || this.phase !== 'roll') return { ok: false, error: 'Sıra sende değil.' };
    const a = this.die(), b = this.die();
    this.dice = a === b ? [a, a, a, a] : [a, b];
    this.used = []; this.hist = []; this.plan = null;
    this.phase = 'move';
    this.push({ t: 'roll', p: seat, d: [a, b] });
    if (!this.firsts().length) { this.push({ t: 'nomove', p: seat }); this.endTurn(); }
    return { ok: true };
  }

  move(seat, m) {
    if (this.status !== 'playing' || seat !== this.turn || this.phase !== 'move') return { ok: false, error: 'Sıra sende değil.' };
    const want = { from: Number(m && m.from), to: Number(m && m.to), die: Number(m && m.die) };
    const legal = this.firsts().find((x) => x.from === want.from && x.to === want.to && (!want.die || x.die === want.die));
    if (!legal) return { ok: false, error: 'Bu hamle oynanamaz.' };
    this.hist.push({ s: T.clone(this.s), used: this.used.slice() });
    if (this.dice.length === 4) this.used.push(this.used.length);
    else this.used.push(this.dice.findIndex((d, k) => d === legal.die && !this.used.includes(k)));
    this.s = T.apply(this.s, seat, legal);
    this.push({ t: 'move', p: seat, m: legal });
    const w = T.winner(this.s);
    if (w >= 0) { this.gameOver(w); return { ok: true }; }
    if (!this.firsts().length) this.endTurn();
    return { ok: true };
  }

  undo(seat) {
    if (this.status !== 'playing' || seat !== this.turn || this.phase !== 'move' || !this.hist.length) return { ok: false };
    const h = this.hist.pop();
    this.s = h.s; this.used = h.used;
    this.push({ t: 'undo', p: seat });
    return { ok: true };
  }

  endTurn() {
    this.dice = []; this.used = []; this.hist = []; this.plan = null;
    this.turn = 1 - this.turn;
    this.phase = 'roll';
    this.seq0 = (this.seq0 || 0) + 1;
  }

  gameOver(w, reason) {
    const pts = reason ? 0 : T.gamePoints(this.s, w);
    this.score[w] += pts;
    this.lastW = w;
    this.dice = []; this.used = []; this.hist = []; this.phase = 'over';
    const done = reason || this.score[w] >= this.options.len;
    this.winInfo = { w, pts, mars: pts === 2, reason: reason || '' };
    if (done) {
      this.status = 'matchEnd';
      // tek ellik maçta mars masanın iki katı
      this.result = { winner: w, mult: this.options.len === 1 && pts === 2 ? 2 : 1, reason: reason || '' };
    } else this.status = 'roundEnd';
    this.push({ t: 'over', w, pts, done: !!done, reason: reason || '' });
  }

  nextRound() { if (this.status === 'roundEnd') this.newGame(this.lastW); }

  onLeave(seat) {
    // tavlada masadan kalkan maçı kaybeder
    if (this.status === 'playing' || this.status === 'roundEnd') this.gameOver(1 - seat, 'left');
  }

  gameCommand(seat, body) {
    let r;
    if (body.cmd === 'roll') r = this.roll(seat);
    else if (body.cmd === 'move') r = this.move(seat, seat === 1 ? flipMove(body.move || {}) : body.move || {});
    else if (body.cmd === 'undo') r = this.undo(seat);
    else if (body.cmd === 'next') { if (this.status !== 'roundEnd') return { ok: false }; this.nextRound(); r = { ok: true }; }
    else return { ok: false, error: 'Bilinmeyen komut.' };
    if (r.ok) this.changed();
    return r;
  }

  botStep() {
    if (this.status !== 'playing') return;
    const p = this.turn;
    if (this.phase === 'roll') return this.roll(p);
    if (!this.plan) this.plan = T.choose(this.s, p, this.dice.length === 4 ? this.dice.slice(0, 2) : this.dice.slice(), 'orta', this.rng);
    const m = this.plan.shift();
    const ok = m && this.move(p, m).ok;
    if (!ok && this.status === 'playing' && this.phase === 'move' && this.turn === p) this.autoMove(p);
  }

  // süre doldu: zar atılır, kalan zarlar kurallara uygun ilk diziyle oynanır
  autoMove(p) {
    for (let guard = 0; guard < 6 && this.status === 'playing' && this.turn === p && this.phase === 'move'; guard++) {
      const f = this.firsts();
      if (!f.length) { this.endTurn(); break; }
      this.move(p, f[0]);
    }
  }
  timeout() {
    if (this.status !== 'playing') return;
    const p = this.turn;
    this.push({ t: 'info', seat: p, text: `${this.seats[p].name} için süre doldu` });
    if (this.phase === 'roll') this.roll(p);
    if (this.status === 'playing' && this.turn === p && this.phase === 'move') {
      if (!this.used.length) {
        const opts = T.choose(this.s, p, this.dice.length === 4 ? this.dice.slice(0, 2) : this.dice.slice(), 'orta', this.rng);
        for (const m of opts) if (!this.move(p, m).ok) break;
      }
      if (this.status === 'playing' && this.turn === p) this.autoMove(p);
    }
  }

  snapshot(seat) {
    const flip = seat === 1;
    const rel = (p) => (p < 0 ? p : flip ? 1 - p : p);
    const ev = (e) => {
      const x = Object.assign({}, e);
      if (x.p !== undefined) x.p = rel(x.p);
      if (x.seat !== undefined) x.seat = rel(x.seat);
      if (x.w !== undefined) x.w = rel(x.w);
      if (x.starter !== undefined) x.starter = rel(x.starter);
      if (x.m) x.m = flip ? flipMove(x.m) : x.m;
      if (x.d && x.t === 'open' && flip) x.d = [x.d[1], x.d[0]];
      return x;
    };
    const out = this.base(seat, rel);
    return Object.assign(out, {
      s: this.s ? (flip ? flipState(this.s) : T.clone(this.s)) : null,
      turn: this.s ? rel(this.turn) : -1,
      phase: this.phase || '',
      dice: this.dice ? this.dice.slice() : [],
      used: this.used ? this.used.slice() : [],
      canUndo: !!(this.hist && this.hist.length) && this.turn === seat,
      score: [this.score[flip ? 1 : 0], this.score[flip ? 0 : 1]],
      game: this.game || 0,
      win: this.winInfo ? Object.assign({}, this.winInfo, { w: rel(this.winInfo.w) }) : null,
      result: this.result ? Object.assign({}, this.result, { winner: rel(this.result.winner) }) : null,
      log: this.log.map(ev),
    });
  }
}

/* ---------------- Dört Renk ---------------- */
class KartRoom extends GameRoom {
  constructor(o) { super(Object.assign({ kind: 'kart', size: 4 }, o)); this.totals = [0, 0, 0, 0]; this.hist = []; }

  sanitize(o) {
    const t = Number(o.table);
    const tier = t >= 0 ? Profile.STAKES[t] : null;
    return {
      rounds: [1, 3, 5].includes(Number(o.rounds)) ? Number(o.rounds) : 3,
      table: tier ? t : -1, stake: tier ? tier.entry : 0, tableName: tier ? tier.name : 'Serbest masa',
      bot: ['kolay', 'orta', 'zor'].includes(o.bot) ? o.bot : 'orta',
      turnTime: [20, 30, 45].includes(Number(o.turnTime)) ? Number(o.turnTime) : 30,
      voice: o.voice === undefined ? true : !!o.voice,   // masa açılırken seçilir: sesli sohbet olsun mu
      open: o.open === undefined ? true : !!o.open,   // herkese açık masa: açık masalar listesinde görünür
    };
  }

  start(seat) {
    if (seat !== this.host) return { ok: false, error: 'Maçı masa sahibi başlatır.' };
    if (this.playing) return { ok: false, error: 'Maç zaten başladı.' };
    for (let i = 0; i < 4; i++) if (!this.seats[i]) this.seats[i] = this.botSeat(i);
    this.match++;
    this.totals = [0, 0, 0, 0];
    this.hist = [];
    this.round = 0;
    this.result = null;
    this.deal(Math.floor(this.rng() * 4));
    this.changed();
    return { ok: true };
  }

  deal(first) {
    this.round++;
    this.st = K.newRound({ first, seed: Math.floor(this.rng() * 4294967296) });
    this.status = 'playing';
    this.lastWinner = -1;
    this.push({ t: 'deal', round: this.round, first });
  }

  turnSeat() { return this.st.turn; }
  turnId() { return `${this.match}:${this.round}:${this.st.seq}`; }

  events(evs) {
    for (const e of evs) this.push({ t: 'ev', ev: e });
    if (this.st.winner >= 0) this.roundOver();
  }

  roundOver() {
    const sc = K.roundScores(this.st);
    this.hist.push(sc);
    this.totals = this.totals.map((t, i) => t + sc[i]);
    this.lastWinner = this.st.winner;
    if (this.round >= this.options.rounds) {
      this.status = 'matchEnd';
      this.result = { totals: this.totals.slice() };
    } else this.status = 'roundEnd';
    this.push({ t: 'round', winner: this.st.winner, scores: sc, done: this.status === 'matchEnd' });
  }

  nextRound() { if (this.status === 'roundEnd') this.deal((this.lastWinner + 1) % 4); }

  onLeave(seat) { this.seats[seat] = this.botSeat(seat); }

  gameCommand(seat, body) {
    if (body.cmd === 'next') {
      if (this.status !== 'roundEnd') return { ok: false };
      this.nextRound(); this.changed(); return { ok: true };
    }
    if (this.status !== 'playing') return { ok: false, error: 'Oyun başlamadı.' };
    const st = this.st, out = [];
    if (body.cmd === 'call') {
      if (!K.call(st, seat)) return { ok: false };
      out.push({ t: 'call', seat });
    } else if (body.cmd === 'draw') {
      const ev = K.draw(st, seat);
      if (!ev) return { ok: false, error: 'Şu an kart çekemezsin.' };
      out.push(Object.assign({}, ev, { card: null }));
    } else if (body.cmd === 'pass') {
      const ev = K.pass(st, seat);
      if (!ev) return { ok: false };
      out.push(ev);
    } else if (body.cmd === 'play') {
      if (body.call && st.hands[seat].length === 2 && K.call(st, seat)) out.push({ t: 'call', seat });
      const ev = K.play(st, seat, Number(body.id), body.color);
      if (!ev) return { ok: false, error: 'Bu kart atılamaz.' };
      out.push(ev);
    } else return { ok: false, error: 'Bilinmeyen komut.' };
    this.events(out);
    this.changed();
    return { ok: true };
  }

  botStep() {
    if (this.status !== 'playing') return;
    const seat = this.st.turn;
    const evs = K.botTurn(this.st, seat, this.options.bot, this.rng).map((e) => (e.t === 'draw' ? Object.assign({}, e, { card: null }) : e));
    this.events(evs);
  }

  timeout() {
    if (this.status !== 'playing') return;
    const st = this.st, seat = st.turn;
    this.push({ t: 'info', seat, text: `${this.seats[seat].name} için süre doldu` });
    const out = [];
    if (st.drawn !== null) { const e = K.pass(st, seat); if (e) out.push(e); }
    else {
      const e = K.draw(st, seat);
      if (e) { out.push(Object.assign({}, e, { card: null })); if (e.playable) { const p = K.pass(st, seat); if (p) out.push(p); } }
    }
    this.events(out);
  }

  snapshot(seat) {
    const rel = (a) => (a < 0 || a === undefined || a === null ? a : (a - seat + 4) % 4);
    const rot = (arr) => arr.map((_, i) => arr[(i + seat) % 4]);
    const evRel = (e) => {
      const x = Object.assign({}, e);
      for (const k of ['seat', 'target', 'skipped', 'winner', 'first']) if (typeof x[k] === 'number') x[k] = rel(x[k]);
      if (x.scores) x.scores = rot(x.scores);
      if (x.ev) x.ev = evRel(x.ev);
      return x;
    };
    const out = this.base(seat, rel);
    let st = null;
    if (this.st) {
      const s = this.st;
      st = {
        n: 4, deck: Array(s.deck.length).fill(0), pile: s.pile.slice(-3), pileN: s.pile.length,
        hands: rot(s.hands).map((h, i) => (i === 0 ? h.slice() : Array(h.length).fill(0))),
        color: s.color, dir: s.dir, turn: rel(s.turn), drawn: s.turn === seat ? s.drawn : null,
        called: rot(s.called), winner: rel(s.winner), seq: s.seq, last: s.last ? evRel(s.last) : null,
      };
      if (st.last && st.last.t === 'draw' && st.last.seat !== 0) st.last.card = null;
    }
    return Object.assign(out, {
      st, round: this.round || 0, rounds: this.options.rounds,
      totals: rot(this.totals), hist: this.hist.map(rot), lastWinner: rel(this.lastWinner === undefined ? -1 : this.lastWinner),
      result: this.result ? { totals: rot(this.result.totals) } : null,
      log: this.log.map(evRel),
    });
  }
}

module.exports = { TavlaRoom, KartRoom, flipState, flipMove };
