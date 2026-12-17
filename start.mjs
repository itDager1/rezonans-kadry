// Запуск на личном компьютере. Слушаем только loopback, моделей из сети не скачиваем.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const env=process.env;
const userExe=env.LOCALAPPDATA && join(env.LOCALAPPDATA,'Programs','Ollama','ollama.exe');
let child;
async function hasModel(port){
  try{
    const r=await fetch('http://127.0.0.1:'+port+'/api/tags',{signal:AbortSignal.timeout(1400),redirect:'error'});
    return (await r.json()).models.some(m=>m.name==='qwen2.5:1.5b');
  }catch{return false}
}
async function prepare(){
  const requested=Number(env.KADRY_OLLAMA_PORT||11467);
  for(const port of [...new Set([requested,11434])]){
    if(await hasModel(port))return port;
  }
  const exe=env.KADRY_OLLAMA_EXE||userExe;
  if(!exe||!existsSync(exe))return;
  const settings={...env,OLLAMA_HOST:'127.0.0.1:'+requested,OLLAMA_NO_CLOUD:'1',OLLAMA_NUM_PARALLEL:'1'};
  child=spawn(exe,['serve'],{env:settings,windowsHide:true,stdio:'ignore'});
  let stop=false;
  child.once('error',()=>stop=true);child.once('exit',()=>stop=true);
  process.on('exit',()=>{if(child?.pid&&!stop)child.kill()});
  for(let i=0;i<20&&!stop;i++){
    await delay(350);
    if(await hasModel(requested))return requested;
  }
  if(child.pid&&!stop)child.kill();
}
const port=await prepare();
if(port){
  env.KADRY_OLLAMA_PORT=String(port);
  console.log('Qwen2.5 1.5B готова. Ollama на 127.0.0.1:'+port);
}else console.log('Qwen не найдена. Сайт и встроенная нейросеть доступны. В кабинете выберите «Подобрать вопросы в браузере».');
await import('./server.mjs');
