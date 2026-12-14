// Emülatörde uygulamayı açar, misafir girişinden masaya kadar gerçek dokunuşlarla ilerler.
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const PKG = 'com.alaz.okey101';
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', maxBuffer: 5e7, timeout: 60000 }).trim(); } catch (e) { return ''; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pid = () => sh(`adb shell pidof ${PKG}`);
let ws, seq = 0; const waiting = new Map();
async function attach() {
  sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid()}`);
  const list = await (await fetch('http://127.0.0.1:9222/json')).json();
  ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) waiting.get(d.id)?.(d.result);
    else if (d.method === 'Runtime.exceptionThrown') console.log('JS HATASI', d.params.exceptionDetails.exception?.description);
    else if (d.method === 'Inspector.targetCrashed') console.log('WEBVIEW COKTU');
  };
  send('Runtime.enable'); send('Inspector.enable');
}
const send = (method, params) => new Promise((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => r(null), 8000); });
const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
async function state(name) {
  sh(`adb exec-out screencap -p > shots/${name}.png`);
  console.log(`--- ${name}: pid=${pid() || 'YOK'}`);
  console.log('sayfa=', await js(`[...document.querySelectorAll('main')].filter(m=>!m.hidden).map(m=>m.id).join()`), 'ekran=', await js(`innerWidth+'x'+innerHeight+' dpr '+devicePixelRatio+' | '+[...document.querySelectorAll('.sheet,.toast,[role=dialog]')].filter(e=>e.getBoundingClientRect().width).map(e=>(e.id||e.className)+': '+e.innerText.slice(0,80).replace(/\\n/g,' ')).join(' ; ')`));
  console.log(await js(`[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return r.width&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b}).map(b=>(b.id||'?')+':'+b.textContent.trim().slice(0,20)).join(' | ')`));
}
async function tap(sel, name) {
  const p = await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return r.width?{x:(r.x+r.width/2)*devicePixelRatio,y:(r.y+r.height/2)*devicePixelRatio}:null})()`);
  if (!p) console.log('BULUNAMADI', sel); else sh(`adb shell input tap ${Math.round(p.x)} ${Math.round(p.y)}`);
  await sleep(7000);
  await state(name);
}
(async () => {
  fs.mkdirSync('shots', { recursive: true });
  sh('adb logcat -c');
  const lc = spawn('adb', ['logcat', '-v', 'brief']);
  lc.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (/FATAL|AndroidRuntime.*(Exception|Caused|Process)|Fatal signal|DEBUG +\(.*(pid:|Cause|signal)|com\.alaz\.okey101.*(died|crash|ANR)|Process com\.alaz|has died|WIN DEATH|lowmemorykiller|renderer.*(crash|gone|killed)|ANR in/i.test(l)) console.log('KAYIT', l.slice(0, 300)); });
  console.log(sh(`adb shell am start -W -n ${PKG}/.MainActivity`));
  await sleep(20000);
  console.log('CIHAZ', sh('adb devices').replace(/\n/g,' '), 'SURUM', sh('adb shell getprop ro.build.version.sdk'), sh('adb shell dumpsys webviewupdate | grep -i "current webview"'));
  if (!pid()) console.log('ACILISTA KAPANDI');
  else {
    await attach();
    await state('1-acilis');
    await tap('#guestBtn', '2-misafir');
    if (await js(`!document.querySelector('#login').hidden`)) { console.log('DOKUNUS ACMADI, JS ile tiklaniyor'); await js(`document.querySelector('#guestBtn').click()`); await sleep(6000); await state('2b-misafir'); }
    for (let i = 0; i < 2; i++) await js(`document.querySelector('.sheet .x, [data-close]')?.click()`);
    await sleep(2000); await state('3-menu');
    await tap('#modeClassic', '4-klasik');
    if (await js(`document.querySelector('#setup').hidden`)) { console.log('DOKUNUS ACMADI, JS ile tiklaniyor'); await js(`document.querySelector('#modeClassic').click()`); await sleep(3000); await state('4b-klasik'); }
    await tap('#practice', '5-masa');
    if (!(await js(`!document.querySelector('#setup').hidden`)) === false) { await js(`document.querySelector('#practice').click()`); await sleep(8000); await state('5b-masa'); }
    await sleep(30000); await state('6-masa-30sn');
  }
  console.log('SONUC pid=', pid() || 'YOK');
  console.log(sh(`adb logcat -d -b crash,main | grep -E "FATAL|AndroidRuntime|Caused by|chromium.*(ERROR|Uncaught)|Console|crashed|${PKG}.*(died|crash)|Force finishing|lowmemorykiller" | head -80`));
  process.exit(0);
})().catch((e) => { console.log('TEST HATASI', e.message); console.log('pid=', pid()); console.log(sh('adb logcat -d -b crash | head -60')); process.exit(0); });
