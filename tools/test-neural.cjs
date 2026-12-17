// Сопоставление трёх вариантов по одинаковым зафиксированным данным.
'use strict';
const vm = require('node:vm');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = f => fs.readFileSync(path.resolve(__dirname, f), 'utf8');
const ref = read('test-model.cjs');
const start = ref.indexOf('const single =');
const end = ref.indexOf('const normalize =');
assert(start >= 0 && end > start, 'Проверьте формат исходных тестов в test-model.cjs');
const {single, mixed, demo} = vm.runInNewContext(ref.slice(start, end) + '\n({single, mixed, demo})');
const linear = read('../site/model.js'), neural = read('../site/neural.js');
assert(Buffer.byteLength(neural) < 1000000);
const window = {};
vm.runInNewContext(linear + '\n' + neural, {window});
const alone = {};
vm.runInNewContext(neural, {window: alone});
const original = window.matchService, model = window.neuralMatch;
// Сопоставление с такой же нормализацией, но без решения нейросети.
const preprocessing = {};
vm.runInNewContext(neural, {window: preprocessing});
function normalizedLinear(q) {
  let base;
  preprocessing.matchService = normalized => {
    base = original(normalized);
    return base;
  };
  preprocessing.neuralMatch(q);
  return base;
}
const labels = ['hire', 'docs', 'adapt', 'team'];

// Имитируем ровно одну соседнюю перестановку внутри каждого длинного слова.
// Никакой разметки, подбора выгодного слова или обращения к словарю модели.
function scramble(s) {
  return s.replace(/[а-яёa-z]{6,}/gi, word => {
    let i = Math.floor(word.length / 2) - 1;
    while (i > 0 && word[i] === word[i + 1]) i--;
    return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
  });
}
function match(fn, q) {
  const res = fn(q);
  if (!res?.id) return [];
  assert(labels.includes(res.id) && (res.alternate === null || (labels.includes(res.alternate) && res.alternate !== res.id)));
  assert(Array.isArray(res.terms) && res.terms.length > 0 && res.terms.length <= 4);
  assert(res.terms.every(t => q.match(/[а-яёa-z]+/gi).includes(t)), 'В объяснении недопустима подмена слов');
  return [res.id, res.alternate].filter(Boolean);
}
const clean = labels.flatMap(label => single[label].map(s => [label, s]));
const noisy = clean.map(([label, s]) => [label, scramble(s)]).filter(([, s], i) => s !== clean[i][1]);
const count = (rows, cond) => rows.filter(cond).length + '/' + rows.length;
function measure(fn) {
  return {
    top: count(clean, ([label, s]) => match(fn, s)[0] === label),
    exact: count(clean, ([label, s]) => match(fn, s).join() === label),
    reject: count(single.other, s => !match(fn, s).length),
    both: count(mixed, ([a, b, s]) => [a, b].every(t => match(fn, s).includes(t))),
    typos: count(noisy, ([label, s]) => match(fn, s)[0] === label),
    demo: count(demo, ([label, s]) => match(fn, s).join() === label)
  };
}
const checkNormalized = rows => count(rows, ([label, s]) => normalizedLinear(s)?.id === label);
console.log('Линейная после той же обработки текста. Исходные', checkNormalized(clean), 'с перестановками', checkNormalized(noisy));
console.table({linear: measure(original), mlp: measure(alone.neuralMatch), ensemble: measure(model)});
console.log('Ошибки первого выбора в ансамбле');
for (const [label, q] of clean) {
  const ids = match(model, q);
  if (ids[0] !== label) console.log(label, '->', ids.join(', ') || 'ручной выбор', q);
}
for (const q of single.other) if (model(q)) console.log('Лишняя рекомендация', model(q).id, q);
for (const [label, q] of demo) assert.deepEqual(match(model, q), [label]);
for (const q of ['', null, undefined, '123???', '🌄', 'constructor', '   ', 'Вопрос по персоналу']) assert.equal(model(q), null);
assert.equal(model('Как офрмить оптуск')?.id, 'docs');
assert.equal(model('Адаптаиця новых сотрудинков')?.id, 'adapt');
assert.equal(model('Как рапсределить отвественность')?.id, 'team');
assert.equal(model('Поиск персоанла')?.id, 'hire');
console.log('Размер', Buffer.byteLength(neural), 'байт');
