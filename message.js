// Разбор сообщения учителя: выделяет французское и исправляет написание. Всё считается в телефоне.
const FR_CHARS = "a-zà-öø-ÿœæ", fold = s => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ARTICLES = { le: 1, la: 1, un: 1, une: 1 };
const HARD_H = /^(?:hach|hain|haï|hall$|halte|hamac|hambur|hameau|hamster|hanch|hand|hareng|haricot|harc|harp|hasard|hât|hauss|haut|havre|héris|hern|héros$|heurt|hibou|hiérarch|hobby|hockey|homard|hont|hors|hott|houl|houss|hublot|huit|hurl|hutt)/;

// Возвращает [{ fr, hint }]: французское как написано и перевод учителя, если он есть
function parseMessage(text) {
  const out = [], seen = new Set();
  const add = (fr, hint = '') => {
    fr = fr.replace(/^[^A-Za-zÀ-ÿœŒæÆ]+|[^A-Za-zÀ-ÿœŒæÆ!?)]+$/g, '').replace(/^([^(]*)\)$/, '$1').replace(/\s+/g, ' ').trim();
    hint = hint.replace(/^[^а-яё]+|[^а-яё)]+$/gi, '').replace(/^([^(]*)\)$/, '$1').trim();
    const key = norm(fr);
    if (key.replace(/[^a-zà-ÿœæ]/g, '').length < 2 || seen.has(key)) return;
    seen.add(key); out.push({ fr, hint });
  };
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/https?:\/\/\S+|www\.\S+|[@#][\w-]+/gi, ' ').replace(/[’‘`´]/g, "'")
      .replace(/^.{0,40}[,:]?\s*\[\d[\d.:, /]+\]:?/, ' ') // заголовок «Имя, [дата, время]» при копировании из Телеграма
      .replace(/^\s*(?:\d+[.)]|[-–—•*·])\s*/, '').trim();
    const latin = line.match(new RegExp(`[${FR_CHARS}](?:[${FR_CHARS}'\\s,.!?;:/()-]|\\d)*`, 'gi')) || [];
    if (!latin.length) continue;
    const ruRuns = line.match(/[а-яё][а-яё\s,;/()-]*/gi) || [], ru = ruRuns.join(' ').trim();
    if (!ru) {
      const parts = line.split(/\s*[,;/]\s*|\s+[-–—=]\s+/).filter(Boolean);
      const list = parts.length > 1 && !/[?!.…]\s*$/.test(line) && parts.every(p => p.split(/\s+/).length <= 3 && !SUBJECT.test(norm(p)));
      if (list) parts.forEach(p => add(p)); else add(line);
      continue;
    }
    if (latin.length === 1) { add(latin[0], ruRuns.length === 1 && ru.split(/\s+/).length <= 6 ? ru : ''); continue; }
    // «mot — слово, mot — слово» в одной строке
    const pairs = [...line.matchAll(new RegExp(`([${FR_CHARS}][${FR_CHARS}' -]*?)\\s*[-–—=:(]\\s*([а-яё][а-яё -]*)`, 'gi'))];
    if (pairs.length === latin.length) pairs.forEach(m => add(m[1], m[2])); else latin.forEach(p => add(p));
  }
  return out.slice(0, 40);
}

const JOINED = { parceque: 'parce que', quelquechose: 'quelque chose', quelquun: "quelqu'un", aujourdhui: "aujourd'hui", sil: "s'il", biensur: 'bien sûr', peutetre: 'peut-être', stp: "s'il te plaît", svp: "s'il vous plaît" };
let byFold = null, rank = null, byLength = null;
// Набор букв слова одним числом: по нему быстро отсеиваются непохожие слова
const letters = k => { let m = 0; for (let i = 0; i < k.length; i++) m |= 1 << (k.charCodeAt(i) & 31); return m; };
const bits = n => { let c = 0; for (; n; n &= n - 1) c++; return c; };
function prepareSpelling() {
  if (byFold || !lexFr.size) return;
  byFold = new Map(); rank = new Map(); byLength = []; let n = 0;
  for (const w of lexFr.keys()) {
    rank.set(w, n++);
    const k = fold(w);
    if (byFold.has(k)) byFold.get(k).push(w);
    else { const list = [w]; byFold.set(k, list); (byLength[k.length] ||= []).push([k, letters(k), list]); }
  }
}
// Число правок между словами, перестановка соседних букв считается одной. Больше max не считаем.
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2, p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
      low = Math.min(low, c[j]);
    }
    if (low > max) return max + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}
const knownWord = w => !!frCode(w) || /^\d+$/.test(w) || (w.includes('-') && w.split('-').every(x => !x || frCode(x)));
// Варианты правильного написания, лучшие впереди
function spellings(w, alone) {
  const key = fold(w), found = new Map(), put = (x, cost) => { if (!found.has(x) || found.get(x) > cost) found.set(x, cost); };
  // Отдельно учитель чаще пишет существительное или начальную форму глагола
  const rare = x => (rank.get(x) ?? 65000) / 65000 - (alone && (/[mfx]$/i.test(frCode(x)) || /(?:er|ir|re)$/.test(x)) ? 0.1 : 0);
  for (const x of byFold.get(key) || []) put(x, 0.2 + rare(x));
  // Пропущенный апостроф: jai, cest, lecole
  const m = /^(qu|[ljdcnmst])(.+)$/.exec(w);
  if (m) for (const x of byFold.get(fold(m[2])) || []) if (/^[aeiouyhàâéèêëîïôœ]/.test(x) && x.length > 1) put(`${m[1]}'${x}`, (x === m[2] ? 0.4 : 0.6) + rare(x));
  if (key.length > 3) {
    const max = key.length > 6 ? 2 : 1;
    const mask = letters(key);
    for (let len = key.length - max; len <= key.length + max; len++) for (const [k, km, list] of byLength[len] || []) {
      if (bits(mask ^ km) > 2 * max) continue;
      const d = distance(key, k, max);
      if (d && d <= max) for (const x of list) put(x, d + rare(x) + (k[0] === key[0] ? 0 : 0.5) + (k.replace(/(.)\1/g, '$1') === key.replace(/(.)\1/g, '$1') ? -0.4 : 0));
    }
  }
  return [...found].sort((a, b) => a[1] - b[1]).slice(0, 4).map(x => x[0]);
}

// { text, changed, unknown, more }: исправленный текст, есть ли незнакомые слова, другие варианты для одного слова
function fixFrench(src) {
  prepareSpelling();
  let text = src.replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim(), unknown = false, more = [];
  const single = !/[ ']/.test(noArticle(text));
  if (tokens(text).length <= 3 && !/[.!?]$/.test(text) && !SUBJECT.test(norm(text))) text = text[0].toLowerCase() + text.slice(1);
  if (!byFold) return { text, changed: false, unknown: false, more };
  let first = true;
  text = text.replace(new RegExp(`[${FR_CHARS}]+(?:-[${FR_CHARS}]+)*'?`, 'gi'), raw => {
    const start = first; first = false;
    const w = raw.toLowerCase();
    if (w.endsWith("'")) return /^(?:[ljdcnmst]|qu|jusqu|lorsqu|puisqu|quelqu|aujourd|presqu)'$/.test(w) ? raw : (unknown = true, raw);
    if (w.length < 2 || w === 'hui' || (knownWord(w) && !JOINED[w])) return raw;
    if (!start && raw[0] !== w[0]) return raw; // имена
    const list = JOINED[fold(w)] ? [JOINED[fold(w)]] : spellings(w, single);
    if (!list.length) { unknown = true; return raw; }
    if (single) more = list.slice(1);
    return raw[0] !== w[0] ? list[0][0].toUpperCase() + list[0].slice(1) : list[0];
  });
  text = text.replace(/oe(?=u|il)/g, 'œ').replace(/Oe(?=u|il)/g, 'Œ'); // coeur → cœur
  // Артикль: исправляем род, к отдельному существительному добавляем
  const withArticle = (art, noun) => {
    const g = (/[mfx]$/i.exec(frCode(noun) || '') || [''])[0].toLowerCase(), vowel = /^[aeiouyàâéèêëîïôœ]/.test(noun) && !/^(?:oui|onz|yaourt|yacht|yoga)/.test(noun) || (noun[0] === 'h' && !HARD_H.test(noun));
    const fem = g === 'f' || (g !== 'm' && (art === 'la' || art === 'une'));
    if (art === 'un' || art === 'une') return `${g ? fem ? 'une' : 'un' : art} ${noun}`;
    return vowel && g ? `l'${noun}` : `${g ? fem ? 'la' : 'le' : art} ${noun}`;
  };
  const m = /^(?:(le|la|un|une) )?([^ ']+)$/i.exec(text);
  if (m) {
    const noun = m[2].toLowerCase(), code = frCode(noun) || '';
    if (m[1] && ARTICLES[m[1].toLowerCase()]) text = withArticle(m[1].toLowerCase(), noun);
    else if (/[mf]$/.test(code)) text = withArticle('le', noun);
    more = more.map(x => /[mf]$/.test(frCode(x) || '') || m[1] ? withArticle((m[1] || 'le').toLowerCase(), x) : x);
  }
  return { text, changed: norm(text) !== norm(src), unknown, more };
}

// Какой из переводов ближе к переводу учителя. null, если ни один не похож.
function matchHint(list, hint) {
  const base = s => norm(s).split(/[^а-я]+/).filter(w => w.length > 2).map(w => w.slice(0, Math.max(3, w.length - 2)));
  const want = base(hint);
  return want.length ? list.find(v => base(v).some(a => want.some(b => a.startsWith(b) || b.startsWith(a)))) || null : null;
}
