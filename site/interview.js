// Независимый от серверной Qwen режим для статической витрины.
(() => {
  'use strict';
  const questions={
    hire:['На каком этапе вы теряете больше всего кандидатов?','Какие навыки обязательны до первой смены?','К какой дате вы хотите закрыть позицию?'],
    docs:['Что уже оформили и кто хранит эти документы?','Какие подразделения затрагивает изменение?','К какому сроку требуется закончить оформление?'],
    adapt:['Какие задачи вы даёте новичкам в первые смены?','Как вы проверяете, что новичок готов работать самостоятельно?','Кто сейчас помогает новичкам в первую смену?'],
    team:['Как сейчас распределяются роли в этой ситуации?','По каким признакам вы поймёте, что ситуация улучшилась?','О чём вам уже удалось договориться с сотрудниками?'],
    general:['Что сейчас происходит в компании?','Какого результата вы ждёте от консультации?','Что вы уже пробовали?']
  };
  window.draftInterview = (description, service, extra) => {
    const text=String(description||'').slice(0,1000);
    const prediction=window.neuralMatch ? (window.routeService||window.neuralMatch)(text) : null;
    const valid=id=>Object.hasOwn(questions,id)&&id!=='general';
    // Не меняем явный выбор клиента. Для общей заявки предлагаем тему по описанию.
    const topic=valid(service)?service:valid(prediction?.id)?prediction.id:'general';
    const follow=(id)=>valid(id)?window.consultAnswer?.(text,id)?.ask:null;
    const second=[extra,prediction?.id,prediction?.alternate].find(id=>valid(id)&&id!==topic);
    if(valid(extra)&&extra!==topic){
      const pick=id=>[follow(id),...questions[id]].find(q=>q&&!text.includes(q))||questions[id][0];
      const first=pick(topic), next=pick(extra);
      return {topic,questions:[first,next===first?questions[extra].find(q=>q!==first):next],offline:true};
    }
    const candidates=[follow(topic),follow(second),...questions[topic],...questions.general];
    const chosen=[];
    const words=s=>new Set(s.toLowerCase().replace(/ё/g,'е').match(/[а-яa-z]{4,}/g)?.map(w=>w.slice(0,5))||[]);
    for (const q of candidates) {
      if(!q||chosen.includes(q)||text.includes(q)) continue;
      const keys=words(q);
      if(chosen.some(x=>{
        const other=words(x);
        const common=[...keys].filter(w=>other.has(w)).length;
        return common>=2 && common>=Math.min(keys.size,other.size)*.56;
      }))continue;
      chosen.push(q);
      if(chosen.length===2)break;
    }
    if(chosen.length<2)for(const q of questions.general)if(chosen.length<2&&!chosen.includes(q))chosen.push(q);
    return {topic,questions:chosen,offline:true};
  };
})();
