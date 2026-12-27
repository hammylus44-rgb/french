// Тренировки: умный подбор слов, задания разных видов, прогресс. Этим же движком пользуются уроки.
const DAY = 86400000, STEPS = [0, 1, 3, 7, 16, 35]; // через сколько дней повторять слово на каждом уровне
const GOAL = 20, ROUND = 10;
const dayKey = (t = Date.now()) => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
const level = w => Math.min(5, Math.max(0, w.lvl || 0));
const canHear = () => (ownVoice('fr') || soundPref() === 'phone') && !speech.broken; // звука нет: заданий на слух не даём
// Звук пропал посреди задания на слух: показываем слово, чтобы не застрять
function soundFailed() {
  const task = run?.tasks[run.i];
  if (task && task.hidden && !task.state && ['train', 'learn'].includes(tab)) { task.hidden = false; task.title = 'Выберите перевод'; keepRun(); render(); }
}

// ---------- прогресс ----------
function noteAnswer(id, right) {
  quietly(s => {
    const k = dayKey(), days = s.days ||= {};
    days[k] = (days[k] || 0) + 1;
    for (const old of Object.keys(days).sort().slice(0, -400)) delete days[old];
    const w = id && s.words.find(x => x.id === id);
    if (!w) return;
    w.lvl = right ? Math.min(5, level(w) + 1) : Math.max(1, level(w) - 1);
    w.due = right ? Date.now() + STEPS[w.lvl] * DAY - 4 * 3600000 : Date.now(); // четыре часа запаса, чтобы вечернее слово пришло и утром
    w.seen = Date.now();
  });
}
function streak() {
  const days = state.days || {};
  let n = 0, t = Date.now();
  if (!days[dayKey(t)]) t -= DAY; // сегодня ещё не занимались: серия пока цела
  while (days[dayKey(t)]) { n++; t -= DAY; }
  return n;
}
const wordStats = words => ({ fresh: words.filter(w => !level(w)).length, learning: words.filter(w => level(w) && level(w) < 4).length, known: words.filter(w => level(w) >= 4).length,
  due: words.filter(w => level(w) && (w.due || 0) <= Date.now()).length });
// Сначала то, что пора повторить, потом новые, потом самые слабые и давно не виденные
function pickWords(words, n, skip = new Set()) {
  const now = Date.now(), left = words.filter(w => !skip.has(w.id));
  const due = shuffle(left.filter(w => level(w) && (w.due || 0) <= now)).sort((a, b) => level(a) - level(b));
  const fresh = shuffle(left.filter(w => !level(w))), rest = left.filter(w => level(w) && (w.due || 0) > now).sort((a, b) => a.due - b.due);
  const first = due.slice(0, fresh.length ? Math.ceil(n * 0.7) : n);
  return [...new Set([...first, ...fresh, ...due, ...rest])].slice(0, n);
}

// ---------- задания ----------
// { t: choose | type | build | pairs, title, ask, askLang, say, hidden, options, answer, lang, note, id }
const letters1 = fr => [...noArticle(fr)].filter(c => c !== ' ').length;
const articleOf = fr => /^(?:le |la |les |l')/i.exec(norm(fr))?.[0] || '';
const taskChoose = (w, to, all) => ({ t: 'choose', title: to === 'ru' ? 'Выберите перевод' : 'Как это по-французски?', ask: to === 'ru' ? w.fr : w.ru, askLang: to === 'ru' ? 'fr' : 'ru', say: w.fr, lang: to, answer: w[to], options: shuffle([w[to], ...wrongAnswers(w, all, to)]), id: w.id });
const taskListen = (w, all) => ({ ...taskChoose(w, 'ru', all), title: 'Послушайте и выберите перевод', hidden: true });
const taskType = w => ({ t: 'type', title: 'Напишите по-французски', ask: w.ru, askLang: 'ru', say: w.fr, answer: w.fr, id: w.id });
const taskDictation = w => ({ t: 'type', title: 'Послушайте и напишите', ask: w.ru, askLang: 'ru', say: w.fr, answer: w.fr, dictation: true, id: w.id });
const taskBuild = w => ({ t: 'build', title: 'Соберите слово из букв', ask: w.ru, askLang: 'ru', say: w.fr, answer: w.fr, id: w.id, tiles: shuffle([...norm(w.fr).slice(articleOf(w.fr).length)].map((c, i) => ({ c, i }))) });
function taskGap(w, all) {
  if (!w.cfr || !w.cru) return null;
  const hit = tokens(w.cfr).flatMap(t => t.split('-')).find(single(w.fr) ? formTest(w.fr) : t => t === noArticle(w.fr));
  if (!hit) return null;
  const found = new RegExp(`(^|[^a-zà-ÿœæ])${hit}(?![a-zà-ÿœæ])`, 'i').exec(w.cfr);
  if (!found) return null;
  const at = found.index + found[1].length;
  const others = wrongAnswers(w, all, 'fr').map(noArticle).filter(x => x !== hit && !x.includes(' '));
  if (others.length < 2) return null;
  return { t: 'choose', title: 'Какое слово пропущено?', ask: w.cfr.slice(0, at) + '____' + w.cfr.slice(at + hit.length), askLang: 'fr', note: w.cru, say: w.cfr, late: true, lang: 'fr', answer: hit, options: shuffle([hit, ...others]), id: w.id };
}
const taskPairs = list => ({ t: 'pairs', title: 'Найдите пары', left: shuffle(list.map(w => ({ id: w.id, fr: w.fr, ru: w.ru }))), right: shuffle(list.map(w => ({ id: w.id, ru: w.ru }))), done: [], miss: [] });

function wordTask(w, all, mode) {
  const canBuild = letters1(w.fr) >= 3 && letters1(w.fr) <= 11 && !noArticle(w.fr).includes(' '), canType = norm(w.fr).length <= 28;
  const pick = list => { for (const f of shuffle(list)) { const t = f(); if (t) return t; } };
  const ear = () => canHear() && taskListen(w, all), dict = () => canHear() && canType && taskDictation(w), build = () => canBuild && taskBuild(w), type = () => canType && taskType(w);
  const easy = [() => taskChoose(w, 'ru', all), () => taskChoose(w, 'fr', all)];
  if (mode === 'listen') return pick([ear, dict]) || easy[0]();
  if (mode === 'write') return (level(w) < 2 && build()) || pick([type, dict]) || easy[1]();
  if (level(w) < 1) return pick([...easy, ear]);
  if (level(w) < 3) return pick([easy[1], ear, build, () => taskGap(w, all)]) || easy[0]();
  return pick([type, dict, () => taskGap(w, all)]) || easy[1]();
}

// ---------- ход тренировки ----------
// run: { kind, title, tasks, i, right, wrong, combo, best, count, mode, topic, used }
const RUN_KEY = 'french-app-run';
let run = null;
try { run = JSON.parse(localStorage.getItem(RUN_KEY)); if (run && (!Array.isArray(run.tasks) || run.kind !== 'words')) run = null; } catch {}
const keepRun = () => { try { run && run.kind === 'words' ? localStorage.setItem(RUN_KEY, JSON.stringify(run)) : localStorage.removeItem(RUN_KEY); } catch {} };

function startWords(mode = 'mix', topic = '') {
  run = { kind: 'words', title: 'Тренировка', tasks: [], i: 0, right: 0, wrong: [], combo: 0, best: 0, count: 0, up: 0, mode, topic, used: [] };
  nextRound(); render(true);
}
function nextRound() {
  const all = run.topic ? wordsIn(run.topic) : state.words;
  if (run.used.length >= all.length) run.used = run.used.slice(-Math.floor(all.length / 2)); // слова кончились: идём по второму кругу
  const list = pickWords(all, ROUND, new Set(run.used));
  run.used.push(...list.map(w => w.id));
  const tasks = list.map(w => wordTask(w, state.words, run.mode));
  const pairs = shuffle(list.filter((w, i, a) => w.ru.length < 40 && w.fr.length < 30 && a.findIndex(x => norm(x.ru) === norm(w.ru) || noArticle(x.fr) === noArticle(w.fr)) === i)).slice(0, 5);
  if (run.mode === 'mix' && pairs.length > 3) tasks.splice(5, 0, taskPairs(pairs));
  Object.assign(run, { tasks, i: 0, roundRight: 0, wrong: [], up: 0, retry: [] });
  keepRun();
}
const cleanAnswer = s => norm(s).replace(/œ/g, 'oe').replace(/\s*-\s*/g, '-');
// right — верно, marks — верно, но забыты значки или артикль, wrong — ошибка
function checkTyped(typed, answer) {
  const a = cleanAnswer(typed), b = cleanAnswer(answer), bare = s => cleanAnswer(noArticle(s));
  if (a === b) return { ok: true };
  if (a && fold(a) === fold(b)) return { ok: true, note: 'Почти верно, не забывайте про значки.' };
  if (articleOf(answer) && bare(typed) === bare(answer)) return articleOf(typed) ? { ok: false, note: 'Слово верное, а артикль другой.' } : { ok: true, note: 'Верно, но с артиклем лучше.' };
  if (articleOf(answer) && !articleOf(typed) && fold(bare(typed)) === fold(bare(answer))) return { ok: true, note: 'Почти верно: проверьте значки и артикль.' };
  return { ok: false, note: distance(fold(a), fold(b), 2) <= 2 ? 'Очень близко.' : '' };
}
function finishTask(task, ok, note = '') {
  if (task.state) return;
  task.state = ok ? 'right' : 'wrong'; task.result = note;
  run.count++;
  if (ok) { run.right++; run.combo++; run.best = Math.max(run.best, run.combo); if (!task.again) run.roundRight = (run.roundRight || 0) + 1; }
  else {
    run.combo = 0;
    if (!run.wrong.includes(task.id || task.ask)) run.wrong.push(task.id || task.ask);
    // Ошибка возвращается через несколько заданий, пока ответ не станет верным
    const w = task.id && state.words.find(x => x.id === task.id);
    const again = w ? { ...(level(w) > 2 && task.t === 'type' ? taskType(w) : taskChoose(w, 'fr', state.words)), again: true } : { ...task, state: undefined, result: undefined, chosen: undefined, typed: '', placed: [], options: task.options && shuffle(task.options), again: true };
    run.tasks.splice(Math.min(run.tasks.length, run.i + 4), 0, again);
  }
  if (!task.again) { const w = state.words.find(x => x.id === task.id), was = w ? level(w) : 0; noteAnswer(task.id, ok); const now = state.words.find(x => x.id === task.id); if (now && level(now) > was) run.up++; } else noteAnswer('', ok);
  keepRun(); render();
  if (canHear() && task.say && (task.late || task.hidden || task.askLang === 'ru')) speak(task.say, 'fr', true);
}
function goNext() { run.i++; keepRun(); render(true); }
function leaveRun() {
  const back = run?.kind; run = null; keepRun(); stopTalk(); stopSound();
  if (back === 'lesson') tab = 'learn';
  render(true);
}

function drawRun() {
  const task = run.tasks[run.i];
  if (!task) return run.kind === 'words' ? drawRound() : drawLessonEnd();
  const done = !!task.state;
  const head = [h('div', { class: 'top' }, iconBtn('close', 'Закончить', leaveRun), h('div', { class: 'bar', style: 'flex:1' }, h('i', { style: `width:${run.i / run.tasks.length * 100}%` })), run.combo > 2 && h('span', { class: 'chip' }, `${run.combo} подряд`))];
  const body = { choose: drawChoose, type: drawType, build: drawBuild, pairs: drawPairs }[task.t](task, done);
  const foot = done && task.t !== 'pairs' ? h('div', { class: `verdict ${task.state}`, role: 'status' },
    h('b', {}, task.state === 'right' ? task.result || 'Верно!' : `${task.result ? task.result + ' ' : ''}Правильно:`),
    (task.state === 'wrong' || task.result) && h('div', { class: 'row' }, h('span', { lang: task.lang === 'ru' ? 'ru' : 'fr', style: 'flex:1;font-size:21px;font-weight:650' }, task.full || task.answer), task.say && soundBtn(task.say)),
    task.why && h('p', {}, task.why),
    h('button', { class: 'btn', onclick: goNext }, 'Дальше')) : null;
  show(...head, h('p', { class: 'mute', style: 'margin-bottom:10px' }, task.again ? `Ещё раз. ${task.title}` : task.title), ...body, foot);
  if (!done && task.hidden && !task.played) { task.played = true; speak(task.say, 'fr', true); }
  if (!done && task.dictation && !task.played && canHear()) { task.played = true; speak(task.say, 'fr', true); }
}
const askBox = (task, done) => h('div', { class: 'box row' }, task.hidden && !done ? h('button', { class: 'btn soft', onclick: () => speak(task.say) }, 'Послушать ещё раз')
  : h('div', { style: 'flex:1' }, h('p', { class: 'ask', lang: task.askLang }, task.ask), task.note && h('p', { class: 'mute', style: 'margin-top:6px' }, task.note)),
  task.say && !(task.hidden && !done) && (done || task.dictation || (task.askLang === 'fr' && !task.late)) && soundBtn(task.say));
function drawChoose(task, done) {
  return [askBox(task, done), h('div', { class: 'options' }, task.options.map(o => h('button', { lang: task.lang, disabled: done, class: done ? o === task.answer ? 'right' : o === task.chosen ? 'wrong' : '' : '',
    onclick: () => { task.chosen = o; finishTask(task, o === task.answer); } }, o)))];
}
// Своя клавиатура: iPhone не открывает системную без касания, а французской на нём может не быть
const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'éèêëàâçùûîïôœ'];
function drawType(task, done) {
  const input = h('input', { class: 'field typed', lang: 'fr', value: task.typed || '', disabled: done, autocapitalize: 'off', autocomplete: 'off', spellcheck: false, inputMode: 'none', 'aria-label': 'Ваш ответ', placeholder: 'Нажимайте на буквы внизу',
    oninput: () => { task.typed = input.value; }, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); check(); } } });
  input.setAttribute('autocorrect', 'off');
  const check = () => { if (!input.value.trim()) return toast('Сначала напишите слово.'); const r = checkTyped(input.value, task.answer); finishTask(task, r.ok, r.note); };
  const put = (c, back = 0) => {
    const b = input.selectionEnd ?? input.value.length, s = input.selectionStart ?? b, a = back && s === b ? Math.max(0, s - 1) : s;
    input.value = input.value.slice(0, a) + c + input.value.slice(b); task.typed = input.value; keepRun();
    input.focus({ preventScroll: true }); input.setSelectionRange(a + c.length, a + c.length);
  };
  const key = (label, name, fn, cls = '') => h('button', { type: 'button', class: cls, 'aria-label': name, onpointerdown: e => e.preventDefault(), onclick: fn }, label);
  if (!done) setTimeout(() => { if (view.contains(input)) { input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length); } }, 0);
  return [askBox(task, done), h('div', { class: 'stack' }, input,
    !done && h('div', { class: 'board', lang: 'fr' }, KEY_ROWS.map((r, i) => h('div', { class: i === 3 ? 'marks' : '' }, [...r].map(c => key(c, `Буква ${c}`, () => put(c))), i === 2 && key('⌫', 'Стереть букву', () => put('', 1), 'wide'))),
      h('div', {}, key("'", 'Апостроф', () => put("'")), key('-', 'Дефис', () => put('-')), key('пробел', 'Пробел', () => put(' '), 'space'), key('Проверить', 'Проверить', check, 'go'))),
    !done && h('button', { class: 'btn text', onclick: () => finishTask(task, false) }, 'Не помню'))];
}
function drawBuild(task, done) {
  const placed = task.placed ||= [], left = task.tiles.filter(t => !placed.includes(t.i)), art = articleOf(task.answer);
  const word = placed.map(i => task.tiles.find(t => t.i === i).c).join('');
  const add = t => { placed.push(t.i); const now = placed.map(i => task.tiles.find(x => x.i === i).c).join('');
    if (placed.length === task.tiles.length) return finishTask(task, art + now === norm(task.answer));
    keepRun(); render(); };
  return [askBox(task, done), h('div', { class: 'built', lang: 'fr', 'aria-live': 'polite' }, h('span', { class: 'mute' }, art), word || (done ? '' : '…')),
    !done && h('div', { class: 'keys big' }, left.map(t => h('button', { type: 'button', onclick: () => add(t) }, t.c === ' ' ? '␣' : t.c))),
    !done && h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn soft', disabled: !placed.length, onclick: () => { placed.pop(); keepRun(); render(); } }, 'Убрать букву'), h('button', { class: 'btn text', onclick: () => finishTask(task, false) }, 'Не знаю'))];
}
function drawPairs(task) {
  const total = task.left.length, over = task.done.length === total;
  const tap = (side, id) => {
    if (side === 'l') { task.l = id; speak(task.left.find(x => x.id === id).fr, 'fr', true); } else task.r = id;
    if (task.l && task.r) {
      const same = task.l === task.r || norm(task.left.find(x => x.id === task.l).ru) === norm(task.right.find(x => x.id === task.r).ru);
      if (same) { task.done.push(task.l); if (!task.miss.includes(task.l)) noteAnswer('', true); task.bad = null; }
      else { if (!task.miss.includes(task.l)) task.miss.push(task.l); task.bad = [task.l, task.r]; run.combo = 0; }
      task.l = task.r = null;
      if (task.done.length === total) { task.state = 'right'; run.count++; if (!task.miss.length) { run.right++; run.combo++; } }
      keepRun();
    }
    render();
  };
  const cell = (side, x) => h('button', { type: 'button', lang: side === 'l' ? 'fr' : 'ru', disabled: task.done.includes(x.id), 'aria-pressed': String(task[side] === x.id),
    class: task.done.includes(x.id) ? 'right' : task.bad?.[side === 'l' ? 0 : 1] === x.id ? 'wrong' : task[side] === x.id ? 'on' : '', onclick: () => tap(side, x.id) }, side === 'l' ? x.fr : x.ru);
  return [h('div', { class: 'pairs' }, h('div', { class: 'options' }, task.left.map(x => cell('l', x))), h('div', { class: 'options' }, task.right.map(x => cell('r', x)))),
    over && h('div', { class: 'verdict right', role: 'status' }, h('b', {}, task.miss.length ? 'Все пары найдены' : 'Без единой ошибки!'), h('button', { class: 'btn', onclick: goNext }, 'Дальше'))];
}

// Между раундами: итог и сразу следующие слова
function drawRound() {
  const words = run.topic ? wordsIn(run.topic) : state.words, wrong = run.wrong.map(id => state.words.find(w => w.id === id)).filter(Boolean);
  if (!words.length) return leaveRun();
  show(h('div', { class: 'top' }, h('h1', {}, wrong.length ? 'Хорошо идёте' : 'Отлично!'), iconBtn('close', 'Закончить', leaveRun)),
    h('div', { class: 'box stack' }, h('p', {}, `Ответов сегодня: ${(state.days || {})[dayKey()] || 0}. Лучшая серия без ошибок: ${run.best}.`), run.up > 0 && h('p', {}, `Продвинулись: ${nWords(run.up)}.`), levelBar(words)),
    wrong.length > 0 && h('div', { class: 'box' }, h('p', { class: 'mute' }, 'Стоит повторить'), wrong.map(w => wordRow(w))),
    h('button', { class: 'btn', onclick: () => { nextRound(); render(true); } }, 'Продолжить'),
    h('button', { class: 'btn text', style: 'margin-top:8px', onclick: leaveRun }, 'На сегодня хватит'));
}
function levelBar(words) {
  const s = wordStats(words), n = words.length || 1;
  return h('div', { class: 'stack', style: 'gap:8px' }, h('div', { class: 'levels', role: 'img', 'aria-label': `Знаю ${s.known}, учу ${s.learning}, новые ${s.fresh}` }, h('i', { class: 'known', style: `width:${s.known / n * 100}%` }), h('i', { class: 'learning', style: `width:${s.learning / n * 100}%` })),
    h('p', { class: 'mute' }, `Знаю: ${s.known} · Учу: ${s.learning} · Новые: ${s.fresh}`));
}

// ---------- главная страница тренировок ----------
const train = { topic: '' };
function drawTrain() {
  if (run && run.kind === 'words' && train.open !== false) return drawRun();
  if (lines.on) return drawLines();
  if (train.topic && !wordsIn(train.topic).length) train.topic = '';
  const pick = h('select', { class: 'field', 'aria-label': 'Что тренировать', onchange: () => { train.topic = pick.value; render(); } }, h('option', { value: '' }, 'Все темы'), usedTopics().map(t => h('option', { value: t.id }, t.name)));
  pick.value = train.topic;
  const words = train.topic ? wordsIn(train.topic) : state.words, s = wordStats(words), today = (state.days || {})[dayKey()] || 0, n = streak(), none = !words.length;
  const week = Array.from({ length: 7 }, (_, i) => Date.now() - (6 - i) * DAY);
  const mode = (name, text, m) => h('button', { class: 'tile group', disabled: none, onclick: () => { if (m === 'listen') { speech.broken = false; if (!canHear()) return soundSetup(); } startWords(m, train.topic); } }, h('b', {}, name), h('span', { class: 'mute' }, text));
  show(h('div', { class: 'top' }, h('h1', {}, 'Тренировка')),
    h('div', { class: 'box stack' }, h('div', { class: 'row' }, h('h2', { style: 'flex:1' }, today >= GOAL ? 'Цель на сегодня выполнена' : `Сегодня: ${today} из ${GOAL}`), n > 0 && h('span', { class: 'chip' }, `${plural(n, 'день', 'дня', 'дней')} подряд`)),
      h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, today / GOAL * 100)}%` })),
      h('div', { class: 'week' }, week.map(t => h('span', { class: (state.days || {})[dayKey(t)] ? 'on' : '' }, new Date(t).toLocaleDateString('ru-RU', { weekday: 'short' }))))),
    pick,
    h('div', { class: 'box stack' }, h('h2', {}, 'Умная тренировка'), h('p', {}, none ? 'Сначала добавьте слова.' : s.due ? `Пора повторить: ${nWords(s.due)}. Ошибки вернутся, пока не запомнятся.` : 'Новые слова и те, что даются труднее. Ошибки вернутся, пока не запомнятся.'),
      !none && levelBar(words), h('button', { class: 'btn', disabled: none, onclick: () => startWords('mix', train.topic) }, 'Начать')),
    h('div', { class: 'tiles', style: 'margin-bottom:14px' }, mode('Писать слова', 'Собрать и написать', 'write'), mode('На слух', 'Послушать и понять', 'listen')),
    h('div', { class: 'box stack' }, h('h2', {}, 'Предложения с моими словами'), h('p', {}, 'Готовые французские предложения, где встречаются слова из вашего списка.'),
      h('button', { class: 'btn soft', disabled: none, onclick: () => { Object.assign(lines, { on: true, items: [], seen: new Set() }); moreSentences(); } }, 'Подобрать предложения')));
}

// ---------- уроки ----------
const learn = { id: '', part: 'writing', open: new Set() };
const splitList = s => s.split(';').map(x => x.split('|'));
const lessonDone = id => (state.lessons || {})[id] || 0;
const inCards = fr => state.words.find(w => noArticle(w.fr) === noArticle(fr));
function lessonTasks(L) {
  const pairs = splitList(L.ex || L.words).map(([fr, ru]) => ({ fr, ru })), list = shuffle(pairs), theme = !!L.lines;
  const gaps = splitList(L.gap).map(([text, ru, others]) => {
    const [, a, answer, b] = /^(.*?)\[(.+?)\](.*)$/.exec(text);
    return { t: 'choose', title: theme ? 'Что пропущено?' : 'Как это пишется?', ask: `${a}__${b}`, askLang: 'fr', note: ru, say: a + answer + b, late: true, lang: 'fr', answer: answer.trim(), full: a + answer + b, options: shuffle([answer, ...others.split(',')].map(x => x.trim() || 'ничего')) };
  });
  const short = list.filter(x => letters1(x.fr) >= 3 && letters1(x.fr) <= 11 && !noArticle(x.fr).includes(' ') && !/[?!]/.test(x.fr));
  const out = [...(theme ? list.slice(0, 4).map(x => taskChoose(x, 'ru', pairs)) : []), ...shuffle(gaps), ...short.slice(0, 2).map(taskBuild),
    ...list.filter(x => !short.slice(0, 2).includes(x)).slice(0, 3).map((x, i) => i % 2 && canHear() ? taskDictation(x) : taskType(x))];
  return out.map(t => ({ ...t, id: undefined }));
}
function startLesson(L) {
  run = { kind: 'lesson', lesson: L.id, title: L.title, tasks: lessonTasks(L), i: 0, right: 0, wrong: [], combo: 0, best: 0, count: 0, up: 0 };
  run.size = run.tasks.length; keepRun(); render(true);
}
function drawLessonEnd() {
  const list = [...WRITING, ...THEMES], at = list.findIndex(L => L.id === run.lesson), L = list[at], part = L.lines ? THEMES : WRITING, next = part[part.indexOf(L) + 1];
  const score = Math.round((run.size - run.wrong.length) / run.size * 100);
  if (!run.saved) { run.saved = true; quietly(s => { (s.lessons ||= {})[L.id] = Math.max(s.lessons[L.id] || 0, score, 1); }); }
  show(h('div', { class: 'top' }, h('h1', {}, 'Урок пройден'), iconBtn('close', 'Закрыть', leaveRun)),
    h('div', { class: 'box stack', style: 'text-align:center;padding:34px 20px' }, h('h2', {}, `${score}% с первого раза`), h('div', { class: 'bar' }, h('i', { style: `width:${score}%` })), h('p', {}, run.wrong.length ? 'Остальное вы исправили по ходу.' : 'Ни одной ошибки!')),
    next && h('button', { class: 'btn', onclick: () => { run = null; learn.id = next.id; render(true); } }, `Дальше: ${next.title}`),
    h('button', { class: 'btn soft', style: 'margin-top:10px', onclick: () => startLesson(L) }, 'Пройти ещё раз'),
    h('button', { class: 'btn text', onclick: () => { learn.id = ''; leaveRun(); } }, 'Ко всем урокам'));
}
// Слово урока с плюсом: одно нажатие добавляет его в карточки
function lessonWord(fr, ru, cfr = '', cru = '') {
  const have = inCards(fr), btn = have ? h('span', { class: 'icon added', role: 'img', 'aria-label': 'Уже в карточках' }, icon('check')) : iconBtn('plus', `Добавить в карточки: ${fr}`, () => { if (addLessonWords([[fr, ru, cfr, cru]])) render(); });
  return h('div', { class: 'word-row' }, h('div', { class: 'word' }, h('b', { lang: 'fr' }, fr), h('span', {}, ru)), soundBtn(fr), btn);
}
function addLessonWords(list) {
  const fresh = list.filter(([fr]) => !inCards(fr));
  if (!fresh.length) { toast('Эти слова уже в карточках.'); return false; }
  const ids = [];
  const ok = changeWithUndo(s => {
    for (const [f, ru, cfr = '', cru = ''] of fresh) {
      const fr = fixFrench(f, ru).text, g = guess(fr, ru), id = newId();
      s.words.push({ id, fr, ru, cfr, cru, ex: cfr ? 'own' : '', topic: g.id || NO_TOPIC.id, hand: false, t: Date.now() });
      s.unsaved++; if (!cfr) ids.push(id);
    }
  }, fresh.length > 1 ? `Добавлено: ${nWords(fresh.length)}` : `«${fresh[0][0]}» теперь в карточках`);
  if (ok) { navigator.storage?.persist?.().catch(() => {}); examplesFor(ids); }
  return ok;
}
function drawLearn() {
  if (run && run.kind === 'lesson') return drawRun();
  const L = [...WRITING, ...THEMES].find(x => x.id === learn.id);
  if (L) return drawLesson(L);
  const list = learn.part === 'writing' ? WRITING : THEMES, n = list.filter(x => lessonDone(x.id)).length, next = list.find(x => !lessonDone(x.id));
  const part = (id, name) => h('button', { 'aria-pressed': String(learn.part === id), onclick: () => { learn.part = id; render(true); } }, name);
  show(h('div', { class: 'top' }, h('h1', {}, 'Уроки')), h('div', { class: 'switch' }, part('writing', 'Письмо с нуля'), part('themes', 'Темы')),
    h('div', { class: 'box stack' }, h('p', {}, learn.part === 'writing' ? 'Как слышится и как пишется: от букв до первого сообщения учителю.' : 'Короткие тексты на уровне B1. Незнакомое слово можно нажать и сразу добавить в карточки.'),
      h('div', { class: 'row' }, h('div', { class: 'bar', style: 'flex:1' }, h('i', { style: `width:${n / list.length * 100}%` })), h('span', { class: 'mute' }, `${n} из ${list.length}`))),
    h('div', { class: 'box', style: 'padding-block:4px' }, list.map((x, i) => h('button', { class: 'lesson', onclick: () => { learn.id = x.id; learn.open.clear(); render(true); } },
      h('span', { class: `num ${lessonDone(x.id) ? 'done' : x === next ? 'next' : ''}` }, lessonDone(x.id) ? icon('check') : String(i + 1)), h('span', { style: 'flex:1;display:grid' }, h('b', {}, x.title), h('span', { class: 'mute' }, x.sub)), lessonDone(x.id) > 0 && h('span', { class: 'mute' }, `${lessonDone(x.id)}%`)))));
}
function drawLesson(L) {
  const theme = !!L.lines, words = splitList(L.ex || L.words);
  const line = (s, i) => {
    const [fr, ru] = s.split('|'), open = learn.open.has(i);
    return h('div', { class: 'line' }, h('div', { class: 'row', style: 'align-items:flex-start' }, h('p', { class: 'fr-words', lang: 'fr', style: 'flex:1' }, fr.split(/\s+/).map(w => norm(w) ? h('button', { onclick: () => pickWord(w, fr, ru) }, w) : `${w} `)), soundBtn(fr)),
      h('button', { class: 'btn text', style: 'text-align:left;padding:4px 3px;min-height:40px', onclick: () => { open ? learn.open.delete(i) : learn.open.add(i); render(); } }, open ? ru : 'Показать перевод'));
  };
  show(h('div', { class: 'top' }, iconBtn('back', 'Все уроки', () => { learn.id = ''; render(true); }), h('h1', {}, L.title)),
    theme ? h('div', { class: 'box' }, h('p', { class: 'mute', style: 'margin-bottom:6px' }, 'Нажмите на слово, чтобы перевести и добавить его'), L.lines.map(line)) : h('div', { class: 'box stack' }, L.text.map(t => h('p', {}, t))),
    theme && h('div', { class: 'box stack', style: 'background:var(--green);color:var(--on-green)' }, h('b', {}, 'Правило'), h('p', {}, L.tip)),
    h('div', { class: 'box' }, h('h2', { style: 'margin-bottom:6px' }, theme ? 'Слова урока' : 'Примеры'), words.map(([fr, ru]) => lessonWord(fr, ru)),
      words.some(([fr]) => !inCards(fr)) && h('button', { class: 'btn soft', style: 'margin-top:12px', onclick: () => { if (addLessonWords(words)) render(); } }, 'Добавить все в карточки')),
    h('button', { class: 'btn', onclick: () => startLesson(L) }, 'Перейти к упражнениям'),
    L.write && writeBox());
}
// Свободное письмо: проверяем написание слов и показываем, что не так
function writeBox() {
  const box = h('textarea', { class: 'field', rows: 5, maxLength: 800, lang: 'fr', autocapitalize: 'sentences', placeholder: 'Bonjour ! Merci pour la leçon…', value: learn.draft || '', oninput: () => { learn.draft = box.value; } });
  box.setAttribute('autocorrect', 'off');
  const out = h('div', { class: 'stack', role: 'status' });
  return h('div', { class: 'box stack', style: 'margin-top:14px' }, h('h2', {}, 'Ваше сообщение'), box, h('button', { class: 'btn soft', onclick: async () => {
    if (!box.value.trim()) return box.focus();
    try { await lexiconReady; } catch {}
    const text = box.value.trim(), parts = text.split(/(\s+)/);
    const bad = parts.map(p => { const w = p.replace(/^[^A-Za-zÀ-ÿœ]+|[^A-Za-zÀ-ÿœ]+$/g, ''); if (!w || /^[A-ZÀ-Þ]/.test(w)) return null; const f = fixWords(w); return f.text !== w || f.unknown ? [w, f] : null; }).filter(Boolean);
    const fixed = parts.map(p => p.replace(/^([^A-Za-zÀ-ÿœ]*)(.*?)([^A-Za-zÀ-ÿœ]*)$/s, (a, x, w, y) => x + (!w || /^[A-ZÀ-Þ]/.test(w) ? w : fixWords(w).text) + y)).join('');
    out.replaceChildren(...(bad.length ? [h('p', {}, 'Проверьте эти слова:'), ...bad.map(([w, f]) => h('p', {}, h('span', { lang: 'fr' }, w), f.unknown ? ' — нет в словаре' : ' → ', !f.unknown && h('b', { lang: 'fr' }, f.text)))] : [h('p', {}, 'Ошибок в написании слов не вижу.')]),
      h('p', { class: 'mute' }, 'Приложение проверяет только написание отдельных слов. Согласование и порядок слов лучше показать учителю.'),
      h('div', { class: 'row' }, bad.length > 0 && h('button', { class: 'btn soft', onclick: () => { box.value = learn.draft = fixed; out.replaceChildren(); } }, 'Исправить'), h('button', { class: 'btn soft', onclick: async () => { try { await navigator.clipboard.writeText(box.value); toast('Скопировано'); } catch { box.select(); toast('Скопируйте выделенный текст.'); } } }, 'Скопировать')));
  } }, 'Проверить написание'), out);
}
