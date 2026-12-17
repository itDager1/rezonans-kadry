'use strict';
const fs = require('node:fs');
const path = require('node:path');
const corpus = require('./train-data.cjs');
const labels = ['hire', 'docs', 'adapt', 'team', 'other'];

// Признаки и функция вывода переносятся в браузер без дублирования кода.
function features(text) {
  const words = String(text || '').slice(0, 4000).match(/[а-яёa-z]+/gi) || [];
  const tokens = [];
  for (const raw of words) {
    let s = raw.toLowerCase().replace(/ё/g, 'е');
    if (s.length < 3 || /^(как|что|или|уже|мне|нас|для|почему|хочу|хотим|надо|есть|вам|меня|это|все|без|нужн.{0,3}|нужен|при|после|можно|очень|кто|чем|свой|свои|мой|моя|про|так|вопрос|еще|быть|только|чтобы|нам|каки.{0,2}|когда|где|наш.{0,3}|правильно|помогите|помощь|здравствуйте|консультаци.*|его|него|два|двух|три|трех|между|перед|через|если|много|необходимо|добрый)$/.test(s)) continue;
    // Упрощённое выделение основы. Оставляем хотя бы четыре буквы.
    s = s.replace(/^новичок$/, 'новичк').replace(/^текуч[ек].*/, 'текуч');
    const root = s.replace(/(иями|ами|ями|ыми|ими|ого|его|ому|ему|ая|яя|ое|ее|ие|ые|ый|ий|ой|ам|ях|ах|ям|ом|ем|ов|ев|ую|ым|им|ых|их|ей|а|я|о|е|и|ы|у|ю|ь)$/, '');
    if (root.length >= 4) s = root;
    tokens.push({key: s.slice(0, 6), raw});
  }
  const map = new Map();
  for (let i = 0; i < tokens.length; i++) {
    const {key, raw} = tokens[i];
    if (!map.has(key)) map.set(key, [raw]);
    if (i) {
      const prev = tokens[i - 1];
      map.set(prev.key + ' ' + key, [prev.raw, raw]);
    }
  }
  return map;
}

function install(weights, labels) {
  window.matchService = function matchService(text, source = text, normalize = s => s) {
    const scores = labels.map(() => 0);
    const support = labels.map(() => new Map());
    for (const [key, words] of features(text)) {
      if (!Object.hasOwn(weights, key)) continue;
      const [i, weight] = weights[key];
      scores[i] += weight;
      for (const word of words) support[i].set(word, Math.max(support[i].get(word) || 0, weight));
    }
    const [a, b] = [0, 1, 2, 3].sort((x, y) => scores[y] - scores[x]);
    if (scores[a] < 120 || scores[4] >= scores[a] * 0.9) {
      return {id: null, alternate: null, terms: []};
    }
    // Слова в одной задаче могут относиться к разным областям. Проверяем, есть
    // ли два самостоятельных запроса. Уточнения и придаточные не отделяем.
    let second = false;
    if (source && scores[b] >= 135 && scores[b] >= scores[a] * 0.16) {
      const parts = String(source).slice(0, 4000).split(
        /[;.!?+\n]+|,(?!\s*(?:как|что|чтобы|где|пока|если|когда|потому|так как|хотя|кто|котор[а-яё]*)(?:\s|$))|\s+(?:и|или|плюс|затем|также|ещё|еще)\s+/iu
      );
      if (parts.length > 1) {
        const intents = new Set();
        for (const part of parts.slice(0, 24)) {
          // null останавливает повторное деление на части.
          if (part.trim()) intents.add(matchService(normalize(part), null).id);
        }
        second = intents.has(labels[a]) && intents.has(labels[b]);
      }
    }
    const terms = i => {
      const sorted = [...support[i]].sort((x, y) => y[1] - x[1]);
      return sorted.filter(([, w]) => w >= Math.min(135, sorted[0][1])).map(item => item[0]);
    };
    return {
      id: labels[a],
      alternate: second ? labels[b] : null,
      terms: second ? [...terms(a).slice(0, 2), ...terms(b).slice(0, 2)] : terms(a).slice(0, 4)
    };
  };
}

// Для каждого признака считаем число разных обращений с ним в каждом классе.
const df = new Map();
const seen = new Set();
for (const [i, label] of labels.entries()) {
  const documents = corpus[label].trim().split(/\r?\n/);
  if (documents.length !== 105) throw Error('Классы должны быть сбалансированы, проверьте ' + label);
  for (const doc of documents) {
    if (!doc.trim() || seen.has(doc)) throw Error('Пустой пример или повтор ' + doc);
    seen.add(doc);
    for (const key of features(doc).keys()) {
      if (!df.has(key)) df.set(key, labels.map(() => 0));
      df.get(key)[i]++;
    }
  }
}

// Разреженная линейная модель. Сравниваем частоту признака в ведущем
// классе со средней частотой в остальных классах, сглаживание 0,5.
const weights = Object.create(null);
for (const [key, counts] of df) {
  // Общих слов по отдельности недостаточно. Сохраняем их в словосочетаниях.
  if (/^(месяц|найт|нов(?!ич|ен).{0,3}|подход|закрыт|долг|перв|постоя|команд|кадров|компан|привес|порядо|вест|личн|восста|ошибк|быстр|план|срок|резуль|коллек|отдел|встреч|недел|задач|процес|проект|улучши|выстро|пробле|связ|введен|работн|сотруд|руково|получа|втор|друг|офис|график|времен|полном|правил|откры.{0,1})$/.test(key)) continue;
  const top = Math.max(...counts);
  if (counts.filter(n => n === top).length !== 1) continue;
  const rest = counts.reduce((x, y) => x + y) - top;
  const logRatio = Math.log((top + .5) / (rest / 4 + .5));
  const weight = Math.round(100 * logRatio * (key.includes(' ') ? 1.3 : 1));
  if (weight >= 85) weights[key] = [counts.indexOf(top), weight];
}
const result = [
  '// Обучено tools/train-model.cjs. Изменяйте данные и шаблон в tools/.',
  '(() => {', "'use strict';", String(features), String(install),
  'install(' + JSON.stringify(weights) + ', ' + JSON.stringify(labels) + ');',
  '})();', ''
].join('\n').replace(/\r\n/g, '\n');
fs.writeFileSync(path.join(__dirname, '../site/model.js'), result);
console.log(seen.size, 'примеров,', Object.keys(weights).length, 'признаков,', Buffer.byteLength(result), 'байт');

