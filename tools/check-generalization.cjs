'use strict';
// Подключаем готовые скрипты как в браузере. Эталоны доступны лишь тесту.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const read = f => fs.readFileSync(path.resolve(__dirname,f),'utf8');
const sha = text => crypto.createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex');
const fixed = {
  'heldout-v5.json':'b94eacf09e4faad52d88398e87fc5565375b22e483a7433caf40522bb24c3415',
  'train-data.cjs':'8fe539d496de04996e4efe6b4a142d143f9f6ad264f1a4b14cff8b6f910d2014',
  'more-intents.cjs':'2f0d24893a6e167b5f3e59e9c42f541c7ad01c12c9e23a8ddf3ba7639565a48e',
  'test-model.cjs':'4554c341a3451fbbb0aa271c2d4bcec32bbd10fb2d0c490f84964a86a70e02b1',
  'heldout-v2.json':'561a9e0691d3d8eb94a4a0eab49e83653fb2ff93ef094f48b8fac88a8a7b363c',
  'heldout-v3.json':'c5fcf174f8fa8011e88c43c917b5d23eb4947bec9e4c5269d01c1d91ec866b24',
  'heldout-v4.json':'861194a9f11cba97d18953469f4205b198e270ef3bdf04299a65cb8a5a75931c',
  'contexts.cjs':'02781f29a68836692668cb1fcec1f04e1cec1be711e93ea1359768990632f49c',
  'extra-train-v3.json':'3b9313b76b6f0e3e759cee298a0551add3d639e773e1952d5a56e6022fea557e',
  'other-labels.json':'b3def9c9dd3623bbb35cde52156532d95018f007dab0ef7b0a9b067d79f5001f'
};
for (const [file, hash] of Object.entries(fixed)) assert.equal(sha(read(file)),hash,file);
const labels = ['hire','docs','adapt','team'];
const types = require('./other-labels.json');
const seen = new Set();
function register(text) {
  const key = text.toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]/g,'');
  assert(key && !seen.has(key), 'Пустая фраза или дубликат: ' + text);
  seen.add(key);
}
let n = 0;
function training(dataset,size) {
  const rows = [];
  for (const id of [...labels,'other']) {
    const texts = Array.isArray(dataset[id]) ? dataset[id] : dataset[id].trim().split(/\r?\n/);
    assert.equal(texts.length,size);
    for (const q of texts) {
      register(q);
      rows.push({q,id,detail:id === 'other' ? types[n++] : id});
    }
  }
  return rows;
}
const old=training(require('./train-data.cjs'),105);
const extra=[...training(require('./extra-train-v3.json'),40), ...training(require('./contexts.cjs'),20)];
assert.equal(n,types.length);
const src = read('test-model.cjs');
const {single,mixed,demo} = vm.runInNewContext(src.slice(src.indexOf('const single ='),src.indexOf('const normalize ='))+'\n({single,mixed,demo})');
for (const q of [...single.other, ...mixed.map(x=>x[2]), ...demo.map(x=>x[1])]) register(q);
function questions(data,size=20) {
  return labels.flatMap(id=>{
    assert.equal(data[id].length,size);
    return data[id].map(q=>{register(q);return {q,id,detail:id}});
  });
}
const datasets = {
  'Учебные 525': old, 'Дополнительные 300': extra,
  'Набор 1': questions(single), 'Набор 2': questions(require('./heldout-v2.json')),
  'Набор 3': questions(require('./heldout-v3.json')),
  'Набор 4': questions(require('./heldout-v4.json')), 'Набор 5': questions(require('./heldout-v5.json'),10)
};
console.log('Уникальных фраз',seen.size);
if (process.argv[2]==='--page') {
  // При сборке берём те же тексты, которые выводятся в окне подбора.
  const app=read('../site/app.js');
  const getObject = (src,name) => {
    const start=src.indexOf('const '+name+'=');
    assert(start>=0);
    return vm.runInNewContext(src.slice(start,src.indexOf('};',start)+2)+'\n'+name);
  };
  const names=getObject(read('../site/common.js'),'labels');
  const answers=getObject(app,'clarifications');
  for(const [id,s] of Object.entries(getObject(app,'services'))) answers[id]=s.result;
  datasets['Две услуги']=mixed.map(([detail,second,q])=>({q,detail,second}));
  const payload=JSON.stringify({names,answers,datasets}).replace(/</g,'\\u003c');
  const page=read('validation.template.txt').replace('@@DATA@@',()=>payload);
  fs.writeFileSync(path.resolve(__dirname,'../check.html'),page);
  process.exit(0);
}
const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname,'../site');
const neural = read(path.join(dir,'neural.js'));
console.log('SHA-256 neural.js',sha(neural));
for (const both of [0,1,2]) {
  const window = {};
  if (both) vm.runInNewContext(read(path.join(dir,'model.js')), {window});
  vm.runInNewContext(neural, {window});
  if(both===2)vm.runInNewContext(read(path.join(dir,'route.js')),{window});
  const match=window.routeService||window.neuralMatch;
  const table = {};
  for (const [name,rows] of Object.entries(datasets)) {
    const stats = {total:rows.length, top:0, only:0, detailed:0, skip:0, wrong:0};
    for (const id of labels) stats[id]=0;
    for (const {q,id,detail} of rows) {
      let clarification;
      const r=match(q, value=>{clarification=value});
      const guess=r?.id || 'other';
      if (r?.id) assert(r.terms.length && r.terms.every(t=>q.includes(t)));
      if (guess===id) {
        stats.top++;
        if (labels.includes(id)) stats[id]++;
        if (!r?.alternate) {
          stats.only++;
          if (detail===(r?.id || clarification)) stats.detailed++;
        }
      } else {
        stats[guess==='other'?'skip':'wrong']++;
        if (process.env.SHOW_ERRORS) console.log(name,id,'→',guess,q);
      }
    }
    table[name]=stats;
  }
  console.log(['Только нейросеть','Две модели','Сайт с правилами'][both]);
  const pairs=mixed.filter(([a,b,q])=>{const r=match(q);return [a,b].every(t=>[r?.id,r?.alternate].includes(t))});
  console.log('Две услуги',pairs.length,'из',mixed.length);
  console.table(table);
  // Сводка для предыдущих версий не требует от них поддержки новых подкатегорий.
  if (!process.argv[2]) {
    assert.equal(table['Учебные 525'].detailed,525);
    assert.equal(table['Дополнительные 300'].detailed,300);
    for (const key of ['Набор 1','Набор 2','Набор 3']) assert.equal(table[key].only,80);
  }
}

