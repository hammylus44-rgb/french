// Голосовой ввод: запись, определение конца фразы и распознавание в телефоне (voice/worker.js).
// Встроенное распознавание iPhone с иконки «Домой» не работает, поэтому здесь своё.
const VOICE_CACHE = 'french-voice-1';
const VOICE_FILES = {
  engine: { wasm: ['voice/engine.wasm', 11545586] },
  ru: { encoder: ['voice/ru/encoder.onnx', 26214060], decoder: ['voice/ru/decoder.onnx', 2093080], joiner: ['voice/ru/joiner.onnx', 259417], tokens: ['voice/ru/tokens.txt', 6388] },
  fr: { encoder: ['voice/fr/encoder.onnx', 70092599], decoder: ['voice/fr/decoder.onnx', 617488], joiner: ['voice/fr/joiner.onnx', 336817], tokens: ['voice/fr/tokens.txt', 5415] },
  // Голос приложения, см. sound.js
  'say-fr': { wasm: ['voice/say/engine.wasm', 11779250], model: ['voice/say/fr/model.onnx', 18579718], tokens: ['voice/say/fr/tokens.txt', 921], dict: ['voice/say/fr/dict.bin', 63727], rules: ['voice/say/fr/lang.bin', 79], phontab: ['voice/say/phontab.bin', 55796], phonindex: ['voice/say/phonindex.bin', 39074], phondata: ['voice/say/phondata.bin', 550424], intonations: ['voice/say/intonations.bin', 2040] },
  'say-ru': { wasm: ['voice/say/engine.wasm', 11779250], model: ['voice/say/ru/model.onnx', 18579710], tokens: ['voice/say/ru/tokens.txt', 907], dict: ['voice/say/ru/dict.bin', 8532392], rules: ['voice/say/ru/lang.bin', 57], phontab: ['voice/say/phontab.bin', 55796], phonindex: ['voice/say/phonindex.bin', 39074], phondata: ['voice/say/phondata.bin', 550424], intonations: ['voice/say/intonations.bin', 2040] },
};
const voiceSupported = () => !!(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode && window.Worker && window.WebAssembly && window.caches);
const voiceList = lang => ({ ...VOICE_FILES.engine, ...VOICE_FILES[lang] });

async function voiceMissing(lang) {
  const c = await caches.open(VOICE_CACHE), out = [];
  for (const [path, size] of Object.values(voiceList(lang))) if (!(await c.match(path))) out.push([path, size]);
  return out;
}
// Скачивает недостающее. Обрыв не страшен: уже скачанные файлы второй раз не качаются.
async function voiceDownload(langs, onProgress, signal) {
  const c = await caches.open(VOICE_CACHE), need = new Map();
  for (const l of langs) for (const [p, s] of await voiceMissing(l)) need.set(p, s);
  const total = [...need.values()].reduce((a, b) => a + b, 0);
  let done = 0;
  for (const [path, size] of need) {
    const r = await fetch(path, { signal });
    if (!r.ok || !r.body) throw new Error('download ' + r.status);
    const data = new Uint8Array(size), reader = r.body.getReader();
    let n = 0;
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      if (n + value.length > size) throw new Error('size');
      data.set(value, n); n += value.length;
      onProgress((done + n) / total);
    }
    if (n !== size) throw new Error('size');
    await c.put(path, new Response(data, { headers: { 'Content-Type': 'application/octet-stream' } }));
    done += size;
  }
  navigator.storage?.persist?.().catch(() => {});
}

// В памяти держим модель одного языка: две сразу iPhone может не выдержать.
const engine = { worker: null, lang: '', ready: null, jobs: new Map(), id: 0 };
// Метка остаётся, только если приложение закрылось во время загрузки модели, то есть не хватило памяти
const loadingMark = on => { try { on ? localStorage.setItem('french-app-voice-loading', '1') : localStorage.removeItem('french-app-voice-loading'); } catch {} };
function dropEngine(error) {
  if (engine.worker) loadingMark(false);
  engine.worker?.terminate();
  for (const job of engine.jobs.values()) job.reject(error || new Error('stopped'));
  engine.jobs.clear();
  Object.assign(engine, { worker: null, lang: '', ready: null });
}
function loadEngine(lang) {
  if (engine.lang === lang && engine.ready) return engine.ready;
  dropSayer(); // вместе с голосом приложения может не хватить памяти
  dropEngine();
  const w = engine.worker = new Worker('voice/worker.js');
  engine.lang = lang;
  engine.ready = new Promise((resolve, reject) => {
    w.onmessage = ({ data }) => {
      if (data.type === 'ready') { loadingMark(false); return resolve(); }
      const job = engine.jobs.get(data.id);
      engine.jobs.delete(data.id);
      if (data.type === 'text') job?.resolve(data.text);
      else { const e = new Error(data.message); reject(e); job?.reject(e); if (engine.worker === w) dropEngine(e); }
    };
    w.onerror = e => { const err = new Error(e.message || 'worker'); reject(err); if (engine.worker === w) dropEngine(err); };
    (async () => {
      const c = await caches.open(VOICE_CACHE), files = {};
      for (const [k, [path]] of Object.entries(voiceList(lang))) {
        const r = await c.match(path);
        if (!r) throw new Error('missing ' + path);
        files[k] = await r.arrayBuffer();
      }
      if (engine.worker !== w) return;
      loadingMark(true);
      w.postMessage({ type: 'load', lang, files }, Object.values(files));
    })().catch(e => { reject(e); if (engine.worker === w) dropEngine(e); });
  });
  engine.ready.catch(() => {});
  return engine.ready;
}
async function recognizeSpeech(lang, samples, rate) {
  await loadEngine(lang);
  return new Promise((resolve, reject) => {
    const id = ++engine.id;
    engine.jobs.set(id, { resolve, reject });
    engine.worker.postMessage({ type: 'audio', id, samples, rate }, [samples.buffer]);
  });
}

// Запись останавливается сама через секунду тишины после слов, через 5 секунд без речи или по повторному нажатию.
// Вызывать прямо из нажатия: иначе iPhone не разрешит включить звук.
function recordSpeech() {
  soundMode('play-and-record');
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const resumed = ctx.resume();
  let finish, stream, node, src, closed = false, manual = false;
  const chunks = [];
  const close = () => {
    if (closed) return;
    closed = true;
    stream?.getTracks().forEach(t => t.stop());
    try { src?.disconnect(); node?.disconnect(); } catch {}
    ctx.close().catch(() => {});
  };
  const result = (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      if (closed) { stream.getTracks().forEach(t => t.stop()); return null; }
      await resumed; await ctx.audioWorklet.addModule('voice/recorder.js');
      if (closed) return null;
      node = new AudioWorkletNode(ctx, 'recorder', { numberOfInputs: 1, numberOfOutputs: 1 });
      src = ctx.createMediaStreamSource(stream);
      src.connect(node); node.connect(ctx.destination); // на выходе тишина, но без подключения iPhone не запускает обработку
      const rate = ctx.sampleRate;
      let floor = 0.01, heard = 0, quiet = 0, time = 0, speech = false, lastChunk = Date.now();
      await new Promise((resolve, reject) => {
        const watch = setInterval(() => { if (Date.now() - lastChunk > 3000) { clearInterval(watch); chunks.length ? resolve() : reject(new Error('no audio')); } }, 500);
        finish = () => { clearInterval(watch); resolve(); };
        node.port.onmessage = ({ data }) => {
          lastChunk = Date.now();
          chunks.push(data);
          const dt = data.length / rate;
          let sum = 0;
          for (const x of data) sum += x * x;
          const level = Math.sqrt(sum / data.length);
          time += dt;
          if (time < 0.15) return; // щелчок включения микрофона
          floor = level < floor ? level * 0.5 + floor * 0.5 : Math.min(floor * (1 + 0.15 * dt), 0.03);
          if (level > Math.max(floor * 3, 0.006)) { heard += dt; quiet = 0; if (heard > 0.12) speech = true; }
          else { quiet += dt; if (!speech && quiet > 0.3) heard = 0; }
          if ((speech && quiet > 1.1) || (!speech && time > 5) || time > 14) finish();
        };
      });
      const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) { all.set(c, at); at += c.length; }
      return speech || (manual && time > 0.4) ? { samples: all, rate } : null;
    } finally { close(); }
  })();
  return { result, stop: () => { manual = true; finish ? finish() : close(); }, cancel: () => { close(); finish?.(); } };
}
