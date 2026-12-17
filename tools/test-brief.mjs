// Проверяем границы интеграции с Ollama без модели и сетевых запросов.
import assert from 'node:assert/strict';
import test from 'node:test';
import {planFor} from '../brief.mjs';

test('План разговора — данные запроса и проверка ответа',async t=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original});
  let sent, answer, model='qwen2.5:1.5b';
  globalThis.fetch=async (url,options)=>{
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/api\/chat$/);
    sent=JSON.parse(options.body);
    return {ok:true,json:async()=>({model,message:{content:JSON.stringify(answer)}})};
  };
  const entry={
    name:'Тестовый клиент',contact:'demo@example.org',channel:'email',
    service:'adapt',task:'Новички уходят. test@example.org @demo_user +7 (000) 000-00-00'
  };
  answer={topic:'adapt',first:1,second:1};
  const result=await planFor(entry);
  assert.equal(sent.model,'qwen2.5:1.5b');
  assert.deepEqual(JSON.parse(sent.messages.at(-1).content),{
    theme:'adapt',description:'Новички уходят. [контакт] [контакт] [контакт]'
  });
  assert.equal(result.questions.length,2);
  assert.equal(new Set(result.questions).size,2);
  assert.match(result.questions[0],/первые смены/);
  model='other';
  await assert.rejects(planFor(entry),/wrong-model/);
  model='qwen2.5:1.5b';
  for(const change of [{topic:'unknown'},{first:0},{second:7},{first:'1'}]){
    answer={topic:'adapt',first:1,second:2,...change};
    await assert.rejects(planFor(entry),/invalid-plan/);
  }
});

