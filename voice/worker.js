// Распознавание речи прямо в телефоне, в отдельном потоке. Звук никуда не отправляется.
// Движок sherpa-onnx (Apache 2.0), модели Vosk и Kroko-ASR, см. voice/README.md
let recognizer = null;

async function load(files) {
  await new Promise((resolve, reject) => {
    self.Module = { wasmBinary: files.wasm, print() {}, printErr() {}, onRuntimeInitialized: resolve, onAbort: e => reject(new Error(String(e))) };
    importScripts('engine.js', 'sherpa-onnx-asr.js');
  });
  const put = (name, data) => { Module.FS_createDataFile('/', name, new Uint8Array(data), true, true, true); return './' + name; };
  recognizer = createOnlineRecognizer(Module, {
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: put('encoder.onnx', files.encoder), decoder: put('decoder.onnx', files.decoder), joiner: put('joiner.onnx', files.joiner) },
      tokens: put('tokens.txt', files.tokens), numThreads: 1, provider: 'cpu', debug: 0,
    },
    decodingMethod: 'modified_beam_search', maxActivePaths: 4, enableEndpoint: 0,
  });
  if (!recognizer?.handle) throw new Error('model');
  for (const f of ['encoder.onnx', 'decoder.onnx', 'joiner.onnx']) Module.FS_unlink('/' + f); // модель уже в памяти, вторая копия не нужна
}

function recognize(samples, rate) {
  // Тишина в начале и в конце нужна модели, чтобы не потерять первые и последние звуки
  const before = Math.round(rate * 0.3), padded = new Float32Array(before + samples.length + Math.round(rate * 1.5));
  padded.set(samples, before);
  const stream = recognizer.createStream();
  try {
    stream.acceptWaveform(rate, padded);
    stream.inputFinished();
    while (recognizer.isReady(stream)) recognizer.decode(stream);
    return recognizer.getResult(stream).text.trim();
  } finally { stream.free(); }
}

let ready = Promise.reject(new Error('empty'));
ready.catch(() => {});
onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') { ready = load(data.files); await ready; postMessage({ type: 'ready' }); }
    if (data.type === 'audio') { await ready; postMessage({ type: 'text', id: data.id, text: recognize(data.samples, data.rate) }); }
  } catch (e) { postMessage({ type: 'error', id: data.id, message: String(e?.message || e) }); }
};
