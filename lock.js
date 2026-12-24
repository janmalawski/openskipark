// Mapa jest zaszyfrowana w app.json (AES-GCM, klucz z hasła przez PBKDF2).
const STORE = 'openskipark-dostep';
const $ = (id) => document.getElementById(id);
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const file = fetch('app.json', { cache: 'no-cache' }).then((r) => {
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
});
file.catch(() => {});

async function derive(password) {
  const { salt, rounds } = await file;
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: rounds }, base, 256));
}
async function decrypt(raw) {
  const { iv, data } = await file;
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, key, bytes(data))));
}
const script = (src) => new Promise((ok, fail) => {
  document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => fail(new Error(src)) }));
});
async function start(app) {
  await Promise.all(['hdf5.js', 'maplibre-gl.js', 'pmtiles.js'].map(script));
  $('lock-css').textContent = app.css;
  document.body.innerHTML = app.body;
  window.openskiparkPoints = app.points;
  await import(URL.createObjectURL(new Blob([app.js], { type: 'text/javascript' })));
}

// Prosta captcha: działanie narysowane na obrazku. Sprawdza ją tylko przeglądarka, więc odsiewa
// przypadkowe boty; prawdziwą ochroną jest szyfrowanie.
const rnd = (a, b) => a + (crypto.getRandomValues(new Uint32Array(1))[0] % (b - a + 1));
let sum = 0;
function newTask() {
  const a = rnd(2, 19), b = rnd(2, 9);
  sum = a + b;
  const cv = $('lock-canvas'), g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height);
  const colors = ['#1c62c4', '#862e9c', '#2b8a3e', '#c2410c', '#17212b'];
  for (let i = 0; i < 7; i++) {
    g.strokeStyle = colors[rnd(0, 4)] + '66';
    g.lineWidth = rnd(2, 4);
    g.beginPath();
    g.moveTo(rnd(0, 60), rnd(0, 112));
    g.bezierCurveTo(rnd(60, 160), rnd(0, 112), rnd(180, 280), rnd(0, 112), rnd(300, 360), rnd(0, 112));
    g.stroke();
  }
  const text = [...String(a), '+', ...String(b), '='];
  text.forEach((ch, i) => {
    g.save();
    g.translate(360 * ((i + 1) / (text.length + 1)), 56 + rnd(-10, 10));
    if (/\d/.test(ch)) g.rotate(rnd(-22, 22) / 100);
    g.font = '700 ' + rnd(58, 70) + 'px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = colors[rnd(0, 4)];
    g.fillText(ch, 0, 0);
    g.restore();
  });
  cv.setAttribute('aria-label', 'Działanie: ' + a + ' plus ' + b); // dla czytników ekranu
  $('lock-sum').value = '';
}

let saved = null;
try { saved = localStorage.getItem(STORE); } catch {}
let app = null;
if (saved) app = await decrypt(bytes(saved)).catch(() => null);
if (app) await start(app);
else {
  $('lock').hidden = false;
  newTask();
  $('lock-new').addEventListener('click', () => { newTask(); $('lock-sum').focus(); });
  $('lock').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (Number($('lock-sum').value.trim()) !== sum) {
      newTask();
      $('lock-status').textContent = 'Zły wynik działania. Spróbuj jeszcze raz.';
      $('lock-sum').focus();
      return;
    }
    $('lock-status').textContent = 'Otwieram…';
    let opened;
    try {
      const raw = await derive($('lock-pass').value.trim());
      opened = await decrypt(raw);
      try { localStorage.setItem(STORE, btoa(String.fromCharCode(...raw))); } catch {}
    } catch (err) {
      $('lock-status').textContent = err.name === 'OperationError' ? 'Złe hasło.' : 'Nie udało się wczytać mapy. Odśwież stronę.';
      newTask();
      return;
    }
    await start(opened);
  });
}
