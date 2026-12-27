// Разбор сообщения учителя: выделяет французское и исправляет написание. Всё считается в телефоне.
const FR_CHARS = "a-zà-öø-ÿœæ", fold = s => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const HARD_H = /^(?:hach|hain|haï|hall$|halte|hamac|hambur|hameau|hamster|hanch|hand|hareng|haricot|harc|harp|hasard|hât|hauss|haut|havre|héris|hern|héros$|heurt|hibou|hiérarch|hobby|hockey|homard|hont|hors|hott|houl|houss|hublot|huit|hurl|hutt)/;

// ---------- определённый артикль ----------
// Слова, у которых род зависит от значения: первым идёт женский род
const TWO_GENDERS = { livre: /фунт/, tour: /башн|вышк/, mode: /^мод/, poste: /почт/, voile: /парус/, moule: /миди|ракушк/, manche: /рукав/, somme: /сумм/, poêle: /сковород/, 'mémoire': /памят/, physique: /физик/, 'crêpe': /блин/, pendule: /час/, critique: /критика|рецензи/, vase: /ил$|тина/, page: /страниц/, vapeur: /пар$/, aide: /помощь$/, garde: /охран|стража/, finale: /./ };
const RU_NOUN_O = /(?:ство|[нлр]цо|льце|(?:^|[^а-я])(?:окно|место|дело|слово|письмо|лицо|тело|озеро|дерево|яйцо|молоко|масло|мясо|вино|пиво|небо|зеркало|кресло|колесо|право|лето|утро|число|стекло|железо|золото|серебро|перо|ведро|мыло|крыло|метро|пальто|кино|радио|яблоко|облако|болото|зерно|дно|горло|плечо|колено|ухо|чудо|добро|зло|село|одеяло|покрывало|начало|правило|блюдо|платье|фото|видео|пианино|какао))$/;
// Похоже ли русское слово на существительное: у chaud, bien или manger артикля быть не должно
function ruIsNoun(ru) {
  const list = ruWords(ru.replace(/\([^)]*\)/g, ' ').split(/[,;/]/)[0]);
  if (!list.length || list.length > 3) return false;
  const verb = w => /(?:ться|тись|чься|ти)$/.test(w) || (/(?:ть|чь)$/.test(w) && !RU_NOUNS.test(w));
  if (list.some(verb)) return false;
  const adjective = w => /(?:ый|ий|ой|ая|яя|ое|ее|ые|ие|ого|его|ую)$/.test(w) && !/(?:ние|тие|вие|рие|лие|сие|дие|рий|гий|герой|бой|покой|рой|слой|строй|рабочий|животное|будущее|прошлое|мороженое|насекомое|ванная|гостиная|столовая|запятая|взрослый|больной|учёный|ученый)$/.test(w);
  const w = list.find(x => !adjective(x));
  return !!w && (!/о$/.test(w) || RU_NOUN_O.test(w)) && !/^(?:я|ты|он|она|мы|вы|они|да|нет|все|всегда|никогда|завтра|вчера|сегодня|сейчас|теперь|уже|еще|очень|здесь|там|тут|где|куда|когда|как|раньше|позже|лучше|хуже|больше|меньше|вниз|вверх|назад|вперед|дома|домой|внутри|снаружи|вместе|потом|перед|после|против|через|между|если|или|но|потому|один|два|три|пять|десять)$/.test(w);
}
// Ставит le, la, l' или les перед отдельным существительным. Неопределённый артикль заменяет определённым.
function withArticle(text, ru = '') {
  const m = /^(?:(le|la|les|un|une) |(l)')?([^ ']+)((?: (?:de|du|des|d'|à|au|aux|en) ?[^ ].*)?)$/i.exec(text);
  if (!m) return text;
  const noun = m[3], low = noun.toLowerCase(), code = frCode(low) || '', kind = (/[mfxp]$/i.exec(code) || [''])[0], had = (m[1] || m[2] || '').toLowerCase();
  if (!kind || /[.!?]$/.test(text) || (!had && /^(?:bonjour|bonsoir|merci|salut|pardon|bravo|adieu|attention|noël|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent|mille|zéro)$/.test(low))) return text;
  if (!had && kind !== kind.toLowerCase() && !ruIsNoun(ru)) return text;
  if (!had && ru && !ruIsNoun(ru) && !/[a-z]/i.test(ru) && /(?:ть|ться|чь|ти)$/.test(ruWords(ru)[0] || '')) return text;
  const k = kind.toLowerCase();
  if (k === 'p' || (had === 'les' && k !== 'p')) return `les ${noun}${m[4]}`;
  const vowel = (/^[aeiouyàâéèêëîïôœ]/.test(low) && !/^(?:oui|onz|yaourt|yacht|yoga|ouistiti)/.test(low)) || (low[0] === 'h' && !HARD_H.test(low));
  if (vowel) return `l'${noun}${m[4]}`;
  const both = TWO_GENDERS[low];
  const fem = k === 'f' || (k === 'x' && (both && ru ? both.test(norm(ru)) : had === 'la' || had === 'une'));
  return `${fem ? 'la' : 'le'} ${noun}${m[4]}`;
}
// Род слова, если его не видно из-за l'
function hiddenGender(fr) {
  const k = /^l'/i.test(norm(fr)) ? (/[mfx]$/i.exec(frCode(noArticle(fr)) || '') || [''])[0].toLowerCase() : '';
  return { m: 'мужской род, un', f: 'женский род, une' }[k] || '';
}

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
// Слов, которых нет в файле, но которые пишутся верно: слитные предлоги, числа и редкие формы глаголов
const EXTRA = new Set('au aux du des parce huit huitième jusque lorsque puisque quelqu presque ok allô euh zut youpi bof adn france paris europe londres amérique angleterre italie espagne allemagne russie moscou belgique suisse canada japon chine portugal lyon marseille'.split(' '));
function verbForm(w) {
  const future = /^(.+r)(?:ai|as|a|ons|ez|ont|ais|ait|ions|iez|aient)$/.exec(w);
  if (future && (lexFr.has(future[1]) || lexFr.has(future[1] + 'e'))) return true;
  const er = /^(.{2,}?)(?:e|es|ent|ons|ez|ais|ait|ions|iez|aient|ai|as|a|âmes|èrent|ant|ée?s?)$/.exec(w);
  if (er) for (let n = er[1].length; n < w.length; n++) {
    const base = w.slice(0, n), end = w.slice(n);
    if (/^(?:e|es|ent|ons|ez|ais|ait|ions|iez|aient|ai|as|a|âmes|èrent|ant|ée?s?)$/.test(end) && lexFr.has(base + 'er') && !/[gc]$/.test(base)) return true;
  }
  return false;
}
const knownPart = w => !!frCode(w) || lexFr.has(w) || EXTRA.has(w);
const knownWord = w => knownPart(w) || /^\d+$/.test(w) || (w.includes('-') && w.split('-').every(x => !x || knownPart(x))) || verbForm(w);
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
function fixFrench(src, ru = '') {
  prepareSpelling();
  let text = src.replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim(), unknown = false, more = [];
  const single = !/[ ']/.test(noArticle(text));
  if (tokens(text).length <= 3 && !/[.!?]$/.test(text) && !SUBJECT.test(norm(text))) text = text[0].toLowerCase() + text.slice(1);
  if (!text || !byFold) return { text, changed: false, unknown: false, more };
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
  text = withArticle(text, ru);
  more = more.map(x => withArticle(x, ru));
  return { text, changed: norm(text) !== norm(src), unknown, more };
}

// То же для слова внутри текста: без артикля
function fixWords(w) {
  prepareSpelling();
  let unknown = false;
  const text = !byFold ? w : w.replace(new RegExp(`[${FR_CHARS}]+(?:-[${FR_CHARS}]+)*`, 'gi'), x => {
    const low = x.toLowerCase();
    if (low.length < 3 || knownWord(low) || /^(?:qu|jusqu|lorsqu|puisqu|quelqu|aujourd|hui|presqu)$/.test(low)) return x;
    const best = JOINED[fold(low)] || spellings(low, false)[0];
    if (!best) { unknown = true; return x; }
    return best;
  });
  return { text, unknown };
}
// Какой из переводов ближе к переводу учителя. null, если ни один не похож.
function matchHint(list, hint) {
  const base = s => norm(s).split(/[^а-я]+/).filter(w => w.length > 2).map(w => w.slice(0, Math.max(3, w.length - 2)));
  const want = base(hint);
  return want.length ? list.find(v => base(v).some(a => want.some(b => a.startsWith(b) || b.startsWith(a)))) || null : null;
}
