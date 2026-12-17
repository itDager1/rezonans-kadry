// Слой после классификации. Правила уточняют роль участника и сохраняют обе независимые задачи.
(()=>{
  const roles=/^(?:ассистент|бухгалтер|помощник|водител|кладовщик|повар|управляющ|врач|инженер|пекар|барист|продавц|продаве|курьер|администратор|менеджер|слесар|электрик|мастер|сварщик|оператор|охранник|официант|уборщик|программист|кассир|механик|аналитик|маркетолог|дизайнер|сборщик|технолог|грузчик|закупщик|директор|сотрудник|специалист)/iu;
  function one(text,kind){
    const base=window.neuralMatch(text,kind);
    if(base?.alternate)return base;
    const raw=String(text).match(/[а-яёa-z]+/giu)||[];
    const words=raw.map(x=>x.toLowerCase().replace(/ё/g,'е'));
    const str=words.join(' ');
    const entry=words.findIndex(w=>/^(нович|новеньк|стажер|новый$|новая$|новому$|нового$|первую$)/.test(w));
    const kit=words.findIndex(w=>/^(памятк|вводн|знакомств|освоит|осваив|доступ|онбординг|стартов|наставни)/.test(w));
    if(entry>=0&&kit>=0&&(!base||base.id==='hire')&&!/ваканси|отклик|подбор|нанять|найм|трудов|ищем|кандидат/.test(str)){
      return {id:'adapt',alternate:null,terms:[raw[entry],raw[kit]],rule:'Ввод в должность'};
    }
    const verb=words.findIndex(w=>/^(ищу|ищем|нанять|найти|требуются|требуется|подберите|подобрать|нанимаем|набрать|найдите)$/.test(w));
    const role=words.findIndex((w,i)=>i>verb&&i<=verb+4&&roles.test(w));
    if(!base&&verb>=0&&role>=0&&!/работ[уы]|ваканси|резюме|устроит|подработ|стажиров|ищу место|ищу должность|ищу позицию|ищу пост|себя|соискател|телефон|адрес|контакт|не ищ|где жив|потерял|пропал/.test(str)
       &&(!/^(ищу|найти)$/.test(words[verb])||/на смен|на выходн|на полдня|в штат|с опытом|в команд|к нам|нам бы|на полный|на неполн|для (?:фирм|компани|магазин|кафе)/.test(str))){
      return {id:'hire',alternate:null,terms:[raw[verb],raw[role]],rule:'Поиск сотрудника'};
    }
    return base;
  }
  window.routeService=(text,onClarify)=>{
    const main=one(text,onClarify);
    if(main?.alternate)return main;
    const parts=String(text).slice(0,1000).split(/(?:\s+|,\s*)(?:и отдельно|плюс ещё|плюс еще|а также нужно|вторая задача)\s+/iu);
    if(parts.length<2||parts.length>5)return main;
    const topics=new Map();
    for(const part of parts){
      if(part.trim().length<8)continue;
      const r=one(part);
      if(r&&!r.alternate&&r.terms.length)topics.set(r.id,r);
    }
    if(topics.size!==2||main&&!topics.has(main.id))return main;
    const selected=main||topics.values().next().value;
    return {...selected,alternate:[...topics.keys()].find(id=>id!==selected.id),rule:'Две части обращения'};
  };
})();
