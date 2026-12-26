# Мой французский

Личное веб-приложение для iPhone: переводчик французского и русского, карточки по темам, тесты, предложения из сохранённых слов.

Это обычная страница без сборки: `index.html`, `app.js` (экраны), `logic.js` (перевод, темы, поиск предложений), `topics.js` (встроенные темы и слова), `style.css` (цвета вверху файла), `sw.js` (работа без интернета). Слова хранятся только в телефоне.

## Словари

`words-fr.txt` и `words-ru.txt` собраны из открытых данных и содержат слово, ближайшие темы и род:
- темы: [ConceptNet Numberbatch 19.08](https://github.com/commonsense/conceptnet-numberbatch), CC BY-SA 4.0;
- французские формы и род: [Lefff 3.4](https://www.npmjs.com/package/node-lefff), LGPLLR;
- частота слов: [FrequencyWords](https://github.com/hermitdave/FrequencyWords), CC BY-SA 4.0.

Сами файлы распространяются на условиях CC BY-SA 4.0, сведения из Lefff — на условиях LGPLLR.
