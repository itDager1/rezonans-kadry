// Проверяем результат готовых клиентских скриптов, не читаем ответы из модели.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const read = file => fs.readFileSync(path.resolve(__dirname, file), 'utf8');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const original = read('test-model.cjs');
const input = read('heldout-v2.json');
// Хеши с унифицированными переводами строк позволяют переносить файлы на Linux.
const stable = text => sha(text.replace(/\r\n/g, '\n'));
assert.equal(stable(original), '4554c341a3451fbbb0aa271c2d4bcec32bbd10fb2d0c490f84964a86a70e02b1', 'Изменился исходный набор и проверка первой версии');
assert.equal(stable(input), '561a9e0691d3d8eb94a4a0eab49e83653fb2ff93ef094f48b8fac88a8a7b363c', 'Изменился второй набор');
const start = original.indexOf('const single ='), end = original.indexOf('const normalize =');
assert(start >= 0 && end > start);
const {single, mixed, demo} = vm.runInNewContext(original.slice(start, end)+'\n({single, mixed, demo})');
const normalize = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[^а-яa-z0-9]/g, '');
const training = Object.values(require('./train-data.cjs')).flatMap(s => s.trim().split(/\r?\n/));
assert.equal(training.length, 525);
const used = new Set(training.map(normalize));
assert.equal(used.size, training.length, 'Повтор в данных обучения');
const held = JSON.parse(input);
const labels = ['hire', 'docs', 'adapt', 'team'];
for (const q of [...Object.values(single).flat(), ...mixed.map(row=>row[2]), ...demo.map(row=>row[1]), ...Object.values(held).flat()]) {
  const key = normalize(q);
  assert(key && !used.has(key), 'Обнаружено совпадение в данных: '+q);
  used.add(key);
}
assert.equal(single.other.length, 20);
assert.equal(mixed.length, 12);
const compare = Boolean(process.argv[2]);
const site = compare ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../site');
const window = {};
for (const filename of ['model.js','neural.js']) vm.runInNewContext(read(path.join(site,filename)), {window});
const predict = window.neuralMatch;
function summary(dataset) {
  let top=0, only=0, abstained=0, wrong=0;
  const byClass = {};
  for (const label of labels) {
    const queries = dataset[label];
    assert.equal(queries.length,20);
    let ok=0;
    for (const q of queries) {
      const row=predict(q);
      if (row?.id===label) { ok++; top++; if (!row.alternate) only++; }
      else if (!row) abstained++;
      else wrong++;
    }
    byClass[label]=ok;
  }
  return {top,only,abstained,wrong,byClass};
}
const known=summary(single);
const reject=single.other.filter(q=>!predict(q)).length;
const both=mixed.filter(([a,b,q])=>{
  const result=predict(q);
  return [a,b].every(t=>[result?.id,result?.alternate].includes(t));
}).length;
console.log('Исходные 80',known,'Ручной выбор',reject,'Обе темы',both);
console.log('Вторая выборка из 80',summary(held));
if (!compare) {
  assert.equal(known.top,80);
  assert.equal(known.only,80);
  assert.equal(reject,20);
  assert.equal(both,12);
}
