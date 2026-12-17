'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const paths = {
  phone:'M7 3H4a1 1 0 0 0-1 1c0 9 8 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2c-3-1-6-4-7-7l2-2Z',
  send:'M3 10 21 3l-7 18-3-8-8-3Zm8 3L21 3',
  ne:'M5 19 19 5M6 5h13v13', up:'M12 21V3m-8 8 8-8 8 8', arrow:'M3 12h18m-8-8 8 8-8 8',
  spark:'M10 3c.9 6.2 2.8 8.1 9 9-6.2.9-8.1 2.8-9 9-.9-6.2-2.8-8.1-9-9 6.2-.9 8.1-2.8 9-9ZM19 1v6m-3-3h6m-2 13v5m-2.5-2.5h5',
  menu:'M3 7h18M3 16h18', x:'m5 5 14 14M19 5 5 19',check:'m4 12 5 5L20 6',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  mail:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2Zm-1 2 9 7 9-7',
  lock:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  refresh:'M21 5v6h-6m-12 8v-6h6M21 11a9 9 0 0 0-16-5M3 13a9 9 0 0 0 16 5',
  copy:'M9 9h12v12H9zM15 5V3H3v12h2',back:'M21 12H3m8-8-8 8 8 8',
  download:'M4 16v5h16v-5M12 2v13m-5-5 5 5 5-5',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16 16l6 6'
};
const icon=(key)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
$$('[data-icon]').forEach(x=>x.innerHTML=icon(x.dataset.icon));
const labels={hire:'Подбор персонала',docs:'Кадровые документы',adapt:'Адаптация сотрудников',team:'Управление командой',general:'Нужна консультация'};
const serviceName=r=>[labels[r.service],r.secondary&&labels[r.secondary]].filter(Boolean).join(' + ');
const channels={phone:'Телефон',email:'Эл. почта',telegram:'Telegram'};
const statuses={new:'Новая',working:'В работе',done:'Завершена'};
const code=id=>'ОК-'+id.slice(0,8).toUpperCase();
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const remote=window.KADRY_SERVER===true;
const prefix='otdel-kadrov:demo:v1:';
const unavailable='Не удалось открыть хранилище. Разрешите сохранение данных для сайта или откройте его в обычном окне браузера.';
const uuid=()=>crypto.randomUUID?.()||'10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));
async function request(path='',method='GET',body,token,timeout=9000){
  const headers={'Accept':'application/json'};
  if(token) headers.Authorization='Bearer '+token;
  if(body) headers['Content-Type']='application/json';
  let response,data;
  try {
    response=await fetch('./api/leads'+path,{method,headers,body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(timeout)});
    data=await response.json();
  } catch {throw new Error('Нет связи с сервером. Проверьте подключение и повторите попытку.');}
  if(!response.ok) throw Object.assign(new Error(data.error||'Ошибка сервера. Попробуйте ещё раз.'),{status:response.status});
  return data;
}
function ensureMode(){
  if(typeof window.KADRY_SERVER!=='boolean')throw new Error('Не удалось определить режим работы. Обновите страницу.');
}
function storeLead(row){
  try {
    localStorage.setItem(prefix+row.id,JSON.stringify(row));
    if(!localStorage.getItem(prefix+row.id))throw Error();
  }catch{throw new Error(unavailable)}
}
async function sendLead(lead){
  ensureMode();
  if(remote) return request('','POST',lead);
  const row={...lead,createdAt:new Date().toISOString(),status:'new'};
  storeLead(row);
  return row;
}
async function fetchLeads(token){
  ensureMode();
  if(remote)return (await request('','GET',undefined,token)).leads;
  try{
    return Object.keys(localStorage).filter(key=>key.startsWith(prefix)).map(key=>{
      try{return JSON.parse(localStorage.getItem(key))}catch{return null}
    }).filter(row=>row && typeof row.id==='string' && Object.hasOwn(statuses,row.status) && Object.hasOwn(labels,row.service) && Object.hasOwn(channels,row.channel) && Number.isFinite(Date.parse(row.createdAt))).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  }catch{throw new Error(unavailable)}
}
async function setStatus(id,status,token){
  ensureMode();
  if(remote)return request('/'+encodeURIComponent(id),'PATCH',{status},token);
  const row=(await fetchLeads()).find(item=>item.id===id);
  if(!row)throw new Error('Заявка не найдена. Обновите список.');
  storeLead({...row,status});
}
document.addEventListener('click',e=>{
  if(e.target.closest('[data-close]'))e.target.closest('dialog').close();
  if(e.target.tagName==='DIALOG'&&e.target.open){
    const b=e.target.getBoundingClientRect();
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close();
  }
});
