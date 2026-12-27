// Озвучка. Встроенный голос iPhone в приложении с экрана «Домой» может молчать и не сообщать об ошибке,
// поэтому у приложения есть свой голос: он скачивается один раз и работает в телефоне (voice/say-worker.js).
const SOUND_KEY = 'french-app-sound', SOUND_MARK = 'french-app-sound-loading';
const soundPref = () => { try { return localStorage.getItem(SOUND_KEY) || ''; } catch { return ''; } }; // '', 'phone' или 'own:fr,ru'
const setSoundPref = v => { try { localStorage.setItem(SOUND_KEY, v); } catch {} };
const ownVoice = lang => soundPref().startsWith('own:') && soundPref().slice(4).split(',').includes(lang);
const ownSupported = () => !!(window.Worker && window.WebAssembly && window.caches && (window.AudioContext || window.webkitAudioContext));

// Режим звука iPhone: playback слышно и при включённом беззвучном режиме, для записи нужен другой
const soundMode = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };
const speech = { run: 0, now: null, broken: false, button: null };

// ---------- проигрывание ----------
let player = null, playing = null;
// Вызывать прямо из нажатия: иначе iPhone не разрешит звук
function unlockSound() {
  soundMode('playback');
  if (!player || player.state === 'closed') player = new (window.AudioContext || window.webkitAudioContext)();
  if (player.state !== 'running') player.resume().catch(() => {});
}
function markButton(b) {
  speech.button?.classList.remove('on');
  speech.button = b || null;
  b?.classList.add('on');
}
function stopSound() {
  speech.run++;
  if (playing) { playing.onended = null; try { playing.stop(); } catch {} playing = null; }
  if ('speechSynthesis' in window && speechSynthesis.speaking) speechSynthesis.cancel();
  markButton(null);
}

// ---------- свой голос ----------
const sayer = { worker: null, lang: '', ready: null, jobs: new Map(), id: 0 };
const sounds = new Map(); // уже произнесённое, чтобы второй раз звучало сразу
const soundMark = on => { try { on ? localStorage.setItem(SOUND_MARK, '1') : localStorage.removeItem(SOUND_MARK); } catch {} };
function dropSayer(error) {
  if (sayer.worker) soundMark(false);
  sayer.worker?.terminate();
  for (const j of sayer.jobs.values()) j.reject(error || new Error('stopped'));
  sayer.jobs.clear();
  Object.assign(sayer, { worker: null, lang: '', ready: null });
}
function loadSayer(lang) {
  if (sayer.lang === lang && sayer.ready) return sayer.ready;
  dropSayer(); if (!talk.phase) dropEngine(); // распознавание речи тоже занимает много памяти
  const w = sayer.worker = new Worker('voice/say-worker.js');
  sayer.lang = lang;
  sayer.ready = new Promise((resolve, reject) => {
    const fail = e => { reject(e); if (sayer.worker === w) dropSayer(e); };
    w.onmessage = ({ data }) => {
      if (data.type === 'ready') { soundMark(false); return resolve(); }
      const job = sayer.jobs.get(data.id);
      sayer.jobs.delete(data.id);
      if (data.type === 'sound') job?.resolve(data); else { const e = new Error(data.message); job?.reject(e); fail(e); }
    };
    w.onerror = e => fail(new Error(e.message || 'worker'));
    (async () => {
      const c = await caches.open(VOICE_CACHE), files = {};
      for (const [k, [path]] of Object.entries(voiceList('say-' + lang))) {
        const r = await c.match(path);
        if (!r) throw new Error('missing');
        files[k] = await r.arrayBuffer();
      }
      if (sayer.worker !== w) return;
      soundMark(true);
      w.postMessage({ type: 'load', lang, files }, Object.values(files));
    })().catch(fail);
  });
  sayer.ready.catch(() => {});
  return sayer.ready;
}
async function makeSound(text, lang) {
  const key = lang + text;
  if (sounds.has(key)) return sounds.get(key);
  await loadSayer(lang);
  const s = await new Promise((resolve, reject) => { const id = ++sayer.id; sayer.jobs.set(id, { resolve, reject }); sayer.worker.postMessage({ type: 'say', id, text }); });
  sounds.set(key, s);
  if (sounds.size > 60) sounds.delete(sounds.keys().next().value);
  return s;
}
async function ownSpeak(text, lang, run) {
  const s = await makeSound(text, lang);
  if (run !== speech.run) return;
  for (let i = 0; player.state !== 'running' && i < 15; i++) { player.resume().catch(() => {}); await new Promise(r => setTimeout(r, 100)); }
  if (run !== speech.run) return;
  if (player.state !== 'running') { player.close?.().catch(() => {}); player = null; throw new Error('blocked'); }
  const buf = player.createBuffer(1, s.samples.length, s.rate), src = player.createBufferSource();
  buf.getChannelData(0).set(s.samples);
  src.buffer = buf; src.connect(player.destination);
  playing = src;
  await new Promise(r => { src.onended = r; src.start(); });
  if (playing === src) playing = null;
}

// ---------- голос iPhone ----------
function phoneSpeak(text, lang, run) {
  return new Promise((resolve, reject) => {
    if (!('speechSynthesis' in window)) return reject(new Error('none'));
    const synth = speechSynthesis;
    const say = again => {
      if (run !== speech.run) return resolve();
      const u = speech.now = new SpeechSynthesisUtterance(text); // ссылку держим, иначе Safari теряет события
      const same = synth.getVoices().filter(v => (v.lang || '').replace('_', '-').toLowerCase().startsWith(lang));
      u.lang = lang === 'fr' ? 'fr-FR' : 'ru-RU'; u.rate = 0.9;
      // Выбранный голос может быть не скачан, поэтому вторая попытка идёт без него
      const v = same.find(x => x.lang.replace('_', '-') === u.lang) || same[0];
      if (v && !again) u.voice = v;
      let started = false;
      const failed = () => {
        if (run !== speech.run) return resolve();
        if (started) return;
        started = true;
        if (again) return reject(new Error('silent'));
        synth.cancel(); setTimeout(() => say(true), 300);
      };
      u.onstart = () => { started = true; speech.broken = false; };
      u.onend = () => { started = true; resolve(); };
      u.onerror = e => /interrupted|canceled/.test(e.error) ? resolve() : failed();
      synth.resume();
      synth.speak(u);
      setTimeout(failed, 2500);
    };
    // Safari молча теряет фразу, если она идёт сразу после cancel(). Поэтому останавливаем только то, что звучит, и ждём.
    if (synth.speaking || synth.pending) { synth.cancel(); setTimeout(say, 250); } else say();
  });
}

// auto — приложение озвучивает само: без вопросов, а об ошибке говорим один раз
async function speak(text, lang = 'fr', auto = false, button = null) {
  let run;
  try {
    const own = ownVoice(lang);
    if (!own && soundPref() !== 'phone') { if (!auto) soundSetup(lang, text); return; }
    const wasPhone = 'speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending);
    if (own || !wasPhone) stopSound(); else { speech.run++; markButton(null); }
    run = speech.run;
    markButton(button);
    if (own) { unlockSound(); await ownSpeak(text, lang, run); speech.broken = false; } else { soundMode('playback'); await phoneSpeak(text, lang, run); }
  } catch (e) {
    if (run !== speech.run) return;
    const first = !speech.broken;
    speech.broken = true;
    if (e?.message === 'missing') { setSoundPref(''); if (!auto) soundSetup(lang, text); }
    else if (!auto && !ownVoice(lang)) soundSetup(lang, text, 'Голос iPhone не включился.');
    else if (first || !auto) toast(e?.message === 'blocked' ? 'iPhone не дал включить звук. Нажмите на кнопку ещё раз.' : e?.message === 'silent' ? 'Звук не включился. Проверьте громкость.' : `Звук не включился (${String(e?.message || e).slice(0, 60)}).`);
    soundFailed();
  } finally { if (run === speech.run) markButton(null); }
}
const soundBtn = (text, lang) => { const b = iconBtn('sound', 'Послушать', e => { e.stopPropagation(); speak(text, lang, false, b); }); b.classList.add('sound'); return b; };

// Предложение скачать голос. Открывается по первому нажатию на звук и из настроек.
async function soundSetup(lang = 'fr', text = '', why = '') {
  const other = lang === 'fr' ? 'ru' : 'fr', names = { fr: 'французский', ru: 'русский' }, stop = new AbortController();
  const status = h('p', { role: 'status', class: 'mute' }), bar = h('i', { style: 'width:0' }), progress = h('div', { class: 'bar', hidden: true }, bar);
  const nested = sheet.open, dialog = nested ? h('dialog', { class: 'over' }) : sheet;
  const mb = ls => { const m = new Map(); for (const l of ls) for (const [p, n] of Object.values(voiceList('say-' + l))) m.set(p, n); return Math.round([...m.values()].reduce((a, b) => a + b, 0) / 1e6); };
  const start = async langs => {
    unlockSound();
    buttons.hidden = true; progress.hidden = false; status.textContent = 'Скачиваю. Не закрывайте приложение.';
    try {
      await voiceDownload(langs.map(l => 'say-' + l), p => { bar.style.width = p * 100 + '%'; status.textContent = `Скачано ${Math.floor(p * 100)}%. Не закрывайте приложение.`; }, stop.signal);
      const have = soundPref().startsWith('own:') ? soundPref().slice(4).split(',') : [];
      setSoundPref('own:' + [...new Set([...have, ...langs])].join(','));
      speech.broken = false;
      const sample = text || (lang === 'fr' ? 'Bonjour !' : 'Здравствуйте!');
      progress.hidden = true; status.textContent = 'Голос готов. Нажмите и послушайте.';
      const test = h('button', { class: 'btn', type: 'button', onclick: () => speak(sample, lang, false, test) }, `Послушать: ${sample.slice(0, 40)}`);
      buttons.replaceChildren(test, h('button', { class: 'btn soft', type: 'button', onclick: () => dialog.close() }, 'Готово')); buttons.hidden = false;
      loadSayer(lang).catch(() => {});
    } catch (e) {
      if (stop.signal.aborted) return;
      buttons.hidden = false; progress.hidden = true; status.textContent = 'Загрузка прервалась. Проверьте интернет и нажмите ещё раз, она продолжится.';
    }
  };
  const buttons = h('div', { class: 'stack' },
    ownSupported() && h('button', { class: 'btn', type: 'button', onclick: () => start([lang, other]) }, `Скачать оба голоса, ${mb([lang, other])} МБ`),
    ownSupported() && h('button', { class: 'btn soft', type: 'button', onclick: () => start([lang]) }, `Только ${names[lang]}, ${mb([lang])} МБ`),
    !why && h('button', { class: 'btn text', type: 'button', onclick: () => { setSoundPref('phone'); speech.broken = false; dialog.close(); if (text) speak(text, lang); } }, 'Попробовать голос iPhone'));
  const body = [h('div', { class: 'top' }, h('h2', { style: 'flex:1' }, 'Голос приложения'), iconBtn('close', 'Закрыть', () => dialog.close())),
    h('div', { class: 'stack' }, h('p', {}, `${why ? why + ' ' : ''}У приложения есть свой голос, он не зависит от озвучки iPhone. Его нужно один раз скачать, лучше через Wi-Fi. Дальше звук работает и без интернета.`), buttons, progress, status)];
  if (nested) { dialog.append(...body); document.body.append(dialog); dialog.showModal(); dialog.addEventListener('close', () => { stop.abort(); dialog.remove(); }, { once: true }); }
  else { openSheet(...body); dialog.addEventListener('close', () => stop.abort(), { once: true }); }
}

document.addEventListener('visibilitychange', () => { if (document.hidden) { stopSound(); dropSayer(); } });
// Первое касание разрешает звук, чтобы тренировки могли озвучивать слова сами
document.addEventListener('click', e => {
  if (!soundPref().startsWith('own:') || talk.phase || player?.state === 'running' || e.target.closest?.('.voice')) return;
  try { unlockSound(); if (ownVoice('fr') && !sayer.ready && !e.target.closest?.('.sound')) loadSayer('fr').catch(() => {}); } catch {}
}, true);
