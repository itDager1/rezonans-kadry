// Интеграция с реальной локальной моделью, без сторонних сервисов.
import {planFor} from '../brief.mjs';
import assert from 'node:assert/strict';
const tests=[
 ['adapt','Новички уходят в первую неделю'],
 ['hire','Открываем кофейню. Нужно найти двух бариста к июню'],
 ['docs','Как оформить отпуск сотрудника?'],
 ['team','В отделе непонятно, кто за что отвечает'],
 ['general','Нужна консультация']
];
for(const [service,task] of tests){
 const result=await planFor({service,task});
 assert.equal(result.model,'qwen2.5:1.5b');
 assert.equal(new Set(result.questions).size,2);
 console.log(task,JSON.stringify(result));
}
