// Перенос одной копии между статическими профилями по явному действию пользователя.
(()=>{
  if(remote||!crypto.subtle)return;
  const dialog=document.createElement('dialog');
  dialog.id='transfer-dialog';dialog.setAttribute('aria-labelledby','transfer-title');
  document.body.append(dialog);
  const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
  const encode=a=>btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
  const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const keyOf=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  let link;
  dialog.onclose=()=>{if(link)URL.revokeObjectURL(link);link=null;dialog.replaceChildren()};
  function open(title,body){
    dialog.innerHTML='<div class="inside"><button class="round close" aria-label="Закрыть" type="button" data-close>'+icon('x')+'</button><h3 id="transfer-title">'+title+'</h3>'+body+'<p class="error" role="alert" id="transfer-error"></p></div>';
    dialog.showModal();
  }
  window.exportDemo=async row=>{
    open('Перенос заявки','<p>Готовим файл…</p>');
    try{
      const raw=bytes(16),iv=bytes(12);
      const data=new TextEncoder().encode(JSON.stringify(row));
      const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await keyOf(raw),data);
      if(!dialog.open)return;
      link=URL.createObjectURL(new Blob(['KDR1',iv,cipher],{type:'application/octet-stream'}));
      const body=dialog.querySelector('p');
      body.textContent='Скачайте файл и передайте его на другое устройство. Код сообщите отдельно. В кабинете команды выберите «Открыть заявку из файла».';
      body.insertAdjacentHTML('afterend','<div class="result">Код для открытия<code id="passcode"></code><button class="text-btn" type="button" id="copy-code">Скопировать код</button></div><a id="download-demo" class="btn red full">Скачать файл заявки</a><p>Переносится одна копия с тестовыми контактами. Изменения статуса между устройствами не синхронизируются.</p>');
      $('#passcode').textContent=encode(raw);
      $('#copy-code').onclick=async()=>{try{await navigator.clipboard.writeText(encode(raw));$('#copy-code').textContent='Код скопирован'}catch{$('#transfer-error').textContent='Выделите код и скопируйте вручную.'}};
      $('#download-demo').href=link;$('#download-demo').download='kadry-'+row.id.slice(0,8)+'.kadry';
    }catch{if(dialog.open)$('#transfer-error').textContent='Не удалось создать файл. Откройте кабинет в этом браузере.'}
  };
  function validate(r){
    const text=(x,a,b)=>typeof x==='string'&&x.trim().length>=a&&x.length<=b&&!/[\u0000-\u0008\u000b-\u001f]/u.test(x);
    if(!r||typeof r.id!=='string'||!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(r.id)||
      !text(r.name,2,60)||!text(r.contact,1,254)||!text(r.task,5,1000)||r.consent!==true||
      !['manual','model','direct'].includes(r.source)||typeof r.createdAt!=='string'||!Number.isFinite(Date.parse(r.createdAt))||
      ![r.service,r.status,r.channel].every(x=>typeof x==='string')||
      !Object.hasOwn(labels,r.service)||!Object.hasOwn(statuses,r.status)||!Object.hasOwn(channels,r.channel)||
      (r.secondary!=null&&r.secondary!==''&&(!['hire','docs','adapt','team'].includes(r.secondary)||r.secondary===r.service||r.service==='general')))throw Error();
    const {id,name,contact,task,channel,service,secondary='',source,createdAt,status}=r;
    return {id,name,contact,task,channel,service,secondary,source,createdAt,status,consent:true};
  }
  window.importDemo=save=>{
    open('Открыть копию заявки',`<p>Выберите файл .kadry и введите его код. Добавляйте только вымышленные данные из знакомого источника.</p>
      <form id="unpack"><label for="package">Файл заявки</label><input id="package" type="file" accept=".kadry" required>
      <label for="file-key">Код из 22 символов</label><input id="file-key" type="password" maxlength="24" autocomplete="off" required>
      <button class="btn dark full">Проверить файл</button></form>
      <div id="preview" hidden><div class="result"><h4></h4><p></p></div>
      <button type="button" id="accept-demo" class="btn red full">Добавить в кабинет</button></div>`);
    $('#unpack').onsubmit=async e=>{
      e.preventDefault();
      const session=e.currentTarget;
      const file=$('#package').files[0],pass=$('#file-key').value.trim();
      const err=$('#transfer-error');err.textContent='';
      try{
        if(!file||file.size>16384||file.size<32||!/^[a-zA-Z0-9_-]{22}$/.test(pass))throw Error();
        const raw=decode(pass);if(encode(raw)!==pass)throw Error();
        const data=new Uint8Array(await file.arrayBuffer());
        if(String.fromCharCode(...data.slice(0,4))!=='KDR1')throw Error();
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(4,16)},await keyOf(raw),data.slice(16));
        const row=validate(JSON.parse(new TextDecoder().decode(plain)));
        if(!dialog.open||!session.isConnected)return;
        session.hidden=true;$('#preview').hidden=false;
        $('#preview h4').textContent=code(row.id)+' · '+serviceName(row);
        $('#preview p').textContent=row.name+' · '+row.contact+' · '+row.task;
        $('#accept-demo').onclick=async()=>{
          try{await save(row);dialog.close()}catch{err.textContent='Не удалось сохранить копию. Разрешите хранение данных в браузере.'}
        };
        $('#accept-demo').focus();
      }catch{err.textContent='Не удалось открыть заявку. Проверьте код и файл.'}
    };
  };
})();
