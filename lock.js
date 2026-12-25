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

let saved = null;
try { saved = localStorage.getItem(STORE); } catch {}
let app = null;
if (saved) app = await decrypt(bytes(saved)).catch(() => null);
if (app) await start(app);
else {
  $('lock').hidden = false;
  $('lock').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('lock-status').textContent = 'Otwieram…';
    let opened;
    try {
      const raw = await derive($('lock-pass').value.trim());
      opened = await decrypt(raw);
      try { localStorage.setItem(STORE, btoa(String.fromCharCode(...raw))); } catch {}
    } catch (err) {
      $('lock-status').textContent = err.name === 'OperationError' ? 'Złe hasło.' : 'Nie udało się wczytać mapy. Odśwież stronę.';
      return;
    }
    await start(opened);
  });
}
