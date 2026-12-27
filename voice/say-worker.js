// Голос приложения: превращает текст в звук прямо в телефоне, в отдельном потоке.
// Движок sherpa-onnx, голоса Piper, произношение eSpeak NG, см. voice/README.md
let tts = null;
async function load(lang, files) {
  await new Promise((resolve, reject) => {
    self.Module = { wasmBinary: files.wasm, print() {}, printErr() {}, onRuntimeInitialized: resolve, onAbort: e => reject(new Error(String(e))) };
    importScripts('say-engine.js', 'sherpa-onnx-tts.js');
  });
  const put = (dir, name, data) => Module.FS_createDataFile(dir, name, new Uint8Array(data), true, true, true);
  const group = lang === 'fr' ? 'roa' : 'zle';
  Module.FS_createPath('/', 'es/lang/' + group, true, true);
  for (const f of ['phontab', 'phonindex', 'phondata', 'intonations']) put('/es', f, files[f]);
  put('/es', lang + '_dict', files.dict); put('/es/lang/' + group, lang, files.rules);
  put('/', 'model.onnx', files.model); put('/', 'tokens.txt', files.tokens);
  tts = createOfflineTts(Module, { offlineTtsModelConfig: { offlineTtsVitsModelConfig: { model: './model.onnx', tokens: './tokens.txt', dataDir: './es', noiseScale: 0.5, noiseScaleW: 0.6, lengthScale: 1.15 }, numThreads: 1, provider: 'cpu', debug: 0 }, maxNumSentences: 1 });
  if (!tts?.handle) throw new Error('model');
  Module.FS_unlink('/model.onnx');
}
let ready = Promise.reject(new Error('empty'));
ready.catch(() => {});
onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') { ready = load(data.lang, data.files); await ready; postMessage({ type: 'ready' }); }
    if (data.type === 'say') {
      await ready;
      const a = tts.generate({ text: data.text, sid: 0, speed: 1 }), samples = new Float32Array(a.samples);
      let top = 0;
      for (const x of samples) top = Math.max(top, Math.abs(x));
      if (top > 0) for (let i = 0; i < samples.length; i++) samples[i] *= 0.9 / top;
      postMessage({ type: 'sound', id: data.id, samples, rate: a.sampleRate }, [samples.buffer]);
    }
  } catch (e) { postMessage({ type: 'error', id: data.id, message: String(e?.message || e) }); }
};
