// Чтобы приложение открывалось без интернета. Сначала свежая версия из сети, без сети — сохранённая.
const CACHE = 'french-app-14';
const FILES = ['./', 'index.html', 'style.css', 'topics.js', 'logic.js', 'lexicon.js', 'message.js', 'lessons.js', 'tasks.js', 'words-fr.txt', 'words-ru.txt', 'words-near.txt', 'app.js', 'voice.js', 'sound.js', 'voice/say-worker.js', 'voice/say-engine.js', 'voice/sherpa-onnx-tts.js', 'voice/recorder.js', 'voice/worker.js', 'voice/engine.js', 'voice/sherpa-onnx-asr.js', 'manifest.webmanifest', 'frog-180.png', 'frog-192.png', 'frog-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('french-app-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (/\/voice\/.*\.(?:onnx|wasm|txt|bin)$/.test(new URL(e.request.url).pathname)) return; // большие файлы хранит voice.js
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
