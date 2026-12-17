'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const root = '../';
const source = fs.readFileSync(require.resolve(root+'site/consult.js'),'utf8');
const ctx = {window:{}};
vm.runInNewContext(source,ctx);
const ask = ctx.window.consultAnswer;
assert.deepEqual(Object.keys(ctx.window),['consultAnswer']);
const data=require(root+'tools/train-data.cjs'),extra=require(root+'tools/extra-train-v3.json'),more=require(root+'tools/contexts.cjs');
for (const name of ['model','neural','interview']) {
  vm.runInNewContext(fs.readFileSync(require.resolve(root+'site/'+name+'.js'),'utf8'),ctx);
}
function plan(text,id) {
  const draft=ctx.window.draftInterview(text,id);
  if(id && id!=='general') assert.equal(draft.topic,id);
  assert.equal(draft.offline,true);
  assert.equal(draft.questions.length,2);
  assert.equal(new Set(draft.questions).size,2);
  for(const q of draft.questions) assert.match(q,/^[^?<>]+\?$/u);
}
for (const text of ['Помогите разобраться', 'У вас есть вакансии?', '','<script>','x'.repeat(1000)]) plan(text,'general');
let total=0,lo=Infinity,hi=0,qhi=0,count=0;
const all = vm.runInNewContext(source.replace('window.consultAnswer =','window.replies = replies; window.consultAnswer =')+'\nwindow.replies',{window:{}});
const seen = new Set();
function check(reply) {
  const {answer,ask,topic} = reply;
  assert.deepEqual(Object.keys(reply).sort(),['answer','ask','topic']);
  assert.match(topic,/^[a-z]{2,12}$/);
  assert.ok(answer.length>=100 && answer.length<=245,topic+' '+answer.length);
  assert.ok((answer.match(/[.]/g)||[]).length<=3 && answer.endsWith('.'));
  assert.match(ask,/^[^?]+\?$/);
  assert.ok(!/[;:<>]/.test(answer+ask));
  lo=Math.min(lo,answer.length);hi=Math.max(hi,answer.length);qhi=Math.max(qhi,ask.length);
}
for(const id of ['hire','docs','adapt','team']) {
  const inputs=[...data[id].trim().split(/\r?\n/),...extra[id],...more[id]];
  const byTopic={};
  for (const [,topic,answer,q] of all[id]) {
    check({answer,ask:q,topic});count++;
    assert.ok(!seen.has(answer));seen.add(answer);
    assert.ok(!(topic in byTopic)); byTopic[topic]=[];
  }
  for(const s of inputs) {
    const reply=ask(s,id); total++; check(reply); plan(s,id);
    byTopic[reply.topic].push(s);
  }
  console.log(id,all[id].length,inputs.length,Object.entries(byTopic).map(([k,arr])=>k+'='+arr.length).join(' '));
  if(process.argv.slice(2).includes(id)) for(const [k,arr] of Object.entries(byTopic)) console.log(k,arr.join(' / '));
}
for (const id of ['hire','docs','adapt','team']) {
  for(const [topic,input] of [['price','Как узнать цену?'],['price','Сколько стоит консультация?'],['date','На какую дату можно записаться на консультацию?'],['scope','Что входит в услугу?'],['scope','Что я получу?']]) assert.equal(ask(input,id).topic,topic);
  for(const s of ['<script>alert("123")</script>','Тестовый клиент 70000000000','',null,undefined]) check(ask(s,id));
}
for (const id of ['unknown','__proto__','constructor',null,undefined]) assert.equal(ask('Проверка',id).topic,'clarify');
const first=ask('Новички уходят в первую неделю. С чего начать?','adapt');
assert.equal(first.topic,'early');assert.equal(first.ask,'Кто сейчас помогает новичкам в первую смену?');
const cases = {
  hire:{salary:'Какую зарплату указывать в вакансии?',few:'Почему к нам так мало откликов?',screen:'Как оценить отклики на вакансию?',interview:'Что спросить на собеседовании?',test:'Как оценить навыки кандидата?',noshow:'Кандидаты не доходят до встречи',compare:'Есть два финалиста, кого выбрать?',offer:'Отказываются от оффера'},
  docs:{exit:'В какие сроки выдают книжку и окончательный расчет?',sick:'Открыли больничный в отпуске',hours:'Как вести табель?',entry:'Приняли первого работника',leave:'Можно ли изменить дату отпуска?',audit:'Кадровый аудит',contract:'Как подготовить допсоглашение?'},
  adapt:{early:'Почему новички уходят уже на второй день?',remote:'Вводим сотрудника на удалёнке',mentor:'Как подготовить наставника?',day:'Что показать в первый рабочий день?',plan:'Как составить план на испытательный срок?',progress:'Как оценить результаты испытательного срока?',review:'Что обсудить на встрече по итогам первой недели?'},
  team:{conflict:'Коллектив часто спорит',feedback:'Как дать обратную связь сотрудникам?',salary:'У меня сотрудники просят повысить зарплату',retain:'Как сохранить сильных специалистов без повышения зарплаты?',fatigue:'Команда выгорела',roles:'Сотрудники не знают, кто за что отвечает',delegate:'Как делегировать задачи?',load:'Как распределять нагрузку?'}
};
let focus=0;
for(const [id,rows] of Object.entries(cases)) for(const [key,input] of Object.entries(rows)){
  assert.equal(ask(input,id).topic,key,input);focus++;
}
assert.equal(count,80);
assert.equal(total,660);
assert.equal(focus,30);
console.log({focus});
console.log({bytes:Buffer.byteLength(source),gzip:zlib.gzipSync(source).length,total,count,lo,hi,qhi},first);
