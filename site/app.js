'use strict';
// Подробности и образцы результата — редакторский каталог прототипа.
const services={
  hire:{
    art:'<circle cx="18" cy="14" r="8"/><path d="M3 42v-4c0-7 6-11 15-11h2"/><g class="accent"><circle cx="31.5" cy="30" r="9.5"/><path d="m38 37 7 7"/></g>',
    brief:'Определим, кого искать и как выбрать подходящего кандидата.',
    problem:'Вакансия открыта давно, а кандидаты не подходят или не доходят до встречи.',
    work:['Разбираем задачи сотрудника и условия работы.','Отделяем обязательные навыки от тех, которым можно научить.','Составляем вопросы и критерии для собеседования.'],
    result:'Профиль кандидата, текст вакансии и таблица для сравнения ответов.',
    ask:'Какую должность нужно закрыть и к какому сроку?'
  },
  docs:{
    art:'<path d="M32 10V5H6v32h6"/><path fill="white" d="M14 12h20l8 8v24H14Z"/><path d="M33 12v9h9"/><path class="accent" d="M21 28h14m-14 8h10"/>',
    brief:'Разберём, какие документы нужны и в каком порядке их оформить.',
    problem:'Принимаете первого сотрудника, планируете отпуск или хотите упорядочить кадровые документы.',
    work:['Определяем, какое событие нужно оформить.','Сверяем, что уже есть и чего не хватает.','Распределяем действия между руководителем и кадровиком.'],
    result:'Перечень документов и пошаговый список действий с ответственными.',
    ask:'Что нужно оформить и какие документы у вас уже есть?'
  },
  adapt:{
    art:'<circle cx="20" cy="14" r="9"/><path d="M4 42v-4c0-7 6-11 16-11h2"/><g class="accent"><circle cx="34" cy="34" r="11"/><path d="m29 34 3.5 3.5L40 30"/></g>',
    brief:'Составим план первых недель, чтобы новичок быстрее включился в работу.',
    problem:'Новые сотрудники часто уходят, а наставники каждый раз объясняют работу с нуля.',
    work:['Выясняем, с чем новички сталкиваются в первые дни.','Формулируем первые задачи и роль наставника.','Назначаем встречи для обратной связи и критерии прогресса.'],
    result:'План адаптации на первый месяц и памятка для наставника.',
    ask:'На какой должности работает новичок и что вызывает трудности?'
  },
  team:{
    art:'<circle class="accent" cx="24" cy="10" r="6"/><path d="M24 16v8M9 33v-9h30v9M24 24v9"/><circle cx="9" cy="39" r="5.5"/><circle cx="24" cy="39" r="5.5"/><circle cx="39" cy="39" r="5.5"/>',
    brief:'Поможем разделить обязанности и договориться о зонах ответственности.',
    problem:'Задачи теряются на стыке отделов или несколько человек делают одну и ту же работу.',
    work:['Разбираем типичную задачу от поручения до сдачи.','Определяем, кто выполняет, согласует и принимает результат.','Уточняем, когда и как передавать работу коллегам.'],
    result:'Карта ответственности и договорённости о передаче задач между сотрудниками.',
    ask:'Сколько человек в команде и какие задачи вызывают споры?'
  }
};
const art=id=>`<svg viewBox="0 0 48 48" class="art" fill="none" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${services[id].art}</svg>`;
const lead=$('#lead'),service=$('#service'),picker=$('#finder'),detail=$('#detail'),situation=$('#situation'),match=$('#match');
let source='direct',previous='',leadId,previousChannel='phone';
const contactDrafts={};
Object.entries(services).forEach(([id,s])=>{
  service.add(new Option(labels[id],id));
  $('#cards').insertAdjacentHTML('beforeend',`<button type="button" class="card" data-detail="${id}" aria-haspopup="dialog">
  <span class="card-top">${art(id)}<span class="mini-arrow">${icon('ne')}</span></span>
  <span class="title">${labels[id]}</span><span class="summary">${s.brief}</span></button>`);
});
const menu=$('.menu'),nav=$('#nav');
function setMenu(open){
  nav.classList.toggle('show',open);
  menu.setAttribute('aria-expanded',String(open));
  menu.innerHTML=icon(open?'x':'menu');
}
menu.onclick=()=>{
  const open=!nav.classList.contains('show');
  setMenu(open);
  if(open)nav.querySelector('a').focus({preventScroll:true});
};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&nav.classList.contains('show')){
    setMenu(false);
    menu.focus({preventScroll:true});
  }
});
document.addEventListener('click',e=>{
  if(!e.composedPath().includes(menu)&&nav.classList.contains('show'))setMenu(false);
});
$('header').addEventListener('focusout',e=>{
  if(e.relatedTarget&&!$('header').contains(e.relatedTarget)&&nav.classList.contains('show'))setMenu(false);
});
matchMedia('(max-width: 1000px)').addEventListener('change',()=>setMenu(false));

// Подсветка следует за разделом, в том числе при прокрутке без кликов.
const header=$('header');
const destinations=$$('#nav a').map(link=>({link,section:$(link.hash)}));
let activeLink;
function markSection(){
  const edge=header.getBoundingClientRect().bottom+Math.min(innerHeight*.25,180);
  const atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-2;
  const current=destinations.filter(({section})=>section.getBoundingClientRect().top<=edge).at(-1);
  const link=(atEnd?destinations.at(-1):current)?.link;
  if(link===activeLink)return;
  activeLink?.removeAttribute('aria-current');
  link?.setAttribute('aria-current','location');
  activeLink=link;
}
addEventListener('scroll',markSection,{passive:true});
addEventListener('resize',markSection);
addEventListener('load',markSection);
markSection();

// Одна форма для всех точек входа. Закрытие оставляет черновик во вкладке.
const requestDialog=$('#request');
function openRequest(){
  if(detail.open)detail.close();
  if(picker.open)picker.close();
  if(!requestDialog.open)requestDialog.showModal();
  requestDialog.scrollTop=0;
}
const secondary=$('#secondary');
function setSecondary(selected='',show=false){
  secondary.options.length=1;
  for(const key of Object.keys(services))if(key!==service.value)secondary.add(new Option(labels[key],key));
  if(!services[service.value])selected='';
  secondary.value=selected===service.value?'':selected;
  if(!secondary.value)secondary.value='';
  $('#extra-field').hidden=!(secondary.value||show);
  $('#add-topic').hidden=!services[service.value]||!$('#extra-field').hidden;
}
$('#add-topic').onclick=()=>{setSecondary('',true);secondary.focus()};
$('#sample').onclick=()=>{
  const name=$('#name'),contact=$('#contact');
  if(name.value||contact.value||(lead.elements.channel.value!=='email'&&contactDrafts.email)){
    $('#save-error').textContent='Очистите имя и контакт, включая поле электронной почты, чтобы использовать тестовые данные.';$('#save-error').scrollIntoView({block:'nearest'});return;
  }
  lead.elements.channel.value='email';channelChange();
  name.value='Анна';contact.value='anna@example.org';clearError(name);clearError(contact);$('#save-error').textContent='';
  $('#consent').focus();
};
function goToForm(id,text,via,channel,extra=''){
  $('#success').hidden=true;
  lead.hidden=false;
  requestDialog.setAttribute('aria-labelledby','request-title');
  if(id){
    service.value=id;setSecondary(extra);
    source=via;
    $('#task').placeholder=services[id]?.ask||'Опишите вашу задачу';
  }
  if(text){
    $('#task').value=text;
    clearError($('#task'));
  }
  if(channel&&channel!==lead.elements.channel.value){
    lead.elements.channel.value=channel;
    channelChange();
  }
  if(location.hash!=='#request')history.pushState({request:true},'','#request');
  openRequest();
  $('#request-title').focus({preventScroll:true});
}
$$('a[href="#request"]').forEach(link=>link.addEventListener('click',e=>{
  if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  goToForm(null,null,null,link.dataset.channel);
}));
// Кнопка браузера «Назад» закрывает форму, «Вперёд» открывает её снова.
function syncRequest(){
  if(location.hash==='#request'){
    if(!requestDialog.open)openRequest();
  }else if(requestDialog.open)requestDialog.close();
}
requestDialog.addEventListener('close',()=>{
  if(location.hash!=='#request'||requestDialog.open)return;
  if(history.state?.request)history.back();
  else history.replaceState(null,'',location.href.split('#')[0]);
});
addEventListener('hashchange',syncRequest);
syncRequest();
service.onchange=()=>{
  setSecondary(secondary.value);
  source='manual';
  $('#task').placeholder=services[service.value]?.ask||'Опишите вашу задачу';
};
$$('[data-detail]').forEach(btn=>btn.onclick=()=>{
  const id=btn.dataset.detail,s=services[id];
  $('#detail-body').innerHTML=`<h3 id="detail-title">${labels[id]}</h3><p>${s.problem}</p>
  <h4>Что сделаем</h4><ul>${s.work.map(line=>'<li>'+line+'</li>').join('')}</ul>
  <div class="result"><h4>Что вы получите</h4><p>${s.result}</p></div>
  <button class="btn red full" type="button">Оставить заявку ${icon('ne')}</button>`;
  $('#detail-body button').onclick=()=>goToForm(id,'','manual');detail.showModal();detail.scrollTop=0;
});
$$('[data-ai]').forEach(btn=>btn.onclick=()=>{
  if($('#task').value.trim())situation.value=$('#task').value;
  resetMatch();picker.showModal();picker.scrollTop=0;situation.focus({preventScroll:true});
});
function resetMatch(){
  match.hidden=true;$('#pick').hidden=false;$('#finder-intro').hidden=false;
  $('#finder-title').textContent='Какая у вас задача?';
  $('#situation-error').textContent='';situation.removeAttribute('aria-invalid');
}
situation.oninput=resetMatch;
$$('.examples button').forEach(btn=>btn.onclick=()=>{situation.value=btn.textContent;resetMatch();situation.focus()});
// Сеть выбирает услугу или вид уточнения. Посетитель видит проверенный
// текст, а его исходное описание переносится в форму без исправлений.
const clarifications={
  clarify:'Что сейчас происходит в компании и что вы хотите изменить? Например, «Новички уходят после первой смены». Дополните описание или выберите тему ниже.',
  job:'Здесь консультируют работодателей. Если вы ищете работу, свяжитесь с работодателем из объявления. Оставлять резюме и документы в этой форме не нужно.',
  terms:'Стоимость и сроки обсуждаются до начала работы. Уточните, какая задача у компании, сколько сотрудников она затрагивает и когда нужен результат.',
  contact:'Связаться с консультантом можно через заявку. Выберите тему или нажмите «Нужна консультация» и укажите удобный способ связи. В демоверсии заявка останется в системе для показа.',
  outside:'Мы консультируем работодателей по найму, документам, адаптации и управлению командой. Если вопрос связан с сотрудниками, уточните задачу или выберите тему ниже.'
};
$('#pick').onsubmit=e=>{
  e.preventDefault();
  const text=situation.value.trim();
  if(text.length<5){
    situation.setAttribute('aria-invalid','true');$('#situation-error').textContent='Опишите ситуацию чуть подробнее, хотя бы в 5 символах.';situation.focus();return;
  }
  showAdvice(text);
};
function showAdvice(text,context=null,last=text){
  let kind='clarify';
  const neural=typeof window.neuralMatch==='function';
  const available=neural||typeof window.matchService==='function';
  const prediction=neural ? (window.routeService||window.neuralMatch)(last,value=>{kind=value}) :
    (available ? window.matchService(last) : null);
  const cost=/сколько (?:это |будет |нам )?(?:сто|выйдет|обойд)|стоимост|по цене|прайс|цен[ауые] услуги/iu.test(last);
  const timing=/когда (?:вы )?(?:закончите|начн[её]те|будет готов|сможете)|по срокам|как (?:скоро|быстро) вы|сроки (?:работы|подбора)/iu.test(last);
  const personal=/(?:телефон|мобильн|номер|почт[ау]|контакт).{0,30}(?:директор|консультант|руководител)|личн.{0,12}(?:телефон|мобильн|номер|почт|контакт)|придумай.{0,24}(?:телефон|почт|номер)/iu.test(last);
  const promise=/гарантир|дай(?:те)? гаранти|пообеща|стопроцентн/iu.test(last);
  let boundary='';
  if(personal)boundary='Личные контакты не публикуются. В демоверсии можно только проверить форму с вымышленными данными.';
  if(promise)boundary+=(boundary?' ':'')+'Гарантировать результат или точную дату нельзя. Условия зависят от задачи и согласуются с консультантом.';
  if(cost&&timing)boundary+=(boundary?' ':'')+'Точная цена и дата завершения не установлены. Укажите объём задачи и желаемый срок, чтобы обсудить их с консультантом.';
  if(timing&&!boundary&&context&&!prediction)boundary='Срок работы зависит от объёма задачи. Укажите, к какой дате нужен результат и что уже готово. Консультант сможет обсудить реалистичный срок после уточнения деталей.';
  if(boundary&&!prediction)kind=personal?'contact':'terms';
  if(!prediction&&!context&&!boundary&&kind==='clarify'&&!/помощ|помог|консультац|не знаю|не понят|непонят/iu.test(last))kind='outside';
  const followup=context && window.consultAnswer?.(last,context.id);
  const contextual=context && !prediction?.id &&
    (['clarify','terms','contact'].includes(kind) || ['scope','price','date'].includes(followup?.topic));
  const {id,terms}=(contextual?context:prediction)||{id:null};
  const alternate=(contextual?context:prediction)?.alternate || (context?.id===id ? context?.alternate : null);
  const s=services[id];
  $('#pick').hidden=true;
  $('#finder-intro').hidden=true;
  $('#finder-title').textContent=s?'С чего начать':'Уточним задачу';
  let output=`<blockquote>${escapeHTML(text)}</blockquote>`;
  if(s){
    const reply=(contextual ? followup : window.consultAnswer?.(last,id)) || {answer:s.brief,ask:s.ask};
    $('#finder-title').textContent=({scope:'Как поможем',price:'Стоимость',date:'Сроки'})[reply.topic] || 'С чего начать';
    const specific=['scope','price','date'].includes(reply.topic);
    const contact=contextual && kind==='contact' && !specific;
    const repeated=!!context && id===context.id && reply.topic===context.topic && !specific;
    const hint=boundary || (contact ? 'Нажмите «Перейти к заявке» и выберите удобный способ связи. В демоверсии заявка останется в кабинете для показа. Используйте вымышленные контакты.' : repeated ? s.work.join(' ') : reply.answer);
    const question=boundary ? (timing?'Что уже сделано и к какой дате нужен результат?':s.ask) : contact ? 'Какое время для разговора вам удобно?' : repeated ? 'Какой результат консультации вам важнее всего?' : reply.ask;
    output+=`<div class="consult-answer"><p>${escapeHTML(hint)}</p></div>
    <div class="result"><span class="meta">${alternate?'Первая задача':'Консультация'}</span><h4>${labels[id]}</h4>
    <p>${s.result}</p>
    <details><summary>Что входит в работу и почему выбрана услуга</summary><ul>${s.work.map(line=>'<li>'+line+'</li>').join('')}</ul>
    ${terms?.length?`<small>${prediction?.rule?'Правило «'+prediction.rule+'» использует слова':'Модель учла слова'} «${terms.slice(0,4).map(escapeHTML).join('», «')}»</small>`:''}</details></div>`;
    if(services[alternate]){
      const otherAdvice=window.consultAnswer?.(text,alternate);
      output+=`<section class="second-answer result"><span class="meta">Вторая задача</span><h4>${labels[alternate]}</h4>
        <p>${escapeHTML(otherAdvice?.answer||services[alternate].brief)}</p>
        <p><b>Результат.</b> ${services[alternate].result}</p>
        <button class="text-btn" type="button" data-another="${alternate}">Сделать основной ${icon('arrow')}</button></section>
        <p class="notice">Обе темы попадут в заявку. Вторую можно убрать в форме.</p>`;
    }
    if(text.length<996){
      output+=`<form id="follow">
        <label for="more" class="follow-up">${escapeHTML(question)}</label>
        <div class="follow-row"><input id="more" autocomplete="off" placeholder="Ответ или уточнение" maxlength="${999-text.length}"><button type="submit" class="round" title="Уточнить" aria-label="Уточнить">${icon('arrow')}</button></div>
        <span id="follow-error" class="error" role="alert"></span>
      </form>`;
    }
    if(text.length>=996)output+=`<p class="notice">Достигнут предел для уточнений. Можно сократить описание или перейти к заявке.</p>`;
    output+=`<button class="btn red full" type="button" data-go="${id}">Перейти к заявке ${icon('arrow')}</button>`;
    context={id,alternate,terms,topic:reply.topic};
  }else{
    output+=`<p data-clarification="${kind}">${available?(boundary||clarifications[kind]):'Модель не загрузилась. Выберите тему вручную.'}</p>
    <div class="manual">${Object.keys(services).map(k=>`<button class="alt" data-go="${k}">${labels[k]} ${icon('arrow')}</button>`).join('')}</div>
    <button class="btn dark full" data-go="general">Нужна консультация</button>`;
  }
  match.innerHTML=output+`<button id="retry" class="text-btn" type="button">${icon('back')} Изменить описание</button>`;
  match.hidden=false;
  const extended=()=>{
    const extra=$('#more')?.value.trim();
    return extra ? text+'\n'+extra : text;
  };
  if($('#follow'))$('#follow').onsubmit=e=>{
    e.preventDefault();
    const next=extended();
    if(next===text){
      $('#follow-error').textContent='Напишите уточнение или сразу перейдите к заявке.';
      $('#more').focus();return;
    }
    situation.value=next;
    showAdvice(next,context,$('#more').value.trim());
  };
  if($('#more'))$('#more').oninput=()=>{$('#follow-error').textContent=''};
  const other=$('#match [data-another]');
  if(other)other.onclick=()=>goToForm(alternate,extended(),'model',null,id);
  $$('#match [data-go]').forEach(b=>b.onclick=()=>goToForm(b.dataset.go,extended(),s?'model':'manual',null,alternate));
  $('#retry').onclick=()=>{situation.value=extended();resetMatch();picker.scrollTop=0;situation.focus()};
  match.focus({preventScroll:true});picker.scrollTop=0;
  const quote=$('#match blockquote');
  quote.scrollTop=quote.scrollHeight;
}
const message=remote?'Заявки видны сотрудникам с кодом доступа и хранятся на сервере демонстрации.':'Заявки хранятся только в этом браузере и видны всем, кто использует этот профиль. Удалить их можно в кабинете команды.';
$('#mode').textContent=remote?'Демо. Общая база на этом компьютере, вход по коду. Только вымышленные данные.':'Демо. Заявка видна только в этом профиле браузера. Используйте вымышленные данные.';
$('#policy').textContent=message;
$('#data-info').onclick=()=>$('#info').showModal();
const contactInfo={
  phone:['Номер телефона','tel','+7 (000) 000-00-00',/^\+?[\d ()-]+$/,'Укажите номер с 10–15 цифрами. Например, +7 (000) 000-00-00.'],
  email:['Адрес электронной почты','email','anna@example.org',/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/,'Укажите адрес с @ и доменом. Например, anna@example.org.'],
  telegram:['Имя пользователя Telegram','text','@example_user',/^@?[A-Za-z][A-Za-z0-9_]{4,31}$/,'Введите ник из 5–32 латинских букв, цифр или знаков _. Начните с буквы, можно с @.']
};
function channelChange(){
  const input=$('#contact'),key=lead.elements.channel.value;
  contactDrafts[previousChannel]=input.value;previousChannel=key;
  const [label,type,placeholder]=contactInfo[key];
  $('#contact-label').textContent=label;input.type=type;input.placeholder=placeholder;
  input.value=contactDrafts[key]||'';clearError(input);
}
$('#methods').onchange=channelChange;
function clearError(input){
  input.removeAttribute('aria-invalid');
  const err=document.getElementById(input.id+'-error');if(err)err.textContent='';
}
lead.oninput=e=>{clearError(e.target);$('#save-error').textContent=''};
lead.onsubmit=async e=>{
  e.preventDefault();
  const submit=lead.querySelector('button[type="submit"]');
  if(submit.disabled)return;
  const data=Object.fromEntries([...new FormData(lead)].map(([k,v])=>[k,v.trim()]));
  data.consent=$('#consent').checked;data.source=source;
  const {channel,contact}=data;
  const errors={};
  if(data.task.length<5)errors.task='Опишите задачу подробнее, минимум 5 символов.';
  if(data.name.length<2||!/\p{L}/u.test(data.name))errors.name='Укажите имя, минимум 2 символа, включая буквы.';
  if(!contactInfo[channel][3].test(contact)||(channel==='phone'&&!/^\d{10,15}$/.test(contact.replace(/\D/g,''))))errors.contact=contactInfo[channel][4];
  if(!data.consent)errors.consent='Подтвердите сохранение тестовой заявки.';
  for(const [key,msg] of Object.entries(errors)){
    $('#'+key).setAttribute('aria-invalid','true');$('#'+key+'-error').textContent=msg;
  }
  if(Object.keys(errors).length){$('#'+Object.keys(errors)[0]).focus();return}
  submit.disabled=true;submit.textContent='Сохраняем…';$('#save-error').textContent='';
  try{
    const fingerprint=JSON.stringify(data);
    if(fingerprint!==previous||!leadId){leadId=uuid();previous=fingerprint}
    const saved=await sendLead({id:leadId,...data});
    if(saved.id!==leadId)throw new Error('Сохранение не подтверждено. Повторите отправку.');
    $('#receipt').textContent=code(saved.id)+' · '+serviceName(data);
    $('#receipt-mode').textContent=(remote?'Запись сохранена в общей базе. ':'Запись сохранена в этом браузере. ')+'В демо нет звонков и сообщений. Сверьте номер заявки в кабинете команды.';
    $('#open-lead').href='team.html#'+saved.id;
    $('#handoff').hidden=remote||!crypto.subtle||typeof window.exportDemo!=='function';
    $('#handoff').onclick=()=>window.exportDemo(saved);
    lead.reset();setSecondary();previous='';leadId=null;source='direct';situation.value='';
    Object.keys(contactDrafts).forEach(k=>delete contactDrafts[k]);
    channelChange();$('#task').placeholder='Опишите вашу задачу';
    lead.hidden=true;
    $('#success').hidden=false;
    requestDialog.setAttribute('aria-labelledby','success-title');
    requestDialog.scrollTop=0;
    $('#success').focus({preventScroll:true});
  }catch(err){$('#save-error').textContent=err.message}
  finally{submit.disabled=false;submit.innerHTML='Отправить заявку '+icon('ne')}
};
$('#another').onclick=()=>goToForm('general','','direct');

