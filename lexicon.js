// Темы по смыслу. Файлы words-fr.txt и words-ru.txt подготовлены заранее, всё считается в телефоне.
// Строка: слово, три ближайшие темы (буквы), уверенность в каждой (цифры 0–9), род существительного
// (m, f, x — оба рода, p — множественное число). Прописная буква значит, что слово бывает и не существительным.
// В русском файле в конце номер группы близких слов, в words-near.txt для каждой группы её соседи по смыслу.
const LEX_TOPICS = ['food', 'home', 'people', 'feelings', 'mind', 'health', 'work', 'study', 'travel', 'city', 'clothes', 'nature', 'time', 'leisure', 'tech', 'society', 'talk', 'actions', 'change', 'qualities'];
const lexFr = new Map(), lexRu = new Map(); // порядок в lexFr: от частых слов к редким
let nearGroups = [];
const lexiconReady = Promise.all([['words-fr.txt', lexFr], ['words-ru.txt', lexRu], ['words-near.txt', null]].map(async ([file, map]) => {
  const r = await fetch(file);
  if (!r.ok) throw Error(file);
  if (!map) { nearGroups = (await r.text()).split('\n'); return; }
  for (const line of (await r.text()).split('\n')) {
    const i = line.indexOf(' ');
    const w = line.slice(0, i).replace(/ё/g, 'е');
    if (i > 0 && !map.has(w)) map.set(w, line.slice(i + 1));
  }
}));
lexiconReady.catch(() => {});
const frCode = w => lexFr.get(w) ?? lexFr.get(w.replace(/œ/g, 'oe')); // в словаре пишется oe

const SUBJECT = /^(?:(?:je|tu|il|elle|on|nous|vous|ils|elles|ça|ca|c'est|ce sont|est-ce|qu'est-ce) |j'|c'|ça$)/;
const SMALL = new Set('le la les un une des du de d l à au aux en et ou se s me m te t ne n pas y dans sur pour par avec sans être avoir faire в на с и к от до по из за для о об не быть у'.split(' '));

// Близки ли русские слова по смыслу: выгонять и прогнать, конец и концом
const ruGroup = w => lexRu.get(w)?.slice(6) || '';
function closeWords(a, b) {
  const x = ruGroup(a), y = ruGroup(b);
  return !!x && !!y && (x === y || (nearGroups[parseInt(x, 36)] || '').split(' ').includes(y) || (nearGroups[parseInt(y, 36)] || '').split(' ').includes(x));
}
const RU_WEIGHT = 2;
// Темы слов одной стороны: средняя уверенность по значимым словам
function topicWeights(text, code3) {
  const list = norm(text).split(/[^a-zà-ÿœæа-яё-]+/i).filter(Boolean), main = list.filter(w => !SMALL.has(w));
  const sum = {};
  let n = 0;
  for (const w of main.length ? main : list) {
    const code = /^([a-t]{3})(\d{3})/.exec(code3(w) || '');
    if (!code) continue;
    n++;
    for (let i = 0; i < 3; i++) { const id = LEX_TOPICS[code[1].charCodeAt(i) - 97]; sum[id] = (sum[id] || 0) + (+code[2][i] + 0.5) / 10; }
  }
  for (const id in sum) sum[id] /= n;
  return sum;
}

// Возвращает { id, sure, near }: лучшую тему, уверенность и ближайшие варианты. allowed — темы, которые сейчас есть.
function guessTopic(fr, ru, allowed) {
  const ok = id => allowed.includes(id), done = id => ({ id, sure: true, near: [id] });
  // Одно французское слово бывает и мясом, и плотью, поэтому тему определяет прежде всего перевод
  const known = byFr.get(noArticle(fr)) || [], same = norm(ru);
  const exact = known.find(e => norm(e.ru) === same) || (same ? known.find(e => sameMeaning(e.ru, ru)) || byRu.get(same)?.[0] : known[0]);
  if (exact && ok(exact.topic)) return done(exact.topic);
  const text = norm(fr);
  if (ok('phrases') && (SUBJECT.test(text) || /[?!]\s*$/.test(fr) || tokens(fr).length >= 5)) return done('phrases');
  const a = topicWeights(fr, frCode), b = topicWeights(ru, w => lexRu.get(w)), sum = {};
  for (const [m, k] of [[a, 1], [b, RU_WEIGHT]]) for (const id in m) if (ok(id)) sum[id] = (sum[id] || 0) + m[id] * k;
  const best = Object.entries(sum).sort((x, y) => y[1] - x[1]).slice(0, 3);
  if (!best.length) {
    const id = guessByList(fr, ru);
    return ok(id) ? { id, sure: false, near: [id] } : { id: '', sure: false, near: [] };
  }
  const total = Object.values(sum).reduce((x, y) => x + y, 0);
  return { id: best[0][0], sure: best[0][1] / total > 0.45 && best[0][1] > 1.3 * (best[1]?.[1] || 0), near: best.map(x => x[0]) };
}
