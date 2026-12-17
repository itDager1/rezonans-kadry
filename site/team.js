'use strict';
let leads=[],visible=[],filter='all',current=location.hash.slice(1),token='',noticeTimer,loading=false;
const safe=escapeHTML, errorBox=$('#error');
const plans=new Map();
let busyId='',generation=0;
function planUI(id){
  const area=$('#plan');
  if(!area||current!==id)return;
  const item=leads.find(r=>r.id===id);
  if(!item)return;
  const inBrowser=()=>{
    plans.set(id,window.draftInterview(item.task,item.service,item.secondary));
    planUI(id);
  };
  const result=plans.get(id),busy=busyId===id;
  if(result?.questions){
    area.innerHTML=`<div class="meta">${icon('spark')} ${result.offline?'В браузере':'Qwen2.5'} · План разговора</div>
      <h4>${labels[result.topic]}${result.offline&&item.secondary?" + "+labels[item.secondary]:""}</h4>
      <ol>${result.questions.map(q=>'<li>'+safe(q)+'</li>').join('')}</ol>
      <small>Подсказки для консультанта. Сверьте с заявкой перед звонком.</small>
      <button type="button" class="text-btn" id="copy-plan">${icon('copy')} Скопировать вопросы</button>`;
    $('#copy-plan').onclick=async()=>{
      try{await navigator.clipboard.writeText(result.questions.join('\n'));toast('Вопросы скопированы')}
      catch{toast('Выделите вопросы и скопируйте вручную')}
    };
    return;
  }
  if(!remote||item.secondary){
    area.innerHTML=`<div class="meta">${icon('spark')} Помощник · В браузере</div>
      <p>Подберите два вопроса для звонка по теме и тексту заявки. ${remote?'Каждой услуге соответствует один вопрос.':'Функция работает в этом браузере.'}</p>
      <button id="prepare" type="button" class="text-btn">Подготовить разговор ${icon('arrow')}</button>`;
    if(remote)$('#prepare').textContent='Подобрать вопросы в браузере';
    $('#prepare').onclick=inBrowser;
    return;
  }
  area.innerHTML=`<div class="meta">${icon('spark')} План разговора</div>
     <p>${busy?'Подбираем два вопроса по описанию задачи…':'Получите два вопроса из каталога. Для подбора с Qwen нужна локальная Ollama. Модель получает только тему и описание.'}</p>
     <button id="prepare" type="button" class="text-btn" ${busy?'disabled':''}>${busy?'Модель работает…':'Подготовить разговор с Qwen'} ${icon('arrow')}</button>
     <span class="error">${safe(result?.error||'')}</span>
     ${!busy?'<button id="local-plan" class="text-btn" type="button">Подобрать вопросы в браузере</button>':''}`;
  if($('#local-plan'))$('#local-plan').onclick=inBrowser;
  $('#prepare').onclick=async()=>{
    if(busyId){toast('Уже готовим вопросы по другой заявке');return}
    const session=generation;busyId=id;plans.delete(id);planUI(id);
    try{
      const data=await request('/'+encodeURIComponent(id)+'/plan','POST',undefined,token,50000);
      if(generation===session)plans.set(id,data);
    }catch(err){
      if(generation!==session)return;
      if(err.status===401){logout();return}
      plans.set(id,{error:err.message});
    }finally{
      if(generation===session){busyId='';planUI(id)}
    }
  };
}
const date=iso=>new Date(iso).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
const sources={manual:'Выбрана вручную',model:'Подобрана с ИИ',direct:'Прямое обращение'};
const tag=s=>`<span class="badge ${s}">${statuses[s]}</span>`;
function toast(message){
  clearTimeout(noticeTimer);
  $('#toast').textContent=message;$('#toast').hidden=false;
  noticeTimer=setTimeout(()=>$('#toast').hidden=true,3200);
}
function logout(){
  generation++;busyId='';plans.clear();
  token='';leads=[];visible=[];
  try{sessionStorage.removeItem('kadry:team')}catch{}
  $('#auth').hidden=false;$('#board').hidden=true;$('#logout').hidden=true;
  $('#inbox').replaceChildren();$('#entry').replaceChildren();$('#filters').replaceChildren();
  $('#search').value='';filter='all';$('#token').value='';$('#token').focus();errorBox.textContent='';
}
async function load(showNotice=false){
  if(loading)return;
  loading=true;
  const before=token;
  errorBox.textContent='';
  try{
    const next=await fetchLeads(token);
    if(before!==token)return;
    if(remote){try{sessionStorage.setItem('kadry:team',token)}catch{}}
    $('#auth').hidden=true;$('#logout').hidden=!remote;$('#board').hidden=false;
    const changed=JSON.stringify(leads)!==JSON.stringify(next);
    leads=next;
    if(changed||!$('#filters').childElementCount||showNotice)render();
    if(showNotice)toast('Список обновлён');
  }catch(err){
    if(err.status===401)logout();
    errorBox.textContent=err.message;
  }finally{loading=false}
}
function render(){
  const q=$('#search').value.trim().toLowerCase();
  visible=leads.filter(row=>(filter==='all'||filter===row.status)&&[row.name,row.contact,serviceName(row),row.task,code(row.id)].some(v=>String(v).toLowerCase().includes(q)));
  $('#filters').innerHTML=Object.entries({all:'Все',new:'Новые',working:'В работе',done:'Завершены'}).map(([k,v])=>`<button data-filter="${k}" aria-pressed="${filter===k}">${v} <span>${k==='all'?leads.length:leads.filter(r=>r.status===k).length}</span></button>`).join('');
  $('#export').disabled=!visible.length;
  const selected=visible.find(row=>row.id===current)||visible[0];
  $('#empty').hidden=!!selected;$('#entry').hidden=!selected;$('#inbox').hidden=!selected;
  if(!selected){
    $('#inbox').replaceChildren();$('#entry').replaceChildren();
    $('#empty h3').textContent=leads.length?'Ничего не найдено':'Заявок пока нет';
    $('#empty p').textContent=leads.length?'Измените запрос или выберите другой статус.':'Оставьте тестовую заявку на сайте. Здесь появятся её номер, тема и контакт.';
    $('#empty a').hidden=!!leads.length;return;
  }
  current=selected.id;
  $('#inbox').innerHTML=visible.map(r=>`<button type="button" class="ticket" data-id="${safe(r.id)}" aria-pressed="${r.id===current}">
    <span class="row"><strong>${safe(r.name)}</strong>${tag(r.status)}</span>
    <span>${serviceName(r)}</span><span class="row muted"><small>${safe(code(r.id))}</small><small>${date(r.createdAt)}</small></span></button>`).join('');
  const r=selected;
  $('#entry').innerHTML=`<div class="row"><span class="meta">${safe(code(r.id))}</span>${tag(r.status)}</div>
  <h3>${safe(r.name)}</h3><div class="muted">${date(r.createdAt)} · ${sources[r.source]||sources.direct}</div>
  <div class="block"><div class="meta">Тема консультации</div><h4>${serviceName(r)}</h4><p>${safe(r.task)}</p></div>
  <div class="block"><div class="meta">${channels[r.channel]}</div><div class="contact-item"><strong>${safe(r.contact)}</strong><button class="round" type="button" id="copy" aria-label="Скопировать контакт" title="Скопировать контакт">${icon('copy')}</button></div></div>
  <div class="block"><label for="status" class="meta">Статус заявки</label><select id="status">${Object.entries(statuses).map(([key,v])=>`<option value="${key}" ${key===r.status?'selected':''}>${v}</option>`).join('')}</select></div>
  <div id="plan" class="result" aria-live="polite"></div>
  ${remote?'':'<button type="button" class="plain" id="delete">Удалить тестовую заявку</button>'}`;
  planUI(r.id);
  $('#copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(r.contact);toast('Контакт скопирован')}
    catch{toast('Выделите контакт и скопируйте вручную')}
  };
  $('#status').onchange=async e=>{
    e.target.disabled=true;
    try{
      const changed=e.target.value;
      await setStatus(r.id,changed,token);
      if(filter!=='all')filter='all';
      await load(true);if(!errorBox.textContent){toast('Статус сохранён');$('#status')?.focus({preventScroll:true})}
    }catch(err){if(err.status===401)logout();else e.target.value=r.status;errorBox.textContent=err.message;toast(err.message)}
    finally{e.target.disabled=false}
  };
  if(!remote&&crypto.subtle){
    const button=document.createElement('button');button.type='button';button.className='text-btn';
    button.id='transfer';button.textContent='Перенести на другое устройство';
    button.onclick=()=>window.exportDemo(r);$('#plan').after(button);
  }
  if(!remote)$('#delete').onclick=()=>{
    $('#remove').showModal();
    $('#confirm').onclick=async()=>{
      try{localStorage.removeItem(prefix+r.id);plans.delete(r.id);$('#remove').close();await load();toast('Тестовая заявка удалена')}
      catch{toast(unavailable)}
    };
  };
}
$('#inbox').onclick=e=>{
  const btn=e.target.closest('[data-id]');if(!btn)return;
  current=btn.dataset.id;
  if(/^[a-f0-9-]{36}$/i.test(current))history.replaceState(null,'','#'+current);
  render();$('#entry').focus({preventScroll:true});
  if(innerWidth<801)$('#entry').scrollIntoView({block:'start'});
};
$('#filters').onclick=e=>{const btn=e.target.closest('[data-filter]');if(btn){filter=btn.dataset.filter;render();$('#filters [aria-pressed=true]').focus({preventScroll:true})}};
$('#search').oninput=render;$('#refresh').onclick=()=>load(true);
$('#export').onclick=()=>{
  const header=['Номер','Дата','Статус','Услуга','Имя','Способ связи','Контакт','Задача','Источник'];
  const quote=value=>{
    const v=String(value).replace(/\s+/g,' ').trim();
    return '"'+(/^[=+\-@＝＋－＠]/.test(v)?"'":'')+v.replace(/"/g,'""')+'"';
  };
  const rows=visible.map(r=>[code(r.id),date(r.createdAt),statuses[r.status],serviceName(r),r.name,channels[r.channel],r.contact,r.task,sources[r.source]]);
  const csv='\uFEFF'+[header,...rows].map(row=>row.map(quote).join(';')).join('\r\n');
  const link=document.createElement('a');link.download='Заявки-'+new Date().toISOString().slice(0,10)+'.csv';
  link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
};
$('#storage').textContent=remote?'Общая база · Автообновление каждые 15 секунд в активной вкладке. Только тестовые данные.':'Демо · Здесь видны только тестовые заявки из этого браузера. Они доступны всем, кто использует этот профиль.';
$('#login').onsubmit=async e=>{
  e.preventDefault();if(loading)return;
  token=$('#token').value.trim();$('#token').value='';await load();
};
$('#logout').onclick=logout;
if(remote){
  try{token=sessionStorage.getItem('kadry:team')||''}catch{}
  if(!token)logout();else load();
  setInterval(()=>{
    if(!document.hidden&&token&&!$('#board').hidden&&document.activeElement?.id!=='status')load();
  },15000);
}else{
  if(crypto.subtle){
    $('#import-demo').hidden=false;
    $('#import-demo').onclick=()=>window.importDemo(async row=>{
      const exists=(await fetchLeads()).find(r=>r.id===row.id);
      if(!exists)storeLead(row);
      filter='all';$('#search').value='';current=row.id;
      history.replaceState(null,'','#'+row.id);
      await load(true);render();$('#entry').focus();
      toast(exists?'Заявка уже есть. Локальный статус сохранён.':'Копия заявки добавлена');
    });
  }
  load();addEventListener('storage',e=>{if(!e.key||e.key.startsWith(prefix))load()});
}
