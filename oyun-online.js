/* Online tavla ve Dört Renk için ortak parçalar: masa kurma, koda katılma, canlı bağlantı,
   bekleme odası, davet ve sohbet. Masayı ve kuralları sunucu yönetir (games-room.js). */
(function () {
  'use strict';
  const H = () => window.AlazHost;
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const NAMES = { tavla: 'Tavla', kart: 'Dört Renk' };
  const EMOJI = ['👏', '😂', '😡', '😎', '🔥', '🤔'];

  const available = () => !!(H() && !H().OFFLINE);
  function look() {
    const h = H(), p = h.prof;
    return Object.assign({ name: h.myName(), uid: p && p.uid, level: p ? h.myLevel() : 1, pic: h.myPic() }, h.myLook ? h.myLook() : {});
  }
  const session = (kind) => store.get('net.' + kind);
  const forget = (kind) => store.del('net.' + kind);

  async function create(kind, options) {
    const r = await H().post('api/create', Object.assign(look(), { game: kind, options }));
    if (r && r.code && r.token) store.set('net.' + kind, { code: r.code, token: r.token });
    return r || { error: 'Sunucuya ulaşılamadı.' };
  }
  async function join(kind, code) {
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 5) return { error: 'Masa kodu 5 haneli.' };
    const s = session(kind);
    const r = await H().post('api/join', Object.assign(look(), { game: kind, code, token: s && s.code === code ? s.token : undefined }));
    if (r && r.code && r.token) store.set('net.' + kind, { code: r.code, token: r.token });
    return r || { error: 'Sunucuya ulaşılamadı.' };
  }

  // Canlı bağlantı: masa her değiştiğinde sunucu yeni durumu gönderir; uygulama öne gelince yeniden bağlanır
  function connect(kind, code, token, on) {
    let es = null, closed = false, warned = 0;
    const open = () => {
      if (es) es.close();
      es = new EventSource(`${H().API || ''}events?code=${code}&token=${token}`);
      es.onmessage = (m) => { warned = 0; try { on.snap(JSON.parse(m.data)); } catch (e) { console.error(e); } };
      es.addEventListener('gone', () => { if (!closed) { forget(kind); on.gone(); } });
      es.onerror = () => { if (!closed && Date.now() - warned > 8000) { warned = Date.now(); H().toast('Bağlantı koptu, yeniden bağlanılıyor…'); } };
    };
    const wake = () => { if (!document.hidden && !closed) open(); };
    document.addEventListener('visibilitychange', wake);
    open();
    return {
      code, token, kind,
      async send(cmd, data) {
        try {
          const r = await fetch((H().API || '') + 'api/cmd', { method: 'POST', body: JSON.stringify(Object.assign({ code, token, cmd }, data || {})) });
          const j = await r.json();
          if (j.gone && !closed) { forget(kind); on.gone(); }
          return j;
        } catch { return { ok: false, error: 'İnternet bağlantını kontrol et.' }; }
      },
      close() { closed = true; document.removeEventListener('visibilitychange', wake); if (es) es.close(); },
    };
  }

  /* ---------- davet ---------- */
  async function share(kind, code) {
    const url = `${H().SITE || location.href.split('?')[0]}?oda=${code}&oyun=${kind}`;
    const text = `ALAZ ${NAMES[kind]} masama gel! Kod: ${code}`;
    try {
      if (navigator.share) return await navigator.share({ title: 'ALAZ ' + NAMES[kind], text, url });
      await navigator.clipboard.writeText(url);
      H().toast('Davet bağlantısı kopyalandı');
    } catch (e) { if (e && e.name !== 'AbortError') H().toast('Masa kodu: ' + code); }
  }
  // Davet bağlantısıyla açılırsa (?oda=12345&oyun=tavla) giriş yapılınca o masaya katılınır
  const params = new URLSearchParams(location.search);
  const invite = /^(tavla|kart)$/.test(params.get('oyun') || '') && /^\d{5}$/.test(params.get('oda') || '') ? { kind: params.get('oyun'), code: params.get('oda') } : null;
  function takeInvite(kind) {
    if (!invite || invite.kind !== kind || invite.used) return null;
    invite.used = true;
    try { history.replaceState(null, '', location.pathname); } catch {}
    return invite.code;
  }

  /* ---------- bekleme odası ---------- */
  function seatCard(s, i, snap) {
    const h = H();
    if (!s) return `<div class="nl-seat empty"><span class="nl-av"><i></i></span><b>Bekleniyor…</b><small>Davet et ya da kodu paylaş</small></div>`;
    const host = i === snap.host;
    return `<div class="nl-seat${i === 0 ? ' me' : ''}${s.connected ? '' : ' off'}"><span class="nl-av">${h.avatar(s.name, i, s.pic)}</span>`
      + `<b>${esc(s.name)}${i === 0 ? ' <em>(sen)</em>' : ''}</b><small>${s.bot ? 'Bilgisayar' : `${s.level}. seviye${s.connected ? '' : ' · bağlantı yok'}`}${host ? ' · <i class="nl-crown">Masa sahibi</i>' : ''}</small></div>`;
  }
  // box: oyunun kendi ekranındaki kap. info: { title, rows: [[ad, değer]] }
  function lobby(box, snap, info, act) {
    const isHost = snap.isHost, filled = snap.seats.filter(Boolean).length, size = snap.seats.length;
    const note = isHost
      ? (filled < size ? (info.botNote || 'Arkadaşın katılınca maçı başlat.') : 'Herkes masada, maçı başlatabilirsin.')
      : 'Masa sahibinin maçı başlatması bekleniyor…';
    box.innerHTML = `<div class="net-lobby">
      <header class="nl-head"><button type="button" class="chip nl-back" aria-label="Masadan kalk">‹</button><h2>${esc(info.title)}</h2><span class="nl-live"><i></i>Online</span></header>
      <div class="nl-body">
        <div class="nl-code"><small>Masa kodu</small><b>${esc(snap.code)}</b>
          <button type="button" class="btn gold nl-share"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6h14v-6"/></svg>Davet et</button>
          <div class="nl-rows">${info.rows.map(([k, v]) => `<span><small>${esc(k)}</small><b>${esc(v)}</b></span>`).join('')}</div></div>
        <div class="nl-seats s${size}">${snap.seats.map((s, i) => seatCard(s, i, snap)).join('')}</div>
      </div>
      <footer class="nl-foot"><p>${esc(note)}</p>${isHost ? `<button type="button" class="btn gold big nl-start"${filled < 2 && !info.soloOk ? ' disabled' : ''}>Maçı başlat</button>` : ''}</footer>
    </div>`;
    box.querySelector('.nl-back').onclick = act.leave;
    box.querySelector('.nl-share').onclick = () => share(snap.kind, snap.code);
    const st = box.querySelector('.nl-start');
    if (st) st.onclick = act.start;
  }

  /* ---------- masa seçimindeki online kısmı ---------- */
  function setupBlock(kind) {
    if (!available()) return `<div class="net-entry off"><b>Arkadaşınla online</b><small>Online masalar internet sürümünde açılır.</small></div>`;
    return `<div class="net-entry"><b><i class="nl-dot"></i>Arkadaşınla online</b>
      <div class="ne-row"><button type="button" class="btn ne-create" data-net="create">Online masa kur</button>
      <form class="ne-join" data-net-form><input inputmode="numeric" maxlength="5" placeholder="Masa kodu" aria-label="Masa kodu"><button type="submit" class="btn">Katıl</button></form></div></div>`;
  }

  /* ---------- sohbet ---------- */
  function chat(host, conn, names) {
    let last = -1, open = false, unread = 0, firstPaint = true;
    const wrap = document.createElement('div');
    wrap.className = 'net-chat';
    wrap.innerHTML = `<button type="button" class="chip nc-btn" aria-label="Sohbet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg><i class="nc-dot" hidden></i></button>
      <div class="nc-panel" hidden><div class="nc-list"></div><div class="nc-emo">${EMOJI.map((e) => `<button type="button" data-e="${e}">${e}</button>`).join('')}</div>
      <form class="nc-form"><input maxlength="120" placeholder="Mesaj yaz" aria-label="Mesaj"><button type="submit" class="btn gold small">Gönder</button></form></div>`;
    host.appendChild(wrap);
    const panel = wrap.querySelector('.nc-panel'), dot = wrap.querySelector('.nc-dot'), list = wrap.querySelector('.nc-list');
    wrap.querySelector('.nc-btn').onclick = () => { open = !open; panel.hidden = !open; if (open) { unread = 0; dot.hidden = true; list.scrollTop = 1e6; wrap.querySelector('input').focus(); } };
    wrap.querySelector('.nc-form').onsubmit = (e) => {
      e.preventDefault();
      const i = wrap.querySelector('input'), t = i.value.trim();
      if (!t) return;
      i.value = '';
      conn.send('chat', { text: t });
    };
    wrap.querySelector('.nc-emo').onclick = (e) => { const b = e.target.closest('[data-e]'); if (b) { conn.send('react', { emoji: b.dataset.e }); open = false; panel.hidden = true; } };
    return {
      update(snap, bubble) {
        const msgs = snap.chat || [];
        list.innerHTML = msgs.length ? msgs.map((m) => `<p class="${m.seat === 0 ? 'mine' : ''}"><b>${esc(m.name)}</b>${esc(m.text)}</p>`).join('') : '<p class="nc-empty">Henüz mesaj yok. Selam ver!</p>';
        if (open) list.scrollTop = 1e6;
        for (const m of msgs) {
          if (m.n <= last) continue;
          if (!firstPaint && m.seat !== 0) { if (bubble) bubble(m.seat, m.text); if (!open) { unread++; dot.hidden = false; } }
        }
        if (msgs.length) last = Math.max(last, msgs[msgs.length - 1].n);
        firstPaint = false;
      },
      remove() { wrap.remove(); },
    };
  }

  // davetle gelindiyse menü açılınca ilgili oyunun ekranında masaya katılınır
  const menu = document.getElementById('menu');
  if (menu && invite) {
    const check = () => {
      if (menu.hidden || !H() || !H().prof || invite.used) return;
      const ui = invite.kind === 'tavla' ? window.AlazTavlaUI : window.AlazKartUI;
      if (ui && ui.joinCode) setTimeout(() => { const c = takeInvite(invite.kind); if (c) ui.joinCode(c); }, 300);
    };
    new MutationObserver(check).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
    setTimeout(check, 800);
  }

  window.AlazNet = { available, create, join, connect, session, forget, share, lobby, setupBlock, chat, takeInvite, EMOJI };
})();
