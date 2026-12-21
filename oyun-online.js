/* SESLİ SOHBET ANAHTARI — şimdilik kapalı (20 Ara 2026, ücretsiz sunucular yorulmasın diye).
   Geri açmak için: burayı true yap, sunucuda SESLI_SOHBET=1 ortam değişkenini ekle,
   Android'de AndroidManifest.xml'e RECORD_AUDIO + MODIFY_AUDIO_SETTINGS, iPhone'da Info.plist'e
   NSMicrophoneUsageDescription izinlerini geri koy ve gizlilik.html'deki bölümü geri al. */
window.ALAZ_SESLI_SOHBET = false;
document.documentElement.classList.toggle('sesli-sohbet', window.ALAZ_SESLI_SOHBET === true);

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

  // masa açarken seçilen sesli sohbet tercihi (son seçim hatırlanır)
  const voicePref = () => window.ALAZ_SESLI_SOHBET === true && store.get('net.voice') !== 0;
  async function create(kind, options) {
    options = Object.assign({}, options, { voice: voicePref(), open: !window.AlazLobi || window.AlazLobi.openPref() });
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
      es.addEventListener('voice', (m) => { try { if (window.AlazVoice) window.AlazVoice.onVoice(JSON.parse(m.data)); } catch (e) { console.error(e); } });
      es.addEventListener('rtc', (m) => { try { if (window.AlazVoice) window.AlazVoice.onRtc(JSON.parse(m.data)); } catch (e) { console.error(e); } });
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
    if (window.ALAZ_SESLI_SOHBET !== true && info.rows) info = Object.assign({}, info, { rows: info.rows.filter((r) => r[0] !== 'Sesli sohbet') });
    const isHost = snap.isHost, filled = snap.seats.filter(Boolean).length, size = snap.seats.length;
    const note = isHost
      ? (filled < size ? (info.botNote || 'Arkadaşın katılınca maçı başlat.') : 'Herkes masada, maçı başlatabilirsin.')
      : 'Masa sahibinin maçı başlatması bekleniyor…';
    box.innerHTML = `<div class="net-lobby">
      <header class="nl-head"><button type="button" class="chip nl-back" aria-label="Masadan kalk">‹</button><h2>${esc(info.title)}</h2><span class="nl-live"><i></i>Online</span></header>
      <div class="nl-body">
        <div class="nl-code"><small>Masa kodu</small><b>${esc(snap.code)}</b>
          <button type="button" class="btn gold nl-call"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6M19 8v6M16 11h6"/></svg>Oyuncu çağır</button>
          <button type="button" class="btn nl-share"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6h14v-6"/></svg>Bağlantı paylaş</button>
          <div class="nl-rows">${info.rows.map(([k, v]) => `<span><small>${esc(k)}</small><b>${esc(v)}</b></span>`).join('')}</div></div>
        <div class="nl-seats s${size}">${snap.seats.map((s, i) => seatCard(s, i, snap)).join('')}</div>
      </div>
      <footer class="nl-foot"><p>${esc(note)}</p>${isHost ? `<button type="button" class="btn gold big nl-start"${filled < 2 && !info.soloOk ? ' disabled' : ''}>Maçı başlat</button>` : ''}</footer>
    </div>`;
    box.querySelector('.nl-back').onclick = act.leave;
    box.querySelector('.nl-share').onclick = () => share(snap.kind, snap.code);
    box.querySelector('.nl-call').onclick = () => (window.AlazLobi ? window.AlazLobi.inviteSheet() : share(snap.kind, snap.code));
    const st = box.querySelector('.nl-start');
    if (st) st.onclick = act.start;
  }

  /* ---------- masa seçimindeki online kısmı ---------- */
  function setupBlock(kind) {
    if (!available()) return `<div class="net-entry off"><b>Arkadaşınla online</b><small>Online masalar internet sürümünde açılır.</small></div>`;
    return `<div class="net-entry"><b><i class="nl-dot"></i>Arkadaşınla online</b>
      <div class="ne-voice" role="group" aria-label="Sesli sohbet"${window.ALAZ_SESLI_SOHBET === true ? '' : ' hidden'}><span>Sesli sohbet</span><button type="button" data-voice="1" class="${voicePref() ? 'on' : ''}">Evet</button><button type="button" data-voice="0" class="${voicePref() ? '' : 'on'}">Hayır</button></div>
      <div class="ne-open" role="group" aria-label="Masa görünürlüğü"><span>Masa</span><button type="button" data-open="1" class="${!window.AlazLobi || window.AlazLobi.openPref() ? 'on' : ''}">Herkese açık</button><button type="button" data-open="0" class="${window.AlazLobi && !window.AlazLobi.openPref() ? 'on' : ''}">Yalnız kodla</button></div>
      <div class="ne-row"><button type="button" class="btn ne-create" data-net="create">Online masa kur</button>
      <form class="ne-join" data-net-form><input inputmode="numeric" maxlength="5" placeholder="Masa kodu" aria-label="Masa kodu"><button type="submit" class="btn">Katıl</button></form></div></div>`;
  }

  // Evet / Hayır düğmeleri (Tavla ve Dört Renk masa seçimi, okey online bölümü)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-voice]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    store.set('net.voice', b.dataset.voice === '1' ? 1 : 0);
    for (const x of document.querySelectorAll('[data-voice]')) x.classList.toggle('on', x.dataset.voice === b.dataset.voice);
  }, true);

  for (const x of document.querySelectorAll('[data-voice]')) x.classList.toggle('on', (x.dataset.voice === '1') === voicePref());

  /* ---------- sohbet ---------- */
  function chat(host, conn, names) {
    let last = -1, open = false, unread = 0, firstPaint = true;
    const wrap = document.createElement('div');
    wrap.className = 'net-chat';
    wrap.innerHTML = `<button type="button" class="chip nc-btn" aria-label="Sohbet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg><i class="nc-dot" hidden></i></button>
      <div class="nc-panel" hidden><div class="nc-list"></div><div class="nc-emo">${EMOJI.map((e) => `<button type="button" data-e="${e}">${e}</button>`).join('')}</div>
      <form class="nc-form"><input maxlength="120" autocomplete="off" enterkeyhint="send" placeholder="Mesaj yaz" aria-label="Mesaj"><button type="submit" class="btn gold small">Gönder</button></form></div>`;
    host.appendChild(wrap);
    const panel = wrap.querySelector('.nc-panel'), dot = wrap.querySelector('.nc-dot'), list = wrap.querySelector('.nc-list');
    wrap.querySelector('.nc-btn').onclick = () => { open = !open; panel.hidden = !open; if (open) { unread = 0; dot.hidden = true; list.scrollTop = 1e6; if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) wrap.querySelector('input').focus(); } };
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

  window.AlazNet = { available, create, join, connect, session, forget, share, lobby, setupBlock, chat, takeInvite, EMOJI, voicePref };
})();

/* ---------- sesli sohbet (okey, Tavla ve Dört Renk online masaları) ----------
   Her oyuncu kendi isterse açar. Açanlar (en çok 4 kişi) birbirine doğrudan bağlanır (WebRTC);
   ses sunucuya uğramaz, kaydedilmez. Sunucu yalnızca kimin açtığını duyurur ve bağlantı mesajlarını iletir.
   Açmayan oyuncu kimseyi duymaz, kimse de onu duymaz. */
(function () {
  'use strict';
  if (window.ALAZ_SESLI_SOHBET !== true) return;   // kapalıyken mikrofon kodu hiç çalışmaz, düğme eklenmez
  const H = () => window.AlazHost;
  const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>';
  const MIC_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7M4 4l16 16"/></svg>';
  let ctx = null, stream = null, on = false, starting = false, list = { me: -1, n: 4, on: [] };
  const peers = new Map();
  let actx = null, meter = 0;
  const btns = new Set();

  function attach(c) {
    // c: { send(cmd, data), host: eleman (düğme buraya eklenir), seatEl(abs, me, n) → oyuncu kutusu, humans() → masadaki insan sayısı }
    if (ctx && ctx.key === c.key) { ctx = Object.assign(ctx, c); paint(); return; }
    detach();
    ctx = c;
    list = { me: -1, n: 4, on: [] };
    if (c.host) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip vc-btn' + (c.cls ? ' ' + c.cls : '');
      b.setAttribute('aria-pressed', 'false');
      b.onclick = (e) => { e.stopPropagation(); toggle(); };
      if (c.before && c.before.parentNode === c.host) c.host.insertBefore(b, c.before); else c.host.appendChild(b);
      btns.add(b);
    }
    paint();
    // ilk online masada bir kez: düğmenin yeri söylenir
    setTimeout(() => {
      if (!ctx || (ctx.hide && ctx.hide())) return;
      try { if (localStorage.getItem('vc.tip')) return; localStorage.setItem('vc.tip', '1'); } catch { return; }
      H().toast('Sesli sohbet için mikrofon düğmesine bas');
    }, 2500);
  }
  function detach() {
    if (on && ctx) { try { ctx.send('voice', { on: false }); } catch {} }
    stopLocal();
    for (const b of btns) b.remove();
    btns.clear();
    ctx = null;
  }
  // masa yeniden çizilince düğme kaybolduysa yeniden ekle
  function ensure(host, before, cls) {
    if (!ctx || !host) return;
    for (const b of btns) if (!b.isConnected) btns.delete(b);
    if ([...btns].some((b) => host.contains(b))) return;
    ctx.host = host; ctx.before = before; ctx.cls = cls;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip vc-btn' + (cls ? ' ' + cls : '');
    b.onclick = (e) => { e.stopPropagation(); toggle(); };
    if (before && before.parentNode === host) host.insertBefore(b, before); else host.appendChild(b);
    btns.add(b);
    paint();
  }
  function others() { return list.on.filter((s) => s !== list.me); }
  function paint() {
    const n = others().length;
    for (const b of btns) {
      b.innerHTML = (on ? MIC : MIC_OFF) + (on && n ? `<i class="vc-n">${n + 1}</i>` : '');
      b.classList.toggle('vc-on', on);
      b.classList.toggle('vc-wait', starting);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', on ? 'Sesli sohbeti kapat' : 'Sesli sohbeti aç');
      b.title = on ? (n ? `Sesli sohbet açık: ${n + 1} kişi` : 'Sesli sohbet açık, diğerleri bekleniyor') : 'Sesli sohbet';
      // yalnız bilgisayara karşı açılan masada gizli; arkadaş masasında hep görünür (arkadaşlar gelmeden de açılabilir)
      b.hidden = !!(ctx && ctx.hide && ctx.hide() && !on);
    }
  }
  async function toggle() {
    if (!ctx || starting) return;
    if (on) {
      on = false;
      stopLocal();
      ctx.send('voice', { on: false });
      paint();
      H().toast('Sesli sohbet kapandı');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.RTCPeerConnection) { H().toast('Bu cihazda sesli sohbet açılamıyor'); return; }
    starting = true; paint();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) {
      starting = false; paint();
      H().toast(e && e.name === 'NotAllowedError' ? 'Mikrofon izni verilmedi. Ayarlardan izin verebilirsin.' : 'Mikrofon açılamadı');
      return;
    }
    on = true;   // sunucu duyurmadan önce açık say: ilk bağlantı mesajı kaçmasın
    const r = await ctx.send('voice', { on: true });
    starting = false;
    if (!r || r.ok === false) { stopLocal(); paint(); H().toast((r && r.error) || 'Sesli sohbet açılamadı'); return; }
    startMeter();
    paint();
    H().toast(others().length ? 'Sesli sohbet açık' : 'Sesli sohbet açık. Diğer oyuncular açınca birbirinizi duyacaksınız.');
    sync();
  }
  function stopLocal() {
    for (const [s] of peers) closePeer(s);
    if (stream) { for (const t of stream.getTracks()) t.stop(); stream = null; }
    on = false;
    clearInterval(meter); meter = 0;
    document.querySelectorAll('.vspeak').forEach((x) => x.classList.remove('vspeak'));
  }
  function onVoice(v) {
    list = { me: v.me, n: v.n || 4, on: Array.isArray(v.on) ? v.on : [] };
    // bağlantı yenilendi ama ben açıktım: sunucuya yeniden söyle
    if (on && ctx && !list.on.includes(list.me)) ctx.send('voice', { on: true });
    sync();
    paint();
  }
  function sync() {
    if (!on) return;
    const want = new Set(others());
    for (const [s] of peers) if (!want.has(s)) closePeer(s);
    for (const s of want) if (!peers.has(s) && list.me < s) makePeer(s, true);
  }
  function makePeer(s, offer) {
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const p = { pc, audio: null, pend: [], an: null, retry: 0 };
    peers.set(s, p);
    if (stream) for (const t of stream.getTracks()) pc.addTrack(t, stream);
    pc.onicecandidate = (e) => { if (e.candidate && ctx) ctx.send('rtc', { to: s, data: { c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate } }); };
    pc.ontrack = (e) => {
      if (!p.audio) { p.audio = document.createElement('audio'); p.audio.autoplay = true; p.audio.setAttribute('playsinline', ''); p.audio.className = 'vc-audio'; document.body.appendChild(p.audio); }
      p.audio.srcObject = e.streams[0] || new MediaStream([e.track]);
      const pl = p.audio.play(); if (pl && pl.catch) pl.catch(() => {});
      p.an = analyser(p.audio.srcObject);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && peers.get(s) === p) {
        closePeer(s);
        if (on && list.me < s && p.retry < 2) setTimeout(() => { if (on && !peers.has(s) && others().includes(s)) { makePeer(s, true).retry = p.retry + 1; } }, 1500);
      }
    };
    if (offer) {
      pc.createOffer({ offerToReceiveAudio: true }).then((o) => pc.setLocalDescription(o)).then(() => { if (ctx) ctx.send('rtc', { to: s, data: { sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription } }); }).catch((e) => console.error('ses', e));
    }
    return p;
  }
  function closePeer(s) {
    const p = peers.get(s);
    if (!p) return;
    peers.delete(s);
    try { p.pc.close(); } catch {}
    if (p.audio) { p.audio.srcObject = null; p.audio.remove(); }
  }
  async function onRtc(m) {
    if (!on || !m || !m.d) return;
    const s = m.from;
    let p = peers.get(s);
    try {
      if (m.d.sdp) {
        if (m.d.sdp.type === 'offer') { if (p) closePeer(s); p = makePeer(s, false); }
        if (!p) return;
        await p.pc.setRemoteDescription(m.d.sdp);
        if (m.d.sdp.type === 'offer') {
          const a = await p.pc.createAnswer();
          await p.pc.setLocalDescription(a);
          ctx.send('rtc', { to: s, data: { sdp: p.pc.localDescription.toJSON ? p.pc.localDescription.toJSON() : p.pc.localDescription } });
        }
        for (const c of p.pend.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
      } else if (m.d.c) {
        if (!p) return;
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(m.d.c).catch(() => {});
        else p.pend.push(m.d.c);
      }
    } catch (e) { console.error('ses', e); }
  }
  // konuşanın kutusu parlar
  function analyser(st) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume().catch(() => {});
      const a = actx.createAnalyser(); a.fftSize = 512;
      actx.createMediaStreamSource(st).connect(a);
      return a;
    } catch { return null; }
  }
  let mine = null;
  function level(a) {
    if (!a) return 0;
    const d = new Uint8Array(a.fftSize); a.getByteTimeDomainData(d);
    let sum = 0; for (const x of d) { const v = (x - 128) / 128; sum += v * v; }
    return Math.sqrt(sum / d.length);
  }
  function startMeter() {
    mine = stream ? analyser(stream) : null;
    clearInterval(meter);
    meter = setInterval(() => {
      if (!on || !ctx || !ctx.seatEl) return;
      const lv = new Map([[list.me, level(mine)]]);
      for (const [s, p] of peers) lv.set(s, level(p.an));
      for (const s of list.on) {
        const el = ctx.seatEl(s, list.me, list.n);
        if (el) el.classList.toggle('vspeak', (lv.get(s) || 0) > 0.035);
      }
    }, 160);
  }
  setInterval(() => { if (ctx) paint(); }, 2000);
  window.AlazVoice = { attach, detach, ensure, onVoice, onRtc, isOn: () => on, peers: () => [...peers.keys()], list: () => list,
    rel: (abs) => (list.me < 0 ? abs : (abs - list.me + list.n) % list.n) };
})();
