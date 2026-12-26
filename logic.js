// Правила без интерфейса: определение темы, группы, перевод, примеры.
const GROUP_SIZE = 20;

const norm = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[’`]/g, "'").replace(/\s+/g, ' ')
  .replace(/^[\s.,!?;:«»"“”…()-]+|[\s.,!?;:«»"“”…()-]+$/g, '');
const noArticle = s => norm(s).replace(/^(?:(?:le|la|les|un|une|des|du) |l')(?=.)/, '');
const singular = w => w.length > 3 ? w.replace(/[sx]$/, '') : w;
const isCyr = s => /[а-яё]/i.test(s);
const tokens = s => norm(s).split(/[^a-zà-ÿœæа-я-]+/i).filter(Boolean);

const byTopic = new Map(), byFr = new Map(), byRu = new Map(), frWord = new Map(), ruWord = new Map(), stemList = [];
for (const t of TOPICS) {
  for (const pair of t.dict ? t.dict.split('|') : []) {
    const [fr, ru] = pair.split('='), e = { fr, ru, topic: t.id };
    const add = (m, k) => m.has(k) ? m.get(k).push(e) : m.set(k, [e]);
    add(byTopic, t.id); add(byFr, noArticle(fr)); add(byRu, norm(ru));
    const f = noArticle(fr), r = norm(ru);
    if (!/[ ']/.test(f)) frWord.set(singular(f), t.id);
    if (!r.includes(' ')) ruWord.set(r, t.id);
  }
  for (const s of t.stems.split(' ').filter(Boolean)) stemList.push([norm(s), t.id]);
}

const lookup = (text, from) =>
  (from === 'fr' ? byFr.get(noArticle(text)) : byRu.get(norm(text))) || [];

// Запасной способ, пока словарь смыслов не загружен. По нему же видно, какие старые слова разложены автоматически.
function guessByList(fr, ru) {
  const exact = byFr.get(noArticle(fr)) || [];
  const both = exact.find(e => norm(e.ru) === norm(ru));
  if (both || exact.length) return (both || exact[0]).topic;
  const score = {};
  const vote = (id, n) => { if (id && id !== 'phrases') score[id] = (score[id] || 0) + n; };
  for (const w of [...tokens(fr), ...tokens(ru)]) {
    const cyr = isCyr(w);
    const hit = cyr ? ruWord.get(w) : w.length > 2 && frWord.get(singular(w));
    if (hit) { vote(hit, 3); continue; }
    const st = stemList.filter(([s]) => isCyr(s) === cyr && w.startsWith(s) && (s.length > 3 || w.length <= s.length + 4))
      .sort((a, b) => b[0].length - a[0].length)[0];
    if (st) { vote(st[1], 2); continue; }
    if (cyr && w.length > 4) { // падежи и формы: сравниваем начало слова
      const base = w.slice(0, Math.max(4, w.length - 2));
      for (const [k, id] of ruWord) if (k.length > 3 && k.length <= w.length + 2 && k.startsWith(base)) { vote(id, 1); break; }
    }
  }
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  if (best) return best[0];
  return tokens(fr).length >= 4 ? 'phrases' : 'other';
}

const groupsOf = words => {
  const out = [];
  for (let i = 0; i < words.length; i += GROUP_SIZE) out.push(words.slice(i, i + GROUP_SIZE));
  return out;
};

// ---------- тренировка ----------
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Три неверных ответа: сначала из слов той же темы, затем из остальных, затем из встроенного словаря.
function wrongAnswers(word, all, lang) {
  const other = lang === 'ru' ? 'fr' : 'ru', key = s => lang === 'fr' ? noArticle(s) : norm(s);
  const same = w => (other === 'fr' ? noArticle(w.fr) === noArticle(word.fr) : norm(w.ru) === norm(word.ru));
  const seen = new Set([key(word[lang])]), out = [];
  const dict = TOPICS.flatMap(t => (byTopic.get(t.id) || []));
  const pools = [all.filter(w => w.topic === word.topic), all, dict.filter(w => w.topic === word.topic), dict];
  for (const pool of pools) for (const w of shuffle(pool)) {
    if (out.length === 3) return out;
    if (same(w) || seen.has(key(w[lang]))) continue;
    seen.add(key(w[lang])); out.push(w[lang]);
  }
  return out;
}

// ---------- перевод ----------
class AppError extends Error {}
const bytes = s => new TextEncoder().encode(s).length;
// Сервисы иногда присылают коды вместо знаков (&#xA0; &#39; &amp;), иногда закодированные дважды, и служебные теги.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', shy: '',
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', agrave: 'à', acirc: 'â', ccedil: 'ç', icirc: 'î', iuml: 'ï', ocirc: 'ô', ugrave: 'ù', ucirc: 'û', oelig: 'œ', Eacute: 'É', Egrave: 'È', Agrave: 'À', Ccedil: 'Ç' };
function unescapeText(s) {
  const code = (all, n) => n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : all;
  for (let k = 0, before = null; k < 3 && s !== before; k++) {
    before = s;
    s = s.replace(/&#x([0-9a-f]+);?/gi, (a, n) => code(a, parseInt(n, 16))).replace(/&#(\d+);?/g, (a, n) => code(a, +n))
      .replace(/&([a-z]+);/gi, (a, n) => Object.hasOwn(NAMED, n) ? NAMED[n] : a);
  }
  return s.replace(/<\/?[a-z][^<>]*>/gi, '').replace(/[\u200b-\u200d\ufeff\u00ad]/g, '').replace(/[\u00a0\t ]+/g, ' ').trim();
}
const cleanWord = w => {
  for (const k of ['fr', 'ru', 'cfr', 'cru']) if (typeof w[k] === 'string') w[k] = unescapeText(w[k]) || w[k];
  return w;
};

async function getJSON(url, opts = {}, wait = 15000) {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), wait);
  try {
    const r = await fetch(url, { ...opts, signal: c.signal });
    let body = null;
    try { body = await r.json(); } catch {}
    return { status: r.status, body };
  } catch {
    throw new AppError(navigator.onLine === false
      ? 'Нет интернета. Карточки и список слов работают и без него.'
      : 'Сервис перевода не отвечает. Попробуйте ещё раз чуть позже.');
  } finally { clearTimeout(timer); }
}

// Бесплатный сервис принимает до 500 байт за раз, поэтому длинный текст делим по предложениям.
function splitText(text, max = 480) {
  const out = []; let cur = '';
  const push = p => {
    if (bytes(cur + p) <= max) { cur += p; return; }
    if (cur.trim()) out.push(cur.trim());
    cur = p;
  };
  for (const s of text.match(/[^.!?…\n]+[.!?…\n]*\s*|[.!?…\n]+\s*/g) || [text]) {
    if (bytes(s) <= max) push(s);
    else for (const w of s.match(/\S+\s*/g) || []) {
      if (bytes(w) <= max) push(w);
      else for (const ch of w) push(ch);
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

async function myMemory(text, from, to, email) {
  const q = new URLSearchParams({ q: text, langpair: `${from}|${to}`, ...(email && { de: email }) });
  const { status, body } = await getJSON('https://api.mymemory.translated.net/get?' + q);
  const main = body?.responseData?.translatedText;
  if (status === 429 || body?.quotaFinished === true || /MYMEMORY WARNING/i.test(main || ''))
    throw new AppError('На сегодня бесплатные переводы закончились. Лимит можно увеличить в настройках, в разделе «Больше переводов».');
  if (status !== 200 || +body?.responseStatus !== 200 || !main)
    throw new AppError('Не получилось перевести. Попробуйте ещё раз чуть позже.');
  const ms = Array.isArray(body.matches) ? body.matches.filter(m => m && typeof m.translation === 'string' && m.translation.trim()) : [];
  const exact = ms.filter(m => norm(unescapeText(String(m.segment || ''))) === norm(text));
  const machine = ms.find(m => /^MT/i.test(m['created-by'] || ''));
  // Сервис иногда подставляет перевод похожего, но другого предложения. Берём его, только если текст совпал.
  const word = tokens(text).length <= 2;
  const best = exact.find(m => m !== machine && +m.match >= 0.98) || machine || exact[0];
  const clean = s => word ? unescapeText(s).replace(/[.;,]+$/, '') : unescapeText(s);
  const list = [best?.translation || main, ...(word ? exact.map(m => m.translation) : []), machine?.translation]
    .filter(Boolean).map(clean).filter(s => s && isCyr(s) === (to === 'ru'));
  if (!list.length) list.push(clean(main));
  const key = s => to === 'fr' ? noArticle(s) : norm(s), votes = new Map();
  // Для слов вперёд выходит вариант, с которым согласно больше источников. Обрывки без гласных убираем.
  const usable = list.filter(s => /[aeiouyà-æè-ïò-öù-ÿœаеёиоуыэюя]/i.test(s));
  const all = usable.length ? usable : list;
  if (word) for (const m of ms) if (m === machine || exact.includes(m)) {
    const k = key(clean(m.translation));
    votes.set(k, (votes.get(k) || 0) + (m === machine ? 1.5 : 1));
  }
  const seen = new Set();
  return all.filter(s => !seen.has(key(s)) && seen.add(key(s))).sort((a, b) => (votes.get(key(b)) || 0) - (votes.get(key(a)) || 0));
}

// Личный помощник в Google-аккаунте владельца: переводит и принимает сообщения бота из Телеграма.
// Этот код вставляется на script.google.com. Токен бота хранится там же, в свойствах скрипта.
const GOOGLE_SCRIPT = `function doPost(e) {
  var d = JSON.parse(e.postData.contents), out = {};
  try {
    if (d.action === 'connect') out = connect(d.token, d.code);
    else if (d.action === 'inbox') out = inbox(d.done || []);
    else if (d.action === 'disconnect') out = disconnect();
    else out = translate(d);
  } catch (err) { out = { error: 'failed' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function translate(d) {
  var langs = { fr: 1, ru: 1 };
  if (!langs[d.from] || !langs[d.to] || !d.text) return {};
  return { text: LanguageApp.translate(String(d.text).slice(0, 1000), d.from, d.to) };
}

// Бот в Телеграме
function store() { return PropertiesService.getScriptProperties(); }
function telegram(token, method, data) {
  var r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(data || {}), muteHttpExceptions: true
  });
  return JSON.parse(r.getContentText());
}
function connect(token, code) {
  if (!/^[0-9]+:[A-Za-z0-9_-]{30,}$/.test(token) || !/^[a-z0-9]{8,}$/.test(code)) return { error: 'token' };
  var me = telegram(token, 'getMe');
  if (!me.ok) return { error: 'token' };
  disconnect();
  telegram(token, 'deleteWebhook');
  store().setProperties({ token: token, code: code, bot: me.result.username });
  ScriptApp.newTrigger('collect').timeBased().everyMinutes(5).create();
  return { bot: me.result.username };
}
function disconnect() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'collect') ScriptApp.deleteTrigger(t); });
  store().deleteAllProperties();
  return { ok: true };
}
// Забирает новые сообщения. Запускается каждые 5 минут и когда открывается приложение.
function collect() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    var s = store(), token = s.getProperty('token');
    if (!token) return;
    var r = telegram(token, 'getUpdates', { offset: Number(s.getProperty('offset') || 0), timeout: 0, allowed_updates: ['message'] });
    if (!r.ok) return;
    r.result.forEach(function (u) {
      var m = u.message, text = m && (m.text || m.caption || ''), owner = s.getProperty('owner');
      if (m && m.chat.type === 'private') {
        var from = String(m.from.id), say = function (t) { telegram(token, 'sendMessage', { chat_id: m.chat.id, text: t }); };
        if (!owner) {
          if (text === '/start ' + s.getProperty('code')) { s.setProperty('owner', from); say('Готово! Пересылайте сюда сообщения учителя, слова появятся в приложении.'); }
        } else if (from === owner && text && text.charAt(0) !== '/') {
          s.setProperty('m' + u.update_id, text.slice(0, 2900));
          say('Принято. Откройте приложение, чтобы проверить слова.');
        } else if (from === owner && !text) say('Здесь нет текста, поэтому добавить нечего.');
      }
      s.setProperty('offset', String(u.update_id + 1));
    });
  } finally { lock.releaseLock(); }
}
function inbox(done) {
  var s = store();
  done.forEach(function (id) { if (/^m[0-9]+$/.test(id)) s.deleteProperty(id); });
  collect();
  var all = s.getProperties(), ids = Object.keys(all).filter(function (k) { return /^m[0-9]+$/.test(k); });
  ids.sort(function (a, b) { return Number(a.slice(1)) - Number(b.slice(1)); });
  return { bot: all.bot || '', ready: !!all.owner, messages: ids.slice(0, 20).map(function (id) { return { id: id, text: all[id] }; }) };
}
`;
const isScriptUrl = u => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u);
// text/plain, чтобы браузер отправил запрос без предварительной проверки, на которую Google не отвечает
const askScript = (url, data) => getJSON(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) }, 30000);
async function googleScript(text, from, to, url) {
  const { status, body } = await askScript(url, { text, from, to });
  if (status !== 200 || typeof body?.text !== 'string' || !body.text.trim()) throw new AppError('Google Переводчик не ответил.');
  return [unescapeText(body.text)];
}

const matchCase = (s, src) => /^[a-zà-ÿœæа-яё]/.test(src) && tokens(src).length <= 2
  ? s[0].toLowerCase() + s.slice(1) : s;

async function translate(text, from, { scriptUrl = '', email = '' } = {}) {
  const to = from === 'fr' ? 'ru' : 'fr';
  const local = lookup(text, from).map(e => e[to]);
  let remote = [];
  try {
    if (scriptUrl) try { remote = await googleScript(text, from, to, scriptUrl); } catch {} // не вышло: переводит запасной сервис
    if (!remote.length) {
      const parts = splitText(text), res = [];
      for (const p of parts) res.push(await myMemory(p, from, to, email));
      remote = res.length === 1 ? res[0] : [res.map(r => r[0]).join(' ')];
    }
  } catch (e) { if (!local.length) throw e; }
  const seen = new Set();
  return [...local, ...remote.map(s => matchCase(s, text))]
    .filter(s => { const k = to === 'fr' ? noArticle(s) : norm(s); return !seen.has(k) && seen.add(k); }).slice(0, 5);
}

// ---------- смысл: есть ли в русском предложении перевод с карточки ----------
// Возможные основы русского слова: без окончания существительного, прилагательного или глагола
// и без беглой гласной, чтобы совпали «конец» и «концом». Слова сходны, если есть общая основа.
const RU_ENDINGS = [
  /(?:иями|ями|ами|иях|ией|иям|ием|ев|ов|ей|ой|ий|ям|ем|ам|ом|ах|ях|ию|ью|ие|ье|ия|ья|ии|а|е|и|о|у|ы|ь|ю|я)$/,
  /(?:ее|ие|ые|ое|ими|ыми|ей|ий|ый|ой|им|ым|ом|его|ого|ему|ому|их|ых|ую|юю|ая|яя)$/,
  /(?:а|о|ы|и)$/,
  /(?:[аяеиыоу]?(?:ть|ла|ло|ли|л|в|вши)|[аяиеу]?(?:ю|ет|ешь|ем|ете|ют)|ит|ишь|им|ите|ят|ат|ут|у|ю|и|й|йте|ти|уй|уйте|ует|уют|ую|уешь)$/,
];
const RU_ODD = { друзья: 'друг', друзей: 'друг', друзьям: 'друг', друзьями: 'друг', люди: 'человек', людей: 'человек', людям: 'человек', людьми: 'человек', дети: 'ребенок', детей: 'ребенок', детям: 'ребенок', детьми: 'ребенок', ребенка: 'ребенок', шел: 'идти', шла: 'идти', шли: 'идти', идет: 'идти', иду: 'идти', идут: 'идти', лет: 'год' };
function ruBases(word) {
  let w = word.replace(/ё/g, 'е'); w = RU_ODD[w] || w;
  // Глаголы сравниваем только с глаголами: «летать» и «лето» не одно и то же
  const out = new Set([w]), self = w.replace(/(?:ся|сь)$/, '');
  RU_ENDINGS.forEach((re, i) => {
    const b = self.replace(re, '');
    if (b.length < 3 && !(b.length === 2 && self.length <= 4 && i === 0)) return;
    if (i === 3) return out.add('+' + b);
    out.add(b);
    const m = b.replace(/([^аеиоуыэюя])[ео]([цкнлрг])$/, '$1$2');
    if (m.length > 1) out.add(m);
    if (i === 1) out.add(b.replace(/нн$/, 'н'));
  });
  const list = [...out];
  return /(?:ть|чь)$/.test(self) && !RU_NOUNS.test(self) ? list.filter(b => b === w || b[0] === '+') : list;
}
const RU_NOUNS = /(?:ость|оть)$|^(?:крова|ма|доче?|ре|но|пе|помо|тетра|па[мс]я|смер|час|се|пу|неф|ни|кис|шерс|страс|влас|гос|гвоз|скатер|тре|пле|печа|пас|плос)(?:ть|чь|щь|дь)$/;
const RU_SMALL = new Set('быть это что как кто-то что-то кого-то чего-то кому-то чему-то кто кого чего кому чему себя свой или для при над под без про из на не ни по со во до от об'.split(' '));
const ruWords = s => norm(s).split(/[^а-я-]+/).filter(Boolean);
// Перевод на карточке может содержать несколько вариантов через запятую. Достаточно одного.
function sameMeaning(cardRu, sentenceRu) {
  const have = new Set(ruWords(sentenceRu).flatMap(ruBases)), plain = new Set(ruWords(sentenceRu));
  return cardRu.replace(/\([^)]*\)/g, ' ').split(/[,;/]|\sили\s/).some(v => {
    const all = ruWords(v), main = all.filter(w => w.length > 2 && !RU_SMALL.has(w));
    if (!main.length) return all.length > 0 && all.every(w => plain.has(w));
    return main.every(w => plain.has(w) || ruBases(w).some(b => have.has(b)));
  });
}

// Сервис отвечает по одному запросу раз в несколько секунд, поэтому запросы идут по очереди, фоновые последними
const line = { busy: false, now: [], later: [] };
function inLine(job, background) {
  return new Promise((ok, no) => {
    line[background ? 'later' : 'now'].push(() => job().then(ok, no));
    const next = async () => {
      if (line.busy) return;
      const run = line.now.shift() || line.later.shift();
      if (!run) return;
      line.busy = true;
      try { await run(); } finally { line.busy = false; next(); }
    };
    next();
  });
}
async function tatoeba(params, background) {
  const p = new URLSearchParams({ limit: '50', ...params });
  const { status, body } = await inLine(() => getJSON('https://api.tatoeba.org/v1/sentences?' + p), background);
  if (status !== 200 || !Array.isArray(body?.data)) throw new AppError('Предложения сейчас недоступны. Попробуйте чуть позже.');
  return body.data;
}
const translationsOf = (s, lang) => (s.translations || []).flat().filter(t => t?.lang === lang && t.text).sort((a, b) => !!b.is_direct - !!a.is_direct).map(t => unescapeText(t.text));

// Чем проще предложение, тем меньше число: короткое, из частых слов, существительное с артиклем
function hardness(text, fr) {
  prepareSpelling();
  const ts = tokens(text).flatMap(t => t.split('-')).filter(t => t.length > 1), word = noArticle(fr);
  const rare = ts.filter(t => !word.includes(t) && (rank?.get(t) ?? 9999) > 4000).length;
  const noun = noArticle(fr) !== norm(fr), withArticle = /(?:^| |')(?:le|la|les|un|une|des|du|ce|cet|cette|ces|mon|ma|mes|ton|ta|tes|son|sa|ses|notre|votre|leur|au|aux|l'|d') ?$/;
  const at = norm(text).indexOf(word), good = !noun || at < 0 || withArticle.test(norm(text).slice(0, at));
  return Math.abs(ts.length - 6) + rare * 3 + (good ? 0 : 2);
}

// Живые примеры из открытой коллекции Tatoeba (CC BY 2.0 FR), где слово значит то же, что на карточке.
// Возвращает список от простых к сложным. Пустой список значит, что подходящих нет.
async function findExamples(fr, ru, background) {
  const word = noArticle(fr).replace(/[^a-zà-ÿœæ' -]/gi, ' ').trim(), core = word.replace(/^(?:se |s')/, '');
  if (!core || !ru?.trim()) return [];
  const one = tokens(core).length === 1, test = single(fr) ? formTest(fr) : t => t === core;
  const uses = text => one ? tokens(text).flatMap(t => t.split('-')).some(test) : norm(text).includes(norm(core));
  const found = new Map();
  const take = (text, variants) => {
    text = unescapeText(text);
    if (norm(text) === norm(fr) || !uses(text)) return;
    const good = variants.find(v => sameMeaning(ru, v));
    if (good && !found.has(text)) found.set(text, good);
  };
  const french = async q => { for (const s of await tatoeba({ lang: 'fra', q: `"${q}"`, 'trans:lang': 'rus', 'showtrans:lang': 'rus', sort: 'words', word_count: '4-11' }, background)) take(s.text, translationsOf(s, 'rus')); };
  // С русской стороны: находит редкое значение, например avocat — авокадо
  const russian = async () => {
    const q = ruWords(ru.split(/[,;/(]/)[0]).join(' ');
    if (q) for (const s of await tatoeba({ lang: 'rus', q, 'trans:lang': 'fra', 'showtrans:lang': 'fra', sort: 'words', word_count: '3-10' }, background)) for (const t of translationsOf(s, 'fra')) take(t, [unescapeText(s.text)]);
  };
  const noun = one && noArticle(fr) !== norm(fr), steps = [() => french(core), russian, ...(noun ? [() => french(norm(fr))] : [])];
  for (const step of steps) { await step(); if (found.size > (step === steps[0] ? 2 : 0)) break; }
  return [...found].map(([f, r]) => ({ fr: f, ru: r })).sort((a, b) => hardness(a.fr, fr) - hardness(b.fr, fr));
}
const findExample = async (fr, ru, background) => (await findExamples(fr, ru, background))[0] || null;
// Есть ли в коллекции точно такое предложение. Так отличаем подобранный пример от вписанного вручную.
async function fromCollection(text) {
  const q = text.replace(/[^a-zà-ÿœæ0-9' -]/gi, ' ').replace(/\s+/g, ' ').trim();
  return !!q && (await tatoeba({ lang: 'fra', q: `"${q}"`, sort: 'words' }, true)).some(s => norm(unescapeText(s.text)) === norm(text));
}

// ---------- предложения из слов списка ----------
const TOO_COMMON = new Set('un une le la les de du des et ou en au aux être avoir faire aller oui non bien donc que qui pour avec dans sur pas plus très tout'.split(' '));
const bare = fr => noArticle(fr).replace(/^(?:se |s')/, '');
const single = fr => { const t = tokens(bare(fr)); return t.length === 1 && t[0].length > 2 && !TOO_COMMON.has(t[0]) ? t[0] : ''; };
const VERB_ER = 'e|es|ons|eons|ez|ent|é|ée|és|ées|ais|ait|ions|iez|aient|eais|eait|eaient|ai|as|a|âmes|èrent|ant|eant|er|erai|eras|era|erons|erez|eront|erais|erait|eraient';
const VERB_OTHER = 's|t|d|ds|ent|ons|ez|ais|ait|aient|ions|iez|i|ie|is|ies|it|ît|irent|u|ue|us|ues|ut|ant|iss[a-z]+|r?ai|ras|ra|rons|rez|ront|rais|rait|raient|irai|iras|ira|irons|irez|iront|irais|irait';
// Проверяет, может ли слово предложения быть формой слова из списка: число, род, спряжение.
function formTest(fr) {
  const w = single(fr), forms = [w, w + 's', w + 'x'], noun = noArticle(fr) !== norm(fr);
  if (!noun) forms.push(w + 'e', w + 'es', w + 'ne', w + 'nes', w + 'le', w + 'les', w.replace(/eux$/, 'euse'), w.replace(/eux$/, 'euses'), w.replace(/if$/, 'ive'), w.replace(/er$/, 'ère'), w.replace(/c$/, 'che'));
  forms.push(w.replace(/al$/, 'aux'), w.replace(/ail$/, 'aux'));
  let re = null;
  if (!noun && /er$/.test(w)) {
    const st = w.slice(0, -2), alt = [st, st.replace(/y$/, 'i'), st.replace(/c$/, 'ç'), st.replace(/[eé]([^aeiouyé]+)$/, 'è$1'), st.replace(/([lt])$/, '$1$1')];
    re = new RegExp(`^(?:${[...new Set(alt)].join('|')})(?:${VERB_ER})$`);
  } else if (!noun && /(?:ir|re)$/.test(w)) {
    const st = w.replace(/(?:oir|ir|re)$/, '');
    if (st.length > 2) re = new RegExp(`^${st}(?:${VERB_OTHER})${/dre$/.test(w) ? '?' : ''}$`);
  }
  return t => forms.includes(t) || !!re?.test(t);
}

// Какие слова из списка есть в предложении. Возвращает пары [слово списка, слово предложения].
function usedWords(text, words) {
  const ts = [...new Set(tokens(text).flatMap(t => t.split('-')))], low = norm(text), out = [];
  for (const w of words) {
    const one = single(w.fr);
    if (one) {
      const hit = ts.find(formTest(w.fr));
      if (hit) out.push([w, hit]);
    } else if (tokens(bare(w.fr)).length > 1 && low.includes(bare(w.fr))) out.push([w, bare(w.fr)]);
  }
  return out;
}

async function searchSentences(q) {
  return (await tatoeba({ lang: 'fra', q, 'trans:lang': 'rus', 'showtrans:lang': 'rus', sort: 'random', word_count: '4-12' }))
    .map(s => ({ fr: unescapeText(s.text), all: translationsOf(s, 'rus') })).filter(s => s.fr && s.all.length);
}
// Оставляет только те слова, которые в этом предложении значат то же, что на карточке
function withMeaning(s, words) {
  const used = usedWords(s.fr, words);
  let best = { ru: '', used: [] };
  for (const ru of s.all) {
    const good = used.filter(([w]) => sameMeaning(w.ru, ru));
    if (good.length > best.used.length) best = { ru, used: good };
  }
  return { fr: s.fr, ...best };
}

// Сначала ищем предложения сразу с двумя словами из списка, потом добираем с одним.
async function sentencesFor(words, seen, count = 5) {
  const singles = shuffle([...new Set(words.map(w => single(w.fr)).filter(Boolean))]).slice(0, 40);
  const phrases = shuffle(words.map(w => bare(w.fr)).filter(f => tokens(f).length > 1 && tokens(f).length <= 4)).slice(0, 5);
  const queries = [];
  if (singles.length > 1) queries.push(`"${singles.join(' ')}"/2`);
  if (singles.length) queries.push(singles.length > 1 ? `(${singles.join(' | ')})` : singles[0]);
  // Общий запрос даёт больше предложений с частыми словами, поэтому добираем и по отдельным словам
  if (singles.length > 1) for (const w of singles.slice(0, 3)) queries.push(`"${w}"`);
  for (const f of phrases) queries.push(`"${f.replace(/[^a-zà-ÿœæ' -]/gi, ' ').trim()}"`);
  const out = [], combos = new Set();
  for (const q of queries) {
    if (out.length >= count) break;
    const found = (await searchSentences(q)).map(s => withMeaning(s, words)).filter(s => s.used.length)
      .sort((a, b) => b.used.length - a.used.length);
    for (const s of found) {
      const combo = s.used.map(u => u[0].id).sort().join();
      if (out.length >= count || seen.has(s.fr) || combos.has(combo)) continue;
      combos.add(combo); seen.add(s.fr); out.push(s);
    }
  }
  return out;
}
