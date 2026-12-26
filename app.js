const $ = s => document.querySelector(s);
const view = $('#view'), sheet = $('#sheet');
// Пустые части экрана пропускаем
const show = (...kids) => view.replaceChildren(...kids.filter(Boolean));
const KEY = 'french-app-v1', KEY_SERVICE = 'french-app-service';

// ---------- хранение ----------
const fresh = () => ({ v: 1, words: [], topics: [], renamed: {}, hidden: [], front: 'fr', savedAt: 0, unsaved: 0 });
let state = fresh(), storageBroken = false;
function readState() {
  const raw = localStorage.getItem(KEY);
  const s = raw ? { ...fresh(), ...JSON.parse(raw) } : fresh();
  s.words.forEach(cleanWord); // слова, сохранённые до исправления, могли содержать коды вроде &#xA0;
  return s;
}
try { state = readState(); } catch { storageBroken = true; }
if (!storageBroken && state.words.length) try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}

// Возвращает false, если телефон не дал сохранить. Тогда прежнее состояние восстанавливается.
function change(fn, quiet) {
  const before = JSON.stringify(state);
  if (!quiet) dropUndo(); // «Вернуть» относится только к последнему изменению
  fn(state);
  try {
    if (storageBroken) throw 0;
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    state = JSON.parse(before);
    toast('Не удалось сохранить на телефоне. Проверьте, не включён ли частный режим и есть ли место.');
    return false;
  }
}
const quietly = fn => change(fn, true); // дополняет слово примером, кнопка «Вернуть» остаётся
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Адрес личного переводчика и почта. В копию слов они не попадают.
const service = () => { try { return JSON.parse(localStorage.getItem(KEY_SERVICE)) || {}; } catch { return {}; } };
function setService(part) {
  try { localStorage.setItem(KEY_SERVICE, JSON.stringify({ ...service(), ...part })); return true; }
  catch { toast('Не удалось сохранить на телефоне.'); return false; }
}

// ---------- темы ----------
const allTopics = () => [
  ...state.topics,
  ...TOPICS.filter(t => !state.hidden.includes(t.id)).map(t => ({ id: t.id, name: state.renamed[t.id] || t.name })),
];
// Сюда попадают только слова, тему которых не удалось определить. Пустой эта плитка не показывается.
const NO_TOPIC = { id: 'other', name: 'Без темы' };
const topicOf = id => allTopics().find(t => t.id === id) || NO_TOPIC;
const usedTopics = () => [...allTopics(), NO_TOPIC].filter(t => wordsIn(t.id).length);
const guess = (fr, ru, except) => guessTopic(fr, ru, allTopics().map(t => t.id).filter(id => id !== except));
// Находит тему по названию, возвращает удалённую встроенную или создаёт новую
function topicByName(s, title) {
  const same = allTopics().find(t => norm(t.name) === norm(title));
  if (same) return same.id;
  const gone = TOPICS.find(t => s.hidden.includes(t.id) && norm(s.renamed[t.id] || t.name) === norm(title));
  if (gone) { s.hidden = s.hidden.filter(id => id !== gone.id); return gone.id; }
  const id = newId();
  s.topics.unshift({ id, name: title });
  return id;
}
// Тему слова выбрал человек? У старых слов отметки нет, поэтому сравниваем с прежним способом.
const byHand = w => w.hand ?? guessByList(w.fr, w.ru) !== w.topic;
// Раскладывает по темам слова, оставшиеся без темы. После улучшения подбора (SORT_VERSION) один раз
// уточняет и темы, которые приложение назначило само. Выбранные вручную не трогает.
const SORT_VERSION = 2;
function sortLoose() {
  const again = state.sorted !== SORT_VERSION, moves = [];
  for (const w of state.words) {
    const loose = topicOf(w.topic) === NO_TOPIC;
    if (!loose && (!again || byHand(w))) continue;
    const g = guess(w.fr, w.ru);
    if (g.id && g.id !== w.topic && (loose || g.sure)) moves.push([w.id, g.id]);
  }
  if (!moves.length && !again) return;
  const to = new Map(moves);
  if (change(s => { s.sorted = SORT_VERSION; s.words.forEach(w => { if (to.has(w.id)) { w.topic = to.get(w.id); w.hand = false; } }); }) && moves.length) {
    if (!sheet.open && place.page !== 'review') render();
    toast(`Разложено по темам: ${nWords(moves.length)}`);
  }
}
const wordsIn = id => state.words.filter(w => topicOf(w.topic).id === id);
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c}`;
const nWords = n => plural(n, 'слово', 'слова', 'слов');

// ---------- мелочи интерфейса ----------
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(x => x != null && x !== false));
  return e;
}
const ICONS = {
  mic: 'M12 3.500a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  swap: 'M4 9h15l-4-4M20 15H5l4 4', back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', next: 'M9 5l7 7-7 7',
  trash: 'M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 11v5M13.500 11v5',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', plus: 'M12 5v14M5 12h14', edit: 'M4 20l1-4L16.500 4.500l3 3L8 19z', shuffle: 'M4 7h3c5 0 5 10 10 10h3l-2.500-2.500M20 17l-2.500 2.500M4 17h3c2 0 3-1.500 4-3.200M14 8.500c.8-.9 1.700-1.500 3-1.500h3l-2.500-2.500M20 7l-2.500 2.500',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}
const iconBtn = (name, label, onclick) => h('button', { class: 'icon', type: 'button', 'aria-label': label, onclick }, icon(name));
let toastTimer, undoState = '';
const toastBox = $('#toast');
function toast(text, undo) {
  (sheet.open ? sheet : document.body).append(toastBox); // иначе открытое окно закроет сообщение собой
  toastBox.replaceChildren(h('span', {}, text), undo ? h('button', { type: 'button', onclick: undoLast }, 'Вернуть') : '');
  toastBox.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastBox.classList.remove('on'), undo ? 10000 : 3500);
}
function dropUndo() {
  if (!undoState) return;
  undoState = ''; toastBox.classList.remove('on');
}
// Изменение, которое можно отменить кнопкой «Вернуть»
function changeWithUndo(fn, text) {
  const before = JSON.stringify(state);
  if (!change(fn)) return false;
  undoState = before; toast(text, true);
  return true;
}
function undoLast() {
  const before = undoState;
  if (!before) return;
  if (change(() => { state = JSON.parse(before); })) { render(); toast('Всё вернулось на место'); }
}
function openSheet(...kids) {
  sheetRun++;
  document.body.append(toastBox);
  sheet.replaceChildren(...kids.filter(Boolean));
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => { sheetRun++; document.body.append(toastBox); });
let sheetRun = 0;
const sheetTop = title => h('div', { class: 'top' }, h('h2', { style: 'flex:1' }, title), iconBtn('close', 'Закрыть', () => sheet.close()));
function ask(title, text, yes, fn) {
  openSheet(sheetTop(title), h('div', { class: 'stack' }, h('p', {}, text),
    h('button', { class: 'btn danger', onclick: () => { sheet.close(); fn(); } }, yes),
    h('button', { class: 'btn soft', onclick: () => sheet.close() }, 'Отмена')));
}

// ---------- озвучка: французский голос самого телефона ----------
function speak(text) {
  if (!('speechSynthesis' in window)) return toast('На этом устройстве нет озвучки.');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR'; u.rate = 0.9;
  const v = speechSynthesis.getVoices().filter(v => v.lang.replace('_', '-').startsWith('fr'));
  u.voice = v.find(x => x.lang.replace('_', '-') === 'fr-FR') || v[0] || null;
  speechSynthesis.speak(u);
}
const soundBtn = text => iconBtn('sound', 'Послушать', e => { e.stopPropagation(); speak(text); });

// ---------- голосовой ввод ----------
const talk = { phase: '', lang: '', rec: null, run: 0, redraw: () => {} };
function stopTalk() {
  talk.run++;
  talk.rec?.cancel();
  Object.assign(talk, { phase: '', lang: '', rec: null });
}
// Кнопки «Французский» и «Русский». put получает распознанный текст.
function voiceButtons(put) {
  const box = h('div', { class: 'row' });
  const draw = () => box.replaceChildren(...[['fr', 'Французский'], ['ru', 'Русский']].map(([lang, name]) => {
    const mine = talk.phase && talk.lang === lang;
    return h('button', { class: 'voice', type: 'button', 'aria-label': `Сказать: ${name}`, 'aria-pressed': String(!!mine), disabled: talk.phase === 'think',
      onclick: () => mine ? talk.rec?.stop() : say(lang) }, icon('mic'), mine ? talk.phase === 'listen' ? 'Слушаю…' : 'Распознаю…' : name);
  }));
  const say = async lang => {
    if (!voiceSupported()) return voiceFallback('На этом телефоне кнопка не работает.');
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    stopTalk();
    const run = talk.run;
    if (!voiceReady[lang]) return voiceSetup(lang);
    // Запись начинаем сразу, модель загружается параллельно
    const rec = recordSpeech();
    Object.assign(talk, { phase: 'listen', lang, rec, redraw: draw }); draw();
    loadEngine(lang).catch(() => {});
    let message = '', fallback = '';
    try {
      const sound = await rec.result;
      if (run !== talk.run) return;
      if (!sound) message = 'Ничего не услышал. Попробуйте ещё раз.';
      else {
        talk.phase = 'think'; draw();
        const text = await recognizeSpeech(lang, sound.samples, sound.rate);
        if (run !== talk.run) return;
        if (norm(text)) put(tidy(text, true)); else message = 'Не разобрал. Попробуйте сказать ещё раз.';
      }
    } catch (e) {
      if (run !== talk.run) return;
      if (/^missing/.test(e?.message)) { voiceReady[lang] = false; fallback = 'Голосовые файлы нужно скачать заново.'; }
      else fallback = e?.name === 'NotAllowedError' ? 'Нет доступа к микрофону. Разрешите его, когда iPhone спросит.' : 'Голосовой ввод не сработал.';
    }
    stopTalk(); draw();
    if (message) toast(message);
    if (fallback) voiceFallback(fallback);
  };
  draw();
  return box;
}
// Скачаны ли модели. Проверяем заранее, чтобы запись началась прямо в момент нажатия.
const voiceReady = { fr: false, ru: false };
if (voiceSupported()) for (const l of ['fr', 'ru']) voiceMissing(l).then(m => { voiceReady[l] = !m.length; }).catch(() => {});

function voiceFallback(text) {
  if (sheet.open) return toast(text + ' Можно диктовать через микрофон на клавиатуре.');
  openSheet(sheetTop('Голосовой ввод'), h('div', { class: 'stack' }, h('p', {}, text),
    h('p', {}, 'Запасной способ: нажмите на поле с текстом, затем на микрофон на клавиатуре iPhone. Язык диктовки такой же, как у клавиатуры, его меняет глобус.'),
    h('button', { class: 'btn', onclick: () => sheet.close() }, 'Понятно')));
}
async function voiceSetup(lang) {
  const inSheet = sheet.open;
  const stop = new AbortController(), other = lang === 'fr' ? 'ru' : 'fr';
  const names = { fr: 'французский', ru: 'русский' };
  const size = async ls => { const m = new Map(); for (const l of ls) for (const [p, n] of await voiceMissing(l)) m.set(p, n); return Math.max(1, Math.round([...m.values()].reduce((a, b) => a + b, 0) / 1e6)); };
  let one, both;
  try { one = await size([lang]); both = voiceReady[other] ? 0 : await size([lang, other]); } catch { return voiceFallback('Телефон не даёт сохранить голосовые файлы.'); }
  const bar = h('i', { style: 'width:0' }), status = h('p', { role: 'status', class: 'mute' });
  const dialog = inSheet ? h('dialog', { class: 'over' }) : sheet;
  const close = () => dialog.close();
  const start = async langs => {
    buttons.hidden = true; progress.hidden = false; status.textContent = 'Скачиваю. Не закрывайте приложение.';
    try {
      await voiceDownload(langs, p => { bar.style.width = p * 100 + '%'; status.textContent = `Скачано ${Math.floor(p * 100)}%. Не закрывайте приложение.`; }, stop.signal);
      for (const l of langs) voiceReady[l] = true;
      if (dialog.open) close();
      toast('Готово. Нажмите на микрофон и говорите.');
    } catch {
      if (stop.signal.aborted) return;
      buttons.hidden = false; progress.hidden = true; status.textContent = 'Загрузка прервалась. Проверьте интернет и нажмите ещё раз, она продолжится.';
    }
  };
  const progress = h('div', { class: 'bar', hidden: true }, bar);
  const buttons = h('div', { class: 'stack' },
    both ? h('button', { class: 'btn', type: 'button', onclick: () => start([lang, other]) }, `Скачать оба языка, ${both} МБ`) : '',
    h('button', { class: both ? 'btn soft' : 'btn', type: 'button', onclick: () => start([lang]) }, `Скачать только ${names[lang]}, ${one} МБ`));
  const body = [h('div', { class: 'top' }, h('h2', { style: 'flex:1' }, 'Голосовой ввод'), iconBtn('close', 'Закрыть', close)), h('div', { class: 'stack' },
    h('p', {}, 'Речь распознаётся прямо в телефоне, запись никуда не отправляется. Для этого нужно один раз скачать голосовые файлы, лучше через Wi-Fi.'), buttons, progress, status)];
  if (inSheet) { dialog.append(...body); document.body.append(dialog); dialog.showModal(); dialog.addEventListener('close', () => { stop.abort(); dialog.remove(); }, { once: true }); }
  else { openSheet(...body); dialog.addEventListener('close', () => stop.abort(), { once: true }); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (talk.phase) { const d = talk.redraw; stopTalk(); d(); } dropEngine(); } });
sheet.addEventListener('close', () => { if (talk.phase) { const d = talk.redraw; stopTalk(); d(); } });

// При диктовке приходит «Мама.» с большой буквы и с точкой. Для коротких слов это мешает поиску перевода.
const tidy = (text, spoken) => {
  if (tokens(text).length > 2) return text;
  const t = text.replace(/[.…]+$/, '');
  return spoken && t ? t[0].toLowerCase() + t.slice(1) : t;
};
// ---------- переводчик ----------
const tr = { from: 'fr', text: '', list: [], source: '', busy: false, error: '', run: 0 };
const frOf = () => tr.from === 'fr' ? tr.source : tr.list[0];
const ruOf = () => tr.from === 'fr' ? tr.list[0] : tr.source;

function drawTranslate() {
  const name = c => c === 'fr' ? 'Французский' : 'Русский';
  const a = h('span', {}, name(tr.from)), b = h('span', {}, name(tr.from === 'fr' ? 'ru' : 'fr'));
  const out = h('div', { id: 'out' });
  const go = h('button', { class: 'btn', id: 'go', onclick: runTranslate }, 'Перевести');
  const input = h('textarea', {
    class: 'big', id: 'src', maxLength: 1000, placeholder: 'Слово, фраза или предложение', value: tr.text, enterKeyHint: 'go', 'aria-label': 'Текст для перевода',
    oninput: () => {
      tr.text = input.value;
      const from = isCyr(tr.text) ? 'ru' : /[a-zà-ÿ]/i.test(tr.text) ? 'fr' : tr.from;
      if (from !== tr.from) { tr.from = from; a.textContent = name(from); b.textContent = name(from === 'fr' ? 'ru' : 'fr'); }
    },
    onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); input.blur(); runTranslate(); } },
  });
  const swap = iconBtn('swap', 'Поменять языки местами', () => {
    const answer = tr.list[0];
    stopTalk(); tr.run++; tr.from = tr.from === 'fr' ? 'ru' : 'fr';
    Object.assign(tr, { text: answer || '', list: [], source: '', error: '', busy: false });
    render();
  });
  show(
    h('div', { class: 'top' }, h('h1', {}, 'Переводчик'), iconBtn('gear', 'Настройки и копия слов', openSettings)),
    installHint(),
    h('div', { class: 'box' }, h('div', { class: 'langs' }, a, swap, b), input, voiceButtons(heard)),
    go, h('div', { style: 'height:14px' }), out);
  drawAnswer();
}
function heard(text) {
  const input = $('#src');
  if (tab !== 'translate' || !input) return;
  input.value = text; input.dispatchEvent(new Event('input'));
  runTranslate();
}

function drawAnswer() {
  const out = $('#out'), go = $('#go');
  if (!out) return;
  go.disabled = tr.busy; go.textContent = tr.busy ? 'Перевожу…' : 'Перевести';
  const outside = () => h('a', { class: 'mute', target: '_blank', rel: 'noopener', href: 'https://translate.google.com/?' + new URLSearchParams({ sl: tr.from, tl: tr.from === 'fr' ? 'ru' : 'fr', op: 'translate', text: tr.source }) }, 'Сравнить в Google Переводчике');
  if (tr.error) return out.replaceChildren(h('div', { class: 'box stack' }, h('p', {}, tr.error), outside()));
  if (!tr.list.length) return out.replaceChildren();
  const fr = frOf(), many = tokens(fr).length > 1;
  out.replaceChildren(h('div', { class: 'box stack' },
    h('div', { class: 'row', style: 'align-items:flex-start' }, h('p', { class: 'answer', lang: tr.from === 'fr' ? 'ru' : 'fr' }, tr.list[0]), soundBtn(fr)),
    tr.list.length > 1 && h('div', { class: 'stack', style: 'gap:7px' }, h('p', { class: 'mute' }, 'Другие варианты'),
      h('div', { class: 'variants' }, tr.list.slice(1).map((s, i) => h('button', { onclick: () => { tr.list.splice(i + 1, 1); tr.list.unshift(s); drawAnswer(); } }, s)))),
    h('button', { class: 'btn', onclick: () => editWord({ fr, ru: ruOf() }) }, 'Добавить в карточки'),
    many && h('div', {}, h('p', { class: 'mute' }, 'Нажмите на слово, чтобы сохранить его с этой фразой'),
      h('p', { class: 'fr-words', lang: 'fr' }, fr.split(/\s+/).filter(w => norm(w)).map(w => h('button', { onclick: () => pickWord(w, fr, ruOf()) }, w)))),
    outside()));
}

async function runTranslate() {
  const text = tidy(tr.text.trim());
  if (!text) return $('#src')?.focus();
  if (tr.busy && text === tr.source) return;
  const run = ++tr.run, from = tr.from;
  Object.assign(tr, { busy: true, error: '', list: [], source: text });
  drawAnswer();
  let list = [], error = '';
  try { list = await translate(text, from, service()); }
  catch (e) { error = e instanceof AppError ? e.message : 'Не получилось перевести. Попробуйте ещё раз.'; }
  if (run !== tr.run) return;
  Object.assign(tr, { busy: false, list, error });
  drawAnswer();
}

async function pickWord(raw, cfr, cru) {
  const word = norm(raw).replace(/^(?:l|d|j|n|m|t|s|c|qu|jusqu|lorsqu|puisqu)'(?=.)/, '');
  toast('Перевожу слово…');
  let ru = '';
  try { ru = (await translate(word, 'fr', service()))[0] || ''; } catch (e) { toast(e instanceof AppError ? e.message : 'Впишите перевод сами.'); }
  if (sheet.open) return;
  editWord({ fr: lookup(word, 'fr')[0]?.fr || word, ru, cfr, cru });
}

// ---------- добавить или изменить слово ----------
function topicSelect(value) {
  const s = h('select', { class: 'field' }, allTopics().map(t => h('option', { value: t.id }, t.name)), h('option', { value: '+' }, '+ Новая тема'));
  if (!value) s.prepend(h('option', { value: '', disabled: true }, 'Выберите тему'));
  s.value = value || '';
  return s;
}
function editWord(w) {
  const old = w.id && state.words.find(x => x.id === w.id);
  let touched = !!old || !!w.topic, chosen = old ? old.hand : !!w.topic;
  const field = (tag, value, label, extra = {}) => { const e = h(tag, { class: 'field', value: value || '', ...extra }); return [e, h('label', {}, label, e)]; };
  const [fr, frL] = field('input', w.fr, 'По-французски', { lang: 'fr', autocapitalize: 'off' });
  const [ru, ruL] = field('input', w.ru, 'По-русски', { autocapitalize: 'off' });
  const [cfr, cfrL] = field('textarea', w.cfr, 'Пример, где встречается слово', { lang: 'fr' });
  const [cru, cruL] = field('textarea', w.cru, 'Перевод примера');
  const [name, nameL] = field('input', '', 'Название новой темы', { maxLength: 40 });
  const first = w.topic ? topicOf(w.topic) : NO_TOPIC;
  const topic = topicSelect(first === NO_TOPIC ? '' : first.id);
  // Если приложение не уверено, рядом видны ближайшие темы
  const near = h('div', { class: 'variants' });
  const showNear = g => near.replaceChildren(...(g.sure || !g.near.length ? [] : [h('span', { class: 'mute', style: 'width:100%' }, 'Подходящие темы:'),
    ...g.near.map(id => h('button', { type: 'button', onclick: () => { topic.value = id; nameL.hidden = true; touched = chosen = true; } }, topicOf(id).name))]));
  nameL.hidden = true;
  const auto = () => {
    if (touched) return;
    const g = fr.value.trim() || ru.value.trim() ? guess(fr.value, ru.value) : { id: '', sure: true, near: [] };
    if (!g.id && !topic.querySelector('[value=""]')) topic.prepend(h('option', { value: '', disabled: true }, 'Выберите тему'));
    topic.value = g.id; showNear(g);
  };
  if (!touched) auto();
  else if (old && first === NO_TOPIC) showNear({ ...guess(old.fr, old.ru), sure: false });
  fr.addEventListener('input', auto); ru.addEventListener('input', auto);
  topic.addEventListener('change', () => { touched = chosen = true; nameL.hidden = topic.value !== '+'; if (!nameL.hidden) name.focus(); });
  const find = h('button', { class: 'btn soft', type: 'button', onclick: async () => {
    if (!fr.value.trim()) return fr.focus();
    if (!ru.value.trim()) return ru.focus();
    find.disabled = true; find.textContent = 'Ищу…';
    let ex = null, msg = 'Примера с таким значением не нашлось. Можно вписать свой.';
    try {
      const key = fr.value + '|' + ru.value;
      if (shown.key !== key) Object.assign(shown, { key, list: await findExamples(fr.value, ru.value), i: -1 });
      const n = shown.list.length;
      if (n > 1 && shown.list[(shown.i + 1) % n].fr === cfr.value) shown.i++;
      if (n) ex = shown.list[shown.i = (shown.i + 1) % n];
      if (n === 1 && ex.fr === cfr.value) msg = 'Других примеров с таким значением нет.', ex = null;
    } catch (e) { if (e instanceof AppError) msg = navigator.onLine === false ? 'Нет интернета.' : 'Примеры сейчас недоступны. Можно вписать свой.'; }
    find.disabled = false; find.textContent = 'Другой пример';
    if (ex) { autoExample = cfr.value = ex.fr; cru.value = ex.ru; } else toast(msg);
  } }, w.cfr ? 'Другой пример' : 'Подобрать пример');
  const shown = { key: '', list: [], i: -1 };
  // Пример подбирается сам. То, что вписано руками, не трогаем.
  let savedId = '', autoExample = old && old.ex === 'auto' ? old.cfr : '';
  const dropExample = () => { if (autoExample && cfr.value === autoExample) cfr.value = cru.value = ''; autoExample = ''; };
  const loadExample = () => {
    const asked = fr.value, meaning = ru.value, run = sheetRun;
    if (!asked.trim() || !meaning.trim() || tokens(asked).length > 3) return;
    findExample(asked, meaning).then(ex => {
      if (!ex) return;
      if (run === sheetRun) { if (!cfr.value && !cru.value && fr.value === asked && ru.value === meaning) { cfr.value = autoExample = ex.fr; cru.value = ex.ru; } }
      else if (savedId) quietly(s => { const x = s.words.find(x => x.id === savedId); if (x && !x.cfr && noArticle(x.fr) === noArticle(asked) && norm(x.ru) === norm(meaning)) { x.cfr = ex.fr; x.cru = ex.ru; x.ex = 'auto'; } });
    }).catch(() => {});
  };
  // Перевод поменяли: прежний подобранный пример может быть про другое значение
  ru.addEventListener('change', () => { if (!cfr.value || cfr.value === autoExample) { dropExample(); loadExample(); } });
  const save = () => {
    const data = { fr: fr.value.trim(), ru: ru.value.trim(), cfr: cfr.value.trim(), cru: cru.value.trim() };
    data.ex = !data.cfr ? '' : data.cfr === autoExample ? 'auto' : 'own';
    if (!data.fr) return fr.focus();
    if (!data.ru) return ru.focus();
    const title = name.value.trim();
    if (topic.value === '+' && !title) return name.focus();
    if (!topic.value) { topic.focus(); return toast('Выберите тему для этого слова.'); }
    const twin = state.words.find(x => x.id !== w.id && noArticle(x.fr) === noArticle(data.fr) && norm(x.ru) === norm(data.ru));
    if (twin) return toast(`Это слово уже есть в теме «${topicOf(twin.topic).name}».`);
    const ok = change(s => {
      let id = topic.value;
      if (id === '+') id = topicByName(s, title);
      if (old) Object.assign(s.words.find(x => x.id === w.id), data, { topic: id, hand: chosen });
      else s.words.push({ id: savedId = newId(), ...data, topic: id, hand: !!chosen, t: Date.now() });
      s.unsaved++;
      w.topic = id;
    });
    if (!ok) return;
    navigator.storage?.persist?.().catch(() => {});
    sheet.close(); toast(`${old ? 'Сохранено' : 'Добавлено'} в тему «${topicOf(w.topic).name}»`);
    if (tab !== 'translate') render();
  };
  const add = h('button', { class: 'btn', type: 'button', onclick: save }, old ? 'Сохранить' : 'Добавить');
  const variants = h('div', { class: 'variants' });
  const form = h('div', { class: 'stack' }, frL, ruL, variants, h('label', {}, 'Тема', topic), near, nameL, cfrL, cruL, find, add,
    old && h('button', { class: 'btn danger', type: 'button', onclick: () => removeWord(old) }, 'Удалить слово'));
  const quick = !old && !w.fr && !w.ru;
  openSheet(sheetTop(old ? 'Изменить слово' : 'Новое слово'), quick && quickEntry(), form);
  if (!old && w.fr && !w.cfr) loadExample();

  // Одно поле для нового слова: язык определяется сам, перевод, тема и пример подставляются ниже.
  function quickEntry() {
    form.hidden = true;
    let turn = 0, timer, last = '';
    const status = h('p', { class: 'mute', role: 'status' }, 'Перевод появится сам.');
    const manual = h('button', { class: 'btn text', type: 'button', onclick: () => { clearTimeout(timer); turn++; reveal(tidy(input.value.trim()), ''); status.textContent = ''; } }, 'Заполнить без перевода');
    const reveal = (text, answer) => {
      const ruTyped = isCyr(text);
      fr.value = ruTyped ? answer : lookup(text, 'fr')[0]?.fr || text;
      ru.value = ruTyped ? text : answer;
      dropExample(); auto();
      form.hidden = false; manual.hidden = true; add.disabled = false;
    };
    const run = async () => {
      clearTimeout(timer);
      const text = tidy(input.value.trim());
      if (text.length < 2 || text === last) return;
      last = text;
      const mine = ++turn, sheetNow = sheetRun, from = isCyr(text) ? 'ru' : 'fr';
      status.textContent = 'Перевожу…'; add.disabled = true; variants.replaceChildren();
      let list = [], error = '';
      try { list = await translate(text, from, service()); }
      catch (e) { error = e instanceof AppError ? e.message : 'Не получилось перевести.'; }
      if (mine !== turn || sheetNow !== sheetRun) return;
      reveal(text, list[0] || '');
      if (error) { last = ''; status.textContent = error + ' Перевод можно вписать самостоятельно.'; return; }
      status.textContent = from === 'ru' ? 'С русского на французский' : 'С французского на русский';
      const target = from === 'ru' ? fr : ru;
      const pick = v => { target.value = v; auto(); dropExample(); loadExample(); };
      variants.replaceChildren(...(list.length > 1 ? list.map(v => h('button', { type: 'button', onclick: () => pick(v) }, v)) : []));
      loadExample();
    };
    const input = h('input', { class: 'field', autocapitalize: 'off', autocomplete: 'off', maxLength: 250, enterKeyHint: 'done', placeholder: 'Например, pomme или яблоко',
      oninput: () => { clearTimeout(timer); turn++; last = ''; add.disabled = !form.hidden; variants.replaceChildren(); if (input.value.trim().length > 1) timer = setTimeout(run, 900); else add.disabled = false; },
      onchange: run,
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); input.blur(); run(); } } });
    setTimeout(() => { if (sheet.contains(input)) input.focus(); }, 0);
    return h('div', { class: 'stack', style: 'margin-bottom:14px' }, h('label', {}, 'Слово или фраза на французском или русском', input), voiceButtons(text => { input.value = text; last = ''; run(); }), status, manual);
  }
}

// ---------- бот в Телеграме ----------
// Сообщения ждут в Google-аккаунте владельца, пока их не разберут здесь.
const mail = { messages: [], done: [], busy: false };
async function checkBot() {
  const { scriptUrl, bot } = service();
  if (!scriptUrl || !bot || mail.busy || navigator.onLine === false) return null;
  mail.busy = true;
  let body = null;
  try {
    const sent = [...mail.done];
    body = (await askScript(scriptUrl, { action: 'inbox', done: sent })).body;
    if (Array.isArray(body?.messages)) {
      mail.done = mail.done.filter(id => !sent.includes(id));
      mail.messages = body.messages.filter(m => m && typeof m.id === 'string' && typeof m.text === 'string' && !mail.done.includes(m.id));
      if (tab === 'cards' && place.page === 'topics' && !sheet.open) render();
    } else body = null;
  } catch {} // нет связи: проверим при следующем открытии
  mail.busy = false;
  return body;
}
function finishMail(ids) {
  mail.done.push(...ids); mail.messages = mail.messages.filter(m => !ids.includes(m.id));
  checkBot();
}
function mailHint() {
  if (!mail.messages.length) return null;
  const n = mail.messages.length, ids = mail.messages.map(m => m.id);
  return h('div', { class: 'box stack', style: 'background:var(--green);color:var(--on-green)' }, h('b', {}, `Из Телеграма: ${plural(n, 'сообщение', 'сообщения', 'сообщений')}`),
    h('button', { class: 'btn', onclick: async () => {
      try { await lexiconReady; } catch {}
      // За раз показываем не больше 40 слов, остальные сообщения останутся на следующий раз
      let items = [], taken = [];
      for (const m of mail.messages) {
        const next = parseMessage([...taken, m].map(x => x.text).join('\n'));
        if (taken.length && next.length >= 40) break;
        items = next; taken.push(m);
      }
      if (items.length) return reviewMessage(items, () => { finishMail(taken.map(m => m.id)); render(); });
      ask('Французских слов нет', 'В этих сообщениях не нашлось французских слов. Убрать их?', 'Убрать', () => { finishMail(ids); render(); });
    } }, 'Проверить слова'),
    h('button', { class: 'btn text', style: 'color:inherit', onclick: () => ask('Убрать сообщения?', 'Слова из них не добавятся. В самом Телеграме сообщения останутся.', 'Убрать', () => { finishMail(ids); render(); }) }, 'Убрать без добавления'));
}
function openBot() {
  const { scriptUrl, bot } = service();
  const step = (n, text, ...more) => h('div', { class: 'stack', style: 'gap:8px' }, h('p', {}, h('b', {}, `${n}. `), text), ...more);
  if (!scriptUrl) return openSheet(sheetTop('Бот в Телеграме'), h('div', { class: 'stack' },
    h('p', {}, 'Бот работает через ваш аккаунт Google, поэтому сначала подключите Google. Это делается один раз.'), h('button', { class: 'btn', onclick: openGoogle }, 'Подключить Google')));
  if (bot) return openSheet(sheetTop('Бот в Телеграме'), h('div', { class: 'stack' },
    h('p', {}, `Подключён бот @${bot}. Пересылайте ему сообщения учителя, а потом откройте «Карточки».`),
    h('button', { class: 'btn', onclick: async e => {
      e.target.disabled = true;
      const r = await checkBot();
      e.target.disabled = false;
      if (!r) return toast('Google не ответил. Попробуйте чуть позже.');
      if (!r.ready) return toast('Бот вас ещё не узнал. Нажмите «Открыть бота», затем «Старт».');
      if (!mail.messages.length) return toast('Новых сообщений нет.');
      sheet.close(); go('cards');
    } }, 'Проверить сообщения'),
    h('a', { class: 'btn soft', style: 'text-align:center;text-decoration:none', target: '_blank', rel: 'noopener', href: `https://t.me/${bot}?start=${service().botCode}` }, 'Открыть бота'),
    h('button', { class: 'btn danger', onclick: async () => {
      try { if (!(await askScript(scriptUrl, { action: 'disconnect' })).body?.ok) throw 0; } catch { return toast('Google не ответил. Попробуйте чуть позже.'); }
      if (setService({ bot: '', botCode: '' })) { mail.messages = []; sheet.close(); render(); toast('Бот отключён'); }
    } }, 'Отключить бота')));
  const token = h('input', { class: 'field', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: '123456789:AAE…', 'aria-label': 'Токен бота' });
  const save = h('button', { class: 'btn', onclick: async () => {
    const v = token.value.trim();
    if (!/^\d+:[\w-]{30,}$/.test(v)) return toast('Токен выглядит так: цифры, двоеточие и длинный набор букв.');
    save.disabled = true; save.textContent = 'Подключаю…';
    const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => (x % 36).toString(36)).join('');
    let r = null;
    try { r = (await askScript(scriptUrl, { action: 'connect', token: v, code })).body; } catch {}
    save.disabled = false; save.textContent = 'Подключить бота';
    if (r?.error === 'token') return toast('Телеграм не узнал этот токен. Скопируйте его ещё раз.');
    if (!/^\w+$/.test(r?.bot || '')) return toast('Google не ответил. Проверьте, что вставлен последний код из настроек Google.');
    token.value = '';
    if (setService({ bot: r.bot, botCode: code })) { openBot(); toast('Бот подключён. Теперь откройте его и нажмите «Старт».'); }
  } }, 'Подключить бота');
  openSheet(sheetTop('Бот в Телеграме'), h('div', { class: 'stack' },
    step(1, 'Откройте в Телеграме BotFather и отправьте ему /newbot. Придумайте боту имя, затем адрес, который заканчивается на bot.', h('a', { class: 'btn soft', style: 'text-align:center;text-decoration:none', target: '_blank', rel: 'noopener', href: 'https://t.me/BotFather' }, 'Открыть BotFather')),
    step(2, 'Он пришлёт токен. Скопируйте его и вставьте сюда. Никому его не показывайте: он хранится только в вашем Google.', token), save,
    step(3, 'После подключения откройте бота и нажмите «Старт». Он запомнит вас и не будет принимать сообщения от других.')));
}

// ---------- слова из сообщения учителя ----------
async function openMessage() {
  const box = h('textarea', { class: 'field', rows: 5, maxLength: 4000, autocapitalize: 'off', placeholder: 'expulser\nla chair - плоть' });
  openSheet(sheetTop('Слова из сообщения'), h('div', { class: 'stack' },
    h('label', {}, 'Вставьте сообщение целиком. Приложение возьмёт из него французские слова и фразы.', box),
    h('button', { class: 'btn', onclick: async () => {
      if (!box.value.trim()) return box.focus();
      const run = sheetRun;
      try { await lexiconReady; } catch {}
      if (run !== sheetRun) return;
      const items = parseMessage(box.value);
      if (!items.length) return toast('Французских слов здесь не нашлось.');
      reviewMessage(items);
    } }, 'Найти слова')));
  setTimeout(() => box.focus(), 0);
}
// Список найденного: всё можно поправить до сохранения. Перевод даёт приложение, перевод учителя — подсказка.
function reviewMessage(items, saved) {
  const rows = items.map(({ fr: source, hint }) => {
    const fixed = fixFrench(source);
    const r = { hint, turn: 0, chosen: false };
    r.on = h('input', { type: 'checkbox', checked: true, 'aria-label': `Добавить ${fixed.text}`, onchange: () => { r.asked = true; count(); } });
    r.fr = h('input', { class: 'field', lang: 'fr', value: fixed.text, autocapitalize: 'off', autocomplete: 'off', 'aria-label': 'По-французски', onchange: () => load(r) });
    r.ru = h('input', { class: 'field', value: '', autocapitalize: 'off', 'aria-label': 'По-русски', placeholder: 'Перевожу…', oninput: () => { r.typed = true; r.sort(); count(); } });
    r.note = h('p', { class: 'mute' }); r.variants = h('div', { class: 'variants' });
    r.topic = topicSelect(''); r.topic.setAttribute('aria-label', 'Тема');
    r.topic.querySelector('[value="+"]').remove();
    r.topic.addEventListener('change', () => { r.chosen = true; count(); });
    r.sort = () => { if (!r.chosen) r.topic.value = guess(r.fr.value, r.ru.value).id; };
    const other = fixed.more.length > 0 && h('div', { class: 'variants' }, h('span', { class: 'mute', style: 'width:100%' }, 'Или это слово:'),
      fixed.more.map(x => h('button', { type: 'button', lang: 'fr', onclick: () => { r.fr.value = x; load(r); } }, x)));
    r.box = h('div', { class: 'found' }, h('div', { class: 'row' }, r.on, r.fr),
      fixed.changed && h('p', { class: 'mute' }, 'В сообщении: ', h('span', { lang: 'fr' }, source)),
      fixed.unknown && h('p', { class: 'mute' }, 'Такого слова нет в словаре. Проверьте написание.'), other, r.ru, r.variants, r.note, r.topic);
    return r;
  });
  const add = h('button', { class: 'btn', onclick: save });
  const ready = r => r.on.checked && r.fr.value.trim() && r.ru.value.trim() && r.topic.value;
  function count() {
    const n = rows.filter(ready).length, waiting = rows.some(r => r.on.checked && r.busy);
    add.disabled = !n || waiting; add.textContent = waiting ? 'Перевожу…' : n ? `Добавить: ${nWords(n)}` : 'Выберите слова';
  }
  async function load(r) {
    const text = r.fr.value.trim(), turn = ++r.turn, run = sheetRun;
    if (!text) { r.busy = false; return count(); }
    const twin = state.words.find(w => noArticle(w.fr) === noArticle(text));
    if (!r.asked) r.on.checked = !twin;
    r.note.textContent = twin ? `Уже есть в карточках: ${twin.ru}` : '';
    r.busy = true; r.typed = false; r.ru.value = ''; r.ru.placeholder = 'Перевожу…'; r.variants.replaceChildren(); r.sort(); count();
    let list = [];
    try { list = await translate(text, 'fr', service()); } catch (e) { r.note.textContent = (e instanceof AppError ? e.message : 'Не получилось перевести.') + ' Перевод можно вписать.'; }
    if (turn !== r.turn || run !== sheetRun) return;
    let match = matchHint(list, r.hint);
    // Учитель перевёл иначе: если его слово переводится обратно в то же французское, он имел в виду это значение
    if (r.hint && !match && list.length) {
      try { if ((await translate(r.hint, 'ru', service())).some(x => noArticle(x) === noArticle(text))) { match = r.hint; list.unshift(r.hint); } } catch {}
      if (turn !== r.turn || run !== sheetRun) return;
    }
    r.busy = false; r.ru.placeholder = 'По-русски';
    if (!r.typed) r.ru.value = match || list[0] || r.hint;
    const all = [...new Set([...list, r.hint && !match && r.hint].filter(Boolean))];
    r.variants.replaceChildren(...(all.length > 1 ? all.map(v => h('button', { type: 'button', onclick: () => { r.ru.value = v; r.sort(); count(); } }, v === r.hint && !list.includes(v) ? `${v} (учитель)` : v)) : []));
    r.sort(); count();
  }
  function save() {
    const chosen = rows.filter(ready), fresh = [];
    let same = 0;
    if (!changeWithUndo(s => {
      for (const r of chosen) {
        const fr = r.fr.value.trim(), ru = r.ru.value.trim();
        if (s.words.some(w => noArticle(w.fr) === noArticle(fr) && norm(w.ru) === norm(ru))) { same++; continue; }
        const w = { id: newId(), fr, ru, cfr: '', cru: '', topic: r.topic.value, hand: r.chosen, t: Date.now() };
        s.words.push(w); fresh.push(w.id); s.unsaved++;
      }
    }, '')) return;
    navigator.storage?.persist?.().catch(() => {});
    sheet.close(); if (tab !== 'translate') render();
    toast(`Добавлено: ${nWords(fresh.length)}${same ? `. Уже были: ${same}` : ''}`, fresh.length > 0);
    examplesFor(fresh);
    saved?.();
  }
  openSheet(sheetTop('Проверьте слова'), h('div', { class: 'stack' }, h('p', { class: 'mute' }, 'Снимите отметку с того, что добавлять не нужно. Любое поле можно исправить.'), ...rows.map(r => r.box), add));
  count();
  // По одному, чтобы не перегружать бесплатный переводчик
  (async () => { const run = sheetRun; rows.forEach(r => { r.busy = true; }); count(); for (const r of rows) { if (run !== sheetRun) return; if (!r.turn) await load(r); } })();
}
// Примеры к новым словам подбираются после сохранения
async function examplesFor(list) {
  for (const id of list) {
    const w = state.words.find(w => w.id === id);
    if (!w || w.cfr || tokens(w.fr).length > 3) continue;
    let ex = null;
    try { ex = await findExample(w.fr, w.ru, true); } catch { return; }
    if (ex) quietly(s => { const x = s.words.find(x => x.id === id); if (x && !x.cfr && x.ru === w.ru) { x.cfr = ex.fr; x.cru = ex.ru; x.ex = 'auto'; } });
  }
}
// Раньше примеры подбирались без проверки смысла. Проверяем их один раз: неподходящие заменяем или убираем,
// вписанные вручную (их нет в коллекции) не трогаем.
let checking = false;
async function checkOldExamples() {
  if (checking || navigator.onLine === false) return;
  checking = true;
  let fixed = 0;
  try {
    for (const { id } of state.words.filter(w => w.cfr && !w.ex)) {
      const w = state.words.find(w => w.id === id);
      if (!w || !w.cfr || w.ex) continue;
      const mark = part => quietly(s => { const x = s.words.find(x => x.id === id); if (x && x.cfr === w.cfr && x.cru === w.cru && x.ru === w.ru) Object.assign(x, part); });
      if (sameMeaning(w.ru, w.cru)) { mark({ ex: 'auto' }); continue; }
      if (!await fromCollection(w.cfr)) { mark({ ex: 'own' }); continue; }
      const ex = tokens(w.fr).length > 3 ? null : await findExample(w.fr, w.ru, true);
      if (mark(ex ? { cfr: ex.fr, cru: ex.ru, ex: 'auto' } : { cfr: '', cru: '', ex: '' })) fixed++;
    }
  } catch {} // нет связи: продолжим при следующем запуске
  checking = false;
  if (fixed && !sheet.open && tab !== 'translate' && !train.game && place.page !== 'review') render();
}

// ---------- слово и его контекст ----------
function removeWord(w) {
  if (sheet.open) sheet.close();
  if (changeWithUndo(s => { s.words = s.words.filter(x => x.id !== w.id); s.unsaved++; }, `Слово «${w.fr}» удалено`)) render();
}
// Строка списка: слово открывается по нажатию, рядом корзина
const wordRow = (w, ...more) => h('div', { class: 'word-row' },
  h('button', { class: 'word', onclick: () => viewWord(w) }, h('b', { lang: 'fr' }, w.fr), h('span', {}, w.ru), ...more),
  iconBtn('trash', `Удалить слово ${w.fr}`, () => removeWord(w)));
function marked(text, word) {
  const key = singular(noArticle(word).toLowerCase()), i = key.length > 1 ? text.toLowerCase().replace(/’/g, "'").indexOf(key) : -1;
  return i < 0 ? [text] : [text.slice(0, i), h('mark', {}, text.slice(i, i + key.length)), text.slice(i + key.length)];
}
function viewWord(w) {
  openSheet(h('div', { class: 'top' }, h('span', { class: 'chip' }, topicOf(w.topic).name), iconBtn('close', 'Закрыть', () => sheet.close())),
    h('div', { class: 'stack' },
      h('div', { class: 'row' }, h('h1', { lang: 'fr', style: 'flex:1' }, w.fr), soundBtn(w.fr)), h('p', { style: 'font-size:20px' }, w.ru),
      h('div', { class: 'box stack', style: 'background:var(--bg);margin:6px 0' }, h('p', { class: 'mute' }, 'В контексте'),
        w.cfr ? h('div', { class: 'row' }, h('p', { lang: 'fr', style: 'flex:1;font-size:20px' }, marked(w.cfr, w.fr)), soundBtn(w.cfr)) : h('p', {}, 'Примера с таким значением нет. Нажмите «Изменить», чтобы вписать свой.'),
        w.cru && h('p', {}, w.cru)),
      h('button', { class: 'btn soft', onclick: () => editWord({ ...w }) }, 'Изменить'),
      state.words.some(x => x.id === w.id) && h('button', { class: 'btn danger', onclick: () => removeWord(w) }, 'Удалить слово')));
}

// ---------- тренировка ----------
const train = { topic: '', game: null };
function drawTrain() {
  const g = train.game;
  if (g) return g.i >= g.items.length ? drawScore() : drawTest();
  if (lines.on) return drawLines();
  if (train.topic && !wordsIn(train.topic).length) train.topic = '';
  const used = usedTopics();
  const pick = h('select', { class: 'field', onchange: () => { train.topic = pick.value; render(); } }, h('option', { value: '' }, 'Все темы'), used.map(t => h('option', { value: t.id }, t.name)));
  pick.value = train.topic;
  const words = train.topic ? wordsIn(train.topic) : state.words;
  const start = () => { train.game = { items: shuffle(words).slice(0, 10).map(w => w.id), i: 0, right: 0 }; render(true); };
  show(h('div', { class: 'top' }, h('h1', {}, 'Тренировка')),
    h('label', { style: 'margin-bottom:14px;color:var(--page-mute)' }, 'Что тренировать', pick),
    h('div', { class: 'box stack' }, h('h2', {}, 'Тест'), h('p', {}, 'Выберите верный перевод из четырёх. До 10 вопросов.'),
      h('button', { class: 'btn', disabled: !words.length, onclick: start }, 'Начать тест'), !words.length && h('p', { class: 'mute' }, 'Сначала добавьте слова.')),
    h('div', { class: 'box stack' }, h('h2', {}, 'Предложения с моими словами'), h('p', {}, 'Готовые французские предложения, где встречаются слова из вашего списка, по возможности сразу несколько.'),
      h('button', { class: 'btn', disabled: !words.length, onclick: () => { Object.assign(lines, { on: true, items: [], seen: new Set() }); moreSentences(); } }, 'Подобрать предложения')));
}
function trainHead() {
  const g = train.game;
  return [h('div', { class: 'top' }, iconBtn('back', 'Закончить', () => { train.game = null; render(true); }), h('h2', { style: 'flex:1' }, 'Тест')),
    h('div', { class: 'row', style: 'margin-bottom:16px' }, h('div', { class: 'bar', style: 'flex:1' }, h('i', { style: `width:${(g.i + 1) / g.items.length * 100}%` })), h('span', { class: 'mute' }, `${g.i + 1} из ${g.items.length}`))];
}
// Вопрос хранится в игре, чтобы переход на другую вкладку его не менял.
function question(make) {
  const g = train.game;
  while (g.i < g.items.length) {
    const w = state.words.find(x => x.id === g.items[g.i]);
    if (g.q && w && g.q.w.id === w.id) return g.q;
    if (w && (g.q = make(w))) return g.q;
    g.items.splice(g.i, 1);
  }
  g.q = null; drawScore();
  return null;
}
const nextBtn = () => h('button', { class: 'btn', style: 'margin-top:14px', onclick: () => { train.game.i++; train.game.q = null; render(true); } }, 'Дальше');
function drawTest() {
  const g = train.game;
  const q = question(w => {
    const to = Math.random() < .5 ? 'ru' : 'fr';
    return { w: { ...w }, to, options: shuffle([w[to], ...wrongAnswers(w, state.words, to)]), chosen: null };
  });
  if (!q) return;
  const from = q.to === 'ru' ? 'fr' : 'ru', done = q.chosen !== null, right = q.w[q.to];
  show(...trainHead(), h('div', { class: 'box row' }, h('p', { class: 'ask', lang: from, style: 'flex:1' }, q.w[from]), (from === 'fr' || done) && soundBtn(q.w.fr)),
    h('div', { class: 'options' }, q.options.map(o => h('button', { lang: q.to, disabled: done, class: done ? o === right ? 'right' : o === q.chosen ? 'wrong' : '' : '',
      onclick: () => { q.chosen = o; if (o === right) g.right++; render(); } }, o))),
    h('div', { role: 'status' }, done && h('p', { style: 'margin-top:14px;font-weight:650' }, q.chosen === right ? 'Верно!' : 'Правильный ответ отмечен зелёным.')), done && nextBtn());
}
// Предложения, в которых встречаются слова из списка
const lines = { on: false, items: [], seen: new Set(), busy: false, error: '', run: 0 };
async function moreSentences() {
  const run = ++lines.run, words = train.topic ? wordsIn(train.topic) : state.words;
  Object.assign(lines, { busy: true, error: '' });
  render(true);
  let got = [], error = '';
  try {
    got = await sentencesFor(words, lines.seen);
    if (!got.length) error = 'Новых предложений с этими словами не нашлось. Попробуйте другую тему или добавьте ещё слов.';
  } catch (e) { error = e instanceof AppError ? e.message.replace('Сервис перевода', 'Сервис с предложениями') : 'Не получилось подобрать предложения.'; }
  if (run !== lines.run) return;
  Object.assign(lines, { busy: false, error, items: got });
  if (tab === 'train' && !sheet.open) render(true);
}
function drawLines() {
  const highlight = s => s.fr.split(/([^a-zà-ÿœæ]+)/i).map(t => s.used.some(([, hit]) => hit.split(/[ '-]/).includes(t.toLowerCase())) ? h('mark', {}, t) : t);
  const card = s => h('div', { class: 'box stack' },
    h('div', { class: 'row', style: 'align-items:flex-start' }, h('p', { lang: 'fr', style: 'flex:1;font-size:21px;line-height:1.35' }, highlight(s)), soundBtn(s.fr)),
    s.open ? h('p', {}, s.ru) : h('button', { class: 'btn soft', onclick: () => { s.open = true; render(); } }, 'Показать перевод'),
    h('div', { class: 'variants' }, s.used.map(([w]) => h('button', { style: 'background:var(--green);color:var(--on-green)', lang: 'fr', onclick: () => viewWord(state.words.find(x => x.id === w.id) || w) }, w.fr))));
  show(h('div', { class: 'top' }, iconBtn('back', 'К тренировкам', () => { lines.on = false; lines.run++; lines.busy = false; render(true); }), h('h2', { style: 'flex:1' }, 'Предложения с моими словами')),
    lines.busy && h('div', { class: 'box', role: 'status' }, 'Подбираю предложения. Это может занять до 15 секунд.'),
    !lines.busy && lines.error && h('div', { class: 'box', role: 'status' }, lines.error),
    ...(lines.busy ? [] : lines.items.map(card)),
    h('button', { class: 'btn', disabled: lines.busy, onclick: moreSentences }, 'Другие предложения'));
}
function drawScore() {
  const g = train.game, n = g.items.length;
  show(h('div', { class: 'top' }, h('h1', {}, 'Готово')), h('div', { class: 'box stack', style: 'text-align:center;padding:40px 20px' },
    h('h2', {}, `${g.right} из ${n}`), h('p', {}, 'Столько ответов верны.'),
    h('button', { class: 'btn', onclick: () => { train.game = null; render(true); } }, 'Вернуться к тренировкам')));
}

// ---------- карточки ----------
let place = { page: 'topics' }; // topics | groups | review
function drawCards() {
  if (place.page === 'groups' && topicOf(place.topic).id !== place.topic) place = { page: 'topics' };
  if (place.page === 'groups') return drawGroups();
  if (place.page === 'review') return drawReview();
  const used = [...allTopics(), NO_TOPIC].map(t => ({ ...t, n: wordsIn(t.id).length })).filter(t => t.n || state.topics.some(x => x.id === t.id));
  show(
    h('div', { class: 'top' }, h('h1', {}, 'Карточки')),
    h('div', { class: 'row', style: 'margin-bottom:14px' }, h('button', { class: 'btn', onclick: () => editWord({}) }, '+ Слово'), h('button', { class: 'btn soft', onclick: () => nameTopic() }, '+ Тема')),
    h('button', { class: 'btn soft', style: 'margin-bottom:14px', onclick: openMessage }, 'Слова из сообщения'),
    state.words.length > 0 && h('button', { class: 'btn soft', style: 'margin-bottom:14px', onclick: openResort }, 'Пересобрать темы'),
    mailHint(), backupHint(),
    used.length
      ? h('div', { class: 'tiles' }, used.map(t => h('button', { class: 'tile', onclick: () => { place = { page: 'groups', topic: t.id }; render(true); } }, h('b', {}, t.name), h('span', { class: 'chip' }, nWords(t.n)))))
      : h('div', { class: 'box stack' }, h('h2', {}, 'Здесь появятся ваши темы'), h('p', {}, 'Нажмите «+ Слово» и напишите его по-французски или по-русски. Перевод и тема подберутся сами.')));
}
function nameTopic(t) {
  const input = h('input', { class: 'field', value: t?.name || '', maxLength: 40 });
  openSheet(sheetTop(t ? 'Название темы' : 'Новая тема'), h('div', { class: 'stack' }, h('label', {}, 'Название', input),
    h('button', { class: 'btn', onclick: () => {
      const name = input.value.trim();
      if (!name) return input.focus();
      if (allTopics().some(x => x.id !== t?.id && norm(x.name) === norm(name))) return toast('Такая тема уже есть.');
      const ok = change(s => {
        const own = t && s.topics.find(x => x.id === t.id);
        if (own) own.name = name; else if (t) s.renamed[t.id] = name; else topicByName(s, name);
        s.unsaved++;
      });
      if (ok) { sheet.close(); render(); }
    } }, 'Сохранить'),
    t && h('button', { class: 'btn danger', onclick: () => removeTopic(t) }, 'Удалить тему')));
}
function removeTopic(t) {
  const n = wordsIn(t.id).length;
  const drop = withWords => {
    sheet.close();
    const to = new Map(wordsIn(t.id).map(w => [w.id, guess(w.fr, w.ru, t.id).id || NO_TOPIC.id]));
    const ok = changeWithUndo(s => {
      if (withWords) s.words = s.words.filter(w => !to.has(w.id));
      else s.words.forEach(w => { if (to.has(w.id)) { w.topic = to.get(w.id); w.hand = false; } });
      if (s.topics.some(x => x.id === t.id)) s.topics = s.topics.filter(x => x.id !== t.id); else s.hidden.push(t.id);
      s.unsaved++;
    }, `Тема «${t.name}» удалена`);
    if (ok) { place = { page: 'topics' }; render(true); }
  };
  openSheet(sheetTop(`Удалить тему «${t.name}»?`), h('div', { class: 'stack' },
    h('p', {}, n ? `В ней ${nWords(n)}. Что с ними сделать?` : 'В этой теме нет слов.'),
    h('button', { class: 'btn', onclick: () => drop(false) }, n ? 'Перенести слова в другие темы' : 'Удалить тему'),
    n > 0 && h('button', { class: 'btn danger', onclick: () => drop(true) }, 'Удалить вместе со словами'),
    h('button', { class: 'btn soft', onclick: () => sheet.close() }, 'Отмена')));
}
// Пересборка: сначала видно, что куда перейдёт. Темы, выбранные вручную, не трогаем.
async function openResort() {
  try { await lexiconReady; } catch { return toast('Не получилось загрузить словарь тем. Проверьте интернет и откройте приложение снова.'); }
  const rows = state.words.filter(w => topicOf(w.topic) === NO_TOPIC || !byHand(w)).map(w => ({ w, now: topicOf(w.topic), g: guess(w.fr, w.ru) }))
    .filter(r => r.g.id && r.g.id !== r.now.id)
    .map(r => {
      const stay = `Оставить: ${r.now.name}`, first = r.g.near, rest = allTopics().filter(t => !first.includes(t.id) && t.id !== r.now.id);
      const pick = h('select', { class: 'field', 'aria-label': `Тема для ${r.w.fr}` }, h('option', { value: '' }, stay),
        [...first.filter(id => id !== r.now.id).map(topicOf), ...rest].map(t => h('option', { value: t.id }, t.name)));
      pick.value = r.g.sure || r.now === NO_TOPIC ? r.g.id : '';
      return { ...r, pick };
    });
  if (!rows.length) return toast('Все слова уже на своих местах.');
  openSheet(sheetTop('Пересобрать темы'), h('div', { class: 'stack' },
    h('p', { class: 'mute' }, 'Проверьте, куда перейдут слова. Тему можно поменять прямо здесь. Слова, которым вы сами выбрали тему, останутся на месте.'),
    ...rows.map(r => h('div', { class: 'stack', style: 'gap:6px' }, h('p', {}, h('b', { lang: 'fr' }, r.w.fr), ` — ${r.w.ru}`),
      h('p', { class: 'mute' }, `Сейчас: ${r.now.name}${r.g.sure ? '' : '. Приложение не уверено'}`), r.pick)),
    h('button', { class: 'btn', onclick: () => {
      const to = new Map(rows.map(r => [r.w.id, r])), n = rows.filter(r => r.pick.value).length;
      sheet.close();
      if (changeWithUndo(s => {
        for (const w of s.words) {
          const r = to.get(w.id);
          if (!r) continue;
          if (r.pick.value) w.topic = r.pick.value;
          w.hand = r.pick.value !== r.g.id; // оставленные и выбранные здесь темы больше не предлагаем менять
        }
        s.unsaved++;
      }, n ? `Перенесено: ${nWords(n)}` : 'Темы остались прежними')) render();
    } }, 'Готово'),
    h('button', { class: 'btn soft', onclick: () => sheet.close() }, 'Отмена')));
}
function drawGroups() {
  const t = topicOf(place.topic), own = wordsIn(t.id), gs = groupsOf(own), real = t !== NO_TOPIC;
  show(
    h('div', { class: 'top' }, iconBtn('back', 'Все темы', () => { place = { page: 'topics' }; render(true); }), h('h1', {}, t.name),
      real && iconBtn('edit', 'Изменить название темы', () => nameTopic(t)), real && iconBtn('trash', 'Удалить тему', () => removeTopic(t))),
    real && h('button', { class: 'btn', style: 'margin-bottom:14px', onclick: () => editWord({ topic: t.id }) }, '+ Слово в эту тему'),
    gs.length ? h('div', { class: 'tiles' }, gs.map((g, i) => h('button', { class: 'tile group', onclick: () => startReview(t.id, i) }, h('b', {}, `Группа ${i + 1}`), h('span', { class: 'chip' }, nWords(g.length)))))
      : h('div', { class: 'box' }, 'В этой теме пока нет слов.'),
    own.length > 0 && h('h2', { style: 'margin:22px 0 10px' }, 'Слова темы'),
    own.length > 0 && h('div', { class: 'box', style: 'padding-block:4px' }, own.map(w => wordRow(w))));
}
function startReview(topic, group) {
  place = { page: 'review', topic, group, ids: groupsOf(wordsIn(topic))[group].map(w => w.id), i: 0 };
  render(true);
}
function drawReview() {
  const p = place, ws = p.ids.map(id => state.words.find(w => w.id === id)).filter(Boolean);
  const leave = () => { place = { page: 'groups', topic: p.topic }; render(true); };
  if (!ws.length) return leave();
  const head = h('div', { class: 'top' }, iconBtn('back', 'К группам', leave), h('h2', { style: 'flex:1' }, `${topicOf(p.topic).name}, группа ${p.group + 1}`),
    iconBtn('shuffle', 'Перемешать', () => {
      p.ids = shuffle(p.ids);
      p.i = 0; render(); toast('Карточки перемешаны');
    }));
  if (p.i >= ws.length) return show(head, h('div', { class: 'box stack', style: 'text-align:center;padding:40px 20px' },
    h('h2', {}, 'Группа пройдена'), h('p', {}, `Вы повторили ${nWords(ws.length)}.`),
    h('button', { class: 'btn', onclick: () => { p.i = 0; render(); } }, 'Повторить ещё раз'), h('button', { class: 'btn soft', onclick: leave }, 'Выбрать другую группу')));
  const w = ws[p.i], frFirst = state.front === 'fr';
  const face = (lang, back) => {
    const text = w[lang], ex = lang === 'fr' ? w.cfr : w.cru;
    return h('span', { class: `face ${back ? 'back' : ''} ${text.length > 45 ? 'long' : ''}`, lang }, h('b', {}, text), ex && norm(ex) !== norm(text) && h('small', {}, ex));
  };
  const back = face(frFirst ? 'ru' : 'fr', true);
  back.setAttribute('aria-hidden', 'true');
  const step = d => { p.i = Math.max(0, p.i + d); render(); };
  let x0 = 0, y0 = 0, swiped = false;
  const card = h('button', { class: 'flip',
    onclick: () => { if (swiped) { swiped = false; return; } const on = card.classList.toggle('on'); card.firstChild.children[0].setAttribute('aria-hidden', on); back.setAttribute('aria-hidden', !on); } },
    h('span', {}, face(frFirst ? 'fr' : 'ru'), back));
  card.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; swiped = false; }, { passive: true });
  card.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5 && (dx < 0 || p.i > 0)) { swiped = true; step(dx < 0 ? 1 : -1); }
  });
  show(head,
    h('div', { class: 'row' }, h('div', { class: 'bar', style: 'flex:1' }, h('i', { style: `width:${(p.i + 1) / ws.length * 100}%` })), h('span', { class: 'mute' }, `${p.i + 1} из ${ws.length}`)),
    card,
    h('div', { class: 'row' }, h('button', { class: 'btn soft', disabled: !p.i, onclick: () => step(-1) }, 'Назад'), soundBtn(w.fr), h('button', { class: 'btn', onclick: () => step(1) }, 'Дальше')),
    h('button', { class: 'btn text', style: 'margin-top:12px;color:var(--page-mute)', onclick: () => { if (change(s => { s.front = frFirst ? 'ru' : 'fr'; })) render(); } }, frFirst ? 'Показывать сначала русский' : 'Показывать сначала французский'));
}

// ---------- список слов ----------
const filter = { q: '', topic: '' };
function drawWords() {
  const list = h('div');
  const fill = () => {
    const q = norm(filter.q);
    const found = state.words.filter(w => (!filter.topic || topicOf(w.topic).id === filter.topic) && (!q || norm([w.fr, w.ru, w.cfr, w.cru].join(' ')).includes(q))).reverse();
    list.replaceChildren(found.length
      ? h('div', { class: 'box', style: 'padding-block:4px' }, found.map(w => wordRow(w, w.cfr && h('em', { lang: 'fr' }, w.cfr), w.cru && h('em', { style: 'font-style:normal' }, w.cru), h('span', { class: 'chip' }, topicOf(w.topic).name))))
      : h('div', { class: 'box' }, state.words.length ? 'Ничего не нашлось.' : 'Список пока пуст. Добавьте первое слово кнопкой с плюсом или из переводчика.'));
  };
  const search = h('input', { class: 'field', type: 'search', placeholder: 'Найти слово', value: filter.q, 'aria-label': 'Найти слово', oninput: () => { filter.q = search.value; fill(); } });
  const used = usedTopics();
  if (!used.some(t => t.id === filter.topic)) filter.topic = '';
  const pick = h('select', { class: 'field', 'aria-label': 'Тема', onchange: () => { filter.topic = pick.value; fill(); } }, h('option', { value: '' }, 'Все темы'), used.map(t => h('option', { value: t.id }, t.name)));
  pick.value = filter.topic;
  show(h('div', { class: 'top' }, h('h1', {}, 'Все слова'), iconBtn('plus', 'Добавить слово', () => editWord({}))),
    backupHint(), ...(state.words.length ? [h('p', { class: 'mute', style: 'margin:-10px 0 12px' }, `${nWords(state.words.length)}. Нажмите на слово, чтобы увидеть его в контексте.`), search, pick] : []), list);
  fill();
}

// ---------- копия слов ----------
const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function installHint() {
  if (isInstalled() || !/iPhone|iPad/.test(navigator.userAgent)) return null;
  return h('div', { class: 'box stack', style: 'background:var(--green);color:var(--on-green)' }, h('b', {}, 'Сначала добавьте приложение на экран «Домой»'),
    h('p', {}, 'Нажмите «Поделиться» в Safari, затем «На экран „Домой“». Дальше открывайте его только с иконки: слова, добавленные здесь, в Safari, туда не попадут.'));
}
function backupHint() {
  if (state.unsaved < 20) return null;
  return h('div', { class: 'box stack', style: 'background:var(--green);color:var(--on-green)' }, h('p', {}, 'Слова хранятся только в этом телефоне. Сохраните копию, чтобы не потерять их.'), h('button', { class: 'btn soft', onclick: backup }, 'Сохранить копию'));
}
async function backup() {
  const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const data = JSON.stringify({ app: 'french', v: 1, words: state.words, topics: state.topics, renamed: state.renamed, hidden: state.hidden }, null, 1);
  const file = new File([data], `french-words-${day}.json`, { type: 'application/json' });
  const count = state.unsaved;
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const url = URL.createObjectURL(file), a = h('a', { href: url, download: file.name });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
  } catch (e) { if (e.name !== 'AbortError') toast('Не получилось сохранить копию. Попробуйте ещё раз.'); return; }
  if (change(s => { s.savedAt = Date.now(); s.unsaved = Math.max(0, s.unsaved - count); })) { if (sheet.open) openSettings(); render(); }
}
async function restore(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch {}
  const str = x => typeof x === 'string';
  if (d?.app !== 'french' || !Array.isArray(d.words)) return toast('Это не похоже на копию слов из этого приложения.');
  let added = 0;
  const ok = change(s => {
    for (const t of Array.isArray(d.topics) ? d.topics : []) if (str(t?.id) && str(t.name) && !allTopics().some(x => x.id === t.id)) s.topics.push({ id: t.id, name: t.name });
    for (const t of TOPICS) if (str(d.renamed?.[t.id]) && !s.renamed[t.id]) s.renamed[t.id] = d.renamed[t.id];
    for (const w of d.words) {
      if (!str(w?.fr) || !str(w.ru) || !w.fr.trim() || !w.ru.trim()) continue;
      if (s.words.some(x => x.id === w.id || (noArticle(x.fr) === noArticle(w.fr) && norm(x.ru) === norm(w.ru)))) continue;
      cleanWord(w);
      s.words.push({ id: str(w.id) ? w.id : newId(), fr: w.fr, ru: w.ru, cfr: str(w.cfr) ? w.cfr : '', cru: str(w.cru) ? w.cru : '', topic: str(w.topic) ? w.topic : 'other', ...(typeof w.hand === 'boolean' && { hand: w.hand }), ...(['auto', 'own'].includes(w.ex) && { ex: w.ex }), t: +w.t || Date.now() });
      added++;
    }
    // Удалённая тема остаётся удалённой, только если в ней нет слов
    s.hidden = TOPICS.map(t => t.id).filter(id => (s.hidden.includes(id) || (Array.isArray(d.hidden) && d.hidden.includes(id))) && !s.words.some(w => w.topic === id));
  });
  if (ok) { sheet.close(); render(); toast(added ? `Добавлено из копии: ${nWords(added)}` : 'Все слова из копии уже есть.'); lexiconReady.then(sortLoose, () => {}); checkOldExamples(); }
}
function openSettings() {
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => file.files[0] && restore(file.files[0]) });
  const mail = h('input', { class: 'field', type: 'email', value: service().email || '', autocomplete: 'email', autocapitalize: 'off', placeholder: 'Ваша почта' });
  openSheet(sheetTop('Настройки'), h('div', { class: 'stack' },
    h('b', {}, 'Копия слов'),
    h('p', { class: 'mute' }, 'Слова хранятся только в этом телефоне. Копию можно сохранить в «Файлы» и потом вернуть все слова из неё. ' + (state.savedAt ? 'Последняя копия: ' + new Date(state.savedAt).toLocaleDateString('ru-RU') + '.' : 'Копии пока нет.')),
    h('button', { class: 'btn', disabled: !state.words.length, onclick: backup }, 'Сохранить копию'),
    h('button', { class: 'btn soft', onclick: () => file.click() }, 'Вернуть слова из копии'), file,
    h('b', { style: 'margin-top:10px' }, 'Больше переводов'),
    h('p', { class: 'mute' }, service().scriptUrl ? 'Сейчас переводит Google через ваш аккаунт.' : 'Сейчас переводит бесплатный сервис MyMemory. Можно подключить Google без банковской карты.'),
    h('button', { class: 'btn soft', onclick: openGoogle }, service().scriptUrl ? 'Настройки Google' : 'Подключить Google'),
    h('button', { class: 'btn soft', onclick: openBot }, 'Бот в Телеграме'),
    h('label', {}, 'Или укажите почту: MyMemory даст до 50 000 знаков в день вместо 5000. Почта будет отправляться ему вместе с текстом.', mail),
    h('button', { class: 'btn soft', onclick: () => {
      const v = mail.value.trim();
      if (v && !mail.checkValidity()) return toast('Проверьте адрес почты.');
      if (setService({ email: v })) toast(v ? 'Почта сохранена' : 'Почта убрана');
    } }, 'Сохранить почту'),
    h('p', { class: 'mute' }, 'Текст для перевода отправляется в MyMemory или Google, а слова для поиска примеров — в Tatoeba. Примеры берутся из Tatoeba (лицензия CC BY 2.0 FR). Темы подбираются по словарям ConceptNet Numberbatch (CC BY-SA 4.0) и Lefff (LGPLLR).')));
}

function openGoogle() {
  const url = h('input', { class: 'field', type: 'url', value: service().scriptUrl || '', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: 'https://script.google.com/…/exec' });
  const code = h('textarea', { class: 'field', readOnly: true, rows: 5, style: 'font:13px/1.4 ui-monospace,monospace', value: GOOGLE_SCRIPT, 'aria-label': 'Код переводчика' });
  const save = h('button', { class: 'btn', onclick: async () => {
    const v = url.value.trim();
    if (!isScriptUrl(v)) return toast('Нужен адрес, который начинается с https://script.google.com и заканчивается на /exec');
    save.disabled = true; save.textContent = 'Проверяю…';
    let ok = false;
    try { ok = isCyr((await googleScript('Bonjour', 'fr', 'ru', v))[0]); } catch {}
    save.disabled = false; save.textContent = 'Проверить и сохранить';
    if (!ok) return toast('Google не ответил. Проверьте, что в шаге 3 выбран доступ для всех.');
    if (setService({ scriptUrl: v })) { sheet.close(); toast('Готово, теперь переводит Google'); }
  } }, 'Проверить и сохранить');
  const step = (n, text, ...more) => h('div', { class: 'stack', style: 'gap:8px' }, h('p', {}, h('b', {}, `${n}. `), text), ...more);
  openSheet(sheetTop('Перевод от Google'), h('div', { class: 'stack' },
    h('p', { class: 'mute' }, 'Нужен только аккаунт Google, карта не нужна. Удобнее делать это на компьютере, но можно и на телефоне.'),
    step(1, 'Скопируйте код.', code, h('button', { class: 'btn soft', onclick: async () => {
      try { await navigator.clipboard.writeText(GOOGLE_SCRIPT); toast('Код скопирован'); } catch { code.focus(); code.select(); toast('Скопируйте выделенный код вручную.'); }
    } }, 'Скопировать код')),
    step(2, 'Откройте новый проект Google, сотрите всё, что там есть, вставьте код и сохраните.', h('a', { class: 'btn soft', style: 'text-align:center;text-decoration:none', target: '_blank', rel: 'noopener', href: 'https://script.google.com/create' }, 'Открыть Google')),
    step(3, 'Нажмите Deploy («Развернуть»), затем New deployment («Новое развертывание»), тип Web app («Веб-приложение»). В поле Execute as («Запуск от имени») оставьте себя, в поле Who has access («У кого есть доступ») выберите Anyone («Все»). Подтвердите и разрешите доступ. Если Google покажет предупреждение, что приложение не проверено, это ваш собственный код: нажмите Advanced («Дополнительные настройки») и перейдите дальше.'),
    step(4, 'Скопируйте адрес, который заканчивается на /exec, и вставьте сюда. Никому его не показывайте.', url), save,
    service().scriptUrl && h('button', { class: 'btn danger', onclick: () => { if (setService({ scriptUrl: '' })) { sheet.close(); toast('Теперь переводит MyMemory'); } } }, 'Отключить Google')));
}

// ---------- запуск ----------
let tab = 'translate';
function render(top) {
  ({ translate: drawTranslate, cards: drawCards, train: drawTrain, words: drawWords })[tab]();
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (top) scrollTo(0, 0);
}
function go(t) { stopTalk(); if (t === 'cards') place = { page: 'topics' }; tab = t; render(true); }
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));
addEventListener('storage', e => { if (e.key === KEY) { try { state = readState(); if (!sheet.open) render(); } catch {} } });
document.addEventListener('touchstart', () => {}, { passive: true });
if ('speechSynthesis' in window) speechSynthesis.getVoices();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const had = !!navigator.serviceWorker.controller;
  // Новая версия включается сама, если в этот момент ничего не вводят и не проходят
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had && !sheet.open && !tr.text && !train.game && !lines.on && place.page !== 'review') location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
render();
checkBot();
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkBot(); });
lexiconReady.then(sortLoose, () => {});
checkOldExamples();
try { if (localStorage.getItem('french-app-voice-loading')) { loadingMark(false); voiceFallback('В прошлый раз голосовой ввод закрыл приложение: телефону, видимо, не хватило памяти.'); } } catch {}
if (storageBroken) toast('Не удалось прочитать сохранённые слова. Новые слова сейчас не сохранятся.');
