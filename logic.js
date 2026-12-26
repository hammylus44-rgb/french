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

async function getJSON(url, opts = {}) {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), 15000);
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

// Личный переводчик в Google-аккаунте владельца. Этот код вставляется на script.google.com.
const GOOGLE_SCRIPT = `function doPost(e) {
  var d = JSON.parse(e.postData.contents), langs = { fr: 1, ru: 1 }, out = {};
  if (langs[d.from] && langs[d.to] && d.text) {
    out.text = LanguageApp.translate(String(d.text).slice(0, 1000), d.from, d.to);
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
`;
const isScriptUrl = u => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u);
async function googleScript(text, from, to, url) {
  // text/plain, чтобы браузер отправил запрос без предварительной проверки, на которую Google не отвечает
  const { status, body } = await getJSON(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ text, from, to }) });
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

// Живой пример с русским переводом из открытой коллекции Tatoeba (CC BY 2.0 FR).
async function findExample(fr) {
  const q = noArticle(fr).replace(/[^a-zà-ÿœæ' -]/gi, ' ').trim();
  if (!q) return null;
  const p = new URLSearchParams({ lang: 'fra', q: `"${q}"`, 'trans:lang': 'rus', 'showtrans:lang': 'rus', sort: 'relevance', word_count: '3-14', limit: '10' });
  const { status, body } = await getJSON('https://api.tatoeba.org/v1/sentences?' + p);
  if (status !== 200 || !Array.isArray(body?.data)) return null;
  for (const s of body.data) {
    const tr = (s.translations || []).flat().filter(t => t?.lang === 'rus');
    const ru = tr.find(t => t.is_direct) || tr[0];
    if (s.text && ru?.text) return { fr: unescapeText(s.text), ru: unescapeText(ru.text) };
  }
  return null;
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
  const p = new URLSearchParams({ lang: 'fra', q, 'trans:lang': 'rus', 'showtrans:lang': 'rus', sort: 'random', word_count: '4-14', limit: '30' });
  const { status, body } = await getJSON('https://api.tatoeba.org/v1/sentences?' + p);
  if (status !== 200 || !Array.isArray(body?.data)) throw new AppError('Предложения сейчас недоступны. Попробуйте чуть позже.');
  return body.data.map(s => {
    const tr = (s.translations || []).flat().filter(t => t?.lang === 'rus');
    return { fr: s.text, ru: (tr.find(t => t.is_direct) || tr[0])?.text };
  }).filter(s => s.fr && s.ru).map(cleanWord);
}

// Сначала ищем предложения сразу с двумя словами из списка, потом добираем с одним.
async function sentencesFor(words, seen, count = 5) {
  const singles = shuffle([...new Set(words.map(w => single(w.fr)).filter(Boolean))]).slice(0, 40);
  const phrases = shuffle(words.map(w => bare(w.fr)).filter(f => tokens(f).length > 1 && tokens(f).length <= 4)).slice(0, 5);
  const queries = [];
  if (singles.length > 1) queries.push(`"${singles.join(' ')}"/2`);
  if (singles.length) queries.push(singles.length > 1 ? `(${singles.join(' | ')})` : singles[0]);
  for (const f of phrases) queries.push(`"${f.replace(/[^a-zà-ÿœæ' -]/gi, ' ').trim()}"`);
  const out = [], combos = new Set();
  for (const q of queries) {
    if (out.length >= count) break;
    const found = (await searchSentences(q)).map(s => ({ ...s, used: usedWords(s.fr, words) })).filter(s => s.used.length)
      .sort((a, b) => b.used.length - a.used.length);
    for (const s of found) {
      const combo = s.used.map(u => u[0].id).sort().join();
      if (out.length >= count || seen.has(s.fr) || combos.has(combo)) continue;
      combos.add(combo); seen.add(s.fr); out.push(s);
    }
  }
  return out;
}
