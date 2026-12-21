/* Oda / masa yönetimi: koltuklar, botlar, süre, el ve maç akışı.
   Online modda sunucuda, "botlara karşı" modda telefonda çalışır. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const E = node ? require('./engine.js') : root.Okey;
  const Bot = node ? require('./bot.js') : root.OkeyBot;

  const prof = () => (node ? require('./profile.js') : root.OkeyProfile);
  const BOT_NAMES = ['Ayşe', 'Mehmet', 'Zeynep', 'Kemal'];
  /* Basit Türkçe küfür süzgeci: harfler sadeleştirilir (ı→i, ş→s, 4→a, tekrarlar tek harf),
     kelime ya da kelime başı eşleşirse yıldızlanır. */
  const BAD_EXACT = ['am', 'amk', 'amq', 'aq', 'mk', 'oc', 'oc', 'pic', 'got', 'gotu', 'gotun', 'sik', 'sic', 'yarak', 'yarrak', 'ibne', 'bok', 'sg', 'siktir', 'siktim', 'siktin', 'pezo', 'salak', 'aptal'];
  const BAD_START = ['amin', 'amina', 'aminak', 'amcik', 'amcig', 'amq', 'orospu', 'orosbu', 'orsp', 'siktir', 'siktig', 'sikeyim', 'sikerim', 'sikim', 'sikik', 'yarrag', 'yarag',
    'yarak', 'yarrak', 'pezeven', 'kahpe', 'gavat', 'surtuk', 'serefsiz', 'pic', 'ibne', 'gotver', 'gotlek', 'anan', 'avradin', 'bacini', 'kaltak', 'dalyarak',
    'dallama', 'yavsak', 'pust', 'godos', 'kerhane', 'fahise', 'gerizekal', 'haysiyetsiz', 'babani'];
  const fold = (w) => w.toLocaleLowerCase('tr').replace(/[ıİ]/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/â/g, 'a')
    .replace(/4/g, 'a').replace(/1/g, 'i').replace(/3/g, 'e').replace(/0/g, 'o').replace(/\$/g, 's').replace(/q/g, 'k').replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
  const BAD_E = new Set(BAD_EXACT.map(fold)), BAD_S = [...new Set(BAD_START.map(fold))].filter((x) => x.length >= 3);
  const SAFE_S = new Set(['amin', 'amir', 'amil', 'pikap', 'analiz', 'ananas', 'anane', 'malum']);
  function isBad(word) {
    const f = fold(word);
    if (!f) return false;
    if (BAD_E.has(f)) return true;
    if (SAFE_S.has(f) || /^(amir|amil|analiz|ananas|anane)/.test(f)) return false;
    return BAD_S.some((b) => f.startsWith(b));
  }
  function cleanChat(text) {
    return String(text || '').replace(/[^\s]+/g, (w) => (isBad(w) ? '*'.repeat(Math.min(Math.max(w.length, 3), 8)) : w));
  }
  const clean = (name) => String(name || '').replace(/[<>&"'\\\u0000-\u001f]/g, '').trim().slice(0, 14) || 'Oyuncu';

  // Botların seviyesi isimden sabit türetilir (her açılışta aynı görünür)
  const botPic = (name) => { let h = 3; for (const c of String(name)) h = (h * 37 + c.charCodeAt(0)) % 9973; return h % 12; };
  const botLevel = (name) => { let h = 7; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 9973; return 4 + (h % 35); };
  // botlara isimden sabit, seviyesine uygun birkaç rozet ve bir sohbet çerçevesi
  const botBadges = (name) => {
    const P = prof(), lv = botLevel(name);
    let h = 11; for (const c of String(name)) h = (h * 41 + c.charCodeAt(0)) % 9973;
    const pool = P.BADGES.filter((b) => b.tier <= (lv >= 25 ? 4 : lv >= 15 ? 3 : 2));
    const n = Math.min(pool.length, 1 + (h % 4) + (lv >= 20 ? 1 : 0)), out = [];
    for (let i = 0; i < n; i++) { const b = pool[(h + i * 5) % pool.length]; if (!out.includes(b.id)) out.push(b.id); }
    return out.sort((a, b) => P.badgeDef(b).tier - P.badgeDef(a).tier);
  };
  const botFrame = (name) => { const P = prof(), lv = botLevel(name); let h = 5; for (const c of String(name)) h = (h * 43 + c.charCodeAt(0)) % 9973;
    const ok = P.FRAMES.filter((f) => f.lv <= lv); return h % 3 ? ok[h % ok.length].id : 'sade'; };
  // Botların ıstakası: seviyeye göre, adla sabit. Yüksek seviyeli botta pahalı ıstaka daha olası.
  const botRack = (name) => { const P = prof(), lv = botLevel(name); let h = 11; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 9973;
    if (h % 5 < 2) return 'ceviz';
    const top = lv >= 25 ? 4 : lv >= 15 ? 3 : lv >= 8 ? 2 : 1, ok = P.RACKS.filter((r) => r.tier >= 1 && r.tier <= top);
    return ok[h % ok.length].id; };

  class Room {
    constructor({ code = '', options = {}, onChange = () => {}, rng, newToken, botDelay = 900, autoNext = 45000, botNames }) {
      this.botNames = Array.isArray(botNames) && botNames.length ? botNames.map(clean) : BOT_NAMES;
      this.code = code;
      this.rng = rng || Math.random;
      this.newToken = newToken || (() => Math.random().toString(36).slice(2));
      this.onChange = onChange;
      this.botDelay = botDelay;
      this.autoNext = autoNext;
      this.seats = [null, null, null, null];
      this.host = 0;
      this.options = this.sanitize(options);
      this.game = null;
      this.round = 0;
      this.totals = [0, 0, 0, 0];
      this.history = [];
      this.events = [];
      this.chatLog = [];
      this.chatSeq = 0;
      this.gifts = [[], [], [], []];
      this.seq = 0;
      this.timer = null;
      this.turnKey = '';
      this.deadline = 0;
      this.touched = Date.now();
    }

    sanitize(o) {
      const pick = (v, list, d) => (list.includes(v) ? v : d);
      return {
        rounds: pick(Number(o.rounds), [1, 2, 3, 5, 7, 9, 11], 5),
        turnTime: pick(Number(o.turnTime), [0, 30, 45, 60, 90, 120], 60),
        katlamali: !!o.katlamali,
        esli: !!o.esli,
        yardimli: o.yardimli === undefined ? true : !!o.yardimli,
        hazard: !!o.hazard,
        bot: ['kolay', 'orta', 'zor'].includes(o.bot) ? o.bot : 'orta',
  voice: o.voice === undefined ? true : !!o.voice,   // masa açılırken seçilir: sesli sohbet olsun mu
        open: o.open === undefined ? true : !!o.open,   // herkese açık masa: lobideki açık masalar listesinde görünür
        tourney: typeof o.tourney === 'string' ? o.tourney.replace(/[^a-z0-9:-]/gi, '').slice(0, 40) : '',
        ...this.sanitizeStake(o),
      };
    }

    // Giriş ücreti: masa sahibi seçilen masanın sınırları içinde istediği tutarı seçer
    sanitizeStake(o) {
      const P = prof();
      const amount = Number(o.stake) || 0;
      if (!P || amount <= 0) return { stake: 0, table: -1 };
      let t = P.tierFor(amount, Number(o.table));
      if (!t) t = P.STAKES[Number(o.table)] || P.STAKES.slice().reverse().find((x) => amount >= x.entry) || null;   // aralık dışı: masanın sınırına çek
      if (!t) return { stake: 0, table: -1 };
      return { stake: P.clampStake(t, amount), table: P.STAKES.indexOf(t) };
    }

    get status() { return this.game ? (this.matchOver ? 'matchEnd' : this.game.phase) : 'lobby'; }
    get matchOver() { return !!this.game && this.game.phase === 'roundEnd' && this.round >= this.options.rounds; }
    humans() { return this.seats.filter((s) => s && !s.bot); }
    seatOf(token) { return this.seats.findIndex((s) => s && !s.bot && s.token === token); }

    log(seat, text, kind, extra) {
      this.events.push(Object.assign({ n: ++this.seq, seat, text, kind: kind || 'info', at: Date.now() }, extra || {}));
      if (this.events.length > 8) this.events.shift();
    }

    join(name, token, info) {
      const existing = token ? this.seatOf(token) : -1;
      if (existing >= 0) return { seat: existing, token };
      let seat = this.seats.findIndex((s) => !s);
      if (seat < 0) seat = this.seats.findIndex((s) => s.bot); // bot yerine otur
      if (seat < 0) return { error: 'Masa dolu.' };
      const t = this.newToken();
      const lv = info && Number(info.level), fc = info && String(info.fc || ''), pc = info ? Number(info.pic) : -1;
      this.seats[seat] = { name: clean(name), token: t, bot: false, connected: true,
        level: lv >= 1 && lv <= 999 ? Math.floor(lv) : 1, fc: /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(fc) ? fc : '', pic: Number.isInteger(pc) && pc >= 0 && pc < 12 ? pc : -1,
        fr: prof().cleanFrame(info && info.fr), rk: prof().cleanRack(info && info.rk), bd: prof().cleanBadges(info && info.bd) };
      this.turnKey = ''; // bot yerine oturana süre baştan başlar
      if (!this.humans().some((s) => s === this.seats[this.host])) this.host = seat;
      this.log(seat, `${this.seats[seat].name} masaya katıldı`);
      this.changed();
      return { seat, token: t };
    }

    botSeat(i) {
      const used = this.seats.filter(Boolean).map((s) => s.name);
      return { name: this.botNames.find((n) => !used.includes(n)) || BOT_NAMES.find((n) => !used.includes(n)) || 'Bot ' + i, bot: true, connected: true };
    }

    leave(seat) {
      const s = this.seats[seat];
      if (!s) return;
      this.log(seat, `${s.name} masadan kalktı`);
      this.seats[seat] = null;
      if (this.game) this.seats[seat] = this.botSeat(seat);
      if (seat === this.host) {
        const h = this.seats.findIndex((x) => x && !x.bot);
        if (h >= 0) this.host = h;
      }
      this.changed();
    }

    setConnected(seat, on) {
      const s = this.seats[seat];
      if (!s || s.bot || s.connected === on) return;
      s.connected = on;
      this.changed();
    }

    sit(seat, target) {
      target = Number(target);
      if (this.game) return { ok: false, error: 'Oyun başladıktan sonra yer değiştirilemez.' };
      if (!(target >= 0 && target < 4) || target === seat) return { ok: false };
      if (this.seats[target]) return { ok: false, error: 'Bu koltuk dolu.' };
      this.seats[target] = this.seats[seat];
      this.seats[seat] = null;
      if (this.host === seat) this.host = target;
      this.log(target, `${this.seats[target].name} ${target + 1}. koltuğa geçti`);
      this.changed();
      return { ok: true, seat: target };
    }

    autoAdd(seat) {
      const g = this.game;
      if (!g || g.phase !== 'playing') return { ok: false };
      if (!this.options.yardimli) return { ok: false, error: 'Yardımsız modda otomatik işleme yok.' };
      if (g.turn !== seat || g.stage !== 'play') return { ok: false, error: 'Sıra sende değil.' };
      if (!g.players[seat].opened) return { ok: false, error: 'İşlemek için önce elini açmalısın.' };
      let count = 0;
      for (let guard = 0; guard < 40; guard++) {
        const p = g.players[seat];
        const pool = g.taken !== null ? [g.taken] : p.hand.filter((id) => !E.isWild(id, g.okey));
        let move = null;
        for (const id of pool) {
          for (const m of g.melds) {
            const r = E.tryAdd(m, id, g.okey);
            if (r && (r.returned !== null || p.hand.length > 1)) { move = { type: 'add', meldId: m.id, tileId: id }; break; }
          }
          if (move) break;
        }
        if (!move || !this.perform(seat, move).ok) break;
        count++;
        if (g.phase !== 'playing') break;
      }
      if (!count) return { ok: false, error: 'İşlenecek taş yok.' };
      this.changed();
      return { ok: true, count };
    }

    setOptions(seat, options) {
      if (seat !== this.host || this.game) return { ok: false, error: 'Ayarları sadece masa sahibi değiştirebilir.' };
      this.options = this.sanitize(Object.assign({}, this.options, options));
      this.changed();
      return { ok: true };
    }

    start(seat) {
      if (seat !== this.host) return { ok: false, error: 'Oyunu masa sahibi başlatır.' };
      if (this.game && !this.matchOver) return { ok: false, error: 'Oyun zaten başladı.' };
      for (let i = 0; i < 4; i++) if (!this.seats[i]) this.seats[i] = this.botSeat(i);
      this.round = 0;
      this.totals = [0, 0, 0, 0];
      this.history = [];
      this.gifts = [[], [], [], []];
      this.firstStarter = Math.floor(this.rng() * 4);
      this.deal();
      return { ok: true };
    }

    deal() {
      this.round++;
      const starter = (this.firstStarter + this.round - 1) % 4;
      this.game = E.createRound({ options: this.options, starter, rng: this.rng });
      this.turnKey = '';
      this.log(starter, `${this.round}. el başladı — ${this.seats[starter].name} 22 taşla başlıyor`, 'round');
      this.changed();
    }

    next(seat) {
      if (!this.game || this.game.phase !== 'roundEnd' || this.matchOver) return { ok: false };
      if (seat !== this.host) return { ok: false, error: 'Sonraki eli masa sahibi başlatır.' };
      this.deal();
      return { ok: true };
    }

    act(seat, action) {
      const res = this.perform(seat, action);
      if (res.ok) this.changed();
      return res;
    }

    perform(seat, action) {
      if (!this.game) return { ok: false, error: 'Oyun başlamadı.' };
      const res = E.apply(this.game, seat, action);
      if (!res.ok) return res;
      const name = this.seats[seat].name;
      const p = this.game.players[seat];
      const texts = {
        drawDeck: `${name} yerden çekti`,
        takeDiscard: `${name} yandan aldı`,
        returnDiscard: `${name} taşı geri bıraktı`,
        undo: `${name} indirdiği taşları geri topladı`,
        lay: `${name} per indirdi`,
        add: res.gotOkey ? `${name} okeyi aldı!` : `${name} taş işledi`,
        discard: `${name} taş attı`,
        open: res.opened === 'pairs' ? `${name} ${p.openValue} çiftle açtı!` : `${name} ${p.openValue} ile açtı!`,
      };
      this.log(seat, texts[action.type], action.type === 'open' || res.gotOkey ? 'big' : action.type,
        action.type === 'open' ? { act: 'open', value: p.openValue, how: res.opened } : { act: action.type });
      if (res.penalty) this.log(seat, `Ceza: ${name} — ${res.penalty} (+101)`, 'penalty');
      if (res.hazard) {
        const names = res.hazard.hits.map((h) => `${h.name} ${E.COLORS[h.c].toLowerCase()} ${h.n}`).join(', ');
        this.log(seat, `HAZARD! ${name} ${names} indirdi · Ortalık ×${res.hazard.mult}`, 'hazard', { mult: res.hazard.mult, kinds: res.hazard.hits.map((h) => h.kind) });
      }
      if (this.game.phase === 'roundEnd') this.endRound();
      return res;
    }

    endRound() {
      const r = this.game.result;
      r.rows.forEach((row) => (this.totals[row.seat] += row.total));
      this.history.push(r.rows.map((row) => row.total));
      this.log(r.winner === null ? 0 : r.winner,
        r.winner === null ? 'Yerde taş bitti, el sona erdi' : `${this.seats[r.winner].name} eli bitirdi!`, 'big');
    }

    chat(seat, text, channel) {
      const s = this.seats[seat];
      text = cleanChat(String(text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120));
      const now = Date.now();
      if (!s || !text || now - (s.lastChat || 0) < 250) return;
      s.lastChat = now;
      const team = this.options.esli && channel === 'team';
      this.chatLog.push({ n: ++this.chatSeq, seat, name: s.name, fc: s.bot ? '' : (s.fc || ''), text, ch: team ? 'team' : 'all', team: seat % 2, fr: s.bot ? botFrame(s.name) : (s.fr || 'sade') });
      if (this.chatLog.length > 40) this.chatLog.shift();
      this.changed();
    }

    react(seat, emoji) {
      if (!['👏', '😂', '😡', '😎', '🔥', '🤔'].includes(emoji)) return;
      const s = this.seats[seat];
      const now = Date.now();
      if (!s || now - (s.lastReact || 0) < 1500) return;
      s.lastReact = now;
      this.log(seat, emoji, 'react');
      this.changed();
    }

    // Hediye: fiyatı gönderenin telefonunda düşer; alanın yanında oyun bitene kadar durur
    gift(seat, to, id) {
      const P = prof();
      const g = P && P.GIFTS.find((x) => x.id === id);
      to = Number(to);
      const s = this.seats[seat];
      if (!g || !s || !(to >= 0 && to < 4) || to === seat || !this.seats[to]) return { ok: false, error: 'Geçersiz hediye.' };
      const now = Date.now();
      if (now - (s.lastGift || 0) < 1200) return { ok: false, error: 'Hediyeler arasında biraz bekle.' };
      s.lastGift = now;
      const n = this.seq + 1;
      this.gifts[to].push({ id: g.id, from: seat, n });
      if (this.gifts[to].length > 5) this.gifts[to].shift();
      this.log(seat, `${s.name} → ${this.seats[to].name}: ${g.name}`, 'gift', { to, gift: g.id });
      this.changed();
      return { ok: true, price: g.price };
    }

    changed() {
      this.touched = Date.now();
      this.schedule();
      this.onChange(this);
    }

    schedule() {
      clearTimeout(this.timer);
      this.timer = null;
      const g = this.game;
      this.thinking = -1;
      if (!g || !this.humans().some((s) => s.connected)) { this.turnKey = ''; return; }
      if (g.phase === 'roundEnd') {
        if (!this.matchOver && this.autoNext) this.timer = setTimeout(() => this.deal(), this.autoNext);
        return;
      }
      const s = this.seats[g.turn];
      const key = this.round + ':' + g.turnNo + ':' + g.turn;
      if (key !== this.turnKey) {
        this.turnKey = key;
        this.deadline = this.options.turnTime ? Date.now() + this.options.turnTime * 1000 : 0;
      }
      if (s.bot) {
        // Bot düşünür gibi oynar: her adımda biraz değişen bekleme; taş atma çekmekten biraz uzun
        const d = this.botDelay, j = (a, b) => d * (a + Math.random() * (b - a));
        this.thinking = g.turn;
        this.timer = setTimeout(() => this.botStep(), Math.round(g.stage === 'draw' ? j(0.7, 1.4) : j(0.9, 1.9)));
      } else {
        let wait = this.deadline ? this.deadline - Date.now() : null;
        if (!s.connected) wait = wait === null ? 15000 : Math.min(wait, 15000);
        if (wait !== null) this.timer = setTimeout(() => this.timeout(), Math.max(0, wait));
      }
    }

    botStep() {
      const g = this.game;
      if (!g || g.phase !== 'playing' || !this.seats[g.turn].bot) return;
      const seat = g.turn;
      // Zor karar (el açma, yere işleme): kararı ver, sonra biraz daha düşün
      const key = this.round + ':' + g.turnNo + ':' + g.stage + ':' + (g.players[seat].hand || []).length + ':' + (g.melds || []).length;
      let act;
      if (this.botHold && this.botHold.key === key) { act = this.botHold.act; this.botHold = null; }
      else {
        act = Bot.act ? Bot.act(g, seat, this.options.bot, this.rng) : Bot.nextAction(g, seat);
        if (act && /^(open|lay|add)$/.test(act.type) && this.botDelay > 0) {
          this.botHold = { key, act };
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.botStep(), Math.round(this.botDelay * (0.9 + Math.random() * 0.8)));
          return;
        }
      }
      let res = this.perform(seat, act);
      if (!res.ok) res = this.perform(seat, Bot.autoAction(g, seat));
      this.changed();
    }

    timeout() {
      const g = this.game;
      if (!g || g.phase !== 'playing') return;
      const seat = g.turn;
      this.log(seat, `${this.seats[seat].name} için süre doldu`);
      for (let i = 0; i < 6 && g.phase === 'playing' && g.turn === seat; i++)
        if (!this.perform(seat, Bot.autoAction(g, seat)).ok) break;
      this.changed();
    }

    snapshot(seat) {
      return {
        code: this.code,
        status: this.status,
        me: seat,
        host: this.host,
        seats: this.seats.map((s) => s && { name: s.name, bot: s.bot, connected: s.connected, level: s.bot ? botLevel(s.name) : (s.level || 1), fc: s.bot ? '' : (s.fc || ''), pic: s.bot ? botPic(s.name) : (Number.isInteger(s.pic) ? s.pic : -1), fr: s.bot ? botFrame(s.name) : (s.fr || 'sade'), rk: s.bot ? botRack(s.name) : (s.rk || 'ceviz'), bd: s.bot ? botBadges(s.name) : (s.bd || []) }),
        options: this.options,
        round: this.round,
        totals: this.totals,
        history: this.history,
        events: this.events,
        gifts: this.gifts,
        chat: this.chatLog.filter((m) => m.ch !== 'team' || m.team === seat % 2),
        thinking: this.thinking >= 0 && this.seats[this.thinking] && this.seats[this.thinking].bot ? this.thinking : -1,
        timeLeft: this.deadline && this.game && this.game.phase === 'playing' ? Math.max(0, this.deadline - Date.now()) : 0,
        game: this.game ? E.view(this.game, seat) : null,
        ...(this.solo ? { solo: true, reward: this.solo.reward } : {}),
      };
    }

    destroy() { clearTimeout(this.timer); }
  }

  Room.cleanChat = cleanChat;
  Room.isBad = isBad;
  if (node) module.exports = Room;
  else root.OkeyRoom = Room;
})(typeof self !== 'undefined' ? self : this);
